from rest_framework import serializers

from .models import Language


class LanguageSerializer(serializers.ModelSerializer):
    image = serializers.ImageField(required=False)

    class Meta:
        model = Language
        fields = [
            "code",
            "name",
            "native_name",
            "image",
            "is_translation_supported",
            "is_audio_supported",
        ]
