from rest_framework import serializers

from language.models import Language
from language.serializers import LanguageSerializer

from .models import CustomUser


class ThemeUpdateSerializer(serializers.Serializer):
    """Serializer for updating user theme preference.

    Validates theme value is one of: system, light, dark
    """

    theme_preference = serializers.ChoiceField(
        choices=["system", "light", "dark"], required=True
    )


class LanguageUpdateSerializer(serializers.Serializer):
    """Serializer for updating user language preferences.

    Supports updating one or both of:
    - language_code:    Audio playback language
    - app_language_code: UI / interface language (use 'system_default' or empty for system default)
    """

    language_code = serializers.CharField(
        max_length=5, required=False, allow_null=True, allow_blank=True
    )
    app_language_code = serializers.CharField(
        max_length=20, required=False, allow_null=True, allow_blank=True
    )

    def validate(self, attrs):
        # Ensure at least one field provided
        if not attrs.get("language_code") and "app_language_code" not in attrs:
            raise serializers.ValidationError(
                "Provide at least one of language_code or app_language_code"
            )

        # Validate language_code existence
        lang_code = attrs.get("language_code")
        if lang_code and lang_code.strip():
            if not Language.objects.filter(code=lang_code).exists():
                raise serializers.ValidationError(
                    {"language_code": f"Invalid language code: {lang_code}"}
                )

        # Validate app_language_code (allow 'system_default' or empty string for null)
        app_code = attrs.get("app_language_code")
        if app_code and app_code not in ["system_default", ""]:
            if not Language.objects.filter(
                code=app_code, is_translation_supported=True
            ).exists():
                raise serializers.ValidationError(
                    {
                        "app_language_code": f"Invalid or unsupported translation language code: {app_code}"
                    }
                )

        return attrs


class UserProfileSerializer(serializers.ModelSerializer):
    coin_balance = serializers.SerializerMethodField()
    image = serializers.ImageField(allow_null=True, required=False)
    audio_language = LanguageSerializer(
        source="preference.audio_language", read_only=True
    )
    app_language = LanguageSerializer(source="preference.app_language", read_only=True)
    theme_preference = serializers.CharField(
        source="preference.theme_preference", required=False
    )
    auto_unlock_enabled = serializers.BooleanField(
        source="preference.auto_unlock_enabled", required=False
    )
    auto_scroll_enabled = serializers.BooleanField(
        source="preference.auto_scroll_enabled", required=False
    )

    class Meta:
        model = CustomUser
        fields = [
            "id",
            "full_name",
            "phone_number",
            "image",
            "coin_balance",
            "audio_language",
            "app_language",
            "theme_preference",
            "auto_unlock_enabled",
            "auto_scroll_enabled",
            "date_of_birth",
        ]
        read_only_fields = ["id", "phone_number", "coin_balance"]

    def get_coin_balance(self, obj):
        """Get user's current coin balance"""
        try:
            return obj.coin_account.balance
        except Exception:
            return 0

    def validate_date_of_birth(self, value):
        from datetime import date

        today = date.today()
        age = (
            today.year
            - value.year
            - ((today.month, today.day) < (value.month, value.day))
        )
        if age < 13:
            raise serializers.ValidationError("You must be at least 13 years old.")
        return value

    def update(self, instance, validated_data):
        preference_data = validated_data.pop("preference", {})

        # Update CustomUser fields (full_name, image)
        instance = super().update(instance, validated_data)

        # Update UserPreference fields
        if preference_data:
            pref = instance.pref
            for attr, value in preference_data.items():
                setattr(pref, attr, value)
            pref.save()

        return instance
