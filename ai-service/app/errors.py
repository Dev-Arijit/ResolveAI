from fastapi.responses import JSONResponse


class ServiceError(Exception):
    def __init__(self, status, code, message):
        super().__init__(code)
        self.status = status
        self.code = code
        self.message = message


def failure(status, code, message):
    return JSONResponse(
        {"success": False, "error": {"code": code, "message": message}},
        status_code=status, headers={"Cache-Control": "no-store"},
    )

