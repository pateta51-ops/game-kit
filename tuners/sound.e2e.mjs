/* eslint-disable no-undef -- Playwright callbacks run in Chromium. */
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const url = new URL("./sound.html", import.meta.url).href;
const browser = await chromium.launch();
try {
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1280, height: 800 },
  ]) {
    const page = await browser.newPage({ viewport });
    try {
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => {
        if (message.type() === "warning" && message.text().startsWith("sound:"))
          errors.push(message.text());
      });
      await page.addInitScript(() => {
        window.musicLoops = 0;
        const start = AudioBufferSourceNode.prototype.start;
        AudioBufferSourceNode.prototype.start = function (...args) {
          if (
            this.loop &&
            this.buffer &&
            Math.abs(this.buffer.duration - 4) < 0.001
          ) {
            window.musicLoops += 1;
          }
          return start.apply(this, args);
        };
      });
      await page.goto(url);
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );

      const cards = page.locator("[data-cue]");
      assert.equal(await cards.count(), 4);
      for (const card of await cards.all()) {
        const status = card.locator(".cue-status");
        await card.getByRole("button", { name: "Play", exact: true }).click();
        await status.locator("xpath=self::*[@data-ended='1']").waitFor();
        assert.equal(await status.getAttribute("data-dropped"), "0");

        await card
          .getByRole("button", { name: "Play ×5 fast", exact: true })
          .click();
        await status.locator("xpath=self::*[@data-ended='4']").waitFor();
        assert.equal(await status.getAttribute("data-faded"), "2");
        assert.equal(await status.getAttribute("data-dropped"), "0");
      }

      await page.getByRole("slider", { name: "Total voices" }).press("Home");
      const quiet = page.locator('[data-cue="quiet"]');
      const loud = page.locator('[data-cue="loud"]');
      await page.evaluate(() => {
        document.querySelector('[data-cue="quiet"] .play').click();
        document.querySelector('[data-cue="loud"] .play').click();
      });
      await loud
        .locator(".cue-status")
        .locator("xpath=self::*[@data-ended='5']")
        .waitFor();
      assert.equal(
        await quiet.locator(".cue-status").getAttribute("data-faded"),
        "3",
      );
      await page.getByRole("button", { name: "Kit default" }).click();

      await page.getByRole("button", { name: "Pad", exact: true }).click();
      await page.waitForFunction(() => window.musicLoops === 2);
      await page
        .getByRole("button", { name: "Pad + pulse", exact: true })
        .click();
      assert.equal(
        await page.locator("#music-status").textContent(),
        "Pad + pulse selected",
      );

      const voice = page.locator('[data-cue="voice"]');
      await voice
        .getByRole("button", { name: "Play ×5 fast", exact: true })
        .click();
      await page.getByRole("button", { name: /^Stop cues/ }).click();
      await voice
        .locator(".cue-status")
        .locator("xpath=self::*[number(@data-faded) > 2]")
        .waitFor();
      assert.deepEqual(errors, []);
      console.log(
        viewport.width +
          "×" +
          viewport.height +
          ": cue endings, caps, stop and music loops passed",
      );
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}
