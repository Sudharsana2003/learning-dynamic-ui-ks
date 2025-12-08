"""
JWT-aware request signal handler for django-easy-audit.
Authenticates JWT tokens before RequestEvent creation.
"""
import re
from importlib import import_module

from django.conf import settings
from django.contrib.auth import SESSION_KEY as AUTH_SESSION_KEY
from django.contrib.auth import get_user_model
from django.core.signals import request_started
from django.http.cookie import SimpleCookie
from django.utils import timezone
from django.utils.module_loading import import_string

from easyaudit.settings import (
    LOGGING_BACKEND,
    REGISTERED_URLS,
    REMOTE_ADDR_HEADER,
    UNREGISTERED_URLS,
    WATCH_REQUEST_EVENTS,
)
from user_management.authentication import CustomJWTAuthentication

session_engine = import_module(settings.SESSION_ENGINE)
audit_logger = import_string(LOGGING_BACKEND)()


def should_log_url(url):
    """Check if URL should be logged based on REGISTERED/UNREGISTERED_URLS."""
    for pattern_str in UNREGISTERED_URLS:
        if re.compile(pattern_str).match(url):
            return False
    
    if REGISTERED_URLS:
        return any(re.compile(p).match(url) for p in REGISTERED_URLS)
    
    return True


def jwt_patched_request_started_handler(sender, **kwargs):
    """
    Patched request_started handler with JWT support.
    Checks JWT tokens (API) and session cookies (admin).
    """
    environ = kwargs.get("environ")
    
    if environ:
        path = environ["PATH_INFO"]
        method = environ["REQUEST_METHOD"]
        query_string = environ["QUERY_STRING"]
        remote_ip = environ.get(REMOTE_ADDR_HEADER)
        auth_header = environ.get("HTTP_AUTHORIZATION")
        cookie_string = environ.get("HTTP_COOKIE")
    else:
        # ASGI/WebSocket support (minimal usage)
        scope = kwargs.get("scope", {})
        path = scope.get("path", "/")
        method = scope.get("method", "GET")
        query_string = scope.get("query_string", b"")
        remote_ip = next(iter(scope.get("client", ("0.0.0.0",))))
        
        headers = dict(scope.get("headers", []))
        auth_header = headers.get(b"authorization", b"")
        cookie_string = headers.get(b"cookie", b"")
        
        if isinstance(auth_header, bytes):
            auth_header = auth_header.decode("utf-8")
        if isinstance(cookie_string, bytes):
            cookie_string = cookie_string.decode("utf-8")

    if not should_log_url(path):
        return

    user = None
    
    # Try JWT authentication first
    if auth_header and auth_header.startswith("Bearer "):
        try:
            class MockRequest:
                META = {"HTTP_AUTHORIZATION": auth_header}
            
            jwt_auth = CustomJWTAuthentication()
            auth_result = jwt_auth.authenticate(MockRequest())
            
            if auth_result:
                user = auth_result[0]
        except Exception:
            pass  # Fall back to session auth
    
    # Try session authentication
    if not user and cookie_string:
        cookie = SimpleCookie()
        cookie.load(cookie_string)
        
        if settings.SESSION_COOKIE_NAME in cookie:
            session_id = cookie[settings.SESSION_COOKIE_NAME].value
            try:
                session = session_engine.SessionStore(session_key=session_id).load()
                if AUTH_SESSION_KEY in session:
                    user_id = session[AUTH_SESSION_KEY]
                    user = get_user_model().objects.get(id=user_id)
            except Exception:
                pass

    # Create audit log entry
    audit_logger.request({
        "url": path,
        "method": method,
        "query_string": query_string,
        "user_id": user.id if user else None,
        "remote_ip": remote_ip,
        "datetime": timezone.now(),
    })


def register_jwt_patched_signal():
    """
    Disconnect the original easyaudit signal and connect our patched version.
    Call this in your app's ready() method.
    """
    if WATCH_REQUEST_EVENTS:
        # Disconnect the original signal
        request_started.disconnect(dispatch_uid="easy_audit_signals_request_started")
        
        # Connect our patched version
        request_started.connect(
            jwt_patched_request_started_handler,
            dispatch_uid="jwt_patched_easy_audit_signals_request_started"
        )
