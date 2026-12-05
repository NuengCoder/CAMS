"""数据访问层：班级成员（user）的 SQL 读写。

对外返回的字典不包含 password_hash，口令散列只在登录校验时按需读取。
"""

from __future__ import annotations

import sqlite3
from typing import Any

from database import get_conn

PUBLIC_FIELDS = (
    "id, student_no, name, role, status, class_name, created_at, approved_at"
)

LIST_SELECT = """
    SELECT u.id, u.student_no, u.name, u.role, u.status, u.class_name,
           u.created_at, u.approved_at,
           (SELECT COUNT(*) FROM affair a WHERE a.publisher_id = u.id) AS affair_count,
           (SELECT COUNT(*) FROM affair_signup s WHERE s.user_id = u.id) AS signup_count
    FROM user u
"""


def _row_to_dict(row: sqlite3.Row) -> dict[str, Any]:
    return {key: row[key] for key in row.keys()}


def list_users(status: str | None = None, include_pending: bool = True) -> list[dict[str, Any]]:
    clauses: list[str] = []
    params: list[Any] = []

    if status:
        clauses.append("u.status = ?")
        params.append(status)
    elif not include_pending:
        clauses.append("u.status != 'pending'")

    where = f" WHERE {' AND '.join(clauses)}" if clauses else ""

    with get_conn() as conn:
        rows = conn.execute(
            f"""
            {LIST_SELECT}{where}
            ORDER BY CASE u.status WHEN 'pending' THEN 0 ELSE 1 END,
                     CASE u.role WHEN 'admin' THEN 0 WHEN 'committee' THEN 1 ELSE 2 END,
                     u.student_no ASC
            """,
            params,
        ).fetchall()
    return [_row_to_dict(row) for row in rows]


def get_user(user_id: int) -> dict[str, Any] | None:
    with get_conn() as conn:
        row = conn.execute(
            f"SELECT {PUBLIC_FIELDS} FROM user WHERE id = ?", (user_id,)
        ).fetchone()
    return _row_to_dict(row) if row else None


def get_by_student_no(student_no: str) -> dict[str, Any] | None:
    """登录与注册查重用，包含 password_hash。"""
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM user WHERE student_no = ?", (student_no,)).fetchone()
    return _row_to_dict(row) if row else None


def student_no_exists(student_no: str) -> bool:
    with get_conn() as conn:
        row = conn.execute("SELECT 1 FROM user WHERE student_no = ?", (student_no,)).fetchone()
    return row is not None


def create_user(payload: dict[str, Any]) -> int:
    with get_conn() as conn:
        cursor = conn.execute(
            """
            INSERT INTO user (student_no, name, password_hash, role, status, class_name, approved_at)
            VALUES (:student_no, :name, :password_hash, :role, :status, :class_name, :approved_at)
            """,
            payload,
        )
        return int(cursor.lastrowid)


def update_user(user_id: int, fields: dict[str, Any]) -> bool:
    if not fields:
        return False
    assignments = ", ".join(f"{key} = :{key}" for key in fields)
    params = {**fields, "user_id": user_id}

    with get_conn() as conn:
        cursor = conn.execute(f"UPDATE user SET {assignments} WHERE id = :user_id", params)
        return cursor.rowcount > 0


def delete_user(user_id: int) -> bool:
    with get_conn() as conn:
        cursor = conn.execute("DELETE FROM user WHERE id = ?", (user_id,))
        return cursor.rowcount > 0


def count_by_status() -> dict[str, int]:
    with get_conn() as conn:
        rows = conn.execute("SELECT status, COUNT(*) AS count FROM user GROUP BY status").fetchall()
    return {row["status"]: row["count"] for row in rows}


def published_affairs(user_id: int) -> int:
    with get_conn() as conn:
        row = conn.execute(
            "SELECT COUNT(*) FROM affair WHERE publisher_id = ?", (user_id,)
        ).fetchone()
    return int(row[0])
