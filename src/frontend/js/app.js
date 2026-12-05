/* ==========================================================================
   主应用脚本：路由、概览、事务台账、成员管理、主题与登录态
   ========================================================================== */

(function () {
  "use strict";

  const { api, store, theme, fmt } = window.CAMS;

  /* ------------------------------------------------------------ 常量映射 -- */

  const TYPE_LABEL = { notice: "通知", leave: "请假", activity: "活动", duty: "值日" };
  const STATUS_LABEL = { open: "进行中", closed: "已关闭", done: "已完成" };
  const ROLE_LABEL = { admin: "管理员", committee: "班委", student: "学生" };
  const USER_STATUS_LABEL = {
    pending: "待审核",
    active: "已通过",
    rejected: "已拒绝",
    disabled: "已停用",
  };
  const SIGNUP_TYPES = new Set(["activity", "duty"]);
  const ROUTES = ["dashboard", "affairs", "timetable", "chat", "members"];

  const WEEKDAYS = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
  const SECTIONS = [
    { index: 1, label: "第 1-2 节", time: "08:00" },
    { index: 2, label: "第 3-4 节", time: "10:00" },
    { index: 3, label: "第 5-6 节", time: "14:00" },
    { index: 4, label: "第 7-8 节", time: "16:00" },
    { index: 5, label: "第 9-10 节", time: "19:00" },
  ];
  const COURSE_COLORS = ["blue", "green", "amber", "violet", "rose", "teal"];
  const CHAT_POLL_MS = 4000;

  /* ---------------------------------------------------------------- 状态 -- */

  const state = {
    me: null,
    route: "dashboard",
    users: [],
    affairs: {
      page: 1,
      pageSize: 8,
      type: "",
      status: "",
      publisherId: "",
      keyword: "",
      totalPages: 1,
    },
    detail: null,
    detailSignups: [],
    editingId: null,
    members: { status: "", keyword: "", items: [], summary: {} },
    courses: [],
    editingCourseId: null,
    chat: { lastId: 0, count: 0, timer: null, loaded: false },
  };

  const $ = (id) => document.getElementById(id);

  /* ---------------------------------------------------------------- 提示 -- */

  let toastTimer = null;

  function toast(message, isError) {
    const node = $("toast");
    node.textContent = message;
    node.classList.toggle("is-error", Boolean(isError));
    node.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      node.hidden = true;
    }, 2600);
  }

  function handleError(error) {
    if (error && error.status === 401) {
      store.clear();
      location.replace("/login.html");
      return;
    }
    toast(error && error.message ? error.message : "操作失败", true);
  }

  function isAdmin() {
    return state.me && state.me.role === "admin";
  }

  function isStaff() {
    return state.me && (state.me.role === "admin" || state.me.role === "committee");
  }

  function canManage(item) {
    if (!state.me) return false;
    return state.me.role === "admin" || item.publisher_id === state.me.id;
  }

  /* ---------------------------------------------------------------- 路由 -- */

  function currentRoute() {
    const hash = (location.hash || "").replace(/^#\/?/, "");
    return ROUTES.includes(hash) ? hash : "dashboard";
  }

  function renderRoute() {
    const route = currentRoute();
    state.route = route;

    ROUTES.forEach((name) => {
      const view = $(`view-${name}`);
      if (view) view.hidden = name !== route;
    });

    document.querySelectorAll(".nav__item").forEach((item) => {
      item.classList.toggle("is-active", item.dataset.route === route);
    });

    if (route !== "chat") stopChatPolling();

    if (route === "dashboard") loadDashboard();
    if (route === "affairs") loadAffairs();
    if (route === "timetable") loadCourses();
    if (route === "chat") loadChat();
    if (route === "members") loadMembers();
  }

  function go(route) {
    if (location.hash === `#/${route}`) {
      renderRoute();
    } else {
      location.hash = `#/${route}`;
    }
  }

  /* ---------------------------------------------------------------- 概览 -- */

  function greetingText() {
    const hour = new Date().getHours();
    if (hour < 6) return "夜深了";
    if (hour < 11) return "早上好";
    if (hour < 14) return "中午好";
    if (hour < 18) return "下午好";
    return "晚上好";
  }

  function todayText() {
    const now = new Date();
    const week = ["日", "一", "二", "三", "四", "五", "六"][now.getDay()];
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
      now.getDate()
    ).padStart(2, "0")} 星期${week}`;
  }

  function renderTypeBars(byType, total) {
    const order = ["notice", "leave", "activity", "duty"];
    const max = Math.max(1, ...order.map((key) => byType[key] || 0));
    $("typeMeta").textContent = `共 ${total} 条`;
    $("typeBars").innerHTML = order
      .map((key) => {
        const count = byType[key] || 0;
        const percent = total ? Math.round((count / total) * 100) : 0;
        return `
          <div class="bar" style="--bar-color: var(--type-${key})">
            <div class="bar__top">
              <span class="bar__label">${TYPE_LABEL[key]}</span>
              <span class="bar__value">${count} 条 · ${percent}%</span>
            </div>
            <div class="bar__track">
              <div class="bar__fill" style="width: ${(count / max) * 100}%"></div>
            </div>
          </div>`;
      })
      .join("");
  }

  function renderStatusSplit(stats) {
    const total = Math.max(1, stats.total);
    const parts = ["open", "closed", "done"]
      .map((key) => {
        const count = stats.by_status[key] || 0;
        return `<div class="split__part" data-status="${key}" style="width: ${(count / total) * 100}%"></div>`;
      })
      .join("");

    $("statusSplit").innerHTML = parts;
    $("statusLegend").innerHTML = ["open", "closed", "done"]
      .map(
        (key) => `
        <span class="legend__item">
          <span class="legend__dot" style="background: var(--${key})"></span>
          ${STATUS_LABEL[key]}
          <span class="legend__num">${stats.by_status[key] || 0}</span>
        </span>`
      )
      .join("");
  }

  function renderRecent(items) {
    if (!items.length) {
      $("recentList").innerHTML = '<p class="empty-inline">暂无事务记录</p>';
      return;
    }
    $("recentList").innerHTML = items
      .map(
        (item) => `
        <div class="recent__row" data-id="${item.id}">
          <span class="tag" data-type="${item.type}">${TYPE_LABEL[item.type]}</span>
          <span class="recent__main">
            <span class="recent__title">${fmt.esc(item.title)}</span>
            <span class="recent__sub">${fmt.esc(item.publisher_name)} · ${STATUS_LABEL[item.status]}</span>
          </span>
          <span class="recent__time">${fmt.shortTime(item.created_at).slice(5)}</span>
        </div>`
      )
      .join("");
  }

  async function renderSideCard(pending) {
    $("sideCardFoot").hidden = !isStaff();

    if (isStaff()) {
      $("sideCardTitle").textContent = "待审核申请";
      $("sideCardMeta").textContent = pending.length ? `${pending.length} 人待处理` : "全部处理完毕";

      if (!pending.length) {
        $("sideCardBody").innerHTML = '<p class="empty-inline">没有待审核的注册申请</p>';
        return;
      }

      $("sideCardBody").innerHTML = pending
        .map(
          (user) => `
          <div class="pending-row">
            <span class="avatar">${fmt.esc(user.name.slice(0, 1))}</span>
            <span class="pending-row__text">
              <b>${fmt.esc(user.name)}</b>
              <span>${fmt.esc(user.student_no)} · ${ROLE_LABEL[user.role] || user.role}</span>
            </span>
            <span class="pending-row__actions">
              <button class="link-btn" type="button" data-approve="${user.id}">通过</button>
              <button class="link-btn is-danger" type="button" data-reject="${user.id}">拒绝</button>
            </span>
          </div>`
        )
        .join("");
      return;
    }

    $("sideCardTitle").textContent = "我发布的事务";
    $("sideCardMeta").textContent = "";

    try {
      const data = await api.affairs(`publisher_id=${state.me.id}&page=1&page_size=4`);
      if (!data.items.length) {
        $("sideCardBody").innerHTML = '<p class="empty-inline">你还没有发布过事务</p>';
        return;
      }
      $("sideCardBody").innerHTML = data.items
        .map(
          (item) => `
          <div class="pending-row" data-open="${item.id}" style="cursor:pointer">
            <span class="tag" data-type="${item.type}">${TYPE_LABEL[item.type]}</span>
            <span class="pending-row__text">
              <b>${fmt.esc(item.title)}</b>
              <span>${fmt.shortTime(item.created_at)}</span>
            </span>
            <span class="status" data-status="${item.status}">${STATUS_LABEL[item.status]}</span>
          </div>`
        )
        .join("");
    } catch (error) {
      $("sideCardBody").innerHTML = `<p class="empty-inline">${fmt.esc(error.message)}</p>`;
    }
  }

  async function loadDashboard() {
    $("greetTitle").textContent = `${greetingText()}，${state.me.name}`;
    $("greetDate").textContent = todayText();

    try {
      const [stats, recent, pending] = await Promise.all([
        api.stats(),
        api.affairs("page=1&page_size=5"),
        isStaff() ? api.users("pending") : Promise.resolve({ items: [] }),
      ]);

      $("statTotal").textContent = stats.total;
      $("statWeek").textContent = `本周新增 ${stats.week_new} 条`;
      $("statOpen").textContent = stats.open;
      $("statDone").textContent = stats.done;
      $("statSignup").textContent = stats.signup_total;
      $("statMembers").textContent = `班级成员 ${stats.members.active} 人`;
      $("greetSub").textContent = `当前有 ${stats.open} 条事务进行中，${stats.members.pending} 份注册申请待审核。`;

      renderTypeBars(stats.by_type, stats.total);
      renderStatusSplit(stats);
      renderRecent(recent.items);
      await renderSideCard(pending.items || []);
      updatePendingBadge(stats.members.pending);
    } catch (error) {
      handleError(error);
    }
  }

  function updatePendingBadge(count) {
    const badge = $("navPending");
    if (!isStaff() || !count) {
      badge.hidden = true;
      return;
    }
    badge.textContent = count > 99 ? "99+" : count;
    badge.hidden = false;
  }

  /* ------------------------------------------------------------ 事务台账 -- */

  function buildQuery() {
    const params = new URLSearchParams();
    const s = state.affairs;
    params.set("page", s.page);
    params.set("page_size", s.pageSize);
    if (s.type) params.set("type", s.type);
    if (s.status) params.set("status", s.status);
    if (s.publisherId) params.set("publisher_id", s.publisherId);
    if (s.keyword) params.set("keyword", s.keyword);
    return params.toString();
  }

  function renderRows(items) {
    if (!items.length) {
      $("affairBody").innerHTML = "";
      $("emptyState").hidden = false;
      return;
    }

    $("emptyState").hidden = true;
    $("affairBody").innerHTML = items
      .map((item) => {
        const overdue = fmt.isOverdue(item.deadline, item.status);
        const showSignup = SIGNUP_TYPES.has(item.type);
        const manage = canManage(item);
        return `
          <tr data-id="${item.id}">
            <td>
              <div class="cell-title">
                <div class="cell-title__main">
                  <span class="cell-id">${String(item.id).padStart(3, "0")}</span>
                  <strong>${fmt.esc(item.title)}</strong>
                </div>
                <span>${fmt.esc(item.description || "暂无内容说明")}</span>
              </div>
            </td>
            <td><span class="tag" data-type="${item.type}">${TYPE_LABEL[item.type]}</span></td>
            <td>
              <div class="cell-owner">
                <b>${fmt.esc(item.publisher_name)}</b>
                <small>${ROLE_LABEL[item.publisher_role] || item.publisher_role}</small>
              </div>
            </td>
            <td><span class="cell-time${overdue ? " is-overdue" : ""}">${fmt.shortTime(item.deadline)}</span></td>
            <td><span class="cell-signup">${showSignup ? `${item.signup_count} 人` : "<em>不适用</em>"}</span></td>
            <td><span class="status" data-status="${item.status}">${STATUS_LABEL[item.status]}</span></td>
            <td>
              <div class="row-actions">
                ${
                  manage
                    ? `<button class="link-btn" type="button" data-action="edit" data-id="${item.id}">编辑</button>
                       <button class="link-btn is-danger" type="button" data-action="delete" data-id="${item.id}">删除</button>`
                    : '<button class="link-btn" type="button" data-action="view" data-id="' + item.id + '">查看</button>'
                }
              </div>
            </td>
          </tr>`;
      })
      .join("");
  }

  function renderPager(pagination) {
    state.affairs.totalPages = pagination.total_pages;
    $("pagerInfo").textContent = `第 ${pagination.page} / ${pagination.total_pages} 页 · 共 ${pagination.total} 条记录`;
    $("prevPage").disabled = pagination.page <= 1;
    $("nextPage").disabled = pagination.page >= pagination.total_pages;
  }

  async function loadAffairs() {
    $("affairBody").innerHTML = '<tr><td colspan="7" style="padding:26px 16px;color:var(--faint)">正在加载事务数据…</td></tr>';
    $("emptyState").hidden = true;
    try {
      const data = await api.affairs(buildQuery());
      renderRows(data.items || []);
      renderPager(data.pagination);
    } catch (error) {
      $("affairBody").innerHTML = "";
      $("emptyState").hidden = false;
      $("emptyState").querySelector(".empty__title").textContent = "加载失败";
      $("emptyState").querySelector(".empty__note").textContent = error.message;
    }
  }

  async function loadPublisherOptions() {
    try {
      const data = await api.users("active");
      state.users = data.items || [];
      $("publisherFilter").innerHTML =
        '<option value="">全部发布人</option>' +
        state.users.map((u) => `<option value="${u.id}">${fmt.esc(u.name)}</option>`).join("");
    } catch (error) {
      handleError(error);
    }
  }

  /* ------------------------------------------------------------ 课程表 -- */

  function weekRangeText() {
    const now = new Date();
    const day = now.getDay() === 0 ? 7 : now.getDay();
    const monday = new Date(now);
    monday.setDate(now.getDate() - (day - 1));
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    const label = (d) => `${d.getMonth() + 1} 月 ${d.getDate()} 日`;
    return `本周课程 · ${label(monday)} — ${label(sunday)}`;
  }

  function todayWeekday() {
    const day = new Date().getDay();
    return day === 0 ? 7 : day;
  }

  function renderTimetable() {
    const today = todayWeekday();
    const head = ['<div class="tt-head">节次</div>'];

    WEEKDAYS.forEach((label, index) => {
      const day = index + 1;
      const isToday = day === today;
      head.push(
        `<div class="tt-head${isToday ? " is-today" : ""}">${label}${
          isToday ? '<span class="tt-head__dot"></span>' : ""
        }</div>`
      );
    });

    const cells = [];
    SECTIONS.forEach((section) => {
      const row = section.index + 1;
      cells.push(
        `<div class="tt-time" style="grid-row:${row}"><b>${section.label}</b><span>${section.time}</span></div>`
      );
      for (let day = 1; day <= 7; day += 1) {
        cells.push(
          `<div class="tt-cell${day === today ? " is-today" : ""}" style="grid-column:${
            day + 1
          };grid-row:${row}"></div>`
        );
      }
    });

    const cards = state.courses.map((course) => {
      const start = Math.min(Math.max(course.start_section, 1), 5);
      const end = Math.min(Math.max(course.end_section, start), 5);
      const span = end - start + 1;
      const color = COURSE_COLORS.includes(course.color) ? course.color : "blue";
      return `<button class="tt-course${isStaff() ? "" : " is-static"}" type="button" data-course="${
        course.id
      }" style="grid-column:${course.weekday + 1};grid-row:${start + 1} / span ${span};--c: var(--c-${color})">
        <b>${fmt.esc(course.name)}</b>
        ${course.location ? `<span>${fmt.esc(course.location)}</span>` : ""}
        ${course.teacher ? `<em>${fmt.esc(course.teacher)}</em>` : ""}
      </button>`;
    });

    $("timetable").innerHTML = head.join("") + cells.join("") + cards.join("");
    $("courseMeta").textContent = `共 ${state.courses.length} 门课程`;
    $("weekTitle").textContent = weekRangeText();
  }

  async function loadCourses() {
    try {
      const data = await api.courses();
      state.courses = data.items || [];
      renderTimetable();
    } catch (error) {
      handleError(error);
    }
  }

  function openCourseModal(course) {
    clearFormErrors($("courseForm"), $("courseAlert"));
    state.editingCourseId = course ? course.id : null;
    $("courseModalTitle").textContent = course ? "编辑课程" : "添加课程";
    $("btnDeleteCourse").hidden = !course;

    $("courseName").value = course ? course.name : "";
    $("courseTeacher").value = course ? course.teacher || "" : "";
    $("courseLocation").value = course ? course.location || "" : "";
    $("courseWeekday").value = String(course ? course.weekday : todayWeekday());
    $("courseColor").value = course ? course.color : "blue";
    $("courseStart").value = String(course ? course.start_section : 1);
    $("courseEnd").value = String(course ? course.end_section : 1);
    $("courseNote").value = course ? course.note || "" : "";

    $("courseModal").hidden = false;
    $("courseOverlay").hidden = false;
    document.body.style.overflow = "hidden";
    setTimeout(() => $("courseName").focus(), 40);
  }

  function closeCourseModal() {
    $("courseModal").hidden = true;
    if ($("drawer").hidden && $("affairModal").hidden && $("memberModal").hidden) {
      $("courseOverlay").hidden = true;
      document.body.style.overflow = "";
    }
    state.editingCourseId = null;
  }

  async function submitCourse(event) {
    event.preventDefault();
    clearFormErrors($("courseForm"), $("courseAlert"));

    const payload = {
      name: $("courseName").value.trim(),
      teacher: $("courseTeacher").value.trim() || null,
      location: $("courseLocation").value.trim() || null,
      weekday: Number($("courseWeekday").value),
      start_section: Number($("courseStart").value),
      end_section: Number($("courseEnd").value),
      color: $("courseColor").value,
      note: $("courseNote").value.trim() || null,
    };

    if (!payload.name) {
      showFormError($("courseForm"), $("courseAlert"), "请填写课程名称", "name");
      return;
    }
    if (payload.end_section < payload.start_section) {
      showFormError($("courseForm"), $("courseAlert"), "结束节次不能早于开始节次", "end_section");
      return;
    }

    const button = $("btnSubmitCourse");
    button.classList.add("is-busy");
    button.textContent = "保存中…";

    try {
      if (state.editingCourseId) {
        await api.updateCourse(state.editingCourseId, payload);
        toast("课程已更新");
      } else {
        await api.createCourse(payload);
        toast("课程已添加");
      }
      closeCourseModal();
      await loadCourses();
    } catch (error) {
      if (error.status === 401) {
        handleError(error);
      } else {
        showFormError($("courseForm"), $("courseAlert"), error.message);
      }
    } finally {
      button.classList.remove("is-busy");
      button.textContent = "保存课程";
    }
  }

  async function removeCourse() {
    if (!state.editingCourseId) return;
    if (!window.confirm("确定删除这门课程吗？删除后无法恢复。")) return;
    try {
      await api.removeCourse(state.editingCourseId);
      toast("课程已删除");
      closeCourseModal();
      await loadCourses();
    } catch (error) {
      handleError(error);
    }
  }

  /* ------------------------------------------------------------ 班级聊天 -- */

  function chatTime(value) {
    return value ? String(value).slice(11, 16) : "";
  }

  function chatDayLabel(value) {
    const date = String(value).slice(0, 10);
    const today = new Date();
    const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(
      today.getDate()
    ).padStart(2, "0")}`;
    if (date === todayKey) return "今天";
    return `${Number(date.slice(5, 7))} 月 ${Number(date.slice(8, 10))} 日`;
  }

  function chatNodeHtml(message) {
    const self = message.user_id === state.me.id;
    const canDelete = self || isAdmin();
    return `
      <div class="chat__msg${self ? " is-self" : ""}" data-msg="${message.id}">
        <span class="chat__avatar">${fmt.esc(message.name.slice(0, 1))}</span>
        <div class="chat__body">
          <div class="chat__meta">
            <b>${fmt.esc(message.name)}</b>
            <span>${chatTime(message.created_at)}</span>
            ${
              canDelete
                ? `<button class="link-btn chat__delete" type="button" data-delete-msg="${message.id}">撤回</button>`
                : ""
            }
          </div>
          <div class="chat__bubble">${fmt.esc(message.content)}</div>
        </div>
      </div>`;
  }

  function appendChat(items) {
    if (!items.length) return;
    const list = $("chatList");
    const nearBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
    const html = [];

    items.forEach((message) => {
      const day = String(message.created_at).slice(0, 10);
      if (day !== state.chat.lastDate) {
        state.chat.lastDate = day;
        html.push(`<span class="chat__day">${chatDayLabel(message.created_at)}</span>`);
      }
      html.push(chatNodeHtml(message));
    });

    list.insertAdjacentHTML("beforeend", html.join(""));
    state.chat.lastId = items[items.length - 1].id;

    if (nearBottom || list.dataset.initial !== "1") {
      list.scrollTop = list.scrollHeight;
      list.dataset.initial = "1";
    }
  }

  function updateChatMeta() {
    $("chatMeta").textContent = `${state.chat.count} 条消息 · 每 4 秒自动刷新`;
  }

  async function loadChat() {
    if (!state.chat.loaded) {
      state.chat.loaded = true;
      state.chat.lastId = 0;
      state.chat.lastDate = "";
      $("chatList").innerHTML = "";
      try {
        const data = await api.messages(0);
        appendChat(data.items || []);
        state.chat.count = data.total;
        updateChatMeta();
      } catch (error) {
        $("chatList").innerHTML = `<p class="empty-inline">${fmt.esc(error.message)}</p>`;
      }
    }
    startChatPolling();
  }

  function startChatPolling() {
    stopChatPolling();
    state.chat.timer = setInterval(async () => {
      if (state.route !== "chat") return;
      try {
        const data = await api.messages(state.chat.lastId);
        appendChat(data.items || []);
        state.chat.count = data.total;
        updateChatMeta();
      } catch (error) {
        /* 轮询失败静默等待下一轮 */
      }
    }, CHAT_POLL_MS);
  }

  function stopChatPolling() {
    if (state.chat.timer) {
      clearInterval(state.chat.timer);
      state.chat.timer = null;
    }
  }

  async function sendChat(event) {
    event.preventDefault();
    const input = $("chatInput");
    const content = input.value.trim();
    if (!content) return;

    const button = $("chatSend");
    button.disabled = true;
    try {
      const message = await api.sendMessage(content);
      appendChat([message]);
      state.chat.count += 1;
      updateChatMeta();
      input.value = "";
      input.style.height = "";
    } catch (error) {
      handleError(error);
    } finally {
      button.disabled = false;
      input.focus();
    }
  }

  async function removeChat(messageId) {
    try {
      await api.removeMessage(messageId);
      const node = document.querySelector(`[data-msg="${messageId}"]`);
      if (node) node.remove();
      state.chat.count = Math.max(0, state.chat.count - 1);
      updateChatMeta();
      toast("消息已撤回");
    } catch (error) {
      handleError(error);
    }
  }

  /* ------------------------------------------------------------ 成员管理 -- */

  function memberActions(user) {
    const self = user.id === state.me.id;

    if (self) {
      return '<span class="cell-time">本人</span>';
    }

    // 待审核申请：管理员与班委都可处理
    if (user.status === "pending" && isStaff()) {
      return `
        <button class="link-btn" type="button" data-member-action="approve" data-id="${user.id}">通过</button>
        <button class="link-btn is-danger" type="button" data-member-action="reject" data-id="${user.id}">拒绝</button>`;
    }

    // 角色与状态调整、移除：仅管理员
    if (!isAdmin()) return "";

    const buttons = [];
    if (user.status === "active") {
      const nextRole = user.role === "committee" ? "student" : "committee";
      buttons.push(
        `<button class="link-btn" type="button" data-member-action="role" data-id="${user.id}" data-role="${nextRole}">${
          nextRole === "committee" ? "设为班委" : "取消班委"
        }</button>`
      );
      buttons.push(`<button class="link-btn" type="button" data-member-action="status" data-id="${user.id}" data-status="disabled">停用</button>`);
    } else if (user.status === "disabled") {
      buttons.push(`<button class="link-btn" type="button" data-member-action="status" data-id="${user.id}" data-status="active">启用</button>`);
    } else if (user.status === "rejected") {
      buttons.push(`<button class="link-btn" type="button" data-member-action="approve" data-id="${user.id}">通过</button>`);
    }
    buttons.push(`<button class="link-btn is-danger" type="button" data-member-action="delete" data-id="${user.id}">删除</button>`);

    return buttons.join("");
  }

  function renderMembers() {
    const keyword = state.members.keyword.trim().toLowerCase();
    const items = state.members.items.filter((user) => {
      if (!keyword) return true;
      return (
        user.name.toLowerCase().includes(keyword) || user.student_no.toLowerCase().includes(keyword)
      );
    });

    if (!items.length) {
      $("memberBody").innerHTML = "";
      $("memberEmpty").hidden = false;
      return;
    }

    $("memberEmpty").hidden = true;
    $("memberBody").innerHTML = items
      .map(
        (user) => `
        <tr>
          <td>
            <div class="member">
              <span class="member__avatar">${fmt.esc(user.name.slice(0, 1))}</span>
              <span class="member__text">
                <b>${fmt.esc(user.name)}</b>
                <span>${fmt.esc(user.student_no)}</span>
              </span>
            </div>
          </td>
          <td><span class="role-tag" data-role="${user.role}">${ROLE_LABEL[user.role] || user.role}</span></td>
          <td><span class="status" data-status="${user.status}">${USER_STATUS_LABEL[user.status] || user.status}</span></td>
          <td><span class="cell-signup">${user.affair_count} / ${user.signup_count}</span></td>
          <td><span class="cell-time">${fmt.dateOnly(user.created_at)}</span></td>
          <td><div class="row-actions">${memberActions(user)}</div></td>
        </tr>`
      )
      .join("");
  }

  function renderMemberSummary(summary) {
    state.members.summary = summary || {};
    $("countAll").textContent = summary.total || 0;
    $("countPending").textContent = summary.pending || 0;
    $("countActive").textContent = summary.active || 0;
    $("countRejected").textContent = summary.rejected || 0;
    $("countDisabled").textContent = summary.disabled || 0;
    updatePendingBadge(summary.pending || 0);
  }

  async function loadMembers() {
    try {
      const data = await api.users(state.members.status);
      state.members.items = data.items || [];
      renderMemberSummary(data.summary);
      renderMembers();
    } catch (error) {
      handleError(error);
    }
  }

  async function memberAction(action, id, dataset) {
    try {
      if (action === "approve") {
        await api.approveUser(id);
        toast("已通过该成员的注册申请");
      } else if (action === "reject") {
        await api.rejectUser(id);
        toast("已拒绝该成员的注册申请");
      } else if (action === "role") {
        await api.updateUser(id, { role: dataset.role });
        toast("角色已更新");
      } else if (action === "status") {
        await api.updateUser(id, { status: dataset.status });
        toast(dataset.status === "disabled" ? "账号已停用" : "账号已启用");
      } else if (action === "delete") {
        if (!window.confirm("确定移除该成员吗？此操作不可恢复。")) return;
        await api.removeUser(id);
        toast("成员已移除");
      }
      await loadMembers();
      if (state.route === "dashboard") loadDashboard();
    } catch (error) {
      handleError(error);
    }
  }

  /* ------------------------------------------------------------ 详情抽屉 -- */

  function openDrawer() {
    $("drawer").hidden = false;
    $("drawerOverlay").hidden = false;
    document.body.style.overflow = "hidden";
  }

  function closeDrawer() {
    $("drawer").hidden = true;
    if ($("affairModal").hidden && $("memberModal").hidden && $("courseModal").hidden) {
      $("drawerOverlay").hidden = true;
      document.body.style.overflow = "";
    }
    state.detail = null;
  }

  function renderSignups(items) {
    state.detailSignups = items;
    $("signupCount").textContent = items.length;

    if (!items.length) {
      $("signupList").innerHTML = '<li class="signup__empty">暂无成员报名，点击右上角按钮参与。</li>';
      return;
    }

    $("signupList").innerHTML = items
      .map(
        (item) => `
        <li>
          <span class="signup__who">
            <b>${fmt.esc(item.name)}</b>
            <span>${fmt.esc(item.student_no)}</span>
          </span>
          <span class="signup__who">
            ${item.remark ? `<span class="signup__remark">${fmt.esc(item.remark)}</span>` : ""}
            ${
              isAdmin()
                ? `<button class="link-btn is-danger" type="button" data-cancel-signup="${item.user_id}">移除</button>`
                : ""
            }
          </span>
        </li>`
      )
      .join("");
  }

  function renderSignupControls(affair) {
    if (!SIGNUP_TYPES.has(affair.type)) {
      $("signupBlock").hidden = true;
      return;
    }

    $("signupBlock").hidden = false;
    const joined = state.detailSignups.some((item) => item.user_id === state.me.id);
    const closed = affair.status !== "open";
    const expired = fmt.isOverdue(affair.deadline, affair.status === "done" ? "done" : "open");

    $("btnSignup").hidden = false;
    $("btnSignup").disabled = closed || expired;
    $("btnSignup").textContent = joined ? "取消报名" : "我要报名";
    $("btnSignup").dataset.joined = joined ? "1" : "0";

    if (closed) {
      $("signupHint").textContent = "事务已关闭，报名通道不再开放。";
    } else if (expired) {
      $("signupHint").textContent = "报名已截止，如需补报请联系发布人。";
    } else if (joined) {
      $("signupHint").textContent = "你已报名该事务，可在截止前取消。";
    } else {
      $("signupHint").textContent = "报名后将同步至名单，可在截止前取消。";
    }
  }

  function renderDetail(affair, signups) {
    $("drawerId").textContent = `NO. ${String(affair.id).padStart(3, "0")} / ${TYPE_LABEL[affair.type]}`;
    $("drawerType").textContent = TYPE_LABEL[affair.type];
    $("drawerType").dataset.type = affair.type;
    $("drawerStatus").textContent = STATUS_LABEL[affair.status];
    $("drawerStatus").dataset.status = affair.status;
    $("drawerTitle").textContent = affair.title;
    $("drawerPublisher").textContent = `${affair.publisher_name} · ${ROLE_LABEL[affair.publisher_role] || ""}`;
    $("drawerCreated").textContent = fmt.shortTime(affair.created_at);
    $("drawerDeadline").textContent = affair.deadline ? fmt.shortTime(affair.deadline) : "未设置";
    $("drawerLocation").textContent = affair.location || "未设置";
    $("drawerDesc").textContent = affair.description || "该事务暂无内容说明。";

    renderSignups(signups);
    renderSignupControls(affair);

    const manage = canManage(affair);
    $("btnEdit").hidden = !manage;
    $("btnDelete").hidden = !manage;
  }

  async function openDetail(affairId) {
    try {
      const [affair, signups] = await Promise.all([api.affair(affairId), api.signups(affairId)]);
      state.detail = affair;
      renderDetail(affair, signups.items || []);
      openDrawer();
    } catch (error) {
      handleError(error);
    }
  }

  async function refreshDetail() {
    if ($("drawer").hidden || !state.detail) return;
    const id = state.detail.id;
    const [affair, signups] = await Promise.all([api.affair(id), api.signups(id)]);
    state.detail = affair;
    renderDetail(affair, signups.items || []);
  }

  /* ------------------------------------------------------------ 事务表单 -- */

  function clearFormErrors(form, alertNode) {
    form.querySelectorAll(".field").forEach((field) => field.classList.remove("has-error"));
    form.querySelectorAll(".field__error").forEach((node) => {
      node.textContent = "";
    });
    alertNode.hidden = true;
    alertNode.textContent = "";
  }

  function showFormError(form, alertNode, message, fieldName) {
    if (fieldName) {
      const input = form.querySelector(`[name="${fieldName}"]`);
      if (input) {
        const wrapper = input.closest(".field");
        wrapper.classList.add("has-error");
        const slot = wrapper.querySelector(".field__error");
        if (slot) slot.textContent = message;
        return;
      }
    }
    alertNode.textContent = message;
    alertNode.hidden = false;
  }

  function openAffairModal(affair) {
    clearFormErrors($("affairForm"), $("affairAlert"));
    state.editingId = affair ? affair.id : null;
    $("affairModalTitle").textContent = affair ? "编辑事务" : "新建事务";

    $("fieldTitle").value = affair ? affair.title : "";
    $("fieldType").value = affair ? affair.type : "notice";
    $("fieldStatus").value = affair ? affair.status : "open";
    $("fieldDeadline").value = affair ? fmt.toInputValue(affair.deadline) : "";
    $("fieldLocation").value = affair ? affair.location || "" : "";
    $("fieldDesc").value = affair ? affair.description || "" : "";

    $("affairModal").hidden = false;
    $("affairOverlay").hidden = false;
    document.body.style.overflow = "hidden";
    setTimeout(() => $("fieldTitle").focus(), 40);
  }

  function closeAffairModal() {
    $("affairModal").hidden = true;
    if ($("drawer").hidden && $("memberModal").hidden && $("courseModal").hidden) {
      $("affairOverlay").hidden = true;
      document.body.style.overflow = "";
    }
    state.editingId = null;
  }

  async function submitAffair(event) {
    event.preventDefault();
    clearFormErrors($("affairForm"), $("affairAlert"));

    const payload = {
      title: $("fieldTitle").value.trim(),
      type: $("fieldType").value,
      status: $("fieldStatus").value,
      deadline: fmt.fromInputValue($("fieldDeadline").value),
      location: $("fieldLocation").value.trim() || null,
      description: $("fieldDesc").value.trim() || null,
    };

    if (payload.title.length < 2) {
      showFormError($("affairForm"), $("affairAlert"), "标题至少需要 2 个字符", "title");
      $("fieldTitle").focus();
      return;
    }

    const button = $("btnSubmitAffair");
    button.classList.add("is-busy");
    button.textContent = "保存中…";

    try {
      if (state.editingId) {
        await api.updateAffair(state.editingId, payload);
        toast("事务已更新");
      } else {
        await api.createAffair(payload);
        toast("事务已创建");
      }
      closeAffairModal();
      if (state.route === "affairs") await loadAffairs();
      if (state.route === "dashboard") await loadDashboard();
      await refreshDetail();
    } catch (error) {
      if (error.status === 401) {
        handleError(error);
      } else {
        showFormError($("affairForm"), $("affairAlert"), error.message);
      }
    } finally {
      button.classList.remove("is-busy");
      button.textContent = "保存事务";
    }
  }

  async function removeAffair(affairId, title) {
    if (!window.confirm(`确定删除事务「${title}」吗？\n删除后报名记录将一并移除，且无法恢复。`)) return;
    try {
      await api.removeAffair(affairId);
      toast("事务已删除");
      if (state.detail && state.detail.id === affairId) closeDrawer();
      if (state.affairs.page > 1 && $("affairBody").children.length === 1) state.affairs.page -= 1;
      if (state.route === "affairs") await loadAffairs();
      if (state.route === "dashboard") await loadDashboard();
    } catch (error) {
      handleError(error);
    }
  }

  /* ------------------------------------------------------------ 报名操作 -- */

  async function toggleSignup() {
    if (!state.detail) return;
    const joined = $("btnSignup").dataset.joined === "1";
    $("btnSignup").classList.add("is-busy");

    try {
      const data = joined
        ? await api.cancelSignup(state.detail.id, state.me.id)
        : await api.signup(state.detail.id, { remark: null });
      toast(joined ? "已取消报名" : "报名成功");
      renderSignups(data.items || []);
      renderSignupControls(state.detail);
      if (state.route === "affairs") loadAffairs();
      if (state.route === "dashboard") loadDashboard();
    } catch (error) {
      handleError(error);
    } finally {
      $("btnSignup").classList.remove("is-busy");
    }
  }

  async function cancelSignup(userId) {
    if (!state.detail) return;
    try {
      const data = await api.cancelSignup(state.detail.id, userId);
      toast("已移除该成员的报名");
      renderSignups(data.items || []);
      renderSignupControls(state.detail);
      if (state.route === "affairs") loadAffairs();
    } catch (error) {
      handleError(error);
    }
  }

  /* ------------------------------------------------------------ 成员表单 -- */

  function openMemberModal() {
    clearFormErrors($("memberForm"), $("memberAlert"));
    $("memberNo").value = "";
    $("memberName").value = "";
    $("memberRole").value = "student";
    $("memberPassword").value = "123456";
    $("memberModal").hidden = false;
    $("memberOverlay").hidden = false;
    document.body.style.overflow = "hidden";
    setTimeout(() => $("memberNo").focus(), 40);
  }

  function closeMemberModal() {
    $("memberModal").hidden = true;
    if ($("drawer").hidden && $("affairModal").hidden && $("courseModal").hidden) {
      $("memberOverlay").hidden = true;
      document.body.style.overflow = "";
    }
  }

  async function submitMember(event) {
    event.preventDefault();
    clearFormErrors($("memberForm"), $("memberAlert"));

    const payload = {
      student_no: $("memberNo").value.trim(),
      name: $("memberName").value.trim(),
      role: $("memberRole").value,
      password: $("memberPassword").value.trim() || "123456",
    };

    if (payload.student_no.length < 4) {
      showFormError($("memberForm"), $("memberAlert"), "学号至少 4 个字符", "student_no");
      return;
    }
    if (payload.name.length < 2) {
      showFormError($("memberForm"), $("memberAlert"), "姓名至少 2 个字符", "name");
      return;
    }

    const button = $("btnSubmitMember");
    button.classList.add("is-busy");
    button.textContent = "添加中…";

    try {
      await api.createUser(payload);
      toast("成员已添加");
      closeMemberModal();
      await loadMembers();
      await loadPublisherOptions();
    } catch (error) {
      if (error.status === 401) {
        handleError(error);
      } else {
        showFormError($("memberForm"), $("memberAlert"), error.message);
      }
    } finally {
      button.classList.remove("is-busy");
      button.textContent = "添加成员";
    }
  }

  /* ---------------------------------------------------------------- 事件 -- */

  let searchTimer = null;
  let memberSearchTimer = null;

  function bindEvents() {
    document.querySelectorAll(".nav__item").forEach((item) => {
      item.addEventListener("click", () => go(item.dataset.route));
    });

    $("themeSwitch").addEventListener("click", (event) => {
      const swatch = event.target.closest(".swatch");
      if (swatch) theme.apply(swatch.dataset.themeValue);
    });

    $("btnLogout").addEventListener("click", async () => {
      try {
        await api.logout();
      } catch (error) {
        /* 令牌可能已失效，仍然清理本地状态 */
      }
      store.clear();
      location.replace("/login.html");
    });

    $("btnGotoAffairs").addEventListener("click", () => go("affairs"));
    $("btnGotoMembers").addEventListener("click", () => go("members"));

    // 概览：待审核快捷操作
    $("sideCardBody").addEventListener("click", (event) => {
      const approve = event.target.closest("[data-approve]");
      const reject = event.target.closest("[data-reject]");
      const open = event.target.closest("[data-open]");
      if (approve) memberAction("approve", Number(approve.dataset.approve), {});
      else if (reject) memberAction("reject", Number(reject.dataset.reject), {});
      else if (open) openDetail(Number(open.dataset.open));
    });

    $("recentList").addEventListener("click", (event) => {
      const row = event.target.closest(".recent__row");
      if (row) openDetail(Number(row.dataset.id));
    });

    // 事务筛选
    $("typeTabs").addEventListener("click", (event) => {
      const tab = event.target.closest(".tab");
      if (!tab) return;
      $("typeTabs").querySelectorAll(".tab").forEach((node) => node.classList.remove("is-active"));
      tab.classList.add("is-active");
      state.affairs.type = tab.dataset.type;
      state.affairs.page = 1;
      loadAffairs();
    });

    $("searchInput").addEventListener("input", (event) => {
      clearTimeout(searchTimer);
      const value = event.target.value.trim();
      searchTimer = setTimeout(() => {
        state.affairs.keyword = value;
        state.affairs.page = 1;
        loadAffairs();
      }, 280);
    });

    $("statusFilter").addEventListener("change", (event) => {
      state.affairs.status = event.target.value;
      state.affairs.page = 1;
      loadAffairs();
    });

    $("publisherFilter").addEventListener("change", (event) => {
      state.affairs.publisherId = event.target.value;
      state.affairs.page = 1;
      loadAffairs();
    });

    $("prevPage").addEventListener("click", () => {
      if (state.affairs.page > 1) {
        state.affairs.page -= 1;
        loadAffairs();
      }
    });

    $("nextPage").addEventListener("click", () => {
      if (state.affairs.page < state.affairs.totalPages) {
        state.affairs.page += 1;
        loadAffairs();
      }
    });

    $("btnCreate").addEventListener("click", () => openAffairModal(null));

    $("affairBody").addEventListener("click", (event) => {
      const actionBtn = event.target.closest("[data-action]");
      if (actionBtn) {
        event.stopPropagation();
        const id = Number(actionBtn.dataset.id);
        const row = actionBtn.closest("tr");
        const title = row ? row.querySelector(".cell-title strong").textContent : "";
        if (actionBtn.dataset.action === "edit") {
          api
            .affair(id)
            .then((affair) => openAffairModal(affair))
            .catch(handleError);
        } else if (actionBtn.dataset.action === "delete") {
          removeAffair(id, title);
        } else {
          openDetail(id);
        }
        return;
      }
      const row = event.target.closest("tr[data-id]");
      if (row) openDetail(Number(row.dataset.id));
    });

    // 成员筛选
    $("memberTabs").addEventListener("click", (event) => {
      const tab = event.target.closest(".tab");
      if (!tab) return;
      $("memberTabs").querySelectorAll(".tab").forEach((node) => node.classList.remove("is-active"));
      tab.classList.add("is-active");
      state.members.status = tab.dataset.status;
      loadMembers();
    });

    $("memberSearch").addEventListener("input", (event) => {
      clearTimeout(memberSearchTimer);
      const value = event.target.value;
      memberSearchTimer = setTimeout(() => {
        state.members.keyword = value;
        renderMembers();
      }, 200);
    });

    $("memberBody").addEventListener("click", (event) => {
      const btn = event.target.closest("[data-member-action]");
      if (!btn) return;
      memberAction(btn.dataset.memberAction, Number(btn.dataset.id), btn.dataset);
    });

    $("btnAddMember").addEventListener("click", openMemberModal);

    // 课程表
    $("btnAddCourse").addEventListener("click", () => openCourseModal(null));
    $("timetable").addEventListener("click", (event) => {
      const button = event.target.closest("[data-course]");
      if (!button || !isStaff()) return;
      const course = state.courses.find((item) => item.id === Number(button.dataset.course));
      if (course) openCourseModal(course);
    });
    $("courseForm").addEventListener("submit", submitCourse);
    $("btnCloseCourse").addEventListener("click", closeCourseModal);
    $("btnCancelCourse").addEventListener("click", closeCourseModal);
    $("courseOverlay").addEventListener("click", closeCourseModal);
    $("btnDeleteCourse").addEventListener("click", removeCourse);

    // 班级聊天
    $("chatForm").addEventListener("submit", sendChat);
    $("chatInput").addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        $("chatForm").requestSubmit();
      }
    });
    $("chatInput").addEventListener("input", (event) => {
      const input = event.target;
      input.style.height = "auto";
      input.style.height = `${Math.min(input.scrollHeight, 120)}px`;
    });
    $("chatList").addEventListener("click", (event) => {
      const button = event.target.closest("[data-delete-msg]");
      if (button) removeChat(Number(button.dataset.deleteMsg));
    });

    // 抽屉与弹窗
    $("btnCloseDrawer").addEventListener("click", closeDrawer);
    $("drawerOverlay").addEventListener("click", closeDrawer);
    $("btnEdit").addEventListener("click", () => {
      if (state.detail) openAffairModal(state.detail);
    });
    $("btnDelete").addEventListener("click", () => {
      if (state.detail) removeAffair(state.detail.id, state.detail.title);
    });
    $("btnSignup").addEventListener("click", toggleSignup);
    $("signupList").addEventListener("click", (event) => {
      const btn = event.target.closest("[data-cancel-signup]");
      if (btn) cancelSignup(Number(btn.dataset.cancelSignup));
    });

    $("btnCloseAffair").addEventListener("click", closeAffairModal);
    $("btnCancelAffair").addEventListener("click", closeAffairModal);
    $("affairOverlay").addEventListener("click", closeAffairModal);
    $("affairForm").addEventListener("submit", submitAffair);

    $("btnCloseMember").addEventListener("click", closeMemberModal);
    $("btnCancelMember").addEventListener("click", closeMemberModal);
    $("memberOverlay").addEventListener("click", closeMemberModal);
    $("memberForm").addEventListener("submit", submitMember);

    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      if (!$("courseModal").hidden) closeCourseModal();
      else if (!$("memberModal").hidden) closeMemberModal();
      else if (!$("affairModal").hidden) closeAffairModal();
      else if (!$("drawer").hidden) closeDrawer();
    });

    window.addEventListener("hashchange", renderRoute);
  }

  /* ---------------------------------------------------------------- 启动 -- */

  function renderShell() {
    const me = state.me;
    $("userName").textContent = me.name;
    $("userRole").textContent = `${ROLE_LABEL[me.role]} · ${me.student_no}`;
    $("userAvatar").textContent = me.name.slice(0, 1);

    $("btnAddMember").hidden = !isAdmin();
    $("btnAddCourse").hidden = !isStaff();

    if (isAdmin()) {
      $("memberSub").textContent = "审核注册申请、调整角色与维护班级名册。";
    } else if (isStaff()) {
      $("memberSub").textContent = "可审核注册申请；角色调整与成员移除由管理员完成。";
    } else {
      $("memberSub").textContent = "查看班级名册与成员参与情况。";
      $("timetableSub").textContent = "本周课程安排，点击课程可查看详情。";
    }

    // 待审核仅管理员与班委可见
    const pendingTab = document.querySelector('#memberTabs .tab[data-status="pending"]');
    if (pendingTab) pendingTab.hidden = !isStaff();

    const memberTable = document.querySelector(".table--members");
    if (memberTable) memberTable.classList.toggle("table--readonly", !isStaff());
  }

  async function boot() {
    theme.init();

    if (!store.token()) {
      location.replace("/login.html");
      return;
    }

    try {
      state.me = await api.me();
      store.saveUser(state.me);
    } catch (error) {
      store.clear();
      location.replace("/login.html");
      return;
    }

    renderShell();
    bindEvents();
    await loadPublisherOptions();

    if (!location.hash) location.hash = "#/dashboard";
    renderRoute();
  }

  document.addEventListener("DOMContentLoaded", boot);
})();
