"""接口层：班级事务资源（/api/affairs）。

RESTful 约定：URI 表示资源，HTTP 方法表示操作，JSON 承载数据。
写操作要求登录，发布人身份由令牌解析，前端无法伪造。
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Response

from deps import get_current_user
from schemas import AffairCreate, AffairUpdate, SignupCreate, ok
from service import affair_service

router = APIRouter(prefix="/api/affairs", tags=["班级事务"])


@router.get("", summary="事务列表（支持筛选与分页）")
def list_affairs(
    type_: str | None = Query(default=None, alias="type", description="事务类型"),
    status: str | None = Query(default=None, description="事务状态"),
    keyword: str | None = Query(default=None, description="标题 / 内容 / 发布人关键词"),
    publisher_id: int | None = Query(default=None, description="发布人编号"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=8, ge=1, le=50),
    _: dict = Depends(get_current_user),
) -> dict:
    return ok(affair_service.list_affairs(type_, status, keyword, publisher_id, page, page_size))


@router.get("/stats", summary="事务统计概览")
def stats(_: dict = Depends(get_current_user)) -> dict:
    return ok(affair_service.stats())


@router.get("/{affair_id}", summary="事务详情")
def get_affair(affair_id: int, _: dict = Depends(get_current_user)) -> dict:
    return ok(affair_service.get_affair(affair_id))


@router.post("", status_code=201, summary="新增事务")
def create_affair(payload: AffairCreate, user: dict = Depends(get_current_user)) -> dict:
    return ok(affair_service.create_affair(payload, user), "事务创建成功")


@router.put("/{affair_id}", summary="修改事务")
def update_affair(
    affair_id: int, payload: AffairUpdate, user: dict = Depends(get_current_user)
) -> dict:
    return ok(affair_service.update_affair(affair_id, payload, user), "事务更新成功")


@router.delete("/{affair_id}", status_code=204, summary="删除事务")
def delete_affair(affair_id: int, user: dict = Depends(get_current_user)) -> Response:
    affair_service.delete_affair(affair_id, user)
    return Response(status_code=204)


@router.get("/{affair_id}/signups", summary="报名名单")
def list_signups(affair_id: int, _: dict = Depends(get_current_user)) -> dict:
    return ok(affair_service.list_signups(affair_id))


@router.post("/{affair_id}/signups", status_code=201, summary="当前用户报名")
def create_signup(
    affair_id: int, payload: SignupCreate, user: dict = Depends(get_current_user)
) -> dict:
    return ok(affair_service.signup(affair_id, payload, user), "报名成功")


@router.delete("/{affair_id}/signups/{user_id}", summary="取消报名")
def delete_signup(
    affair_id: int, user_id: int, user: dict = Depends(get_current_user)
) -> dict:
    return ok(affair_service.cancel_signup(affair_id, user_id, user), "已取消报名")
