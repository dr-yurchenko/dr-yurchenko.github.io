// Спільні правила для сайту, Worker і офлайн-тестів.
(() => {
  "use strict";

  function subscriber(value) {
    const text = String(value).trim();
    if (!/^\+?[\d\s().\-–‑]+$/.test(text)) return "";
    const d = text.replace(/\D/g, "");
    if (/^380[1-9]\d{8}$/.test(d)) return d.slice(3);
    if (text.startsWith("+")) return "";
    if (/^0[1-9]\d{8}$/.test(d)) return d.slice(1);
    return /^[1-9]\d{8}$/.test(d) ? d : "";
  }

  function format(digits) {
    return [digits.slice(0, 2), digits.slice(2, 5), digits.slice(5, 7), digits.slice(7)]
      .filter(Boolean).join(" ");
  }

  function validNumber(value) {
    return typeof value === "string" && /^\+380[1-9]\d{8}$/.test(value);
  }

  function validName(value) {
    return typeof value === "string" && value.length <= 80 && /\p{L}/u.test(value)
      && !/[\u0000-\u001f\u007f<>\u202a-\u202e\u2066-\u2069]/.test(value);
  }

  function validMessage(value) {
    return typeof value === "string" && value.length <= 300
      && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f<>\u202a-\u202e\u2066-\u2069]/.test(value);
  }

  // Години для дзвінків за Києвом. Старі WebView можуть знати лише назву Europe/Kiev.
  function withinHours(now = new Date()) {
    for (const timeZone of ["Europe/Kyiv", "Europe/Kiev"]) {
      try {
        const parts = new Intl.DateTimeFormat("en-GB", {
          timeZone, weekday: "short", hour: "2-digit", hourCycle: "h23"
        }).formatToParts(now);
        const hour = Number(parts.find(p => p.type === "hour").value);
        const weekday = parts.find(p => p.type === "weekday").value;
        return ["Mon", "Tue", "Wed", "Thu", "Fri"].includes(weekday) && hour >= 9 && hour < 17;
      } catch { /* Якщо часовий пояс невідомий, попередимо перед дзвінком. */ }
    }
    return false;
  }

  const rules = { subscriber, format, validNumber, validName, validMessage, withinHours };
  if (typeof module === "object" && module.exports) module.exports = rules;
  else window.ContactRules = rules;
})();
