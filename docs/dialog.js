(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  let loading;

  // Не завантажуємо сторонній скрипт до явної спроби зв’язатися.
  function loadTurnstile() {
    if (window.turnstile?.render) return Promise.resolve(window.turnstile);
    if (!loading) loading = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      const fail = () => {
        clearTimeout(timeout);
        script.remove();
        loading = null;
        reject(new Error("Widget unavailable"));
      };
      const timeout = setTimeout(fail, 12000);
      script.async = true;
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.onerror = fail;
      script.onload = () => {
        if (!window.turnstile?.render) return fail();
        clearTimeout(timeout);
        resolve(window.turnstile);
      };
      document.head.append(script);
    });
    return loading;
  }

  window.createContactDialog = function ({ siteKey, apiOrigin, live, instagram, onSent }) {
    const dialog = $("contactDialog");
    const primary = $("dialogAction");
    const title = $("dialogTitle");
    const host = $("challenge");
    const link = $("phoneLink");
    const feedback = $("feedback");
    const social = dialog.querySelector("[data-instagram]");
    let opener, widget, timer, controller;
    let run = 0;

    function clearWidget() {
      clearTimeout(timer);
      if (widget != null) {
        try { window.turnstile.remove(widget); } catch { /* Уже видалено. */ }
        widget = null;
      }
      host.replaceChildren();
    }

    function clear() {
      ++run;
      controller?.abort();
      controller = null;
      clearWidget();
      primary.onclick = null;
      primary.classList.remove("btn--after-hours");
      primary.hidden = $("cancelDialog").hidden = true;
      $("revealed").hidden = true;
      link.removeAttribute("href");
      link.querySelector("span").textContent = "";
      $("copyPage").hidden = $("callback").hidden = social.hidden = true;
      feedback.textContent = "";
    }

    function onClose() {
      clear();
      document.body.classList.remove("modal-open");
      if (opener?.isConnected && !opener.closest("[hidden]")) opener.focus({ preventScroll: true });
      opener = null;
    }
    function close() {
      if (dialog.hasAttribute("open")) {
        if (dialog.close) dialog.close();
        else dialog.removeAttribute("open");
        onClose();
      }
    }
    dialog.addEventListener("close", () => {
      if (!dialog.hasAttribute("open") && opener) onClose();
    });
    dialog.addEventListener("cancel", event => {
      event.preventDefault();
      close();
    });
    dialog.addEventListener("click", event => {
      if (event.target !== dialog) return;
      const box = dialog.getBoundingClientRect();
      if (event.clientX < box.left || event.clientY < box.top ||
          event.clientX > box.right || event.clientY > box.bottom) close();
    });
    $("closeDialog").onclick = close;
    $("callback").addEventListener("click", close);
    window.addEventListener("pagehide", close);
    $("cancelDialog").onclick = close;
    $("copyPage").onclick = async () => {
      const url = location.origin + location.pathname;
      const id = run;
      try {
        await navigator.clipboard.writeText(url);
        if (id === run) feedback.textContent = "Посилання скопійовано.";
      } catch {
        if (id === run) feedback.textContent = "Скопіюйте посилання вручну. " + url;
      }
    };

    function show(icon, heading, text, label, onClick) {
      clear();
      $("dialogIcon").textContent = {phone:"☎", time:"☎", check:"✓", calendar:"✓", shield:"…", error:"!"}[icon];
      dialog.classList.toggle("modal__card--status", !["phone","time"].includes(icon));
      title.textContent = heading;
      const description = $("dialogText");
      description.textContent = text;
      description.hidden = !text;
      if (text) dialog.setAttribute("aria-describedby", "dialogText");
      else dialog.removeAttribute("aria-describedby");
      if (label) {
        primary.textContent = label;
        primary.onclick = onClick;
        primary.hidden = false;
      }
      title.focus({ preventScroll: true });
      dialog.scrollTop = 0;
    }

    function success(action, data) {
      if (action === "phone") {
        if (!ContactRules.validNumber(data.phone)) throw new Error();
        show("phone", "Телефон лікаря", "Натисніть на номер, щоб зателефонувати.",
          "Зателефонувати", () => link.click());
        $("cancelDialog").hidden = false;
        link.href = "tel:" + data.phone;
        link.querySelector("span").textContent = "+38 0" + ContactRules.format(data.phone.slice(4));
        $("revealed").hidden = false;
        link.focus({ preventScroll: true });
        return;
      }
      onSent();
      show("check", "Запит надіслано", "Дякую за звернення. Я зателефоную вам за вказаним номером.", "Гаразд", close);
    }

    function failure(action, data, status, code = "") {
      const phone = action === "phone";
      const blocked = status === 403 || status === "widget";
      // Не пропонуємо повторну відправку, коли відповідь могла загубитися вже після запису.
      const uncertain = !phone && (status === 0 ||
        /^(?:F-(?:TIME|NET|JSON|5\d\d)|W-ERROR|HTTP-5\d\d)$/.test(code));
      const messages = {
        400: "Перевірте введені дані й повторіть спробу.",
        429: "Забагато запитів. Спробуйте ще раз через хвилину.",
        503: phone ? "Номер тимчасово недоступний." : "Надсилання запитів тимчасово недоступне."
      };
      const hint = uncertain
        ? "Заявка могла надійти, але підтвердження немає. Щоб не створити дублікат, зачекайте перед повторною спробою."
        : blocked
        ? "Повторіть спробу або відкрийте сторінку з меню Instagram у Safari чи Chrome."
        : code.startsWith("T-") ? "Сервіс перевірки тимчасово недоступний. Спробуйте пізніше."
        : messages[status] || (phone ? "Перевірте з’єднання та спробуйте ще раз."
          : "Не отримано підтвердження надсилання. Ваші дані залишилися у формі.");
      const retry = !uncertain && ![400, 429, 503].includes(status) && !code.startsWith("F-") && code !== "T-KEY";
      show("error", blocked ? "Перевірку не пройдено" : phone ? "Номер недоступний" : "Помилка надсилання",
        hint, retry ? "Спробувати ще раз" : "Закрити", retry ? () => verify(action, data) : close);
      if (code) feedback.textContent = "Код помилки " + code;
      $("copyPage").hidden = !blocked;
      $("callback").hidden = !phone;
      social.hidden = !instagram;
    }

    async function send(action, data, token, id) {
      if (id !== run) return;
      show("shield", action === "phone" ? "Отримуємо номер…" : "Надсилаємо запит…", "Зачекайте кілька секунд.");
      const sending = run;
      controller = new AbortController();
      timer = setTimeout(() => controller?.abort(), 30000);
      let received = false;
      try {
        const response = await fetch(apiOrigin + "/api/" + action, {
          method: "POST",
          headers: { "Content-Type": "application/json", "Accept": "application/json" },
          body: JSON.stringify({ ...data, token }),
          signal: controller.signal,
          credentials: "omit",
          redirect: "error",
          cache: "no-store"
        });
        if (sending !== run) return;
        received = true;
        if (!response.ok) {
          const tag = response.headers.get("X-Contact-Code") || "";
          const code = /^[TFW]-[A-Z0-9]{2,10}$/.test(tag) ? tag : "HTTP-" + response.status;
          return failure(action, data, response.status, code);
        }
        const result = await response.json();
        if (sending !== run) return;
        if (result.ok !== true) throw new Error();
        success(action, result);
      } catch {
        if (sending === run) {
          const code = controller?.signal.aborted ? "TIME" : received ? "REPLY" : "NET";
          failure(action, data, 0, code);
        }
      }
    }

    async function verify(action, data) {
      if (action === "phone") {
        show("shield", "Отримуємо номер…", "Зачекайте кілька секунд.");
      } else {
        show("shield", "Перевірка перед надсиланням", "Зачекайте або пройдіть перевірку Cloudflare.");
      }
      const id = run;
      const fail = () => {
        if (id === run) failure(action, data, "widget");
        return true;
      };
      try {
        const api = await loadTurnstile();
        if (id !== run) return;
        timer = setTimeout(fail, 120000);
        const rendered = api.render(host, {
          sitekey: siteKey,
          action,
          size: host.clientWidth >= 304 ? "normal" : "compact",
          theme: "auto",
          language: "uk",
          retry: "never",
          "response-field": false,
          "refresh-expired": "never",
          "refresh-timeout": "never",
          callback: token => send(action, data, token, id),
          "expired-callback": fail,
          "timeout-callback": fail,
          "error-callback": fail,
          "unsupported-callback": fail
        });
        if (id === run) widget = rendered;
        else if (rendered != null) api.remove(rendered);
      } catch { fail(); }
    }

    return function open(action, data = {}) {
      if (dialog.hasAttribute("open")) return;
      opener = document.activeElement;
      document.body.classList.add("modal-open");
      if (dialog.showModal) dialog.showModal();
      else {
        dialog.classList.add("fallback");
        dialog.setAttribute("open", "");
        dialog.onkeydown = event => { if (event.key === "Escape") close(); };
      }
      if (action === "phone") {
        const afterHours = !ContactRules.withinHours();
        show(afterHours ? "time" : "phone", afterHours ? "Неробочий час" : "Телефон лікаря",
          afterHours
            ? "Ви намагаєтесь зателефонувати на персональний номер лікаря в неробочий час. Будь ласка, телефонуйте лише якщо це справді необхідно."
            : "",
          afterHours ? "Я розумію — показати номер" : "Показати номер",
          () => {
            if (live) verify(action, data);
            else show("phone", "Телефон лікаря", "У попередньому перегляді номер не підключено.", "Добре", close);
          });
        if (afterHours) primary.classList.add("btn--after-hours");
        $("cancelDialog").hidden = false;
        return;
      }
      if (!live) {
        show("calendar", "Форму заповнено правильно", "Це попередній перегляд. Запит не надсилався.", "Добре", close);
        return;
      }
      verify(action, data);
    };
  };
})();
