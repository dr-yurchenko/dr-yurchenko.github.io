(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const config = window.DOCTOR_SITE || {};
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
    $("title").textContent = "Прийом у Львові";
    $("byline").textContent = "Пологовий будинок Медінституту";
  }
  for (const key of ["education", "experience"]) {
    const text = config[key]?.trim();
    if (text) $(key).textContent = text;
    else if (!local || doctorName) $(key).closest("article").hidden = true;
  }
  // У вже опублікованому шаблоні тільки «Напрямки роботи» мають абзац без id.
  // Старий config.js без specialties залишає оригінальний текст на місці.
  const about = $("about");
  const specialties = $("specialties") || about.querySelector(".info-card:last-child > p:not([id])");
  if (specialties && typeof config.specialties === "string") {
    const text = config.specialties.trim();
    if (text) {
      specialties.textContent = text;
      specialties.style.whiteSpace = "pre-line";
    } else {
      specialties.closest("article").hidden = true;
    }
  }
  const cards = about.querySelectorAll(".info-card:not([hidden])");
  if (!cards.length) about.hidden = true;
  if (cards.length < 3) {
    if ($("education").closest("article").hidden || $("experience").closest("article").hidden) {
      about.querySelector("h2").textContent = "Про прийом";
    }
    about.querySelector(".about-grid").classList.add("few");
    cards.forEach((card, i) => card.querySelector(".info-card__icon").textContent = "0" + (i + 1));
  }

  function loadImage(id, enabled) {
    const image = $(id);
    if (!enabled) {
      if (!local) image.parentElement.hidden = true;
      return;
    }
    image.onload = () => {
      image.nextElementSibling.hidden = true;
      image.hidden = false;
    };
    image.onerror = () => { if (!local) image.parentElement.hidden = true; };
    image.src = image.dataset.src;
  }
  if (doctorName) $("photo").alt = doctorName;
  loadImage("photo", config.usePhoto);
  loadImage("logo", config.useLogo);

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
      a.href = instagram ? "https://www.instagram.com/" + handle + "/" : "#schedule";
      a.textContent = instagram ? "Instagram" : "Графік";
      if (instagram) a.rel = "noopener noreferrer";
    });
    return;
  }
  if (!live) {
    $("preview").hidden = false;
    $("submitButton").textContent = "Перевірити форму";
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
    if (index === 1) return Boolean(rules.subscriber(inputs[1].value));
    return rules.validMessage(inputs[2].value);
  }

  function maskPhone(input, blur = false) {
    const raw = input.value;
    const digits = rules.subscriber(raw);
    // Не обрізаємо довгі чи помилкові номери. Даємо редагувати цифри посередині.
    if (!blur && input.selectionStart !== raw.length) return;
    if (digits) input.value = rules.format(digits);
    else if (/^[1-9][0-9 ]*$/.test(raw) && raw.replace(/ /g, "").length < 9) {
      input.value = rules.format(raw.replace(/ /g, ""));
    }
  }

  inputs.forEach((field, index) => {
    field.addEventListener("input", event => {
      if (index === 1 && !event.isComposing) maskPhone(field);
      if (valid(index)) setError(index, false);
    });
    field.addEventListener("blur", () => {
      if (index === 1) maskPhone(field, true);
      if (field.value) setError(index, !valid(index));
    });
  });
  inputs[1].addEventListener("paste", event => {
    const digits = rules.subscriber(event.clipboardData?.getData("text") || "");
    if (!digits) return;
    event.preventDefault();
    inputs[1].value = rules.format(digits);
    setError(1, false);
  });

  form.addEventListener("submit", event => {
    event.preventDefault();
    maskPhone(inputs[1], true);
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
