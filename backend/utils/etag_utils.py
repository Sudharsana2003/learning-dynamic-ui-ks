"""
ETag utilities for conditional requests.

Computes strong ETags from response payloads and returns 304 when
client cache is valid (If-None-Match).
"""

import hashlib
import json
from typing import Any

from rest_framework.response import Response

from django.core.serializers.json import DjangoJSONEncoder


def _serialize_payload(payload: Any) -> str:
    return json.dumps(
        payload,
        sort_keys=True,
        separators=(",", ":"),
        cls=DjangoJSONEncoder,
    )


def build_etag(payload: Any) -> str:
    serialized = _serialize_payload(payload)
    content_hash = hashlib.md5(
        serialized.encode("utf-8"), usedforsecurity=False
    ).hexdigest()
    return f'"{content_hash}"'


def etag_response(request, payload: Any, status_code: int = 200) -> Response:
    etag = build_etag(payload)
    client_etag = request.META.get("HTTP_IF_NONE_MATCH")

    if client_etag == etag:
        response = Response(status=304)
    else:
        response = Response(payload, status=status_code)

    response["ETag"] = etag
    response["Cache-Control"] = "private, no-cache, must-revalidate"
    return response
