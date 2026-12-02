import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const dyn = (module) => import(module);
const { chromium } = await dyn("playwright-core");
const [url, out = fileURLToPath(new URL("./shots/", import.meta.url))] =
  process.argv.slice(2);
if (!url) throw new Error("Pass the served demo URL as the first argument.");

mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 880, height: 530 } });
  for (const theme of ["dark", "light"]) {
    const demo = new URL(url);
    demo.searchParams.set("theme", theme);
    await page.goto(demo.href);
    await page.locator("polygon").last().waitFor();
    await page.screenshot({ path: join(out, `arrowheads-${theme}.png`) });
  }
} finally {
  await browser.close();
}
