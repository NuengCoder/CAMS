-- 班级事务管理系统 建表脚本（v3：账号审核 + 课程表 + 班级聊天）
-- 数据库：SQLite 3
-- 实体：user（班级成员）、affair（事务）、affair_signup（报名）、session（会话）、
--       course（课程）、message（聊天消息）

PRAGMA foreign_keys = ON;

DROP TABLE IF EXISTS message;
DROP TABLE IF EXISTS course;
DROP TABLE IF EXISTS session;
DROP TABLE IF EXISTS affair_signup;
DROP TABLE IF EXISTS affair;
DROP TABLE IF EXISTS user;

-- 用户表：账号、角色与审核状态
-- status: pending 待审核 / active 正常 / rejected 已拒绝 / disabled 已停用
CREATE TABLE user (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    student_no    TEXT    NOT NULL UNIQUE,
    name          TEXT    NOT NULL,
    password_hash TEXT    NOT NULL,
    role          TEXT    NOT NULL DEFAULT 'student'
                  CHECK (role IN ('admin', 'committee', 'student')),
    status        TEXT    NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'active', 'rejected', 'disabled')),
    class_name    TEXT    NOT NULL DEFAULT '软件工程 2301 班',
    created_at    TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
    approved_at   TEXT
);

-- 事务表：班级通知、请假、活动、值日
CREATE TABLE affair (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    title        TEXT    NOT NULL,
    description  TEXT,
    type         TEXT    NOT NULL
                 CHECK (type IN ('notice', 'leave', 'activity', 'duty')),
    publisher_id INTEGER NOT NULL,
    location     TEXT,
    deadline     TEXT,
    status       TEXT    NOT NULL DEFAULT 'open'
                 CHECK (status IN ('open', 'closed', 'done')),
    created_at   TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
    updated_at   TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (publisher_id) REFERENCES user (id) ON DELETE RESTRICT
);

-- 报名表：事务与用户的多对多联系
CREATE TABLE affair_signup (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    affair_id  INTEGER NOT NULL,
    user_id    INTEGER NOT NULL,
    remark     TEXT,
    created_at TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
    UNIQUE (affair_id, user_id),
    FOREIGN KEY (affair_id) REFERENCES affair (id) ON DELETE CASCADE,
    FOREIGN KEY (user_id)   REFERENCES user (id)   ON DELETE CASCADE
);

-- 会话表：登录令牌，退出或过期即失效
CREATE TABLE session (
    token      TEXT    PRIMARY KEY,
    user_id    INTEGER NOT NULL,
    created_at TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
    expires_at TEXT    NOT NULL,
    FOREIGN KEY (user_id) REFERENCES user (id) ON DELETE CASCADE
);

-- 课程表：按星期与节次排布，节次 1-5 对应第 1-2、3-4、5-6、7-8、9-10 节
CREATE TABLE course (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    name          TEXT    NOT NULL,
    teacher       TEXT,
    location      TEXT,
    weekday       INTEGER NOT NULL CHECK (weekday BETWEEN 1 AND 7),
    start_section INTEGER NOT NULL CHECK (start_section BETWEEN 1 AND 5),
    end_section   INTEGER NOT NULL CHECK (end_section BETWEEN 1 AND 5),
    color         TEXT    NOT NULL DEFAULT 'blue'
                  CHECK (color IN ('blue', 'green', 'amber', 'violet', 'rose', 'teal')),
    note          TEXT,
    created_at    TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
    CHECK (end_section >= start_section)
);

-- 班级聊天：消息按时间正序读取
CREATE TABLE message (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER NOT NULL,
    content    TEXT    NOT NULL,
    created_at TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (user_id) REFERENCES user (id) ON DELETE CASCADE
);

CREATE INDEX idx_affair_type     ON affair (type);
CREATE INDEX idx_affair_status   ON affair (status);
CREATE INDEX idx_affair_created  ON affair (created_at DESC);
CREATE INDEX idx_signup_affair   ON affair_signup (affair_id);
CREATE INDEX idx_user_status     ON user (status);
CREATE INDEX idx_session_user    ON session (user_id);
CREATE INDEX idx_course_slot     ON course (weekday, start_section);
CREATE INDEX idx_message_created ON message (created_at DESC);
