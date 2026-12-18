import { cp, mkdir, readdir, rm, stat } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const dist = resolve(root, "dist");

const format = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });

for (const file of ["index.html", "privacy.html", "favicon.svg", "robots.txt"]) {
  await cp(resolve(root, file), resolve(dist, file));
}
await cp(resolve(root, "assets"), resolve(dist, "assets"), { recursive: true });
await cp(resolve(root, "admin"), resolve(dist, "admin"), { recursive: true });

const files = await readdir(dist, { recursive: true });
let total = 0;
let count = 0;
for (const file of files) {
  const info = await stat(resolve(dist, file));
  if (info.isFile()) {
    total += info.size;
    count += 1;
  }
}

console.log(`Сборка готова: dist/ (${count} файлов, ${format(total)})`);
