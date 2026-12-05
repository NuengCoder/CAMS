"""数据访问层：课程表（course）的 SQL 读写。"""

from __future__ import annotations

import sqlite3
from typing import Any

from database import get_conn


def _row_to_dict(row: sqlite3.Row) -> dict[str, Any]:
    return {key: row[key] for key in row.keys()}


def list_courses() -> list[dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute(
            """
            SELECT id, name, teacher, location, weekday, start_section, end_section, color, note
            FROM course
            ORDER BY weekday ASC, start_section ASC, id ASC
            """
        ).fetchall()
    return [_row_to_dict(row) for row in rows]


def get_course(course_id: int) -> dict[str, Any] | None:
    with get_conn() as conn:
        row = conn.execute(
            """
            SELECT id, name, teacher, location, weekday, start_section, end_section, color, note
            FROM course WHERE id = ?
            """,
            (course_id,),
        ).fetchone()
    return _row_to_dict(row) if row else None


def has_overlap(
    weekday: int, start_section: int, end_section: int, exclude_id: int | None = None
) -> bool:
    """同一时段已有课程则视为冲突。"""
    sql = """
        SELECT 1 FROM course
        WHERE weekday = ? AND start_section <= ? AND end_section >= ?
    """
    params: list[Any] = [weekday, end_section, start_section]
    if exclude_id is not None:
        sql += " AND id != ?"
        params.append(exclude_id)

    with get_conn() as conn:
        return conn.execute(sql, params).fetchone() is not None


def create_course(payload: dict[str, Any]) -> int:
    with get_conn() as conn:
        cursor = conn.execute(
            """
            INSERT INTO course
                (name, teacher, location, weekday, start_section, end_section, color, note)
            VALUES
                (:name, :teacher, :location, :weekday, :start_section, :end_section, :color, :note)
            """,
            payload,
        )
        return int(cursor.lastrowid)


def update_course(course_id: int, fields: dict[str, Any]) -> bool:
    if not fields:
        return False
    assignments = ", ".join(f"{key} = :{key}" for key in fields)
    params = {**fields, "course_id": course_id}
    with get_conn() as conn:
        cursor = conn.execute(f"UPDATE course SET {assignments} WHERE id = :course_id", params)
        return cursor.rowcount > 0


def delete_course(course_id: int) -> bool:
    with get_conn() as conn:
        cursor = conn.execute("DELETE FROM course WHERE id = ?", (course_id,))
        return cursor.rowcount > 0
