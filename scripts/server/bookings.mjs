import {
  diffDays,
  formatHHMM,
  formatShopDateTime,
  generateSlotTimes,
  isValidDateString,
  shopDateOf,
  shopDateTimeUtcMs
} from "./content.mjs";

const STATUSES = ["new", "confirmed", "done", "cancelled"];
const STATUS_RU = {
  new: "Новая",
  confirmed: "Подтверждена",
  done: "Выполнена",
  cancelled: "Отменена"
};

function formatRussianPhone(tenDigits) {
  return `+7 (${tenDigits.slice(0, 3)}) ${tenDigits.slice(3, 6)}-${tenDigits.slice(6, 8)}-${tenDigits.slice(8, 10)}`;
}

export function normalizePhone(raw) {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (trimmed.length < 10 || trimmed.length > 40) return null;
  if (!/^\+?[\d\s()\-]+$/.test(trimmed)) return null;
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 15) return null;
  if (digits.length === 10 && digits[0] === "9") return formatRussianPhone(digits);
  if (digits.length === 11 && (digits[0] === "8" || digits[0] === "7")) {
    return formatRussianPhone(digits.slice(1));
  }
  return `+${digits}`;
}

export function validateBookingInput(body, content, nowMs = Date.now()) {
  const fields = {};
  const err = (path, message) => {
    if (!Object.prototype.hasOwnProperty.call(fields, path)) fields[path] = message;
  };

  let name = "";
  if (typeof body.name !== "string") {
    err("name", "Укажите имя");
  } else {
    name = body.name.replace(/\s+/g, " ").trim();
    const length = [...name].length;
    if (length < 2 || length > 60) err("name", "Имя должно быть от 2 до 60 символов");
  }

  const phone = normalizePhone(body.phone);
  if (!phone) err("phone", "Укажите телефон, например +7 (922) 999-90-44");

  let service = null;
  if (typeof body.serviceId !== "string" || body.serviceId.length === 0) {
    err("serviceId", "Выберите услугу");
  } else {
    const found = Array.isArray(content.services)
      ? content.services.find((item) => item && item.id === body.serviceId && item.active === true)
      : undefined;
    if (!found) err("serviceId", "Услуга недоступна");
    else service = found;
  }

  const date = typeof body.date === "string" ? body.date.trim() : "";
  const today = shopDateOf(nowMs);
  const maxDaysAhead = Number.isInteger(content.booking && content.booking.maxDaysAhead)
    ? content.booking.maxDaysAhead
    : 30;
  if (!isValidDateString(date)) {
    err("date", "Укажите корректную дату");
  } else {
    const offset = diffDays(today, date);
    if (offset < 0 || offset > maxDaysAhead) {
      err("date", `Дата должна быть в пределах ${maxDaysAhead} дней от сегодняшней`);
    }
  }

  const time = typeof body.time === "string" ? body.time.trim() : "";
  let slotMinutes = null;
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    err("time", "Выберите время из доступных слотов");
  } else if (service && isValidDateString(date) && !fields.date) {
    const slots = generateSlotTimes(content, service);
    const match = slots.find((minutes) => formatHHMM(minutes) === time);
    if (match === undefined) err("time", "Выберите время из доступных слотов");
    else slotMinutes = match;
  }

  let comment = "";
  if (body.comment !== undefined && body.comment !== null) {
    if (typeof body.comment !== "string") {
      err("comment", "Комментарий должен быть текстом");
    } else {
      comment = body.comment.trim();
      if (comment.length > 500) err("comment", "Комментарий не длиннее 500 символов");
    }
  }

  if (body.consent !== true) {
    err("consent", "Нужно согласие на обработку персональных данных");
  }

  if (Object.keys(fields).length === 0 && slotMinutes !== null) {
    if (shopDateTimeUtcMs(date, slotMinutes) < nowMs) {
      err("time", "Это время уже прошло. Выберите другое.");
    }
  }

  if (Object.keys(fields).length > 0) return { ok: false, fields };
  return {
    ok: true,
    value: {
      name,
      phone,
      service,
      serviceId: service.id,
      date,
      time,
      slotMinutes,
      comment
    }
  };
}

export function normalizeStoredBooking(booking) {
  return {
    id: typeof booking.id === "string" ? booking.id : "",
    number: Number.isInteger(booking.number) ? booking.number : 0,
    status: STATUSES.includes(booking.status) ? booking.status : "new",
    name: typeof booking.name === "string" ? booking.name : "",
    phone: typeof booking.phone === "string" ? booking.phone : "",
    serviceId: typeof booking.serviceId === "string" ? booking.serviceId : "",
    serviceName: typeof booking.serviceName === "string" ? booking.serviceName : "",
    price: typeof booking.price === "number" && Number.isFinite(booking.price) ? booking.price : 0,
    duration: typeof booking.duration === "number" && Number.isFinite(booking.duration) ? booking.duration : 0,
    date: typeof booking.date === "string" ? booking.date : "",
    time: typeof booking.time === "string" ? booking.time : "",
    comment: typeof booking.comment === "string" ? booking.comment : "",
    adminNote: typeof booking.adminNote === "string" ? booking.adminNote : "",
    createdAt: typeof booking.createdAt === "string" ? booking.createdAt : "",
    updatedAt: typeof booking.updatedAt === "string"
      ? booking.updatedAt
      : typeof booking.createdAt === "string"
        ? booking.createdAt
        : ""
  };
}

export function sortBookingsDesc(bookings) {
  return [...bookings].sort((a, b) => {
    const timeA = Date.parse(a.createdAt) || 0;
    const timeB = Date.parse(b.createdAt) || 0;
    if (timeB !== timeA) return timeB - timeA;
    return (Number(b.number) || 0) - (Number(a.number) || 0);
  });
}

export function csvCell(value) {
  let text = value === undefined || value === null ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  if (/[";\r\n]/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function buildBookingsCsv(bookings) {
  const header = [
    "Номер",
    "Создана",
    "Статус",
    "Дата",
    "Время",
    "Клиент",
    "Телефон",
    "Услуга",
    "Цена",
    "Комментарий",
    "Заметка администратора"
  ];
  const rows = [header.join(";")];
  for (const booking of bookings) {
    rows.push(
      [
        booking.number,
        formatShopDateTime(booking.createdAt),
        STATUS_RU[booking.status] || booking.status || "",
        booking.date,
        booking.time,
        booking.name,
        booking.phone,
        booking.serviceName,
        booking.price,
        booking.comment,
        booking.adminNote
      ]
        .map(csvCell)
        .join(";")
    );
  }
  return `\uFEFF${rows.join("\r\n")}\r\n`;
}
