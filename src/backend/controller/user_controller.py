"""接口层：班级成员资源（/api/users）。

查询对已登录成员开放，新增、审核、改角色与删除仅管理员可操作。
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query

from deps import get_current_user, require_admin, require_staff
from schemas import UserCreate, UserUpdate, ok
from service import user_service

router = APIRouter(prefix="/api/users", tags=["班级成员"])


@router.get("", summary="成员列表")
def list_users(
    status: str | None = Query(default=None, description="pending / active / rejected / disabled"),
    user: dict = Depends(get_current_user),
) -> dict:
    staff = user["role"] in {"admin", "committee"}
    return ok(user_service.list_users(status, staff))


@router.get("/{user_id}", summary="成员详情")
def get_user(user_id: int, _: dict = Depends(get_current_user)) -> dict:
    return ok(user_service.get_user(user_id))


@router.post("", status_code=201, summary="管理员新增成员")
def create_user(payload: UserCreate, _: dict = Depends(require_admin)) -> dict:
    return ok(user_service.create_user(payload), "成员已添加")


@router.put("/{user_id}", summary="管理员修改成员角色或状态")
def update_user(
    user_id: int, payload: UserUpdate, admin: dict = Depends(require_admin)
) -> dict:
    return ok(user_service.update_user(user_id, payload, admin), "成员信息已更新")


@router.post("/{user_id}/approve", summary="通过注册申请（管理员或班委）")
def approve(user_id: int, staff: dict = Depends(require_staff)) -> dict:
    return ok(user_service.approve(user_id, staff), "已通过该成员的注册申请")


@router.post("/{user_id}/reject", summary="拒绝注册申请（管理员或班委）")
def reject(user_id: int, staff: dict = Depends(require_staff)) -> dict:
    return ok(user_service.reject(user_id, staff), "已拒绝该成员的注册申请")


@router.delete("/{user_id}", summary="管理员删除成员")
def delete_user(user_id: int, admin: dict = Depends(require_admin)) -> dict:
    user_service.delete_user(user_id, admin)
    return ok(None, "成员已移除")
