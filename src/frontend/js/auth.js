/* ==========================================================================
   登录 / 注册页脚本
   ========================================================================== */

(function () {
  "use strict";

  const { api, store, theme } = window.CAMS;
  const page = document.body.dataset.page;

  const $ = (id) => document.getElementById(id);

  /* ------------------------------------------------------------ 主题与插画 -- */

  theme.init();
  document.querySelectorAll(".swatch").forEach((swatch) => {
    swatch.addEventListener("click", () => theme.apply(swatch.dataset.themeValue));
  });

  async function injectHero() {
    const holder = $("heroArt");
    if (!holder) return;
    try {
      const response = await fetch("assets/pencil-hero.svg");
      if (!response.ok) return;
      holder.innerHTML = await response.text();
    } catch (error) {
      /* 插画加载失败不影响表单使用 */
    }
  }

  /* ---------------------------------------------------------------- 提示 -- */

  let toastTimer = null;

  function toast(message, isError) {
    const node = $("toast");
    if (!node) return;
    node.textContent = message;
    node.classList.toggle("is-error", Boolean(isError));
    node.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      node.hidden = true;
    }, 2800);
  }

  function clearErrors(form, alertNode) {
    form.querySelectorAll(".auth-field").forEach((field) => field.classList.remove("has-error"));
    form.querySelectorAll(".auth-field__error").forEach((node) => {
      node.textContent = "";
    });
    if (alertNode) {
      alertNode.hidden = true;
      alertNode.textContent = "";
    }
  }

  function fieldError(form, alertNode, name, message) {
    const input = form.querySelector(`[name="${name}"]`);
    if (input) {
      const wrapper = input.closest(".auth-field");
      wrapper.classList.add("has-error");
      const slot = wrapper.querySelector(".auth-field__error");
      if (slot) slot.textContent = message;
      input.focus();
      return;
    }
    if (alertNode) {
      alertNode.textContent = message;
      alertNode.hidden = false;
    }
  }

  /* ---------------------------------------------------------------- 登录 -- */

  function initLogin() {
    const form = $("loginForm");
    const alertNode = $("loginAlert");
    const button = $("loginSubmit");

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      clearErrors(form, alertNode);

      const studentNo = $("loginNo").value.trim();
      const password = $("loginPassword").value;

      if (!studentNo) return fieldError(form, alertNode, "student_no", "请输入学号");
      if (!password) return fieldError(form, alertNode, "password", "请输入密码");

      button.disabled = true;
      button.textContent = "登录中…";

      try {
        const data = await api.login({ student_no: studentNo, password });
        store.save(data.token, data.user);
        location.replace("/");
      } catch (error) {
        alertNode.textContent = error.message;
        alertNode.hidden = false;
        button.disabled = false;
        button.textContent = "登录";
      }
    });
  }

  /* ---------------------------------------------------------------- 注册 -- */

  function initRegister() {
    const form = $("registerForm");
    const alertNode = $("registerAlert");
    const button = $("registerSubmit");

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      clearErrors(form, alertNode);

      const payload = {
        student_no: $("regNo").value.trim(),
        name: $("regName").value.trim(),
        password: $("regPassword").value,
      };
      const confirm = $("regConfirm").value;

      if (payload.student_no.length < 4) {
        return fieldError(form, alertNode, "student_no", "学号至少 4 个字符");
      }
      if (payload.name.length < 2) {
        return fieldError(form, alertNode, "name", "请输入真实姓名，至少 2 个字符");
      }
      if (payload.password.length < 6) {
        return fieldError(form, alertNode, "password", "密码至少 6 位");
      }
      if (payload.password !== confirm) {
        return fieldError(form, alertNode, "confirm", "两次输入的密码不一致");
      }

      button.disabled = true;
      button.textContent = "提交中…";

      try {
        const data = await api.register(payload);
        $("registerView").hidden = true;
        $("registerDone").hidden = false;
        $("registerDoneText").textContent = `学号 ${data.user.student_no}（${data.user.name}）的申请已进入待审核队列，管理员通过后即可登录。`;
      } catch (error) {
        alertNode.textContent = error.message;
        alertNode.hidden = false;
        button.disabled = false;
        button.textContent = "提交申请";
      }
    });
  }

  /* ---------------------------------------------------------------- 启动 -- */

  async function boot() {
    await injectHero();

    if (store.token()) {
      try {
        await api.me();
        location.replace("/");
        return;
      } catch (error) {
        store.clear();
      }
    }

    if (page === "register") initRegister();
    else initLogin();
  }

  document.addEventListener("DOMContentLoaded", boot);
})();
