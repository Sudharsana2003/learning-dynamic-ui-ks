"""
Common request utility functions for extracting client information.
"""
from typing import Optional


def get_client_ip(request) -> Optional[str]:
    """
    Extract client IP from request headers, stripping port if present.
    
    Handles various proxy configurations (Azure Front Door, Application Gateway, etc.)
    and ensures the IP is compatible with PostgreSQL's inet type.
    
    Args:
        request: Django HTTP request object
        
    Returns:
        Clean IP address string without port, or None if not available
    """
    if request is None:
        return None
    
    # Try X-Forwarded-For header first (set by proxies/load balancers)
    x_forwarded_for = request.META.get('HTTP_X_FORWARDED_FOR')
    if x_forwarded_for:
        # Take the first IP in the chain (original client)
        ip = x_forwarded_for.split(',')[0].strip()
    else:
        # Fall back to REMOTE_ADDR
        ip = request.META.get('REMOTE_ADDR')
    
    if not ip:
        return None
    
    # Strip port number if present (e.g., "192.168.1.1:12345" -> "192.168.1.1")
    # This is required for PostgreSQL inet type compatibility
    if ':' in ip:
        # Handle IPv4 with port (contains only one colon)
        if ip.count(':') == 1:
            ip = ip.split(':')[0]
        # Handle IPv6 with port (format: [::1]:port)
        elif ip.startswith('[') and ']:' in ip:
            ip = ip.split(']:')[0][1:]  # Remove brackets and port
    
    return ip
