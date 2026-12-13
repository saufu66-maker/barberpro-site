(() => {
  "use strict";

  const header = document.querySelector(".site-header");
  const nav = document.querySelector("#site-nav");
  const navToggle = document.querySelector(".nav-toggle");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  /* Sticky header state */
  const updateHeader = () => {
    if (header) header.classList.toggle("is-scrolled", window.scrollY > 12);
  };
  updateHeader();
  window.addEventListener("scroll", updateHeader, { passive: true });

  /* Mobile navigation */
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

  /* Nefteyugansk is UTC+5. Show the real state during the day. */
  const statusText = document.querySelector("[data-open-status]");
  const statusDot = document.querySelector("[data-status-dot]");
  if (statusText) {
    try {
      const parts = new Intl.DateTimeFormat("ru-RU", {
        timeZone: "Asia/Yekaterinburg",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false
      }).formatToParts(new Date());
      const get = (type) => Number(parts.find((part) => part.type === type)?.value || 0);
      const minutes = get("hour") * 60 + get("minute");
      const opens = 10 * 60;
      const closes = 21 * 60;
      const isOpen = minutes >= opens && minutes < closes;

      if (isOpen) {
        statusText.textContent = "Сейчас открыто · до 21:00";
      } else if (minutes < opens) {
        statusText.textContent = "Сейчас закрыто · откроемся в 10:00";
      } else {
        statusText.textContent = "Сейчас закрыто · завтра с 10:00";
      }
      if (statusDot) statusDot.classList.toggle("is-open", isOpen);
    } catch {
      /* The static schedule in the markup remains visible. */
    }
  }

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

  /* Gallery lightbox */
  const galleryLinks = [...document.querySelectorAll("[data-gallery]")];
  const dialog = document.querySelector("#lightbox");
  if (galleryLinks.length && dialog && typeof dialog.showModal === "function") {
    const lightboxImage = dialog.querySelector("[data-lightbox-image]");
    const lightboxCaption = dialog.querySelector("[data-lightbox-caption]");
    const lightboxCounter = dialog.querySelector("[data-lightbox-counter]");
    const closeButton = dialog.querySelector("[data-lightbox-close]");
    const previousButton = dialog.querySelector("[data-lightbox-prev]");
    const nextButton = dialog.querySelector("[data-lightbox-next]");
    let currentIndex = 0;
    let lastTrigger = null;

    const showPhoto = (index) => {
      currentIndex = (index + galleryLinks.length) % galleryLinks.length;
      const link = galleryLinks[currentIndex];
      const picture = link.querySelector("img");
      const caption = link.dataset.caption || picture?.alt || "";
      if (lightboxImage) {
        lightboxImage.src = link.href;
        lightboxImage.alt = picture?.alt || caption;
      }
      if (lightboxCaption) lightboxCaption.textContent = caption;
      if (lightboxCounter) lightboxCounter.textContent = `${currentIndex + 1} / ${galleryLinks.length}`;
    };

    const openPhoto = (index, trigger) => {
      lastTrigger = trigger;
      showPhoto(index);
      dialog.showModal();
      document.body.classList.add("lightbox-open");
      closeButton?.focus();
    };

    const closePhoto = () => {
      if (dialog.open) dialog.close();
    };

    galleryLinks.forEach((link, index) => {
      link.addEventListener("click", (event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        openPhoto(index, link);
      });
    });

    closeButton?.addEventListener("click", closePhoto);
    previousButton?.addEventListener("click", () => showPhoto(currentIndex - 1));
    nextButton?.addEventListener("click", () => showPhoto(currentIndex + 1));

    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) closePhoto();
    });

    dialog.addEventListener("keydown", (event) => {
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        showPhoto(currentIndex - 1);
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        showPhoto(currentIndex + 1);
      }
    });

    dialog.addEventListener("close", () => {
      document.body.classList.remove("lightbox-open");
      lastTrigger?.focus();
    });
  }
})();
