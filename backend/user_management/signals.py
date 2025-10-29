"""
Signals for tracking user activities
"""
from django.contrib.auth.signals import user_logged_in
from django.dispatch import receiver
from .models import LoginHistory


def get_client_ip(request):
    """Extract client IP from request"""
    x_forwarded_for = request.META.get('HTTP_X_FORWARDED_FOR')
    if x_forwarded_for:
        ip = x_forwarded_for.split(',')[0]
    else:
        ip = request.META.get('REMOTE_ADDR')
    return ip


def parse_user_agent(user_agent_string):
    """Parse user agent to extract device, browser, and OS info"""
    user_agent_string = user_agent_string.lower()
    
    # Device type
    device_type = 'desktop'
    if 'mobile' in user_agent_string or 'android' in user_agent_string:
        device_type = 'mobile'
    elif 'tablet' in user_agent_string or 'ipad' in user_agent_string:
        device_type = 'tablet'
    
    # Browser
    browser = 'Unknown'
    if 'chrome' in user_agent_string and 'edg' not in user_agent_string:
        browser = 'Chrome'
    elif 'safari' in user_agent_string and 'chrome' not in user_agent_string:
        browser = 'Safari'
    elif 'firefox' in user_agent_string:
        browser = 'Firefox'
    elif 'edg' in user_agent_string:
        browser = 'Edge'
    elif 'opera' in user_agent_string or 'opr' in user_agent_string:
        browser = 'Opera'
    
    # OS
    os = 'Unknown'
    if 'windows' in user_agent_string:
        os = 'Windows'
    elif 'mac' in user_agent_string and 'iphone' not in user_agent_string and 'ipad' not in user_agent_string:
        os = 'macOS'
    elif 'linux' in user_agent_string and 'android' not in user_agent_string:
        os = 'Linux'
    elif 'android' in user_agent_string:
        os = 'Android'
    elif 'iphone' in user_agent_string or 'ipad' in user_agent_string:
        os = 'iOS'
    
    return device_type, browser, os


@receiver(user_logged_in)
def log_user_login(sender, request, user, **kwargs):
    """Log user login activity"""
    try:
        ip_address = get_client_ip(request)
        user_agent = request.META.get('HTTP_USER_AGENT', '')
        device_type, browser, os = parse_user_agent(user_agent)
        
        LoginHistory.objects.create(
            user=user,
            ip_address=ip_address,
            user_agent=user_agent,
            device_type=device_type,
            browser=browser,
            os=os,
            success=True
        )
    except Exception as e:
        # Don't let login tracking failure break the login process
        import logging
        logger = logging.getLogger(__name__)
        logger.error(f"Failed to log user login: {str(e)}")
