/* ==========================================================================
   公共脚本：登录态存储、接口封装、主题切换、格式化工具
   通过 window.CAMS 暴露给页面脚本使用
   ========================================================================== */

window.CAMS = (function () {
  "use strict";

  const TOKEN_KEY = "cams.token";
  const USER_KEY = "cams.user";
  const THEME_KEY = "cams.theme";
  const THEMES = ["light", "dark", "mint", "ocean"];

  /* ------------------------------------------------------------ 登录态 -- */

  const store = {
    token() {
      try {
        return localStorage.getItem(TOKEN_KEY) || "";
      } catch (error) {
        return "";
      }
    },
    user() {
      try {
        return JSON.parse(localStorage.getItem(USER_KEY) || "null");
      } catch (error) {
        return null;
      }
    },
    save(token, user) {
      localStorage.setItem(TOKEN_KEY, token);
      localStorage.setItem(USER_KEY, JSON.stringify(user));
    },
    saveUser(user) {
      localStorage.setItem(USER_KEY, JSON.stringify(user));
    },
    clear() {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
    },
  };

  /* ---------------------------------------------------------------- 请求 -- */

  class ApiError extends Error {
    constructor(message, status) {
      super(message);
      this.name = "ApiError";
      this.status = status;
    }
  }

  async function request(path, options) {
    const config = Object.assign({ method: "GET", headers: {} }, options || {});
    const token = store.token();
    if (token) config.headers.Authorization = `Bearer ${token}`;
    if (config.body !== undefined) {
      config.headers["Content-Type"] = "application/json";
      config.body = JSON.stringify(config.body);
    }

    let response;
    try {
      response = await fetch(path, config);
    } catch (error) {
      throw new ApiError("网络连接失败，请确认后端服务已启动", 0);
    }

    if (response.status === 204) return null;

    let payload = null;
    try {
      payload = await response.json();
    } catch (error) {
      payload = null;
    }

    if (!response.ok) {
      const message = (payload && payload.message) || `请求失败（HTTP ${response.status}）`;
      throw new ApiError(message, response.status);
    }

    return payload ? payload.data : null;
  }

  const api = {
    health: () => request("/api/health"),
    login: (body) => request("/api/auth/login", { method: "POST", body }),
    register: (body) => request("/api/auth/register", { method: "POST", body }),
    logout: () => request("/api/auth/logout", { method: "POST" }),
    me: () => request("/api/auth/me"),

    stats: () => request("/api/affairs/stats"),
    affairs: (query) => request(`/api/affairs?${query}`),
    affair: (id) => request(`/api/affairs/${id}`),
    createAffair: (body) => request("/api/affairs", { method: "POST", body }),
    updateAffair: (id, body) => request(`/api/affairs/${id}`, { method: "PUT", body }),
    removeAffair: (id) => request(`/api/affairs/${id}`, { method: "DELETE" }),
    signups: (id) => request(`/api/affairs/${id}/signups`),
    signup: (id, body) => request(`/api/affairs/${id}/signups`, { method: "POST", body }),
    cancelSignup: (id, userId) =>
      request(`/api/affairs/${id}/signups/${userId}`, { method: "DELETE" }),

    users: (status) => request(`/api/users${status ? `?status=${status}` : ""}`),
    createUser: (body) => request("/api/users", { method: "POST", body }),
    updateUser: (id, body) => request(`/api/users/${id}`, { method: "PUT", body }),
    approveUser: (id) => request(`/api/users/${id}/approve`, { method: "POST" }),
    rejectUser: (id) => request(`/api/users/${id}/reject`, { method: "POST" }),
    removeUser: (id) => request(`/api/users/${id}`, { method: "DELETE" }),

    courses: () => request("/api/courses"),
    createCourse: (body) => request("/api/courses", { method: "POST", body }),
    updateCourse: (id, body) => request(`/api/courses/${id}`, { method: "PUT", body }),
    removeCourse: (id) => request(`/api/courses/${id}`, { method: "DELETE" }),

    messages: (afterId) => request(`/api/messages?after_id=${afterId}&limit=80`),
    sendMessage: (content) => request("/api/messages", { method: "POST", body: { content } }),
    removeMessage: (id) => request(`/api/messages/${id}`, { method: "DELETE" }),
  };

  /* ---------------------------------------------------------------- 主题 -- */

  const theme = {
    list: THEMES,
    current() {
      return document.documentElement.getAttribute("data-theme") || "light";
    },
    apply(name) {
      const value = THEMES.includes(name) ? name : "light";
      document.documentElement.setAttribute("data-theme", value);
      try {
        localStorage.setItem(THEME_KEY, value);
      } catch (error) {
        /* 忽略隐私模式下的写入失败 */
      }
      document.querySelectorAll(".swatch").forEach((node) => {
        node.classList.toggle("is-active", node.dataset.themeValue === value);
      });
      return value;
    },
    init() {
      let saved = "light";
      try {
        saved = localStorage.getItem(THEME_KEY) || "light";
      } catch (error) {
        saved = "light";
      }
      this.apply(saved);
    },
  };

  /* ---------------------------------------------------------------- 工具 -- */

  const fmt = {
    esc(value) {
      if (value === null || value === undefined) return "";
      return String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
    },
    shortTime(value) {
      if (!value) return "未设置";
      return String(value).slice(0, 16).replace("T", " ");
    },
    dateOnly(value) {
      if (!value) return "-";
      return String(value).slice(0, 10);
    },
    isOverdue(value, status) {
      if (!value || status === "done") return false;
      const parsed = new Date(String(value).replace(" ", "T"));
      if (Number.isNaN(parsed.getTime())) return false;
      return parsed.getTime() < Date.now();
    },
    toInputValue(value) {
      if (!value) return "";
      const text = String(value).trim().replace(" ", "T");
      return text.length > 16 ? text.slice(0, 16) : text;
    },
    fromInputValue(value) {
      if (!value) return null;
      return String(value).replace("T", " ");
    },
  };

  return { store, api, theme, fmt, ApiError };
})();
