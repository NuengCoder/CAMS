"""业务逻辑层：事务的增删改查、报名规则与统计口径。

接口层只做参数接收与响应封装，业务判断全部集中在此处。
"""

from __future__ import annotations

from datetime import datetime
from typing import Any

from dao import affair_dao, user_dao
from schemas import AffairCreate, AffairUpdate, SignupCreate
from service.errors import AppError, ConflictError, NotFoundError

SIGNUP_ENABLED_TYPES = {"activity", "duty"}
MAX_PAGE_SIZE = 50
DEADLINE_FORMATS = ("%Y-%m-%d %H:%M", "%Y-%m-%d %H:%M:%S", "%Y-%m-%d")


def _parse_deadline(value: str | None) -> datetime | None:
    if not value:
        return None
    for fmt in DEADLINE_FORMATS:
        try:
            return datetime.strptime(value, fmt)
        except ValueError:
            continue
    raise AppError("截止时间格式应为 YYYY-MM-DD HH:MM")


def _can_manage(affair: dict[str, Any], operator: dict[str, Any]) -> bool:
    return operator["role"] == "admin" or affair["publisher_id"] == operator["id"]


def list_affairs(
    type_: str | None,
    status: str | None,
    keyword: str | None,
    publisher_id: int | None,
    page: int,
    page_size: int,
) -> dict[str, Any]:
    if page < 1:
        raise AppError("页码必须大于 0")
    if page_size < 1 or page_size > MAX_PAGE_SIZE:
        raise AppError(f"每页条数应在 1 到 {MAX_PAGE_SIZE} 之间")

    keyword = keyword.strip() if keyword else None
    items, total = affair_dao.list_affairs(
        type_=type_ or None,
        status=status or None,
        keyword=keyword or None,
        publisher_id=publisher_id or None,
        page=page,
        page_size=page_size,
    )
    total_pages = max(1, (total + page_size - 1) // page_size)
    return {
        "items": items,
        "pagination": {
            "page": page,
            "page_size": page_size,
            "total": total,
            "total_pages": total_pages,
        },
    }


def get_affair(affair_id: int) -> dict[str, Any]:
    affair = affair_dao.get_affair(affair_id)
    if affair is None:
        raise NotFoundError("事务不存在或已被删除")
    return affair


def create_affair(payload: AffairCreate, operator: dict[str, Any]) -> dict[str, Any]:
    """发布人取自当前登录用户，避免前端伪造身份。"""
    _parse_deadline(payload.deadline)

    data = payload.model_dump()
    data["publisher_id"] = operator["id"]
    new_id = affair_dao.create_affair(data)
    return get_affair(new_id)


def update_affair(
    affair_id: int, payload: AffairUpdate, operator: dict[str, Any]
) -> dict[str, Any]:
    current = get_affair(affair_id)
    if not _can_manage(current, operator):
        raise AppError("只能修改自己发布的事务", 403)

    changes = payload.model_dump(exclude_unset=True)
    if not changes:
        raise AppError("没有需要更新的字段")

    if "deadline" in changes:
        _parse_deadline(changes["deadline"])
    if "title" in changes and (changes["title"] is None or len(changes["title"]) < 2):
        raise AppError("标题至少 2 个字符")

    affair_dao.update_affair(affair_id, changes)
    return get_affair(affair_id)


def delete_affair(affair_id: int, operator: dict[str, Any]) -> None:
    current = get_affair(affair_id)
    if not _can_manage(current, operator):
        raise AppError("只能删除自己发布的事务", 403)
    affair_dao.delete_affair(affair_id)


def list_signups(affair_id: int) -> dict[str, Any]:
    get_affair(affair_id)
    return {"items": affair_dao.list_signups(affair_id)}


def signup(affair_id: int, payload: SignupCreate, operator: dict[str, Any]) -> dict[str, Any]:
    affair = get_affair(affair_id)

    if affair["type"] not in SIGNUP_ENABLED_TYPES:
        raise AppError("该类型事务不支持报名")
    if affair["status"] != "open":
        raise AppError("事务已关闭，无法继续报名")

    deadline = _parse_deadline(affair["deadline"])
    if deadline and datetime.now() > deadline:
        raise AppError("报名已截止")

    existing = {item["user_id"] for item in affair_dao.list_signups(affair_id)}
    if operator["id"] in existing:
        raise ConflictError("你已报名该事务，请勿重复提交")

    affair_dao.add_signup(affair_id, operator["id"], payload.remark)
    return {"items": affair_dao.list_signups(affair_id)}


def cancel_signup(affair_id: int, user_id: int, operator: dict[str, Any]) -> dict[str, Any]:
    get_affair(affair_id)
    if user_id != operator["id"] and operator["role"] != "admin":
        raise AppError("只能取消自己的报名", 403)

    if not affair_dao.remove_signup(affair_id, user_id):
        raise NotFoundError("未找到该成员的报名记录")
    return {"items": affair_dao.list_signups(affair_id)}


def stats() -> dict[str, Any]:
    data = affair_dao.stats()
    members = user_dao.count_by_status()
    data["members"] = {
        "total": sum(members.values()),
        "active": members.get("active", 0),
        "pending": members.get("pending", 0),
    }
    return data
