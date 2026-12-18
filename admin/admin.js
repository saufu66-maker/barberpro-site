(() => {
  "use strict";

  /* =========================================================
     Константы и состояние
     ========================================================= */
  const SHOP_TZ = "Asia/Yekaterinburg";
  const API_BASE = new URL("../api/", window.location.href);
  const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
  const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
  const SECTIONS = ["dashboard", "bookings", "services", "gallery", "reviews", "settings"];
  const MAX_SERVICES = 50;
  const MAX_GALLERY = 24;
  const MAX_REVIEWS = 30;
  const MAX_TOASTS = 3;
  const NETWORK_ERROR_MESSAGE = "Нет связи с сервером. Проверьте подключение и попробуйте ещё раз.";

  const STATUS_LABELS = {
    new: "Новая",
    confirmed: "Подтверждена",
    done: "Выполнена",
    cancelled: "Отменена"
  };

  const STATUS_FILTERS = [
    { key: "all", label: "Все" },
    { key: "new", label: "Новые" },
    { key: "confirmed", label: "Подтверждённые" },
    { key: "done", label: "Выполненные" },
    { key: "cancelled", label: "Отменённые" }
  ];

  const STATUS_ORDER = ["new", "confirmed", "done", "cancelled"];

  const LAYOUT_LABELS = {
    normal: "Обычное",
    wide: "Широкое",
    tall: "Высокое"
  };

  const STOCK_PHOTOS = [
    {
      key: "hero",
      file: "hero.jpg",
      src: "assets/images/hero.jpg",
      webp: null,
      width: 1200,
      height: 1500,
      label: "Главный экран"
    },
    {
      key: "exterior",
      file: "exterior.jpg",
      src: "assets/images/exterior.jpg",
      webp: "assets/images/exterior.webp",
      width: 900,
      height: 1200,
      label: "Фасад"
    },
    {
      key: "tools",
      file: "tools.jpg",
      src: "assets/images/tools.jpg",
      webp: "assets/images/tools.webp",
      width: 900,
      height: 1200,
      label: "Рабочее место"
    },
    {
      key: "interior",
      file: "interior.jpg",
      src: "assets/images/interior.jpg",
      webp: "assets/images/interior.webp",
      width: 900,
      height: 1200,
      label: "В зале"
    },
    {
      key: "fade",
      file: "fade.jpg",
      src: "assets/images/fade.jpg",
      webp: "assets/images/fade.webp",
      width: 900,
      height: 1200,
      label: "Результат стрижки"
    }
  ];

  const ICONS = {
    plus: '<path d="M12 5v14M5 12h14"/>',
    download: '<path d="M12 4v11M8 11l4 4 4-4M5 19h14"/>',
    external: '<path d="M13 5h6v6M19 5l-8 8M10 6H5v13h13v-5"/>',
    refresh: '<path d="M19 8a7.5 7.5 0 1 0 .6 7M19 4v4h-4"/>',
    search: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l4.5 4.5"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    pencil: '<path d="M5 19l3.8-.8L19 8l-3-3L5.8 15.2 5 19zM14.5 6.5l3 3"/>',
    trash: '<path d="M5 7h14M10 7V5h4v2M7 7l.8 12h8.4L17 7M10 10.5v5M14 10.5v5"/>',
    arrowUp: '<path d="M12 19V5M6.5 10.5L12 5l5.5 5.5"/>',
    arrowDown: '<path d="M12 5v14M6.5 13.5L12 19l5.5-5.5"/>',
    calendar: '<rect x="4" y="5.5" width="16" height="14.5"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>',
    image: '<rect x="3.5" y="5" width="17" height="14"/><circle cx="8.5" cy="10" r="1.5"/><path d="M4.5 17l4.5-4.5 3.5 3.5 2.5-2.5 4.5 4"/>',
    inbox: '<path d="M4 13l2.5-7h11L20 13v6H4v-6z"/><path d="M4 13h5l1 2.5h4l1-2.5h5"/>',
    info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 7.5h.01"/>',
    arrowRight: '<path d="M5 12h14M14 7l5 5-5 5"/>',
    phone: '<path d="M8 4.5l2.2 4-2 1.5c1.2 2.5 2.3 3.6 4.8 4.8l1.5-2 4 2.2c-.4 1.9-1.4 3.1-3.3 3.6-4.8 1.2-9.8-3.8-11-8.6-.5-1.9.7-2.9 2.6-3.3z"/>'
  };

  const state = {
    view: "loading",
    authBusy: false,
    pendingNotice: "",
    appLoading: false,
    appError: "",
    snapshot: null,
    draft: null,
    dirty: false,
    saving: false,
    conflict: null,
    section: "dashboard",
    bookings: [],
    bookingsStatus: "idle",
    bookingsRefreshing: false,
    bookingsError: "",
    bookingFilter: "all",
    bookingSearch: "",
    bookingQuickBusy: null,
    csvBusy: false,
    activeBookingId: null,
    fieldErrors: {},
    fieldErrorsSource: "server",
    serviceEditingId: null,
    reviewEditingId: null,
    conflictLoading: false,
    loggingOut: false,
    drawerOpen: false
  };

  const dom = {};

  /* =========================================================
     Утилиты
     ========================================================= */
  function $(selector, root = document) {
    return root.querySelector(selector);
  }

  function $$(selector, root = document) {
    return Array.from(root.querySelectorAll(selector));
  }

  function deepClone(value) {
    if (value === undefined) return undefined;
    return JSON.parse(JSON.stringify(value));
  }

  function valuesEqual(a, b) {
    return JSON.stringify(a) === JSON.stringify(b);
  }

  function getPath(object, path) {
    return path.split(".").reduce((current, key) => (
      current == null ? undefined : current[key]
    ), object);
  }

  function setPath(object, path, value) {
    const keys = path.split(".");
    let current = object;
    for (let index = 0; index < keys.length - 1; index += 1) {
      const key = keys[index];
      if (current[key] == null || typeof current[key] !== "object") {
        current[key] = {};
      }
      current = current[key];
    }
    current[keys[keys.length - 1]] = value;
  }

  function apiUrl(path) {
    return new URL(path, API_BASE).href;
  }

  function randomId(prefix, usedIds) {
    const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
    for (;;) {
      const bytes = new Uint8Array(8);
      window.crypto.getRandomValues(bytes);
      let suffix = "";
      for (const byte of bytes) {
        suffix += alphabet[byte % alphabet.length];
      }
      const id = `${prefix}-${suffix}`;
      if (!usedIds.has(id)) return id;
    }
  }

  function plural(count, one, few, many) {
    const abs = Math.abs(Number(count)) % 100;
    const last = abs % 10;
    if (abs > 10 && abs < 20) return many;
    if (last > 1 && last < 5) return few;
    if (last === 1) return one;
    return many;
  }

  function formatNumber(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return "—";
    return new Intl.NumberFormat("ru-RU").format(number);
  }

  function formatMoney(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return "—";
    return `${formatNumber(number)} ₽`;
  }

  function formatDuration(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return "—";
    return `${number} мин`;
  }

  const todayFormatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: SHOP_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  });

  const hourFormatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: SHOP_TZ,
    hour: "numeric",
    hourCycle: "h23"
  });

  const longDateFormatter = new Intl.DateTimeFormat("ru-RU", {
    timeZone: SHOP_TZ,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric"
  });

  const bookingDateFormatter = new Intl.DateTimeFormat("ru-RU", {
    timeZone: SHOP_TZ,
    weekday: "short",
    day: "numeric",
    month: "long",
    year: "numeric"
  });

  const datePartFormatter = new Intl.DateTimeFormat("ru-RU", {
    timeZone: SHOP_TZ,
    day: "numeric",
    month: "short"
  });

  const shortDateFormatter = new Intl.DateTimeFormat("ru-RU", {
    timeZone: SHOP_TZ,
    day: "numeric",
    month: "short",
    year: "numeric"
  });

  const timestampFormatter = new Intl.DateTimeFormat("ru-RU", {
    timeZone: SHOP_TZ,
    day: "numeric",
    month: "short",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  });

  function shopToday() {
    return todayFormatter.format(new Date());
  }

  function shopHour() {
    const parts = hourFormatter.formatToParts(new Date());
    const hourPart = parts.find((part) => part.type === "hour");
    const hour = hourPart ? Number(hourPart.value) : 12;
    return Number.isFinite(hour) ? hour % 24 : 12;
  }

  function greetingForHour(hour) {
    if (hour >= 5 && hour < 12) return "Доброе утро";
    if (hour >= 12 && hour < 18) return "Добрый день";
    if (hour >= 18 && hour < 23) return "Добрый вечер";
    return "Доброй ночи";
  }

  function parseShopDate(dateString) {
    if (typeof dateString !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateString)) {
      return null;
    }
    const date = new Date(`${dateString}T12:00:00+05:00`);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  function addDaysToDateString(dateString, days) {
    if (typeof dateString !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateString)) {
      return dateString;
    }
    const [year, month, day] = dateString.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1, day + days));
    const y = date.getUTCFullYear();
    const m = String(date.getUTCMonth() + 1).padStart(2, "0");
    const d = String(date.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function formatLongDate(dateString) {
    const date = parseShopDate(dateString);
    if (!date) return dateString || "—";
    return longDateFormatter.format(date).replace(/\s*г\.$/, "");
  }

  function formatBookingDate(dateString) {
    const date = parseShopDate(dateString);
    if (!date) return dateString || "—";
    const value = bookingDateFormatter.format(date).replace(/\s*г\.$/, "");
    return value.charAt(0).toLocaleUpperCase("ru-RU") + value.slice(1);
  }

  function formatDateParts(dateString) {
    const date = parseShopDate(dateString);
    if (!date) return { day: "—", month: "" };
    const parts = datePartFormatter.formatToParts(date);
    const day = parts.find((part) => part.type === "day")?.value || "—";
    const month = (parts.find((part) => part.type === "month")?.value || "").replace(".", "");
    return { day, month };
  }

  function formatShortDate(dateString) {
    const date = parseShopDate(dateString);
    if (!date) return dateString || "—";
    return shortDateFormatter.format(date).replace(/\s*г\.$/, "");
  }

  function formatTimestamp(isoString) {
    if (!isoString) return "—";
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return String(isoString);
    return timestampFormatter.format(date).replace(/\s*г\./g, "");
  }

  function formatSchedule(shop) {
    const opens = shop && typeof shop.opensAt === "string" && shop.opensAt ? shop.opensAt : "";
    const closes = shop && typeof shop.closesAt === "string" && shop.closesAt ? shop.closesAt : "";
    if (!opens || !closes) return "Укажите время открытия и закрытия";
    return `Ежедневно, ${opens}–${closes}`;
  }

  function telHref(phone) {
    const raw = String(phone || "").trim();
    const digits = raw.replace(/[^\d+]/g, "");
    return digits ? `tel:${digits}` : "";
  }

  function isAuthError(error) {
    return error instanceof ApiError && error.status === 401;
  }

  function isAppReady() {
    return state.view === "app"
      && !state.appLoading
      && !state.appError
      && Boolean(state.draft)
      && Boolean(state.snapshot);
  }

  /* Безопасное построение DOM: текст только через textContent / текстовые узлы */
  function appendChildren(parent, children) {
    for (const child of children) {
      if (child == null || child === false) continue;
      if (Array.isArray(child)) {
        appendChildren(parent, child);
      } else if (child instanceof Node) {
        parent.appendChild(child);
      } else {
        parent.appendChild(document.createTextNode(String(child)));
      }
    }
  }

  function el(tag, options = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(options || {})) {
      if (value == null || value === false) continue;
      if (key === "className") {
        node.className = value;
      } else if (key === "text") {
        node.textContent = String(value);
      } else if (key === "attrs") {
        for (const [attr, attrValue] of Object.entries(value)) {
          if (attrValue == null || attrValue === false) continue;
          node.setAttribute(attr, attrValue === true ? "" : String(attrValue));
        }
      } else if (key === "dataset") {
        for (const [dataKey, dataValue] of Object.entries(value)) {
          if (dataValue == null) continue;
          node.dataset[dataKey] = String(dataValue);
        }
      } else if (key === "on") {
        for (const [eventName, handler] of Object.entries(value)) {
          node.addEventListener(eventName, handler);
        }
      } else if (key === "value") {
        node.value = value;
      } else if (key === "checked") {
        node.checked = Boolean(value);
      } else if (key === "disabled") {
        node.disabled = Boolean(value);
      } else if (key === "hidden") {
        node.hidden = Boolean(value);
      } else {
        node.setAttribute(key, value === true ? "" : String(value));
      }
    }
    appendChildren(node, children);
    return node;
  }

  /* Иконки — только фиксированная доверенная разметка из ICONS */
  function icon(name, className = "") {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    if (className) svg.setAttribute("class", className);
    svg.innerHTML = ICONS[name] || "";
    return svg;
  }

  function createBadge(status) {
    const safeStatus = STATUS_LABELS[status] ? status : "new";
    return el("span", {
      className: `badge badge--${safeStatus}`,
      text: STATUS_LABELS[safeStatus] || safeStatus
    });
  }

  function createEmptyState({ iconName = "inbox", title, text, actions = [] }) {
    const wrapper = el("div", { className: "empty-state empty-state--ruled" });
    const iconBox = el("div", { className: "empty-icon", attrs: { "aria-hidden": "true" } }, icon(iconName));
    wrapper.append(iconBox);
    wrapper.append(el("h2", { className: "empty-title", text: title }));
    if (text) wrapper.append(el("p", { className: "empty-text", text }));
    if (actions.length) {
      const actionsRow = el("div", { className: "page-actions" });
      for (const action of actions) actionsRow.append(action);
      wrapper.append(actionsRow);
    }
    return wrapper;
  }

  /* =========================================================
     Тосты и диалог подтверждения
     ========================================================= */
  function toast(message, type = "info", options = {}) {
    const container = dom.toasts;
    if (!container) return null;
    const text = String(message == null ? "" : message);
    if (!text) return null;

    const closeButton = el("button", {
      type: "button",
      className: "toast-close",
      attrs: { "aria-label": "Закрыть уведомление" }
    }, icon("x"));
    const node = el("div", { className: `toast toast--${type}` },
      el("p", { className: "toast-message", text }),
      closeButton
    );

    let timer = null;
    const dismiss = () => {
      if (!node.isConnected || node.classList.contains("is-leaving")) return;
      if (timer) window.clearTimeout(timer);
      node.classList.add("is-leaving");
      window.setTimeout(() => node.remove(), 190);
    };
    closeButton.addEventListener("click", dismiss);

    container.append(node);
    while (container.children.length > MAX_TOASTS) {
      const oldest = container.firstElementChild;
      if (oldest) oldest.remove();
    }
    timer = window.setTimeout(dismiss, options.duration || 4000);
    return { dismiss, node };
  }

  let confirmResolver = null;

  function customConfirm(options = {}) {
    const {
      eyebrow = "Подтверждение",
      title = "Вы уверены?",
      message = "",
      confirmLabel = "Подтвердить",
      cancelLabel = "Оставить",
      tone = "danger"
    } = options;

    return new Promise((resolve) => {
      if (confirmResolver) {
        const previous = confirmResolver;
        confirmResolver = null;
        if (dom.confirmDialog.open) dom.confirmDialog.close();
        previous(false);
      }
      confirmResolver = resolve;
      dom.confirmDialog.dataset.result = "cancel";
      dom.confirmEyebrow.textContent = eyebrow;
      dom.confirmTitle.textContent = title;
      dom.confirmMessage.textContent = message;
      dom.confirmOk.textContent = confirmLabel;
      dom.confirmOk.className = `btn ${tone === "danger" ? "btn--danger" : "btn--primary"}`;
      dom.confirmCancel.textContent = cancelLabel;
      dom.confirmDialog.showModal();
      syncBodyModalClass();
      focusSoon(dom.confirmCancel);
    });
  }

  function syncBodyModalClass() {
    document.body.classList.toggle("has-modal", $$("dialog[open]").length > 0);
  }

  function focusSoon(element) {
    if (!element) return;
    window.requestAnimationFrame(() => {
      try {
        element.focus({ preventScroll: true });
      } catch {
        element.focus();
      }
    });
  }

  /* =========================================================
     Сеть и API
     ========================================================= */
  const AUTH_STATE_NAMES = ["loading", "unavailable", "setup", "login"];

  function showAuthState(name, options = {}) {
    const { notice = "", unavailableDetail = "", focus = false } = options;
    if (!AUTH_STATE_NAMES.includes(name)) return;
    state.view = name === "login" ? "login" : name;
    if (dom.app) dom.app.hidden = true;
    if (dom.authScreen) dom.authScreen.hidden = false;
    dom.authLoading.hidden = name !== "loading";
    dom.authUnavailable.hidden = name !== "unavailable";
    dom.authSetup.hidden = name !== "setup";
    dom.authLogin.hidden = name !== "login";

    if (name === "unavailable") {
      dom.unavailableDetail.textContent = unavailableDetail || "";
      if (focus) focusSoon(dom.retrySession);
    }
    if (name === "setup") {
      setFormError(dom.setupError, "");
      dom.setupPassword.removeAttribute("aria-invalid");
      dom.setupConfirm.removeAttribute("aria-invalid");
      if (focus) focusSoon(dom.setupPassword);
    }
    if (name === "login") {
      setFormError(dom.loginError, "");
      dom.loginPassword.removeAttribute("aria-invalid");
      if (notice) {
        dom.loginNotice.textContent = notice;
        dom.loginNotice.hidden = false;
      } else {
        dom.loginNotice.textContent = "";
        dom.loginNotice.hidden = true;
      }
      if (focus) focusSoon(dom.loginPassword);
    }
  }

  function resetAppState() {
    closeAllDialogs();
    closeDrawer(false);
    state.appLoading = false;
    state.appError = "";
    state.snapshot = null;
    state.draft = null;
    state.dirty = false;
    state.saving = false;
    state.conflict = null;
    state.section = "dashboard";
    state.bookings = [];
    state.bookingsStatus = "idle";
    state.bookingsRefreshing = false;
    state.bookingsError = "";
    state.bookingFilter = "all";
    state.bookingSearch = "";
    state.bookingQuickBusy = null;
    state.csvBusy = false;
    state.activeBookingId = null;
    state.fieldErrors = {};
    state.fieldErrorsSource = "server";
    state.serviceEditingId = null;
    state.reviewEditingId = null;
    state.conflictLoading = false;
    state.loggingOut = false;
    if (dom.savebar) dom.savebar.hidden = true;
    if (dom.validationBanner) dom.validationBanner.hidden = true;
    if (dom.conflictBanner) dom.conflictBanner.hidden = true;
    if (dom.logoutBtn) dom.logoutBtn.disabled = false;
    if (dom.logoutLabel) dom.logoutLabel.textContent = "Выйти";
  }

  class ApiError extends Error {
    constructor(message, info = {}) {
      super(message || "Ошибка запроса");
      this.name = "ApiError";
      this.status = info.status == null ? 0 : info.status;
      this.code = info.code == null ? null : info.code;
      this.fields = info.fields == null ? null : info.fields;
      this.data = info.data == null ? null : info.data;
    }
  }

  function defaultHttpMessage(status) {
    switch (status) {
      case 400: return "Некорректный запрос.";
      case 401: return "Требуется вход в панель управления.";
      case 403: return "Запрос отклонён сервером.";
      case 404: return "Запрошенные данные не найдены.";
      case 409: return "Данные на сервере изменились.";
      case 413: return "Слишком большой объём данных.";
      case 415: return "Неподдерживаемый формат файла.";
      case 422: return "Проверьте заполненные поля.";
      case 429: return "Слишком много попыток. Попробуйте позже.";
      default: return status >= 500 ? "Ошибка на сервере. Попробуйте ещё раз." : "Не удалось выполнить запрос.";
    }
  }

  async function requestJSON(path, options = {}) {
    const {
      method = "GET",
      json,
      rawBody,
      contentType,
      admin = false,
      auth = false,
      headers = {}
    } = options;
    const upperMethod = String(method).toUpperCase();
    const requestHeaders = { Accept: "application/json", ...headers };
    const init = {
      method: upperMethod,
      credentials: "same-origin",
      cache: "no-store",
      headers: requestHeaders
    };

    if (admin && upperMethod !== "GET" && upperMethod !== "HEAD") {
      requestHeaders["X-BarberPro-Admin"] = "1";
    }
    if (json !== undefined) {
      requestHeaders["Content-Type"] = "application/json";
      init.body = JSON.stringify(json);
    } else if (rawBody !== undefined) {
      if (contentType) requestHeaders["Content-Type"] = contentType;
      init.body = rawBody;
    }

    let response;
    try {
      response = await fetch(apiUrl(path), init);
    } catch {
      throw new ApiError(NETWORK_ERROR_MESSAGE, { status: 0, code: "network" });
    }

    const text = await response.text().catch(() => "");
    let data = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = null;
      }
    }

    if (!response.ok) {
      const message = data && typeof data.error === "string" && data.error.trim()
        ? data.error.trim()
        : defaultHttpMessage(response.status);
      const error = new ApiError(message, {
        status: response.status,
        code: data && typeof data.code === "string" ? data.code : null,
        fields: data && data.fields && typeof data.fields === "object" && !Array.isArray(data.fields) ? data.fields : null,
        data
      });
      if (response.status === 401 && !auth) {
        await handleUnauthorized();
      }
      throw error;
    }

    if (text && data === null) {
      throw new ApiError("Сервер вернул некорректный ответ. Попробуйте ещё раз.", { status: response.status });
    }
    return data;
  }

  let unauthorizedFlow = null;

  function handleUnauthorized() {
    if (state.view !== "app") return Promise.resolve();
    if (unauthorizedFlow) return unauthorizedFlow;
    unauthorizedFlow = (async () => {
      try {
        if (state.dirty) {
          const leave = await customConfirm({
            eyebrow: "Сессия истекла",
            title: "Войти заново?",
            message: "Срок действия сессии истёк. В черновике есть несохранённые изменения — после перехода ко входу они будут потеряны.",
            confirmLabel: "Выйти к входу",
            cancelLabel: "Остаться",
            tone: "danger"
          });
          if (!leave) {
            if (state.view === "app") {
              toast("Сессия истекла. Сохранение сейчас недоступно — выйдите и войдите снова, черновик пока сохранён на экране.", "error", { duration: 6500 });
            }
            return;
          }
        }
        if (state.view !== "app") return;
        resetAppState();
        clearAuthFields();
        showAuthState("login", {
          notice: "Сессия истекла. Войдите снова, чтобы продолжить работу.",
          focus: true
        });
      } finally {
        unauthorizedFlow = null;
      }
    })();
    return unauthorizedFlow;
  }

  /* =========================================================
     Экран входа, первый запуск, недоступный сервер
     ========================================================= */
  function setFormError(element, message) {
    if (!element) return;
    element.textContent = message || "";
    element.hidden = !message;
  }

  function setInputInvalid(input, message, errorElement) {
    if (!input) return;
    if (message) {
      input.setAttribute("aria-invalid", "true");
    } else {
      input.removeAttribute("aria-invalid");
    }
    if (errorElement) {
      errorElement.textContent = message || "";
      errorElement.hidden = !message;
    }
  }

  function resetPasswordToggle(button, inputs) {
    if (!button) return;
    button.setAttribute("aria-pressed", "false");
    button.textContent = "Показать";
    for (const input of inputs) {
      if (input) input.type = "password";
    }
  }

  function clearAuthFields() {
    dom.loginPassword.value = "";
    dom.loginRemember.checked = false;
    dom.setupPassword.value = "";
    dom.setupConfirm.value = "";
    resetPasswordToggle(dom.loginToggle, [dom.loginPassword]);
    resetPasswordToggle(dom.setupToggle, [dom.setupPassword, dom.setupConfirm]);
    setFormError(dom.loginError, "");
    setFormError(dom.setupError, "");
    dom.loginPassword.removeAttribute("aria-invalid");
    dom.setupPassword.removeAttribute("aria-invalid");
    dom.setupConfirm.removeAttribute("aria-invalid");
    setAuthBusy(false);
  }

  function resetSetupForm() {
    dom.setupPassword.value = "";
    dom.setupConfirm.value = "";
    resetPasswordToggle(dom.setupToggle, [dom.setupPassword, dom.setupConfirm]);
    dom.setupPassword.removeAttribute("aria-invalid");
    dom.setupConfirm.removeAttribute("aria-invalid");
    setFormError(dom.setupError, "");
  }

  function setAuthBusy(busy) {
    state.authBusy = Boolean(busy);
    dom.loginSubmit.disabled = Boolean(busy);
    dom.setupSubmit.disabled = Boolean(busy);
    dom.loginSubmit.textContent = busy ? "Входим…" : "Войти";
    dom.setupSubmit.textContent = busy ? "Создаём пароль…" : "Создать пароль и войти";
    const controls = [
      dom.loginPassword, dom.loginRemember, dom.loginToggle,
      dom.setupPassword, dom.setupConfirm, dom.setupToggle
    ];
    for (const control of controls) {
      if (control) control.disabled = Boolean(busy);
    }
  }

  async function checkSession(options = {}) {
    const { focus = false, notice = "" } = options;
    setAuthBusy(false);
    showAuthState("loading");
    try {
      const data = await requestJSON("admin/session", { admin: true, auth: true });
      if (!data || typeof data.authenticated !== "boolean" || typeof data.needsSetup !== "boolean") {
        throw new ApiError("Сервер ответил неожиданно.", { status: 0, code: "invalid_session_response" });
      }
      if (data.authenticated) {
        state.pendingNotice = "";
        await enterApp();
        return;
      }
      if (data.needsSetup) {
        resetSetupForm();
        showAuthState("setup", { focus });
        return;
      }
      dom.loginPassword.value = "";
      showAuthState("login", { notice, focus });
    } catch (error) {
      if (error && error.code === "invalid_session_response") {
        showAuthState("unavailable", {
          unavailableDetail: "Сервер ответил, но это не похоже на API панели управления.",
          focus
        });
        return;
      }
      const status = error instanceof ApiError ? error.status : 0;
      let detail = "Не удалось соединиться с сервером.";
      if (status === 404) {
        detail = "По адресу /api/admin/session нет сервера управления (ответ 404).";
      } else if (status === 0) {
        detail = "Сервер не отвечает. Проверьте, запущен ли он, и попробуйте снова.";
      } else if (status >= 500) {
        detail = `Сервер ответил ошибкой ${status}. Попробуйте перезапустить его.`;
      } else {
        detail = `Ответ сервера: ${status}${error instanceof ApiError && error.message ? ` — ${error.message}` : ""}.`;
      }
      showAuthState("unavailable", { unavailableDetail: detail, focus });
    }
  }

  async function handleSetupSubmit(event) {
    event.preventDefault();
    if (state.authBusy) return;
    setFormError(dom.setupError, "");
    dom.setupPassword.removeAttribute("aria-invalid");
    dom.setupConfirm.removeAttribute("aria-invalid");

    const password = dom.setupPassword.value;
    const confirmation = dom.setupConfirm.value;

    if (password.length < 8 || password.length > 128) {
      setFormError(dom.setupError, "Пароль должен содержать от 8 до 128 символов.");
      setInputInvalid(dom.setupPassword, "Нужно от 8 до 128 символов.", null);
      dom.setupPassword.focus();
      return;
    }
    if (password !== confirmation) {
      setFormError(dom.setupError, "Пароли не совпадают.");
      setInputInvalid(dom.setupConfirm, "Пароли не совпадают.", null);
      dom.setupConfirm.focus();
      return;
    }

    setAuthBusy(true);
    try {
      const data = await requestJSON("admin/setup", {
        method: "POST",
        json: { password },
        admin: true,
        auth: true
      });
      if (!data || data.authenticated !== true) {
        throw new ApiError("Сервер не подтвердил создание пароля. Попробуйте войти вручную.", { status: 0 });
      }
      setAuthBusy(false);
      clearAuthFields();
      await enterApp();
    } catch (error) {
      setAuthBusy(false);
      if (error instanceof ApiError && error.status === 409) {
        resetSetupForm();
        await checkSession({
          focus: true,
          notice: "Пароль уже настроен. Войдите с новым паролем."
        });
        return;
      }
      let message = error instanceof ApiError ? error.message : "Не удалось создать пароль. Попробуйте ещё раз.";
      if (error instanceof ApiError && error.status === 422 && error.fields && error.fields.password) {
        message = String(error.fields.password);
        setInputInvalid(dom.setupPassword, message, null);
      }
      setFormError(dom.setupError, message);
      dom.setupPassword.focus();
    }
  }

  async function handleLoginSubmit(event) {
    event.preventDefault();
    if (state.authBusy) return;
    setFormError(dom.loginError, "");
    dom.loginPassword.removeAttribute("aria-invalid");

    const password = dom.loginPassword.value;
    if (!password) {
      setFormError(dom.loginError, "Введите пароль.");
      setInputInvalid(dom.loginPassword, "Введите пароль.", null);
      dom.loginPassword.focus();
      return;
    }

    setAuthBusy(true);
    try {
      const data = await requestJSON("admin/login", {
        method: "POST",
        json: { password, remember: dom.loginRemember.checked },
        admin: true,
        auth: true
      });
      if (!data || data.authenticated !== true) {
        throw new ApiError("Сервер не подтвердил вход. Попробуйте ещё раз.", { status: 0 });
      }
      setAuthBusy(false);
      clearAuthFields();
      await enterApp();
    } catch (error) {
      setAuthBusy(false);
      const message = error instanceof ApiError ? error.message : "Не удалось войти. Попробуйте ещё раз.";
      setFormError(dom.loginError, message);
      setInputInvalid(dom.loginPassword, message, null);
      dom.loginPassword.focus();
      dom.loginPassword.select();
    }
  }

  /* =========================================================
     Загрузка приложения
     ========================================================= */
  function isPlausibleContent(content) {
    return Boolean(content)
      && typeof content === "object"
      && !Array.isArray(content)
      && content.shop && typeof content.shop === "object"
      && content.hero && typeof content.hero === "object"
      && content.about && typeof content.about === "object"
      && content.booking && typeof content.booking === "object"
      && Array.isArray(content.services)
      && Array.isArray(content.gallery)
      && Array.isArray(content.reviews)
      && typeof content.updatedAt === "string";
  }

  function showAppLoadingState() {
    dom.appLoading.hidden = false;
    dom.appError.hidden = true;
    dom.workspace.hidden = true;
  }

  function showAppErrorState(message) {
    dom.appLoading.hidden = true;
    dom.workspace.hidden = true;
    dom.appError.hidden = false;
    dom.appErrorText.textContent = message
      ? `${message} Проверьте соединение с сервером и попробуйте ещё раз.`
      : "Сервер не ответил на запрос контента. Проверьте соединение и попробуйте ещё раз.";
  }

  async function enterApp() {
    closeAllDialogs();
    closeDrawer(false);
    resetAppState();
    state.view = "app";
    state.appLoading = true;
    state.appError = "";
    dom.authScreen.hidden = true;
    dom.app.hidden = false;
    dom.topbar.classList.remove("is-ready");
    showAppLoadingState();
    renderSidebarNav();
    updateSidebarBadge();
    updateSavebar();
    renderBanners();
    window.scrollTo(0, 0);
    await loadAppData();
  }

  async function loadAppData() {
    if (state.view !== "app") return;
    state.appLoading = true;
    state.appError = "";
    showAppLoadingState();

    let content;
    try {
      content = await requestJSON("content", { auth: true });
    } catch (error) {
      if (state.view !== "app") return;
      state.appLoading = false;
      const message = error instanceof ApiError ? error.message : "Не удалось загрузить контент сайта.";
      state.appError = message;
      showAppErrorState(message);
      return;
    }
    if (state.view !== "app") return;
    if (!isPlausibleContent(content)) {
      state.appLoading = false;
      const message = "Сервер вернул контент в неожиданном формате.";
      state.appError = message;
      showAppErrorState(message);
      return;
    }

    state.snapshot = deepClone(content);
    state.draft = deepClone(content);
    state.dirty = false;
    state.conflict = null;
    state.fieldErrors = {};
    state.bookings = [];
    state.bookingsStatus = "loading";
    state.bookingsError = "";

    try {
      const data = await requestJSON("admin/bookings", { admin: true });
      if (state.view !== "app") return;
      state.bookings = data && Array.isArray(data.bookings) ? data.bookings : [];
      state.bookingsStatus = "ready";
    } catch (error) {
      if (state.view !== "app") return;
      state.bookingsStatus = "error";
      state.bookingsError = error instanceof ApiError ? error.message : "Не удалось загрузить заявки.";
    }

    if (state.view !== "app") return;
    state.appLoading = false;
    state.appError = "";
    state.section = "dashboard";
    dom.appLoading.hidden = true;
    dom.appError.hidden = true;
    dom.workspace.hidden = !isAppReady();
    if (!isAppReady()) return;
    populateSettings();
    syncDirty();
    switchSection("dashboard");
    updateSidebarBadge();
    updateSavebar();
    renderBanners();
    if (state.bookingsStatus === "error") {
      toast(`Заявки не загрузились: ${state.bookingsError}`, "error", { duration: 6000 });
    }
  }

  async function refreshBookings(options = {}) {
    const { silent = false } = options;
    if (!isAppReady() || state.bookingsRefreshing) return;
    state.bookingsRefreshing = true;
    if (!silent && state.bookings.length === 0) {
      state.bookingsStatus = "loading";
    }
    if (state.section === "bookings") renderBookings();
    try {
      const data = await requestJSON("admin/bookings", { admin: true });
      if (state.view !== "app") return;
      state.bookings = data && Array.isArray(data.bookings) ? data.bookings : [];
      state.bookingsStatus = "ready";
      state.bookingsError = "";
      if (!silent) toast("Список заявок обновлён", "success");
    } catch (error) {
      if (state.view !== "app") return;
      if (isAuthError(error)) return;
      state.bookingsStatus = "error";
      state.bookingsError = error instanceof ApiError ? error.message : "Не удалось загрузить заявки.";
      if (!silent) toast(`Не удалось обновить заявки. ${state.bookingsError}`, "error");
    } finally {
      state.bookingsRefreshing = false;
      if (state.view === "app" && isAppReady()) {
        updateSidebarBadge();
        if (state.section === "bookings" || state.section === "dashboard") renderCurrentView();
      }
    }
  }

  /* =========================================================
     Каркас приложения: навигация, drawer, панель сохранения
     ========================================================= */
  const mobileLayoutQuery = window.matchMedia("(max-width: 900px)");

  function isMobileLayout() {
    return mobileLayoutQuery.matches;
  }

  function renderSidebarNav() {
    for (const button of $$(".nav-item[data-section]")) {
      if (button.dataset.section === state.section) {
        button.setAttribute("aria-current", "page");
      } else {
        button.removeAttribute("aria-current");
      }
    }
  }

  function getBookingsByStatus(status) {
    return state.bookings.filter((booking) => booking && booking.status === status);
  }

  function updateSidebarBadge() {
    const count = getBookingsByStatus("new").length;
    if (dom.navBookingsBadge) {
      dom.navBookingsBadge.textContent = String(count);
      dom.navBookingsBadge.hidden = count === 0;
    }
    if (dom.topbarBookings) {
      dom.topbarBookings.hidden = count === 0 || state.view !== "app";
      dom.topbarBookingsCount.textContent = String(count);
      dom.topbarBookings.setAttribute("aria-label", `Открыть новые заявки: ${count}`);
    }
  }

  function openDrawer() {
    if (!isMobileLayout() || state.drawerOpen) return;
    state.drawerOpen = true;
    dom.sidebar.classList.add("is-open");
    dom.sidebarBackdrop.hidden = false;
    dom.menuBtn.setAttribute("aria-expanded", "true");
    dom.menuBtn.setAttribute("aria-label", "Закрыть меню");
    document.body.classList.add("drawer-open");
    focusSoon(dom.sidebarClose);
  }

  function closeDrawer(returnFocus = false) {
    const wasOpen = state.drawerOpen;
    state.drawerOpen = false;
    if (dom.sidebar) dom.sidebar.classList.remove("is-open");
    if (dom.sidebarBackdrop) dom.sidebarBackdrop.hidden = true;
    if (dom.menuBtn) {
      dom.menuBtn.setAttribute("aria-expanded", "false");
      dom.menuBtn.setAttribute("aria-label", "Открыть меню");
    }
    document.body.classList.remove("drawer-open");
    if (returnFocus && wasOpen && isMobileLayout() && dom.menuBtn) {
      focusSoon(dom.menuBtn);
    }
  }

  function switchSection(section) {
    if (!isAppReady() || !SECTIONS.includes(section)) return;
    closeDrawer(false);
    state.section = section;
    for (const view of $$(".view", dom.workspace)) {
      view.hidden = view.dataset.view !== section;
    }
    renderSidebarNav();
    renderCurrentView();
    window.scrollTo(0, 0);
  }

  function renderCurrentView() {
    if (!isAppReady()) return;
    switch (state.section) {
      case "dashboard": renderDashboard(); break;
      case "bookings": renderBookings(); break;
      case "services": renderServices(); break;
      case "gallery": renderGallery(); break;
      case "reviews": renderReviews(); break;
      case "settings": populateSettings(); break;
      default: break;
    }
    updateSidebarBadge();
    updateSavebar();
    renderBanners();
  }

  function syncDirty() {
    state.dirty = Boolean(state.draft && state.snapshot) && !valuesEqual(state.draft, state.snapshot);
    updateSavebar();
  }

  function updateSavebar() {
    if (!dom.savebar) return;
    const visible = state.view === "app" && isAppReady() && state.dirty;
    dom.savebar.hidden = !visible;
    dom.savebar.classList.toggle("is-saving", state.saving);
    dom.discardBtn.disabled = state.saving;
    dom.saveBtn.disabled = state.saving || !state.dirty || Boolean(state.conflict);
    dom.saveBtn.textContent = state.saving ? "Сохраняем…" : "Сохранить и опубликовать";
    dom.savebarText.textContent = state.saving
      ? "Публикуем изменения на сайте…"
      : "Есть несохранённые изменения";
  }

  function renderBanners() {
    if (dom.conflictBanner) {
      dom.conflictBanner.hidden = !(state.view === "app" && isAppReady() && state.conflict);
    }
    renderValidationBanner();
  }

  function createBookingsErrorNote() {
    return el("div", { className: "bookings-note", attrs: { role: "status" } },
      el("span", { text: `Не удалось загрузить заявки: ${state.bookingsError || "неизвестная ошибка"}.` }),
      el("button", {
        type: "button",
        className: "btn btn--ghost",
        dataset: { action: "retry-bookings" }
      }, icon("refresh"), "Повторить")
    );
  }

  /* =========================================================
     Обзор
     ========================================================= */
  function getDashboardMetrics() {
    const today = shopToday();
    const bookings = Array.isArray(state.bookings) ? state.bookings : [];
    const newCount = bookings.filter((booking) => booking && booking.status === "new").length;
    const todayCount = bookings.filter((booking) => (
      booking
      && (booking.status === "new" || booking.status === "confirmed")
      && booking.date === today
    )).length;

    const startDate = addDaysToDateString(today, -29);
    const doneRecent = bookings.filter((booking) => (
      booking
      && booking.status === "done"
      && typeof booking.date === "string"
      && booking.date <= today
      && booking.date >= startDate
    ));
    const doneCount = doneRecent.length;
    const doneSum = doneRecent.reduce((sum, booking) => {
      const price = Number(booking.price);
      return sum + (Number.isFinite(price) ? price : 0);
    }, 0);

    const services = Array.isArray(state.draft.services) ? state.draft.services : [];
    const activeServices = services.filter((service) => service && service.active === true).length;
    const totalServices = services.length;

    const activeStatuses = new Set(["new", "confirmed"]);
    const upcoming = bookings
      .filter((booking) => (
        booking
        && activeStatuses.has(booking.status)
        && typeof booking.date === "string"
        && /^\d{4}-\d{2}-\d{2}$/.test(booking.date)
        && booking.date >= today
      ))
      .slice()
      .sort((a, b) => {
        const dateCompare = String(a.date).localeCompare(String(b.date));
        if (dateCompare !== 0) return dateCompare;
        return String(a.time || "").localeCompare(String(b.time || ""));
      })
      .slice(0, 5);

    return { today, newCount, todayCount, doneCount, doneSum, activeServices, totalServices, upcoming };
  }

  function createStatBlock({ label, value, fraction, metaParts, accent }) {
    const valueNode = el("p", { className: "stat-value" }, String(value));
    if (fraction) valueNode.append(el("span", { className: "stat-fraction", text: fraction }));
    const metaNode = el("p", { className: "stat-meta" });
    appendChildren(metaNode, metaParts || []);
    return el("div", { className: "stat" },
      el("p", { className: "stat-label" },
        el("span", { className: `stat-dot${accent ? ` stat-dot--${accent}` : ""}`, attrs: { "aria-hidden": "true" } }),
        el("span", { text: label })
      ),
      valueNode,
      metaNode
    );
  }

  function renderDashboard() {
    const view = dom.viewDashboard;
    if (!view || !isAppReady()) return;
    const content = state.draft;
    const metrics = getDashboardMetrics();
    const greeting = greetingForHour(shopHour());

    const head = el("header", { className: "page-head" },
      el("div", { className: "page-head-copy" },
        el("p", { className: "eyebrow", text: "Обзор" }),
        el("h1", { className: "page-title", id: "dashboard-title", text: `${greeting}.` }),
        el("p", { className: "page-sub", text: `Сегодня ${formatLongDate(metrics.today)}.` })
      ),
      el("div", { className: "page-actions" },
        el("button", { type: "button", className: "btn btn--primary", dataset: { action: "add-service" } },
          icon("plus"), "Добавить услугу"
        )
      )
    );

    const stats = el("div", { className: "stats", attrs: { "aria-label": "Показатели барбершопа" } },
      createStatBlock({
        label: "Новые заявки",
        value: metrics.newCount,
        metaParts: [metrics.newCount > 0 ? "Ждут подтверждения" : "Новых заявок нет"]
      }),
      createStatBlock({
        label: "Записи на сегодня",
        value: metrics.todayCount,
        metaParts: ["Новые и подтверждённые"]
      }),
      createStatBlock({
        label: "Выполнено за 30 дней",
        value: metrics.doneCount,
        metaParts: ["На сумму ", el("strong", { text: formatMoney(metrics.doneSum) })]
      }),
      createStatBlock({
        label: "Активные услуги",
        value: metrics.activeServices,
        fraction: `/ ${metrics.totalServices}`,
        metaParts: [
          metrics.totalServices === 0
            ? "В прайс-листе пока нет услуг"
            : (metrics.activeServices === metrics.totalServices
              ? "Все услуги видны на сайте"
              : "Остальные услуги скрыты с сайта")
        ]
      })
    );

    const upcomingPanel = el("section", { className: "panel", attrs: { "aria-labelledby": "upcoming-title" } });
    upcomingPanel.append(
      el("div", { className: "panel-head" },
        el("h2", { className: "panel-title", id: "upcoming-title", text: "Ближайшие записи" }),
        el("button", { type: "button", className: "panel-link", dataset: { action: "go-bookings" }, text: "Все записи" })
      )
    );

    if (metrics.upcoming.length > 0) {
      const list = el("ol", { className: "upcoming-list" });
      for (const booking of metrics.upcoming) {
        const dateParts = formatDateParts(booking.date);
        const serviceMeta = [booking.serviceName || "Услуга не указана", formatDuration(booking.duration)].join(" · ");
        const row = el("button", {
          type: "button",
          className: "upcoming-row",
          dataset: { action: "open-booking", bookingId: booking.id },
          attrs: { "aria-haspopup": "dialog" }
        },
          el("span", { className: "upcoming-date" },
            el("strong", { text: dateParts.day }),
            el("span", { text: dateParts.month })
          ),
          el("span", { className: "upcoming-time", text: booking.time || "—" }),
          el("span", { className: "upcoming-client" },
            el("strong", { text: booking.name || "Клиент" }),
            el("span", { text: serviceMeta })
          ),
          createBadge(booking.status)
        );
        list.append(el("li", {}, row));
      }
      upcomingPanel.append(list);
    } else {
      upcomingPanel.append(createEmptyState({
        iconName: "calendar",
        title: "Ближайших записей нет",
        text: "Когда клиенты оставят новые заявки, они появятся здесь. Можно проверить раздел «Записи» или открыть сайт.",
        actions: [
          el("button", { type: "button", className: "btn btn--ghost", dataset: { action: "go-bookings" }, text: "К записям" })
        ]
      }));
    }

    const bookingEnabled = Boolean(content.booking && content.booking.enabled);
    const quickPanel = el("section", { className: "panel quick-panel", attrs: { "aria-labelledby": "quick-title" } },
      el("div", { className: "panel-head" },
        el("h2", { className: "panel-title", id: "quick-title", text: "Быстрые действия" })
      ),
      el("div", { className: "quick-list" },
        el("button", { type: "button", className: "quick-action", dataset: { action: "add-service" } },
          icon("plus"),
          el("span", { text: "Добавить услугу" }),
          icon("arrowRight", "quick-arrow")
        ),
        el("button", { type: "button", className: "quick-action", dataset: { action: "download-csv" } },
          icon("download"),
          el("span", { text: "Скачать заявки CSV" }),
          icon("arrowRight", "quick-arrow")
        ),
        el("a", { className: "quick-action", href: "../", target: "_blank", rel: "noopener" },
          icon("external"),
          el("span", { text: "Открыть сайт" }),
          icon("arrowRight", "quick-arrow")
        )
      ),
      el("p", { className: "booking-status-note" },
        el("span", { className: `status-square${bookingEnabled ? "" : " status-square--off"}`, attrs: { "aria-hidden": "true" } }),
        el("span", {},
          `Онлайн-запись на сайте ${bookingEnabled ? "включена" : "выключена"}. `,
          el("button", { type: "button", dataset: { action: "go-booking-settings" }, text: "Настроить" })
        )
      )
    );

    const fragments = [head];
    if (state.bookingsStatus === "error") fragments.push(createBookingsErrorNote());
    fragments.push(
      stats,
      el("div", { className: "dash-grid" }, upcomingPanel, quickPanel)
    );
    view.replaceChildren(...fragments);
  }

  /* =========================================================
     Записи
     ========================================================= */
  function phoneDigits(value) {
    return String(value == null ? "" : value).replace(/\D/g, "");
  }

  function matchesBookingSearch(booking, rawQuery) {
    const query = rawQuery.toLowerCase();
    const haystack = [
      booking.name,
      booking.phone,
      booking.number == null ? "" : String(booking.number),
      booking.serviceName
    ].map((part) => String(part == null ? "" : part).toLowerCase());
    if (haystack.some((part) => part.includes(query))) return true;
    const digits = phoneDigits(rawQuery);
    if (digits.length >= 2 && phoneDigits(booking.phone).includes(digits)) return true;
    return false;
  }

  function getFilteredBookings() {
    const query = state.bookingSearch.trim();
    return state.bookings.filter((booking) => {
      if (!booking) return false;
      if (state.bookingFilter !== "all" && booking.status !== state.bookingFilter) return false;
      if (query && !matchesBookingSearch(booking, query)) return false;
      return true;
    });
  }

  function setBookingFilter(filter) {
    if (!STATUS_FILTERS.some((item) => item.key === filter)) return;
    state.bookingFilter = filter;
    for (const button of $$(".filter-tab", dom.viewBookings)) {
      button.setAttribute("aria-pressed", String(button.dataset.filter === filter));
    }
    renderBookingResults();
  }

  function bookingEmptyState(filterKey, query) {
    const hasQuery = Boolean(query);
    let title = "Заявок пока нет";
    let text = "Когда клиент оставит заявку на сайте, она появится в этом журнале.";
    if (hasQuery && state.bookings.length > 0) {
      title = "Ничего не найдено";
      text = `По запросу «${query}» ничего нет. Измените запрос или сбросьте фильтр.`;
    } else if (state.bookings.length > 0) {
      title = "В этой категории пока пусто";
      const texts = {
        new: "Новых заявок нет. Когда клиент оставит запись, она появится здесь с пометкой «Новая».",
        confirmed: "Подтверждённых заявок нет. Подтвердите новую заявку, и она появится здесь.",
        done: "Выполненных заявок пока нет. Отметьте выполненную запись в её карточке.",
        cancelled: "Отменённых заявок нет. Отменённые заявки сохраняются здесь для истории.",
        all: "По выбранным условиям заявок нет."
      };
      text = texts[filterKey] || texts.all;
    }

    const actions = [];
    if (state.bookingsStatus === "error") {
      actions.push(el("button", {
        type: "button",
        className: "btn btn--primary",
        dataset: { action: "refresh-bookings" }
      }, icon("refresh"), "Повторить"));
      title = "Не удалось загрузить заявки";
      text = state.bookingsError || "Сервер не ответил. Попробуйте ещё раз.";
    } else {
      if (hasQuery) {
        actions.push(el("button", {
          type: "button",
          className: "btn btn--primary",
          dataset: { action: "reset-booking-search" },
          text: "Сбросить поиск"
        }));
      }
      if (filterKey !== "all" || hasQuery) {
        actions.push(el("button", {
          type: "button",
          className: "btn btn--ghost",
          dataset: { action: "reset-booking-filters" },
          text: "Показать все заявки"
        }));
      } else if (state.bookings.length === 0) {
        actions.push(el("button", {
          type: "button",
          className: "btn btn--ghost",
          dataset: { action: "refresh-bookings" }
        }, icon("refresh"), "Обновить"));
      }
    }

    return createEmptyState({ iconName: "inbox", title, text, actions });
  }

  function createBookingRow(booking) {
    const numberText = booking.number == null ? "—" : String(booking.number);
    const phone = booking.phone || "—";
    const phoneHref = telHref(booking.phone);
    const clientCellChildren = [
      el("span", { className: "cell-label", text: "Клиент" }),
      el("span", { className: "client-name", text: booking.name || "Клиент не указан" })
    ];
    if (phoneHref) {
      clientCellChildren.push(el("a", {
        className: "phone-link",
        href: phoneHref,
        text: phone
      }));
    } else {
      clientCellChildren.push(el("span", { className: "cell-sub", text: phone }));
    }

    const priceMeta = [formatMoney(booking.price), formatDuration(booking.duration)].join(" · ");
    const timeMeta = booking.time ? String(booking.time) : "—";

    const actions = [];
    if (booking.status === "new") {
      const busy = state.bookingQuickBusy === booking.id;
      actions.push(el("button", {
        type: "button",
        className: "btn btn--primary",
        dataset: { action: "quick-confirm", bookingId: booking.id },
        disabled: busy,
        attrs: { "aria-label": `Подтвердить заявку № ${numberText}` }
      }, icon("check"), busy ? "Подтверждаем…" : "Подтвердить"));
    }
    actions.push(el("button", {
      type: "button",
      className: `btn ${booking.status === "new" ? "btn--ghost" : "btn--ghost"}`,
      dataset: { action: "open-booking", bookingId: booking.id },
      attrs: { "aria-haspopup": "dialog", "aria-label": `Открыть заявку № ${numberText}` },
      text: "Открыть"
    }));

    return el("tr", { className: "booking-row", dataset: { bookingId: booking.id } },
      el("td", { className: "col-num" },
        el("span", { className: "booking-number", text: `№ ${numberText}` })
      ),
      el("td", { className: "col-client" },
        el("div", { className: "client-cell" }, clientCellChildren)
      ),
      el("td", { className: "col-service" },
        el("span", { className: "cell-label", text: "Услуга" }),
        el("div", { className: "client-cell" },
          el("span", { className: "client-name", text: booking.serviceName || "Услуга не указана" }),
          el("span", { className: "cell-sub", text: priceMeta })
        )
      ),
      el("td", { className: "col-when" },
        el("span", { className: "cell-label", text: "Дата и время" }),
        el("div", { className: "when-cell" },
          el("span", { className: "when-date", text: formatBookingDate(booking.date) }),
          el("span", { className: "cell-sub", text: timeMeta })
        )
      ),
      el("td", { className: "col-status" }, createBadge(booking.status)),
      el("td", { className: "col-actions" },
        el("div", { className: "row-actions" }, actions)
      )
    );
  }

  function renderBookingResults() {
    const view = dom.viewBookings;
    if (!view) return;
    const host = $("#bookings-results", view);
    if (!host) return;
    const total = state.bookings.length;
    const filtered = getFilteredBookings();
    const query = state.bookingSearch.trim();
    const summary = $("#bookings-summary", view);
    if (summary) {
      if (state.bookingsStatus === "loading" && total === 0) {
        summary.textContent = "Загружаем список заявок…";
      } else if (total === 0) {
        summary.textContent = "Заявок нет";
      } else if (filtered.length === total && !query && state.bookingFilter === "all") {
        summary.textContent = `Всего заявок: ${total}`;
      } else {
        summary.textContent = `Показано ${filtered.length} из ${total}`;
      }
    }

    if (state.bookingsStatus === "loading" && total === 0) {
      host.replaceChildren(el("div", { className: "bookings-loading" },
        el("span", { className: "spinner", attrs: { "aria-hidden": "true" } }),
        el("span", { text: "Загружаем заявки…" })
      ));
      return;
    }

    if (filtered.length === 0) {
      host.replaceChildren(bookingEmptyState(state.bookingFilter, query));
      return;
    }

    const table = el("table", { className: "bookings-table" },
      el("thead", {},
        el("tr", {},
          el("th", { className: "col-num", attrs: { scope: "col" }, text: "№" }),
          el("th", { attrs: { scope: "col" }, text: "Клиент" }),
          el("th", { attrs: { scope: "col" }, text: "Услуга" }),
          el("th", { attrs: { scope: "col" }, text: "Дата и время" }),
          el("th", { className: "col-status", attrs: { scope: "col" }, text: "Статус" }),
          el("th", { className: "col-actions", attrs: { scope: "col" }, text: "Действия" })
        )
      ),
      el("tbody", {}, filtered.map(createBookingRow))
    );
    host.replaceChildren(el("div", { className: "table-wrap" }, table));
  }

  function renderBookings() {
    const view = dom.viewBookings;
    if (!view || !isAppReady()) return;

    const head = el("header", { className: "page-head" },
      el("div", { className: "page-head-copy" },
        el("p", { className: "eyebrow", text: "Журнал заявок" }),
        el("h1", { className: "page-title", text: "Записи" }),
        el("p", { className: "page-sub", text: "Новые заявки с сайта, статусы и заметки администратора. Клиенты видят только подтверждение по телефону." })
      ),
      el("div", { className: "page-actions" },
        el("button", {
          type: "button",
          className: "btn btn--ghost",
          dataset: { action: "refresh-bookings" },
          disabled: state.bookingsRefreshing
        }, icon("refresh"), state.bookingsRefreshing ? "Обновляем…" : "Обновить"),
        el("button", {
          type: "button",
          className: "btn btn--primary",
          dataset: { action: "download-csv" },
          disabled: state.csvBusy
        }, icon("download"), state.csvBusy ? "Скачиваем…" : "Скачать CSV")
      )
    );

    const counts = { all: state.bookings.length, new: 0, confirmed: 0, done: 0, cancelled: 0 };
    for (const booking of state.bookings) {
      if (booking && Object.prototype.hasOwnProperty.call(STATUS_LABELS, booking.status)) {
        counts[booking.status] += 1;
      }
    }

    const filters = el("div", { className: "filter-tabs", attrs: { role: "group", "aria-label": "Фильтр заявок по статусу" } });
    for (const item of STATUS_FILTERS) {
      filters.append(el("button", {
        type: "button",
        className: "filter-tab",
        dataset: { action: "booking-filter", filter: item.key },
        attrs: { "aria-pressed": String(state.bookingFilter === item.key) }
      },
        el("span", { text: item.label }),
        el("span", { className: "filter-count", text: String(counts[item.key] || 0) })
      ));
    }

    const searchInput = el("input", {
      type: "search",
      id: "bookings-search",
      value: state.bookingSearch,
      attrs: {
        "data-action": "booking-search",
        placeholder: "Имя, телефон, номер или услуга",
        "aria-label": "Поиск по заявкам",
        autocomplete: "off",
        spellcheck: "false"
      }
    });
    const controls = el("div", { className: "bookings-controls" },
      el("div", { className: "search-field" }, icon("search"), searchInput),
      el("p", { className: "bookings-summary", id: "bookings-summary", attrs: { "aria-live": "polite" }, text: "Загружаем список заявок…" })
    );

    const fragments = [head, filters, controls];
    if (state.bookingsStatus === "error" && state.bookings.length > 0) {
      fragments.push(createBookingsErrorNote());
    }
    fragments.push(el("div", { id: "bookings-results" }, ""));
    view.replaceChildren(...fragments);
    renderBookingResults();
  }

  function findBooking(id) {
    return state.bookings.find((booking) => booking && booking.id === id) || null;
  }

  function updateBookingInState(updated) {
    const index = state.bookings.findIndex((booking) => booking && booking.id === updated.id);
    if (index >= 0) {
      state.bookings[index] = updated;
    } else {
      state.bookings.unshift(updated);
    }
  }

  function renderBookingFacts(booking) {
    const facts = [];
    const addFact = (label, value) => {
      const dd = el("dd");
      if (value instanceof Node) dd.append(value);
      else dd.textContent = value == null || value === "" ? "—" : String(value);
      facts.push(el("div", {}, el("dt", { text: label }), dd));
    };

    addFact("Клиент", booking.name || "Клиент не указан");
    const phoneHref = telHref(booking.phone);
    if (phoneHref) {
      addFact("Телефон", el("a", { className: "phone-link", href: phoneHref, text: booking.phone }));
    } else {
      addFact("Телефон", booking.phone || "—");
    }
    addFact("Услуга", booking.serviceName || "Услуга не указана");
    addFact("Стоимость и длительность", `${formatMoney(booking.price)} · ${formatDuration(booking.duration)}`);
    addFact("Дата и время", `${formatBookingDate(booking.date)}, ${booking.time || "—"}`);
    addFact("Статус", createBadge(booking.status));
    addFact("Создана", formatTimestamp(booking.createdAt));
    addFact("Обновлена", formatTimestamp(booking.updatedAt));

    dom.bookingFacts.replaceChildren(...facts);
  }

  function openBookingDialog(bookingId) {
    if (!isAppReady()) return;
    const booking = findBooking(bookingId);
    if (!booking) {
      toast("Заявка не найдена. Возможно, её уже удалили.", "error");
      return;
    }
    state.activeBookingId = booking.id;
    dom.bookingDialogEyebrow.textContent = "Карточка заявки";
    dom.bookingDialogTitle.textContent = `Заявка № ${booking.number == null ? "—" : booking.number}`;
    renderBookingFacts(booking);

    const comment = typeof booking.comment === "string" ? booking.comment.trim() : "";
    dom.bookingComment.textContent = comment || "Клиент не оставил комментарий.";
    dom.bookingComment.classList.toggle("is-empty", !comment);

    dom.bookingStatus.value = STATUS_LABELS[booking.status] ? booking.status : "new";
    dom.bookingNote.value = typeof booking.adminNote === "string" ? booking.adminNote : "";
    clearFormFieldErrors(dom.bookingForm);
    setFormError(dom.bookingFormError, "");
    dom.bookingDeleteBtn.disabled = false;
    dom.bookingDeleteBtn.textContent = "Удалить";
    dom.bookingSaveBtn.disabled = false;
    dom.bookingSaveBtn.textContent = "Сохранить";
    setDialogBusy(dom.bookingDialog, false);
    openDialog(dom.bookingDialog, dom.bookingStatus);
  }

  async function handleBookingSubmit(event) {
    event.preventDefault();
    if (!isAppReady() || isDialogBusy(dom.bookingDialog)) return;
    const booking = findBooking(state.activeBookingId);
    if (!booking) {
      toast("Заявка не найдена. Обновите список заявок.", "error");
      setDialogBusy(dom.bookingDialog, false);
      closeDialog(dom.bookingDialog);
      return;
    }

    clearFormFieldErrors(dom.bookingForm);
    setFormError(dom.bookingFormError, "");
    const status = STATUS_LABELS[dom.bookingStatus.value] ? dom.bookingStatus.value : "new";
    const adminNote = dom.bookingNote.value.trim();
    if (adminNote.length > 1000) {
      const message = "Заметка: не длиннее 1000 символов.";
      showInputError(dom.bookingNote, message);
      setFormError(dom.bookingFormError, message);
      dom.bookingNote.focus();
      return;
    }

    setDialogBusy(dom.bookingDialog, true);
    dom.bookingDeleteBtn.disabled = true;
    dom.bookingSaveBtn.disabled = true;
    dom.bookingSaveBtn.textContent = "Сохраняем…";

    try {
      const data = await requestJSON(`admin/bookings/${encodeURIComponent(booking.id)}`, {
        method: "PATCH",
        json: { status, adminNote },
        admin: true
      });
      if (!data || !data.booking || typeof data.booking.id !== "string") {
        throw new ApiError("Сервер вернул неполные данные заявки.", { status: 0 });
      }
      updateBookingInState(data.booking);
      setDialogBusy(dom.bookingDialog, false);
      closeDialog(dom.bookingDialog);
      updateSidebarBadge();
      if (state.section === "dashboard" || state.section === "bookings") renderCurrentView();
      toast(`Заявка № ${data.booking.number == null ? "" : data.booking.number} сохранена`.replace(/\s+/g, " "), "success");
    } catch (error) {
      if (state.view !== "app") return;
      if (isAuthError(error)) return;
      const message = error instanceof ApiError ? error.message : "Не удалось сохранить заявку.";
      setFormError(dom.bookingFormError, message);
    } finally {
      if (dom.bookingDialog.open) {
        setDialogBusy(dom.bookingDialog, false);
        dom.bookingDeleteBtn.disabled = false;
        dom.bookingSaveBtn.disabled = false;
        dom.bookingSaveBtn.textContent = "Сохранить";
      }
    }
  }

  async function deleteActiveBooking() {
    if (!isAppReady() || isDialogBusy(dom.bookingDialog)) return;
    const booking = findBooking(state.activeBookingId);
    if (!booking) {
      setDialogBusy(dom.bookingDialog, false);
      closeDialog(dom.bookingDialog);
      return;
    }

    const confirmed = await customConfirm({
      eyebrow: "Удаление заявки",
      title: `Удалить заявку № ${booking.number == null ? "" : booking.number}?`.replace(/\s+/g, " "),
      message: `Заявка клиента ${booking.name || "без имени"} будет удалена без возможности восстановления.`,
      confirmLabel: "Удалить заявку",
      cancelLabel: "Оставить",
      tone: "danger"
    });
    if (!confirmed || !isAppReady() || !dom.bookingDialog.open) return;

    clearFormFieldErrors(dom.bookingForm);
    setFormError(dom.bookingFormError, "");
    setDialogBusy(dom.bookingDialog, true);
    dom.bookingSaveBtn.disabled = true;
    dom.bookingDeleteBtn.disabled = true;
    dom.bookingDeleteBtn.textContent = "Удаляем…";

    try {
      await requestJSON(`admin/bookings/${encodeURIComponent(booking.id)}`, {
        method: "DELETE",
        admin: true
      });
      state.bookings = state.bookings.filter((item) => !item || item.id !== booking.id);
      setDialogBusy(dom.bookingDialog, false);
      closeDialog(dom.bookingDialog);
      updateSidebarBadge();
      if (state.section === "dashboard" || state.section === "bookings") renderCurrentView();
      toast("Заявка удалена", "success");
    } catch (error) {
      if (state.view !== "app") return;
      if (isAuthError(error)) return;
      if (error instanceof ApiError && error.status === 404) {
        state.bookings = state.bookings.filter((item) => !item || item.id !== booking.id);
        setDialogBusy(dom.bookingDialog, false);
        closeDialog(dom.bookingDialog);
        updateSidebarBadge();
        if (state.section === "dashboard" || state.section === "bookings") renderCurrentView();
        toast("Заявка уже была удалена", "info");
        return;
      }
      const message = error instanceof ApiError ? error.message : "Не удалось удалить заявку.";
      setFormError(dom.bookingFormError, message);
    } finally {
      if (dom.bookingDialog.open) {
        setDialogBusy(dom.bookingDialog, false);
        dom.bookingSaveBtn.disabled = false;
        dom.bookingDeleteBtn.disabled = false;
        dom.bookingDeleteBtn.textContent = "Удалить";
      }
    }
  }

  async function quickConfirmBooking(bookingId) {
    if (!isAppReady() || state.bookingQuickBusy) return;
    const booking = findBooking(bookingId);
    if (!booking) return;
    state.bookingQuickBusy = bookingId;
    if (state.section === "bookings") renderBookingResults();

    try {
      const data = await requestJSON(`admin/bookings/${encodeURIComponent(booking.id)}`, {
        method: "PATCH",
        json: { status: "confirmed" },
        admin: true
      });
      if (!data || !data.booking || typeof data.booking.id !== "string") {
        throw new ApiError("Сервер вернул неполные данные заявки.", { status: 0 });
      }
      updateBookingInState(data.booking);
      if (state.view === "app") {
        toast(`Заявка № ${data.booking.number == null ? "" : data.booking.number} подтверждена`.replace(/\s+/g, " "), "success");
      }
    } catch (error) {
      if (state.view !== "app") return;
      if (isAuthError(error)) return;
      if (error instanceof ApiError && error.status === 404) {
        state.bookings = state.bookings.filter((item) => !item || item.id !== bookingId);
        toast("Заявка не найдена. Возможно, её уже удалили.", "error");
      } else {
        const message = error instanceof ApiError ? error.message : "Попробуйте ещё раз.";
        toast(`Не удалось подтвердить заявку. ${message}`, "error");
      }
    } finally {
      state.bookingQuickBusy = null;
      if (state.view === "app" && isAppReady()) {
        updateSidebarBadge();
        if (state.section === "bookings" || state.section === "dashboard") renderCurrentView();
      }
    }
  }

  async function downloadBookingsCsv() {
    if (state.csvBusy) return;
    state.csvBusy = true;
    if (state.section === "bookings") renderBookings();
    else if (state.section === "dashboard") renderDashboard();

    try {
      let response;
      try {
        response = await fetch(apiUrl("admin/bookings.csv"), {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
          headers: { Accept: "text/csv" }
        });
      } catch {
        throw new ApiError(NETWORK_ERROR_MESSAGE, { status: 0, code: "network" });
      }

      if (!response.ok) {
        let message = defaultHttpMessage(response.status);
        let data = null;
        try {
          const text = await response.text();
          data = text ? JSON.parse(text) : null;
          if (data && typeof data.error === "string" && data.error.trim()) message = data.error.trim();
        } catch {
          data = null;
        }
        const error = new ApiError(message, { status: response.status, code: data && data.code ? data.code : null });
        if (response.status === 401) await handleUnauthorized();
        throw error;
      }

      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = "barberpro-bookings.csv";
      link.hidden = true;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
      toast("Файл с заявками скачан", "success");
    } catch (error) {
      if (state.view !== "app") return;
      if (error instanceof ApiError && error.status === 401) return;
      const message = error instanceof ApiError ? error.message : "Попробуйте ещё раз.";
      toast(`Не удалось скачать CSV. ${message}`, "error", { duration: 6000 });
    } finally {
      state.csvBusy = false;
      if (state.view === "app" && isAppReady()) {
        if (state.section === "bookings") renderBookings();
        else if (state.section === "dashboard") renderDashboard();
      }
    }
  }

  /* =========================================================
     Услуги
     ========================================================= */
  function getServices() {
    return Array.isArray(state.draft && state.draft.services) ? state.draft.services : [];
  }

  function moveListItem(list, index, delta) {
    const target = index + delta;
    if (!Array.isArray(list) || index < 0 || target < 0 || target >= list.length) return false;
    const item = list[index];
    list[index] = list[target];
    list[target] = item;
    return true;
  }

  function focusServiceAction(action, serviceId) {
    const view = dom.viewServices;
    if (!view) return;
    const button = $$("[data-action][data-service-id]", view).find((node) => (
      node.dataset.action === action && node.dataset.serviceId === serviceId && !node.disabled
    ));
    if (button) focusSoon(button);
  }

  function createServiceRow(service, index, total) {
    const active = service.active === true;
    const name = service.name || "Без названия";
    const order = el("div", { className: "service-order" },
      el("div", { className: "order-buttons" },
        el("button", {
          type: "button",
          className: "icon-btn",
          dataset: { action: "service-up", serviceId: service.id },
          disabled: index === 0,
          attrs: { "aria-label": `Переместить услугу «${name}» выше` }
        }, icon("arrowUp")),
        el("button", {
          type: "button",
          className: "icon-btn",
          dataset: { action: "service-down", serviceId: service.id },
          disabled: index === total - 1,
          attrs: { "aria-label": `Переместить услугу «${name}» ниже` }
        }, icon("arrowDown"))
      )
    );

    const main = el("div", { className: "service-main" },
      el("span", { className: "service-group", text: service.group || "Без группы" }),
      el("span", { className: "service-name", text: name })
    );

    const price = el("span", { className: "service-price", text: formatMoney(service.price) });
    const duration = el("span", { className: "service-duration", text: formatDuration(service.duration) });

    const visibility = el("div", { className: "service-visibility" },
      el("button", {
        type: "button",
        className: "switch",
        role: "switch",
        dataset: { action: "service-toggle", serviceId: service.id },
        attrs: {
          "aria-checked": String(active),
          "aria-label": `Показывать услугу «${name}» на сайте`
        }
      },
        el("span", { className: "switch-track", attrs: { "aria-hidden": "true" } },
          el("span", { className: "switch-thumb" })
        ),
        el("span", { className: "switch-label", text: active ? "На сайте" : "Скрыта" })
      )
    );

    const actions = el("div", { className: "service-actions" },
      el("button", {
        type: "button",
        className: "icon-btn",
        dataset: { action: "service-edit", serviceId: service.id },
        attrs: { "aria-label": `Изменить услугу «${name}»`, "aria-haspopup": "dialog" }
      }, icon("pencil")),
      el("button", {
        type: "button",
        className: "icon-btn icon-btn--danger",
        dataset: { action: "service-delete", serviceId: service.id },
        attrs: { "aria-label": `Удалить услугу «${name}»` }
      }, icon("trash"))
    );

    return el("div", {
      className: `service-row${active ? "" : " is-hidden"}`,
      dataset: { serviceId: service.id }
    }, order, main, price, duration, visibility, actions);
  }

  function renderServices() {
    const view = dom.viewServices;
    if (!view || !isAppReady()) return;
    const services = getServices();
    const activeCount = services.filter((service) => service && service.active === true).length;
    const limitReached = services.length >= MAX_SERVICES;

    const head = el("header", { className: "page-head" },
      el("div", { className: "page-head-copy" },
        el("p", { className: "eyebrow", text: "Прайс-лист" }),
        el("h1", { className: "page-title", text: "Услуги" }),
        el("p", { className: "page-sub", text: "Названия, цены, длительность и порядок в прайсе. Скрытые услуги остаются в списке, но не показываются на сайте и недоступны для записи." })
      ),
      el("div", { className: "page-actions" },
        el("button", {
          type: "button",
          className: "btn btn--primary",
          dataset: { action: "add-service" },
          disabled: limitReached
        }, icon("plus"), "Добавить услугу")
      )
    );

    const meta = el("div", { className: "list-meta" },
      el("span", {},
        "Активных услуг: ",
        el("strong", { text: String(activeCount) }),
        ` из ${services.length} · максимум ${MAX_SERVICES}`
      ),
      el("span", {
        text: limitReached
          ? "Достигнут лимит услуг — добавление недоступно."
          : "Порядок строк совпадает с порядком на сайте"
      })
    );

    const fragments = [head, meta];
    if (services.length === 0) {
      fragments.push(createEmptyState({
        iconName: "inbox",
        title: "В прайс-листе пока нет услуг",
        text: "Добавьте первую услугу: название, цену и длительность. Она сразу появится в черновике и на сайте после публикации.",
        actions: [
          el("button", {
            type: "button",
            className: "btn btn--primary",
            dataset: { action: "add-service" }
          }, icon("plus"), "Добавить услугу")
        ]
      }));
    } else {
      const ledger = el("div", { className: "ledger" },
        el("div", { className: "ledger-head", attrs: { "aria-hidden": "true" } },
          el("span", { text: "Порядок" }),
          el("span", { text: "Услуга" }),
          el("span", { text: "Цена" }),
          el("span", { text: "Время" }),
          el("span", { text: "Видимость" }),
          el("span", { text: "Действия" })
        ),
        services.map((service, index) => createServiceRow(service, index, services.length))
      );
      fragments.push(ledger);
    }

    view.replaceChildren(...fragments);
  }

  function moveService(serviceId, delta) {
    const services = getServices();
    const index = services.findIndex((service) => service && service.id === serviceId);
    if (index < 0) return;
    if (!moveListItem(services, index, delta)) return;
    syncDirty();
    renderServices();
    focusServiceAction(delta < 0 ? "service-up" : "service-down", serviceId);
  }

  function toggleService(serviceId) {
    const services = getServices();
    const service = services.find((item) => item && item.id === serviceId);
    if (!service) return;
    service.active = service.active !== true;
    syncDirty();
    renderServices();
    focusServiceAction("service-toggle", serviceId);
  }

  async function deleteServiceFlow(serviceId) {
    if (!isAppReady()) return;
    const services = getServices();
    const service = services.find((item) => item && item.id === serviceId);
    if (!service) return;
    const name = service.name || "Без названия";
    const confirmed = await customConfirm({
      eyebrow: "Удаление услуги",
      title: `Удалить услугу «${name}»?`,
      message: "Услуга исчезнет из прайс-листа после сохранения изменений. Уже созданные заявки не изменятся.",
      confirmLabel: "Удалить услугу",
      cancelLabel: "Оставить",
      tone: "danger"
    });
    if (!confirmed || !isAppReady() || state.section !== "services") {
      if (confirmed && isAppReady()) renderServices();
      return;
    }
    const current = getServices();
    const index = current.findIndex((item) => item && item.id === serviceId);
    if (index < 0) return;
    current.splice(index, 1);
    syncDirty();
    renderServices();
    toast("Услуга удалена из черновика. Сохраните изменения, чтобы опубликовать.", "info", { duration: 5000 });
  }

  function renderServiceGroupOptions() {
    if (!dom.serviceGroups) return;
    const existing = new Set($$("option", dom.serviceGroups).map((option) => option.value));
    const defaults = ["Стрижки", "Борода", "Уход"];
    for (const group of defaults) {
      if (!existing.has(group)) {
        dom.serviceGroups.append(el("option", { value: group }));
        existing.add(group);
      }
    }
    for (const service of getServices()) {
      const group = service && typeof service.group === "string" ? service.group.trim() : "";
      if (group && !existing.has(group)) {
        dom.serviceGroups.append(el("option", { value: group }));
        existing.add(group);
      }
    }
  }

  function openServiceDialog(serviceId = null) {
    if (!isAppReady()) return;
    const services = getServices();
    let existing = null;
    if (serviceId != null) {
      existing = services.find((service) => service && service.id === serviceId) || null;
      if (!existing) {
        toast("Услуга не найдена.", "error");
        return;
      }
    } else if (services.length >= MAX_SERVICES) {
      toast(`Достигнут лимит: не более ${MAX_SERVICES} услуг.`, "info");
      return;
    }

    state.serviceEditingId = existing ? existing.id : null;
    renderServiceGroupOptions();
    dom.serviceDialogTitle.textContent = existing ? "Изменить услугу" : "Новая услуга";
    dom.serviceSaveBtn.textContent = existing ? "Сохранить" : "Добавить услугу";
    dom.serviceGroup.value = existing && typeof existing.group === "string" ? existing.group : "";
    dom.serviceName.value = existing && typeof existing.name === "string" ? existing.name : "";
    dom.servicePrice.value = existing && existing.price != null ? String(existing.price) : "";
    dom.serviceDuration.value = existing && existing.duration != null ? String(existing.duration) : "";
    dom.serviceActive.checked = existing ? existing.active === true : true;

    clearFormFieldErrors(dom.serviceForm);
    setFormError(dom.serviceFormError, "");
    setDialogBusy(dom.serviceDialog, false);
    openDialog(dom.serviceDialog, dom.serviceGroup);
  }

  function handleServiceSubmit(event) {
    event.preventDefault();
    if (!isAppReady() || isDialogBusy(dom.serviceDialog)) return;
    clearFormFieldErrors(dom.serviceForm);
    setFormError(dom.serviceFormError, "");

    const errors = [];
    const fail = (input, message) => {
      showInputError(input, message);
      errors.push({ input, message });
    };

    const group = dom.serviceGroup.value.trim();
    if (!group) fail(dom.serviceGroup, "Укажите группу услуги.");
    else if (group.length > 60) fail(dom.serviceGroup, "Группа: не длиннее 60 символов.");

    const name = dom.serviceName.value.trim();
    if (!name) fail(dom.serviceName, "Укажите название услуги.");
    else if (name.length > 120) fail(dom.serviceName, "Название: не длиннее 120 символов.");

    const priceRaw = dom.servicePrice.value.trim();
    const price = Number(priceRaw);
    if (!priceRaw || !Number.isFinite(price) || !Number.isInteger(price) || price < 0 || price > 100000) {
      fail(dom.servicePrice, "Цена: целое число от 0 до 100 000.");
    }

    const durationRaw = dom.serviceDuration.value.trim();
    const duration = Number(durationRaw);
    if (!durationRaw || !Number.isFinite(duration) || !Number.isInteger(duration) || duration < 10 || duration > 240) {
      fail(dom.serviceDuration, "Длительность: целое число от 10 до 240 минут.");
    }

    if (errors.length > 0) {
      setFormError(dom.serviceFormError, "Проверьте заполненные поля.");
      errors[0].input.focus();
      return;
    }

    const services = getServices();
    const existing = state.serviceEditingId
      ? services.find((service) => service && service.id === state.serviceEditingId)
      : null;

    if (state.serviceEditingId && !existing) {
      setFormError(dom.serviceFormError, "Услуга не найдена. Закройте окно и обновите список.");
      return;
    }
    if (!existing && services.length >= MAX_SERVICES) {
      setFormError(dom.serviceFormError, `Не более ${MAX_SERVICES} услуг.`);
      return;
    }

    const active = dom.serviceActive.checked === true;
    if (existing) {
      existing.group = group;
      existing.name = name;
      existing.price = price;
      existing.duration = duration;
      existing.active = active;
    } else {
      const usedIds = new Set(services.map((service) => service && service.id).filter(Boolean));
      services.push({
        id: randomId("s", usedIds),
        group,
        name,
        price,
        duration,
        active
      });
    }

    closeDialog(dom.serviceDialog);
    syncDirty();
    renderServices();
    toast(existing ? "Услуга обновлена" : "Услуга добавлена", "success");
  }

  /* =========================================================
     Галерея
     ========================================================= */
  const galleryState = {
    editingId: null,
    source: "upload",
    file: null,
    width: null,
    height: null,
    objectUrl: null,
    stockKey: null,
    measuring: false,
    uploading: false,
    measureToken: 0
  };

  function getGallery() {
    return Array.isArray(state.draft && state.draft.gallery) ? state.draft.gallery : [];
  }

  function assetSrc(path) {
    if (typeof path !== "string" || !path) return "";
    if (path.startsWith("blob:")) return path;
    if (path.startsWith("/uploads/")) return path;
    if (path.startsWith("assets/")) return `../${path}`;
    if (path.startsWith("/assets/")) return `.${path}`;
    return "";
  }

  function findStockBySrc(src) {
    if (typeof src !== "string") return null;
    const direct = STOCK_PHOTOS.find((photo) => photo.src === src);
    if (direct) return direct;
    return STOCK_PHOTOS.find((photo) => src.endsWith(`/${photo.file}`)) || null;
  }

  function formatFileSize(bytes) {
    if (!Number.isFinite(bytes)) return "";
    if (bytes >= 1024 * 1024) {
      return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} МБ`;
    }
    return `${Math.max(1, Math.round(bytes / 1024))} КБ`;
  }

  function focusGalleryAction(action, galleryId) {
    const view = dom.viewGallery;
    if (!view) return;
    const button = $$("[data-action][data-gallery-id]", view).find((node) => (
      node.dataset.action === action && node.dataset.galleryId === galleryId && !node.disabled
    ));
    if (button) focusSoon(button);
  }

  function createGalleryCard(item, index, total) {
    const title = item.caption || item.alt || "Без подписи";
    const src = assetSrc(item.src);
    const fallback = el("span", { className: "thumb-fallback", text: "Фото недоступно" });
    const thumb = el("div", { className: "gallery-thumb" });
    if (src) {
      fallback.hidden = true;
      const img = el("img", {
        attrs: {
          src,
          alt: item.alt || title,
          loading: "lazy",
          decoding: "async"
        },
        on: {
          error: () => {
            img.classList.add("is-broken");
            fallback.hidden = false;
          }
        }
      });
      thumb.append(img, fallback);
    } else {
      thumb.append(fallback);
    }
    thumb.append(el("span", {
      className: "layout-tag",
      text: LAYOUT_LABELS[item.layout] || LAYOUT_LABELS.normal
    }));

    const order = el("div", { className: "order-buttons" },
      el("button", {
        type: "button",
        className: "icon-btn",
        dataset: { action: "gallery-up", galleryId: item.id },
        disabled: index === 0,
        attrs: { "aria-label": `Переместить фото «${title}» выше` }
      }, icon("arrowUp")),
      el("button", {
        type: "button",
        className: "icon-btn",
        dataset: { action: "gallery-down", galleryId: item.id },
        disabled: index === total - 1,
        attrs: { "aria-label": `Переместить фото «${title}» ниже` }
      }, icon("arrowDown"))
    );

    const actions = el("div", { className: "service-actions" },
      el("button", {
        type: "button",
        className: "icon-btn",
        dataset: { action: "gallery-edit", galleryId: item.id },
        attrs: { "aria-label": `Изменить фото «${title}»`, "aria-haspopup": "dialog" }
      }, icon("pencil")),
      el("button", {
        type: "button",
        className: "icon-btn icon-btn--danger",
        dataset: { action: "gallery-delete", galleryId: item.id },
        attrs: { "aria-label": `Удалить фото «${title}»` }
      }, icon("trash"))
    );

    return el("article", { className: "gallery-card", dataset: { galleryId: item.id } },
      thumb,
      el("div", { className: "gallery-card-body" },
        el("h3", { className: "gallery-card-title", text: title }),
        el("p", { className: "gallery-card-alt", text: `Описание: ${item.alt || "не указано"}` }),
        el("p", { className: "gallery-card-file", text: item.src || "Файл не указан" }),
        el("div", { className: "gallery-card-foot" }, order, actions)
      )
    );
  }

  function renderGallery() {
    const view = dom.viewGallery;
    if (!view || !isAppReady()) return;
    const gallery = getGallery();
    const limitReached = gallery.length >= MAX_GALLERY;

    const head = el("header", { className: "page-head" },
      el("div", { className: "page-head-copy" },
        el("p", { className: "eyebrow", text: "Фотографии" }),
        el("h1", { className: "page-title", text: "Галерея" }),
        el("p", { className: "page-sub", text: "Снимки в блоке работ: загрузите свои файлы или выберите готовые фото сайта. Порядок карточек совпадает с порядком на странице." })
      ),
      el("div", { className: "page-actions" },
        el("button", {
          type: "button",
          className: "btn btn--primary",
          dataset: { action: "gallery-add" },
          disabled: limitReached
        }, icon("plus"), "Добавить фото")
      )
    );

    const meta = el("div", { className: "list-meta" },
      el("span", {},
        "Фотографий: ",
        el("strong", { text: String(gallery.length) }),
        ` из ${MAX_GALLERY}`
      ),
      el("span", {
        text: limitReached
          ? "Достигнут лимит фотографий — добавление недоступно."
          : "JPG, PNG или WebP до 5 МБ · или готовые фото сайта"
      })
    );

    const fragments = [head, meta];
    if (gallery.length === 0) {
      fragments.push(createEmptyState({
        iconName: "image",
        title: "В галерее пока нет фотографий",
        text: "Добавьте первый снимок: фасад, рабочее место, зал или результат стрижки. Фото появится на сайте после сохранения.",
        actions: [
          el("button", {
            type: "button",
            className: "btn btn--primary",
            dataset: { action: "gallery-add" }
          }, icon("plus"), "Добавить фото")
        ]
      }));
    } else {
      const grid = el("div", { className: "gallery-admin-grid" },
        gallery.map((item, index) => createGalleryCard(item, index, gallery.length))
      );
      fragments.push(grid);
    }

    view.replaceChildren(...fragments);
  }

  function moveGalleryItem(galleryId, delta) {
    const gallery = getGallery();
    const index = gallery.findIndex((item) => item && item.id === galleryId);
    if (index < 0) return;
    if (!moveListItem(gallery, index, delta)) return;
    syncDirty();
    renderGallery();
    focusGalleryAction(delta < 0 ? "gallery-up" : "gallery-down", galleryId);
  }

  async function deleteGalleryFlow(galleryId) {
    if (!isAppReady()) return;
    const gallery = getGallery();
    const item = gallery.find((entry) => entry && entry.id === galleryId);
    if (!item) return;
    const title = item.caption || item.alt || "Без подписи";
    const confirmed = await customConfirm({
      eyebrow: "Удаление фотографии",
      title: `Удалить фото «${title}»?`,
      message: "Фотография исчезнет из галереи после сохранения изменений. Сам файл на диске не удаляется.",
      confirmLabel: "Удалить фото",
      cancelLabel: "Оставить",
      tone: "danger"
    });
    if (!confirmed || !isAppReady() || state.section !== "gallery") {
      if (confirmed && isAppReady()) renderGallery();
      return;
    }
    const current = getGallery();
    const index = current.findIndex((entry) => entry && entry.id === galleryId);
    if (index < 0) return;
    current.splice(index, 1);
    syncDirty();
    renderGallery();
    toast("Фото удалено из черновика. Сохраните изменения, чтобы опубликовать.", "info", { duration: 5000 });
  }

  function galleryExistingItem() {
    if (!galleryState.editingId) return null;
    return getGallery().find((item) => item && item.id === galleryState.editingId) || null;
  }

  function revokeGalleryObjectUrl() {
    if (galleryState.objectUrl) {
      URL.revokeObjectURL(galleryState.objectUrl);
      galleryState.objectUrl = null;
    }
  }

  function setGalleryInputsDisabled(disabled) {
    const controls = [
      dom.gallerySourceUpload, dom.gallerySourceStock, dom.galleryFile,
      dom.galleryCaption, dom.galleryLayout, dom.galleryAlt, dom.galleryLightboxCaption
    ];
    for (const control of controls) {
      if (control) control.disabled = Boolean(disabled);
    }
    for (const input of $$('input[name="gallery-stock"]', dom.galleryStockList)) {
      input.disabled = Boolean(disabled);
    }
  }

  function syncGalleryBusy() {
    const busy = galleryState.measuring || galleryState.uploading;
    setDialogBusy(dom.galleryDialog, busy);
    setGalleryInputsDisabled(galleryState.uploading);
    dom.gallerySaveBtn.disabled = busy;
    dom.gallerySaveBtn.textContent = galleryState.uploading
      ? "Загружаем фото…"
      : (galleryExistingItem() ? "Сохранить фото" : "Добавить фото");
  }

  function getGalleryPreviewData() {
    if (galleryState.source === "stock") {
      const photo = STOCK_PHOTOS.find((item) => item.key === galleryState.stockKey);
      if (!photo) return { src: "", width: null, height: null };
      return { src: assetSrc(photo.src), width: photo.width, height: photo.height };
    }
    if (galleryState.file) {
      return {
        src: galleryState.objectUrl || "",
        width: galleryState.width,
        height: galleryState.height
      };
    }
    const existing = galleryExistingItem();
    if (existing && !findStockBySrc(existing.src)) {
      const width = Number.isInteger(existing.width) ? existing.width : null;
      const height = Number.isInteger(existing.height) ? existing.height : null;
      return { src: assetSrc(existing.src), width, height };
    }
    return { src: "", width: null, height: null };
  }

  function renderGalleryPreview() {
    const data = getGalleryPreviewData();
    const hasSrc = Boolean(data.src);
    dom.galleryPreviewImg.hidden = !hasSrc;
    dom.galleryPreviewEmpty.hidden = hasSrc;
    if (hasSrc) {
      if (dom.galleryPreviewImg.getAttribute("src") !== data.src) {
        dom.galleryPreviewImg.setAttribute("src", data.src);
      }
      dom.galleryPreviewImg.setAttribute("alt", "Предпросмотр фотографии");
    } else {
      dom.galleryPreviewImg.removeAttribute("src");
      dom.galleryPreviewImg.setAttribute("alt", "");
    }

    let metaText = "";
    if (hasSrc) {
      if (galleryState.measuring) metaText = "Определяем размеры…";
      else if (data.width && data.height) metaText = `${data.width} × ${data.height} пикс.`;
    }
    dom.galleryPreviewMeta.textContent = metaText;
    dom.galleryPreviewMeta.hidden = !metaText;
  }

  function renderGallerySourcePanels() {
    const isUpload = galleryState.source === "upload";
    dom.galleryUploadPanel.hidden = !isUpload;
    dom.galleryStockPanel.hidden = isUpload;
    dom.gallerySourceUpload.checked = isUpload;
    dom.gallerySourceStock.checked = !isUpload;
  }

  function renderGalleryNote() {
    let note = "";
    const existing = galleryExistingItem();
    if (galleryState.source === "upload") {
      if (galleryState.file) {
        const parts = [`Выбрано: ${galleryState.file.name}`, formatFileSize(galleryState.file.size)];
        if (galleryState.measuring) parts.push("определяем размеры…");
        else if (galleryState.width && galleryState.height) parts.push(`${galleryState.width} × ${galleryState.height} пикс.`);
        note = parts.filter(Boolean).join(" · ");
      } else if (existing) {
        if (findStockBySrc(existing.src)) {
          note = "Сейчас используется готовое фото сайта. Выберите файл, чтобы заменить его после сохранения.";
        } else {
          note = `Текущее фото: ${existing.src}. Если не выбрать новый файл, оно останется без изменений.`;
        }
      }
    }
    dom.galleryCurrentNote.textContent = note;
    dom.galleryCurrentNote.hidden = !note;
  }

  function renderGalleryStockList() {
    const options = STOCK_PHOTOS.map((photo) => {
      const input = el("input", {
        type: "radio",
        name: "gallery-stock",
        value: photo.key,
        checked: galleryState.stockKey === photo.key
      });
      const thumb = el("span", { className: "stock-thumb" },
        el("img", {
          attrs: {
            src: assetSrc(photo.src),
            alt: "",
            loading: "lazy",
            decoding: "async"
          }
        })
      );
      return el("label", { className: "stock-option" },
        input,
        el("span", { className: "stock-card" },
          thumb,
          el("span", { className: "stock-name" },
            photo.label,
            el("span", { text: photo.file })
          )
        )
      );
    });
    dom.galleryStockList.replaceChildren(...options);
  }

  function clearGallerySourceErrors() {
    setFormError(dom.galleryImageError, "");
    setFormError(dom.galleryStockError, "");
  }

  function cleanupGalleryDialog() {
    galleryState.measureToken += 1;
    revokeGalleryObjectUrl();
    galleryState.editingId = null;
    galleryState.source = "upload";
    galleryState.file = null;
    galleryState.width = null;
    galleryState.height = null;
    galleryState.stockKey = null;
    galleryState.measuring = false;
    galleryState.uploading = false;
    if (dom.galleryFile) dom.galleryFile.value = "";
    if (dom.galleryDialog) setDialogBusy(dom.galleryDialog, false);
    if (dom.gallerySaveBtn) {
      dom.gallerySaveBtn.disabled = false;
      dom.gallerySaveBtn.textContent = "Добавить фото";
    }
    setGalleryInputsDisabled(false);
  }

  function openGalleryDialog(galleryId = null) {
    if (!isAppReady()) return;
    const gallery = getGallery();
    let existing = null;
    if (galleryId != null) {
      existing = gallery.find((item) => item && item.id === galleryId) || null;
      if (!existing) {
        toast("Фотография не найдена.", "error");
        return;
      }
    } else if (gallery.length >= MAX_GALLERY) {
      toast(`Достигнут лимит: не более ${MAX_GALLERY} фотографий.`, "info");
      return;
    }

    cleanupGalleryDialog();
    galleryState.editingId = existing ? existing.id : null;
    dom.galleryDialogTitle.textContent = existing ? "Изменить фото" : "Новое фото";
    dom.galleryCaption.value = existing && typeof existing.caption === "string" ? existing.caption : "";
    dom.galleryLayout.value = existing && LAYOUT_LABELS[existing.layout] ? existing.layout : "normal";
    dom.galleryAlt.value = existing && typeof existing.alt === "string" ? existing.alt : "";
    dom.galleryLightboxCaption.value = existing && typeof existing.lightboxCaption === "string" ? existing.lightboxCaption : "";

    if (existing) {
      const stock = findStockBySrc(existing.src);
      if (stock) {
        galleryState.source = "stock";
        galleryState.stockKey = stock.key;
      } else {
        galleryState.source = "upload";
      }
    } else {
      galleryState.source = "upload";
    }

    dom.galleryFile.value = "";
    clearFormFieldErrors(dom.galleryForm);
    clearGallerySourceErrors();
    setFormError(dom.galleryFormError, "");
    renderGalleryStockList();
    renderGallerySourcePanels();
    renderGalleryPreview();
    renderGalleryNote();
    syncGalleryBusy();
    const focusTarget = galleryState.source === "upload" ? dom.galleryFile : dom.gallerySourceStock;
    openDialog(dom.galleryDialog, focusTarget);
  }

  function selectGallerySource(nextSource) {
    if (galleryState.uploading) return;
    if (nextSource !== "upload" && nextSource !== "stock") return;
    galleryState.source = nextSource;
    clearGallerySourceErrors();
    setFormError(dom.galleryFormError, "");
    renderGallerySourcePanels();
    renderGalleryPreview();
    renderGalleryNote();
  }

  function selectGalleryStock(key) {
    if (galleryState.uploading) return;
    if (!STOCK_PHOTOS.some((photo) => photo.key === key)) return;
    galleryState.stockKey = key;
    galleryState.source = "stock";
    clearGallerySourceErrors();
    setFormError(dom.galleryFormError, "");
    renderGallerySourcePanels();
    renderGalleryPreview();
    renderGalleryNote();
  }

  function failGallerySelection(message) {
    if (galleryState.uploading) return;
    galleryState.measureToken += 1;
    revokeGalleryObjectUrl();
    galleryState.file = null;
    galleryState.width = null;
    galleryState.height = null;
    galleryState.measuring = false;
    if (dom.galleryFile) dom.galleryFile.value = "";
    setFormError(dom.galleryImageError, message);
    syncGalleryBusy();
    renderGalleryPreview();
    renderGalleryNote();
  }

  function handleGalleryFileChange() {
    if (galleryState.uploading) return;
    clearGallerySourceErrors();
    setFormError(dom.galleryFormError, "");
    const file = dom.galleryFile.files && dom.galleryFile.files[0] ? dom.galleryFile.files[0] : null;
    if (!file) {
      galleryState.measureToken += 1;
      revokeGalleryObjectUrl();
      galleryState.file = null;
      galleryState.width = null;
      galleryState.height = null;
      galleryState.measuring = false;
      syncGalleryBusy();
      renderGalleryPreview();
      renderGalleryNote();
      return;
    }
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      failGallerySelection("Поддерживаются только изображения JPG, PNG и WebP.");
      return;
    }
    if (file.size === 0) {
      failGallerySelection("Файл пустой. Выберите другое изображение.");
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      failGallerySelection(`Файл больше 5 МБ (${formatFileSize(file.size)}). Выберите изображение поменьше.`);
      return;
    }

    galleryState.measureToken += 1;
    const token = galleryState.measureToken;
    revokeGalleryObjectUrl();
    const objectUrl = URL.createObjectURL(file);
    galleryState.objectUrl = objectUrl;
    galleryState.file = file;
    galleryState.width = null;
    galleryState.height = null;
    galleryState.measuring = true;
    syncGalleryBusy();
    renderGalleryPreview();
    renderGalleryNote();

    const image = new Image();
    image.onload = () => {
      if (token !== galleryState.measureToken) return;
      const width = Number(image.naturalWidth);
      const height = Number(image.naturalHeight);
      if (!width || !height) {
        failGallerySelection("Не удалось определить размеры изображения. Выберите другой файл.");
        return;
      }
      galleryState.measuring = false;
      galleryState.width = width;
      galleryState.height = height;
      if (!dom.galleryDialog.open) return;
      syncGalleryBusy();
      renderGalleryPreview();
      renderGalleryNote();
    };
    image.onerror = () => {
      if (token !== galleryState.measureToken) return;
      failGallerySelection("Не удалось прочитать изображение. Выберите файл JPG, PNG или WebP.");
    };
    image.src = objectUrl;
  }

  async function handleGallerySubmit(event) {
    event.preventDefault();
    if (!isAppReady() || galleryState.measuring || galleryState.uploading) return;
    clearFormFieldErrors(dom.galleryForm);
    clearGallerySourceErrors();
    setFormError(dom.galleryFormError, "");

    const existing = galleryExistingItem();
    const gallery = getGallery();
    if (galleryState.editingId && !existing) {
      setFormError(dom.galleryFormError, "Фотография не найдена. Закройте окно и обновите список.");
      return;
    }
    if (!existing && gallery.length >= MAX_GALLERY) {
      setFormError(dom.galleryFormError, `Не более ${MAX_GALLERY} фотографий.`);
      return;
    }

    const alt = dom.galleryAlt.value.trim();
    const caption = dom.galleryCaption.value.trim();
    const lightboxCaption = dom.galleryLightboxCaption.value.trim();
    const layout = LAYOUT_LABELS[dom.galleryLayout.value] ? dom.galleryLayout.value : "normal";
    const errors = [];
    const fail = (input, message) => {
      showInputError(input, message);
      errors.push({ input, message });
    };

    if (!alt) fail(dom.galleryAlt, "Опишите, что изображено на фото.");
    else if (alt.length > 200) fail(dom.galleryAlt, "Описание: не длиннее 200 символов.");
    if (caption.length > 120) fail(dom.galleryCaption, "Подпись: не длиннее 120 символов.");
    if (lightboxCaption.length > 200) fail(dom.galleryLightboxCaption, "Подпись для просмотра: не длиннее 200 символов.");

    let stock = null;
    let uploadFile = null;
    if (galleryState.source === "stock") {
      stock = STOCK_PHOTOS.find((photo) => photo.key === galleryState.stockKey) || null;
      if (!stock) {
        setFormError(dom.galleryStockError, "Выберите готовое фото из списка.");
        errors.push({ input: dom.gallerySourceStock, message: "Выберите готовое фото из списка." });
      }
    } else {
      uploadFile = galleryState.file || null;
      if (uploadFile) {
        if (!ALLOWED_IMAGE_TYPES.includes(uploadFile.type)) {
          setFormError(dom.galleryImageError, "Поддерживаются только изображения JPG, PNG и WebP.");
          errors.push({ input: dom.galleryFile, message: "Неподдерживаемый тип файла." });
        } else if (uploadFile.size > MAX_UPLOAD_BYTES) {
          setFormError(dom.galleryImageError, "Файл больше 5 МБ. Выберите изображение поменьше.");
          errors.push({ input: dom.galleryFile, message: "Файл больше 5 МБ." });
        } else if (!galleryState.width || !galleryState.height) {
          setFormError(dom.galleryImageError, "Дождитесь определения размеров фото и попробуйте снова.");
          errors.push({ input: dom.galleryFile, message: "Не удалось определить размеры фото." });
        }
      } else if (!existing || findStockBySrc(existing.src)) {
        setFormError(dom.galleryImageError, "Выберите файл изображения или переключитесь на готовое фото сайта.");
        errors.push({ input: dom.galleryFile, message: "Выберите файл изображения." });
      }
    }

    if (errors.length > 0) {
      setFormError(dom.galleryFormError, "Проверьте заполненные поля и источник фото.");
      const first = errors.find((entry) => entry.input && !entry.input.disabled);
      if (first) focusSoon(first.input);
      return;
    }

    let uploaded = null;
    if (galleryState.source === "upload" && uploadFile) {
      galleryState.uploading = true;
      syncGalleryBusy();
      try {
        const data = await requestJSON("admin/upload", {
          method: "POST",
          rawBody: uploadFile,
          contentType: uploadFile.type,
          admin: true
        });
        if (!data || typeof data.url !== "string" || !/^\/uploads\/[^/]+$/.test(data.url)) {
          throw new ApiError("Сервер вернул некорректный адрес загруженного файла.", { status: 0 });
        }
        uploaded = { url: data.url, width: galleryState.width, height: galleryState.height };
      } catch (error) {
        if (state.view !== "app") return;
        galleryState.uploading = false;
        syncGalleryBusy();
        if (isAuthError(error)) return;
        const message = error instanceof ApiError ? error.message : "Не удалось загрузить изображение.";
        setFormError(dom.galleryImageError, message);
        setFormError(dom.galleryFormError, message);
        return;
      }
      galleryState.uploading = false;
    }

    const entry = {
      id: existing
        ? existing.id
        : randomId("g", new Set(gallery.map((item) => item && item.id).filter(Boolean))),
      src: "",
      alt,
      caption,
      lightboxCaption,
      layout
    };

    if (galleryState.source === "stock" && stock) {
      entry.src = stock.src;
      if (stock.webp) entry.webp = stock.webp;
      entry.width = stock.width;
      entry.height = stock.height;
    } else if (uploaded) {
      entry.src = uploaded.url;
      entry.width = uploaded.width;
      entry.height = uploaded.height;
    } else if (existing) {
      entry.src = existing.src;
      if (existing.webp) entry.webp = existing.webp;
      if (existing.width != null) entry.width = existing.width;
      if (existing.height != null) entry.height = existing.height;
    }

    if (existing) {
      const index = gallery.findIndex((item) => item && item.id === existing.id);
      if (index >= 0) gallery[index] = entry;
    } else {
      gallery.push(entry);
    }

    syncGalleryBusy();
    closeDialog(dom.galleryDialog);
    syncDirty();
    renderGallery();
    toast(existing ? "Фото обновлено" : "Фото добавлено", "success");
  }

  /* =========================================================
     Отзывы
     ========================================================= */
  function getReviews() {
    return Array.isArray(state.draft && state.draft.reviews) ? state.draft.reviews : [];
  }

  function focusReviewAction(action, reviewId) {
    const view = dom.viewReviews;
    if (!view) return;
    const button = $$("[data-action][data-review-id]", view).find((node) => (
      node.dataset.action === action && node.dataset.reviewId === reviewId && !node.disabled
    ));
    if (button) focusSoon(button);
  }

  function createReviewCard(review, index, total) {
    const author = review.author || "Без автора";
    const order = el("div", { className: "order-buttons" },
      el("button", {
        type: "button",
        className: "icon-btn",
        dataset: { action: "review-up", reviewId: review.id },
        disabled: index === 0,
        attrs: { "aria-label": `Переместить отзыв «${author}» выше` }
      }, icon("arrowUp")),
      el("button", {
        type: "button",
        className: "icon-btn",
        dataset: { action: "review-down", reviewId: review.id },
        disabled: index === total - 1,
        attrs: { "aria-label": `Переместить отзыв «${author}» ниже` }
      }, icon("arrowDown"))
    );

    const actions = el("div", { className: "service-actions" },
      el("button", {
        type: "button",
        className: "icon-btn",
        dataset: { action: "review-edit", reviewId: review.id },
        attrs: { "aria-label": `Изменить отзыв «${author}»`, "aria-haspopup": "dialog" }
      }, icon("pencil")),
      el("button", {
        type: "button",
        className: "icon-btn icon-btn--danger",
        dataset: { action: "review-delete", reviewId: review.id },
        attrs: { "aria-label": `Удалить отзыв «${author}»` }
      }, icon("trash"))
    );

    return el("article", { className: "review-card", dataset: { reviewId: review.id } },
      el("div", { className: "review-card-top" },
        el("span", { className: "review-index", text: String(index + 1).padStart(2, "0") }),
        el("span", { className: "review-source", text: review.source || "Источник не указан" })
      ),
      el("p", { className: "review-quote", text: review.text || "" }),
      el("p", { className: "review-author", text: author }),
      el("div", { className: "review-card-actions" }, order, actions)
    );
  }

  function renderReviews() {
    const view = dom.viewReviews;
    if (!view || !isAppReady()) return;
    const reviews = getReviews();
    const limitReached = reviews.length >= MAX_REVIEWS;

    const head = el("header", { className: "page-head" },
      el("div", { className: "page-head-copy" },
        el("p", { className: "eyebrow", text: "Репутация" }),
        el("h1", { className: "page-title", text: "Отзывы" }),
        el("p", { className: "page-sub", text: "Карточки отзывов на главной странице. Добавляйте свежие впечатления клиентов и меняйте порядок показа." })
      ),
      el("div", { className: "page-actions" },
        el("button", {
          type: "button",
          className: "btn btn--primary",
          dataset: { action: "review-add" },
          disabled: limitReached
        }, icon("plus"), "Добавить отзыв")
      )
    );

    const meta = el("div", { className: "list-meta" },
      el("span", {},
        "Отзывов: ",
        el("strong", { text: String(reviews.length) }),
        ` из ${MAX_REVIEWS}`
      ),
      el("span", {
        text: limitReached
          ? "Достигнут лимит отзывов — добавление недоступно."
          : "Порядок карточек совпадает с порядком на сайте"
      })
    );

    const hint = el("div", { className: "hint-note" },
      icon("info"),
      el("span", {},
        "Рейтинг и количество отзывов на сайте меняются в разделе ",
        el("button", { type: "button", dataset: { action: "go-reviews-settings" }, text: "«Настройки»" }),
        ". Здесь редактируются только сами карточки отзывов."
      )
    );

    const fragments = [head, meta, hint];
    if (reviews.length === 0) {
      fragments.push(createEmptyState({
        iconName: "inbox",
        title: "Отзывов пока нет",
        text: "Добавьте первый отзыв клиента: имя автора, источник и текст. Он появится на сайте после сохранения.",
        actions: [
          el("button", {
            type: "button",
            className: "btn btn--primary",
            dataset: { action: "review-add" }
          }, icon("plus"), "Добавить отзыв")
        ]
      }));
    } else {
      const grid = el("div", { className: "reviews-admin-grid" },
        reviews.map((review, index) => createReviewCard(review, index, reviews.length))
      );
      fragments.push(grid);
    }

    view.replaceChildren(...fragments);
  }

  function moveReview(reviewId, delta) {
    const reviews = getReviews();
    const index = reviews.findIndex((review) => review && review.id === reviewId);
    if (index < 0) return;
    if (!moveListItem(reviews, index, delta)) return;
    syncDirty();
    renderReviews();
    focusReviewAction(delta < 0 ? "review-up" : "review-down", reviewId);
  }

  async function deleteReviewFlow(reviewId) {
    if (!isAppReady()) return;
    const reviews = getReviews();
    const review = reviews.find((item) => item && item.id === reviewId);
    if (!review) return;
    const author = review.author || "Без автора";
    const confirmed = await customConfirm({
      eyebrow: "Удаление отзыва",
      title: `Удалить отзыв «${author}»?`,
      message: "Отзыв исчезнет с сайта после сохранения изменений. Это действие нельзя отменить после публикации.",
      confirmLabel: "Удалить отзыв",
      cancelLabel: "Оставить",
      tone: "danger"
    });
    if (!confirmed || !isAppReady() || state.section !== "reviews") {
      if (confirmed && isAppReady()) renderReviews();
      return;
    }
    const current = getReviews();
    const index = current.findIndex((item) => item && item.id === reviewId);
    if (index < 0) return;
    current.splice(index, 1);
    syncDirty();
    renderReviews();
    toast("Отзыв удалён из черновика. Сохраните изменения, чтобы опубликовать.", "info", { duration: 5000 });
  }

  function updateReviewTextCount() {
    if (dom.reviewTextCount && dom.reviewText) {
      dom.reviewTextCount.textContent = String(dom.reviewText.value.length);
    }
  }

  function openReviewDialog(reviewId = null) {
    if (!isAppReady()) return;
    const reviews = getReviews();
    let existing = null;
    if (reviewId != null) {
      existing = reviews.find((review) => review && review.id === reviewId) || null;
      if (!existing) {
        toast("Отзыв не найден.", "error");
        return;
      }
    } else if (reviews.length >= MAX_REVIEWS) {
      toast(`Достигнут лимит: не более ${MAX_REVIEWS} отзывов.`, "info");
      return;
    }

    state.reviewEditingId = existing ? existing.id : null;
    dom.reviewDialogTitle.textContent = existing ? "Изменить отзыв" : "Новый отзыв";
    dom.reviewSaveBtn.textContent = existing ? "Сохранить" : "Добавить отзыв";
    dom.reviewAuthor.value = existing && typeof existing.author === "string" ? existing.author : "";
    dom.reviewSource.value = existing && typeof existing.source === "string" ? existing.source : "2ГИС";
    dom.reviewText.value = existing && typeof existing.text === "string" ? existing.text : "";
    updateReviewTextCount();
    clearFormFieldErrors(dom.reviewForm);
    setFormError(dom.reviewFormError, "");
    setDialogBusy(dom.reviewDialog, false);
    openDialog(dom.reviewDialog, dom.reviewAuthor);
  }

  function handleReviewSubmit(event) {
    event.preventDefault();
    if (!isAppReady() || isDialogBusy(dom.reviewDialog)) return;
    clearFormFieldErrors(dom.reviewForm);
    setFormError(dom.reviewFormError, "");

    const errors = [];
    const fail = (input, message) => {
      showInputError(input, message);
      errors.push({ input, message });
    };

    const author = dom.reviewAuthor.value.trim();
    if (author.length < 2 || author.length > 60) {
      fail(dom.reviewAuthor, "Автор: от 2 до 60 символов.");
    }
    const sourceRaw = dom.reviewSource.value.trim();
    if (sourceRaw.length > 30) {
      fail(dom.reviewSource, "Источник: не длиннее 30 символов.");
    }
    const source = sourceRaw || "2ГИС";
    const text = dom.reviewText.value.trim();
    if (text.length < 5 || text.length > 700) {
      fail(dom.reviewText, "Текст отзыва: от 5 до 700 символов.");
    }

    if (errors.length > 0) {
      setFormError(dom.reviewFormError, "Проверьте заполненные поля.");
      errors[0].input.focus();
      return;
    }

    const reviews = getReviews();
    const existing = state.reviewEditingId
      ? reviews.find((review) => review && review.id === state.reviewEditingId)
      : null;
    if (state.reviewEditingId && !existing) {
      setFormError(dom.reviewFormError, "Отзыв не найден. Закройте окно и обновите список.");
      return;
    }
    if (!existing && reviews.length >= MAX_REVIEWS) {
      setFormError(dom.reviewFormError, `Не более ${MAX_REVIEWS} отзывов.`);
      return;
    }

    if (existing) {
      existing.author = author;
      existing.source = source;
      existing.text = text;
    } else {
      const usedIds = new Set(reviews.map((review) => review && review.id).filter(Boolean));
      reviews.push({
        id: randomId("r", usedIds),
        author,
        text,
        source
      });
    }

    closeDialog(dom.reviewDialog);
    syncDirty();
    renderReviews();
    toast(existing ? "Отзыв обновлён" : "Отзыв добавлен", "success");
  }

  /* =========================================================
     Ошибки полей и настройки
     ========================================================= */
  const SETTINGS_TEXT_RULES = {
    "shop.phone": { label: "Телефон", max: 40 },
    "shop.address": { label: "Адрес", max: 200 },
    "shop.city": { label: "Город", max: 100 },
    "shop.region": { label: "Регион", max: 150 },
    "shop.postalCode": { label: "Индекс", max: 20 },
    "shop.payment": { label: "Оплата", max: 200 },
    "shop.landmark": { label: "Ориентир", max: 250 },
    "hero.kicker": { label: "Надпись над заголовком", max: 200 },
    "hero.titleLine1": { label: "Первая строка заголовка", max: 100 },
    "hero.titleLine2": { label: "Вторая строка заголовка", max: 100 },
    "hero.lede": { label: "Вводный текст", max: 800 },
    "hero.featuredService": { label: "Услуга на фото", max: 120 },
    "about.lead": { label: "Лид", max: 600 },
    "about.paragraph1": { label: "Первый абзац", max: 2000 },
    "about.paragraph2": { label: "Второй абзац", max: 2000 },
    "booking.intro": { label: "Вступление", max: 1000 },
    "booking.successMessage": { label: "Сообщение об успехе", max: 500 }
  };

  const SETTINGS_URL_RULES = {
    "shop.twoGisUrl": { label: "Ссылка 2ГИС" },
    "shop.twoGisReviewsUrl": { label: "Ссылка на отзывы 2ГИС" },
    "shop.twoGisGalleryUrl": { label: "Ссылка на галерею 2ГИС" },
    "shop.directionsUrl": { label: "Ссылка на маршрут" }
  };

  const SETTINGS_TIME_RULES = {
    "shop.opensAt": { label: "Время открытия" },
    "shop.closesAt": { label: "Время закрытия" }
  };

  const SETTINGS_INT_RULES = {
    "shop.ratingsCount": { label: "Количество оценок", min: 0, max: 1000000000 },
    "shop.reviewsCount": { label: "Количество отзывов", min: 0, max: 1000000000 },
    "hero.featuredPrice": { label: "Цена на фото", min: 0, max: 100000 },
    "booking.maxDaysAhead": { label: "Горизонт записи", min: 1, max: 60 },
    "booking.slotStepMinutes": { label: "Шаг слотов", min: 30, max: 60, allowed: [30, 60] }
  };

  const SETTINGS_FLOAT_RULES = {
    "shop.rating": { label: "Рейтинг", min: 0, max: 5 }
  };

  const NUMERIC_SETTINGS_FIELDS = new Set([
    ...Object.keys(SETTINGS_INT_RULES),
    ...Object.keys(SETTINGS_FLOAT_RULES)
  ]);

  const SETTINGS_FIELD_PATHS = [
    ...Object.keys(SETTINGS_TEXT_RULES),
    ...Object.keys(SETTINGS_URL_RULES),
    ...Object.keys(SETTINGS_TIME_RULES),
    ...Object.keys(SETTINGS_INT_RULES),
    ...Object.keys(SETTINGS_FLOAT_RULES),
    "booking.enabled"
  ];

  function escapeSelectorValue(value) {
    if (window.CSS && typeof window.CSS.escape === "function") return window.CSS.escape(value);
    return String(value).replace(/["\\]/g, "\\$&");
  }

  function showInputError(input, message) {
    if (!input) return;
    if (message) input.setAttribute("aria-invalid", "true");
    else input.removeAttribute("aria-invalid");
    const container = input.closest ? input.closest(".field") : null;
    if (!container) return;
    let error = container.querySelector('.field-error[data-generated-error="true"]');
    if (message) {
      if (!error) {
        error = el("p", {
          className: "field-error",
          dataset: { generatedError: "true" }
        });
        container.append(error);
      }
      error.textContent = message;
      error.hidden = false;
    } else if (error) {
      error.remove();
    }
  }

  function clearFormFieldErrors(form) {
    if (!form) return;
    for (const control of $$("[aria-invalid]", form)) {
      control.removeAttribute("aria-invalid");
    }
    for (const error of $$('.field-error[data-generated-error="true"]', form)) {
      error.remove();
    }
  }

  function sectionForField(path) {
    if (typeof path !== "string") return null;
    if (path.startsWith("shop.") || path.startsWith("hero.") || path.startsWith("about.") || path.startsWith("booking.")) {
      return "settings";
    }
    if (path.startsWith("services")) return "services";
    if (path.startsWith("gallery")) return "gallery";
    if (path.startsWith("reviews")) return "reviews";
    return null;
  }

  function sanitizeFieldErrors(rawFields) {
    const clean = {};
    if (!rawFields || typeof rawFields !== "object" || Array.isArray(rawFields)) return clean;
    for (const [key, value] of Object.entries(rawFields)) {
      if (value == null) continue;
      clean[String(key)] = Array.isArray(value) ? value.join(", ") : String(value);
    }
    return clean;
  }

  function renderValidationBanner() {
    if (!dom.validationBanner) return;
    const entries = Object.entries(state.fieldErrors || {});
    const visible = state.view === "app" && isAppReady() && entries.length > 0;
    dom.validationBanner.hidden = !visible;
    if (!visible) {
      dom.validationList.replaceChildren();
      return;
    }
    const heading = dom.validationBanner.querySelector("strong");
    const description = dom.validationBanner.querySelector("p");
    if (heading) {
      heading.textContent = state.fieldErrorsSource === "client"
        ? "Проверьте заполненные поля"
        : "Сервер не принял изменения";
    }
    if (description) {
      description.textContent = "Исправьте отмеченные поля и сохраните снова.";
    }
    dom.validationList.replaceChildren(...entries.map(([path, message]) => (
      el("li", { text: message, dataset: { fieldPath: path } })
    )));
  }

  function getSettingsInput(path) {
    if (!dom.settingsForm) return null;
    return $$("[data-field]", dom.settingsForm).find((input) => input.dataset.field === path) || null;
  }

  function renderSettingsFieldErrors() {
    if (!dom.settingsForm) return;
    for (const input of $$("[data-field]", dom.settingsForm)) {
      const path = input.dataset.field;
      const message = state.fieldErrors && Object.prototype.hasOwnProperty.call(state.fieldErrors, path)
        ? state.fieldErrors[path]
        : "";
      showInputError(input, message);
    }
  }

  function focusFirstInvalidSetting() {
    if (!dom.settingsForm) return;
    const first = $$("[data-field]", dom.settingsForm).find((input) => (
      state.fieldErrors && Object.prototype.hasOwnProperty.call(state.fieldErrors, input.dataset.field)
    ));
    if (!first) return;
    try {
      first.scrollIntoView({ block: "center", behavior: "auto" });
    } catch {
      // Прокрутка не критична для фокуса.
    }
    focusSoon(first);
  }

  function applyFieldErrors(rawFields, source = "server") {
    state.fieldErrors = sanitizeFieldErrors(rawFields);
    state.fieldErrorsSource = source;
    const entries = Object.entries(state.fieldErrors);
    if (entries.length === 0) {
      if (isAppReady()) renderBanners();
      return;
    }
    const target = sectionForField(entries[0][0]);
    if (target && isAppReady()) {
      if (state.section !== target) {
        switchSection(target);
      } else {
        renderCurrentView();
      }
    } else if (isAppReady()) {
      renderBanners();
    }
    if (target === "settings") focusFirstInvalidSetting();
  }

  function clearFieldError(path) {
    if (!state.fieldErrors || !Object.prototype.hasOwnProperty.call(state.fieldErrors, path)) return;
    delete state.fieldErrors[path];
    const input = getSettingsInput(path);
    if (input) showInputError(input, "");
    renderValidationBanner();
  }

  function clearAllFieldErrors() {
    state.fieldErrors = {};
    state.fieldErrorsSource = "server";
    renderSettingsFieldErrors();
    renderValidationBanner();
  }

  function parseTimeMinutes(value) {
    if (typeof value !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value.trim())) return NaN;
    const [hours, minutes] = value.trim().split(":").map(Number);
    return hours * 60 + minutes;
  }

  function validateSettingsField(path) {
    const value = state.draft ? getPath(state.draft, path) : undefined;

    if (path === "booking.enabled") {
      return typeof value === "boolean" ? "" : "Онлайн-запись: ожидается переключатель.";
    }

    if (SETTINGS_TEXT_RULES[path]) {
      const { label, max } = SETTINGS_TEXT_RULES[path];
      if (typeof value !== "string") return `${label}: ожидается строка.`;
      const trimmed = value.trim();
      if (!trimmed) return `${label}: заполните поле.`;
      if (trimmed.length > max) return `${label}: не длиннее ${max} символов.`;
      return "";
    }

    if (SETTINGS_URL_RULES[path]) {
      const { label } = SETTINGS_URL_RULES[path];
      if (typeof value !== "string") return `${label}: ожидается ссылка https://.`;
      const trimmed = value.trim();
      if (!trimmed) return `${label}: заполните поле.`;
      if (trimmed.length > 1000) return `${label}: слишком длинная ссылка.`;
      try {
        const parsed = new URL(trimmed);
        if (parsed.protocol !== "https:" || !parsed.hostname) return `${label}: нужна ссылка https://.`;
      } catch {
        return `${label}: некорректная ссылка.`;
      }
      return "";
    }

    if (SETTINGS_TIME_RULES[path]) {
      const { label } = SETTINGS_TIME_RULES[path];
      if (typeof value !== "string" || parseTimeMinutes(value) !== parseTimeMinutes(value)) {
        return `${label}: укажите время в формате ЧЧ:ММ.`;
      }
      if (parseTimeMinutes(value) === Number.NaN || !Number.isFinite(parseTimeMinutes(value))) {
        return `${label}: укажите время в формате ЧЧ:ММ.`;
      }
      if (path === "shop.closesAt") {
        const opens = getPath(state.draft, "shop.opensAt");
        const opensMinutes = parseTimeMinutes(opens);
        const closesMinutes = parseTimeMinutes(value);
        if (Number.isFinite(opensMinutes) && Number.isFinite(closesMinutes) && closesMinutes <= opensMinutes) {
          return "Время закрытия должно быть позже времени открытия.";
        }
      }
      return "";
    }

    if (SETTINGS_INT_RULES[path]) {
      const { label, min, max, allowed } = SETTINGS_INT_RULES[path];
      if (typeof value !== "number" || !Number.isFinite(value) || !Number.isInteger(value)) {
        return `${label}: ожидается целое число.`;
      }
      if (value < min || value > max) {
        if (allowed) return `${label}: ${allowed.join(" или ")}.`;
        return `${label}: допустимо от ${min} до ${max}.`;
      }
      if (allowed && !allowed.includes(value)) return `${label}: ${allowed.join(" или ")}.`;
      return "";
    }

    if (SETTINGS_FLOAT_RULES[path]) {
      const { label, min, max } = SETTINGS_FLOAT_RULES[path];
      if (typeof value !== "number" || !Number.isFinite(value)) {
        return `${label}: ожидается число.`;
      }
      if (value < min || value > max) return `${label}: допустимо от ${min} до ${max}.`;
      return "";
    }

    return "";
  }

  function validateSettingsDraft() {
    const errors = {};
    for (const path of SETTINGS_FIELD_PATHS) {
      const message = validateSettingsField(path);
      if (message) errors[path] = message;
    }
    return errors;
  }

  function formatScheduleParts(shop) {
    const opens = shop && typeof shop.opensAt === "string" ? shop.opensAt.trim() : "";
    const closes = shop && typeof shop.closesAt === "string" ? shop.closesAt.trim() : "";
    if (!opens || !closes) return "Укажите время открытия и закрытия";
    return `Ежедневно, ${opens}–${closes}`;
  }

  function updateSchedulePreview() {
    if (!dom.schedulePreview || !state.draft) return;
    dom.schedulePreview.textContent = formatScheduleParts(state.draft.shop);
  }

  function populateSettings() {
    if (!dom.settingsForm || !state.draft) return;
    for (const input of $$("[data-field]", dom.settingsForm)) {
      const path = input.dataset.field;
      const value = getPath(state.draft, path);
      if (input.type === "checkbox") {
        input.checked = value === true;
      } else if (path === "booking.slotStepMinutes") {
        input.value = (value === 60 || value === "60") ? "60" : "30";
      } else if (value == null) {
        input.value = "";
      } else {
        input.value = String(value);
      }
    }
    updateSchedulePreview();
    renderSettingsFieldErrors();
  }

  function parseSettingsInputValue(input) {
    const path = input.dataset.field;
    if (input.type === "checkbox") return input.checked === true;
    if (path === "booking.slotStepMinutes") {
      const number = Number(input.value);
      return Number.isFinite(number) ? number : "";
    }
    if (NUMERIC_SETTINGS_FIELDS.has(path)) {
      const raw = input.value.trim();
      if (!raw) return "";
      const number = Number(raw);
      return Number.isFinite(number) ? number : "";
    }
    return input.value;
  }

  function handleSettingsInput(input) {
    if (!state.draft || !isAppReady() || !input || !input.dataset.field) return;
    const path = input.dataset.field;
    setPath(state.draft, path, parseSettingsInputValue(input));
    let errorsChanged = false;

    if (state.fieldErrors && Object.prototype.hasOwnProperty.call(state.fieldErrors, path)) {
      delete state.fieldErrors[path];
      showInputError(input, "");
      errorsChanged = true;
    }
    if (path === "shop.opensAt" || path === "shop.closesAt") {
      updateSchedulePreview();
      if (path === "shop.opensAt" && state.fieldErrors && Object.prototype.hasOwnProperty.call(state.fieldErrors, "shop.closesAt")) {
        delete state.fieldErrors["shop.closesAt"];
        const closeInput = getSettingsInput("shop.closesAt");
        if (closeInput) showInputError(closeInput, "");
        errorsChanged = true;
      }
    }
    if (errorsChanged) renderValidationBanner();
    syncDirty();
  }

  function handleSettingsBlur(input) {
    if (!state.draft || !isAppReady() || !input || !input.dataset.field) return;
    const path = input.dataset.field;
    const message = validateSettingsField(path);
    let errorsChanged = false;

    if (message) {
      if (!state.fieldErrors || !Object.prototype.hasOwnProperty.call(state.fieldErrors, path)) {
        if (!state.fieldErrors || Object.keys(state.fieldErrors).length === 0) {
          state.fieldErrorsSource = "client";
        }
        state.fieldErrors = state.fieldErrors || {};
        state.fieldErrors[path] = message;
        errorsChanged = true;
      }
      showInputError(input, message);
    } else if (state.fieldErrors && Object.prototype.hasOwnProperty.call(state.fieldErrors, path)) {
      delete state.fieldErrors[path];
      showInputError(input, "");
      errorsChanged = true;
    }

    if (path === "shop.opensAt") {
      const closeInput = getSettingsInput("shop.closesAt");
      const closeMessage = validateSettingsField("shop.closesAt");
      if (closeInput) {
        if (closeMessage) {
          if (!state.fieldErrors || state.fieldErrors["shop.closesAt"] !== closeMessage) {
            state.fieldErrors = state.fieldErrors || {};
            if (Object.keys(state.fieldErrors).length === 0) state.fieldErrorsSource = "client";
            state.fieldErrors["shop.closesAt"] = closeMessage;
            errorsChanged = true;
          }
          showInputError(closeInput, closeMessage);
        } else if (state.fieldErrors && Object.prototype.hasOwnProperty.call(state.fieldErrors, "shop.closesAt")) {
          delete state.fieldErrors["shop.closesAt"];
          showInputError(closeInput, "");
          errorsChanged = true;
        }
      }
    }

    if (errorsChanged) renderValidationBanner();
  }

  /* =========================================================
     Сохранение, конфликт, отмена и выход
     ========================================================= */
  async function saveDraft() {
    if (!isAppReady() || state.saving) return;
    if (!state.dirty) return;
    if (state.conflict) {
      toast("Сначала загрузите новую версию контента.", "info");
      return;
    }

    clearAllFieldErrors();
    const validationErrors = validateSettingsDraft();
    if (Object.keys(validationErrors).length > 0) {
      state.fieldErrors = validationErrors;
      state.fieldErrorsSource = "client";
      if (state.section !== "settings") switchSection("settings");
      else renderCurrentView();
      focusFirstInvalidSetting();
      toast("Проверьте отмеченные поля", "error");
      return;
    }

    state.saving = true;
    updateSavebar();
    const submitted = deepClone(state.draft);
    const expectedUpdatedAt = state.snapshot.updatedAt;

    try {
      const data = await requestJSON("admin/content", {
        method: "PUT",
        json: { content: submitted, expectedUpdatedAt },
        admin: true
      });
      if (state.view !== "app") return;
      const content = data && data.content;
      if (!isPlausibleContent(content)) {
        throw new ApiError("Сервер вернул контент в неожиданном формате.", { status: 0 });
      }

      const wasEditedDuringSave = !valuesEqual(state.draft, submitted);
      state.saving = false;
      state.snapshot = deepClone(content);
      if (wasEditedDuringSave) {
        state.draft.version = content.version;
        state.draft.updatedAt = content.updatedAt;
      } else {
        state.draft = deepClone(content);
      }
      state.conflict = null;
      state.fieldErrors = {};
      state.fieldErrorsSource = "server";
      syncDirty();
      renderCurrentView();
      updateSavebar();
      renderBanners();
      toast("Изменения опубликованы", "success");
      if (wasEditedDuringSave) {
        toast("Вы продолжали редактировать во время сохранения — новые правки остались в черновике.", "info", { duration: 6000 });
      }
    } catch (error) {
      if (state.view !== "app") return;
      state.saving = false;
      if (error instanceof ApiError && error.status === 401) {
        updateSavebar();
        return;
      }
      if (error instanceof ApiError && error.status === 409) {
        state.conflict = {
          error: error.message,
          serverContent: error.data && error.data.content ? error.data.content : null
        };
        updateSavebar();
        renderBanners();
        toast("Контент на сервере изменился. Загрузите новую версию.", "error", { duration: 6500 });
        return;
      }
      if (error instanceof ApiError && error.status === 422 && error.fields && Object.keys(error.fields).length > 0) {
        applyFieldErrors(error.fields, "server");
        updateSavebar();
        toast("Сервер не принял изменения. Проверьте отмеченные поля.", "error", { duration: 6000 });
        return;
      }
      updateSavebar();
      renderBanners();
      const message = error instanceof ApiError ? error.message : "Попробуйте ещё раз.";
      toast(`Не удалось сохранить изменения. ${message}`, "error", { duration: 6000 });
    }
  }

  function updateConflictBannerControls() {
    if (!dom.conflictReload) return;
    dom.conflictReload.disabled = Boolean(state.conflictLoading);
    dom.conflictReload.textContent = state.conflictLoading ? "Загружаем…" : "Загрузить заново";
  }

  async function reloadLatestContent() {
    if (!isAppReady() || state.conflictLoading || state.saving) return;
    const confirmed = await customConfirm({
      eyebrow: "Загрузка с сервера",
      title: "Загрузить актуальную версию?",
      message: "Несохранённые изменения черновика будут потеряны. С сервера загрузится последняя опубликованная версия контента.",
      confirmLabel: "Загрузить заново",
      cancelLabel: "Остаться",
      tone: "danger"
    });
    if (!confirmed || !isAppReady()) return;

    state.conflictLoading = true;
    updateConflictBannerControls();
    try {
      const content = await requestJSON("content", { auth: true });
      if (state.view !== "app") return;
      if (!isPlausibleContent(content)) {
        throw new ApiError("Сервер вернул контент в неожиданном формате.", { status: 0 });
      }
      state.snapshot = deepClone(content);
      state.draft = deepClone(content);
      state.dirty = false;
      state.conflict = null;
      state.fieldErrors = {};
      state.fieldErrorsSource = "server";
      state.saving = false;
      renderCurrentView();
      syncDirty();
      renderBanners();
      updateSidebarBadge();
      toast("Загружена актуальная версия контента", "success");
    } catch (error) {
      if (state.view !== "app") return;
      if (isAuthError(error)) return;
      const message = error instanceof ApiError ? error.message : "Попробуйте ещё раз.";
      toast(`Не удалось загрузить контент. ${message}`, "error", { duration: 6000 });
    } finally {
      state.conflictLoading = false;
      updateConflictBannerControls();
      if (state.view === "app" && isAppReady()) renderBanners();
    }
  }

  async function discardDraftChanges() {
    if (!isAppReady() || state.saving) return;
    if (!state.dirty && !state.conflict && Object.keys(state.fieldErrors || {}).length === 0) return;
    const confirmed = await customConfirm({
      eyebrow: "Отмена изменений",
      title: "Вернуть сохранённую версию?",
      message: "Все несохранённые правки в черновике будут потеряны. Черновик вернётся к последней опубликованной версии.",
      confirmLabel: "Отменить изменения",
      cancelLabel: "Продолжить редактирование",
      tone: "danger"
    });
    if (!confirmed || !isAppReady()) return;

    state.draft = deepClone(state.snapshot);
    state.dirty = false;
    state.conflict = null;
    state.fieldErrors = {};
    state.fieldErrorsSource = "server";
    state.saving = false;
    renderCurrentView();
    syncDirty();
    renderBanners();
    updateSavebar();
    toast("Несохранённые изменения отменены", "info");
  }

  function finishLogout(notice = "") {
    resetAppState();
    clearAuthFields();
    state.loggingOut = false;
    if (dom.logoutBtn) dom.logoutBtn.disabled = false;
    if (dom.logoutLabel) dom.logoutLabel.textContent = "Выйти";
    showAuthState("login", { notice, focus: true });
  }

  async function handleLogout() {
    if (state.loggingOut || state.view !== "app") return;
    if (isAppReady() && state.dirty) {
      const confirmed = await customConfirm({
        eyebrow: "Выход из панели",
        title: "Выйти без сохранения?",
        message: "В черновике есть несохранённые изменения. При выходе они будут потеряны.",
        confirmLabel: "Выйти без сохранения",
        cancelLabel: "Остаться",
        tone: "danger"
      });
      if (!confirmed || state.view !== "app") return;
    }

    state.loggingOut = true;
    dom.logoutBtn.disabled = true;
    dom.logoutLabel.textContent = "Выходим…";
    try {
      await requestJSON("admin/logout", {
        method: "POST",
        json: {},
        admin: true,
        auth: true
      });
      finishLogout("Вы вышли из панели управления.");
    } catch (error) {
      if (state.view !== "app") return;
      if (error instanceof ApiError && error.status === 401) {
        finishLogout("Вы вышли из панели управления.");
        return;
      }
      state.loggingOut = false;
      dom.logoutBtn.disabled = false;
      dom.logoutLabel.textContent = "Выйти";
      const message = error instanceof ApiError ? error.message : "Попробуйте ещё раз.";
      toast(`Не удалось выйти. ${message}`, "error", { duration: 6000 });
    }
  }

  /* =========================================================
     Диалоги
     ========================================================= */
  const dialogOpeners = new WeakMap();
  const APP_DIALOG_KEYS = ["bookingDialog", "serviceDialog", "galleryDialog", "reviewDialog"];

  function isDialogBusy(dialog) {
    return Boolean(dialog && dialog.dataset && dialog.dataset.busy === "true");
  }

  function setDialogBusy(dialog, busy) {
    if (!dialog) return;
    dialog.dataset.busy = busy ? "true" : "false";
    dialog.setAttribute("aria-busy", busy ? "true" : "false");
    for (const button of $$("[data-close-dialog]", dialog)) {
      button.disabled = Boolean(busy);
    }
  }

  function restoreFocusAfterDialog(dialog) {
    const opener = dialogOpeners.get(dialog) || null;
    dialogOpeners.delete(dialog);
    window.requestAnimationFrame(() => {
      if ($$("dialog[open]").length > 0) return;
      if (state.view !== "app" || !isAppReady()) return;
      if (opener && opener.isConnected && !opener.disabled && opener.getClientRects().length > 0) {
        try {
          opener.focus({ preventScroll: true });
        } catch {
          opener.focus();
        }
        return;
      }
      if (dom.mainContent) {
        try {
          dom.mainContent.focus({ preventScroll: true });
        } catch {
          dom.mainContent.focus();
        }
      }
    });
  }

  function handleDialogClosed(dialog) {
    if (dialog === dom.galleryDialog) cleanupGalleryDialog();
    if (dialog === dom.bookingDialog) state.activeBookingId = null;
    if (dialog === dom.serviceDialog) state.serviceEditingId = null;
    if (dialog === dom.reviewDialog) state.reviewEditingId = null;
    syncBodyModalClass();
    restoreFocusAfterDialog(dialog);
  }

  function openDialog(dialog, focusTarget) {
    if (!dialog || dialog.open) return;
    for (const key of APP_DIALOG_KEYS) {
      const other = dom[key];
      if (other && other !== dialog && other.open && !isDialogBusy(other)) {
        closeDialog(other);
      }
    }
    const active = document.activeElement;
    if (active instanceof HTMLElement && active !== document.body && active !== document.documentElement) {
      dialogOpeners.set(dialog, active);
    } else {
      dialogOpeners.delete(dialog);
    }
    dialog.showModal();
    syncBodyModalClass();
    if (focusTarget) focusSoon(focusTarget);
  }

  function closeDialog(dialog) {
    if (!dialog || !dialog.open) return;
    if (isDialogBusy(dialog)) return;
    dialog.close();
    syncBodyModalClass();
  }

  function closeAllDialogs() {
    const resolver = confirmResolver;
    confirmResolver = null;
    for (const dialog of $$("dialog[open]")) {
      try {
        dialog.close();
      } catch {
        // Диалог уже закрыт.
      }
    }
    syncBodyModalClass();
    if (typeof resolver === "function") resolver(false);
  }

  function settleConfirm(confirmed) {
    const resolve = confirmResolver;
    confirmResolver = null;
    const dialog = dom.confirmDialog;
    if (dialog && dialog.open) {
      dialog.dataset.result = confirmed ? "confirm" : "cancel";
      dialog.close(confirmed ? "confirm" : "cancel");
    }
    syncBodyModalClass();
    if (typeof resolve === "function") resolve(Boolean(confirmed));
  }

  function bindDialog(dialog, onClose) {
    if (!dialog) return;
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      if (dialog === dom.confirmDialog) {
        settleConfirm(false);
        return;
      }
      if (isDialogBusy(dialog)) return;
      closeDialog(dialog);
    });
    dialog.addEventListener("click", (event) => {
      if (event.target !== dialog) return;
      if (dialog === dom.confirmDialog) {
        settleConfirm(false);
        return;
      }
      if (isDialogBusy(dialog)) return;
      closeDialog(dialog);
    });
    dialog.addEventListener("close", () => {
      if (typeof onClose === "function") onClose();
    });
  }

  /* =========================================================
     Действия разделов
     ========================================================= */
  function focusSettingsField(path) {
    if (!isAppReady()) return;
    switchSection("settings");
    const input = getSettingsInput(path);
    if (!input) return;
    try {
      input.scrollIntoView({ block: "center", behavior: "auto" });
    } catch {
      // Прокрутка не критична.
    }
    focusSoon(input);
  }

  function resetBookingSearch() {
    if (!isAppReady() || state.section !== "bookings") return;
    state.bookingSearch = "";
    const input = $("#bookings-search", dom.viewBookings);
    if (!input) {
      renderBookings();
      return;
    }
    input.value = "";
    renderBookingResults();
    focusSoon(input);
  }

  function resetBookingFilters() {
    if (!isAppReady()) return;
    state.bookingFilter = "all";
    state.bookingSearch = "";
    if (state.section === "bookings") renderBookings();
  }

  function handleWorkspaceAction(target) {
    if (!target || !isAppReady()) return;
    const action = target.dataset.action;
    if (!action) return;

    switch (action) {
      case "add-service":
        if (state.section !== "services") switchSection("services");
        openServiceDialog(null);
        break;
      case "go-bookings":
        switchSection("bookings");
        break;
      case "open-booking":
        openBookingDialog(target.dataset.bookingId);
        break;
      case "download-csv":
        downloadBookingsCsv();
        break;
      case "go-booking-settings":
        focusSettingsField("booking.enabled");
        break;
      case "go-reviews-settings":
        focusSettingsField("shop.rating");
        break;
      case "retry-bookings":
      case "refresh-bookings":
        refreshBookings();
        break;
      case "booking-filter":
        setBookingFilter(target.dataset.filter);
        break;
      case "reset-booking-search":
        resetBookingSearch();
        break;
      case "reset-booking-filters":
        resetBookingFilters();
        break;
      case "quick-confirm":
        quickConfirmBooking(target.dataset.bookingId);
        break;
      case "service-up":
        moveService(target.dataset.serviceId, -1);
        break;
      case "service-down":
        moveService(target.dataset.serviceId, 1);
        break;
      case "service-toggle":
        toggleService(target.dataset.serviceId);
        break;
      case "service-edit":
        openServiceDialog(target.dataset.serviceId);
        break;
      case "service-delete":
        deleteServiceFlow(target.dataset.serviceId);
        break;
      case "gallery-add":
        openGalleryDialog(null);
        break;
      case "gallery-up":
        moveGalleryItem(target.dataset.galleryId, -1);
        break;
      case "gallery-down":
        moveGalleryItem(target.dataset.galleryId, 1);
        break;
      case "gallery-edit":
        openGalleryDialog(target.dataset.galleryId);
        break;
      case "gallery-delete":
        deleteGalleryFlow(target.dataset.galleryId);
        break;
      case "review-add":
        openReviewDialog(null);
        break;
      case "review-up":
        moveReview(target.dataset.reviewId, -1);
        break;
      case "review-down":
        moveReview(target.dataset.reviewId, 1);
        break;
      case "review-edit":
        openReviewDialog(target.dataset.reviewId);
        break;
      case "review-delete":
        deleteReviewFlow(target.dataset.reviewId);
        break;
      default:
        break;
    }
  }

  /* =========================================================
     Привязка событий и запуск
     ========================================================= */
  function cacheDom() {
    const byId = (id) => document.getElementById(id);
    Object.assign(dom, {
      toasts: byId("toasts"),

      authScreen: byId("auth-screen"),
      authLoading: byId("auth-loading"),
      authUnavailable: byId("auth-unavailable"),
      unavailableDetail: byId("unavailable-detail"),
      retrySession: byId("retry-session"),
      authSetup: byId("auth-setup"),
      setupForm: byId("setup-form"),
      setupPassword: byId("setup-password"),
      setupConfirm: byId("setup-confirm"),
      setupToggle: byId("setup-toggle-password"),
      setupError: byId("setup-error"),
      setupSubmit: byId("setup-submit"),
      authLogin: byId("auth-login"),
      loginForm: byId("login-form"),
      loginPassword: byId("login-password"),
      loginRemember: byId("login-remember"),
      loginToggle: byId("login-toggle-password"),
      loginError: byId("login-error"),
      loginNotice: byId("login-notice"),
      loginSubmit: byId("login-submit"),

      app: byId("app"),
      sidebar: byId("sidebar"),
      sidebarBackdrop: byId("sidebar-backdrop"),
      sidebarClose: byId("drawer-close"),
      menuBtn: byId("menu-btn"),
      logoutBtn: byId("logout-btn"),
      logoutLabel: byId("logout-label"),
      topbar: $(".topbar"),
      topbarBookings: byId("topbar-bookings"),
      topbarBookingsCount: byId("topbar-bookings-count"),
      navBookingsBadge: byId("nav-bookings-badge"),
      mainContent: byId("main-content"),
      appLoading: byId("app-loading"),
      appError: byId("app-error"),
      appErrorText: byId("app-error-text"),
      appRetry: byId("app-retry"),
      workspace: byId("workspace"),
      validationBanner: byId("validation-banner"),
      validationList: byId("validation-list"),
      validationClose: byId("validation-close"),
      conflictBanner: byId("conflict-banner"),
      conflictReload: byId("conflict-reload"),

      viewDashboard: byId("view-dashboard"),
      viewBookings: byId("view-bookings"),
      viewServices: byId("view-services"),
      viewGallery: byId("view-gallery"),
      viewReviews: byId("view-reviews"),
      viewSettings: byId("view-settings"),
      settingsForm: byId("settings-form"),
      schedulePreview: byId("schedule-preview"),

      savebar: byId("savebar"),
      savebarText: byId("savebar-text"),
      discardBtn: byId("discard-btn"),
      saveBtn: byId("save-btn"),

      bookingDialog: byId("booking-dialog"),
      bookingDialogEyebrow: byId("booking-dialog-eyebrow"),
      bookingDialogTitle: byId("booking-dialog-title"),
      bookingFacts: byId("booking-facts"),
      bookingComment: byId("booking-comment"),
      bookingForm: byId("booking-form"),
      bookingStatus: byId("booking-status"),
      bookingNote: byId("booking-note"),
      bookingFormError: byId("booking-form-error"),
      bookingDeleteBtn: byId("booking-delete-btn"),
      bookingSaveBtn: byId("booking-save-btn"),

      serviceDialog: byId("service-dialog"),
      serviceForm: byId("service-form"),
      serviceDialogTitle: byId("service-dialog-title"),
      serviceGroup: byId("service-group"),
      serviceGroups: byId("service-groups"),
      serviceName: byId("service-name"),
      servicePrice: byId("service-price"),
      serviceDuration: byId("service-duration"),
      serviceActive: byId("service-active"),
      serviceFormError: byId("service-form-error"),
      serviceSaveBtn: byId("service-save-btn"),

      galleryDialog: byId("gallery-dialog"),
      galleryForm: byId("gallery-form"),
      galleryDialogTitle: byId("gallery-dialog-title"),
      galleryPreview: byId("gallery-preview"),
      galleryPreviewEmpty: byId("gallery-preview-empty"),
      galleryPreviewImg: byId("gallery-preview-img"),
      galleryPreviewMeta: byId("gallery-preview-meta"),
      gallerySourceUpload: byId("gallery-source-upload"),
      gallerySourceStock: byId("gallery-source-stock"),
      galleryUploadPanel: byId("gallery-upload-panel"),
      galleryFile: byId("gallery-file"),
      galleryCurrentNote: byId("gallery-current-note"),
      galleryImageError: byId("gallery-image-error"),
      galleryStockPanel: byId("gallery-stock-panel"),
      galleryStockList: byId("gallery-stock-list"),
      galleryStockError: byId("gallery-stock-error"),
      galleryCaption: byId("gallery-caption"),
      galleryLayout: byId("gallery-layout"),
      galleryAlt: byId("gallery-alt"),
      galleryLightboxCaption: byId("gallery-lightbox-caption"),
      galleryFormError: byId("gallery-form-error"),
      gallerySaveBtn: byId("gallery-save-btn"),

      reviewDialog: byId("review-dialog"),
      reviewForm: byId("review-form"),
      reviewDialogTitle: byId("review-dialog-title"),
      reviewAuthor: byId("review-author"),
      reviewSource: byId("review-source"),
      reviewText: byId("review-text"),
      reviewTextCount: byId("review-text-count"),
      reviewFormError: byId("review-form-error"),
      reviewSaveBtn: byId("review-save-btn"),

      confirmDialog: byId("confirm-dialog"),
      confirmEyebrow: byId("confirm-dialog-eyebrow"),
      confirmTitle: byId("confirm-dialog-title"),
      confirmMessage: byId("confirm-dialog-message"),
      confirmCancel: byId("confirm-cancel"),
      confirmOk: byId("confirm-ok")
    });
  }

  function togglePasswordVisibility(button, inputs) {
    if (!button) return;
    const show = button.getAttribute("aria-pressed") !== "true";
    button.setAttribute("aria-pressed", String(show));
    button.textContent = show ? "Скрыть" : "Показать";
    for (const input of inputs) {
      if (input) input.type = show ? "text" : "password";
    }
  }

  function bindAuthEvents() {
    dom.retrySession.addEventListener("click", () => {
      checkSession({ focus: true });
    });
    dom.setupForm.addEventListener("submit", handleSetupSubmit);
    dom.loginForm.addEventListener("submit", handleLoginSubmit);

    dom.setupToggle.addEventListener("click", () => {
      togglePasswordVisibility(dom.setupToggle, [dom.setupPassword, dom.setupConfirm]);
    });
    dom.loginToggle.addEventListener("click", () => {
      togglePasswordVisibility(dom.loginToggle, [dom.loginPassword]);
    });

    dom.loginPassword.addEventListener("input", () => {
      if (dom.loginError.textContent) {
        setFormError(dom.loginError, "");
        dom.loginPassword.removeAttribute("aria-invalid");
      }
    });
    const clearSetupError = () => {
      if (dom.setupError.textContent) setFormError(dom.setupError, "");
      dom.setupPassword.removeAttribute("aria-invalid");
      dom.setupConfirm.removeAttribute("aria-invalid");
    };
    dom.setupPassword.addEventListener("input", clearSetupError);
    dom.setupConfirm.addEventListener("input", clearSetupError);
  }

  function bindShellEvents() {
    for (const item of $$(".nav-item[data-section]")) {
      item.addEventListener("click", () => {
        switchSection(item.dataset.section);
      });
    }
    for (const link of $$("[data-section-link]")) {
      link.addEventListener("click", (event) => {
        event.preventDefault();
        switchSection("dashboard");
      });
    }

    dom.menuBtn.addEventListener("click", () => {
      if (state.drawerOpen) closeDrawer(true);
      else openDrawer();
    });
    dom.sidebarClose.addEventListener("click", () => closeDrawer(true));
    dom.sidebarBackdrop.addEventListener("click", () => closeDrawer(true));
    dom.logoutBtn.addEventListener("click", handleLogout);

    dom.topbarBookings.addEventListener("click", () => {
      if (!isAppReady()) return;
      state.bookingFilter = "new";
      state.bookingSearch = "";
      switchSection("bookings");
    });

    dom.appRetry.addEventListener("click", () => {
      if (state.view === "app") loadAppData();
    });
    dom.conflictReload.addEventListener("click", reloadLatestContent);
    dom.saveBtn.addEventListener("click", saveDraft);
    dom.discardBtn.addEventListener("click", discardDraftChanges);
    dom.validationClose.addEventListener("click", () => {
      clearAllFieldErrors();
      renderBanners();
    });

    const handleLayoutChange = () => {
      if (!isMobileLayout() && state.drawerOpen) closeDrawer(false);
    };
    if (typeof mobileLayoutQuery.addEventListener === "function") {
      mobileLayoutQuery.addEventListener("change", handleLayoutChange);
    } else if (typeof mobileLayoutQuery.addListener === "function") {
      mobileLayoutQuery.addListener(handleLayoutChange);
    }
  }

  function findSettingsInput(target) {
    if (!(target instanceof Element)) return null;
    const input = target.closest("[data-field]");
    if (!input || !dom.settingsForm || !dom.settingsForm.contains(input)) return null;
    return input;
  }

  function bindSettingsEvents() {
    dom.settingsForm.addEventListener("input", (event) => {
      const input = findSettingsInput(event.target);
      if (input) handleSettingsInput(input);
    });
    dom.settingsForm.addEventListener("change", (event) => {
      const input = findSettingsInput(event.target);
      if (!input) return;
      if (input.tagName === "SELECT" || input.type === "checkbox") {
        handleSettingsInput(input);
      }
    });
    dom.settingsForm.addEventListener("focusout", (event) => {
      const input = findSettingsInput(event.target);
      if (input) handleSettingsBlur(input);
    });
  }

  function bindWorkspaceEvents() {
    dom.workspace.addEventListener("click", (event) => {
      const target = event.target instanceof Element ? event.target.closest("[data-action]") : null;
      if (!target || !dom.workspace.contains(target)) return;
      if (target.disabled) return;
      handleWorkspaceAction(target);
    });

    dom.viewBookings.addEventListener("input", (event) => {
      const target = event.target;
      if (!(target instanceof HTMLInputElement)) return;
      if (target.getAttribute("data-action") !== "booking-search") return;
      if (!isAppReady() || state.section !== "bookings") return;
      if (state.bookingSearch === target.value) return;
      state.bookingSearch = target.value;
      renderBookingResults();
    });
  }

  function bindDialogEvents() {
    for (const key of APP_DIALOG_KEYS) {
      bindDialog(dom[key], () => handleDialogClosed(dom[key]));
    }
    bindDialog(dom.confirmDialog, () => syncBodyModalClass());

    dom.bookingForm.addEventListener("submit", handleBookingSubmit);
    dom.bookingDeleteBtn.addEventListener("click", deleteActiveBooking);

    dom.serviceForm.addEventListener("submit", handleServiceSubmit);

    dom.galleryForm.addEventListener("submit", handleGallerySubmit);
    dom.galleryFile.addEventListener("change", handleGalleryFileChange);
    dom.gallerySourceUpload.addEventListener("change", () => {
      if (dom.gallerySourceUpload.checked) selectGallerySource("upload");
    });
    dom.gallerySourceStock.addEventListener("change", () => {
      if (dom.gallerySourceStock.checked) selectGallerySource("stock");
    });
    dom.galleryStockList.addEventListener("change", (event) => {
      const target = event.target;
      if (target instanceof HTMLInputElement && target.name === "gallery-stock") {
        selectGalleryStock(target.value);
      }
    });

    dom.reviewForm.addEventListener("submit", handleReviewSubmit);
    dom.reviewText.addEventListener("input", updateReviewTextCount);

    dom.confirmOk.addEventListener("click", () => settleConfirm(true));
    dom.confirmCancel.addEventListener("click", () => settleConfirm(false));
  }

  function bindGlobalEvents() {
    document.addEventListener("click", (event) => {
      const target = event.target instanceof Element ? event.target.closest("[data-close-dialog]") : null;
      if (!target || target.disabled) return;
      const dialog = target.closest("dialog");
      if (!dialog) return;
      if (dialog === dom.confirmDialog) {
        settleConfirm(false);
      } else {
        closeDialog(dialog);
      }
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && state.drawerOpen && !$("dialog[open]")) {
        closeDrawer(true);
        return;
      }
      if (state.view !== "app") return;
      const isSaveShortcut = (event.ctrlKey || event.metaKey)
        && !event.altKey
        && !event.shiftKey
        && typeof event.key === "string"
        && event.key.toLowerCase() === "s";
      if (!isSaveShortcut) return;
      event.preventDefault();
      if ($("dialog[open]")) return;
      if (isAppReady() && state.dirty && !state.saving) {
        saveDraft();
      }
    });

    window.addEventListener("beforeunload", (event) => {
      if (state.view === "app" && state.dirty) {
        event.preventDefault();
        event.returnValue = "";
        return "";
      }
      return undefined;
    });
  }

  function init() {
    cacheDom();
    bindAuthEvents();
    bindShellEvents();
    bindSettingsEvents();
    bindWorkspaceEvents();
    bindDialogEvents();
    bindGlobalEvents();
    checkSession({ focus: false });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
