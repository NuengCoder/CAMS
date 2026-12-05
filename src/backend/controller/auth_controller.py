"""接口层：注册、登录、退出与当前用户（/api/auth）。"""

from __future__ import annotations

from fastapi import APIRouter, Depends

from deps import get_current_user, get_token
from schemas import LoginRequest, RegisterRequest, ok
from service import auth_service

router = APIRouter(prefix="/api/auth", tags=["账号"])


@router.post("/register", status_code=201, summary="提交注册申请")
def register(payload: RegisterRequest) -> dict:
    result = auth_service.register(payload)
    return ok(result, "注册申请已提交，等待管理员审核")


@router.post("/login", summary="登录")
def login(payload: LoginRequest) -> dict:
    return ok(auth_service.login(payload), "登录成功")


@router.post("/logout", summary="退出登录")
def logout(token: str = Depends(get_token)) -> dict:
    auth_service.logout(token)
    return ok(None, "已退出登录")


@router.get("/me", summary="当前登录用户")
def me(user: dict = Depends(get_current_user)) -> dict:
    return ok(user)
