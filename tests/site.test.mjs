import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (relativePath) => readFileSync(resolve(root, relativePath), "utf8");

const html = read("index.html");
const css = read("assets/styles.css");
const js = read("assets/app.js");
const privacy = read("privacy.html");
const adminHtml = read("admin/index.html");
const adminCss = read("admin/admin.css");
const adminJs = read("admin/admin.js");
const content = JSON.parse(read("data/content.json"));

const externalReference = /^(?:#|https?:|tel:|mailto:|data:|\/\/)/;

const localReferences = (source) => {
  const attributes = [...source.matchAll(/(?:href|src)="([^"]+)"/g)].map((match) => match[1]);
  const srcsets = [...source.matchAll(/srcset="([^"]+)"/g)].flatMap((match) =>
    match[1].split(",").map((part) => part.trim().split(/\s+/)[0])
  );
  return attributes.concat(srcsets).filter((value) => value && !externalReference.test(value));
};

const walk = (directory) => {
  const result = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const fullPath = resolve(directory, entry.name);
    if (entry.isDirectory()) result.push(...walk(fullPath));
    else result.push(fullPath);
  }
  return result;
};

test("Страница содержит корректные метаданные и один H1", () => {
  assert.match(html, /<html lang="ru"/);
  assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1">/);
  assert.match(html, /<title>БарберПро — барбершоп в Нефтеюганске/);
  assert.match(html, /<meta name="description" content="[^"]{80,170}">/);
  assert.match(html, /property="og:title"/);
  assert.equal((html.match(/<h1\b/g) || []).length, 1);
});

test("Факты, контакты и цены взяты из карточки организации и совпадают с сидом", () => {
  const required = [
    "БарберПро",
    "+7 922 999-90-44",
    "6-й микрорайон, 54",
    "10:00–21:00",
    "Мужская стрижка",
    "800 ₽",
    "Детская стрижка",
    "700 ₽",
    "Оформление усов и бороды",
    "600 ₽",
    "Тонировка седины",
    "Тонировка бороды",
    "Коррекция воском",
    "350 ₽",
    "Стрижка машинкой",
    "300 ₽",
    "Укладка",
    "400 ₽",
    "Мытьё головы",
    "200 ₽",
    "https://2gis.ru/nefteyugansk/firm/70000001103828046"
  ];
  required.forEach((text) => assert.ok(html.includes(text), `Не найдено: ${text}`));
  assert.equal((html.match(/<li><span>/g) || []).length, 9);

  assert.equal(content.services.length, 9);
  content.services.forEach((service) => {
    const price = `${String(service.price).replace(/\B(?=(\d{3})+(?!\d))/g, " ")} ₽`;
    assert.ok(html.includes(`<span>${service.name}</span><strong>${price}</strong>`), `Нет услуги в HTML: ${service.name}`);
  });
  assert.equal(content.shop.phone, "+7 922 999-90-44");
  assert.equal(content.gallery.length, 4);
  assert.equal(content.reviews.length, 3);
});

test("Локальные ссылки, ресурсы и шрифты существуют", () => {
  const htmlSources = [
    ["index.html", html, root],
    ["privacy.html", privacy, root],
    ["admin/index.html", adminHtml, resolve(root, "admin")]
  ];

  htmlSources.forEach(([name, source, base]) => {
    localReferences(source).forEach((reference) => {
      const clean = decodeURIComponent(reference.split("#")[0].split("?")[0]);
      assert.ok(clean, `Пустая ссылка в ${name}`);
      assert.ok(existsSync(resolve(base, clean)), `Нет файла ${clean} (${name})`);
    });
  });

  [...css.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)]
    .map((match) => match[1])
    .filter((value) => !externalReference.test(value) && !value.startsWith("#"))
    .forEach((reference) => {
      assert.ok(existsSync(resolve(root, "assets", reference)), `Нет ресурса CSS: ${reference}`);
    });

  const fragments = [...html.matchAll(/href="#([^"]+)"/g)].map((match) => match[1]);
  fragments.forEach((id) => {
    assert.ok(html.includes(`id="${id}"`), `Нет якоря: #${id}`);
  });
  assert.ok(!/href="#"|href=""/.test(html), "Найдены пустые ссылки");
});

test("Внешние ссылки безопасны, изображения подписаны", () => {
  [html, privacy].forEach((source) => {
    const anchors = [...source.matchAll(/<a\b[^>]*>/g)].map((match) => match[0]);
    anchors
      .filter((anchor) => anchor.includes('target="_blank"'))
      .forEach((anchor) => assert.match(anchor, /rel="noopener noreferrer"/));
  });

  [...adminHtml.matchAll(/<a\b[^>]*>/g)]
    .map((match) => match[0])
    .filter((anchor) => anchor.includes('target="_blank"'))
    .forEach((anchor) => assert.match(anchor, /rel="noopener\b/));

  const images = [...html.matchAll(/<img\b[^>]*>/g)].map((match) => match[0]);
  assert.ok(images.length >= 6);
  images.forEach((img) => assert.match(img, /\balt="[^"]*"/));
});

test("Микроразметка LocalBusiness корректно разбирается", () => {
  const jsonLd = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(jsonLd, "Не найдена JSON-LD разметка");
  const data = JSON.parse(jsonLd[1]);
  assert.equal(data["@type"], "HairSalon");
  assert.equal(data.telephone, "+7-922-999-90-44");
  assert.equal(data.address.addressLocality, "Нефтеюганск");
  assert.match(data.openingHoursSpecification.opens, /^10:00$/);
});

test("Секция онлайн-записи содержит форму, слоты, согласие и данные для гидратации", () => {
  const bookingStart = html.indexOf('id="booking"');
  const contactsStart = html.indexOf('id="contacts"');
  assert.ok(bookingStart > 0 && contactsStart > bookingStart, "Секция #booking должна идти перед #contacts");
  assert.ok(html.indexOf('id="reviews"') > 0 && html.indexOf('id="reviews"') < bookingStart, "Секция #booking идёт после отзывов");

  const booking = html.slice(bookingStart, contactsStart);
  assert.match(booking, /<form class="booking-form" id="booking-form" novalidate>/);
  assert.match(booking, /<select id="booking-service" name="serviceId" required/);
  assert.match(booking, /<input id="booking-date" name="date" type="date" required/);
  assert.match(booking, /data-slot-grid/);
  assert.match(booking, /<input id="booking-name" name="name"/);
  assert.match(booking, /<input id="booking-phone" name="phone" type="tel"/);
  assert.match(booking, /<textarea id="booking-comment" name="comment"/);
  assert.match(booking, /name="consent" value="yes" required/);
  assert.match(booking, /name="website"/);
  assert.match(booking, /href="privacy\.html"/);
  assert.match(booking, /data-booking-status role="status" aria-live="polite"/);
  assert.match(booking, /data-booking-success/);
  assert.match(booking, /data-booking-reset/);
  assert.match(booking, /data-error-for="serviceId"/);
  assert.match(booking, /data-error-for="phone"/);
  assert.match(booking, /data-error-for="time"/);
  assert.match(booking, /data-error-for="consent"/);

  for (const service of content.services.filter((item) => item.active)) {
    assert.ok(booking.includes(`value="${service.id}"`), `Нет услуги в форме: ${service.id}`);
  }

  [
    "data-phone-link",
    "data-phone-text",
    "data-shop-hours",
    "data-hours-short",
    "data-opens-at",
    "data-closes-at",
    "data-shop-address",
    "data-shop-city",
    "data-shop-city-region",
    "data-shop-payment",
    "data-shop-landmark",
    "data-rating",
    "data-ratings-count",
    "data-reviews-count",
    "data-2gis-link",
    "data-2gis-reviews-link",
    "data-2gis-gallery-link",
    "data-directions-link",
    "data-hero-kicker",
    "data-hero-title-line1",
    "data-hero-title-line2",
    "data-hero-lede",
    "data-featured-service",
    "data-featured-price",
    "data-about-lead",
    "data-about-p1",
    "data-about-p2",
    "data-booking-intro",
    "data-open-status",
    "data-status-dot"
  ].forEach((attribute) => {
    assert.ok(html.includes(attribute), `Нет атрибута гидратации: ${attribute}`);
  });
  assert.match(html, /<div class="price-grid" id="price-grid"/);
  assert.match(html, /<div class="gallery-grid" id="gallery-grid"/);
  assert.match(html, /<div class="quotes" id="quotes"/);
});

test("CTA ведут к записи, есть мобильная панель и ссылки в подвале", () => {
  const cta = [...html.matchAll(/<a\b[^>]*data-booking-cta[^>]*>/g)].map((match) => match[0]);
  assert.ok(cta.length >= 5, `Мало CTA записи: ${cta.length}`);
  cta.forEach((anchor) => {
    assert.match(anchor, /href="#booking"/, `CTA не ведёт к форме: ${anchor}`);
  });

  const mobileBar = html.match(/<div class="mobile-bar"[\s\S]*?<\/div>/);
  assert.ok(mobileBar, "Не найдена мобильная панель");
  assert.match(mobileBar[0], /mobile-bar__book[^>]*href="#booking"/);
  assert.match(mobileBar[0], /mobile-bar__call[^>]*href="tel:\+79229999044"/);
  assert.match(mobileBar[0], /mobile-bar__route[^>]*href="https:\/\//);
  assert.match(mobileBar[0], /mobile-bar__route[^>]*target="_blank"[^>]*rel="noopener noreferrer"/);
  assert.ok((html.match(/href="tel:\+79229999044"/g) || []).length >= 4, "Телефон должен оставаться доступным");

  assert.match(html, /<a href="privacy\.html">Политика обработки персональных данных<\/a>/);
  assert.match(html, /<a href="admin\/">Панель управления<\/a>/);
  assert.ok(html.indexOf("privacy.html") < html.indexOf("</footer>"));
  assert.ok(html.indexOf('href="admin/"') < html.indexOf("</footer>"));

  assert.match(css, /\.booking-card\s*\{/);
  assert.match(css, /\.slot-grid\s*\{/);
  assert.match(css, /\.gallery-item--tall/);
  assert.match(css, /\.gallery-item--wide/);
  assert.match(css, /\[hidden\]\s*\{\s*display:\s*none\s*!important;/);
});

test("Политика конфиденциальности оформлена в стиле сайта", () => {
  assert.match(privacy, /<html lang="ru">/);
  assert.match(privacy, /<title>Политика обработки персональных данных — БарберПро<\/title>/);
  assert.match(privacy, /<h1 id="legal-title">Политика обработки персональных данных<\/h1>/);
  assert.equal((privacy.match(/<h1\b/g) || []).length, 1);
  assert.match(privacy, /href="assets\/styles\.css"/);
  assert.match(privacy, /152-ФЗ/);
  assert.match(privacy, /href="index\.html"/);
  assert.match(privacy, /href="tel:\+79229999044"/);
  assert.match(privacy, /href="index\.html#booking"/);
  assert.match(privacy, /<section class="legal"/);
});

test("Публичный скрипт гидрирует контент и работает с API без innerHTML", () => {
  ["api/content", "api/availability", "api/bookings", "Asia/Yekaterinburg", "AbortController", "textContent", "replaceChildren"].forEach(
    (token) => assert.ok(js.includes(token), `В assets/app.js нет ${token}`)
  );
  assert.ok(!js.includes("innerHTML"), "assets/app.js не должен использовать innerHTML");
  assert.ok(!js.includes("document.write"), "assets/app.js не должен использовать document.write");
  assert.ok(!/["'`]\/api\//.test(js), "Публичный скрипт должен использовать относительные URL api/");
  assert.ok(!js.includes("http://"), "В assets/app.js не должно быть http://");
  ["serviceId", "date", "time", "name", "phone", "comment", "consent", "website"].forEach((field) => {
    assert.ok(js.includes(`"${field}"`), `Форма не обрабатывает поле ${field}`);
  });
});

test("Админ-панель содержит нужные разделы и следует контракту API", () => {
  assert.match(adminHtml, /<html lang="ru">/);
  assert.match(adminHtml, /<meta name="robots" content="noindex, nofollow">/);
  assert.match(adminHtml, /<title>Панель управления — БарберПро<\/title>/);
  assert.match(adminHtml, /href="admin\.css"/);
  assert.match(adminHtml, /src="admin\.js" defer/);
  assert.doesNotMatch(adminHtml, /(?:src|href)="https?:\/\//, "Админка не должна подключать внешние ресурсы");
  assert.match(adminHtml, /Сервер управления недоступен/);
  assert.match(adminHtml, /id="auth-screen"/);

  ["dashboard", "bookings", "services", "gallery", "reviews", "settings"].forEach((view) => {
    assert.ok(adminHtml.includes(`data-view="${view}"`), `Нет раздела админки: ${view}`);
  });

  assert.ok(adminJs.includes('new URL("../api/"'), "API-база админки должна быть относительной");
  assert.ok(adminJs.includes("X-BarberPro-Admin"), "Нет CSRF-заголовка");
  [
    "admin/session",
    "admin/setup",
    "admin/login",
    "admin/logout",
    "admin/content",
    "admin/upload",
    "admin/bookings",
    "bookings.csv",
    "expectedUpdatedAt",
    "beforeunload",
    "textContent"
  ].forEach((token) => assert.ok(adminJs.includes(token), `В admin.js нет ${token}`));

  const innerHtmlLines = adminJs.split("\n").filter((line) => line.includes("innerHTML"));
  innerHtmlLines.forEach((line) => {
    assert.match(line, /svg\.innerHTML\s*=\s*ICONS\[name\]/, `Небезопасный innerHTML в admin.js: ${line.trim()}`);
  });
  assert.ok(!adminJs.includes("insertAdjacentHTML"), "admin.js не должен использовать insertAdjacentHTML");
  assert.doesNotMatch(adminJs, /\b(?:window\.)?(?:confirm|alert|prompt)\s*\(/, "Нативные confirm/alert/prompt запрещены");

  assert.match(adminCss, /@font-face/);
  assert.match(adminCss, /\.\.\/assets\/fonts\/golos-cyrillic\.woff2/);
  assert.match(adminCss, /#eceee8/i);
  assert.match(adminCss, /#141816/i);
  assert.match(adminCss, /#2e635b/i);
  assert.match(adminCss, /#c3a45c/i);
});

test("robots.txt, .gitignore и .env.example настроены", () => {
  const robots = read("robots.txt");
  assert.match(robots, /Disallow: \/admin\//);
  assert.match(robots, /Disallow: \/api\//);

  const ignore = read(".gitignore");
  ["node_modules/", "dist/", ".env", ".env.*", ".data/", "uploads/"].forEach((item) => {
    assert.ok(ignore.includes(item), `В .gitignore нет ${item}`);
  });

  const envExample = read(".env.example");
  ["ADMIN_PASSWORD", "HOST", "PORT", "DATA_DIR", "UPLOADS_DIR"].forEach((name) => {
    assert.ok(envExample.includes(name), `В .env.example нет ${name}`);
  });
});

test("Нет заглушек, небезопасных URL и открытых секретов", () => {
  const serverModules = readdirSync(resolve(root, "scripts/server"))
    .filter((file) => file.endsWith(".mjs"))
    .map((file) => [`scripts/server/${file}`, read(`scripts/server/${file}`)]);

  const publicFiles = [
    ["index.html", html],
    ["privacy.html", privacy],
    ["assets/styles.css", css],
    ["assets/app.js", js],
    ["admin/index.html", adminHtml],
    ["admin/admin.css", adminCss],
    ["admin/admin.js", adminJs],
    ["scripts/serve.mjs", read("scripts/serve.mjs")],
    ["scripts/build.mjs", read("scripts/build.mjs")],
    ...serverModules
  ];

  publicFiles.forEach(([name, source]) => {
    assert.doesNotMatch(source, /lorem ipsum|TODO|FIXME|example\.com|your-domain/iu, `Заглушка в ${name}`);
    assert.doesNotMatch(
      source,
      /(?:api[_-]?key|client[_-]?secret|password|access[_-]?token|private[_-]?key)\s*[:=]\s*["'][A-Za-z0-9_\-.\/+=]{8,}["']/iu,
      `Похоже на секрет в ${name}`
    );
  });

  const servedFiles = [
    ["index.html", html],
    ["privacy.html", privacy],
    ["assets/styles.css", css],
    ["assets/app.js", js],
    ["admin/index.html", adminHtml],
    ["admin/admin.css", adminCss],
    ["admin/admin.js", adminJs]
  ];
  servedFiles.forEach(([name, source]) => {
    const withoutSvgNamespace = source.replace(/http:\/\/www\.w3\.org\/[^"'\s)]*/g, "");
    assert.ok(!withoutSvgNamespace.includes("http://"), `Небезопасный URL в ${name}`);
  });
});

test("Изображения оптимизированы, а стили и скрипты не пустые", () => {
  const jpgs = [
    "hero.jpg",
    "exterior.jpg",
    "interior.jpg",
    "tools.jpg",
    "fade.jpg",
    "og-image.jpg"
  ];
  jpgs.forEach((image) => {
    const size = statSync(resolve(root, "assets/images", image)).size;
    assert.ok(size > 10_000, `Подозрительно маленькое изображение: ${image}`);
    assert.ok(size < 500_000, `Слишком тяжёлое изображение: ${image}`);
  });

  const webps = [
    "hero-640.webp",
    "hero-960.webp",
    "hero-1200.webp",
    "exterior.webp",
    "interior.webp",
    "tools.webp",
    "fade.webp"
  ];
  webps.forEach((image) => {
    const size = statSync(resolve(root, "assets/images", image)).size;
    assert.ok(size > 5_000, `Подозрительно маленькое изображение: ${image}`);
    assert.ok(size < 250_000, `Слишком тяжёлое изображение: ${image}`);
  });

  assert.match(html, /hero-640\.webp 640w, assets\/images\/hero-960\.webp 960w/);
  assert.match(html, /fetchpriority="high"/);
  assert.match(html, /<picture>/);
  assert.ok(css.length > 20_000, "Стили сайта подозрительно короткие");
  assert.ok(js.length > 10_000, "Скрипт сайта подозрительно короткий");
  assert.ok(adminCss.length > 10_000, "Стили админки подозрительно короткие");
  assert.ok(adminJs.length > 20_000, "Скрипт админки подозрительно короткий");
});

test("Сборка dist содержит публичную часть и админку без приватных данных", () => {
  execFileSync(process.execPath, [resolve(root, "scripts/build.mjs")], { cwd: root, stdio: "pipe" });
  const dist = resolve(root, "dist");
  assert.ok(existsSync(dist), "Папка dist не создана");

  const files = walk(dist).map((file) => relative(dist, file).split(sep).join("/"));
  [
    "index.html",
    "privacy.html",
    "favicon.svg",
    "robots.txt",
    "assets/app.js",
    "assets/styles.css",
    "assets/fonts/golos-cyrillic.woff2",
    "assets/images/hero.jpg",
    "admin/index.html",
    "admin/admin.css",
    "admin/admin.js"
  ].forEach((file) => assert.ok(files.includes(file), `В dist нет ${file}`));

  const forbiddenPrefixes = ["data/", ".data/", "uploads/", "scripts/", "tests/", "docs/", "node_modules/", ".git/"];
  const forbiddenFiles = ["package.json", "package-lock.json", ".env", ".env.example", ".gitignore", "README.md"];
  files.forEach((file) => {
    forbiddenPrefixes.forEach((prefix) => {
      assert.ok(!file.startsWith(prefix), `Приватный файл в dist: ${file}`);
    });
    assert.ok(!forbiddenFiles.includes(file), `Лишний файл в dist: ${file}`);
    assert.ok(!file.endsWith(".mjs"), `Серверный скрипт в dist: ${file}`);
  });

  assert.equal(read("dist/index.html"), html);
  assert.equal(read("dist/privacy.html"), privacy);
  assert.equal(read("dist/admin/index.html"), adminHtml);
  assert.equal(read("dist/robots.txt"), read("robots.txt"));
  assert.ok(!files.some((file) => file.startsWith("assets/app.test")), "Тесты не должны попадать в dist");
});
