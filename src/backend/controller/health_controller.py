"""接口层：服务与数据库健康检查（/api/health）。"""

from __future__ import annotations

from fastapi import APIRouter, Response

from database import ping
from schemas import ok

router = APIRouter(prefix="/api", tags=["系统"])


@router.get("/health", summary="健康检查")
def health(response: Response) -> dict:
    db_ready = ping()
    if not db_ready:
        response.status_code = 503
    return ok(
        {
            "status": "ok" if db_ready else "degraded",
            "db": "connected" if db_ready else "disconnected",
        }
    )
