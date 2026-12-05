"""业务异常定义：由接口层统一转换为 HTTP 状态码与统一响应体。"""

from __future__ import annotations


class AppError(Exception):
    """业务层可预期的错误，携带 HTTP 状态码与中文提示。"""

    def __init__(self, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


class NotFoundError(AppError):
    def __init__(self, message: str = "资源不存在") -> None:
        super().__init__(message, 404)


class ConflictError(AppError):
    def __init__(self, message: str = "资源冲突") -> None:
        super().__init__(message, 409)
