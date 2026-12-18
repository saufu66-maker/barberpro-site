import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { mkdir, rename, unlink, writeFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { isPlainObject } from "./util.mjs";
import { normalizeStoredBooking } from "./bookings.mjs";

function codedError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

export function createStore({ root, dataDir, uploadsDir }) {
  const seedFile = join(root, "data", "content.json");
  const contentFile = join(dataDir, "content.json");
  const bookingsFile = join(dataDir, "bookings.json");
  const authFile = join(dataDir, "auth.json");
  const queues = new Map();

  function queue(key, task) {
    const previous = queues.get(key) || Promise.resolve();
    const next = previous.catch(() => {}).then(task);
    queues.set(key, next);
    const clear = () => {
      if (queues.get(key) === next) queues.delete(key);
    };
    next.then(clear, clear);
    return next;
  }

  async function atomicWriteJson(file, value, mode) {
    const tmp = `${file}.${process.pid}.${Date.now()}.${randomBytes(6).toString("hex")}.tmp`;
    const text = `${JSON.stringify(value, null, 2)}\n`;
    try {
      await writeFile(tmp, text, { encoding: "utf8", mode: typeof mode === "number" ? mode : 0o600 });
      await rename(tmp, file);
    } catch (error) {
      try {
        await unlink(tmp);
      } catch {
        // временный файл мог не успеть создаться
      }
      throw error;
    }
  }

  function init() {
    mkdirSync(dataDir, { recursive: true });
    mkdirSync(uploadsDir, { recursive: true });
    if (!existsSync(contentFile) && existsSync(seedFile)) {
      const seed = readFileSync(seedFile, "utf8");
      const tmp = `${contentFile}.${process.pid}.${Date.now()}.seed.tmp`;
      try {
        writeFileSync(tmp, seed, "utf8");
        renameSync(tmp, contentFile);
      } catch (error) {
        try {
          unlinkSync(tmp);
        } catch {
          // ignore
        }
        throw error;
      }
    }
  }

  function readContent() {
    let raw;
    try {
      raw = readFileSync(contentFile, "utf8");
    } catch {
      throw codedError("CONTENT_UNAVAILABLE", "Файл контента недоступен");
    }
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw codedError("CONTENT_CORRUPT", "Файл контента повреждён");
    }
    if (!isPlainObject(parsed)) throw codedError("CONTENT_CORRUPT", "Файл контента повреждён");
    return parsed;
  }

  function withContentLock(task) {
    return queue("content", task);
  }

  async function writeContent(content) {
    await atomicWriteJson(contentFile, content);
  }

  function readBookings() {
    let raw;
    try {
      raw = readFileSync(bookingsFile, "utf8");
    } catch (error) {
      if (error && error.code === "ENOENT") return { nextNumber: 101, bookings: [] };
      throw codedError("BOOKINGS_UNAVAILABLE", "Файл заявок недоступен");
    }
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw codedError("BOOKINGS_CORRUPT", "Файл заявок повреждён");
    }
    if (!isPlainObject(parsed) || !Array.isArray(parsed.bookings)) {
      throw codedError("BOOKINGS_CORRUPT", "Файл заявок повреждён");
    }
    const bookings = parsed.bookings
      .filter((item) => isPlainObject(item) && typeof item.id === "string")
      .map((item) => normalizeStoredBooking(item));
    const nextNumber = Number.isInteger(parsed.nextNumber) && parsed.nextNumber >= 101 ? parsed.nextNumber : 101;
    return { nextNumber, bookings };
  }

  function withBookingsLock(task) {
    return queue("bookings", task);
  }

  async function writeBookings(state) {
    await atomicWriteJson(bookingsFile, { nextNumber: state.nextNumber, bookings: state.bookings });
  }

  function authExists() {
    return existsSync(authFile);
  }

  function readAuthRecord() {
    if (!existsSync(authFile)) return { exists: false, record: null, corrupt: false };
    let raw;
    try {
      raw = readFileSync(authFile, "utf8");
    } catch {
      return { exists: true, record: null, corrupt: true };
    }
    try {
      const parsed = JSON.parse(raw);
      if (
        !isPlainObject(parsed) ||
        typeof parsed.salt !== "string" ||
        typeof parsed.hash !== "string" ||
        !/^[0-9a-f]+$/i.test(parsed.salt) ||
        !/^[0-9a-f]+$/i.test(parsed.hash)
      ) {
        return { exists: true, record: null, corrupt: true };
      }
      return { exists: true, record: parsed, corrupt: false };
    } catch {
      return { exists: true, record: null, corrupt: true };
    }
  }

  function withAuthLock(task) {
    return queue("auth", task);
  }

  async function writeAuthRecord(record) {
    await atomicWriteJson(authFile, record, 0o600);
  }

  async function saveUpload(filename, buffer) {
    await mkdir(uploadsDir, { recursive: true });
    const file = join(uploadsDir, filename);
    const tmp = `${file}.${randomBytes(6).toString("hex")}.tmp`;
    try {
      await writeFile(tmp, buffer);
      await rename(tmp, file);
    } catch (error) {
      try {
        await unlink(tmp);
      } catch {
        // ignore
      }
      throw error;
    }
    return file;
  }

  init();

  return {
    contentFile,
    bookingsFile,
    authFile,
    readContent,
    withContentLock,
    writeContent,
    readBookings,
    withBookingsLock,
    writeBookings,
    authExists,
    readAuthRecord,
    withAuthLock,
    writeAuthRecord,
    saveUpload
  };
}
