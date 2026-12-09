import { readdirSync, readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import catalogue from "../components/effect-library/catalog.json" with { type: "json" };

const source = new URL("./src/", import.meta.url);
const covered = new Set();
const inactive = (element) =>
  element.matches(":disabled") ||
  element.closest('[hidden], [inert], [aria-hidden="true"]');

for (const name of readdirSync(source).filter((name) =>
  name.endsWith(".html"),
)) {
  const { window } = new JSDOM(readFileSync(new URL(name, source), "utf8"));
  for (const block of window.document.querySelectorAll("[data-catalog]")) {
    if (inactive(block)) continue;
    if (block.matches("option[value]")) {
      const picker = block.closest("select#verb");
      const play = picker?.parentElement.querySelector(":scope > button#play");
      if (play && !inactive(picker) && !inactive(play)) {
        covered.add(block.dataset.catalog);
      }
    } else {
      const play = [...block.querySelectorAll("button")].filter(
        (button) =>
          !inactive(button) &&
          button.closest("[data-catalog]") === block &&
          /^Play/.test((button.getAttribute("aria-label") ?? button.textContent).trim()),
      );
      if (play.length === 1) covered.add(block.dataset.catalog);
    }
  }
  window.close();
}

for (const { id, title } of catalogue) {
  const key = `${id}|${title}`;
  if (covered.has(key)) continue;
  console.error(key);
  process.exitCode = 1;
}
