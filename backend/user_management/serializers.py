from rest_framework import serializers
from language.models import Language
from .models import CustomUser
from language.serializers import LanguageSerializer


class LanguageUpdateSerializer(serializers.Serializer):
    language_code = serializers.CharField(max_length=5)

    def validate_language_code(self, value):
        # Check if the language code exists
        if not Language.objects.filter(code=value).exists():
            raise serializers.ValidationError(f"Invalid language code: {value}")
        return value


class UserProfileSerializer(serializers.ModelSerializer):
    coin_balance = serializers.SerializerMethodField()
    image = serializers.ImageField()
    audio_language = LanguageSerializer(read_only=True) 
    
    class Meta:
        model = CustomUser
        fields = [
            'id', 
            'full_name', 
            'phone_number', 
            'image', 
            'coin_balance',
            'audio_language'
        ]
        read_only_fields = ['id', 'phone_number', 'coin_balance']
    
    def get_coin_balance(self, obj):
        """Get user's current coin balance"""
        try:
            return obj.coin_account.balance
        except:
            return 0
