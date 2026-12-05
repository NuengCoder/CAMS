"""数据访问层基础设施：SQLite 连接管理与初始化。

所有 DAO 通过 get_conn() 取得连接，保证每次请求使用独立连接、
事务提交与回滚成对出现，避免跨请求共享连接带来的并发问题。
"""

from __future__ import annotations

import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator

# src/ 目录，用于定位 database 资源
BASE_DIR = Path(__file__).resolve().parents[1]
DATABASE_DIR = BASE_DIR / "database"
DB_PATH = DATABASE_DIR / "cams.db"
SCHEMA_PATH = DATABASE_DIR / "schema.sql"
SEED_PATH = DATABASE_DIR / "seed.sql"

# 结构版本：与 PRAGMA user_version 比对，不一致时按脚本重建
SCHEMA_VERSION = 3


def _connect() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


@contextmanager
def get_conn() -> Iterator[sqlite3.Connection]:
    """按请求获取连接：正常结束提交，异常回滚，最后关闭。"""
    conn = _connect()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def _current_version() -> int:
    conn = _connect()
    try:
        return int(conn.execute("PRAGMA user_version").fetchone()[0])
    finally:
        conn.close()


def init_db(force: bool = False) -> None:
    """首次启动或结构版本变化时建表并写入测试数据。

    注意：结构升级会重建数据库，已有数据会被 seed.sql 覆盖。
    """
    DATABASE_DIR.mkdir(parents=True, exist_ok=True)

    needs_build = force or not DB_PATH.exists()
    if not needs_build and _current_version() != SCHEMA_VERSION:
        print(f"[database] 结构版本不一致，正在按 schema v{SCHEMA_VERSION} 重建数据库")
        needs_build = True
    if not needs_build:
        return

    schema = SCHEMA_PATH.read_text(encoding="utf-8")
    seed = SEED_PATH.read_text(encoding="utf-8")

    conn = _connect()
    try:
        conn.executescript(schema)
        conn.executescript(seed)
        conn.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")
        conn.commit()
    finally:
        conn.close()


def ping() -> bool:
    """健康检查用：确认数据库可读。"""
    try:
        with get_conn() as conn:
            conn.execute("SELECT 1").fetchone()
        return True
    except sqlite3.Error:
        return False
