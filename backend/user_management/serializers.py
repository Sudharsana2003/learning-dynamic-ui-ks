from rest_framework import serializers
from .models import Languages

class LanguageUpdateSerializer(serializers.Serializer):
    language = serializers.ChoiceField(choices=Languages.choices)