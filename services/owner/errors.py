"""One error envelope for every route: {"error": {"code", "message", "traceId"}}. English codes only."""
from fastapi import Request
from fastapi.responses import JSONResponse


class ApiError(Exception):
    def __init__(self, status: int, code: str, message: str) -> None:
        super().__init__(code)
        self.status = status
        self.code = code
        self.message = message


def trace_id_of(request: Request) -> str:
    return getattr(request.state, "trace_id", "-")


def error_response(request: Request, status: int, code: str, message: str) -> JSONResponse:
    tid = trace_id_of(request)
    return JSONResponse({"error": {"code": code, "message": message, "traceId": tid}}, status_code=status,
                        headers={"X-Trace-Id": tid})


_HTTP_CODES = {400: "BAD_REQUEST", 401: "UNAUTHORIZED", 403: "FORBIDDEN", 404: "NOT_FOUND",
               405: "METHOD_NOT_ALLOWED", 413: "FILE_TOO_LARGE", 415: "UNSUPPORTED_MEDIA_TYPE"}


def http_code(status: int) -> str:
    return _HTTP_CODES.get(status, "ERROR")
