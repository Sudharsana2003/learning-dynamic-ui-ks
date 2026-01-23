from rest_framework.throttling import SimpleRateThrottle


class WebSupportTicketThrottle(SimpleRateThrottle):
    """
    Rate limit: 2 requests per 10 minutes per IP address for web support form.
    Since DRF doesn't support "X/10m" format, we use a custom implementation.
    """

    scope = "web_support_ticket"
    rate = "2/10min"  # Custom rate - will be parsed in parse_rate

    def get_cache_key(self, request, view):
        """Create cache key based on IP address for anonymous users"""
        # view parameter required by parent class signature
        if request.user and request.user.is_authenticated:
            return None  # Don't throttle authenticated users

        # Get IP address
        x_forwarded_for = request.META.get("HTTP_X_FORWARDED_FOR")
        if x_forwarded_for:
            ip = x_forwarded_for.split(",")[0].strip()
        else:
            ip = request.META.get("REMOTE_ADDR")

        return f"throttle_{self.scope}_{ip}"

    def parse_rate(self, rate):
        """
        Override to support custom rate format like "2/10min"
        Returns tuple of (num_requests, duration_in_seconds)
        """
        if rate is None:
            return (None, None)

        num, period = rate.split("/")
        num_requests = int(num)

        # Handle standard periods
        if period == "s":
            duration = 1
        elif period == "m" or period == "min":
            duration = 60
        elif period == "h" or period == "hour":
            duration = 3600
        elif period == "d" or period == "day":
            duration = 86400
        # Handle custom periods like "10min"
        elif period.endswith("min"):
            minutes = int(period.replace("min", ""))
            duration = minutes * 60
        elif period.endswith("hour"):
            hours = int(period.replace("hour", ""))
            duration = hours * 3600
        else:
            raise ValueError(f"Invalid rate period: {period}")

        return (num_requests, duration)
