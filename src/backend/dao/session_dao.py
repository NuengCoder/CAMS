"""数据访问层：登录会话（session）的 SQL 读写。"""

from __future__ import annotations

from typing import Any

from database import get_conn


def create_session(token: str, user_id: int, expires_at: str) -> None:
    with get_conn() as conn:
        conn.execute(
            "INSERT INTO session (token, user_id, expires_at) VALUES (?, ?, ?)",
            (token, user_id, expires_at),
        )


def find_user_by_token(token: str) -> dict[str, Any] | None:
    """按令牌取出未过期的用户，返回字段与 user_dao.PUBLIC_FIELDS 对齐。"""
    with get_conn() as conn:
        row = conn.execute(
            """
            SELECT u.id, u.student_no, u.name, u.role, u.status, u.class_name,
                   u.created_at, u.approved_at
            FROM session s
            JOIN user u ON u.id = s.user_id
            WHERE s.token = ? AND s.expires_at > datetime('now', 'localtime')
            """,
            (token,),
        ).fetchone()
    return {key: row[key] for key in row.keys()} if row else None


def delete_session(token: str) -> None:
    with get_conn() as conn:
        conn.execute("DELETE FROM session WHERE token = ?", (token,))


def delete_user_sessions(user_id: int) -> None:
    with get_conn() as conn:
        conn.execute("DELETE FROM session WHERE user_id = ?", (user_id,))


def purge_expired() -> None:
    with get_conn() as conn:
        conn.execute("DELETE FROM session WHERE expires_at <= datetime('now', 'localtime')")
