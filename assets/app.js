(() => {
  "use strict";

  const SHOP_TZ = "Asia/Yekaterinburg";
  const DEFAULT_SCHEDULE = { opensAt: "10:00", closesAt: "21:00" };
  const DEFAULT_BOOKING = {
    enabled: true,
    intro: "Оставьте имя, телефон и удобное время. Это заявка: администратор свяжется с вами, уточнит детали и подтвердит визит.",
    successMessage: "Администратор перезвонит, чтобы подтвердить время визита.",
    slotStepMinutes: 60,
    maxDaysAhead: 30
  };
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

  const $ = (selector, context = document) => context.querySelector(selector);
  const $$ = (selector, context = document) => [...context.querySelectorAll(selector)];
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  let content = null;

  /* ------------------------------------------------------------------ */
  /* Formatting and shop-time helpers                                    */
  /* ------------------------------------------------------------------ */

  const parseMinutes = (value) => {
    if (!TIME_RE.test(String(value || ""))) return 0;
    const [hours, minutes] = String(value).split(":").map(Number);
    return hours * 60 + minutes;
  };

  const formatTime = (minutes) => {
    const hours = String(Math.floor(minutes / 60)).padStart(2, "0");
    const mins = String(minutes % 60).padStart(2, "0");
    return `${hours}:${mins}`;
  };

  const safeTime = (value, fallback) => (TIME_RE.test(String(value || "")) ? String(value) : fallback);

  const shopNow = (date = new Date()) => {
    try {
      const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: SHOP_TZ,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23"
      }).formatToParts(date);
      const get = (type) => parts.find((part) => part.type === type)?.value || "00";
      return {
        date: `${get("year")}-${get("month")}-${get("day")}`,
        minutes: Number(get("hour")) * 60 + Number(get("minute"))
      };
    } catch {
      const pad = (number) => String(number).padStart(2, "0");
      return {
        date: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
        minutes: date.getHours() * 60 + date.getMinutes()
      };
    }
  };

  const addDays = (dateStr, days) => {
    const [year, month, day] = dateStr.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1, day + days, 12));
    return date.toISOString().slice(0, 10);
  };

  const formatDateHuman = (dateStr) => {
    if (!DATE_RE.test(String(dateStr || ""))) return dateStr || "";
    try {
      const [year, month, day] = dateStr.split("-").map(Number);
      const date = new Date(Date.UTC(year, month - 1, day, 12));
      const dayMonth = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long", timeZone: "UTC" }).format(date);
      const weekday = new Intl.DateTimeFormat("ru-RU", { weekday: "short", timeZone: "UTC" }).format(date);
      return `${dayMonth}, ${weekday}`;
    } catch {
      return dateStr;
    }
  };

  const formatPrice = (value) => {
    const number = Math.max(0, Math.round(Number(value) || 0));
    return `${String(number).replace(/\B(?=(\d{3})+(?!\d))/g, " ")} ₽`;
  };

  const formatRating = (value) => {
    const number = Number(value);
    return Number.isFinite(number) ? number.toFixed(1).replace(".", ",") : "";
  };

  const phoneHref = (phone) => `tel:${String(phone || "").replace(/[^\d+]/g, "")}`;
  const safeExternalUrl = (value) => (typeof value === "string" && /^https:\/\//i.test(value) ? value : null);

  const getSchedule = () => ({
    opensAt: safeTime(content?.shop?.opensAt, DEFAULT_SCHEDULE.opensAt),
    closesAt: safeTime(content?.shop?.closesAt, DEFAULT_SCHEDULE.closesAt)
  });

  const getShopInfo = () => ({
    phone: (typeof content?.shop?.phone === "string" && content.shop.phone.trim()) || "+7 922 999-90-44"
  });

  const getBookingSettings = () => {
    const source = content?.booking && typeof content.booking === "object" ? content.booking : {};
    const step = Number(source.slotStepMinutes);
    const days = Number(source.maxDaysAhead);
    return {
      enabled: source.enabled !== false,
      intro: typeof source.intro === "string" && source.intro.trim() ? source.intro : DEFAULT_BOOKING.intro,
      successMessage: typeof source.successMessage === "string" && source.successMessage.trim() ? source.successMessage : DEFAULT_BOOKING.successMessage,
      slotStepMinutes: [30, 60].includes(step) ? step : DEFAULT_BOOKING.slotStepMinutes,
      maxDaysAhead: Number.isInteger(days) && days >= 1 && days <= 60 ? days : DEFAULT_BOOKING.maxDaysAhead
    };
  };

  const hoursLabel = () => {
    const { opensAt, closesAt } = getSchedule();
    return `Ежедневно, ${opensAt}–${closesAt}`;
  };

  const shortHours = () => {
    const { opensAt, closesAt } = getSchedule();
    const short = (value) => (value.endsWith(":00") ? value.slice(0, 2) : value);
    return `${short(opensAt)}–${short(closesAt)}`;
  };

  const setAll = (selector, value) => {
    if (value === null || value === undefined) return;
    const text = String(value);
    if (!text) return;
    $$(selector).forEach((element) => {
      element.textContent = text;
    });
  };

  /* ------------------------------------------------------------------ */
  /* Header and mobile navigation                                        */
  /* ------------------------------------------------------------------ */

  const header = $(".site-header");
  const nav = $("#site-nav");
  const navToggle = $(".nav-toggle");

  const updateHeader = () => {
    if (header) header.classList.toggle("is-scrolled", window.scrollY > 12);
  };
  updateHeader();
  window.addEventListener("scroll", updateHeader, { passive: true });

  const setMenu = (open, returnFocus = false) => {
    if (!nav || !navToggle) return;
    nav.classList.toggle("is-open", open);
    navToggle.setAttribute("aria-expanded", String(open));
    navToggle.setAttribute("aria-label", open ? "Закрыть меню" : "Открыть меню");
    document.body.classList.toggle("nav-open", open);
    if (!open && returnFocus) navToggle.focus();
  };

  if (nav && navToggle) {
    navToggle.addEventListener("click", () => {
      setMenu(navToggle.getAttribute("aria-expanded") !== "true");
    });

    nav.querySelectorAll("a").forEach((link) => {
      link.addEventListener("click", () => setMenu(false));
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && nav.classList.contains("is-open")) {
        setMenu(false, true);
      }
    });

    document.addEventListener("click", (event) => {
      if (!nav.classList.contains("is-open")) return;
      if (header && !header.contains(event.target)) setMenu(false);
    });

    window.matchMedia("(min-width: 981px)").addEventListener("change", (event) => {
      if (event.matches) setMenu(false);
    });
  }

  /* ------------------------------------------------------------------ */
  /* Open / closed status                                                */
  /* ------------------------------------------------------------------ */

  const statusText = $("[data-open-status]");
  const statusDot = $("[data-status-dot]");

  const updateOpenStatus = () => {
    if (!statusText) return;
    const { opensAt, closesAt } = getSchedule();
    const opens = parseMinutes(opensAt);
    const closes = parseMinutes(closesAt);
    const now = shopNow();
    const isOpen = now.minutes >= opens && now.minutes < closes;

    if (isOpen) {
      statusText.textContent = `Сейчас открыто · до ${closesAt}`;
    } else if (now.minutes < opens) {
      statusText.textContent = `Сейчас закрыто · откроемся в ${opensAt}`;
    } else {
      statusText.textContent = `Сейчас закрыто · завтра с ${opensAt}`;
    }
    if (statusDot) statusDot.classList.toggle("is-open", isOpen);
  };
  updateOpenStatus();
  window.setInterval(updateOpenStatus, 60000);

  /* Current year in the footer */
  document.querySelectorAll("[data-year]").forEach((node) => {
    node.textContent = String(new Date().getFullYear());
  });

  /* Reveal sections once, without hiding content if JS fails midway */
  const revealElements = [...document.querySelectorAll("[data-reveal]")];
  if (revealElements.length && "IntersectionObserver" in window && !reduceMotion.matches) {
    const groups = new Map();
    revealElements.forEach((element) => {
      element.classList.add("reveal");
      const parent = element.parentElement;
      if (parent) {
        const index = groups.get(parent) || 0;
        if (index > 0) element.style.setProperty("--reveal-delay", `${Math.min(index * 70, 210)}ms`);
        groups.set(parent, index + 1);
      }
    });

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        });
      },
      { threshold: 0.08, rootMargin: "0px 0px -40px" }
    );

    revealElements.forEach((element) => observer.observe(element));
  }

  /* ------------------------------------------------------------------ */
  /* Gallery lightbox (event delegation keeps it working after re-render) */
  /* ------------------------------------------------------------------ */

  const lightbox = $("#lightbox");
  if (lightbox && typeof lightbox.showModal === "function") {
    const lightboxImage = lightbox.querySelector("[data-lightbox-image]");
    const lightboxCaption = lightbox.querySelector("[data-lightbox-caption]");
    const lightboxCounter = lightbox.querySelector("[data-lightbox-counter]");
    const closeButton = lightbox.querySelector("[data-lightbox-close]");
    const previousButton = lightbox.querySelector("[data-lightbox-prev]");
    const nextButton = lightbox.querySelector("[data-lightbox-next]");
    let currentIndex = 0;
    let lastTrigger = null;

    const currentGalleryLinks = () => $$("[data-gallery]");

    const showPhoto = (index) => {
      const links = currentGalleryLinks();
      if (!links.length) return;
      currentIndex = (index + links.length) % links.length;
      const link = links[currentIndex];
      const picture = link.querySelector("img");
      const caption = link.dataset.caption || picture?.alt || "";
      if (lightboxImage) {
        lightboxImage.src = link.getAttribute("href") || link.href;
        lightboxImage.alt = picture?.alt || caption;
      }
      if (lightboxCaption) lightboxCaption.textContent = caption;
      if (lightboxCounter) lightboxCounter.textContent = `${currentIndex + 1} / ${links.length}`;
    };

    const openPhoto = (index, trigger) => {
      lastTrigger = trigger;
      showPhoto(index);
      if (!lightbox.open) lightbox.showModal();
      document.body.classList.add("lightbox-open");
      closeButton?.focus();
    };

    const closePhoto = () => {
      if (lightbox.open) lightbox.close();
    };

    document.addEventListener("click", (event) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target.closest?.("[data-gallery]");
      if (!link) return;
      const links = currentGalleryLinks();
      const index = links.indexOf(link);
      if (index < 0) return;
      event.preventDefault();
      openPhoto(index, link);
    });

    closeButton?.addEventListener("click", closePhoto);
    previousButton?.addEventListener("click", () => showPhoto(currentIndex - 1));
    nextButton?.addEventListener("click", () => showPhoto(currentIndex + 1));

    lightbox.addEventListener("click", (event) => {
      if (event.target === lightbox) closePhoto();
    });

    lightbox.addEventListener("keydown", (event) => {
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        showPhoto(currentIndex - 1);
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        showPhoto(currentIndex + 1);
      }
    });

    lightbox.addEventListener("close", () => {
      document.body.classList.remove("lightbox-open");
      lastTrigger?.focus();
    });
  }

  /* ------------------------------------------------------------------ */
  /* Content hydration                                                   */
  /* ------------------------------------------------------------------ */

  const renderServices = (services) => {
    const grid = $("#price-grid");
    if (!grid) return;
    const groups = new Map();
    services
      .filter((service) => service && service.active !== false)
      .forEach((service) => {
        const group = String(service.group || "Услуги").trim() || "Услуги";
        if (!groups.has(group)) groups.set(group, []);
        groups.get(group).push(service);
      });

    const fragment = document.createDocumentFragment();
    groups.forEach((items, groupName) => {
      const group = document.createElement("div");
      group.className = "price-group";
      const heading = document.createElement("h3");
      heading.textContent = groupName;
      const list = document.createElement("ul");
      list.className = "price-list";
      items.forEach((service) => {
        const row = document.createElement("li");
        const name = document.createElement("span");
        name.textContent = String(service.name || "");
        const price = document.createElement("strong");
        price.textContent = formatPrice(service.price);
        row.append(name, price);
        list.append(row);
      });
      group.append(heading, list);
      fragment.append(group);
    });
    grid.replaceChildren(fragment);
  };

  const renderGallery = (gallery) => {
    const grid = $("#gallery-grid");
    if (!grid) return;
    const fragment = document.createDocumentFragment();
    const items = gallery.filter((item) => item && item.src);
    items.forEach((item) => {
      const layout = ["normal", "wide", "tall"].includes(item.layout) ? item.layout : "normal";
      const link = document.createElement("a");
      link.className = `gallery-item gallery-item--${layout}`;
      link.href = item.src;
      link.dataset.gallery = "";
      link.dataset.caption = item.lightboxCaption || item.caption || item.alt || "";
      link.setAttribute("aria-haspopup", "dialog");

      const picture = document.createElement("picture");
      if (item.webp) {
        const source = document.createElement("source");
        source.type = "image/webp";
        source.srcset = item.webp;
        picture.append(source);
      }
      const image = document.createElement("img");
      image.src = item.src;
      image.alt = item.alt || "";
      if (item.width) image.width = Number(item.width) || 900;
      if (item.height) image.height = Number(item.height) || 1200;
      image.loading = "lazy";
      image.decoding = "async";
      picture.append(image);

      const caption = document.createElement("span");
      caption.className = "gallery-caption";
      caption.textContent = item.caption || "";

      link.append(picture, caption);
      fragment.append(link);
    });
    grid.replaceChildren(fragment);
    if (!items.length) {
      const empty = document.createElement("p");
      empty.className = "gallery-empty";
      empty.textContent = "Фотографии скоро появятся.";
      grid.append(empty);
    }
  };

  const renderReviews = (reviews) => {
    const container = $("#quotes");
    if (!container) return;
    const fragment = document.createDocumentFragment();
    const items = reviews.filter((review) => review && review.text);
    items.forEach((review) => {
      const figure = document.createElement("figure");
      figure.className = "quote";
      const quote = document.createElement("blockquote");
      quote.textContent = String(review.text || "");
      const caption = document.createElement("figcaption");
      caption.append(document.createTextNode(String(review.author || "")));
      const source = document.createElement("span");
      source.textContent = String(review.source || "2ГИС");
      caption.append(" ", source);
      figure.append(quote, caption);
      fragment.append(figure);
    });
    container.replaceChildren(fragment);
    if (!items.length) {
      const empty = document.createElement("p");
      empty.className = "quotes-empty";
      empty.textContent = "Здесь появятся отзывы гостей барбершопа.";
      container.append(empty);
    }
  };

  const applyContent = (data) => {
    if (!data || typeof data !== "object") return;
    const shop = data.shop && typeof data.shop === "object" ? data.shop : {};
    const hero = data.hero && typeof data.hero === "object" ? data.hero : {};
    const about = data.about && typeof data.about === "object" ? data.about : {};

    if (typeof shop.phone === "string" && shop.phone.trim()) {
      setAll("[data-phone-text]", shop.phone);
      $$("[data-phone-link]").forEach((link) => link.setAttribute("href", phoneHref(shop.phone)));
    }

    setAll("[data-shop-hours]", hoursLabel());
    setAll("[data-hours-short]", shortHours());
    setAll("[data-opens-at]", getSchedule().opensAt);
    setAll("[data-closes-at]", getSchedule().closesAt);
    setAll("[data-shop-address]", shop.address);
    setAll("[data-shop-city]", shop.city);
    if (typeof shop.city === "string" || typeof shop.region === "string") {
      setAll("[data-shop-city-region]", [shop.city, shop.region, shop.postalCode].filter(Boolean).join(", "));
    }
    setAll("[data-shop-payment]", shop.payment);
    setAll("[data-shop-landmark]", shop.landmark);
    if (shop.rating !== undefined && shop.rating !== null) setAll("[data-rating]", formatRating(shop.rating));
    if (shop.ratingsCount !== undefined) setAll("[data-ratings-count]", shop.ratingsCount);
    if (shop.reviewsCount !== undefined) setAll("[data-reviews-count]", shop.reviewsCount);

    const linkMap = [
      ["[data-2gis-link]", shop.twoGisUrl],
      ["[data-2gis-reviews-link]", shop.twoGisReviewsUrl],
      ["[data-2gis-gallery-link]", shop.twoGisGalleryUrl],
      ["[data-directions-link]", shop.directionsUrl]
    ];
    linkMap.forEach(([selector, url]) => {
      const safe = safeExternalUrl(url);
      if (!safe) return;
      $$(selector).forEach((link) => link.setAttribute("href", safe));
    });

    setAll("[data-hero-kicker]", hero.kicker);
    setAll("[data-hero-title-line1]", hero.titleLine1);
    setAll("[data-hero-title-line2]", hero.titleLine2);
    setAll("[data-hero-lede]", hero.lede);
    setAll("[data-featured-service]", hero.featuredService);
    if (hero.featuredPrice !== undefined && hero.featuredPrice !== null) {
      setAll("[data-featured-price]", formatPrice(hero.featuredPrice));
    }

    setAll("[data-about-lead]", about.lead);
    setAll("[data-about-p1]", about.paragraph1);
    setAll("[data-about-p2]", about.paragraph2);

    if (Array.isArray(data.services)) renderServices(data.services);
    if (Array.isArray(data.gallery)) renderGallery(data.gallery);
    if (Array.isArray(data.reviews)) renderReviews(data.reviews);
    if (typeof data.booking?.intro === "string") setAll("[data-booking-intro]", data.booking.intro);
  };

  /* ------------------------------------------------------------------ */
  /* Booking form                                                        */
  /* ------------------------------------------------------------------ */

  const initBooking = () => {
    const form = $("#booking-form");
    const section = $("[data-booking-section]");
    if (!form || !section) return { refresh() {} };

    const serviceSelect = $("#booking-service");
    const dateInput = $("#booking-date");
    const slotsGrid = $("#booking-slots");
    const slotNote = $("[data-slot-note]");
    const nameInput = $("#booking-name");
    const phoneInput = $("#booking-phone");
    const commentInput = $("#booking-comment");
    const consentInput = form.querySelector('[name="consent"]');
    const statusElement = $("[data-booking-status]");
    const submitButton = $("[data-submit-button]");
    const submitLabel = $("[data-submit-label]");
    const successPanel = $("[data-booking-success]");
    const successTitle = $("[data-success-title]");
    const successMessage = $("[data-booking-success-message]");
    const successSummary = $("[data-success-summary]");
    const resetButton = $("[data-booking-reset]");

    let selectedTime = "";
    let slots = [];
    let slotRequestId = 0;
    let slotsController = null;
    let submitting = false;

    const fallbackServices = () => {
      if (!serviceSelect) return [];
      return [...serviceSelect.options].map((option) => ({
        id: option.value,
        name: option.textContent.split(" — ")[0],
        price: Number(option.dataset.price) || 0,
        duration: Number(option.dataset.duration) || 45,
        active: true
      }));
    };

    const getActiveServices = () => {
      if (content && Array.isArray(content.services)) {
        return content.services.filter((service) => service && service.active !== false);
      }
      return fallbackServices();
    };

    const selectedService = () => getActiveServices().find((service) => service.id === serviceSelect?.value) || getActiveServices()[0];

    const generateSlotsLocal = (service, dateStr, now = shopNow()) => {
      const { opensAt, closesAt } = getSchedule();
      const opens = parseMinutes(opensAt);
      const closes = parseMinutes(closesAt);
      const step = getBookingSettings().slotStepMinutes;
      const duration = Math.max(10, Number(service?.duration) || 45);
      const result = [];
      for (let start = opens; start + duration <= closes; start += step) {
        const isPast = dateStr === now.date && start <= now.minutes;
        result.push({ time: formatTime(start), available: !isPast });
      }
      return result;
    };

    const pickInitialDate = (now = shopNow()) => {
      const service = selectedService();
      if (service && generateSlotsLocal(service, now.date, now).some((slot) => slot.available)) return now.date;
      return addDays(now.date, 1);
    };

    const clearFieldError = (field) => {
      const error = form.querySelector(`[data-error-for="${field}"]`);
      if (error) {
        error.textContent = "";
        error.hidden = true;
      }
      const targets = field === "time" ? [slotsGrid] : [form.querySelector(`[name="${field}"]`)];
      targets.filter(Boolean).forEach((target) => target.removeAttribute("aria-invalid"));
    };

    const clearAllErrors = () => {
      form.querySelectorAll("[data-error-for]").forEach((error) => {
        error.textContent = "";
        error.hidden = true;
      });
      form.querySelectorAll('[aria-invalid="true"]').forEach((element) => element.removeAttribute("aria-invalid"));
    };

    const setFieldError = (field, message) => {
      const error = form.querySelector(`[data-error-for="${field}"]`);
      if (error) {
        error.textContent = message;
        error.hidden = false;
      }
      const targets = field === "time" ? [slotsGrid] : [form.querySelector(`[name="${field}"]`)];
      targets.filter(Boolean).forEach((target) => target.setAttribute("aria-invalid", "true"));
    };

    const setStatus = (message, state = "") => {
      if (!statusElement) return;
      statusElement.textContent = message || "";
      if (state) statusElement.dataset.state = state;
      else delete statusElement.dataset.state;
    };

    const focusFirstError = (errors) => {
      const order = ["serviceId", "date", "time", "name", "phone", "comment", "consent"];
      const first = order.find((field) => errors[field]);
      if (!first) return;
      let target = null;
      if (first === "time") target = slotsGrid?.querySelector('input[name="time"]:not(:disabled)') || serviceSelect;
      else if (first === "consent") target = consentInput;
      else target = form.querySelector(`[name="${first}"]`);
      target?.focus();
    };

    const setSubmitting = (value) => {
      submitting = value;
      if (submitButton) submitButton.disabled = value;
      if (submitButton) submitButton.classList.toggle("is-loading", value);
      if (submitLabel) submitLabel.textContent = value ? "Отправляем…" : "Отправить заявку";
      form.setAttribute("aria-busy", String(value));
    };

    const renderSlots = (keepSelection) => {
      if (!slotsGrid) return;
      const service = selectedService();
      const availableAny = slots.some((slot) => slot.available);
      let chosen = keepSelection ? selectedTime : "";
      if (chosen && !slots.some((slot) => slot.time === chosen && slot.available)) chosen = "";
      selectedTime = chosen;

      const fragment = document.createDocumentFragment();
      slots.forEach((slot) => {
        const label = document.createElement("label");
        label.className = "slot";
        const input = document.createElement("input");
        input.type = "radio";
        input.name = "time";
        input.value = slot.time;
        input.disabled = !slot.available;
        input.checked = slot.time === chosen;
        if (!slot.available) input.setAttribute("aria-label", `${slot.time} — занято`);
        const text = document.createElement("span");
        text.textContent = slot.time;
        label.append(input, text);
        fragment.append(label);
      });
      slotsGrid.replaceChildren(fragment);
      slotsGrid.classList.remove("is-loading");

      if (!slots.length) {
        const empty = document.createElement("p");
        empty.className = "slot-empty";
        empty.textContent = "На эту дату нет доступного времени";
        slotsGrid.append(empty);
      }

      if (slotNote) {
        if (!dateInput?.value) {
          slotNote.textContent = "Выберите дату визита, чтобы увидеть свободное время.";
        } else if (!slots.length) {
          slotNote.textContent = "Выберите другой день или позвоните нам — подскажем варианты.";
        } else if (!availableAny) {
          slotNote.textContent = "На выбранную дату свободного времени не осталось. Попробуйте другой день или позвоните нам.";
        } else {
          const { opensAt, closesAt } = getSchedule();
          slotNote.textContent = `Свободное время: ${opensAt}–${closesAt} · длительность услуги ${service?.duration || 45} мин.`;
        }
      }
    };

    const loadSlots = async ({ keepSelection = true } = {}) => {
      const date = dateInput?.value || "";
      const service = selectedService();
      const requestId = ++slotRequestId;

      if (!DATE_RE.test(date) || !service) {
        slots = [];
        selectedTime = "";
        if (slotNote) slotNote.textContent = DATE_RE.test(date) ? "Выберите услугу." : "Выберите дату визита, чтобы увидеть свободное время.";
        if (slotsGrid) {
          slotsGrid.replaceChildren();
          slotsGrid.classList.remove("is-loading");
        }
        return;
      }

      if (!keepSelection) selectedTime = "";
      if (slotsController) slotsController.abort();
      slotsController = typeof AbortController !== "undefined" ? new AbortController() : null;
      slotsGrid?.classList.add("is-loading");
      if (slotNote) slotNote.textContent = "Проверяем свободное время…";

      let remoteSlots = null;
      try {
        const query = `date=${encodeURIComponent(date)}&serviceId=${encodeURIComponent(service.id)}`;
        const response = await fetch(`api/availability?${query}`, {
          headers: { Accept: "application/json" },
          signal: slotsController?.signal
        });
        if (response.ok) {
          const data = await response.json();
          if (data && Array.isArray(data.slots)) {
            remoteSlots = data.enabled === false ? [] : data.slots;
          }
        }
      } catch (error) {
        if (error && error.name === "AbortError") return;
        remoteSlots = null;
      }

      if (requestId !== slotRequestId) return;
      slots = remoteSlots || generateSlotsLocal(service, date);
      renderSlots(keepSelection);
    };

    const formatPhoneInput = (raw) => {
      let digits = String(raw || "").replace(/\D/g, "");
      if (!digits) return "";
      if (digits[0] === "8") digits = `7${digits.slice(1)}`;
      else if (digits[0] !== "7") digits = `7${digits}`;
      digits = digits.slice(0, 11);
      let output = "+7";
      if (digits.length > 1) output += ` (${digits.slice(1, 4)}`;
      if (digits.length >= 4) output += ")";
      if (digits.length > 4) output += ` ${digits.slice(4, 7)}`;
      if (digits.length > 7) output += `-${digits.slice(7, 9)}`;
      if (digits.length > 9) output += `-${digits.slice(9, 11)}`;
      return output;
    };

    const collectBooking = () => {
      const data = new FormData(form);
      const name = String(data.get("name") || "").trim().replace(/\s+/g, " ");
      const phone = String(data.get("phone") || "").trim();
      const serviceId = String(data.get("serviceId") || "");
      const date = String(data.get("date") || "");
      const time = String(data.get("time") || "");
      const comment = String(data.get("comment") || "").trim();
      const consent = data.get("consent") === "yes";
      const website = String(data.get("website") || "");
      const errors = {};
      const now = shopNow();
      const settings = getBookingSettings();
      const phoneDigits = phone.replace(/\D/g, "");

      if (name.length < 2) errors.name = "Укажите имя — хотя бы 2 символа.";
      else if (name.length > 60) errors.name = "Имя слишком длинное — до 60 символов.";

      const phoneLooksValid =
        (phoneDigits.length === 11 && (phoneDigits[0] === "7" || phoneDigits[0] === "8")) ||
        (phoneDigits.length === 10 && phoneDigits[0] === "9");
      if (!phoneLooksValid) errors.phone = "Укажите телефон полностью: +7 900 000-00-00.";

      if (!serviceId || !getActiveServices().some((service) => service.id === serviceId)) {
        errors.serviceId = "Выберите услугу.";
      }

      if (!DATE_RE.test(date)) {
        errors.date = "Выберите дату визита.";
      } else if (date < now.date || date > addDays(now.date, settings.maxDaysAhead)) {
        errors.date = `Выберите дату с ${formatDateHuman(now.date)} по ${formatDateHuman(addDays(now.date, settings.maxDaysAhead))}.`;
      }

      if (!time) errors.time = "Выберите удобное время.";
      else if (!slots.some((slot) => slot.time === time && slot.available)) {
        errors.time = "Это время недоступно. Выберите другой слот.";
      }

      if (comment.length > 500) errors.comment = "Комментарий слишком длинный — до 500 символов.";
      if (!consent) errors.consent = "Нужно согласие на обработку персональных данных.";

      return { errors, payload: { name, phone, serviceId, date, time, comment, consent: true, website } };
    };

    const showSuccess = (booking) => {
      clearAllErrors();
      setStatus("");
      form.hidden = true;
      if (!successPanel) return;
      successPanel.hidden = false;
      if (successTitle) {
        successTitle.textContent = booking.number
          ? `Спасибо! Заявка № ${booking.number} принята.`
          : "Спасибо! Заявка принята.";
      }
      if (successMessage) successMessage.textContent = getBookingSettings().successMessage;
      if (successSummary) {
        const rows = [
          ["Услуга", booking.serviceName || selectedService()?.name || ""],
          ["Дата", formatDateHuman(booking.date)],
          ["Время", booking.time],
          ["Стоимость", formatPrice(booking.price)]
        ];
        const fragment = document.createDocumentFragment();
        rows.forEach(([label, value]) => {
          const row = document.createElement("div");
          const term = document.createElement("dt");
          term.textContent = label;
          const detail = document.createElement("dd");
          detail.textContent = String(value || "");
          row.append(term, detail);
          fragment.append(row);
        });
        successSummary.replaceChildren(fragment);
      }
      successPanel.focus({ preventScroll: true });
    };

    const resetForm = () => {
      form.reset();
      clearAllErrors();
      setStatus("");
      if (successPanel) successPanel.hidden = true;
      form.hidden = false;
      selectedTime = "";
      if (content && Array.isArray(content.services)) {
        const active = content.services.filter((service) => service && service.active !== false);
        if (active.length && serviceSelect && !active.some((service) => service.id === serviceSelect.value)) {
          serviceSelect.value = active[0].id;
        }
      }
      const now = shopNow();
      const settings = getBookingSettings();
      if (dateInput) {
        dateInput.min = now.date;
        dateInput.max = addDays(now.date, settings.maxDaysAhead);
        dateInput.value = pickInitialDate(now);
      }
      loadSlots({ keepSelection: false });
      serviceSelect?.focus();
    };

    form.addEventListener("input", (event) => {
      const target = event.target;
      if (!target || !target.name) return;
      if (target.name === "phone") {
        const formatted = formatPhoneInput(target.value);
        if (target.value !== formatted) target.value = formatted;
      }
      if (["name", "phone", "comment"].includes(target.name)) clearFieldError(target.name);
      if (statusElement?.dataset.state === "error") setStatus("");
    });

    form.addEventListener("change", (event) => {
      const target = event.target;
      if (!target) return;
      if (target.name === "consent") {
        clearFieldError("consent");
      } else if (target.name === "serviceId") {
        clearFieldError("serviceId");
        clearFieldError("time");
        loadSlots({ keepSelection: true });
      } else if (target.name === "date") {
        clearFieldError("date");
        clearFieldError("time");
        loadSlots({ keepSelection: true });
      }
    });

    slotsGrid?.addEventListener("change", (event) => {
      const target = event.target;
      if (!target || target.name !== "time") return;
      selectedTime = target.value;
      clearFieldError("time");
      if (statusElement?.dataset.state === "error") setStatus("");
    });

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (submitting) return;
      clearAllErrors();
      setStatus("");

      const { errors, payload } = collectBooking();
      if (Object.keys(errors).length) {
        Object.entries(errors).forEach(([field, message]) => setFieldError(field, message));
        setStatus("Проверьте выделенные поля формы.", "error");
        focusFirstError(errors);
        return;
      }

      setSubmitting(true);
      try {
        const response = await fetch("api/bookings", {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify(payload)
        });
        let data = null;
        try {
          data = await response.json();
        } catch {
          data = null;
        }

        if (response.ok && data?.ok && data.booking) {
          showSuccess(data.booking);
          return;
        }

        if (response.status === 422 && data?.fields && typeof data.fields === "object") {
          const knownFields = ["name", "phone", "serviceId", "date", "time", "comment", "consent"];
          const fieldErrors = {};
          knownFields.forEach((field) => {
            if (typeof data.fields[field] === "string" && data.fields[field]) fieldErrors[field] = data.fields[field];
          });
          Object.entries(fieldErrors).forEach(([field, message]) => setFieldError(field, message));
          setStatus(data.error || "Проверьте выделенные поля формы.", "error");
          if (Object.keys(fieldErrors).length) focusFirstError(fieldErrors);
          return;
        }

        if (response.status === 409 || data?.code === "slot_taken") {
          const message = data?.error || "Это время уже заняли. Выберите другое.";
          setFieldError("time", message);
          setStatus("Это время только что заняли. Мы обновили свободные слоты — выберите другое.", "error");
          await loadSlots({ keepSelection: false });
          clearFieldError("time");
          focusFirstError({ time: true });
          return;
        }

        setStatus(data?.error || `Не удалось отправить заявку. Попробуйте ещё раз или позвоните: ${getShopInfo().phone}.`, "error");
      } catch {
        setStatus(`Не удалось связаться с сервером. Попробуйте ещё раз или позвоните: ${getShopInfo().phone}.`, "error");
      } finally {
        setSubmitting(false);
      }
    });

    resetButton?.addEventListener("click", resetForm);

    const disableBooking = () => {
      section.hidden = true;
      const phone = getShopInfo().phone;
      $$("[data-booking-cta]").forEach((cta) => {
        if (cta.hasAttribute("data-booking-hide-disabled")) {
          cta.hidden = true;
          return;
        }
        cta.setAttribute("href", phoneHref(phone));
        cta.textContent = "Позвонить";
      });
      $$('a[href="#booking"]:not([data-booking-cta])').forEach((link) => {
        if (link.closest(".footer-nav")) link.hidden = true;
      });
    };

    const refresh = () => {
      const settings = getBookingSettings();
      if (!settings.enabled) {
        disableBooking();
        return;
      }
      section.hidden = false;
      if (!successPanel || successPanel.hidden) form.hidden = false;

      if (content && Array.isArray(content.services) && serviceSelect) {
        const active = content.services.filter((service) => service && service.active !== false);
        const previous = serviceSelect.value;
        const fragment = document.createDocumentFragment();
        active.forEach((service) => {
          const option = document.createElement("option");
          option.value = service.id;
          option.textContent = `${service.name} — ${formatPrice(service.price)} · ${service.duration} мин`;
          option.dataset.price = String(service.price);
          option.dataset.duration = String(service.duration);
          fragment.append(option);
        });
        serviceSelect.replaceChildren(fragment);
        if (active.some((service) => service.id === previous)) serviceSelect.value = previous;
      }

      const now = shopNow();
      const maxDate = addDays(now.date, settings.maxDaysAhead);
      if (dateInput) {
        dateInput.min = now.date;
        dateInput.max = maxDate;
        if (!DATE_RE.test(dateInput.value) || dateInput.value < now.date || dateInput.value > maxDate) {
          dateInput.value = pickInitialDate(now);
        }
      }
      loadSlots({ keepSelection: true });
    };

    refresh();

    return { refresh };
  };

  /* ------------------------------------------------------------------ */
  /* Start                                                               */
  /* ------------------------------------------------------------------ */

  const booking = initBooking();

  /* Smooth jump to the booking form with focus for keyboard users */
  document.addEventListener("click", (event) => {
    const cta = event.target.closest?.("[data-booking-cta]");
    if (!cta || cta.hidden) return;
    if (cta.getAttribute("href") !== "#booking") return;
    const section = $("[data-booking-section]");
    if (!section || section.hidden) return;
    event.preventDefault();
    section.scrollIntoView({ behavior: reduceMotion.matches ? "auto" : "smooth", block: "start" });
    if (window.history?.replaceState) window.history.replaceState(null, "", "#booking");
    window.setTimeout(
      () => {
        const target = $("#booking-service");
        if (target && !section.hidden) target.focus({ preventScroll: true });
      },
      reduceMotion.matches ? 0 : 430
    );
  });

  const loadContent = async () => {
    try {
      const response = await fetch("api/content", {
        headers: { Accept: "application/json" },
        cache: "no-store"
      });
      if (!response.ok) return null;
      const data = await response.json();
      if (!data || typeof data !== "object" || !data.shop || !Array.isArray(data.services)) return null;
      return data;
    } catch {
      return null;
    }
  };

  loadContent().then((data) => {
    if (!data) return;
    content = data;
    applyContent(data);
    updateOpenStatus();
    booking.refresh();
  });
})();
