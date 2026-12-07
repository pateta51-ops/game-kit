import { readdirSync, readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import catalogue from "../components/effect-library/catalog.json" with { type: "json" };

const source = new URL("./src/", import.meta.url);
const covered = new Set();
for (const name of readdirSync(source).filter((name) =>
  name.endsWith(".html"),
)) {
  const { window } = new JSDOM(readFileSync(new URL(name, source), "utf8"));
  for (const block of window.document.querySelectorAll("[data-catalog]")) {
    covered.add(block.dataset.catalog);
  }
  window.close();
}

for (const { id, title } of catalogue) {
  const key = `${id}|${title}`;
  if (covered.has(key)) continue;
  console.error(key);
  process.exitCode = 1;
}
