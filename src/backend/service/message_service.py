"""业务逻辑层：班级聊天的读取与发送。"""

from __future__ import annotations

from typing import Any

from dao import message_dao
from schemas import MessageCreate
from service.errors import AppError, NotFoundError

MAX_LIMIT = 200
DEFAULT_LIMIT = 80


def list_messages(after_id: int, limit: int) -> dict[str, Any]:
    if after_id < 0:
        raise AppError("消息编号不能为负数")
    limit = max(1, min(limit or DEFAULT_LIMIT, MAX_LIMIT))

    items = message_dao.list_messages(after_id, limit)
    return {
        "items": items,
        "last_id": items[-1]["id"] if items else after_id,
        "total": message_dao.count_messages(),
    }


def send_message(payload: MessageCreate, operator: dict[str, Any]) -> dict[str, Any]:
    message_id = message_dao.create_message(operator["id"], payload.content)
    message = message_dao.get_message(message_id)
    if message is None:
        raise AppError("消息发送失败，请重试")
    return message


def delete_message(message_id: int, operator: dict[str, Any]) -> None:
    message = message_dao.get_message(message_id)
    if message is None:
        raise NotFoundError("消息不存在或已被删除")
    if message["user_id"] != operator["id"] and operator["role"] != "admin":
        raise AppError("只能删除自己发送的消息", 403)

    message_dao.delete_message(message_id)
