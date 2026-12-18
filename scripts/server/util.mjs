export const CSP =
  "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; frame-src https://www.openstreetmap.org; connect-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'";

export class HttpError extends Error {
  constructor(status, payload, headers) {
    super(payload && payload.error ? payload.error : "Ошибка запроса");
    this.status = status;
    this.payload = payload;
    this.headers = headers || null;
  }
}

export function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function applySecurityHeaders(res) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()");
  res.setHeader("Content-Security-Policy", CSP);
}

export function sendJson(req, res, status, payload, extraHeaders) {
  if (res.writableEnded || res.destroyed) return;
  let body;
  try {
    body = Buffer.from(JSON.stringify(payload), "utf8");
  } catch {
    status = 500;
    body = Buffer.from(JSON.stringify({ error: "Внутренняя ошибка сервера" }), "utf8");
  }
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  if (extraHeaders) {
    for (const [name, value] of Object.entries(extraHeaders)) res.setHeader(name, value);
  }
  res.setHeader("Content-Length", String(body.length));
  if (req && req.method === "HEAD") res.end();
  else res.end(body);
}

export function sendText(req, res, status, text, { contentType = "text/plain; charset=utf-8", cacheControl = "no-store", headers } = {}) {
  if (res.writableEnded || res.destroyed) return;
  const body = Buffer.from(text, "utf8");
  res.statusCode = status;
  res.setHeader("Content-Type", contentType);
  res.setHeader("Cache-Control", cacheControl);
  if (headers) {
    for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
  }
  res.setHeader("Content-Length", String(body.length));
  if (req && req.method === "HEAD") res.end();
  else res.end(body);
}

export function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const hardLimit = limit * 8;
    const declared = Number(req.headers["content-length"]);
    if (Number.isFinite(declared) && declared > hardLimit) {
      req.resume();
      reject(new HttpError(413, { error: "Слишком большой запрос" }, { Connection: "close" }));
      return;
    }

    let chunks = [];
    let buffered = 0;
    let observed = 0;
    let tooLarge = false;
    let settled = false;

    const cleanup = () => {
      req.off("data", onData);
      req.off("end", onEnd);
      req.off("error", onError);
      req.off("aborted", onAborted);
      req.off("close", onClose);
    };
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      cleanup();
      fn(value);
    };
    const onData = (chunk) => {
      if (settled) return;
      observed += chunk.length;
      if (observed > hardLimit) {
        chunks = [];
        buffered = 0;
        req.destroy();
        finish(reject, new HttpError(413, { error: "Слишком большой запрос" }));
        return;
      }
      if (tooLarge) return;
      buffered += chunk.length;
      if (buffered > limit) {
        tooLarge = true;
        chunks = [];
        buffered = 0;
        return;
      }
      chunks.push(chunk);
    };
    const onEnd = () => {
      if (tooLarge) finish(reject, new HttpError(413, { error: "Слишком большой запрос" }));
      else finish(resolve, Buffer.concat(chunks, buffered));
    };
    const onError = () => finish(reject, new HttpError(400, { error: "Не удалось прочитать запрос" }));
    const onAborted = () => finish(reject, new HttpError(400, { error: "Запрос прерван" }));
    const onClose = () => {
      if (!req.complete) finish(reject, new HttpError(400, { error: "Запрос прерван" }));
    };

    req.on("data", onData);
    req.on("end", onEnd);
    req.on("error", onError);
    req.on("aborted", onAborted);
    req.on("close", onClose);
  });
}

export async function readJsonBody(req, limit) {
  const buffer = await readBody(req, limit);
  if (buffer.length === 0) throw new HttpError(400, { error: "Пустое тело запроса" });
  let text = buffer.toString("utf8");
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new HttpError(400, { error: "Некорректный JSON" });
  }
  if (!isPlainObject(parsed)) throw new HttpError(400, { error: "Ожидается JSON-объект" });
  return parsed;
}

export function parseCookies(header) {
  const map = new Map();
  if (typeof header !== "string" || header.length === 0) return map;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    const name = part.slice(0, index).trim();
    if (!name || map.has(name)) continue;
    let value = part.slice(index + 1).trim();
    if (value.startsWith('"') && value.endsWith('"') && value.length >= 2) value = value.slice(1, -1);
    try {
      value = decodeURIComponent(value);
    } catch {
      // оставляем как есть
    }
    map.set(name, value);
  }
  return map;
}

export function getCookie(header, name) {
  const value = parseCookies(header).get(name);
  return typeof value === "string" && value.length > 0 ? value : null;
}

export function getClientIp(req) {
  const address = req.socket && req.socket.remoteAddress;
  return typeof address === "string" && address.length > 0 ? address : "unknown";
}

export function isSecureRequest(req) {
  if (process.env.NODE_ENV === "production") return true;
  if (req.socket && req.socket.encrypted === true) return true;
  const forwarded = req.headers["x-forwarded-proto"];
  if (typeof forwarded === "string" && forwarded.split(",")[0].trim().toLowerCase() === "https") return true;
  return false;
}
