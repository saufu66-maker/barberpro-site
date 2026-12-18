import { createServer } from "node:http";
import { randomBytes, randomUUID } from "node:crypto";
import { createReadStream, readFileSync, statSync } from "node:fs";
import { dirname, extname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  HttpError,
  applySecurityHeaders,
  getClientIp,
  getCookie,
  isSecureRequest,
  readBody,
  readJsonBody,
  sendJson,
  sendText
} from "./server/util.mjs";
import {
  MAX_JSON_BYTES,
  MAX_UPLOAD_BYTES,
  buildSlots,
  diffDays,
  isSlotOccupied,
  isValidDateString,
  shopDateOf,
  shopDateTimeUtcMs,
  validateContent
} from "./server/content.mjs";
import { createStore } from "./server/store.mjs";
import {
  SESSION_COOKIE,
  SESSION_TTL_REMEMBER_SECONDS,
  SESSION_TTL_SECONDS,
  clearSessionCookie,
  constantTimeEqual,
  createSessionStore,
  createSlidingWindowLimiter,
  hashPassword,
  sessionCookie,
  verifyPassword
} from "./server/auth.mjs";
import {
  buildBookingsCsv,
  sortBookingsDesc,
  validateBookingInput
} from "./server/bookings.mjs";

const DEFAULT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8"
};

const NO_CACHE_EXTENSIONS = new Set([".html", ".css", ".js", ".mjs", ".json", ".txt"]);
const TOP_LEVEL_FILES = new Set(["index.html", "privacy.html", "favicon.svg", "robots.txt"]);
const UPLOAD_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp"]);
const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

const UPLOAD_TYPES = {
  "image/jpeg": {
    ext: "jpg",
    sniff: (buffer) => buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff
  },
  "image/png": {
    ext: "png",
    sniff: (buffer) =>
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
  },
  "image/webp": {
    ext: "webp",
    sniff: (buffer) =>
      buffer.length >= 12 &&
      buffer.toString("ascii", 0, 4) === "RIFF" &&
      buffer.toString("ascii", 8, 12) === "WEBP"
  }
};

function decodePathSegments(rawPath) {
  if (typeof rawPath !== "string" || !rawPath.startsWith("/")) return null;
  const parts = rawPath.split("/");
  const segments = [];
  for (const part of parts) {
    if (part === "") {
      segments.push("");
      continue;
    }
    let decoded;
    try {
      decoded = decodeURIComponent(part);
    } catch {
      return null;
    }
    if (
      decoded === "." ||
      decoded === ".." ||
      decoded.includes("/") ||
      decoded.includes("\\") ||
      decoded.includes("\0")
    ) {
      return null;
    }
    segments.push(decoded);
  }
  return segments;
}

function isSafeSegment(segment) {
  if (!segment || segment === "." || segment === "..") return false;
  if (segment.includes(":") || segment.includes("/") || segment.includes("\\") || segment.includes("\0")) return false;
  if (/[. ]$/.test(segment)) return false;
  return !WINDOWS_RESERVED.test(segment);
}

function loadEnvFile(file) {
  let text;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    return;
  }
  for (const rawLine of text.split(/\r?\n/)) {
    let line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    if (line.startsWith("export ")) line = line.slice(7).trim();
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    let value = line.slice(eq + 1).trim();
    if (
      value.length >= 2 &&
      ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))
    ) {
      const quote = value[0];
      value = value.slice(1, -1);
      if (quote === '"') {
        value = value
          .replace(/\\n/g, "\n")
          .replace(/\\r/g, "\r")
          .replace(/\\t/g, "\t")
          .replace(/\\"/g, '"')
          .replace(/\\\\/g, "\\");
      }
    } else {
      const commentIndex = value.search(/\s#/);
      if (commentIndex !== -1) value = value.slice(0, commentIndex).trim();
    }
    if (!envHasKey(key)) process.env[key] = value;
  }
}

function envHasKey(key) {
  if (process.platform !== "win32") return Object.prototype.hasOwnProperty.call(process.env, key);
  const lower = key.toLowerCase();
  return Object.keys(process.env).some((existing) => existing.toLowerCase() === lower);
}

function errorToHttp(error) {
  if (error instanceof HttpError) return error;
  if (
    error &&
    typeof error.code === "string" &&
    /^(CONTENT|BOOKINGS|AUTH)_(CORRUPT|UNAVAILABLE)$/.test(error.code)
  ) {
    return new HttpError(500, { error: "Данные сервера повреждены или недоступны" });
  }
  return new HttpError(500, { error: "Внутренняя ошибка сервера" });
}

export function createApp(options = {}) {
  const root = options.root !== undefined ? resolve(options.root) : DEFAULT_ROOT;
  const dataDir = options.dataDir !== undefined ? resolve(options.dataDir) : resolve(root, ".data");
  const uploadsDir = options.uploadsDir !== undefined ? resolve(options.uploadsDir) : resolve(root, "uploads");
  const rawPassword = options.adminPassword !== undefined
    ? options.adminPassword
    : process.env.ADMIN_PASSWORD || null;
  const envPassword = typeof rawPassword === "string" && rawPassword.length > 0 ? rawPassword : null;
  const loginMaxAttempts =
    Number.isInteger(options.loginMaxAttempts) && options.loginMaxAttempts > 0 ? options.loginMaxAttempts : 5;
  const bookingRateLimit =
    Number.isInteger(options.bookingRateLimit) && options.bookingRateLimit > 0 ? options.bookingRateLimit : 20;

  const store = createStore({ root, dataDir, uploadsDir });
  const sessions = createSessionStore();
  const loginLimiter = createSlidingWindowLimiter({ limit: loginMaxAttempts, windowMs: 15 * 60 * 1000 });
  const bookingLimiter = createSlidingWindowLimiter({ limit: bookingRateLimit, windowMs: 10 * 60 * 1000 });

  const needsSetup = () => !envPassword && !store.authExists();

  function methodNotAllowed(req, res, allow) {
    req.resume();
    return sendJson(req, res, 405, { error: "Метод не поддерживается" }, { Allow: allow });
  }

  function isAuthenticated(req) {
    const token = getCookie(req.headers.cookie, SESSION_COOKIE);
    return sessions.get(token) ? token : null;
  }

  function handleSession(req, res) {
    const authenticated = Boolean(isAuthenticated(req));
    return sendJson(req, res, 200, { authenticated, needsSetup: needsSetup() });
  }

  async function handleSetup(req, res) {
    if (!needsSetup()) {
      req.resume();
      return sendJson(req, res, 409, { code: "already_configured", error: "Пароль уже настроен. Войдите в панель." });
    }
    const body = await readJsonBody(req, MAX_JSON_BYTES);
    const password = body.password;
    if (typeof password !== "string" || password.length < 8 || password.length > 128) {
      return sendJson(req, res, 400, {
        error: "Пароль должен быть от 8 до 128 символов",
        fields: { password: "Пароль должен быть от 8 до 128 символов" }
      });
    }
    const record = await hashPassword(password);
    const saved = await store.withAuthLock(async () => {
      if (store.authExists()) return false;
      await store.writeAuthRecord(record);
      return true;
    });
    if (!saved) {
      return sendJson(req, res, 409, { code: "already_configured", error: "Пароль уже настроен. Войдите в панель." });
    }
    const token = sessions.create(SESSION_TTL_SECONDS * 1000);
    res.setHeader(
      "Set-Cookie",
      sessionCookie(token, { maxAgeSeconds: SESSION_TTL_SECONDS, secure: isSecureRequest(req) })
    );
    return sendJson(req, res, 201, { authenticated: true, needsSetup: false });
  }

  async function handleLogin(req, res) {
    const ip = getClientIp(req);
    if (loginLimiter.isLimited(ip, Date.now())) {
      req.resume();
      return sendJson(req, res, 429, { error: "Слишком много попыток входа. Попробуйте позже." });
    }
    const body = await readJsonBody(req, MAX_JSON_BYTES);
    const password = body.password;
    if (typeof password !== "string" || password.length === 0) {
      return sendJson(req, res, 400, { error: "Введите пароль" });
    }
    let ok = false;
    let configError = false;
    if (envPassword) {
      ok = constantTimeEqual(password, envPassword);
    } else {
      const stored = store.readAuthRecord();
      if (stored.record) ok = await verifyPassword(password, stored.record);
      else if (stored.corrupt) configError = true;
    }
    if (configError) {
      return sendJson(req, res, 500, { error: "Не удалось проверить пароль. Проверьте файл авторизации." });
    }
    if (!ok) {
      loginLimiter.record(ip, Date.now());
      return sendJson(req, res, 401, { error: "Неверный пароль" });
    }
    loginLimiter.reset(ip);
    const remember = body.remember === true;
    const ttlSeconds = remember ? SESSION_TTL_REMEMBER_SECONDS : SESSION_TTL_SECONDS;
    const token = sessions.create(ttlSeconds * 1000);
    res.setHeader("Set-Cookie", sessionCookie(token, { maxAgeSeconds: ttlSeconds, secure: isSecureRequest(req) }));
    return sendJson(req, res, 200, { authenticated: true, needsSetup: false });
  }

  function handleLogout(req, res) {
    req.resume();
    const token = getCookie(req.headers.cookie, SESSION_COOKIE);
    if (token) sessions.delete(token);
    res.setHeader("Set-Cookie", clearSessionCookie({ secure: isSecureRequest(req) }));
    return sendJson(req, res, 200, { ok: true });
  }

  async function handlePutContent(req, res) {
    const body = await readJsonBody(req, MAX_JSON_BYTES);
    const hasExpected = Object.prototype.hasOwnProperty.call(body, "expectedUpdatedAt");
    const expectedUpdatedAt = body.expectedUpdatedAt;
    const contentInput = body.content;
    const result = await store.withContentLock(async () => {
      const current = store.readContent();
      if (hasExpected && expectedUpdatedAt !== current.updatedAt) {
        return {
          status: 409,
          payload: {
            error: "Контент был изменён в другом месте. Загрузите актуальную версию.",
            code: "conflict",
            content: current
          }
        };
      }
      const validation = validateContent(contentInput);
      if (!validation.ok) {
        return { status: 422, payload: { error: "Проверьте данные", fields: validation.fields } };
      }
      const nowMs = Date.now();
      const currentMs = Date.parse(current.updatedAt);
      const stampMs = Number.isFinite(currentMs) && nowMs <= currentMs ? currentMs + 1 : nowMs;
      const next = {
        version: (Number.isInteger(current.version) ? current.version : 0) + 1,
        updatedAt: new Date(stampMs).toISOString(),
        ...validation.content
      };
      await store.writeContent(next);
      return { status: 200, payload: { content: next } };
    });
    return sendJson(req, res, result.status, result.payload);
  }

  async function handleUpload(req, res) {
    const contentType = String(req.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
    const typeSpec = UPLOAD_TYPES[contentType];
    if (!typeSpec) {
      req.resume();
      return sendJson(req, res, 415, { error: "Поддерживаются только изображения JPEG, PNG и WebP" });
    }
    const buffer = await readBody(req, MAX_UPLOAD_BYTES);
    if (buffer.length === 0 || !typeSpec.sniff(buffer)) {
      return sendJson(req, res, 415, { error: "Содержимое файла не соответствует типу изображения" });
    }
    const filename = `${randomBytes(16).toString("hex")}.${typeSpec.ext}`;
    await store.saveUpload(filename, buffer);
    return sendJson(req, res, 201, { url: `/uploads/${filename}`, type: contentType, bytes: buffer.length });
  }

  function handleListBookings(req, res) {
    const state = store.readBookings();
    return sendJson(req, res, 200, { bookings: sortBookingsDesc(state.bookings) });
  }

  function handleCsv(req, res) {
    const state = store.readBookings();
    const body = Buffer.from(buildBookingsCsv(sortBookingsDesc(state.bookings)), "utf8");
    res.statusCode = 200;
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="barberpro-bookings.csv"');
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Length", String(body.length));
    res.end(body);
  }

  async function handlePatchBooking(req, res, id) {
    const body = await readJsonBody(req, MAX_JSON_BYTES);
    const fields = {};
    const hasStatus = Object.prototype.hasOwnProperty.call(body, "status");
    const hasNote = Object.prototype.hasOwnProperty.call(body, "adminNote");
    let status;
    let adminNote;
    if (hasStatus) {
      if (typeof body.status !== "string" || !["new", "confirmed", "done", "cancelled"].includes(body.status)) {
        fields.status = "Недопустимый статус заявки";
      } else {
        status = body.status;
      }
    }
    if (hasNote) {
      if (typeof body.adminNote !== "string") {
        fields.adminNote = "Заметка должна быть текстом";
      } else {
        adminNote = body.adminNote.trim();
        if (adminNote.length > 1000) fields.adminNote = "Заметка не длиннее 1000 символов";
      }
    }
    if (Object.keys(fields).length > 0) {
      return sendJson(req, res, 422, { error: "Проверьте данные", fields });
    }
    const result = await store.withBookingsLock(async () => {
      const state = store.readBookings();
      const index = state.bookings.findIndex((booking) => booking.id === id);
      if (index === -1) return { status: 404, payload: { error: "Заявка не найдена" } };
      const updated = { ...state.bookings[index] };
      if (hasStatus) updated.status = status;
      if (hasNote) updated.adminNote = adminNote;
      updated.updatedAt = new Date().toISOString();
      state.bookings[index] = updated;
      await store.writeBookings(state);
      return { status: 200, payload: { booking: updated } };
    });
    return sendJson(req, res, result.status, result.payload);
  }

  async function handleDeleteBooking(req, res, id) {
    req.resume();
    const result = await store.withBookingsLock(async () => {
      const state = store.readBookings();
      const index = state.bookings.findIndex((booking) => booking.id === id);
      if (index === -1) return { status: 404, payload: { error: "Заявка не найдена" } };
      state.bookings.splice(index, 1);
      await store.writeBookings(state);
      return { status: 200, payload: { ok: true } };
    });
    return sendJson(req, res, result.status, result.payload);
  }

  function handleAvailability(req, res, query) {
    const date = query.get("date") || "";
    const serviceId = query.get("serviceId") || "";
    const nowMs = Date.now();
    if (!isValidDateString(date)) {
      return sendJson(req, res, 400, { error: "Некорректная дата" });
    }
    const content = store.readContent();
    const maxDaysAhead =
      content.booking && Number.isInteger(content.booking.maxDaysAhead) ? content.booking.maxDaysAhead : 30;
    const offset = diffDays(shopDateOf(nowMs), date);
    if (offset < 0 || offset > maxDaysAhead) {
      return sendJson(req, res, 400, { error: "Дата вне доступного диапазона" });
    }
    const service = Array.isArray(content.services)
      ? content.services.find((item) => item && item.id === serviceId && item.active === true)
      : undefined;
    if (!service) {
      return sendJson(req, res, 400, { error: "Услуга не найдена или недоступна" });
    }
    const enabled = Boolean(content.booking && content.booking.enabled === true);
    const response = { enabled, date, serviceId, duration: service.duration, slots: [] };
    if (!enabled) return sendJson(req, res, 200, response);
    const state = store.readBookings();
    response.slots = buildSlots(content, service, date, state.bookings, nowMs).map(({ time, available }) => ({
      time,
      available
    }));
    return sendJson(req, res, 200, response);
  }

  async function handleCreateBooking(req, res) {
    const ip = getClientIp(req);
    if (!bookingLimiter.consume(ip, Date.now())) {
      req.resume();
      return sendJson(req, res, 429, { error: "Слишком много заявок. Попробуйте позже или позвоните нам." });
    }
    const body = await readJsonBody(req, MAX_JSON_BYTES);
    const website = body.website;
    if (website !== undefined && website !== null && String(website).trim() !== "") {
      const content = store.readContent();
      const service = Array.isArray(content.services)
        ? content.services.find((item) => item && item.id === body.serviceId)
        : undefined;
      return sendJson(req, res, 201, {
        ok: true,
        booking: {
          id: "spam",
          number: 0,
          status: "new",
          serviceName: service && typeof service.name === "string" ? service.name : "",
          price: service && typeof service.price === "number" ? service.price : 0,
          date: typeof body.date === "string" ? body.date : "",
          time: typeof body.time === "string" ? body.time : ""
        }
      });
    }
    const content = store.readContent();
    if (!content.booking || content.booking.enabled !== true) {
      return sendJson(req, res, 503, {
        error: "Онлайн-запись временно отключена. Позвоните нам, чтобы записаться.",
        code: "booking_disabled"
      });
    }
    const validation = validateBookingInput(body, content, Date.now());
    if (!validation.ok) {
      return sendJson(req, res, 422, { error: "Проверьте заполненные поля.", fields: validation.fields });
    }
    const value = validation.value;
    const result = await store.withBookingsLock(async () => {
      const state = store.readBookings();
      const nowMs = Date.now();
      if (shopDateTimeUtcMs(value.date, value.slotMinutes) < nowMs) {
        return {
          status: 422,
          payload: {
            error: "Проверьте заполненные поля.",
            fields: { time: "Это время уже прошло. Выберите другое." }
          }
        };
      }
      if (isSlotOccupied(state.bookings, value.date, value.slotMinutes, value.service.duration)) {
        return {
          status: 409,
          payload: { error: "Это время уже занято. Выберите другое.", code: "slot_taken" }
        };
      }
      let number = Number.isInteger(state.nextNumber) && state.nextNumber >= 101 ? state.nextNumber : 101;
      if (!Number.isInteger(state.nextNumber) || state.nextNumber < 101) {
        const highest = state.bookings.reduce((max, item) => Math.max(max, Number(item.number) || 0), 100);
        number = highest + 1;
      }
      const createdAt = new Date(nowMs).toISOString();
      const booking = {
        id: randomUUID(),
        number,
        status: "new",
        name: value.name,
        phone: value.phone,
        serviceId: value.service.id,
        serviceName: value.service.name,
        price: value.service.price,
        duration: value.service.duration,
        date: value.date,
        time: value.time,
        comment: value.comment,
        adminNote: "",
        createdAt,
        updatedAt: createdAt
      };
      state.nextNumber = number + 1;
      state.bookings.push(booking);
      await store.writeBookings(state);
      return {
        status: 201,
        payload: {
          ok: true,
          booking: {
            id: booking.id,
            number: booking.number,
            status: booking.status,
            name: booking.name,
            phone: booking.phone,
            serviceId: booking.serviceId,
            serviceName: booking.serviceName,
            price: booking.price,
            duration: booking.duration,
            date: booking.date,
            time: booking.time,
            comment: booking.comment,
            createdAt: booking.createdAt
          }
        }
      };
    });
    return sendJson(req, res, result.status, result.payload);
  }

  async function handleAdminApi(req, res, sub, method) {
    if (method !== "GET" && req.headers["x-barberpro-admin"] !== "1") {
      req.resume();
      return sendJson(req, res, 403, { error: "Недопустимый запрос" });
    }
    if (sub.length === 1) {
      if (sub[0] === "session") {
        if (method !== "GET") return methodNotAllowed(req, res, "GET");
        return handleSession(req, res);
      }
      if (sub[0] === "setup") {
        if (method !== "POST") return methodNotAllowed(req, res, "POST");
        return handleSetup(req, res);
      }
      if (sub[0] === "login") {
        if (method !== "POST") return methodNotAllowed(req, res, "POST");
        return handleLogin(req, res);
      }
      if (sub[0] === "logout") {
        if (method !== "POST") return methodNotAllowed(req, res, "POST");
        return handleLogout(req, res);
      }
    }

    let route = null;
    let id = null;
    if (sub.length === 1 && sub[0] === "content") route = "content";
    else if (sub.length === 1 && sub[0] === "upload") route = "upload";
    else if (sub.length === 1 && sub[0] === "bookings") route = "bookings";
    else if (sub.length === 1 && sub[0] === "bookings.csv") route = "csv";
    else if (sub.length === 2 && sub[0] === "bookings" && sub[1] !== "") {
      route = "booking-item";
      id = sub[1];
    }
    if (!route) {
      req.resume();
      return sendJson(req, res, 404, { error: "Не найдено" });
    }
    if (!isAuthenticated(req)) {
      req.resume();
      return sendJson(req, res, 401, { error: "Требуется авторизация" });
    }
    if (route === "content") {
      if (method !== "PUT") return methodNotAllowed(req, res, "PUT");
      return handlePutContent(req, res);
    }
    if (route === "upload") {
      if (method !== "POST") return methodNotAllowed(req, res, "POST");
      return handleUpload(req, res);
    }
    if (route === "bookings") {
      if (method !== "GET") return methodNotAllowed(req, res, "GET");
      return handleListBookings(req, res);
    }
    if (route === "csv") {
      if (method !== "GET") return methodNotAllowed(req, res, "GET");
      return handleCsv(req, res);
    }
    if (method === "PATCH") return handlePatchBooking(req, res, id);
    if (method === "DELETE") return handleDeleteBooking(req, res, id);
    return methodNotAllowed(req, res, "PATCH, DELETE");
  }

  async function handleApi(req, res, segs, query) {
    const method = req.method;
    if (segs[0] === "api" && segs[1] === "admin") {
      return handleAdminApi(req, res, segs.slice(2), method);
    }
    const sub = segs.slice(1);
    if (segs[0] === "api" && sub.length === 1) {
      if (sub[0] === "health") {
        if (method !== "GET") return methodNotAllowed(req, res, "GET");
        return sendJson(req, res, 200, { ok: true, time: new Date().toISOString() });
      }
      if (sub[0] === "content") {
        if (method !== "GET") return methodNotAllowed(req, res, "GET");
        return sendJson(req, res, 200, store.readContent());
      }
      if (sub[0] === "availability") {
        if (method !== "GET") return methodNotAllowed(req, res, "GET");
        return handleAvailability(req, res, query);
      }
      if (sub[0] === "bookings") {
        if (method !== "POST") return methodNotAllowed(req, res, "POST");
        return handleCreateBooking(req, res);
      }
    }
    req.resume();
    return sendJson(req, res, 404, { error: "Не найдено" });
  }

  function notFoundStatic(req, res) {
    return sendText(req, res, 404, "Страница не найдена");
  }

  function staticMethodNotAllowed(req, res) {
    return sendText(req, res, 405, "Метод не поддерживается", { headers: { Allow: "GET, HEAD" } });
  }

  function serveStaticFile(req, res, file, base, upload) {
    const rel = relative(base, file);
    if (rel.startsWith("..") || isAbsolute(rel)) return notFoundStatic(req, res);
    let stat;
    try {
      stat = statSync(file);
    } catch {
      return notFoundStatic(req, res);
    }
    if (!stat.isFile()) return notFoundStatic(req, res);
    const ext = extname(file).toLowerCase();
    const contentType = MIME_TYPES[ext] || "application/octet-stream";
    const cacheControl = upload
      ? "public, max-age=31536000, immutable"
      : NO_CACHE_EXTENSIONS.has(ext)
        ? "no-cache"
        : "public, max-age=604800";
    res.statusCode = 200;
    res.setHeader("Content-Type", contentType);
    res.setHeader("Cache-Control", cacheControl);
    res.setHeader("Content-Length", String(stat.size));
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    const stream = createReadStream(file);
    stream.on("error", () => {
      if (!res.headersSent) {
        res.statusCode = 500;
        res.end();
      } else {
        res.destroy();
      }
    });
    res.on("close", () => {
      if (!res.writableEnded) stream.destroy();
    });
    stream.pipe(res);
  }

  function handleStatic(req, res, segments) {
    const segs = segments.slice(1);
    const method = req.method;

    if (segs.length === 1 && segs[0] === "admin") {
      if (method !== "GET" && method !== "HEAD") return staticMethodNotAllowed(req, res);
      res.statusCode = 302;
      res.setHeader("Location", "/admin/");
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("Content-Length", "0");
      res.end();
      return;
    }

    let target = null;
    let upload = false;
    if (segs.length === 1 && segs[0] === "") {
      target = join(root, "index.html");
    } else if (segs.length === 2 && segs[0] === "admin" && segs[1] === "") {
      target = join(root, "admin", "index.html");
    } else if (segs.length === 0 || segs.includes("") || segs.some((segment) => !isSafeSegment(segment))) {
      target = null;
    } else if (segs.length === 1 && TOP_LEVEL_FILES.has(segs[0])) {
      target = join(root, segs[0]);
    } else if (segs.length >= 2 && segs[0] === "assets") {
      target = join(root, "assets", ...segs.slice(1));
    } else if (segs.length >= 2 && segs[0] === "admin") {
      target = join(root, "admin", ...segs.slice(1));
    } else if (segs.length >= 2 && segs[0] === "uploads") {
      const ext = extname(segs[segs.length - 1]).toLowerCase();
      if (UPLOAD_EXTENSIONS.has(ext)) {
        target = join(uploadsDir, ...segs.slice(1));
        upload = true;
      }
    }

    if (!target) return notFoundStatic(req, res);
    if (method !== "GET" && method !== "HEAD") return staticMethodNotAllowed(req, res);

    if (upload) return serveStaticFile(req, res, target, uploadsDir, true);
    if (segs[0] === "assets") return serveStaticFile(req, res, target, join(root, "assets"), false);
    if (segs[0] === "admin") return serveStaticFile(req, res, target, join(root, "admin"), false);
    return serveStaticFile(req, res, target, root, false);
  }

  async function handleRequest(req, res) {
    applySecurityHeaders(res);
    const rawUrl = typeof req.url === "string" && req.url.length > 0 ? req.url : "/";
    const queryIndex = rawUrl.indexOf("?");
    const rawPath = queryIndex === -1 ? rawUrl : rawUrl.slice(0, queryIndex);
    const query = new URLSearchParams(queryIndex === -1 ? "" : rawUrl.slice(queryIndex + 1));
    const isApi = rawPath === "/api" || rawPath.startsWith("/api/");
    const segments = decodePathSegments(rawPath);

    if (isApi) {
      if (!segments) {
        req.resume();
        return sendJson(req, res, 404, { error: "Не найдено" });
      }
      return handleApi(req, res, segments.slice(1), query);
    }
    if (!segments) return notFoundStatic(req, res);
    return handleStatic(req, res, segments);
  }

  const server = createServer((req, res) => {
    res.on("error", () => {});
    handleRequest(req, res).catch((error) => {
      if (res.writableEnded || res.destroyed) return;
      const httpError = errorToHttp(error);
      if (httpError.headers) {
        for (const [name, value] of Object.entries(httpError.headers)) {
          try {
            res.setHeader(name, value);
          } catch {
            // ignore invalid header
          }
        }
      }
      sendJson(req, res, httpError.status, httpError.payload);
    });
  });
  server.on("clientError", (error, socket) => {
    if (socket && socket.writable) {
      socket.end("HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n");
    }
  });

  return server;
}

const isMain = (() => {
  try {
    if (!process.argv[1]) return false;
    const entry = resolve(process.argv[1]);
    const self = fileURLToPath(import.meta.url);
    return process.platform === "win32"
      ? entry.toLowerCase() === self.toLowerCase()
      : entry === self;
  } catch {
    return false;
  }
})();

if (isMain) {
  loadEnvFile(join(DEFAULT_ROOT, ".env"));
  const host = process.env.HOST || "127.0.0.1";
  const parsedPort = Number(process.env.PORT || 3000);
  const port = Number.isInteger(parsedPort) && parsedPort >= 0 && parsedPort <= 65535 ? parsedPort : 3000;
  const dataDir = resolve(DEFAULT_ROOT, process.env.DATA_DIR || ".data");
  const uploadsDir = resolve(DEFAULT_ROOT, process.env.UPLOADS_DIR || "uploads");
  const server = createApp({ root: DEFAULT_ROOT, dataDir, uploadsDir });
  server.on("error", (error) => {
    if (error && error.code === "EADDRINUSE") {
      console.error(`Порт ${port} занят. Укажите другой PORT в .env или окружении.`);
    } else {
      console.error(`Не удалось запустить сервер: ${error && error.message ? error.message : String(error)}`);
    }
    process.exitCode = 1;
  });
  server.listen(port, host, () => {
    const shownHost = host === "0.0.0.0" || host === "::" ? "localhost" : host;
    console.log(`БарберПро: http://${shownHost}:${port}/`);
    console.log(`Админ-панель: http://${shownHost}:${port}/admin/`);
  });
}
