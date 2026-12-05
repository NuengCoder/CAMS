"""业务逻辑层：班级成员的查询、新增与审核。"""

from __future__ import annotations

import sqlite3
from datetime import datetime
from typing import Any

from dao import session_dao, user_dao
from schemas import UserCreate, UserUpdate
from security import hash_password
from service.errors import AppError, ConflictError, NotFoundError


def _count_admins() -> int:
    return sum(1 for user in user_dao.list_users() if user["role"] == "admin" and user["status"] == "active")


def list_users(status: str | None, staff: bool = True) -> dict[str, Any]:
    """普通成员看不到待审核名单，也无法按待审核筛选。"""
    if not staff:
        if status == "pending":
            raise AppError("仅管理员或班委可查看待审核申请", 403)
        items = user_dao.list_users(status or None, include_pending=False)
        summary = {
            "total": len(items),
            "active": sum(1 for item in items if item["status"] == "active"),
            "pending": 0,
            "rejected": sum(1 for item in items if item["status"] == "rejected"),
            "disabled": sum(1 for item in items if item["status"] == "disabled"),
        }
        return {"items": items, "summary": summary}

    items = user_dao.list_users(status or None)
    summary = user_dao.count_by_status()
    return {
        "items": items,
        "summary": {
            "total": sum(summary.values()),
            "active": summary.get("active", 0),
            "pending": summary.get("pending", 0),
            "rejected": summary.get("rejected", 0),
            "disabled": summary.get("disabled", 0),
        },
    }


def get_user(user_id: int) -> dict[str, Any]:
    user = user_dao.get_user(user_id)
    if user is None:
        raise NotFoundError("班级成员不存在")
    return user


def create_user(payload: UserCreate) -> dict[str, Any]:
    """管理员直接添加成员，账号立即生效。"""
    if user_dao.student_no_exists(payload.student_no):
        raise ConflictError("学号已存在")

    data = {
        "student_no": payload.student_no,
        "name": payload.name,
        "password_hash": hash_password(payload.password),
        "role": payload.role,
        "status": "active",
        "class_name": payload.class_name,
        "approved_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
    }

    try:
        user_id = user_dao.create_user(data)
    except sqlite3.IntegrityError as exc:
        raise ConflictError("学号已存在") from exc

    return get_user(user_id)


def update_user(user_id: int, payload: UserUpdate, operator: dict[str, Any]) -> dict[str, Any]:
    user = get_user(user_id)
    changes = payload.model_dump(exclude_unset=True)
    if not changes:
        raise AppError("没有需要更新的字段")

    if user_id == operator["id"] and ("role" in changes or "status" in changes):
        raise AppError("不能修改自己的角色或状态")

    if changes.get("role") and changes["role"] != "admin" and user["role"] == "admin":
        if _count_admins() <= 1:
            raise AppError("系统至少需要保留一名管理员")

    if changes.get("status") == "active" and user["status"] == "pending":
        changes["approved_at"] = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    if changes.get("status") in {"disabled", "rejected"}:
        session_dao.delete_user_sessions(user_id)

    user_dao.update_user(user_id, changes)
    return get_user(user_id)


def approve(user_id: int, operator: dict[str, Any]) -> dict[str, Any]:
    user = get_user(user_id)
    if user["status"] != "pending":
        raise AppError("该成员不在待审核状态")
    return update_user(
        user_id,
        UserUpdate(status="active"),
        operator,
    )


def reject(user_id: int, operator: dict[str, Any]) -> dict[str, Any]:
    user = get_user(user_id)
    if user["status"] != "pending":
        raise AppError("该成员不在待审核状态")
    return update_user(user_id, UserUpdate(status="rejected"), operator)


def delete_user(user_id: int, operator: dict[str, Any]) -> None:
    user = get_user(user_id)
    if user_id == operator["id"]:
        raise AppError("不能删除自己的账号")

    published = user_dao.published_affairs(user_id)
    if published:
        raise ConflictError(f"该成员已发布 {published} 条事务，请先删除或移交后再移除账号")

    if user["role"] == "admin" and _count_admins() <= 1:
        raise AppError("系统至少需要保留一名管理员")

    session_dao.delete_user_sessions(user_id)
    user_dao.delete_user(user_id)
