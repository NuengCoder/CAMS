"""数据访问层：班级聊天消息（message）的 SQL 读写。"""

from __future__ import annotations

import sqlite3
from typing import Any

from database import get_conn

SELECT = """
    SELECT m.id, m.user_id, m.content, m.created_at,
           u.name, u.role
    FROM message m
    JOIN user u ON u.id = m.user_id
"""


def _row_to_dict(row: sqlite3.Row) -> dict[str, Any]:
    return {key: row[key] for key in row.keys()}


def list_messages(after_id: int, limit: int) -> list[dict[str, Any]]:
    """after_id 为 0 时返回最近 limit 条，否则返回该编号之后的全部消息。"""
    with get_conn() as conn:
        if after_id > 0:
            rows = conn.execute(
                f"{SELECT} WHERE m.id > ? ORDER BY m.id ASC LIMIT ?",
                (after_id, limit),
            ).fetchall()
        else:
            rows = conn.execute(
                f"{SELECT} ORDER BY m.id DESC LIMIT ?",
                (limit,),
            ).fetchall()
            rows = list(reversed(rows))
    return [_row_to_dict(row) for row in rows]


def create_message(user_id: int, content: str) -> int:
    with get_conn() as conn:
        cursor = conn.execute(
            "INSERT INTO message (user_id, content) VALUES (?, ?)",
            (user_id, content),
        )
        return int(cursor.lastrowid)


def get_message(message_id: int) -> dict[str, Any] | None:
    with get_conn() as conn:
        row = conn.execute(f"{SELECT} WHERE m.id = ?", (message_id,)).fetchone()
    return _row_to_dict(row) if row else None


def delete_message(message_id: int) -> bool:
    with get_conn() as conn:
        cursor = conn.execute("DELETE FROM message WHERE id = ?", (message_id,))
        return cursor.rowcount > 0


def count_messages() -> int:
    with get_conn() as conn:
        return int(conn.execute("SELECT COUNT(*) FROM message").fetchone()[0])
