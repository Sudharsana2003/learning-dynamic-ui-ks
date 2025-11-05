"""
Custom authentication classes and permissions for user management.
"""
from rest_framework_simplejwt.authentication import JWTAuthentication
from rest_framework.permissions import BasePermission
from rest_framework.exceptions import AuthenticationFailed


class IsActiveUser(BasePermission):
    """
    Permission class that checks if user account is active.
    
    Deactivated users will receive a clear error message when attempting API access.
    This permission should be used globally or on protected endpoints.
    """
    
    message = 'Your account has been deactivated. Please contact support for assistance.'
    
    def has_permission(self, request, view):
        """
        Check if the authenticated user has an active account.
        
        Args:
            request: The incoming request
            view: The view being accessed
            
        Returns:
            bool: True if user is active, False otherwise
        """
        # Allow unauthenticated requests (will be caught by IsAuthenticated)
        if not request.user or not request.user.is_authenticated:
            return True
        
        # Check if user is active
        return request.user.is_active


class CustomJWTAuthentication(JWTAuthentication):
    """
    Custom JWT authentication with clear deactivation error message.
    
    Extends the default JWT authentication to provide a user-friendly
    error message when a deactivated user tries to access the API.
    """
    
    def get_user(self, validated_token):
        """
        Get user from validated token and check active status.
        
        Args:
            validated_token: The validated JWT token
            
        Returns:
            User: The authenticated user
            
        Raises:
            AuthenticationFailed: If user account is deactivated
        """
        try:
            user = super().get_user(validated_token)
        except Exception as e:
            # Re-raise any exceptions from parent
            raise e
        
        # Check if user is active and provide custom message
        if not user.is_active:
            exc = AuthenticationFailed(
                'Your account has been deactivated. Please contact support for assistance.'
            )
            exc.default_code = 'account_deactivated'
            raise exc
        
        return user
