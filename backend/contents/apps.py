from django.apps import AppConfig


def _strip_unique_from_translated_fields(model):
    """Patch deconstruct() on translated fields in a historical model.

    modeltranslation's TranslationField.deconstruct() delegates to the
    *original* base field's deconstruct(), which still returns unique=True.
    simple_history's excluded_field_kwargs sets .unique=False but can't fix
    the deconstruct() output because TranslationField bypasses self.unique.

    This patches each translated field instance's deconstruct() to strip
    'unique' from kwargs, keeping the migration autodetector in sync.
    """
    from modeltranslation.fields import TranslationField

    hist_model = model.history.model
    for field in hist_model._meta.local_fields:
        if isinstance(field, TranslationField):
            _orig = field.deconstruct

            def _patched(orig=_orig):
                name, path, args, kwargs = orig()
                kwargs.pop("unique", None)
                return name, path, args, kwargs

            field.deconstruct = _patched


class ContentsConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "contents"

    def ready(self):
        """Import translation module to register models with modeltranslation,
        then register translated models with simple_history.

        simple_history.register() must run AFTER modeltranslation adds its
        translated fields, otherwise the historical models won't include them.
        """
        import simple_history

        import contents.signals  # noqa: F401
        import contents.translation  # noqa: F401

        from .models import Episode, Genre, Show, Trailer

        # excluded_field_kwargs: strip unique constraints from historical models.
        # modeltranslation copies unique=True from base fields (e.g. Genre.name)
        # to translated fields (name_en, name_ta, etc.). Historical tables must
        # allow duplicates since they store multiple versions of the same record.
        no_unique = {"unique": {"exclude": True}}

        simple_history.register(Genre, excluded_field_kwargs=no_unique)
        simple_history.register(
            Show,
            m2m_fields=["disabled_languages"],
            excluded_field_kwargs=no_unique,
        )
        simple_history.register(
            Episode,
            m2m_fields=["disabled_languages"],
            excluded_field_kwargs=no_unique,
        )
        simple_history.register(Trailer, excluded_field_kwargs=no_unique)

        # Patch translated fields on historical models so deconstruct()
        # doesn't return unique=True (see docstring above).
        for model in [Genre, Show, Episode, Trailer]:
            _strip_unique_from_translated_fields(model)
