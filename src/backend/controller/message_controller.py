"""接口层：班级聊天（/api/messages）。"""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query

from deps import get_current_user
from schemas import MessageCreate, ok
from service import message_service

router = APIRouter(prefix="/api/messages", tags=["班级聊天"])


@router.get("", summary="消息列表（增量拉取）")
def list_messages(
    after_id: int = Query(default=0, ge=0, description="只取该编号之后的消息，0 表示取最近若干条"),
    limit: int = Query(default=80, ge=1, le=200),
    _: dict = Depends(get_current_user),
) -> dict:
    return ok(message_service.list_messages(after_id, limit))


@router.post("", status_code=201, summary="发送消息")
def send_message(payload: MessageCreate, user: dict = Depends(get_current_user)) -> dict:
    return ok(message_service.send_message(payload, user), "已发送")


@router.delete("/{message_id}", summary="撤回消息")
def delete_message(message_id: int, user: dict = Depends(get_current_user)) -> dict:
    message_service.delete_message(message_id, user)
    return ok(None, "消息已撤回")
