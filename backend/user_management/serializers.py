from rest_framework import serializers

from language.models import Language
from .models import CustomUser


class LanguageUpdateSerializer(serializers.Serializer):
    language_codes = serializers.ListField(
        child=serializers.CharField(max_length=5),
        allow_empty=False,
        min_length=1
    )
    
    def validate_language_codes(self, value):
        # Check if all language codes exist
        existing_codes = set(Language.objects.filter(code__in=value).values_list('code', flat=True))
        invalid_codes = set(value) - existing_codes
        
        if invalid_codes:
            raise serializers.ValidationError(f"Invalid language codes: {', '.join(invalid_codes)}")
        
        return value


class UserProfileSerializer(serializers.ModelSerializer):
    coin_balance = serializers.SerializerMethodField()
    image = serializers.ImageField()
    
    class Meta:
        model = CustomUser
        fields = [
            'id', 
            'full_name', 
            'phone_number', 
            'image', 
            'coin_balance'
        ]
        read_only_fields = ['id', 'phone_number', 'coin_balance']
    
    def get_coin_balance(self, obj):
        """Get user's current coin balance"""
        try:
            return obj.coin_account.balance
        except:
            return 0
