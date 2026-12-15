import { existsSync } from 'node:fs';
import { build } from 'esbuild';
import { chromium, webkit, type Browser, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

let script: string;
let css: string;
beforeAll(async () => {
  const bundle = await build({ bundle: true, write: false, outfile: 'shine.js', jsx: 'automatic', loader: { '.css': 'css' },
    stdin: { loader: 'tsx', resolveDir: import.meta.dirname, contents: `
      import './looks/shine.css';
      import { createRoot } from 'react-dom/client';
      import { ShineSurface } from './ui.tsx';
      const root = document.getElementById('root');
      createRoot(root).render(<div style={{ width: 240, height: 345 }}><ShineSurface finish="holo" label="Card" speed={root.hasAttribute('data-still') ? 0 : 1}><div style={{ background: '#345', width: '100%', height: '100%' }} /></ShineSurface></div>);
    ` } });
  script = bundle.outputFiles.find((file) => file.path.endsWith('.js'))!.text;
  css = bundle.outputFiles.find((file) => file.path.endsWith('.css'))!.text;
});

async function mount(page: Page, still = false) {
  await page.setContent(`<!doctype html><style>html{font-size:16px}body{margin:40px}</style><main id="root" ${still ? 'data-still' : ''}></main>`);
  await page.addStyleTag({ content: css });
  await page.addScriptTag({ content: script });
  await page.waitForFunction(() => document.querySelector<HTMLElement>('[data-part="shine"]')?.style.getPropertyValue('--shine-tilt-x') !== undefined && document.querySelector<HTMLElement>('[data-part="shine"]')!.style.getPropertyValue('--shine-tilt-x') !== '');
}
const vars = (page: Page) => page.getByRole('group', { name: 'Card' }).evaluate((el) => ({
  x: el.style.getPropertyValue('--shine-x'), tiltX: el.style.getPropertyValue('--shine-tilt-x'), tiltY: el.style.getPropertyValue('--shine-tilt-y'), light: el.style.getPropertyValue('--shine-light'),
}));

for (const engine of [chromium, webkit]) {
  describe.skipIf(!existsSync(engine.executablePath()) && (engine === webkit || !process.env['CI']))(`card-shine in ${engine.name()}`, () => {
    let browser: Browser;
    beforeAll(async () => { browser = await engine.launch(); });
    afterAll(async () => { await browser?.close(); });

    it('a corner changes the tilt and light variables and the canvas is painted', async () => {
      const page = await browser.newPage({ reducedMotion: 'no-preference' });
      try {
        await mount(page);
        const rest = await vars(page);
        expect(rest.tiltX).toBe('0deg');
        const box = (await page.getByRole('group', { name: 'Card' }).boundingBox())!;
        await page.mouse.move(box.x + 14, box.y + 14);
        await page.waitForFunction(() => { const st = document.querySelector<HTMLElement>('[data-part="shine"]')!.style; return parseFloat(st.getPropertyValue('--shine-tilt-x')) > 5 && parseFloat(st.getPropertyValue('--shine-x')) < 10 && parseFloat(st.getPropertyValue('--shine-light')) > 0.2; });
        const lit = await vars(page);
        expect(parseFloat(lit.tiltX)).toBeGreaterThan(5);
        expect(parseFloat(lit.tiltY)).toBeLessThan(-5);
        expect(parseFloat(lit.x)).toBeLessThan(10);
        expect(parseFloat(lit.light)).toBeGreaterThan(0.2);
        await page.waitForSelector('canvas[data-painted]');
      } finally { await page.close(); }
    });

    it('speed 0 keeps the tilt at 0 while the light follows', async () => {
      const page = await browser.newPage();
      try {
        await mount(page, true);
        const box = (await page.getByRole('group', { name: 'Card' }).boundingBox())!;
        await page.mouse.move(box.x + 14, box.y + 14);
        await page.waitForFunction(() => document.querySelector<HTMLElement>('[data-part="shine"]')!.style.getPropertyValue('--shine-light') === '1');
        const lit = await vars(page);
        expect(lit.tiltX).toBe('0deg');
        expect(lit.tiltY).toBe('0deg');
        expect(parseFloat(lit.x)).toBeLessThan(10);
      } finally { await page.close(); }
    });
  });
}
