from django.utils import translation


class AdminDashboardLocaleMiddleware:
    """
    Middleware to ensure admin dashboard always uses English language.
    """

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        is_admin = request.path.startswith("/dashboard/") or request.path.startswith(
            "/admin/"
        )

        if is_admin:
            translation.deactivate()
            translation.activate("en")

        try:
            response = self.get_response(request)
        finally:
            if is_admin:
                translation.deactivate()

        return response
