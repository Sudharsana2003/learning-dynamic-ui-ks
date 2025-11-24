from rest_framework import serializers
from language.models import Language
from .models import CustomUser
from language.serializers import LanguageSerializer


class LanguageUpdateSerializer(serializers.Serializer):
    """Serializer for updating user language preferences.

    Supports updating one or both of:
    - language_code:    Audio playback language
    - app_language_code: UI / interface language
    """
    language_code = serializers.CharField(max_length=5, required=False, allow_null=True)
    app_language_code = serializers.CharField(max_length=5, required=False, allow_null=True)

    def validate(self, attrs):
        # Ensure at least one field provided
        if not attrs.get('language_code') and not attrs.get('app_language_code'):
            raise serializers.ValidationError("Provide at least one of language_code or app_language_code")

        # Validate existence independently
        for field in ('language_code', 'app_language_code'):
            code = attrs.get(field)
            if code and not Language.objects.filter(code=code).exists():
                raise serializers.ValidationError({field: f"Invalid language code: {code}"})
        return attrs


class UserProfileSerializer(serializers.ModelSerializer):
    coin_balance = serializers.SerializerMethodField()
    image = serializers.ImageField()
    audio_language = LanguageSerializer(read_only=True)
    app_language = LanguageSerializer(read_only=True)
    
    class Meta:
        model = CustomUser
        fields = [
            'id', 
            'full_name', 
            'phone_number', 
            'image', 
            'coin_balance',
            'audio_language',
            'app_language'
        ]
        read_only_fields = ['id', 'phone_number', 'coin_balance']
    
    def get_coin_balance(self, obj):
        """Get user's current coin balance"""
        try:
            return obj.coin_account.balance
        except:
            return 0
