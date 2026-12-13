import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const html = readFileSync(resolve(root, "index.html"), "utf8");
const css = readFileSync(resolve(root, "assets/styles.css"), "utf8");
const js = readFileSync(resolve(root, "assets/app.js"), "utf8");
const read = (relativePath) => readFileSync(resolve(root, relativePath), "utf8");

test("Страница содержит корректные метаданные и один H1", () => {
  assert.match(html, /<html lang="ru"/);
  assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1">/);
  assert.match(html, /<title>БарберПро — барбершоп в Нефтеюганске/);
  assert.match(html, /<meta name="description" content="[^"]{80,170}">/);
  assert.match(html, /property="og:title"/);
  assert.equal((html.match(/<h1\b/g) || []).length, 1);
});

test("Факты, контакты и цены взяты из карточки организации", () => {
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
});

test("Локальные ссылки и ресурсы существуют", () => {
  const references = [...html.matchAll(/(?:href|src)="([^"]+)"/g)]
    .map((match) => match[1])
    .concat(
      [...html.matchAll(/srcset="([^"]+)"/g)].flatMap((match) =>
        match[1].split(",").map((part) => part.trim().split(/\s+/)[0])
      )
    )
    .filter((value) => !/^(?:#|https?:|tel:|mailto:|data:|\/\/)/.test(value));

  references.forEach((reference) => {
    const clean = decodeURIComponent(reference.split("#")[0].split("?")[0]);
    assert.ok(existsSync(resolve(root, clean)), `Нет файла: ${clean}`);
  });

  const fragments = [...html.matchAll(/href="#([^"]+)"/g)].map((match) => match[1]);
  fragments.forEach((id) => {
    assert.ok(html.includes(`id="${id}"`), `Нет якоря: #${id}`);
  });
  assert.ok(!/href="#"|href=""/.test(html), "Найдены пустые ссылки");
});

test("Внешние ссылки безопасны, изображения подписаны", () => {
  const anchors = [...html.matchAll(/<a\b[^>]*>/g)].map((match) => match[0]);
  anchors
    .filter((anchor) => anchor.includes('target="_blank"'))
    .forEach((anchor) => assert.match(anchor, /rel="noopener noreferrer"/));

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

test("Нет заглушек, небезопасных URL и открытых секретов", () => {
  const publicFiles = [
    ["index.html", html],
    ["assets/styles.css", css],
    ["assets/app.js", js],
    ["scripts/serve.mjs", read("scripts/serve.mjs")],
    ["scripts/build.mjs", read("scripts/build.mjs")]
  ];
  publicFiles.forEach(([name, content]) => {
    assert.doesNotMatch(content, /lorem ipsum|TODO|FIXME|example\.com|your-domain/iu, `Заглушка в ${name}`);
    assert.doesNotMatch(
      content,
      /(?:api[_-]?key|client[_-]?secret|password|access[_-]?token|private[_-]?key)\s*[:=]\s*["'][^"']{8,}["']/iu,
      `Похоже на секрет в ${name}`
    );
  });
  [["index.html", html], ["assets/styles.css", css], ["assets/app.js", js]].forEach(([name, content]) => {
    assert.ok(!content.includes("http://"), `Небезопасный URL в ${name}`);
  });

  const ignore = read(".gitignore");
  ["node_modules/", "dist/", ".env", ".env.*"].forEach((item) => {
    assert.ok(ignore.includes(item), `В .gitignore нет ${item}`);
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
  assert.ok(css.length > 10_000);
  assert.ok(js.length > 2_000);
});
