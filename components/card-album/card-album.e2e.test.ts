import { existsSync } from 'node:fs';
import { build } from 'esbuild';
import { chromium, webkit, type Browser, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

let script: string;
let css: string;
beforeAll(async () => {
  const bundle = await build({ bundle: true, write: false, outfile: 'album.js', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' },
    stdin: { loader: 'tsx', resolveDir: import.meta.dirname, contents: `
      import { createRoot } from 'react-dom/client';
      import { CardAlbum } from './ui.tsx';
      const items = Array.from({ length: 20 }, (_, i) => 'Card ' + (i + 1));
      createRoot(document.getElementById('root')).render(<CardAlbum items={items} slot={(s) => <b>{s}</b>} speed={1}
        labels={{ prev: 'Previous', next: 'Next', page: 'Page {n}', open: 'Open' }} />);
    ` } });
  script = bundle.outputFiles.find((file) => file.path.endsWith('.js'))!.text;
  css = bundle.outputFiles.find((file) => file.path.endsWith('.css'))!.text;
});

async function mount(page: Page, width: number) {
  await page.setViewportSize({ width, height: 900 });
  await page.setContent('<!doctype html><style>html{font-size:16px}body{margin:0}[data-part=page]{background:#eee;min-height:10rem}</style><main id="root"></main>');
  await page.addStyleTag({ content: css });
  await page.addScriptTag({ content: script });
  await page.locator('[data-part="album"]').waitFor();
}
const numbers = (page: Page) => page.locator('[data-part="page-number"]').allTextContents();

for (const engine of [chromium, webkit]) {
  describe.skipIf(!existsSync(engine.executablePath()) && (engine === webkit || !process.env['CI']))(`card-album in ${engine.name()}`, () => {
    let browser: Browser;
    beforeAll(async () => { browser = await engine.launch(); });
    afterAll(async () => { await browser?.close(); });

    it('shows eight pockets on two pages at 1280px and four on one page at 600px', async () => {
      const page = await browser.newPage();
      await mount(page, 1280);
      expect(await page.locator('[data-part="pocket"]').count()).toBe(8);
      expect(await numbers(page)).toEqual(['Page 1', 'Page 2']);
      await mount(page, 600);
      expect(await page.locator('[data-part="pocket"]').count()).toBe(4);
      expect(await numbers(page)).toEqual(['Page 1']);
      await page.close();
    });

    it('next shows the leaf with a rotating transform mid-turn and the new page numbers after it', async () => {
      const page = await browser.newPage();
      await mount(page, 1280);
      await page.locator('[data-part="next"]').click();
      await page.waitForTimeout(200);
      const t1 = await page.locator('[data-part="leaf"]').evaluate((e) => getComputedStyle(e).transform);
      await page.waitForTimeout(80);
      const t2 = await page.locator('[data-part="leaf"]').evaluate((e) => getComputedStyle(e).transform);
      expect(t1).not.toBe('none');
      expect(t2).not.toBe(t1);
      await page.locator('[data-part="leaf"]').waitFor({ state: 'detached', timeout: 3000 });
      expect(await numbers(page)).toEqual(['Page 3', 'Page 4']);
      await page.close();
    });

    it('the dog-ear turns too', async () => {
      const page = await browser.newPage();
      await mount(page, 1280);
      await page.getByRole('button', { name: 'Next', exact: true }).first().click({ timeout: 3000, position: { x: 30, y: 30 } });
      await page.locator('[data-part="leaf"]').waitFor({ state: 'detached', timeout: 3000 });
      expect(await numbers(page)).toEqual(['Page 3', 'Page 4']);
      await page.close();
    });
  });
}
