import { isPlainObject } from "./util.mjs";

export const MAX_JSON_BYTES = 1024 * 1024;
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const SHOP_OFFSET_MINUTES = 5 * 60; // Asia/Yekaterinburg, UTC+5 без перехода на летнее время
const SHOP_OFFSET_MS = SHOP_OFFSET_MINUTES * 60 * 1000;

export function isValidDateString(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  if (year < 2000 || year > 2100) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function shopDateOf(nowMs = Date.now()) {
  return new Date(nowMs + SHOP_OFFSET_MS).toISOString().slice(0, 10);
}

export function addDays(dateString, days) {
  const [year, month, day] = dateString.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

export function diffDays(fromDate, toDate) {
  const [y1, m1, d1] = fromDate.split("-").map(Number);
  const [y2, m2, d2] = toDate.split("-").map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
}

export function shopDateTimeUtcMs(dateString, minutesOfDay) {
  const [year, month, day] = dateString.split("-").map(Number);
  return Date.UTC(year, month - 1, day, 0, 0, 0) - SHOP_OFFSET_MS + minutesOfDay * 60000;
}

export function formatShopDateTime(isoString) {
  const ms = Date.parse(isoString);
  if (Number.isNaN(ms)) return typeof isoString === "string" ? isoString : "";
  return new Date(ms + SHOP_OFFSET_MS).toISOString().slice(0, 16).replace("T", " ");
}

export function parseHHMM(value) {
  if (typeof value !== "string") return NaN;
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return NaN;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return NaN;
  return hours * 60 + minutes;
}

export function formatHHMM(minutes) {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

const HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const SERVICE_ID_RE = /^[a-z0-9][a-z0-9-]{0,40}$/;
const IMAGE_FILE_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,90}\.(?:jpe?g|png|webp)$/i;

function validateImagePath(value, path, err, label, { optional = false } = {}) {
  if (value === undefined || value === null || value === "") {
    if (!optional) err(path, `${label}: укажите путь к изображению`);
    return undefined;
  }
  if (typeof value !== "string") {
    err(path, `${label}: ожидается строка`);
    return undefined;
  }
  const trimmed = value.trim();
  const match = /^(assets\/images\/|\/uploads\/)([^/]+)$/.exec(trimmed);
  const fileName = match ? match[2] : "";
  if (!match || fileName.includes("..") || !IMAGE_FILE_RE.test(fileName)) {
    err(path, `${label}: допустимы только assets/images/<файл> или /uploads/<файл> (jpg, png, webp)`);
    return undefined;
  }
  return trimmed;
}

export function validateContent(input) {
  const fields = {};
  const err = (path, message) => {
    if (!Object.prototype.hasOwnProperty.call(fields, path)) fields[path] = message;
  };

  if (!isPlainObject(input)) {
    return { ok: false, fields: { content: "Ожидается объект контента" } };
  }

  const text = (value, path, label, { min = 1, max = 200 } = {}) => {
    if (typeof value !== "string") {
      err(path, `${label}: ожидается строка`);
      return "";
    }
    const trimmed = value.trim();
    if (trimmed.length < min) {
      err(path, min <= 1 ? `${label}: заполните поле` : `${label}: минимум ${min} символов`);
      return trimmed;
    }
    if (trimmed.length > max) {
      err(path, `${label}: не длиннее ${max} символов`);
      return trimmed.slice(0, max);
    }
    return trimmed;
  };

  const integer = (value, path, label, min, max) => {
    if (typeof value !== "number" || !Number.isFinite(value) || !Number.isInteger(value)) {
      err(path, `${label}: ожидается целое число`);
      return min;
    }
    if (value < min || value > max) {
      err(path, `${label}: допустимо от ${min} до ${max}`);
      return value;
    }
    return value;
  };

  const number = (value, path, label, min, max) => {
    if (typeof value !== "number" || !Number.isFinite(value)) {
      err(path, `${label}: ожидается число`);
      return min;
    }
    if (value < min || value > max) {
      err(path, `${label}: допустимо от ${min} до ${max}`);
      return value;
    }
    return value;
  };

  const boolean = (value, path, label) => {
    if (typeof value !== "boolean") {
      err(path, `${label}: ожидается true или false`);
      return false;
    }
    return value;
  };

  const hhmm = (value, path, label) => {
    if (typeof value !== "string" || !HHMM_RE.test(value.trim())) {
      err(path, `${label}: укажите время в формате ЧЧ:ММ`);
      return "00:00";
    }
    return value.trim();
  };

  const httpsUrl = (value, path, label) => {
    if (typeof value !== "string") {
      err(path, `${label}: ожидается ссылка https://`);
      return "";
    }
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      err(path, `${label}: заполните поле`);
      return "";
    }
    if (trimmed.length > 1000) {
      err(path, `${label}: слишком длинная ссылка`);
      return trimmed.slice(0, 1000);
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== "https:" || !parsed.hostname) {
        err(path, `${label}: нужна ссылка https://`);
      }
    } catch {
      err(path, `${label}: некорректная ссылка`);
    }
    return trimmed;
  };

  const objectAt = (value, path, label) => {
    if (!isPlainObject(value)) {
      err(path, `${label}: ожидается объект`);
      return null;
    }
    return value;
  };

  // shop
  let shop = null;
  const shopIn = objectAt(input.shop, "shop", "Контакты");
  if (shopIn) {
    shop = {
      phone: text(shopIn.phone, "shop.phone", "Телефон", { max: 40 }),
      address: text(shopIn.address, "shop.address", "Адрес", { max: 200 }),
      city: text(shopIn.city, "shop.city", "Город", { max: 100 }),
      region: text(shopIn.region, "shop.region", "Регион", { max: 150 }),
      postalCode: text(shopIn.postalCode, "shop.postalCode", "Индекс", { max: 20 }),
      opensAt: hhmm(shopIn.opensAt, "shop.opensAt", "Время открытия"),
      closesAt: hhmm(shopIn.closesAt, "shop.closesAt", "Время закрытия"),
      payment: text(shopIn.payment, "shop.payment", "Оплата", { max: 200 }),
      landmark: text(shopIn.landmark, "shop.landmark", "Ориентир", { max: 250 }),
      rating: number(shopIn.rating, "shop.rating", "Рейтинг", 0, 5),
      ratingsCount: integer(shopIn.ratingsCount, "shop.ratingsCount", "Количество оценок", 0, 1000000000),
      reviewsCount: integer(shopIn.reviewsCount, "shop.reviewsCount", "Количество отзывов", 0, 1000000000),
      twoGisUrl: httpsUrl(shopIn.twoGisUrl, "shop.twoGisUrl", "Ссылка 2ГИС"),
      twoGisReviewsUrl: httpsUrl(shopIn.twoGisReviewsUrl, "shop.twoGisReviewsUrl", "Ссылка на отзывы 2ГИС"),
      twoGisGalleryUrl: httpsUrl(shopIn.twoGisGalleryUrl, "shop.twoGisGalleryUrl", "Ссылка на галерею 2ГИС"),
      directionsUrl: httpsUrl(shopIn.directionsUrl, "shop.directionsUrl", "Ссылка на маршрут")
    };
    if (
      !fields["shop.opensAt"] &&
      !fields["shop.closesAt"] &&
      parseHHMM(shop.closesAt) <= parseHHMM(shop.opensAt)
    ) {
      err("shop.closesAt", "Время закрытия должно быть позже времени открытия");
    }
  }

  // hero
  let hero = null;
  const heroIn = objectAt(input.hero, "hero", "Главный экран");
  if (heroIn) {
    hero = {
      kicker: text(heroIn.kicker, "hero.kicker", "Надпись над заголовком", { max: 200 }),
      titleLine1: text(heroIn.titleLine1, "hero.titleLine1", "Первая строка заголовка", { max: 100 }),
      titleLine2: text(heroIn.titleLine2, "hero.titleLine2", "Вторая строка заголовка", { max: 100 }),
      lede: text(heroIn.lede, "hero.lede", "Вводный текст", { max: 800 }),
      featuredService: text(heroIn.featuredService, "hero.featuredService", "Услуга на фото", { max: 120 }),
      featuredPrice: integer(heroIn.featuredPrice, "hero.featuredPrice", "Цена на фото", 0, 100000)
    };
  }

  // about
  let about = null;
  const aboutIn = objectAt(input.about, "about", "О нас");
  if (aboutIn) {
    about = {
      lead: text(aboutIn.lead, "about.lead", "Лид", { max: 600 }),
      paragraph1: text(aboutIn.paragraph1, "about.paragraph1", "Первый абзац", { max: 2000 }),
      paragraph2: text(aboutIn.paragraph2, "about.paragraph2", "Второй абзац", { max: 2000 })
    };
  }

  // services
  const services = [];
  if (!Array.isArray(input.services)) {
    err("services", "Ожидается список услуг");
  } else {
    if (input.services.length > 50) err("services", "Не более 50 услуг");
    const seen = new Set();
    input.services.slice(0, 50).forEach((item, index) => {
      const prefix = `services.${index}`;
      if (!isPlainObject(item)) {
        err(prefix, "Ожидается объект услуги");
        return;
      }
      const id = text(item.id, `${prefix}.id`, "ID услуги", { max: 41 });
      if (!SERVICE_ID_RE.test(id)) {
        err(`${prefix}.id`, "ID: строчные латинские буквы, цифры и дефис, до 41 символа");
      } else if (seen.has(id)) {
        err(`${prefix}.id`, "ID услуги должен быть уникальным");
      } else {
        seen.add(id);
      }
      services.push({
        id,
        group: text(item.group, `${prefix}.group`, "Группа", { max: 60 }),
        name: text(item.name, `${prefix}.name`, "Название", { max: 120 }),
        price: integer(item.price, `${prefix}.price`, "Цена", 0, 100000),
        duration: integer(item.duration, `${prefix}.duration`, "Длительность", 10, 240),
        active: boolean(item.active, `${prefix}.active`, "Видимость")
      });
    });
  }

  // gallery
  const gallery = [];
  if (!Array.isArray(input.gallery)) {
    err("gallery", "Ожидается список фотографий");
  } else {
    if (input.gallery.length > 24) err("gallery", "Не более 24 фотографий");
    const seen = new Set();
    input.gallery.slice(0, 24).forEach((item, index) => {
      const prefix = `gallery.${index}`;
      if (!isPlainObject(item)) {
        err(prefix, "Ожидается объект фотографии");
        return;
      }
      const id = text(item.id, `${prefix}.id`, "ID фотографии", { max: 41 });
      if (!SERVICE_ID_RE.test(id)) {
        err(`${prefix}.id`, "ID: строчные латинские буквы, цифры и дефис, до 41 символа");
      } else if (seen.has(id)) {
        err(`${prefix}.id`, "ID фотографии должен быть уникальным");
      } else {
        seen.add(id);
      }
      const entry = {
        id,
        src: validateImagePath(item.src, `${prefix}.src`, err, "Фото") ?? "",
        alt: text(item.alt, `${prefix}.alt`, "Описание фото", { max: 200 })
      };
      const webp = validateImagePath(item.webp, `${prefix}.webp`, err, "WebP-версия", { optional: true });
      if (webp !== undefined) entry.webp = webp;
      entry.caption = text(item.caption ?? "", `${prefix}.caption`, "Подпись", { min: 0, max: 120 });
      entry.lightboxCaption = text(item.lightboxCaption ?? "", `${prefix}.lightboxCaption`, "Подпись в лайтбоксе", { min: 0, max: 200 });
      if (typeof item.layout !== "string" || !["normal", "wide", "tall"].includes(item.layout)) {
        err(`${prefix}.layout`, "Макет: normal, wide или tall");
        entry.layout = "normal";
      } else {
        entry.layout = item.layout;
      }
      for (const dimension of ["width", "height"]) {
        const raw = item[dimension];
        if (raw === undefined || raw === null || raw === "") continue;
        entry[dimension] = integer(raw, `${prefix}.${dimension}`, "Размер фото", 1, 20000);
      }
      gallery.push(entry);
    });
  }

  // reviews
  const reviews = [];
  if (!Array.isArray(input.reviews)) {
    err("reviews", "Ожидается список отзывов");
  } else {
    if (input.reviews.length > 30) err("reviews", "Не более 30 отзывов");
    const seen = new Set();
    input.reviews.slice(0, 30).forEach((item, index) => {
      const prefix = `reviews.${index}`;
      if (!isPlainObject(item)) {
        err(prefix, "Ожидается объект отзыва");
        return;
      }
      const id = text(item.id, `${prefix}.id`, "ID отзыва", { max: 41 });
      if (!SERVICE_ID_RE.test(id)) {
        err(`${prefix}.id`, "ID: строчные латинские буквы, цифры и дефис, до 41 символа");
      } else if (seen.has(id)) {
        err(`${prefix}.id`, "ID отзыва должен быть уникальным");
      } else {
        seen.add(id);
      }
      reviews.push({
        id,
        author: text(item.author, `${prefix}.author`, "Автор", { max: 120 }),
        text: text(item.text, `${prefix}.text`, "Текст отзыва", { max: 2000 }),
        source: text(item.source, `${prefix}.source`, "Источник", { max: 60 })
      });
    });
  }

  // booking
  let booking = null;
  const bookingIn = objectAt(input.booking, "booking", "Онлайн-запись");
  if (bookingIn) {
    booking = {
      enabled: boolean(bookingIn.enabled, "booking.enabled", "Онлайн-запись"),
      intro: text(bookingIn.intro, "booking.intro", "Вступление", { max: 1000 }),
      successMessage: text(bookingIn.successMessage, "booking.successMessage", "Сообщение об успехе", { max: 500 }),
      slotStepMinutes: integer(bookingIn.slotStepMinutes, "booking.slotStepMinutes", "Шаг слотов", 30, 60),
      maxDaysAhead: integer(bookingIn.maxDaysAhead, "booking.maxDaysAhead", "Горизонт дней", 1, 60)
    };
    if (!fields["booking.slotStepMinutes"] && ![30, 60].includes(booking.slotStepMinutes)) {
      err("booking.slotStepMinutes", "Шаг слотов: 30 или 60 минут");
    }
    if (!fields["booking.maxDaysAhead"] && (booking.maxDaysAhead < 1 || booking.maxDaysAhead > 60)) {
      err("booking.maxDaysAhead", "Горизонт: от 1 до 60 дней");
    }
  }

  if (booking && booking.enabled && !services.some((service) => service.active)) {
    err("services", "Нужна хотя бы одна активная услуга, пока онлайн-запись включена");
  }

  if (Object.keys(fields).length > 0) {
    return { ok: false, fields };
  }
  return { ok: true, content: { shop, hero, about, services, gallery, reviews, booking } };
}

export function generateSlotTimes(content, service) {
  const opens = parseHHMM(content.shop.opensAt);
  const closes = parseHHMM(content.shop.closesAt);
  const step = content.booking.slotStepMinutes;
  const duration = service.duration;
  const times = [];
  if (!Number.isFinite(opens) || !Number.isFinite(closes) || !Number.isFinite(step) || step <= 0) return times;
  if (!Number.isFinite(duration) || duration <= 0) return times;
  for (let start = opens; start + duration <= closes; start += step) times.push(start);
  return times;
}

function blocksSlot(status) {
  return status === "new" || status === "confirmed";
}

export function isSlotOccupied(bookings, date, startMinutes, duration) {
  const end = startMinutes + duration;
  for (const booking of bookings) {
    if (!booking || booking.date !== date || !blocksSlot(booking.status)) continue;
    const bookingStart = parseHHMM(booking.time);
    if (!Number.isFinite(bookingStart)) continue;
    const bookingDuration = Number(booking.duration);
    if (!Number.isFinite(bookingDuration) || bookingDuration <= 0) continue;
    const bookingEnd = bookingStart + bookingDuration;
    if (startMinutes < bookingEnd && bookingStart < end) return true;
  }
  return false;
}

export function buildSlots(content, service, date, bookings, nowMs = Date.now()) {
  return generateSlotTimes(content, service).map((minutes) => {
    const startMs = shopDateTimeUtcMs(date, minutes);
    const past = startMs < nowMs;
    const occupied = isSlotOccupied(bookings, date, minutes, service.duration);
    return { time: formatHHMM(minutes), available: !past && !occupied, minutes, startMs };
  });
}
