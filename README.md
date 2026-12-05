# 班级事务管理系统

面向高校班级的 B/S 架构事务协同系统。支持账号注册与管理员审核、通知/请假/活动/值日的发布与跟踪、
活动报名、成员名册管理，并提供四套可切换的界面主题。

## 技术栈

| 层次 | 选型 | 说明 |
| --- | --- | --- |
| 后端 | Python 3 + FastAPI | 自动生成 OpenAPI 文档，请求体校验由 Pydantic 承担 |
| 前端 | 原生 HTML / CSS / JavaScript | 无构建步骤，`fetch` 直连接口，便于观察 Network 面板 |
| 数据库 | SQLite 3 | 单文件存储，随仓库脚本初始化，免安装数据库服务 |
| 认证 | 自实现令牌 + PBKDF2 | 令牌存 `session` 表，口令加盐散列，不引入额外依赖 |

选型理由：实验重点是 B/S 架构与前后端联调。FastAPI 分层成本低、校验能力强；原生前端让每次异步请求
都清晰可见；SQLite 让数据库设计与建表语句成为可复现的脚本；认证使用标准库实现，避免为演示引入
重量级依赖，同时保留完整的会话与权限链路。

## 快速开始

```bash
# 1. 准备虚拟环境（仓库已含 venv 时可跳过）
python -m venv venv
venv/Scripts/python.exe -m pip install -r requirements.txt

# 2. 启动服务
venv/Scripts/python.exe -m uvicorn main:app --app-dir src/backend --host 127.0.0.1 --port 8000
```

使用 ntc 任务运行器时：

```bash
ntc ran check      # 校验 NTCRANFILE.toml
ntc ran start      # 启动服务（无重载）
ntc ran            # 默认目标，带 --reload 的开发模式
ntc ran reset-db   # 删除数据库文件，下次启动重新初始化
```

启动后访问：

- 页面：<http://127.0.0.1:8000/>（未登录会跳转登录页）
- 登录：<http://127.0.0.1:8000/login.html>
- 注册：<http://127.0.0.1:8000/register.html>
- 接口文档：<http://127.0.0.1:8000/docs>
- 健康检查：<http://127.0.0.1:8000/api/health>

首次启动会自动执行 `schema.sql` 与 `seed.sql`，在 `src/database/` 下生成 `cams.db`。

## 演示账号

| 学号 | 密码 | 角色 | 状态 |
| --- | --- | --- | --- |
| 20230101 | 123456 | 管理员 | 已通过 |
| 20230102 | 123456 | 班委 | 已通过 |
| 20230104 | 123456 | 学生 | 已通过 |
| 20230109 | 123456 | 学生 | 待审核（用于演示审核流程） |

其余成员密码同为 `123456`。注册新账号后需由管理员在「成员管理」中通过才能登录。

## 功能说明

- 账号：注册申请（待审核）、登录、退出；未登录访问页面自动跳转登录页。
- 概览：事务总量、进行中、已完成、报名人次；类型分布与状态构成；最近事务；待审核申请快捷处理。
- 事务台账：按类型、状态、发布人筛选，关键词搜索与分页；详情抽屉查看完整内容与报名名单。
- 课程表：7 天 × 5 个时段的周视图，课程按颜色标记、支持连堂；时段冲突会被拦截。
- 班级聊天：消息 4 秒轮询同步，回车发送，可撤回自己发送的消息。
- 权限：任何成员可发布事务；仅发布人本人或管理员可编辑、删除；报名绑定当前用户。
- 成员管理：管理员与班委可审核注册申请；角色调整、停用与移除仅管理员可操作。
- 注册：统一按学生身份创建，班委与管理员由管理员在成员管理中授予。
- 主题：浅色 / 深色 / 薄荷 / 海洋，右上角或侧栏底部切换，选择结果保存在浏览器。
- 统一响应：所有接口返回 `{ code, message, data }`，错误码与 HTTP 状态码一致。

## 目录结构

```
CAMS/
  src/
    backend/
      main.py              # 服务入口：路由注册、统一异常、静态资源托管
      database.py          # 连接管理、结构版本、建表与初始化
      security.py          # PBKDF2 口令散列与令牌生成
      schemas.py           # 请求体校验与统一响应结构
      deps.py              # 令牌解析、登录校验、管理员/班委校验
      controller/          # 接口层：auth / affair / user / course / message / health
      service/             # 业务逻辑层：auth / affair / user / course / message / errors
      dao/                 # 数据访问层：affair / user / session / course / message
    frontend/
      index.html           # 应用外壳：侧栏 + 五个视图
      login.html           # 登录页
      register.html        # 注册申请页
      assets/              # 铅笔少年插画
      css/                 # style.css（主题与组件）、auth.css（认证页）
      js/                  # api.js（公共）、app.js（应用）、auth.js（认证页）
    database/
      schema.sql           # 建表脚本（v3）
      seed.sql             # 测试数据
  docs/                    # 数据库设计、接口清单、联调记录
  requirements.txt
```

## 接口一览

| 方法 | 路径 | 说明 | 权限 |
| --- | --- | --- | --- |
| GET | `/api/health` | 服务与数据库健康检查 | 公开 |
| POST | `/api/auth/register` | 提交注册申请 | 公开 |
| POST | `/api/auth/login` | 登录，返回令牌 | 公开 |
| POST | `/api/auth/logout` | 退出登录 | 登录 |
| GET | `/api/auth/me` | 当前登录用户 | 登录 |
| GET | `/api/users` | 成员列表（可按状态筛选；学生不含待审核） | 登录 |
| POST | `/api/users` | 新增成员 | 管理员 |
| PUT | `/api/users/{id}` | 修改角色或状态 | 管理员 |
| POST | `/api/users/{id}/approve` | 通过注册申请 | 管理员 / 班委 |
| POST | `/api/users/{id}/reject` | 拒绝注册申请 | 管理员 / 班委 |
| DELETE | `/api/users/{id}` | 删除成员 | 管理员 |
| GET | `/api/affairs` | 事务列表（筛选 + 分页） | 登录 |
| GET | `/api/affairs/stats` | 统计概览 | 登录 |
| GET | `/api/affairs/{id}` | 事务详情 | 登录 |
| POST | `/api/affairs` | 新增事务 | 登录 |
| PUT | `/api/affairs/{id}` | 修改事务 | 发布人 / 管理员 |
| DELETE | `/api/affairs/{id}` | 删除事务 | 发布人 / 管理员 |
| GET | `/api/affairs/{id}/signups` | 报名名单 | 登录 |
| POST | `/api/affairs/{id}/signups` | 报名 | 登录 |
| DELETE | `/api/affairs/{id}/signups/{user_id}` | 取消报名 | 本人 / 管理员 |
| GET | `/api/courses` | 本周课程 | 登录 |
| POST | `/api/courses` | 添加课程 | 管理员 / 班委 |
| PUT | `/api/courses/{id}` | 修改课程 | 管理员 / 班委 |
| DELETE | `/api/courses/{id}` | 删除课程 | 管理员 / 班委 |
| GET | `/api/messages` | 消息列表（`after_id` 增量拉取） | 登录 |
| POST | `/api/messages` | 发送消息 | 登录 |
| DELETE | `/api/messages/{id}` | 撤回消息 | 本人 / 管理员 |

登录后的请求需带请求头 `Authorization: Bearer <token>`。详细示例见
[docs/接口清单.md](docs/接口清单.md)，表结构与 E-R 说明见 [docs/数据库设计.md](docs/数据库设计.md)。

图表版设计文档：

- [E-R 图](docs/er_diagram.html)：六张表的实体、属性、主外键与关系基数
- [系统架构设计](docs/system_arch_design.html)：分层结构、请求链路与关键设计决策

## 分层约定

- `controller` 只负责解析参数、调用业务层、封装响应，不出现 SQL。
- `service` 承载业务规则（审核状态、报名截止、重复报名、权限判断），不直接拼 SQL。
- `dao` 只负责 SQL 与结果映射，不做业务判断。
- 参数校验与身份校验都在后端强制执行，前端校验仅用于提升填写体验。

## 常见问题

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 打开页面跳到登录页 | 未登录或令牌过期 | 使用演示账号登录；令牌有效期 7 天 |
| 登录提示「等待管理员审核」 | 账号状态为待审核 | 用管理员账号在成员管理中通过 |
| 提示「只能修改自己发布的事务」 | 越权操作 | 仅发布人或管理员可修改，属预期拦截 |
| 页面空白、列表不加载 | 后端未启动 | 确认 8000 端口服务运行，访问 `/api/health` |
| 提示 `database is locked` | 多进程同时写入 SQLite | 只保留一个后端进程，或删除 `cams.db` 重建 |
| 数据库结构升级后数据被重置 | 启动时检测到版本变化 | 属预期行为，演示数据以 `seed.sql` 为准 |

## 版本

当前版本见 `VERSION`，变更记录见 `CHANGELOG.md`，项目上下文见 `CONTEXT.md`。
