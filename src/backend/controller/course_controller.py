"""接口层：课程表资源（/api/courses）。读取对全体成员开放，维护限管理员与班委。"""

from __future__ import annotations

from fastapi import APIRouter, Depends, Response

from deps import get_current_user, require_staff
from schemas import CourseCreate, CourseUpdate, ok
from service import course_service

router = APIRouter(prefix="/api/courses", tags=["课程表"])


@router.get("", summary="本周课程")
def list_courses(_: dict = Depends(get_current_user)) -> dict:
    return ok(course_service.list_courses())


@router.get("/{course_id}", summary="课程详情")
def get_course(course_id: int, _: dict = Depends(get_current_user)) -> dict:
    return ok(course_service.get_course(course_id))


@router.post("", status_code=201, summary="添加课程")
def create_course(payload: CourseCreate, _: dict = Depends(require_staff)) -> dict:
    return ok(course_service.create_course(payload), "课程已添加")


@router.put("/{course_id}", summary="修改课程")
def update_course(
    course_id: int, payload: CourseUpdate, _: dict = Depends(require_staff)
) -> dict:
    return ok(course_service.update_course(course_id, payload), "课程已更新")


@router.delete("/{course_id}", status_code=204, summary="删除课程")
def delete_course(course_id: int, _: dict = Depends(require_staff)) -> Response:
    course_service.delete_course(course_id)
    return Response(status_code=204)
