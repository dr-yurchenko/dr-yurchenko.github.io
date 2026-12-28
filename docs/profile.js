// Діє і на сайті, і в локальному редакторі. Опублікований config.js не змінюємо.
window.doctorProfile = function (config) {
  "use strict";
  const profile = { ...config };
  if (typeof profile.experience === "string") {
    profile.experience = profile.experience.replace(
      /Робота\s+[ув]\s+стаціонарі\s+та\s+амбулаторний\s+прийом\s+пацієнток(?=\s|[.,!]|$)/iu,
      "Працюю у стаціонарі"
    );
  }
  if (typeof profile.specialties === "string") {
    profile.specialties = profile.specialties.replace(
      /Планові\s+огляди,\s*консультації,\s*ведення\s+вагітності/giu,
      "Консультації під час вагітності"
    );
  }
  return profile;
};

// Показуємо фото незалежно від готовності скриптів форми та перевірки.
(() => {
  "use strict";
  const photo = document.getElementById("photo");
  if (!photo || !photo.classList.contains("doctor-photo")) return;
  const config = window.DOCTOR_SITE || {};
  const local = location.protocol === "file:" || ["localhost","127.0.0.1","[::1]"].includes(location.hostname);
  // У вихідному HTML немає зображень для автоматичного вибору мініатюри.
  // Браузер уже завантажує портрет через preload у <head>.
  function showImage(target, enabled, src) {
    const placeholder = target.nextElementSibling;
    const isLogo = target.id === "logo";
    const image = isLogo ? new Image() : target;
    function finish(ok) {
      image.onload = image.onerror = null;
      placeholder.classList.remove("is-loading");
      if (ok && isLogo) {
        // Емблема залишається в шапці, але не є окремим <img> у документі.
        target.style.backgroundImage = 'url("' + src + '")';
        target.style.backgroundPosition = "center";
        target.style.backgroundRepeat = "no-repeat";
        target.style.backgroundSize = "contain";
        target.style.backgroundOrigin = "content-box";
      }
      target.hidden = !ok;
      placeholder.hidden = ok;
      if (!ok && local) (placeholder.querySelector("span") || placeholder).hidden = false;
      if (!ok && !local) target.parentElement.hidden = true;
    }
    if (!enabled) return finish(false);
    image.onload = () => finish(true);
    image.onerror = () => finish(false);
    image.src = src;
    if (image.complete) finish(image.naturalWidth > 0);
  }
  if (config.doctorName) photo.alt = config.doctorName;
  showImage(photo, config.usePhoto, "img/doctor.jpg");
  showImage(document.getElementById("logo"), config.useLogo, "img/logo.png");
})();
