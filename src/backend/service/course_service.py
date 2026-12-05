"""业务逻辑层：课程表的查询与维护。"""

from __future__ import annotations

from typing import Any

from dao import course_dao
from schemas import CourseCreate, CourseUpdate
from service.errors import AppError, ConflictError, NotFoundError

WEEKDAY_LABEL = {1: "周一", 2: "周二", 3: "周三", 4: "周四", 5: "周五", 6: "周六", 7: "周日"}


def list_courses() -> dict[str, Any]:
    return {"items": course_dao.list_courses()}


def get_course(course_id: int) -> dict[str, Any]:
    course = course_dao.get_course(course_id)
    if course is None:
        raise NotFoundError("课程不存在或已被删除")
    return course


def _validate_slot(weekday: int, start_section: int, end_section: int, exclude_id: int | None) -> None:
    if end_section < start_section:
        raise AppError("结束节次不能早于开始节次")
    if course_dao.has_overlap(weekday, start_section, end_section, exclude_id):
        label = WEEKDAY_LABEL.get(weekday, f"周{weekday}")
        raise ConflictError(f"{label}第 {start_section} 至 {end_section} 节已有课程，请先调整")


def create_course(payload: CourseCreate) -> dict[str, Any]:
    _validate_slot(payload.weekday, payload.start_section, payload.end_section, None)
    course_id = course_dao.create_course(payload.model_dump())
    return get_course(course_id)


def update_course(course_id: int, payload: CourseUpdate) -> dict[str, Any]:
    current = get_course(course_id)
    changes = payload.model_dump(exclude_unset=True)
    if not changes:
        raise AppError("没有需要更新的字段")

    merged = {
        "weekday": changes.get("weekday", current["weekday"]),
        "start_section": changes.get("start_section", current["start_section"]),
        "end_section": changes.get("end_section", current["end_section"]),
    }
    _validate_slot(
        merged["weekday"], merged["start_section"], merged["end_section"], course_id
    )

    if "name" in changes and not changes["name"]:
        raise AppError("课程名称不能为空")

    course_dao.update_course(course_id, changes)
    return get_course(course_id)


def delete_course(course_id: int) -> None:
    if not course_dao.delete_course(course_id):
        raise NotFoundError("课程不存在或已被删除")
