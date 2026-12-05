"""接口层依赖：从请求头解析令牌并校验身份与角色。"""

from __future__ import annotations

from fastapi import Depends, Header

from service import auth_service
from service.errors import AppError

BEARER_PREFIX = "bearer "


def _read_token(authorization: str | None) -> str:
    if not authorization or not authorization.lower().startswith(BEARER_PREFIX):
        raise AppError("请先登录后再操作", 401)
    token = authorization[len(BEARER_PREFIX) :].strip()
    if not token:
        raise AppError("请先登录后再操作", 401)
    return token


def get_current_user(authorization: str | None = Header(default=None)) -> dict:
    return auth_service.current_user(_read_token(authorization))


def get_token(authorization: str | None = Header(default=None)) -> str:
    return _read_token(authorization)


def require_admin(user: dict = Depends(get_current_user)) -> dict:
    if user["role"] != "admin":
        raise AppError("仅管理员可执行该操作", 403)
    return user


def require_staff(user: dict = Depends(get_current_user)) -> dict:
    """管理员与班委：可审核注册申请、维护课程表。"""
    if user["role"] not in {"admin", "committee"}:
        raise AppError("仅管理员或班委可执行该操作", 403)
    return user


def is_staff(user: dict) -> bool:
    return user.get("role") in {"admin", "committee"}
