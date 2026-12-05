"""班级事务管理系统 服务入口。

分层结构：
    controller/  接口层：接收请求、调用业务层、封装统一响应
    service/     业务逻辑层：规则校验、事务边界
    dao/         数据访问层：SQL 读写
    database.py  连接管理、建表与初始化

启动：uvicorn main:app --app-dir src/backend --reload
"""

from __future__ import annotations

import re
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException as StarletteHTTPException

from controller import (
    affair_controller,
    auth_controller,
    course_controller,
    health_controller,
    message_controller,
    user_controller,
)
from database import DB_PATH, init_db
from service.errors import AppError

BASE_DIR = Path(__file__).resolve().parents[1]
FRONTEND_DIR = BASE_DIR / "frontend"

FIELD_LABELS = {
    "title": "标题",
    "description": "内容",
    "type": "类型",
    "status": "状态",
    "publisher_id": "发布人",
    "location": "地点",
    "deadline": "截止时间",
    "user_id": "成员",
    "remark": "备注",
    "student_no": "学号",
    "name": "姓名",
    "role": "角色",
    "password": "密码",
    "class_name": "班级",
}

COURSE_LABELS = {
    **FIELD_LABELS,
    "name": "课程名称",
    "teacher": "任课教师",
    "location": "上课地点",
    "weekday": "星期",
    "start_section": "开始节次",
    "end_section": "结束节次",
    "color": "颜色",
    "note": "备注",
}

MESSAGE_LABELS = {**FIELD_LABELS, "content": "消息内容"}


def labels_for(path: str) -> dict[str, str]:
    if path.startswith("/api/courses"):
        return COURSE_LABELS
    if path.startswith("/api/messages"):
        return MESSAGE_LABELS
    return FIELD_LABELS


def humanize_validation(message: str) -> str:
    """把 Pydantic 的英文校验信息转成中文提示。"""
    text = message.removeprefix("Value error, ").strip()
    match = re.search(r"at least (\d+) character", text)
    if match:
        return f"长度不能少于 {match.group(1)} 个字符"
    match = re.search(r"at most (\d+) character", text)
    if match:
        return f"长度不能超过 {match.group(1)} 个字符"
    match = re.search(r"greater than (\d+)", text)
    if match:
        return f"必须大于 {match.group(1)}"
    match = re.search(r"less than or equal to (\d+)", text)
    if match:
        return f"不能大于 {match.group(1)}"

    if text.startswith("Field required"):
        return "为必填项"
    if "valid integer" in text:
        return "必须是整数"
    if "valid string" in text:
        return "必须是文本"
    if "valid datetime" in text:
        return "时间格式不正确"
    if "should be" in text:
        return "取值不在允许范围内"
    return text or "参数不合法"


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    yield


app = FastAPI(
    title="班级事务管理系统",
    description="班级通知、请假、活动与值日事务的统一管理接口。",
    version="1.0.0",
    lifespan=lifespan,
)

# 前后端分离联调时放行开发环境来源，生产环境应改为具体域名
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:5500",
        "http://127.0.0.1:5500",
    ],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"],
)


@app.exception_handler(AppError)
async def handle_app_error(_: Request, exc: AppError) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content={"code": exc.status_code, "message": exc.message, "data": None},
    )


@app.exception_handler(RequestValidationError)
async def handle_validation_error(request: Request, exc: RequestValidationError) -> JSONResponse:
    first = exc.errors()[0] if exc.errors() else {}
    location = first.get("loc", ())
    field = next((str(part) for part in reversed(location) if part != "body"), "")
    labels = labels_for(request.url.path)
    label = labels.get(field, field or "请求参数")
    detail = humanize_validation(first.get("msg", ""))
    message = detail if detail.startswith(label) else f"{label}{detail}"
    return JSONResponse(
        status_code=400,
        content={"code": 400, "message": message, "data": None},
    )


@app.exception_handler(StarletteHTTPException)
async def handle_http_error(_: Request, exc: StarletteHTTPException) -> JSONResponse:
    if exc.status_code == 404:
        message = "接口不存在"
    else:
        message = str(exc.detail)
    return JSONResponse(
        status_code=exc.status_code,
        content={"code": exc.status_code, "message": message, "data": None},
    )


@app.exception_handler(Exception)
async def handle_unexpected_error(_: Request, exc: Exception) -> JSONResponse:
    return JSONResponse(
        status_code=500,
        content={
            "code": 500,
            "message": "服务内部异常，请稍后重试",
            "data": None,
        },
    )


app.include_router(health_controller.router)
app.include_router(auth_controller.router)
app.include_router(user_controller.router)
app.include_router(affair_controller.router)
app.include_router(course_controller.router)
app.include_router(message_controller.router)

# 表现层：静态页面与样式、脚本，由同一服务托管，避免额外跨域配置
app.mount("/", StaticFiles(directory=FRONTEND_DIR, html=True), name="frontend")


if __name__ == "__main__":
    import uvicorn

    print(f"数据库位置：{DB_PATH}")
    uvicorn.run("main:app", host="127.0.0.1", port=8000, reload=True)
