"""接口层数据契约：请求体校验与统一响应结构。

校验放在后端完成，前端校验只作为体验优化，不能作为数据合法性的唯一保障。
"""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator

AffairType = Literal["notice", "leave", "activity", "duty"]
AffairStatus = Literal["open", "closed", "done"]
UserRole = Literal["admin", "committee", "student"]
UserStatus = Literal["pending", "active", "rejected", "disabled"]
CourseColor = Literal["blue", "green", "amber", "violet", "rose", "teal"]


def ok(data: Any = None, message: str = "ok") -> dict[str, Any]:
    """统一成功响应：{code, message, data}。"""
    return {"code": 0, "message": message, "data": data}


class AffairCreate(BaseModel):
    title: str = Field(min_length=2, max_length=100)
    description: str | None = Field(default=None, max_length=2000)
    type: AffairType
    publisher_id: int | None = Field(default=None, gt=0)
    location: str | None = Field(default=None, max_length=60)
    deadline: str | None = Field(default=None, max_length=19)
    status: AffairStatus = "open"

    @field_validator("title", "description", "location", "deadline")
    @classmethod
    def strip_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @field_validator("title")
    @classmethod
    def title_not_blank(cls, value: str) -> str:
        if len(value) < 2:
            raise ValueError("标题至少 2 个字符")
        return value


class AffairUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=100)
    description: str | None = Field(default=None, max_length=2000)
    type: AffairType | None = None
    location: str | None = Field(default=None, max_length=60)
    deadline: str | None = Field(default=None, max_length=19)
    status: AffairStatus | None = None

    @field_validator("title", "description", "location", "deadline")
    @classmethod
    def strip_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class SignupCreate(BaseModel):
    remark: str | None = Field(default=None, max_length=100)


class RegisterRequest(BaseModel):
    """注册统一为学生，班委与管理员由管理员在成员管理中授予。"""

    student_no: str = Field(min_length=4, max_length=20)
    name: str = Field(min_length=2, max_length=20)
    password: str = Field(min_length=6, max_length=32)
    class_name: str = Field(default="软件工程 2301 班", max_length=40)

    @field_validator("student_no", "name", "class_name")
    @classmethod
    def strip_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("不能为空")
        return cleaned


class LoginRequest(BaseModel):
    student_no: str = Field(min_length=1, max_length=20)
    password: str = Field(min_length=1, max_length=32)


class UserCreate(BaseModel):
    student_no: str = Field(min_length=4, max_length=20)
    name: str = Field(min_length=2, max_length=20)
    password: str = Field(default="123456", min_length=6, max_length=32)
    role: UserRole = "student"
    class_name: str = Field(default="软件工程 2301 班", max_length=40)

    @field_validator("student_no", "name", "class_name")
    @classmethod
    def strip_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("不能为空")
        return cleaned


class UserUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=20)
    role: UserRole | None = None
    status: UserStatus | None = None
    class_name: str | None = Field(default=None, max_length=40)


class CourseCreate(BaseModel):
    name: str = Field(min_length=1, max_length=40)
    teacher: str | None = Field(default=None, max_length=20)
    location: str | None = Field(default=None, max_length=40)
    weekday: int = Field(ge=1, le=7)
    start_section: int = Field(ge=1, le=5)
    end_section: int = Field(ge=1, le=5)
    color: CourseColor = "blue"
    note: str | None = Field(default=None, max_length=100)

    @field_validator("name", "teacher", "location", "note")
    @classmethod
    def strip_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class CourseUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=40)
    teacher: str | None = Field(default=None, max_length=20)
    location: str | None = Field(default=None, max_length=40)
    weekday: int | None = Field(default=None, ge=1, le=7)
    start_section: int | None = Field(default=None, ge=1, le=5)
    end_section: int | None = Field(default=None, ge=1, le=5)
    color: CourseColor | None = None
    note: str | None = Field(default=None, max_length=100)


class MessageCreate(BaseModel):
    content: str = Field(min_length=1, max_length=500)

    @field_validator("content")
    @classmethod
    def strip_content(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("消息内容不能为空")
        return cleaned
