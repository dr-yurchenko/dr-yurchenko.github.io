(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const config = window.doctorProfile(window.DOCTOR_SITE || {});
  const rules = window.ContactRules;
  const siteKey = (config.siteKey || "").trim();
  const apiOrigin = (config.apiOrigin || "").trim().replace(/\/$/, "");
  const local = location.protocol === "file:" || ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
  const validAPI = !apiOrigin ? !location.hostname.endsWith(".github.io")
    : /^https:\/\/[a-z0-9.-]+\.workers\.dev$/i.test(apiOrigin);
  const live = !local && validAPI && /^[\w-]{10,32}$/.test(siteKey);
  const available = live || local;
  const phoneEnabled = available && config.showPhone !== false;
  const form = $("contactForm");
  const inputs = [$("name"), $("phoneLocal"), $("message")];
  const errors = [$("nameError"), $("phoneError"), $("messageError")];

  $("year").textContent = new Date().getFullYear();
  const doctorName = (config.doctorName || "").trim();
  if (doctorName) {
    const [first, ...rest] = doctorName.split(/\s+/);
    $("title").textContent = first;
    if (rest.length) $("title").append(document.createElement("br"), rest.join(" "));
    $("byline").textContent = doctorName;
    document.title = "Лікар акушер-гінеколог — " + doctorName;
  } else if (!local) {
    $("title").textContent = "Акушер-гінеколог у Львові";
    $("byline").textContent = "Пологовий будинок Медінституту";
  }
  for (const key of ["education", "experience"]) {
    const text = config[key]?.trim();
    if (text) $(key).textContent = text;
    else if (!local || doctorName) $(key).closest("article").hidden = true;
  }
  const about = $("about");
  if (typeof config.specialties === "string") {
    const text = config.specialties.trim();
    if (text) $("specialties").textContent = text;
    else $("specialties").closest("article").hidden = true;
  }
  const cards = about.querySelectorAll(".info-card:not([hidden])");
  if (!cards.length) about.hidden = true;
  if (cards.length < 3) {
    if ($("education").closest("article").hidden || $("experience").closest("article").hidden) {
      about.querySelector("h2").textContent = "Моя робота";
    }
    about.querySelector(".about-grid").classList.add("few");
    cards.forEach((card, i) => card.querySelector(".info-card__icon").textContent = "0" + (i + 1));
  }

  // Не завантажувати карту до наближення до розділу з адресою.
  const map = document.querySelector(".map-wrap iframe");
  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      map.src = map.dataset.src;
    }, { rootMargin: "200px" });
    observer.observe(map);
  } else map.src = map.dataset.src;

  const handle = (config.instagram || "").trim().replace(/^@/, "");
  const instagram = /^[a-z0-9_](?:[a-z0-9_.]{0,28}[a-z0-9_])?$/i.test(handle) && !handle.includes("..");
  if (instagram) document.querySelectorAll("[data-instagram]").forEach(a => {
    a.href = "https://www.instagram.com/" + handle + "/";
    a.hidden = Boolean(a.closest("dialog"));
  });

  form.hidden = !available;
  $("unavailable").hidden = available;
  if (!available) {
    // Поки сервіс не підключено, не просимо відвідувача вводити дані.
    document.querySelector(".appointment-intro").hidden = true;
    document.querySelector("#appointment h2").textContent = "Зв’язок";
    document.querySelectorAll('a[href="#appointment"]:not(#callback)').forEach(a => {
      a.href = instagram ? "https://www.instagram.com/" + handle + "/" : "#location";
      a.textContent = instagram ? "Instagram" : "Адреса";
      if (instagram) a.rel = "noopener noreferrer";
    });
    return;
  }
  if (!live) {
    $("preview").hidden = false;
    $("submitButton").textContent = "Перевірити форму";
  }
  const message = $("message");
  const counter = $("messageCounter");
  if (counter) {
    const count = $("messageCount");
    const notice = $("messageLimit");
    function updateMessageCounter() {
      const length = message.value.length;
      const limit = message.maxLength;
      const full = length >= limit;
      counter.hidden = length <= 125;
      counter.classList.toggle("is-near", length >= 280 && !full);
      counter.classList.toggle("is-full", full);
      count.textContent = counter.hidden ? "" : `${length} / ${limit}`;
      const warning = full ? "Досягнуто ліміту символів" : "";
      if (notice.textContent !== warning) notice.textContent = warning;
    }
    message.addEventListener("input", updateMessageCounter);
    form.addEventListener("reset", () => queueMicrotask(updateMessageCounter));
    window.addEventListener("pageshow", updateMessageCounter);
    updateMessageCounter();
  }

  const open = window.createContactDialog({
    siteKey, apiOrigin, live, instagram,
    onSent() {
      form.reset();
      inputs.forEach((_, index) => setError(index, false));
    }
  });
  const call = document.querySelector("[data-call-button]");
  call.hidden = !phoneEnabled;
  if (phoneEnabled) call.addEventListener("click", () => open("phone"));

  function setError(index, invalid) {
    const field = inputs[index];
    field.setAttribute("aria-invalid", String(invalid));
    field.closest(".field").classList.toggle("is-invalid", invalid);
    errors[index].hidden = !invalid;
  }

  function valid(index) {
    if (index === 0) return rules.validName(inputs[0].value);
    if (index === 1) return !rejectedReplacement && Boolean(rules.subscriber(inputs[1].value));
    return rules.validMessage(inputs[2].value);
  }

  const phone = inputs[1];
  let rejectedReplacement = false;

  // У полі — національний номер. Для вставки та автозаповнення допускаємо
  // міжнародний префікс і звичайні роздільники. Зайві цифри не обрізаємо.
  function phoneDraft(raw, finish = false) {
    const text = raw.trim();
    if (!/^\+?[\d\s().\-–‑]*$/.test(text)) return null;
    let digits = text.replace(/\D/g, "");
    if (digits.startsWith("380")) digits = digits.slice(2);
    else if (text.startsWith("+")) return "+38".startsWith(text) ? text : null;
    if (digits.startsWith("0")) {
      if (digits.length > 10) return null;
      return "0" + rules.format(digits.slice(1));
    }
    if (digits.length > 9) return null;
    return (finish && digits.length === 9 ? "0" : "") + rules.format(digits);
  }

  function maskPhone(finish = false, event) {
    const raw = phone.value;
    let pos = phone.selectionStart ?? raw.length;
    let next = phoneDraft(raw, finish || pos === raw.length);
    // У WebView подія beforeinput інколи не скасовується. Відкидаємо
    // лише помилкове натискання, а не весь раніше набраний номер.
    if (next === null && event?.inputType === "insertText" && event.data?.length === 1 && pos > 0) {
      next = phoneDraft(raw.slice(0, pos - 1) + raw.slice(pos));
      pos--;
    }
    if (next === null) {
      phone.value = "";
      setError(1, true);
      return;
    }
    if (next === raw) return;
    // Після зміни групування зберігаємо кількість цифр справа від курсора.
    let right = raw.slice(pos).replace(/\D/g, "").length;
    let caret = next.length;
    while (caret && right) {
      if (/\d/.test(next[--caret])) right--;
    }
    phone.value = next;
    phone.setSelectionRange(caret, caret);
  }

  function insertPhone(text) {
    const subscriber = rules.subscriber(text);
    if (subscriber) {
      phone.value = "0" + rules.format(subscriber);
    } else {
      const start = phone.selectionStart, end = phone.selectionEnd;
      const next = phone.value.slice(0, start) + text + phone.value.slice(end);
      if (!/\d/.test(text) || phoneDraft(next) === null) {
        // Не надсилаємо попередній номер, якщо вставка нового не вдалася.
        rejectedReplacement = true;
        setError(1, true);
        return;
      }
      phone.setRangeText(text, start, end, "end");
    }
    phone.dispatchEvent(new Event("input", { bubbles: true }));
  }

  phone.addEventListener("beforeinput", event => {
    const start = phone.selectionStart, end = phone.selectionEnd;
    const { inputType, data } = event;
    if (event.cancelable && data?.length > 1 &&
        ["insertText", "insertReplacementText", "insertFromPaste", "insertFromDrop"].includes(inputType)) {
      event.preventDefault();
      insertPhone(data.trim());
      return;
    }
    if (inputType === "insertText" && data != null) {
      const proposed = phone.value.slice(0, start) + data + phone.value.slice(end);
      const allowed = /^\d$/.test(data) || (data === "+" && start === 0);
      if (!allowed || phoneDraft(proposed) === null) {
        event.preventDefault();
      }
    }
    // Backspace і Delete біля автоматичного пробілу мають видаляти цифру.
    if (start !== end || !event.cancelable) return;
    const back = inputType === "deleteContentBackward" && phone.value[start - 1] === " ";
    const forward = inputType === "deleteContentForward" && phone.value[start] === " ";
    if (!back && !forward) return;
    event.preventDefault();
    phone.setRangeText("", back ? start - 2 : start, back ? start : start + 2, "start");
    phone.dispatchEvent(new Event("input", { bubbles: true }));
  });

  phone.addEventListener("paste", event => {
    if (!event.clipboardData) return;
    // Читаємо весь номер до застосування maxlength браузером.
    event.preventDefault();
    insertPhone(event.clipboardData.getData("text").trim());
  });

  inputs.forEach((field, index) => {
    field.addEventListener("input", event => {
      if (event.isComposing) return;
      if (field === phone) {
        rejectedReplacement = false;
        maskPhone(false, event);
      }
      if (valid(index)) setError(index, false);
    });
    field.addEventListener("blur", () => {
      if (field === phone) maskPhone(true);
      if (field.value) setError(index, !valid(index));
    });
  });
  phone.addEventListener("compositionend", () => maskPhone());

  form.addEventListener("submit", event => {
    event.preventDefault();
    maskPhone(true);
    inputs.forEach((_, index) => setError(index, !valid(index)));
    const invalid = inputs.find((_, index) => !valid(index));
    if (invalid) {
      invalid.focus({ preventScroll: true });
      invalid.scrollIntoView({ block: "center" });
      return;
    }
    open("appointment", {
      name: inputs[0].value.trim(),
      phone: "+380" + rules.subscriber(inputs[1].value),
      message: inputs[2].value.trim(),
      website: $("website").value
    });
  });
})();

// Ефект дотику не затримує клік і не перехоплює прокручування.
(() => {
  "use strict";
  if (!window.PointerEvent) return;
  const options = { capture: true, passive: true };
  const minPress = 160;
  let pressed = null;
  let timer;

  function clearPress() {
    clearTimeout(timer);
    pressed?.button.classList.remove("glass-pressed");
    pressed = null;
  }

  window.addEventListener("pointerdown", event => {
    if (!event.isPrimary || (event.pointerType !== "touch" && event.pointerType !== "pen")) return;
    clearPress();
    const button = event.target.closest?.(".btn, .map-link");
    if (!button || button.matches(":disabled, [aria-disabled=true]")) return;
    pressed = { button, id: event.pointerId, start: performance.now() };
    button.classList.add("glass-pressed");
  }, options);

  window.addEventListener("pointerup", event => {
    if (pressed?.id !== event.pointerId) return;
    const remaining = minPress - (performance.now() - pressed.start);
    if (remaining > 0) timer = setTimeout(clearPress, remaining);
    else clearPress();
  }, options);

  window.addEventListener("pointercancel", event => {
    if (pressed?.id === event.pointerId) clearPress();
  }, options);
  window.addEventListener("blur", clearPress);
  window.addEventListener("pagehide", clearPress);
})();
