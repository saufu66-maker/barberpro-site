import test from "node:test";
import assert from "node:assert/strict";
import { request as httpRequest } from "node:http";
import { mkdtemp, rm, readFile, writeFile } from "node:fs/promises";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const seed = JSON.parse(readFileSync(join(root, "data", "content.json"), "utf8"));
const { createApp } = await import("../scripts/serve.mjs");

const CSRF_HEADER = { "X-BarberPro-Admin": "1" };
const SHOP_OFFSET_MS = 5 * 60 * 60 * 1000;
const clone = (value) => JSON.parse(JSON.stringify(value));

function shopDate(offsetDays = 0) {
  return new Date(Date.now() + SHOP_OFFSET_MS + offsetDays * 86400000).toISOString().slice(0, 10);
}

function shopSlotUtcMs(date, time) {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  return Date.UTC(y, m - 1, d, hh, mm) - SHOP_OFFSET_MS;
}

function cookieFrom(res) {
  const list = typeof res.headers.getSetCookie === "function"
    ? res.headers.getSetCookie()
    : [res.headers.get("set-cookie")].filter(Boolean);
  const raw = list.find((item) => item.startsWith("barberpro_admin="));
  assert.ok(raw, "Ожидался Set-Cookie barberpro_admin");
  return { raw, pair: raw.split(";")[0] };
}

async function makeTemp(t) {
  const temp = await mkdtemp(join(tmpdir(), "barberpro-api-"));
  t.after(() => rm(temp, { recursive: true, force: true }));
  return { temp, dataDir: join(temp, "data"), uploadsDir: join(temp, "uploads") };
}

async function listen(t, options) {
  const server = createApp({
    root,
    adminPassword: null,
    bookingRateLimit: 1000,
    loginMaxAttempts: 5,
    ...options
  });
  await new Promise((resolveListen, rejectListen) => {
    server.once("error", rejectListen);
    server.listen(0, "127.0.0.1", resolveListen);
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  let closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;
    await new Promise((resolveClose) => {
      server.close(resolveClose);
      if (typeof server.closeAllConnections === "function") server.closeAllConnections();
    });
  };
  t.after(close);
  return { server, base, close };
}

async function startApp(t, options = {}) {
  const dirs = await makeTemp(t);
  const app = await listen(t, { ...dirs, ...options });
  return { ...app, ...dirs };
}

async function request(base, path, options = {}) {
  const { method = "GET", body, csrf = false, cookie, headers = {} } = options;
  const finalHeaders = { ...headers };
  if (csrf) Object.assign(finalHeaders, CSRF_HEADER);
  if (cookie) finalHeaders.Cookie = cookie;
  let payload;
  if (body !== undefined) {
    if (Buffer.isBuffer(body) || typeof body === "string") {
      payload = body;
    } else {
      payload = JSON.stringify(body);
      if (!finalHeaders["Content-Type"]) finalHeaders["Content-Type"] = "application/json";
    }
  }
  const res = await fetch(base + path, { method, headers: finalHeaders, body: payload, redirect: "manual" });
  const text = await res.text();
  let json = null;
  if ((res.headers.get("content-type") || "").includes("application/json")) {
    try { json = JSON.parse(text); } catch { json = null; }
  }
  return { status: res.status, headers: res.headers, text, json, res };
}

const getJson = (base, path, options) => request(base, path, { ...options, method: "GET" });

async function setupAdmin(base, password = "admin-pass-1234") {
  const res = await request(base, "/api/admin/setup", { method: "POST", body: { password }, csrf: true });
  assert.equal(res.status, 201, res.text);
  return cookieFrom(res.res).pair;
}

async function loginAdmin(base, password = "admin-pass-1234", remember = false) {
  const res = await request(base, "/api/admin/login", { method: "POST", body: { password, remember }, csrf: true });
  return { res, cookie: res.status === 200 ? cookieFrom(res.res).pair : null };
}

async function putContent(base, cookie, content, expectedUpdatedAt) {
  const body = { content };
  if (expectedUpdatedAt !== undefined) body.expectedUpdatedAt = expectedUpdatedAt;
  return request(base, "/api/admin/content", { method: "PUT", body, cookie, csrf: true });
}

async function createBooking(base, overrides = {}) {
  const body = {
    name: "Иван Петров",
    phone: "+7 922 999-90-44",
    serviceId: "men-haircut",
    date: shopDate(2),
    time: "10:00",
    consent: true,
    ...overrides
  };
  return request(base, "/api/bookings", { method: "POST", body });
}

const PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89,
  0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00, 0x05, 0x00, 0x01
]);
const JPEG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xd9]);
const WEBP_BYTES = Buffer.concat([
  Buffer.from("RIFF"), Buffer.from([0x1a, 0x00, 0x00, 0x00]), Buffer.from("WEBP"),
  Buffer.from("VP8 "), Buffer.from([0x0e, 0x00, 0x00, 0x00, 0x9d, 0x01, 0x2a, 0x01, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00])
]);
const SECURITY_CSP = "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; frame-src https://www.openstreetmap.org; connect-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'";

test("health: 200, ISO time, no-store и заголовки безопасности", async (t) => {
  const { base } = await startApp(t);
  const res = await getJson(base, "/api/health");
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /^application\/json; charset=utf-8$/i);
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.equal(res.json.ok, true);
  assert.ok(!Number.isNaN(Date.parse(res.json.time)), "time должен быть ISO");
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  assert.equal(res.headers.get("x-frame-options"), "SAMEORIGIN");
  assert.equal(res.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
  assert.ok(res.headers.get("permissions-policy"), "Permissions-Policy обязателен");
  assert.equal(res.headers.get("content-security-policy"), SECURITY_CSP);
  assert.equal(res.headers.get("access-control-allow-origin"), null);
});

test("content: GET /api/content отдаёт сид из DATA_DIR", async (t) => {
  const { base } = await startApp(t);
  const res = await getJson(base, "/api/content");
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.equal(res.json.version, seed.version);
  assert.equal(res.json.updatedAt, seed.updatedAt);
  assert.deepEqual(res.json.shop, seed.shop);
  assert.equal(res.json.services.length, seed.services.length);
  assert.deepEqual(res.json.booking, seed.booking);
});

test("availability: слоты от открытия до закрытия с шагом, последний = closes - duration", async (t) => {
  const { base } = await startApp(t);
  const date = shopDate(3);

  const men = await getJson(base, `/api/availability?date=${date}&serviceId=men-haircut`);
  assert.equal(men.status, 200);
  assert.equal(men.json.enabled, true);
  assert.equal(men.json.date, date);
  assert.equal(men.json.serviceId, "men-haircut");
  assert.equal(men.json.duration, 45);
  const menTimes = men.json.slots.map((slot) => slot.time);
  assert.equal(menTimes[0], "10:00");
  assert.equal(menTimes.at(-1), "20:00");
  assert.equal(menTimes.length, 11);
  assert.ok(men.json.slots.every((slot) => slot.available === true));
  assert.ok(!menTimes.includes("21:00"));
  assert.ok(!menTimes.includes("20:30"));

  const gray = await getJson(base, `/api/availability?date=${date}&serviceId=gray-tint`);
  assert.equal(gray.status, 200);
  assert.equal(gray.json.duration, 60);
  assert.equal(gray.json.slots.at(-1).time, "20:00");
  assert.ok(gray.json.slots.at(-1).available);

  const wash = await getJson(base, `/api/availability?date=${date}&serviceId=head-wash`);
  assert.equal(wash.json.duration, 20);
  assert.equal(wash.json.slots.at(-1).time, "20:00");
  assert.ok(wash.json.slots.at(-1).available);
});

test("availability: шаг 30 минут и граница closes - duration", async (t) => {
  const { base } = await startApp(t);
  const cookie = await setupAdmin(base);
  const content = clone(seed);
  content.booking.slotStepMinutes = 30;
  content.shop.opensAt = "10:00";
  content.shop.closesAt = "12:00";
  content.services[0].duration = 45;
  const put = await putContent(base, cookie, content, seed.updatedAt);
  assert.equal(put.status, 200, put.text);

  const res = await getJson(base, `/api/availability?date=${shopDate(2)}&serviceId=men-haircut`);
  assert.equal(res.status, 200);
  assert.deepEqual(res.json.slots.map((slot) => slot.time), ["10:00", "10:30", "11:00"]);
});

test("availability: плохая дата, дата вне окна и неизвестная услуга → 400", async (t) => {
  const { base } = await startApp(t);
  const date = shopDate(2);
  for (const url of [
    "/api/availability?date=2026-13-40&serviceId=men-haircut",
    "/api/availability?date=not-a-date&serviceId=men-haircut",
    "/api/availability?serviceId=men-haircut",
    `/api/availability?date=${date}&serviceId=nope`,
    `/api/availability?date=${date}`,
    `/api/availability?date=${shopDate(-1)}&serviceId=men-haircut`,
    `/api/availability?date=${shopDate(31)}&serviceId=men-haircut`
  ]) {
    const res = await getJson(base, url);
    assert.equal(res.status, 400, url);
    assert.equal(typeof res.json.error, "string", url);
    assert.equal(res.headers.get("cache-control"), "no-store");
  }
});

test("availability: неактивная услуга → 400, выключенная запись → 200 slots []", async (t) => {
  const { base } = await startApp(t);
  const cookie = await setupAdmin(base);
  const content = clone(seed);
  content.services[0].active = false;
  content.booking.enabled = false;
  const put = await putContent(base, cookie, content, seed.updatedAt);
  assert.equal(put.status, 200, put.text);

  const inactive = await getJson(base, `/api/availability?date=${shopDate(2)}&serviceId=men-haircut`);
  assert.equal(inactive.status, 400);

  const disabled = await getJson(base, `/api/availability?date=${shopDate(2)}&serviceId=kids-haircut`);
  assert.equal(disabled.status, 200);
  assert.equal(disabled.json.enabled, false);
  assert.deepEqual(disabled.json.slots, []);
  assert.equal(disabled.json.date, shopDate(2));
  assert.equal(disabled.json.serviceId, "kids-haircut");
  assert.equal(disabled.json.duration, 45);
});

test("availability: прошедшие слоты сегодня недоступны", async (t) => {
  const { base } = await startApp(t);
  const cookie = await setupAdmin(base);
  const content = clone(seed);
  content.booking.slotStepMinutes = 30;
  content.shop.opensAt = "00:00";
  content.shop.closesAt = "23:59";
  content.services[0].duration = 10;
  const put = await putContent(base, cookie, content, seed.updatedAt);
  assert.equal(put.status, 200, put.text);

  const before = Date.now();
  const res = await getJson(base, `/api/availability?date=${shopDate(0)}&serviceId=men-haircut`);
  const after = Date.now();
  assert.equal(res.status, 200);
  assert.ok(res.json.slots.length > 10);

  const today = shopDate(0);
  const expectedPast = res.json.slots.some((slot) => shopSlotUtcMs(today, slot.time) < before);
  const expectedFuture = res.json.slots.some((slot) => shopSlotUtcMs(today, slot.time) >= after);
  let checkedPast = 0;
  let checkedFuture = 0;
  for (const slot of res.json.slots) {
    const startMs = shopSlotUtcMs(today, slot.time);
    if (startMs < before) {
      assert.equal(slot.available, false, `Прошедший слот ${slot.time} должен быть недоступен`);
      checkedPast += 1;
    } else if (startMs >= after) {
      assert.equal(slot.available, true, `Будущий слот ${slot.time} должен быть доступен`);
      checkedFuture += 1;
    }
  }
  if (expectedPast) assert.ok(checkedPast > 0, "Должен найтись хотя бы один прошедший слот");
  if (expectedFuture) assert.ok(checkedFuture > 0, "Должен найтись хотя бы один будущий слот");
  assert.ok(checkedPast + checkedFuture > 0, "Должны быть проверенные слоты");
});

test("POST /api/bookings: успех, нумерация с 101, нормализация полей", async (t) => {
  const { base } = await startApp(t);
  const date = shopDate(4);
  const first = await createBooking(base, { date, time: "10:00", phone: "89229999044", comment: "  Первый раз  " });
  assert.equal(first.status, 201, first.text);
  assert.equal(first.json.ok, true);
  const booking = first.json.booking;
  assert.equal(booking.number, 101);
  assert.equal(booking.status, "new");
  assert.equal(booking.name, "Иван Петров");
  assert.equal(booking.phone, "+7 (922) 999-90-44");
  assert.equal(booking.serviceId, "men-haircut");
  assert.equal(booking.serviceName, "Мужская стрижка");
  assert.equal(booking.price, 800);
  assert.equal(booking.duration, 45);
  assert.equal(booking.date, date);
  assert.equal(booking.time, "10:00");
  assert.equal(booking.comment, "Первый раз");
  assert.ok(typeof booking.id === "string" && booking.id.length > 5);
  assert.ok(!Number.isNaN(Date.parse(booking.createdAt)));

  const second = await createBooking(base, { date, time: "11:00", phone: "8 (922) 111-22-33" });
  assert.equal(second.status, 201, second.text);
  assert.equal(second.json.booking.number, 102);
  assert.equal(second.json.booking.phone, "+7 (922) 111-22-33");
  assert.equal(second.json.booking.comment, "");
  assert.notEqual(second.json.booking.id, booking.id);
});

test("POST /api/bookings: варианты телефона нормализуются", async (t) => {
  const { base } = await startApp(t);
  const date = shopDate(5);
  const cases = [
    ["9229999044", "+7 (922) 999-90-44"],
    ["+7 (922) 999-90-44", "+7 (922) 999-90-44"],
    ["7 922 999 90 44", "+7 (922) 999-90-44"],
    ["8(922)999-90-44", "+7 (922) 999-90-44"],
    ["+1 555 123 4567", "+15551234567"],
    ["1234567890", "+1234567890"]
  ];
  let slotIndex = 0;
  for (const [input, expected] of cases) {
    const uniqueTime = `${String(10 + slotIndex).padStart(2, "0")}:00`;
    const res = await createBooking(base, { date, time: uniqueTime, phone: input });
    assert.equal(res.status, 201, `${input}: ${res.text}`);
    assert.equal(res.json.booking.phone, expected, input);
    slotIndex += 1;
  }
});

test("POST /api/bookings: валидация 422 с fields и текстом ошибки", async (t) => {
  const { base } = await startApp(t);
  const date = shopDate(2);
  const empty = await request(base, "/api/bookings", { method: "POST", body: {} });
  assert.equal(empty.status, 422);
  assert.equal(empty.json.error, "Проверьте заполненные поля.");
  for (const field of ["name", "phone", "serviceId", "date", "time", "consent"]) {
    assert.equal(typeof empty.json.fields[field], "string", `Нет ошибки поля ${field}`);
  }

  const bad = await request(base, "/api/bookings", {
    method: "POST",
    body: { name: "A", phone: "abc", serviceId: "nope", date: "2026-02-30", time: "99:99", consent: false, comment: "x".repeat(501) }
  });
  assert.equal(bad.status, 422);
  for (const field of ["name", "phone", "serviceId", "date", "time", "consent", "comment"]) {
    assert.equal(typeof bad.json.fields[field], "string", `Нет ошибки поля ${field}`);
  }

  const longName = await createBooking(base, { name: "Я".repeat(61) });
  assert.equal(longName.status, 422);
  assert.equal(typeof longName.json.fields.name, "string");

  for (const phone of ["12345", "123456789", "1234567890123456", "+7 abc 999", "8-922-999"]) {
    const res = await createBooking(base, { date, time: "10:00", phone });
    assert.equal(res.status, 422, `Телефон ${phone} должен отклоняться`);
    assert.equal(typeof res.json.fields.phone, "string");
  }

  const noConsent = await createBooking(base, { date, time: "10:00", consent: "true" });
  assert.equal(noConsent.status, 422);
  assert.equal(typeof noConsent.json.fields.consent, "string");

  const list = await (async () => {
    const cookie = await setupAdmin(base);
    const res = await getJson(base, "/api/admin/bookings", { cookie });
    return res.json.bookings;
  })();
  assert.equal(list.length, 0, "Невалидные заявки не сохраняются");
});

test("POST /api/bookings: окно дат и время вне слотов → 422", async (t) => {
  const { base } = await startApp(t);
  for (const date of [shopDate(-1), shopDate(31), "2026-13-01", "bad"]) {
    const res = await createBooking(base, { date, time: "10:00" });
    assert.equal(res.status, 422, date);
    assert.equal(typeof res.json.fields.date, "string", date);
  }
  for (const time of ["09:00", "20:30", "21:00", "10:15", "25:00", ""]) {
    const res = await createBooking(base, { date: shopDate(2), time });
    assert.equal(res.status, 422, time);
    assert.equal(typeof res.json.fields.time, "string", time);
  }
  const edge = await createBooking(base, { date: shopDate(30), time: "20:00" });
  assert.equal(edge.status, 201, edge.text);
});

test("POST /api/bookings: honeypot не сохраняет заявку", async (t) => {
  const { base } = await startApp(t);
  const date = shopDate(2);
  const res = await request(base, "/api/bookings", {
    method: "POST",
    body: { website: "http://spam.example", name: "", phone: "", serviceId: "men-haircut", date, time: "10:00" }
  });
  assert.equal(res.status, 201);
  assert.deepEqual(res.json, {
    ok: true,
    booking: { id: "spam", number: 0, status: "new", serviceName: "Мужская стрижка", price: 800, date, time: "10:00" }
  });

  const cookie = await setupAdmin(base);
  const list = await getJson(base, "/api/admin/bookings", { cookie });
  assert.equal(list.json.bookings.length, 0);

  const real = await createBooking(base, { date, time: "10:00" });
  assert.equal(real.status, 201);
  assert.equal(real.json.booking.number, 101, "honeypot не увеличивает nextNumber");
});

test("POST /api/bookings: занятый слот → 409 slot_taken, пересечение интервалов, отмена освобождает", async (t) => {
  const { base } = await startApp(t);
  const cookie = await setupAdmin(base);
  const content = clone(seed);
  content.booking.slotStepMinutes = 30;
  const put = await putContent(base, cookie, content, seed.updatedAt);
  assert.equal(put.status, 200, put.text);

  const date = shopDate(6);
  const first = await createBooking(base, { date, time: "10:00" });
  assert.equal(first.status, 201, first.text);

  const same = await createBooking(base, { date, time: "10:00" });
  assert.equal(same.status, 409);
  assert.deepEqual(same.json, { error: "Это время уже занято. Выберите другое.", code: "slot_taken" });

  const overlap = await createBooking(base, { date, time: "10:30" });
  assert.equal(overlap.status, 409);
  assert.equal(overlap.json.code, "slot_taken");

  const avail = await getJson(base, `/api/availability?date=${date}&serviceId=men-haircut`);
  const map = Object.fromEntries(avail.json.slots.map((slot) => [slot.time, slot.available]));
  assert.equal(map["10:00"], false);
  assert.equal(map["10:30"], false);
  assert.equal(map["11:00"], true);

  const detached = await createBooking(base, { date, time: "13:00", serviceId: "styling" });
  assert.equal(detached.status, 201, detached.text);
  const touching = await createBooking(base, { date, time: "13:30", serviceId: "machine-haircut" });
  assert.equal(touching.status, 201, `Соседние интервалы не пересекаются: ${touching.text}`);

  const list = await getJson(base, "/api/admin/bookings", { cookie });
  assert.equal(list.json.bookings.length, 3);

  const cancel = await request(base, `/api/admin/bookings/${first.json.booking.id}`, {
    method: "PATCH", body: { status: "cancelled" }, cookie, csrf: true
  });
  assert.equal(cancel.status, 200, cancel.text);

  const afterCancel = await getJson(base, `/api/availability?date=${date}&serviceId=men-haircut`);
  const mapAfter = Object.fromEntries(afterCancel.json.slots.map((slot) => [slot.time, slot.available]));
  assert.equal(mapAfter["10:00"], true);
  assert.equal(mapAfter["10:30"], true);

  const rebook = await createBooking(base, { date, time: "10:00" });
  assert.equal(rebook.status, 201, rebook.text);
  assert.equal(rebook.json.booking.number, 104);
});

test("POST /api/bookings: конкурентная гонка за слот — ровно одна заявка", async (t) => {
  const { base } = await startApp(t);
  const date = shopDate(7);
  const results = await Promise.all([
    createBooking(base, { date, time: "12:00", name: "Первый Клиент" }),
    createBooking(base, { date, time: "12:00", name: "Второй Клиент" }),
    createBooking(base, { date, time: "12:00", name: "Третий Клиент" })
  ]);
  const statuses = results.map((res) => res.status).sort();
  assert.deepEqual(statuses, [201, 409, 409]);
  const created = results.filter((res) => res.status === 201);
  assert.equal(created.length, 1);

  const cookie = await setupAdmin(base);
  const list = await getJson(base, "/api/admin/bookings", { cookie });
  assert.equal(list.json.bookings.length, 1);
});

test("POST /api/bookings: выключенная запись → 503 booking_disabled", async (t) => {
  const { base } = await startApp(t);
  const cookie = await setupAdmin(base);
  const content = clone(seed);
  content.booking.enabled = false;
  const put = await putContent(base, cookie, content, seed.updatedAt);
  assert.equal(put.status, 200, put.text);

  const res = await createBooking(base, { date: shopDate(2), time: "10:00" });
  assert.equal(res.status, 503);
  assert.equal(res.json.code, "booking_disabled");
  assert.equal(typeof res.json.error, "string");

  const list = await getJson(base, "/api/admin/bookings", { cookie });
  assert.equal(list.json.bookings.length, 0);
});

test("POST /api/bookings: лимит заявок с IP → 429", async (t) => {
  const { base } = await startApp(t, { bookingRateLimit: 3 });
  const date = shopDate(8);
  for (let i = 0; i < 3; i += 1) {
    const res = await createBooking(base, { date, time: `${10 + i}:00` });
    assert.equal(res.status, 201, res.text);
  }
  const limited = await createBooking(base, { date, time: "14:00" });
  assert.equal(limited.status, 429);
  assert.equal(limited.json.error, "Слишком много заявок. Попробуйте позже или позвоните нам.");
});

test("POST /api/bookings: битый JSON → 400, тело > 1 МБ → 413", async (t) => {
  const { base } = await startApp(t);
  const broken = await request(base, "/api/bookings", {
    method: "POST", body: "{тело", headers: { "Content-Type": "application/json" }
  });
  assert.equal(broken.status, 400);
  assert.equal(typeof broken.json.error, "string");
  assert.equal(broken.headers.get("cache-control"), "no-store");

  const huge = "x".repeat(1024 * 1024 + 10);
  const oversize = await request(base, "/api/bookings", {
    method: "POST", body: huge, headers: { "Content-Type": "application/json" }
  });
  assert.equal(oversize.status, 413);
  assert.equal(typeof oversize.json.error, "string");

  const health = await getJson(base, "/api/health");
  assert.equal(health.status, 200, "Сервер продолжает работать после 413");
});

test("session: первый запуск needsSetup true, без cookie", async (t) => {
  const { base } = await startApp(t);
  const res = await getJson(base, "/api/admin/session");
  assert.equal(res.status, 200);
  assert.deepEqual(res.json, { authenticated: false, needsSetup: true });
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.equal(res.headers.get("set-cookie"), null);
});

test("setup: валидация пароля, 409 при повторе, scrypt-хеш без открытого пароля, сессия", async (t) => {
  const { base, dataDir } = await startApp(t);
  const password = "correct-horse-1";

  const noCsrf = await request(base, "/api/admin/setup", { method: "POST", body: { password } });
  assert.equal(noCsrf.status, 403);
  assert.deepEqual(noCsrf.json, { error: "Недопустимый запрос" });

  for (const bad of ["short", "1234567", "x".repeat(129), "", 12345678, null]) {
    const res = await request(base, "/api/admin/setup", { method: "POST", body: { password: bad }, csrf: true });
    assert.equal(res.status, 400, `Пароль ${String(bad).slice(0, 12)} должен отклоняться`);
    assert.equal(typeof res.json.error, "string");
  }

  const res = await request(base, "/api/admin/setup", { method: "POST", body: { password }, csrf: true });
  assert.equal(res.status, 201, res.text);
  assert.deepEqual(res.json, { authenticated: true, needsSetup: false });
  const { raw, pair } = cookieFrom(res.res);
  assert.match(raw, /;\s*HttpOnly/i);
  assert.match(raw, /;\s*SameSite=Strict/i);
  assert.match(raw, /;\s*Path=\//i);
  assert.match(raw, /;\s*Max-Age=43200(;|$)/i);
  assert.ok(!/;\s*Secure/i.test(raw), "Без HTTPS флаг Secure не ставится");
  assert.ok(pair.split("=")[1].length >= 32, "Токен сессии случайный и длинный");

  const authRaw = await readFile(join(dataDir, "auth.json"), "utf8");
  assert.ok(!authRaw.includes(password), "Пароль не хранится в открытом виде");
  const auth = JSON.parse(authRaw);
  assert.ok(typeof auth.salt === "string" && auth.salt.length >= 16);
  assert.ok(typeof auth.hash === "string" && auth.hash.length >= 64);
  assert.notEqual(auth.hash, password);

  const again = await request(base, "/api/admin/setup", { method: "POST", body: { password: "another-pass-1" }, csrf: true });
  assert.equal(again.status, 409);
  assert.equal(again.json.code, "already_configured");
  assert.equal(typeof again.json.error, "string");

  const session = await getJson(base, "/api/admin/session", { cookie: pair });
  assert.equal(session.status, 200);
  assert.deepEqual(session.json, { authenticated: true, needsSetup: false });

  const wrong = await loginAdmin(base, "wrong-password-1");
  assert.equal(wrong.res.status, 401);
  assert.deepEqual(wrong.res.json, { error: "Неверный пароль" });
  const right = await loginAdmin(base, password);
  assert.equal(right.res.status, 200);
  assert.deepEqual(right.res.json, { authenticated: true, needsSetup: false });
});

test("setup/login сохраняются после перезапуска, сессии в памяти сбрасываются", async (t) => {
  const dirs = await makeTemp(t);
  const password = "restart-pass-99";
  const app1 = await listen(t, { ...dirs, adminPassword: null });
  const cookie = await setupAdmin(app1.base, password);
  await app1.close();

  const app2 = await listen(t, { ...dirs, adminPassword: null });
  const session = await getJson(app2.base, "/api/admin/session");
  assert.deepEqual(session.json, { authenticated: false, needsSetup: false });
  const stale = await getJson(app2.base, "/api/admin/session", { cookie });
  assert.deepEqual(stale.json, { authenticated: false, needsSetup: false });
  const unauthorized = await getJson(app2.base, "/api/admin/bookings", { cookie });
  assert.equal(unauthorized.status, 401);

  const login = await loginAdmin(app2.base, password);
  assert.equal(login.res.status, 200);
  const ok = await getJson(app2.base, "/api/admin/bookings", { cookie: login.cookie });
  assert.equal(ok.status, 200);
  const wrong = await loginAdmin(app2.base, "not-the-password");
  assert.equal(wrong.res.status, 401);
});

test("login: пустой пароль → 400, remember → Max-Age 2592000, Secure при HTTPS-прокси", async (t) => {
  const { base } = await startApp(t);
  await setupAdmin(base);

  const empty = await request(base, "/api/admin/login", { method: "POST", body: { password: "" }, csrf: true });
  assert.equal(empty.status, 400);
  const missing = await request(base, "/api/admin/login", { method: "POST", body: {}, csrf: true });
  assert.equal(missing.status, 400);

  const remembered = await request(base, "/api/admin/login", {
    method: "POST", body: { password: "admin-pass-1234", remember: true }, csrf: true
  });
  assert.equal(remembered.status, 200);
  assert.match(cookieFrom(remembered.res).raw, /Max-Age=2592000/);

  const defaultLogin = await request(base, "/api/admin/login", {
    method: "POST", body: { password: "admin-pass-1234" }, csrf: true
  });
  assert.match(cookieFrom(defaultLogin.res).raw, /Max-Age=43200/);

  const secureLogin = await request(base, "/api/admin/login", {
    method: "POST", body: { password: "admin-pass-1234" }, csrf: true, headers: { "X-Forwarded-Proto": "https" }
  });
  assert.equal(secureLogin.status, 200);
  assert.match(cookieFrom(secureLogin.res).raw, /;\s*Secure/i);
});

test("login: 5 неудач с IP за 15 минут → 429 даже для верного пароля", async (t) => {
  const { base } = await startApp(t);
  await setupAdmin(base);
  for (let i = 0; i < 5; i += 1) {
    const res = await loginAdmin(base, `wrong-${i}-password`);
    assert.equal(res.res.status, 401, `Попытка ${i + 1}`);
  }
  const blocked = await loginAdmin(base, "admin-pass-1234");
  assert.equal(blocked.res.status, 429);
  assert.equal(typeof blocked.res.json.error, "string");
  assert.equal(blocked.cookie, null);
});

test("login: loginMaxAttempts настраивается", async (t) => {
  const { base } = await startApp(t, { loginMaxAttempts: 2 });
  await setupAdmin(base);
  await loginAdmin(base, "wrong-pass-1");
  await loginAdmin(base, "wrong-pass-2");
  const blocked = await loginAdmin(base, "admin-pass-1234");
  assert.equal(blocked.res.status, 429);
});

test("ADMIN_PASSWORD авторитетен, явный null игнорирует env-пароль", async (t) => {
  const dirs = await makeTemp(t);
  const previous = process.env.ADMIN_PASSWORD;
  t.after(() => {
    if (previous === undefined) delete process.env.ADMIN_PASSWORD;
    else process.env.ADMIN_PASSWORD = previous;
  });

  const filePw = "file-password-1";
  const envPw = "env-password-123";
  const appFile = await listen(t, { ...dirs, adminPassword: null });
  await setupAdmin(appFile.base, filePw);
  await appFile.close();

  process.env.ADMIN_PASSWORD = envPw;
  const appEnv = await listen(t, { ...dirs, adminPassword: undefined });
  const session = await getJson(appEnv.base, "/api/admin/session");
  assert.deepEqual(session.json, { authenticated: false, needsSetup: false });

  const fileLogin = await loginAdmin(appEnv.base, filePw);
  assert.equal(fileLogin.res.status, 401, "При заданном ADMIN_PASSWORD хеш из файла не используется");
  const envLogin = await loginAdmin(appEnv.base, envPw);
  assert.equal(envLogin.res.status, 200);
  const setupAttempt = await request(appEnv.base, "/api/admin/setup", { method: "POST", body: { password: "brand-new-pass" }, csrf: true });
  assert.equal(setupAttempt.status, 409);
  assert.equal(setupAttempt.json.code, "already_configured");
  const bookings = await getJson(appEnv.base, "/api/admin/bookings", { cookie: envLogin.cookie });
  assert.equal(bookings.status, 200);
  await appEnv.close();

  const appNull = await listen(t, { ...(await makeTemp(t)), adminPassword: null });
  const nullSession = await getJson(appNull.base, "/api/admin/session");
  assert.deepEqual(nullSession.json, { authenticated: false, needsSetup: true }, "Явный null игнорирует env-пароль");
  const nullLogin = await loginAdmin(appNull.base, envPw);
  assert.equal(nullLogin.res.status, 401);
});

test("logout: очищает cookie и инвалидирует сессию, требует CSRF", async (t) => {
  const { base } = await startApp(t);
  const cookie = await setupAdmin(base);

  const ok = await getJson(base, "/api/admin/bookings", { cookie });
  assert.equal(ok.status, 200);

  const noCsrf = await request(base, "/api/admin/logout", { method: "POST", cookie });
  assert.equal(noCsrf.status, 403);
  assert.deepEqual(noCsrf.json, { error: "Недопустимый запрос" });

  const logout = await request(base, "/api/admin/logout", { method: "POST", cookie, csrf: true });
  assert.equal(logout.status, 200);
  assert.deepEqual(logout.json, { ok: true });
  const clear = logout.headers.getSetCookie().find((c) => c.startsWith("barberpro_admin="));
  assert.ok(clear, "Ожидалась очистка cookie");
  assert.match(clear, /Max-Age=0/);
  assert.match(clear, /Path=\//);

  const after = await getJson(base, "/api/admin/bookings", { cookie });
  assert.equal(after.status, 401);
  const session = await getJson(base, "/api/admin/session", { cookie });
  assert.deepEqual(session.json, { authenticated: false, needsSetup: false });

  const anonLogout = await request(base, "/api/admin/logout", { method: "POST", csrf: true });
  assert.equal(anonLogout.status, 200);
  assert.deepEqual(anonLogout.json, { ok: true });
});

test("CSRF: все не-GET запросы к /api/admin/* без заголовка → 403", async (t) => {
  const { base } = await startApp(t);
  const cookie = await setupAdmin(base);
  const booking = await createBooking(base, { date: shopDate(2), time: "10:00" });
  assert.equal(booking.status, 201, booking.text);
  const id = booking.json.booking.id;
  const content = clone(seed);

  const cases = [
    ["/api/admin/setup", { password: "new-password-1" }],
    ["/api/admin/login", { password: "admin-pass-1234" }],
    ["/api/admin/logout", {}],
    ["/api/admin/content", { content }],
    ["/api/admin/upload", PNG_BYTES, "image/png"],
    ["/api/admin/bookings/" + id, { status: "confirmed" }],
    ["/api/admin/bookings/" + id, {}]
  ];
  const methods = ["POST", "POST", "POST", "PUT", "POST", "PATCH", "DELETE"];
  for (let i = 0; i < cases.length; i += 1) {
    const [path, body, type] = cases[i];
    const headers = type ? { "Content-Type": type } : {};
    const res = await request(base, path, { method: methods[i], body, cookie, headers });
    assert.equal(res.status, 403, `${methods[i]} ${path}`);
    assert.deepEqual(res.json, { error: "Недопустимый запрос" }, `${methods[i]} ${path}`);
  }
  const stillThere = await getJson(base, "/api/admin/bookings", { cookie });
  assert.equal(stillThere.json.bookings.length, 1);
  assert.equal(stillThere.json.bookings[0].status, "new");
});

test("без сессии защищённые админ-маршруты → 401", async (t) => {
  const { base } = await startApp(t);
  const content = clone(seed);
  const routes = [
    ["PUT", "/api/admin/content", { content }],
    ["POST", "/api/admin/upload", PNG_BYTES, "image/png"],
    ["GET", "/api/admin/bookings"],
    ["GET", "/api/admin/bookings.csv"],
    ["PATCH", "/api/admin/bookings/abc", { status: "done" }],
    ["DELETE", "/api/admin/bookings/abc"]
  ];
  for (const cookie of [undefined, "barberpro_admin=forged-token"]) {
    for (const [method, path, body, type] of routes) {
      const headers = type ? { "Content-Type": type } : {};
      const res = await request(base, path, { method, body, headers, cookie, csrf: method !== "GET" });
      assert.equal(res.status, 401, `${method} ${path} cookie=${cookie}`);
      assert.equal(typeof res.json.error, "string");
      assert.equal(res.headers.get("cache-control"), "no-store");
    }
  }
});

test("PUT content: обновляет версию/updatedAt, отбрасывает лишние поля, переживает перезапуск", async (t) => {
  const dirs = await makeTemp(t);
  const { base, close } = await listen(t, { ...dirs, adminPassword: null });
  const cookie = await setupAdmin(base);
  const current = (await getJson(base, "/api/content")).json;
  const next = clone(current);
  next.version = 999;
  next.updatedAt = "2000-01-01T00:00:00.000Z";
  next.unknownRoot = "drop me";
  next.shop.phone = "+7 922 000-00-00";
  next.shop.unknownNested = "drop me";
  next.hero.titleLine1 = "  Стрижём  ";
  next.services[0].injected = true;
  next.services[0].price = 900;
  next.gallery = next.gallery.slice(0, 3);
  next.reviews[0].extra = { x: 1 };
  next.booking.intro = "Новый текст";

  const put = await putContent(base, cookie, next, current.updatedAt);
  assert.equal(put.status, 200, put.text);
  const saved = put.json.content;
  assert.equal(saved.version, current.version + 1);
  assert.ok(!Number.isNaN(Date.parse(saved.updatedAt)));
  assert.ok(Date.parse(saved.updatedAt) > Date.parse(current.updatedAt));
  assert.equal(saved.shop.phone, "+7 922 000-00-00");
  assert.equal(saved.hero.titleLine1, "Стрижём");
  assert.equal(saved.services[0].price, 900);
  assert.equal(saved.gallery.length, 3);
  assert.equal(saved.booking.intro, "Новый текст");
  assert.equal("unknownRoot" in saved, false);
  assert.equal("unknownNested" in saved.shop, false);
  assert.equal("injected" in saved.services[0], false);
  assert.equal("extra" in saved.reviews[0], false);

  const fetched = await getJson(base, "/api/content");
  assert.deepEqual(fetched.json, saved);

  await close();
  const restarted = await listen(t, { ...dirs, adminPassword: null });
  const afterRestart = await getJson(restarted.base, "/api/content");
  assert.deepEqual(afterRestart.json, saved);
  const login = await loginAdmin(restarted.base, "admin-pass-1234");
  assert.equal(login.res.status, 200);
  const stillWorks = await putContent(restarted.base, login.cookie, clone(afterRestart.json), afterRestart.json.updatedAt);
  assert.equal(stillWorks.status, 200, stillWorks.text);
  assert.equal(stillWorks.json.content.version, current.version + 2);
});

test("PUT content: конфликт expectedUpdatedAt → 409 code conflict с текущим контентом", async (t) => {
  const { base } = await startApp(t);
  const cookie = await setupAdmin(base);
  const initial = (await getJson(base, "/api/content")).json;
  const edited = clone(initial);
  edited.shop.city = "Сургут";
  const first = await putContent(base, cookie, edited, initial.updatedAt);
  assert.equal(first.status, 200, first.text);
  const v2 = first.json.content;

  const stale = clone(v2);
  stale.shop.city = "Тюмень";
  const conflict = await putContent(base, cookie, stale, initial.updatedAt);
  assert.equal(conflict.status, 409);
  assert.equal(conflict.json.code, "conflict");
  assert.equal(typeof conflict.json.error, "string");
  assert.equal(conflict.json.content.version, v2.version);
  assert.equal(conflict.json.content.shop.city, "Сургут");
  assert.equal(conflict.json.content.updatedAt, v2.updatedAt);

  const unchanged = await getJson(base, "/api/content");
  assert.equal(unchanged.json.version, v2.version);

  const noExpected = clone(v2);
  noExpected.shop.city = "Тюмень";
  const second = await putContent(base, cookie, noExpected);
  assert.equal(second.status, 200, second.text);
  assert.equal(second.json.content.version, v2.version + 1);
  assert.equal(second.json.content.shop.city, "Тюмень");

  const goodExpected = clone(second.json.content);
  goodExpected.shop.city = "Нефтеюганск";
  const third = await putContent(base, cookie, goodExpected, second.json.content.updatedAt);
  assert.equal(third.status, 200, third.text);
  assert.equal(third.json.content.version, v2.version + 2);
});

test("PUT content: ошибки валидации → 422 с путями полей, версия не меняется", async (t) => {
  const { base } = await startApp(t);
  const cookie = await setupAdmin(base);
  const baseContent = (await getJson(base, "/api/content")).json;

  const cases = [
    ["price > 100000", (c) => { c.services[0].price = 100001; }, "services.0.price"],
    ["price < 0", (c) => { c.services[0].price = -1; }, "services.0.price"],
    ["price не int", (c) => { c.services[0].price = 800.5; }, "services.0.price"],
    ["duration < 10", (c) => { c.services[0].duration = 9; }, "services.0.duration"],
    ["duration > 240", (c) => { c.services[0].duration = 241; }, "services.0.duration"],
    ["id услуги не по шаблону", (c) => { c.services[0].id = "Bad_ID"; }, "services.0.id"],
    ["дубликат id услуги", (c) => { c.services[1].id = c.services[0].id; }, "services.1.id"],
    ["bad https URL", (c) => { c.shop.twoGisUrl = "http://2gis.ru/x"; }, "shop.twoGisUrl"],
    ["не URL", (c) => { c.shop.directionsUrl = "not a url"; }, "shop.directionsUrl"],
    ["bad gallery src", (c) => { c.gallery[0].src = "javascript:alert(1)"; }, "gallery.0.src"],
    ["traversal в gallery src", (c) => { c.gallery[0].src = "assets/images/../secret.jpg"; }, "gallery.0.src"],
    ["bad gallery webp", (c) => { c.gallery[0].webp = "/uploads/../x.webp"; }, "gallery.0.webp"],
    ["bad layout", (c) => { c.gallery[0].layout = "huge"; }, "gallery.0.layout"],
    ["rating > 5", (c) => { c.shop.rating = 6; }, "shop.rating"],
    ["featuredPrice < 0", (c) => { c.hero.featuredPrice = -1; }, "hero.featuredPrice"],
    ["slotStepMinutes", (c) => { c.booking.slotStepMinutes = 45; }, "booking.slotStepMinutes"],
    ["maxDaysAhead", (c) => { c.booking.maxDaysAhead = 61; }, "booking.maxDaysAhead"],
    ["opensAt", (c) => { c.shop.opensAt = "25:00"; }, "shop.opensAt"],
    ["closesAt <= opensAt", (c) => { c.shop.closesAt = "09:00"; }, "shop.closesAt"],
    ["нет активных услуг при включённой записи", (c) => { c.services.forEach((s) => { s.active = false; }); }, "services"],
    ["> 50 услуг", (c) => { c.services = Array.from({ length: 51 }, (_, i) => ({ ...c.services[0], id: `s-${i}` })); }, "services"],
    ["> 24 фото", (c) => { c.gallery = Array.from({ length: 25 }, (_, i) => ({ ...c.gallery[0], id: `g-${i}` })); }, "gallery"],
    ["> 30 отзывов", (c) => { c.reviews = Array.from({ length: 31 }, (_, i) => ({ ...c.reviews[0], id: `r-${i}` })); }, "reviews"],
    ["пустое имя услуги", (c) => { c.services[0].name = "   "; }, "services.0.name"],
    ["нет shop", (c) => { delete c.shop; }, "shop"]
  ];

  for (const [label, mutate, field] of cases) {
    const content = clone(baseContent);
    mutate(content);
    const res = await putContent(base, cookie, content, baseContent.updatedAt);
    assert.equal(res.status, 422, `${label}: ${res.status} ${res.text}`);
    assert.equal(res.json.error, "Проверьте данные", label);
    assert.equal(typeof res.json.fields, "object", label);
    assert.equal(typeof res.json.fields[field], "string", `${label}: нет ошибки ${field}, есть ${Object.keys(res.json.fields)}`);
  }

  const missing = await request(base, "/api/admin/content", { method: "PUT", body: {}, cookie, csrf: true });
  assert.equal(missing.status, 422);
  assert.equal(typeof missing.json.fields.content, "string");
  const wrongType = await request(base, "/api/admin/content", { method: "PUT", body: { content: [] }, cookie, csrf: true });
  assert.equal(wrongType.status, 422);

  const after = await getJson(base, "/api/content");
  assert.equal(after.json.version, baseContent.version, "Неудачные PUT не меняют версию");
  assert.equal(after.json.updatedAt, baseContent.updatedAt);
});

test("PUT content: все услуги неактивны при выключенной записи допустимо", async (t) => {
  const { base } = await startApp(t);
  const cookie = await setupAdmin(base);
  const current = (await getJson(base, "/api/content")).json;
  const content = clone(current);
  content.booking.enabled = false;
  content.services.forEach((s) => { s.active = false; });
  const res = await putContent(base, cookie, content, current.updatedAt);
  assert.equal(res.status, 200, res.text);
});

test("PUT content: битый JSON → 400, тело > 1 МБ → 413, сервер жив", async (t) => {
  const { base } = await startApp(t);
  const cookie = await setupAdmin(base);
  const broken = await request(base, "/api/admin/content", {
    method: "PUT", body: "{\"content\":", headers: { "Content-Type": "application/json" }, cookie, csrf: true
  });
  assert.equal(broken.status, 400);
  assert.equal(typeof broken.json.error, "string");

  const current = (await getJson(base, "/api/content")).json;
  const huge = clone(current);
  huge.hero.lede = "а".repeat(1024 * 1024 + 100);
  const oversized = await putContent(base, cookie, huge, current.updatedAt);
  assert.equal(oversized.status, 413);
  assert.equal(typeof oversized.json.error, "string");
  assert.equal(oversized.headers.get("cache-control"), "no-store");

  const health = await getJson(base, "/api/health");
  assert.equal(health.status, 200);
});

test("upload: PNG/JPEG/WebP сохраняются со случайным именем и отдаются из /uploads", async (t) => {
  const { base, uploadsDir } = await startApp(t);
  const cookie = await setupAdmin(base);
  const files = [
    [PNG_BYTES, "image/png", "png", ".png"],
    [JPEG_BYTES, "image/jpeg", "jpg", ".jpg"],
    [WEBP_BYTES, "image/webp", "webp", ".webp"]
  ];
  const urls = [];
  for (const [bytes, type, , ext] of files) {
    const res = await request(base, "/api/admin/upload", {
      method: "POST", body: bytes, cookie, csrf: true, headers: { "Content-Type": type }
    });
    assert.equal(res.status, 201, `${type}: ${res.text}`);
    assert.equal(res.json.type, type);
    assert.equal(res.json.bytes, bytes.length);
    assert.match(res.json.url, new RegExp(`^/uploads/[a-f0-9]{16,}${ext.replace(".", "\\.")}$`));
    const file = res.json.url.slice("/uploads/".length);
    assert.ok(existsSync(join(uploadsDir, file)), "Файл должен быть в UPLOADS_DIR");
    const served = await fetch(base + res.json.url);
    assert.equal(served.status, 200);
    assert.equal(served.headers.get("content-type"), type);
    assert.match(served.headers.get("cache-control"), /max-age=\d+/);
    assert.equal(served.headers.get("x-content-type-options"), "nosniff");
    const servedBytes = Buffer.from(await served.arrayBuffer());
    assert.deepEqual(servedBytes, bytes);
    urls.push(res.json.url);
  }
  assert.equal(new Set(urls).size, 3);

  const again = await request(base, "/api/admin/upload", {
    method: "POST", body: PNG_BYTES, cookie, csrf: true, headers: { "Content-Type": "image/png" }
  });
  assert.equal(again.status, 201);
  assert.notEqual(again.json.url, urls[0], "Имена файлов случайные");

  const current = (await getJson(base, "/api/content")).json;
  const content = clone(current);
  content.gallery.push({
    id: "uploaded-1", src: again.json.url, alt: "Новое фото", caption: "Фото",
    lightboxCaption: "Новое фото", layout: "normal", width: 1, height: 1
  });
  const put = await putContent(base, cookie, content, current.updatedAt);
  assert.equal(put.status, 200, put.text);
  assert.equal(put.json.content.gallery.at(-1).src, again.json.url);
});

test("upload: чужой Content-Type, несовпадение сигнатуры, не-изображение → 415", async (t) => {
  const { base, uploadsDir } = await startApp(t);
  const cookie = await setupAdmin(base);
  const cases = [
    [PNG_BYTES, "text/plain"],
    [PNG_BYTES, "image/gif"],
    [PNG_BYTES, "application/octet-stream"],
    [JPEG_BYTES, "image/png"],
    [PNG_BYTES, "image/jpeg"],
    [WEBP_BYTES, "image/png"],
    [Buffer.from("hello, not an image"), "image/png"],
    [Buffer.from([0x89, 0x50, 0x4e, 0x47]), "image/png"],
    [Buffer.from("RIFF\x10\x00\x00\x00WAVE"), "image/webp"],
    [Buffer.alloc(0), "image/png"]
  ];
  for (const [bytes, type] of cases) {
    const res = await request(base, "/api/admin/upload", {
      method: "POST", body: bytes, cookie, csrf: true, headers: { "Content-Type": type }
    });
    assert.equal(res.status, 415, `${type} / ${bytes.length} байт: ${res.text}`);
    assert.equal(typeof res.json.error, "string");
  }
  assert.equal(existsSync(uploadsDir) ? readdirSync(uploadsDir).length : 0, 0, "Мусор не сохраняется");
});

test("upload: тело > 5 МБ → 413, ровно 5 МБ принимается, сервер жив", async (t) => {
  const { base } = await startApp(t);
  const cookie = await setupAdmin(base);
  const limit = 5 * 1024 * 1024;
  const tooBig = Buffer.alloc(limit + 1);
  PNG_BYTES.copy(tooBig);
  const res = await request(base, "/api/admin/upload", {
    method: "POST", body: tooBig, cookie, csrf: true, headers: { "Content-Type": "image/png" }
  });
  assert.equal(res.status, 413);
  assert.equal(typeof res.json.error, "string");
  assert.equal(res.headers.get("cache-control"), "no-store");

  const health = await getJson(base, "/api/health");
  assert.equal(health.status, 200);

  const exact = Buffer.alloc(limit);
  PNG_BYTES.copy(exact);
  const ok = await request(base, "/api/admin/upload", {
    method: "POST", body: exact, cookie, csrf: true, headers: { "Content-Type": "image/png" }
  });
  assert.equal(ok.status, 201, ok.text);
  assert.equal(ok.json.bytes, limit);
});

test("PATCH/DELETE заявок: статус, заметка, валидация, 404, удаление", async (t) => {
  const { base } = await startApp(t);
  const cookie = await setupAdmin(base);
  const date = shopDate(9);
  const created = await createBooking(base, { date, time: "10:00" });
  assert.equal(created.status, 201, created.text);
  const id = created.json.booking.id;

  const listBefore = await getJson(base, "/api/admin/bookings", { cookie });
  const stored = listBefore.json.bookings[0];
  assert.equal(stored.adminNote, "");
  assert.equal(stored.number, 101);
  assert.ok(!Number.isNaN(Date.parse(stored.updatedAt)));

  const patchStatus = await request(base, `/api/admin/bookings/${id}`, {
    method: "PATCH", body: { status: "confirmed" }, cookie, csrf: true
  });
  assert.equal(patchStatus.status, 200, patchStatus.text);
  assert.equal(patchStatus.json.booking.status, "confirmed");
  assert.equal(patchStatus.json.booking.adminNote, "");
  assert.equal(patchStatus.json.booking.id, id);
  assert.ok(Date.parse(patchStatus.json.booking.updatedAt) >= Date.parse(stored.updatedAt));

  const patchNote = await request(base, `/api/admin/bookings/${id}`, {
    method: "PATCH", body: { adminNote: "  Позвонил, подтвердил  " }, cookie, csrf: true
  });
  assert.equal(patchNote.status, 200, patchNote.text);
  assert.equal(patchNote.json.booking.adminNote, "Позвонил, подтвердил");
  assert.equal(patchNote.json.booking.status, "confirmed");

  for (const status of ["new", "confirmed", "done", "cancelled"]) {
    const res = await request(base, `/api/admin/bookings/${id}`, {
      method: "PATCH", body: { status }, cookie, csrf: true
    });
    assert.equal(res.status, 200, status);
    assert.equal(res.json.booking.status, status);
  }

  const badStatus = await request(base, `/api/admin/bookings/${id}`, {
    method: "PATCH", body: { status: "archived" }, cookie, csrf: true
  });
  assert.equal(badStatus.status, 422);
  assert.equal(typeof badStatus.json.fields.status, "string");

  const longNote = await request(base, `/api/admin/bookings/${id}`, {
    method: "PATCH", body: { adminNote: "x".repeat(1001) }, cookie, csrf: true
  });
  assert.equal(longNote.status, 422);
  assert.equal(typeof longNote.json.fields.adminNote, "string");

  const badNote = await request(base, `/api/admin/bookings/${id}`, {
    method: "PATCH", body: { adminNote: 42 }, cookie, csrf: true
  });
  assert.equal(badNote.status, 422);

  const serialized = await getJson(base, "/api/admin/bookings", { cookie });
  assert.equal(serialized.json.bookings[0].status, "cancelled");
  assert.equal(serialized.json.bookings[0].adminNote, "Позвонил, подтвердил");

  const missingPatch = await request(base, "/api/admin/bookings/does-not-exist", {
    method: "PATCH", body: { status: "done" }, cookie, csrf: true
  });
  assert.equal(missingPatch.status, 404);
  assert.equal(typeof missingPatch.json.error, "string");

  const missingDelete = await request(base, "/api/admin/bookings/does-not-exist", {
    method: "DELETE", cookie, csrf: true
  });
  assert.equal(missingDelete.status, 404);

  const del = await request(base, `/api/admin/bookings/${id}`, { method: "DELETE", cookie, csrf: true });
  assert.equal(del.status, 200);
  assert.deepEqual(del.json, { ok: true });
  const empty = await getJson(base, "/api/admin/bookings", { cookie });
  assert.deepEqual(empty.json.bookings, []);
  const delAgain = await request(base, `/api/admin/bookings/${id}`, { method: "DELETE", cookie, csrf: true });
  assert.equal(delAgain.status, 404);
});

test("GET /api/admin/bookings: сортировка по createdAt desc", async (t) => {
  const { base } = await startApp(t);
  const cookie = await setupAdmin(base);
  const date = shopDate(10);
  const numbers = [];
  for (let i = 0; i < 3; i += 1) {
    const res = await createBooking(base, { date, time: `${10 + i}:00`, name: `Клиент ${i}` });
    assert.equal(res.status, 201, res.text);
    numbers.push(res.json.booking.number);
    await new Promise((r) => setTimeout(r, 8));
  }
  const list = await getJson(base, "/api/admin/bookings", { cookie });
  assert.equal(list.status, 200);
  assert.deepEqual(list.json.bookings.map((b) => b.number), [numbers[2], numbers[1], numbers[0]]);
  const times = list.json.bookings.map((b) => Date.parse(b.createdAt));
  assert.ok(times[0] >= times[1] && times[1] >= times[2]);
});

test("GET /api/admin/bookings.csv: BOM, ;, заголовок, статусы, защита формул и кавычек", async (t) => {
  const { base } = await startApp(t);
  const cookie = await setupAdmin(base);
  const date = shopDate(11);

  const first = await createBooking(base, {
    date, time: "10:00", name: "=HYPERLINK(\"http://evil\")", comment: "+7999; =1+1"
  });
  assert.equal(first.status, 201, first.text);
  const second = await createBooking(base, { date, time: "11:00", name: "@user", comment: "-5; привет" });
  assert.equal(second.status, 201, second.text);
  const third = await createBooking(base, { date, time: "12:00", name: "Обычный Клиент", comment: "Без формулы" });
  assert.equal(third.status, 201, third.text);

  await request(base, `/api/admin/bookings/${first.json.booking.id}`, {
    method: "PATCH", body: { status: "confirmed", adminNote: "-опасно; \"цитата\"" }, cookie, csrf: true
  });
  await request(base, `/api/admin/bookings/${second.json.booking.id}`, {
    method: "PATCH", body: { status: "done" }, cookie, csrf: true
  });
  await request(base, `/api/admin/bookings/${third.json.booking.id}`, {
    method: "PATCH", body: { status: "cancelled" }, cookie, csrf: true
  });

  const res = await fetch(base + "/api/admin/bookings.csv", { headers: { Cookie: cookie } });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "text/csv; charset=utf-8");
  assert.equal(res.headers.get("content-disposition"), "attachment; filename=\"barberpro-bookings.csv\"");
  assert.equal(res.headers.get("cache-control"), "no-store");
  const buf = Buffer.from(await res.arrayBuffer());
  assert.deepEqual([buf[0], buf[1], buf[2]], [0xef, 0xbb, 0xbf], "CSV должен начинаться с UTF-8 BOM");
  const csv = buf.subarray(3).toString("utf8");
  const lines = csv.split("\r\n").filter(Boolean);
  assert.equal(lines[0], "Номер;Создана;Статус;Дата;Время;Клиент;Телефон;Услуга;Цена;Комментарий;Заметка администратора");
  assert.equal(lines.length, 4, "Заголовок + 3 заявки");
  assert.ok(csv.endsWith("\r\n"), "Строки завершаются CRLF");

  const lineConfirmed = lines.find((line) => line.includes("'=HYPERLINK"));
  assert.ok(lineConfirmed, "Строка с экранированной формулой");
  assert.ok(lineConfirmed.includes("\"'=HYPERLINK(\"\"http://evil\"\")\""), "Кавычки удвоены, формула обезврежена");
  assert.ok(lineConfirmed.includes("'+7 (922) 999-90-44"), "Телефон с + защищён от формул");
  assert.ok(lineConfirmed.includes("\"'+7999; =1+1\""), "Точка с запятой и формула в комментарии");
  assert.ok(lineConfirmed.includes("\"'-опасно; \"\"цитата\"\"\""), "Заметка администратора экранирована");
  assert.ok(lineConfirmed.includes(";Подтверждена;"), "Русский статус");
  assert.ok(lineConfirmed.includes(";Мужская стрижка;800;"));

  const lineDone = lines.find((line) => line.includes("'@user"));
  assert.ok(lineDone, "@-формула обезврежена");
  assert.ok(lineDone.includes(";Выполнена;"));
  assert.ok(lineDone.includes("\"'-5; привет\""));

  const lineCancelled = lines.find((line) => line.includes("Обычный Клиент"));
  assert.ok(lineCancelled.includes(";Отменена;"));
  assert.ok(lineCancelled.includes(";Без формулы;"));
  assert.ok(!lineCancelled.includes("'Обычный"), "Обычные ячейки без префикса");
});

test("статика: белый список, типы, кеш, HEAD, заголовки безопасности", async (t) => {
  const { base } = await startApp(t);
  const index = await fetch(base + "/");
  assert.equal(index.status, 200);
  assert.match(index.headers.get("content-type"), /^text\/html; charset=utf-8$/i);
  assert.equal(index.headers.get("cache-control"), "no-cache");
  assert.equal(index.headers.get("x-content-type-options"), "nosniff");
  assert.equal(index.headers.get("x-frame-options"), "SAMEORIGIN");
  assert.equal(index.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
  assert.ok(index.headers.get("permissions-policy"));
  assert.equal(index.headers.get("content-security-policy"), SECURITY_CSP);
  const html = await index.text();
  assert.ok(html.includes("БарберПро"));

  const head = await fetch(base + "/", { method: "HEAD" });
  assert.equal(head.status, 200);
  assert.ok(Number(head.headers.get("content-length")) > 0);
  assert.equal((await head.arrayBuffer()).byteLength, 0);

  const css = await fetch(base + "/assets/styles.css");
  assert.equal(css.status, 200);
  assert.match(css.headers.get("content-type"), /^text\/css; charset=utf-8$/i);
  assert.equal(css.headers.get("cache-control"), "no-cache");

  const js = await fetch(base + "/assets/app.js");
  assert.equal(js.status, 200);
  assert.match(js.headers.get("content-type"), /^text\/javascript; charset=utf-8$/i);
  assert.equal(js.headers.get("cache-control"), "no-cache");

  const favicon = await fetch(base + "/favicon.svg");
  assert.equal(favicon.status, 200);
  assert.equal(favicon.headers.get("content-type"), "image/svg+xml");
  assert.match(favicon.headers.get("cache-control"), /max-age=\d+/);

  const robots = await fetch(base + "/robots.txt");
  assert.equal(robots.status, 200);
  assert.match(robots.headers.get("content-type"), /^text\/plain; charset=utf-8$/i);

  const webp = await fetch(base + "/assets/images/fade.webp");
  assert.equal(webp.status, 200);
  assert.equal(webp.headers.get("content-type"), "image/webp");
  assert.match(webp.headers.get("cache-control"), /max-age=\d+/);

  const font = await fetch(base + "/assets/fonts/golos-latin.woff2");
  assert.equal(font.status, 200);
  assert.equal(font.headers.get("content-type"), "font/woff2");
  assert.match(font.headers.get("cache-control"), /max-age=\d+/);

  const privacy = await fetch(base + "/privacy.html");
  assert.ok([200, 404].includes(privacy.status), "privacy.html может ещё не существовать");

  const adminRedirect = await fetch(base + "/admin", { redirect: "manual" });
  assert.ok([301, 302, 307, 308].includes(adminRedirect.status));
  assert.equal(adminRedirect.headers.get("location"), "/admin/");
  assert.equal(adminRedirect.headers.get("x-content-type-options"), "nosniff");

  const adminIndex = await fetch(base + "/admin/");
  assert.ok([200, 404].includes(adminIndex.status), "admin/ может ещё не существовать");
  if (adminIndex.status === 200) {
    assert.match(adminIndex.headers.get("content-type"), /^text\/html; charset=utf-8$/i);
    assert.equal(adminIndex.headers.get("cache-control"), "no-cache");
  }
});

test("статика: приватные файлы и path traversal закрыты (включая URL-encode)", async (t) => {
  const { base } = await startApp(t);
  const url = new URL(base);
  const raw = (path, method = "GET") => new Promise((resolveRaw, rejectRaw) => {
    httpRequest({ hostname: url.hostname, port: url.port, path, method }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => resolveRaw({ status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString("utf8") }));
    }).on("error", rejectRaw).end();
  });

  const denied = [
    "/data/content.json",
    "/.data/content.json",
    "/scripts/serve.mjs",
    "/scripts/server/util.mjs",
    "/tests/api.test.mjs",
    "/package.json",
    "/.env",
    "/.git/config",
    "/README.md",
    "/docs/superpowers/specs/2026-12-17-admin-panel-design.md"
  ];
  for (const path of denied) {
    const res = await raw(path);
    assert.equal(res.status, 404, `Должен быть закрыт: ${path} (${res.status})`);
    assert.equal(res.headers["x-content-type-options"], "nosniff");
    assert.equal(res.headers["content-security-policy"], SECURITY_CSP);
  }

  const traversal = [
    "/uploads/../.env",
    "/uploads/../../package.json",
    "/%2e%2e/package.json",
    "/assets/%2e%2e/package.json",
    "/assets/..%2f..%2fpackage.json",
    "/uploads/%2e%2e/.env",
    "/uploads/%2e%2e%2f.env",
    "/uploads/..%5c.env",
    "/uploads/%252e%252e/.env",
    "/data%2fcontent.json",
    "/%00",
    "/assets/%00styles.css"
  ];
  for (const path of traversal) {
    const res = await raw(path);
    assert.ok([403, 404].includes(res.status), `Traversal должен блокироваться: ${path} → ${res.status}`);
    assert.ok(!res.text.includes("\"scripts\""), "Содержимое приватных файлов не утекает");
  }

  const headDenied = await raw("/data/content.json", "HEAD");
  assert.equal(headDenied.status, 404);
});

test("битый JSON в DATA_DIR → 500 JSON без падения сервера", async (t) => {
  const { base, dataDir } = await startApp(t);
  const cookie = await setupAdmin(base);

  await writeFile(join(dataDir, "content.json"), "{ сломано", "utf8");
  const content = await getJson(base, "/api/content");
  assert.equal(content.status, 500);
  assert.equal(typeof content.json.error, "string");
  assert.equal(content.headers.get("cache-control"), "no-store");
  const avail = await getJson(base, `/api/availability?date=${shopDate(2)}&serviceId=men-haircut`);
  assert.equal(avail.status, 500);
  const put = await putContent(base, cookie, clone(seed), seed.updatedAt);
  assert.equal(put.status, 500);
  assert.equal((await getJson(base, "/api/health")).status, 200);

  await writeFile(join(dataDir, "bookings.json"), "не json", "utf8");
  const list = await getJson(base, "/api/admin/bookings", { cookie });
  assert.equal(list.status, 500);
  assert.equal(typeof list.json.error, "string");
  const booking = await createBooking(base, { date: shopDate(2), time: "10:00" });
  assert.equal(booking.status, 500);
  assert.equal((await getJson(base, "/api/health")).status, 200);
});

test("API: неизвестные маршруты → JSON 404, неверные методы → 405 с Allow", async (t) => {
  const { base } = await startApp(t);
  const cookie = await setupAdmin(base);

  for (const path of ["/api/unknown", "/api/admin/unknown", "/api/", "/api"]) {
    const res = await getJson(base, path, { cookie });
    assert.equal(res.status, 404, path);
    assert.match(res.headers.get("content-type"), /application\/json/);
    assert.equal(res.headers.get("cache-control"), "no-store");
    assert.equal(typeof res.json.error, "string");
  }

  const cases = [
    ["POST", "/api/health", null, {}, "GET"],
    ["DELETE", "/api/content", null, {}, "GET"],
    ["GET", "/api/bookings", null, {}, "POST"],
    ["POST", "/api/availability", null, {}, "GET"],
    ["GET", "/api/admin/login", null, {}, "POST"],
    ["GET", "/api/admin/setup", null, {}, "POST"],
    ["PUT", "/api/admin/session", {}, true, "GET"],
    ["POST", "/api/admin/content", {}, true, "PUT"],
    ["POST", "/api/admin/bookings", {}, true, "GET"],
    ["PUT", "/api/admin/bookings.csv", null, true, "GET"],
    ["POST", "/api/admin/bookings/some-id", {}, true, "PATCH"]
  ];
  for (const [method, path, body, extra, expectedAllow] of cases) {
    const authenticated = extra === true;
    const res = await request(base, path, { method, body: body ?? undefined, cookie: authenticated ? cookie : undefined, csrf: method !== "GET" });
    assert.equal(res.status, 405, `${method} ${path} → ${res.status}`);
    const allow = res.headers.get("allow") || "";
    assert.ok(allow.split(",").map((s) => s.trim()).includes(expectedAllow), `${method} ${path}: Allow=${allow}`);
    assert.equal(res.headers.get("cache-control"), "no-store");
    assert.equal(typeof res.json.error, "string");
  }

  const staticPost = await fetch(base + "/index.html", { method: "POST" });
  assert.equal(staticPost.status, 405);
  assert.match(staticPost.headers.get("allow") || "", /GET/);
});


