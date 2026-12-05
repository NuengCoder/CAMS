# 项目上下文

供后续开发快速恢复上下文。改动代码时同步更新本文件与 `CHANGELOG.md`。

## 项目定位

课程实验二「班级事务管理系统」，B/S 架构，完整实现数据库设计、后端 RESTful 接口、
前端异步交互与前后端联调。v0.3.0 包含账号体系与审核、事务台账、课程表、班级聊天、成员管理，
以及四套主题。使用者为单个班级，界面与提示全中文，项目内不使用 emoji。

## 技术栈

- 后端：Python 3.15 + FastAPI 0.165 + Pydantic 2.14
- 前端：原生 HTML / CSS / JavaScript，无构建工具，无第三方依赖
- 数据库：SQLite 3，脚本初始化，单文件 `src/database/cams.db`
- 认证：自实现令牌（`session` 表）+ PBKDF2-HMAC-SHA256
- 运行：`venv/` 虚拟环境，uvicorn 托管 API 与静态页面

## 目录与职责

| 路径 | 职责 |
| --- | --- |
| `src/backend/main.py` | 应用入口、CORS、异常处理器、静态资源挂载 |
| `src/backend/database.py` | 连接管理 `get_conn()`、结构版本、`init_db()`、`ping()` |
| `src/backend/security.py` | 口令散列、校验、令牌生成 |
| `src/backend/schemas.py` | Pydantic 请求模型、`ok()` 统一响应构造 |
| `src/backend/deps.py` | 令牌解析、`get_current_user` / `require_admin` / `require_staff` |
| `src/backend/controller/` | 接口层：auth / affair / user / course / message / health |
| `src/backend/service/` | 业务规则，抛 `AppError` 子类表达可预期错误 |
| `src/backend/dao/` | SQL 与结果映射，不写业务判断 |
| `src/frontend/index.html` | 应用外壳：侧栏 + 概览/台账/课程表/聊天/成员五视图 |
| `src/frontend/login.html`、`register.html` | 认证页 |
| `src/frontend/css/style.css` | 主题变量、布局与组件（含课表、聊天） |
| `src/frontend/css/auth.css` | 认证页与插画配色 |
| `src/frontend/js/api.js` | 登录态存储、接口封装、主题、格式化 |
| `src/frontend/js/app.js` | 路由、五个视图、抽屉与三个弹窗、聊天轮询 |
| `src/frontend/js/auth.js` | 登录 / 注册页逻辑 |
| `src/frontend/assets/pencil-hero.svg` | 半丸子头少年握铅笔插画（配色走 CSS 变量） |
| `src/database/` | `schema.sql`（v3）、`seed.sql` |
| `docs/er_diagram.html` | E-R 图：六表实体、主外键、关系基数、约束与设计取舍 |
| `docs/system_arch_design.html` | 系统架构：分层图、横切关注点、请求链路与关键决策 |
| `docs/` | 数据库设计、接口清单、联调记录 |
| `report.txt` | 实验报告（约 1.57 万字），按 `[文件名.png]` 标记插图位置 |
| `assets/report/` | 报告配图：架构、E-R、七个界面、Network 记录、数据库查询 |

## 数据模型要点

- `user(id, student_no, name, password_hash, role, status, class_name, created_at, approved_at)`
  - `role` ∈ admin / committee / student，`status` ∈ pending / active / rejected / disabled。
- `affair(...)`：`type` ∈ notice / leave / activity / duty，`status` ∈ open / closed / done。
- `affair_signup`：`UNIQUE(affair_id, user_id)`，双外键 CASCADE。
- `session(token, user_id, expires_at)`。
- `course(id, name, teacher, location, weekday, start_section, end_section, color, note)`
  - `weekday` 1-7，`start_section` / `end_section` 1-5（对应第 1-2、3-4、5-6、7-8、9-10 节）。
- `message(id, user_id, content, created_at)`。
- 时间统一 `YYYY-MM-DD HH:MM:SS` 文本；结构版本存 `PRAGMA user_version`，不一致时启动重建。

## 角色与权限

| 能力 | 学生 | 班委 | 管理员 |
| --- | --- | --- | --- |
| 查看事务 / 报名 / 发消息 | 是 | 是 | 是 |
| 发布事务 | 是 | 是 | 是 |
| 修改删除事务 | 仅本人 | 仅本人 | 全部 |
| 查看待审核名单、通过/拒绝 | 否 | 是 | 是 |
| 新增成员、改角色、停用、移除 | 否 | 否 | 是 |
| 维护课程表 | 否 | 是 | 是 |
| 撤回他人消息 | 否 | 否 | 是 |

注册统一创建学生账号，班委与管理员只能由管理员授予。

## 接口与约定

- 前缀 `/api`，认证走 `Authorization: Bearer <token>`，令牌 7 天有效。
- 成功 `{code:0, message, data}`；失败 `code` 与 HTTP 状态码一致。
- 公开：`/api/health`、`/api/auth/register`、`/api/auth/login`；其余需登录。
- 新增 201、删除 204、校验失败 400、未认证 401、无权限 403、不存在 404、冲突 409。

## 前端实现要点

- 五个视图为同页 section，hash 路由（`#/dashboard`、`#/affairs`、`#/timetable`、`#/chat`、`#/members`）。
- `api.js` 暴露 `CAMS.store / api / theme / fmt`，按顺序引入，不使用 ES module。
- 登录态存 localStorage：`cams.token`、`cams.user`、`cams.theme`。
- 课程表用 CSS Grid 渲染：列 `78px + 7 天`，行 `30px + 5 时段`，课程块按 `grid-row: start / span n` 定位。
- 聊天首屏取最近 80 条，之后每 4 秒以 `last_id` 增量拉取；离开聊天视图即停止轮询。
- 所有用户输入经 `fmt.esc()` 转义后再拼入模板字符串，避免 XSS。

## 视觉规范

- 页面底色 + 1px 细灰网格，`background-size: 64px 64px`，线色由 `--grid-line` 控制。
- 四套主题通过 `html[data-theme]` 切换：light / dark / mint / ocean；mint 为叶绿色底，海洋为浅蓝底。
- 课程色板 `--c-blue/green/amber/violet/rose/teal`，四套主题各自定义。
- 主色 `--accent` 随主题变化，按钮与强调元素统一取该变量。
- 卡片圆角 8px、控件 4px；状态用 5px 圆点 + 文字颜色区分；数字用等宽字体与 `tabular-nums`。
- 图标为内联 SVG，插画 `assets/pencil-hero.svg` 通过 fetch 注入以继承主题变量。

## 启动方式

```bash
venv/Scripts/python.exe -m uvicorn main:app --app-dir src/backend --host 127.0.0.1 --port 8000
```

或使用 ntc：`ntc ran start`（需交互式终端）、`ntc ran`（带 --reload）。
删除 `src/database/cams.db` 后重启即可重置演示数据。

## 当前状态

v0.3.0：账号注册/登录/审核、权限边界、侧栏五视图、课程表、班级聊天、四套主题均已完成。
验证方式：curl 覆盖 200/201/204/400/401/403/404/409；无头浏览器验证登录跳转、抽屉、新建事务、
课程新增与冲突提示、聊天发送、主题切换、成员审核、学生视角的待审核隐藏。

## 待办方向

- 请假审批流：增加审批状态、审批人与审批意见字段。
- 聊天增强：未读角标、@提醒、加载更早的历史消息。
- 课程表：单双周、按周次切换、导出图片。
- 口令修改与找回（`auth_service.change_password` 已实现，尚未暴露接口与页面）。
- 名单导出 CSV、操作日志。
- pytest 接口测试与前端交互测试。
