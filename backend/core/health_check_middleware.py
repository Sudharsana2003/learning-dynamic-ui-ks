from django.http import HttpResponse


class AzureHealthCheckMiddleware:
    """Respond to Azure health check probes before host validation."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if request.path == "/robots933456.txt":
            return HttpResponse("OK", status=200)
        return self.get_response(request)
