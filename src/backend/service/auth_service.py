"""业务逻辑层：注册、登录、会话与身份校验。"""

from __future__ import annotations

import sqlite3
from datetime import datetime, timedelta
from typing import Any

from dao import session_dao, user_dao
from schemas import LoginRequest, RegisterRequest
from security import hash_password, new_token, verify_password
from service.errors import AppError, ConflictError

TOKEN_TTL_DAYS = 7


def _public(user: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": user["id"],
        "student_no": user["student_no"],
        "name": user["name"],
        "role": user["role"],
        "status": user["status"],
        "class_name": user["class_name"],
        "created_at": user.get("created_at"),
        "approved_at": user.get("approved_at"),
    }


def register(payload: RegisterRequest) -> dict[str, Any]:
    """提交注册申请，状态为 pending，需管理员审核通过后方可登录。

    注册统一按学生创建，班委与管理员由管理员在成员管理中授予，
    避免自助注册时自行提权。
    """
    if user_dao.student_no_exists(payload.student_no):
        raise ConflictError("该学号已提交过申请，请直接登录或联系管理员")

    data = {
        "student_no": payload.student_no,
        "name": payload.name,
        "password_hash": hash_password(payload.password),
        "role": "student",
        "status": "pending",
        "class_name": payload.class_name,
        "approved_at": None,
    }

    try:
        user_id = user_dao.create_user(data)
    except sqlite3.IntegrityError as exc:
        raise ConflictError("该学号已存在") from exc

    user = user_dao.get_user(user_id)
    return {"user": user, "message": "注册申请已提交，等待管理员审核"}


def login(payload: LoginRequest) -> dict[str, Any]:
    user = user_dao.get_by_student_no(payload.student_no.strip())
    if user is None or not verify_password(payload.password, user["password_hash"]):
        raise AppError("学号或密码不正确", 401)

    status = user["status"]
    if status == "pending":
        raise AppError("账号正在等待管理员审核，请耐心等待", 403)
    if status == "rejected":
        raise AppError("注册申请未通过审核，请联系管理员", 403)
    if status == "disabled":
        raise AppError("账号已被停用，请联系管理员", 403)

    session_dao.purge_expired()
    token = new_token()
    expires_at = (datetime.now() + timedelta(days=TOKEN_TTL_DAYS)).strftime("%Y-%m-%d %H:%M:%S")
    session_dao.create_session(token, user["id"], expires_at)

    return {"token": token, "expires_at": expires_at, "user": _public(user)}


def logout(token: str) -> None:
    session_dao.delete_session(token)


def current_user(token: str) -> dict[str, Any]:
    user = session_dao.find_user_by_token(token)
    if user is None:
        raise AppError("登录状态已失效，请重新登录", 401)
    if user["status"] != "active":
        raise AppError("账号不可用，请联系管理员", 403)
    return user


def change_password(user: dict[str, Any], old_password: str, new_password: str) -> None:
    stored = user_dao.get_by_student_no(user["student_no"])
    if stored is None or not verify_password(old_password, stored["password_hash"]):
        raise AppError("原密码不正确")
    if len(new_password) < 6:
        raise AppError("新密码至少 6 个字符")

    user_dao.update_user(user["id"], {"password_hash": hash_password(new_password)})
    session_dao.delete_user_sessions(user["id"])
