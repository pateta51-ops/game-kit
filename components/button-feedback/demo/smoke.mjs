// Browser smoke, not shipped. In WSL from a checkout with node_modules (esbuild, playwright-core, react, react-dom):
//   heavy run --slots all -- node components/button-feedback/demo/smoke.mjs <outdir>
// Serves the esbuild bundle of the demo on 5291 and runs Chromium and WebKit. Exit code 1 on any failed check.
/* global window, document, createImageBitmap, OffscreenCanvas, MutationObserver */
import { mkdirSync, writeFileSync, copyFileSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
const dyn = (m) => import(m);
const { build } = await dyn("esbuild");
const { chromium, webkit } = await dyn("playwright-core");

const here = dirname(fileURLToPath(import.meta.url));
const out = process.argv[2] ?? "/tmp/button-feedback";
const site = join(out, "site");
mkdirSync(site, { recursive: true });
await build({
  entryPoints: [join(here, "main.tsx")],
  bundle: true,
  outdir: site,
  jsx: "automatic",
  format: "esm",
  define: { "process.env.NODE_ENV": '"production"' },
});
copyFileSync(join(here, "../looks/feedback.css"), join(site, "feedback.css"));
writeFileSync(
  join(site, "index.html"),
  '<meta charset=utf-8><meta name=viewport content="width=device-width"><link rel=stylesheet href=main.css><script>if(location.search.includes("css=1"))document.write("<link rel=stylesheet href=feedback.css>")</script><div id=root></div><script type=module src=main.js></script>',
);
const types = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
};
const server = createServer((req, res) => {
  const f = join(
    site,
    req.url.split("?")[0] === "/" ? "index.html" : req.url.split("?")[0],
  );
  try {
    res.setHeader("content-type", types[extname(f)] ?? "text/plain");
    res.end(readFileSync(f));
  } catch {
    res.statusCode = 404;
    res.end();
  }
}).listen(5291);
const URL0 = "http://localhost:5291/";
let failed = 0;
const say = (ok, msg) => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${msg}`);
};

for (const [name, type] of [
  ["chromium", chromium],
  ["webkit", webkit],
]) {
  const browser = await type.launch();
  const page = await browser.newPage({ viewport: { width: 500, height: 520 } });
  page.on("pageerror", (e) => console.log("pageerror", String(e)));
  const open = async (qs) => {
    await page.goto(URL0 + "?" + qs);
    await page.waitForSelector("button,[role=button]");
    await page.mouse.move(0, 0);
    await page.waitForTimeout(150);
  };
  const shot = (clip) =>
    page.screenshot({
      ...(clip ? { clip } : {}),
      omitBackground: true,
      animations: "disabled",
    });

  // Opt-in proof: nothing bound, the look imported or not.
  await open("css=0&bind=0");
  const a = await shot();
  writeFileSync(join(out, `${name}-unbound-without-css.png`), a);
  await open("css=1&bind=0");
  const b = await shot();
  writeFileSync(join(out, `${name}-unbound-with-css.png`), b);
  say(
    a.equals(b),
    `${name}: unbound page is byte-identical with and without looks/feedback.css (${a.length} bytes)`,
  );

  // checkFeedbackStyles
  await open("css=1");
  say(
    JSON.stringify(
      await page.evaluate(() =>
        window.__check.checkFeedbackStyles(document.body),
      ),
    ) === '{"unstyled":[],"exempt":["span#nofb"]}',
    `${name}: checkFeedbackStyles is unstyled [] and exempt [#nofb] on the bound demo with the look`,
  );
  say(
    JSON.stringify(
      await page.evaluate(() => window.__check.checkFeedback(document.body)),
    ) === '{"unbound":[],"exempt":["span#nofb"]}',
    `${name}: checkFeedback is unbound [] and exempt [#nofb] on the bound demo`,
  );
  await open("css=0");
  const enabled = await page.evaluate(
    () =>
      [...document.querySelectorAll("button,[role=button]")].filter(
        (x) =>
          !x.disabled &&
          x.getAttribute("aria-disabled") !== "true" &&
          !x.closest("[data-no-feedback]"),
      ).length,
  );
  const listed = (
    await page.evaluate(() => window.__check.checkFeedbackStyles(document.body))
  ).unstyled;
  say(
    listed.length === enabled && enabled > 0,
    `${name}: bound without the look lists all ${enabled} enabled buttons (got ${listed.length})`,
  );

  // Positive control: pixels of every enabled button under hover, held press and flash.
  for (const mode of ["page", "modal"]) {
    await open(`css=1&flashMs=3000${mode === "modal" ? "&modal=1" : ""}`);
    const n = await page
      .locator(
        "button:not([disabled]),[role=button]:not([aria-disabled=true]):not([data-no-feedback])",
      )
      .count();
    for (let i = 0; i < n; i++) {
      const el = page
        .locator(
          "button:not([disabled]),[role=button]:not([aria-disabled=true]):not([data-no-feedback])",
        )
        .nth(i);
      const label = `${name} ${mode} #${i} "${((await el.textContent()) ?? "").trim()}"`;
      const bb = await el.boundingBox();
      const clip = {
        x: Math.max(0, bb.x - 8),
        y: Math.max(0, bb.y - 8),
        width: bb.width + 16,
        height: bb.height + 16,
      };
      const cx = bb.x + bb.width / 2;
      const cy = bb.y + bb.height / 2;
      await page.mouse.move(0, 0);
      await page.waitForTimeout(150);
      const rest = await shot(clip);
      await page.mouse.move(cx, cy);
      await page.waitForTimeout(250);
      const hover = await shot(clip);
      say(!rest.equals(hover), `${label}: hover changes pixels`);
      await page.mouse.down();
      await page.waitForTimeout(250);
      const held = await shot(clip);
      const sink = (await el.boundingBox()).y - bb.y;
      say(
        !held.equals(hover),
        `${label}: held press changes pixels, sink ${sink} px`,
      );
      await page.mouse.up();
      await page.waitForTimeout(250);
      const flash = await shot(clip);
      say(
        !flash.equals(hover) && !flash.equals(rest),
        `${label}: flash changes pixels`,
      );
      if (i === 0 || label.includes("Arrow"))
        writeFileSync(
          join(out, `${name}-${mode}-${i}-rest-hover-held-flash.txt`),
          [rest, hover, held, flash]
            .map((x) => x.toString("base64"))
            .join("\n"),
        );
      if (label.includes("Arrow")) {
        for (const [state, png] of [
          ["rest", rest],
          ["hover", hover],
          ["held", held],
          ["flash", flash],
        ]) {
          writeFileSync(join(out, `${name}-arrow-${state}.png`), png);
          const alpha = await page.evaluate(
            async ([b64, w, h]) => {
              const img = await createImageBitmap(
                await (await fetch("data:image/png;base64," + b64)).blob(),
              );
              const c = new OffscreenCanvas(img.width, img.height);
              const g = c.getContext("2d");
              g.drawImage(img, 0, 0);
              const dpr = img.width / w;
              const at = (x, y) =>
                g.getImageData(Math.round(x * dpr), Math.round(y * dpr), 1, 1)
                  .data[3];
              // button box starts 8 px in; the top-right corner of the box lies outside the arrow clip, the point is at the middle of the right edge
              return [at(w - 8 - 2, 8 + 1), at(w - 8 - 3, h / 2)];
            },
            [png.toString("base64"), clip.width, clip.height],
          );
          say(
            alpha[0] === 0 && alpha[1] > 0,
            `${label}: ${state}: corner alpha ${alpha[0]} (want 0), point alpha ${alpha[1]} (want >0)`,
          );
        }
      }
      await page.mouse.move(0, 0);
      await page.waitForTimeout(100);
      await open(`css=1&flashMs=3000${mode === "modal" ? "&modal=1" : ""}`);
    }
    const plays = await page.evaluate(() => window.__plays.length);
    say(
      plays <= 1,
      `${name} ${mode}: the page was reloaded between buttons (last page plays ${plays})`,
    );
  }

  // data-no-feedback: no pixel change on hover or press, no attribute, no sound.
  await open("css=1&flashMs=3000");
  {
    const el = page.locator("#nofb");
    const bb = await el.boundingBox();
    const clip = {
      x: bb.x - 8,
      y: bb.y - 8,
      width: bb.width + 16,
      height: bb.height + 16,
    };
    const rest = await shot(clip);
    await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2);
    await page.waitForTimeout(250);
    const hover = await shot(clip);
    await page.mouse.down();
    await page.waitForTimeout(200);
    const held = await shot(clip);
    await page.mouse.up();
    const st = await page.evaluate(() => ({
      attrs: document.getElementById("nofb").getAttributeNames().join(),
      plays: window.__plays.length,
    }));
    say(
      rest.equals(hover) &&
        rest.equals(held) &&
        st.plays === 0 &&
        !/pressed|flash/.test(st.attrs),
      `${name}: data-no-feedback element: no pixel change, attributes [${st.attrs}], ${st.plays} sounds`,
    );
  }
  // Sound count and flash length, default flashMs.
  await open("css=1");
  const r = await page.evaluate(async () => {
    const el = document.querySelector("[data-feedback-clip]");
    let on = 0;
    let len = 0;
    new MutationObserver(() => {
      if (el.hasAttribute("data-flash")) on = performance.now();
      else if (on) len = performance.now() - on;
    }).observe(el, { attributes: true, attributeFilter: ["data-flash"] });
    el.click();
    await new Promise((x) => setTimeout(x, 500));
    return { len, plays: window.__plays.slice() };
  });
  say(
    r.len >= 190 &&
      r.len <= 260 &&
      r.plays.length === 1 &&
      r.plays[0] === "ui-click",
    `${name}: flash lasted ${r.len.toFixed(0)} ms (default 200), cue ${r.plays.join()}`,
  );
  await browser.close();
}
server.close();
console.log(failed ? `${failed} FAILED` : "ALL OK");
process.exit(failed ? 1 : 0);
