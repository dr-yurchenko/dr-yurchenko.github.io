import "../docs/config.js";
import rules from "../docs/contact.js";

const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const LIMIT = 8192; // Байти, разом із токеном.
const actions = new Map([["/api/phone", "phone"], ["/api/appointment", "appointment"]]);

// Не повертати сирих відповідей сторонніх сервісів, адрес, параметрів або тексту помилки.
function reply(status, origin, data = {}) {
  const headers = new Headers({
    "Cache-Control": "private, no-store, max-age=0",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Vary": "Origin"
  });
  if (origin) headers.set("Access-Control-Allow-Origin", origin);
  if (status === 204) {
    headers.set("Access-Control-Allow-Methods", "POST");
    headers.set("Access-Control-Allow-Headers", "Content-Type");
    headers.set("Access-Control-Max-Age", "600");
    return new Response(null, { status, headers });
  }
  if (status === 429) headers.set("Retry-After", "60");
  return Response.json({ ok: status === 200, ...data }, { status, headers });
}

async function readBody(request) {
  const reader = request.body?.getReader();
  if (!reader) throw new SyntaxError();
  const bytes = new Uint8Array(LIMIT);
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if (size + value.length > LIMIT) {
      await reader.cancel();
      throw new RangeError();
    }
    bytes.set(value, size);
    size += value.length;
  }
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, size)));
}

async function postJSON(url, data, headers = {}) {
  const response = await fetch(url, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(8000),
    headers: { "Content-Type": "application/json", "Accept": "application/json", ...headers },
    body: JSON.stringify(data)
  });
  if (!response.ok || !response.headers.get("content-type")?.includes("application/json")) {
    throw new Error("Upstream unavailable");
  }
  return response.json();
}

function validPayload(body, action) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return false;
  if (typeof body.token !== "string" || !body.token.trim() || body.token.length > 2048) return false;
  if (action === "phone") return Object.keys(body).length === 1;
  const keys = ["token", "name", "phone", "message", "website"];
  return Object.keys(body).every(key => keys.includes(key)) && body.website === ""
    && rules.validName(body.name) && rules.validNumber(body.phone) && rules.validMessage(body.message);
}

function readOrigin(raw) {
  try {
    const url = new URL(raw);
    if (url.protocol === "https:" && url.href === url.origin + "/") return url.origin;
  } catch { /* Адресу ще не задано. */ }
  return "";
}

async function handle(request, env) {
  const url = new URL(request.url);
  const action = actions.get(url.pathname);
  if (!action || url.search) return reply(404);
  const origin = readOrigin(env.SITE_ORIGIN);
  if (!origin) return reply(503);
  if (request.headers.get("Origin") !== origin) return reply(403);
  if (request.method === "OPTIONS") return reply(204, origin);
  if (request.method !== "POST") return reply(405, origin);
  if (request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return reply(415, origin);
  }

  // Секрети з тестового набору Turnstile непридатні для реальних контактів.
  if (!env.TURNSTILE_SECRET || /^[1-9]x0{10,}/.test(env.TURNSTILE_SECRET)
      || !env.ATTEMPTS || !env.ACTIONS) return reply(503, origin);
  if (action === "phone" && (globalThis.DOCTOR_SITE?.showPhone !== true || !rules.validNumber(env.DOCTOR_PHONE))) return reply(503, origin);
  if (action === "appointment" && !/^[a-z0-9]{6,40}$/i.test(env.FORMSPREE_ID || "")) {
    return reply(503, origin);
  }

  const ip = request.headers.get("CF-Connecting-IP");
  if (!ip) return reply(403, origin);
  if (!(await env.ATTEMPTS.limit({ key: ip })).success) return reply(429, origin);
  if (Number(request.headers.get("Content-Length")) > LIMIT) return reply(413, origin);
  let body;
  try {
    body = await readBody(request);
  } catch (error) {
    return reply(error instanceof RangeError ? 413 : 400, origin);
  }
  if (!validPayload(body, action)) return reply(400, origin);

  // Origin/CORS обмежує браузери. Дозвіл на кожну операцію дає саме Siteverify.
  const verdict = await postJSON(SITEVERIFY, {
    secret: env.TURNSTILE_SECRET,
    response: body.token,
    remoteip: ip
  });
  if (verdict?.success !== true || verdict.hostname !== new URL(origin).hostname
      || verdict.action !== action) return reply(403, origin);
  if (!(await env.ACTIONS.limit({ key: action + ":" + ip })).success) return reply(429, origin);

  if (action === "phone") return reply(200, origin, { phone: env.DOCTOR_PHONE });

  // Лише ці поля йдуть до Formspree. Жодних довільних заголовків, адрес чи токенів.
  const result = await postJSON("https://formspree.io/f/" + env.FORMSPREE_ID, {
    name: body.name.trim(),
    phone: body.phone,
    message: body.message.trim() || "Прошу зателефонувати для узгодження часу.",
    subject: "Новий запит на запис"
  }, { "Referer": origin + "/", "Origin": origin });
  if (!result || result.error || result.errors?.length || result.ok === false
      || result.success === false || result.captcha || result.recaptcha) {
    return reply(502, origin);
  }
  return reply(200, origin);
}

export default {
  async fetch(request, env) {
    try {
      return await handle(request, env);
    } catch {
      return reply(502, readOrigin(env.SITE_ORIGIN) || undefined);
    }
  }
};
