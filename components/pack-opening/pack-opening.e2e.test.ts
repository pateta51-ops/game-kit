import { existsSync } from 'node:fs';
import { build } from 'esbuild';
import { chromium, webkit, type Browser, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

let script: string;
let css: string;
beforeAll(async () => {
  const bundle = await build({ bundle: true, write: false, outfile: 'pack.js', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' },
    stdin: { loader: 'tsx', resolveDir: import.meta.dirname, contents: `
      import { createRoot } from 'react-dom/client';
      import { PackArt, PackOpening } from './ui.tsx';
      const root = document.getElementById('root');
      const speed = root.dataset.speed === 'instant' ? 'instant' : Number(root.dataset.speed ?? 1);
      const art = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 440 680"><rect width="440" height="680" fill="#36c"/></svg>');
      createRoot(root).render(root.dataset.view === 'shelf'
        ? <PackArt art={art} aura={['#7af', '#f7a']} label="Open pack" speed={speed} onOpen={() => {}} />
        : <PackOpening art={art} speed={speed} reward={[{ item: 'x', tier: 0 }]} back={() => <i>back</i>} face={(i) => <b>{i}</b>} onTear={() => { root.dataset.tear = '1'; }} />);
    ` } });
  script = bundle.outputFiles.find((f) => f.path.endsWith('.js'))!.text;
  css = bundle.outputFiles.find((f) => f.path.endsWith('.css'))!.text;
});

async function mount(page: Page, attrs: string) {
  await page.setContent(`<!doctype html><style>body{margin:0}</style><main id="root" style="width:800px;height:600px" ${attrs}></main>`);
  await page.addStyleTag({ content: css });
  await page.addScriptTag({ content: script });
}

for (const engine of [chromium, webkit]) {
  describe.skipIf(!existsSync(engine.executablePath()) && (engine === webkit || !process.env['CI']))(`pack-opening in ${engine.name()}`, () => {
    let browser: Browser;
    beforeAll(async () => { browser = await engine.launch(); });
    afterAll(async () => { await browser?.close(); });

    it('a pointer drag past half the travel tears the pack and the stage reaches cards', async () => {
      const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
      await mount(page, 'data-view="stage"');
      const arena = page.locator('[data-part="arena"]');
      await arena.waitFor();
      const b = (await arena.boundingBox())!;
      const y = b.y + b.height / 2;
      await page.mouse.move(b.x + b.width / 2, y);
      await page.mouse.down();
      await page.mouse.move(b.x + b.width / 2 + 60, y, { steps: 4 });
      await page.mouse.move(b.x + b.width / 2 + 200, y, { steps: 4 });
      await page.mouse.up();
      await page.locator('[data-phase="cards"]').waitFor({ timeout: 8000 });
      expect(await page.locator('main').getAttribute('data-tear')).toBe('1');
      await page.close();
    });

    it('a drag that is only vertical does not tear', async () => {
      const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
      await mount(page, 'data-view="stage"');
      const b = (await page.locator('[data-part="arena"]').boundingBox())!;
      await page.mouse.move(b.x + 20, b.y + 20);
      await page.mouse.down();
      await page.mouse.move(b.x + 20, b.y + 300, { steps: 5 });
      await page.mouse.up();
      expect(await page.locator('[data-part="pack-stage"]').getAttribute('data-phase')).toBe('sealed');
      await page.close();
    });

    it('the shelf pack transform follows the pointer and stays flat at speed 0', async () => {
      const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
      await mount(page, 'data-view="shelf"');
      const btn = page.locator('[data-part="pack-art"]');
      const tilt = page.locator('[data-part="tilt"]');
      const b = (await btn.boundingBox())!;
      await page.mouse.move(b.x + 5, b.y + 5);
      await page.waitForTimeout(500);
      const a = await tilt.evaluate((e) => (e as HTMLElement).style.transform);
      await page.mouse.move(b.x + b.width - 5, b.y + b.height - 5);
      await page.waitForTimeout(500);
      const c = await tilt.evaluate((e) => (e as HTMLElement).style.transform);
      expect(a).not.toBe('');
      expect(c).not.toBe(a);
      await page.close();
      const flat = await browser.newPage({ viewport: { width: 900, height: 700 } });
      await mount(flat, 'data-view="shelf" data-speed="0"');
      const fb = (await flat.locator('[data-part="pack-art"]').boundingBox())!;
      await flat.mouse.move(fb.x + 5, fb.y + 5);
      await flat.waitForTimeout(400);
      expect(await flat.locator('[data-part="tilt"]').evaluate((e) => (e as HTMLElement).style.transform)).toBe('');
      await flat.close();
    });
  });
}
