"""数据访问层：事务（affair）与报名（affair_signup）的 SQL 读写。

本层只负责拼装 SQL 与返回字典，不做业务判断。
"""

from __future__ import annotations

import sqlite3
from typing import Any

from database import get_conn

BASE_SELECT = """
    SELECT a.id, a.title, a.description, a.type, a.publisher_id,
           a.location, a.deadline, a.status, a.created_at, a.updated_at,
           u.name AS publisher_name, u.role AS publisher_role,
           (SELECT COUNT(*) FROM affair_signup s WHERE s.affair_id = a.id) AS signup_count
    FROM affair a
    JOIN user u ON u.id = a.publisher_id
"""


def _row_to_dict(row: sqlite3.Row) -> dict[str, Any]:
    return {key: row[key] for key in row.keys()}


def _build_filters(
    type_: str | None,
    status: str | None,
    keyword: str | None,
    publisher_id: int | None,
) -> tuple[str, list[Any]]:
    clauses: list[str] = []
    params: list[Any] = []

    if type_:
        clauses.append("a.type = ?")
        params.append(type_)
    if status:
        clauses.append("a.status = ?")
        params.append(status)
    if publisher_id:
        clauses.append("a.publisher_id = ?")
        params.append(publisher_id)
    if keyword:
        clauses.append("(a.title LIKE ? OR a.description LIKE ? OR u.name LIKE ?)")
        like = f"%{keyword}%"
        params.extend([like, like, like])

    where = f" WHERE {' AND '.join(clauses)}" if clauses else ""
    return where, params


def list_affairs(
    type_: str | None,
    status: str | None,
    keyword: str | None,
    publisher_id: int | None,
    page: int,
    page_size: int,
) -> tuple[list[dict[str, Any]], int]:
    where, params = _build_filters(type_, status, keyword, publisher_id)
    offset = (page - 1) * page_size

    with get_conn() as conn:
        total = conn.execute(
            f"SELECT COUNT(*) FROM affair a JOIN user u ON u.id = a.publisher_id{where}",
            params,
        ).fetchone()[0]

        rows = conn.execute(
            f"{BASE_SELECT}{where} ORDER BY a.created_at DESC, a.id DESC LIMIT ? OFFSET ?",
            [*params, page_size, offset],
        ).fetchall()

    return [_row_to_dict(row) for row in rows], int(total)


def get_affair(affair_id: int) -> dict[str, Any] | None:
    with get_conn() as conn:
        row = conn.execute(f"{BASE_SELECT} WHERE a.id = ?", (affair_id,)).fetchone()
    return _row_to_dict(row) if row else None


def create_affair(payload: dict[str, Any]) -> int:
    with get_conn() as conn:
        cursor = conn.execute(
            """
            INSERT INTO affair
                (title, description, type, publisher_id, location, deadline, status)
            VALUES
                (:title, :description, :type, :publisher_id, :location, :deadline, :status)
            """,
            payload,
        )
        return int(cursor.lastrowid)


def update_affair(affair_id: int, payload: dict[str, Any]) -> bool:
    if not payload:
        return False
    assignments = ", ".join(f"{key} = :{key}" for key in payload)
    payload = {**payload, "affair_id": affair_id}

    with get_conn() as conn:
        cursor = conn.execute(
            f"UPDATE affair SET {assignments}, updated_at = datetime('now', 'localtime') "
            "WHERE id = :affair_id",
            payload,
        )
        return cursor.rowcount > 0


def delete_affair(affair_id: int) -> bool:
    with get_conn() as conn:
        cursor = conn.execute("DELETE FROM affair WHERE id = ?", (affair_id,))
        return cursor.rowcount > 0


def list_signups(affair_id: int) -> list[dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute(
            """
            SELECT s.id, s.user_id, s.remark, s.created_at,
                   u.name, u.student_no, u.role
            FROM affair_signup s
            JOIN user u ON u.id = s.user_id
            WHERE s.affair_id = ?
            ORDER BY s.created_at ASC
            """,
            (affair_id,),
        ).fetchall()
    return [_row_to_dict(row) for row in rows]


def add_signup(affair_id: int, user_id: int, remark: str | None) -> int:
    with get_conn() as conn:
        cursor = conn.execute(
            "INSERT INTO affair_signup (affair_id, user_id, remark) VALUES (?, ?, ?)",
            (affair_id, user_id, remark),
        )
        return int(cursor.lastrowid)


def remove_signup(affair_id: int, user_id: int) -> bool:
    with get_conn() as conn:
        cursor = conn.execute(
            "DELETE FROM affair_signup WHERE affair_id = ? AND user_id = ?",
            (affair_id, user_id),
        )
        return cursor.rowcount > 0


def stats() -> dict[str, Any]:
    with get_conn() as conn:
        total = conn.execute("SELECT COUNT(*) FROM affair").fetchone()[0]
        open_count = conn.execute("SELECT COUNT(*) FROM affair WHERE status = 'open'").fetchone()[0]
        done_count = conn.execute("SELECT COUNT(*) FROM affair WHERE status = 'done'").fetchone()[0]
        signup_total = conn.execute("SELECT COUNT(*) FROM affair_signup").fetchone()[0]
        week_new = conn.execute(
            "SELECT COUNT(*) FROM affair WHERE created_at >= datetime('now', 'localtime', '-7 days')"
        ).fetchone()[0]

        type_rows = conn.execute(
            "SELECT type, COUNT(*) AS count FROM affair GROUP BY type"
        ).fetchall()
        status_rows = conn.execute(
            "SELECT status, COUNT(*) AS count FROM affair GROUP BY status"
        ).fetchall()

    return {
        "total": total,
        "open": open_count,
        "done": done_count,
        "signup_total": signup_total,
        "week_new": week_new,
        "by_type": {row["type"]: row["count"] for row in type_rows},
        "by_status": {row["status"]: row["count"] for row in status_rows},
    }
