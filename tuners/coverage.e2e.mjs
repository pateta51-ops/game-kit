import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import catalogue from "../components/effect-library/catalog.json" with { type: "json" };

const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});
try {
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1280, height: 800 },
  ]) {
    const played = new Set();
    for (const name of ["effect-library", "energy", "screen"]) {
      const page = await browser.newPage({ viewport });
      const errors = [];
      page.on("pageerror", (error) =>
        errors.push(error.stack ?? error.message),
      );
      try {
        await page.route("https://fonts.googleapis.com/**", (route) =>
          route.abort(),
        );
        await page.goto(new URL(`./${name}.html`, import.meta.url).href);
        const blocks = page.locator("[data-catalog]");
        for (const block of await blocks.all()) {
          const key = await block.getAttribute("data-catalog");
          const option = await block.evaluate(
            (element) => element.tagName === "OPTION",
          );
          if (option) {
            await page
              .locator("#verb")
              .selectOption(await block.getAttribute("value"));
            await page.locator("#play").click();
          } else {
            await block.getByRole("button", { name: /^Play/ }).click();
          }
          await page.evaluate(
            () =>
              new Promise((resolve) =>
                globalThis.requestAnimationFrame(() =>
                  globalThis.requestAnimationFrame(resolve),
                ),
              ),
          );
          assert.deepEqual(
            errors,
            [],
            `${name} at ${viewport.width}px: ${key}`,
          );
          assert.ok(
            await page.evaluate(
              () =>
                globalThis.document.documentElement.scrollWidth <=
                globalThis.innerWidth,
            ),
            `${name} overflows at ${viewport.width}px: ${key}`,
          );
          played.add(key);
        }
        // Let the last Play dispatch late animation callbacks before closing the page.
        await page.waitForTimeout(750);
        assert.deepEqual(errors, [], `${name} at ${viewport.width}px`);
      } finally {
        await page.close();
      }
    }
    assert.deepEqual(
      played,
      new Set(catalogue.map(({ id, title }) => `${id}|${title}`)),
    );
    console.log(
      `${played.size} catalogue entries played at ${viewport.width}×${viewport.height}`,
    );
  }
} finally {
  await browser.close();
}
