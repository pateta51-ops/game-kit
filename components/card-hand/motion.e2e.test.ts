import { existsSync } from 'node:fs';
import { build } from 'esbuild';
import { chromium, webkit, type Browser, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

let script: string;
let css: string;
beforeAll(async () => {
  const bundle = await build({ bundle: true, write: false, outfile: 'hand.js', jsx: 'automatic',
    stdin: { loader: 'tsx', resolveDir: import.meta.dirname, contents: `
      import { createRoot } from 'react-dom/client';
      import { CardHand } from './ui.tsx';
      const root = document.getElementById('root');
      const cards = Array.from({ length: 7 }, (_, i) => 'Card ' + (i + 1));
      createRoot(root).render(<CardHand view={{ cards }} face={() => null} cardLabel={(id) => id}
        hint={() => 'Choose'} speed="instant" disableNeighbourSlide={root.hasAttribute('data-fixed')}
        suppressLift={root.hasAttribute('data-suppressed')} />);
    ` } });
  script = bundle.outputFiles.find((file) => file.path.endsWith('.js'))!.text;
  css = bundle.outputFiles.find((file) => file.path.endsWith('.css'))!.text;
});

async function mount(page: Page, width: number, control = '') {
  await page.setContent(`<!doctype html><style>html{font-size:16px}body{margin:120px 60px}
    [data-part=face]{background:#222}</style><main id="root" style="width:${String(width)}px" ${control}></main>`);
  await page.addStyleTag({ content: css });
  await page.addScriptTag({ content: script });
  await page.getByRole('button', { name: 'Card 7' }).waitFor();
}

const transforms = (page: Page) => page.locator('[data-part="face"]').evaluateAll((faces) =>
  faces.map((face) => getComputedStyle(face).transform));
const neighbours = (faces: string[]) => faces.filter((_, i) => i !== 3);

for (const engine of [chromium, webkit]) {
  describe.skipIf(!existsSync(engine.executablePath()) && (engine === webkit || !process.env['CI']))(`card-hand motion in ${engine.name()}`, () => {
    let browser: Browser;
    beforeAll(async () => { browser = await engine.launch(); });
    afterAll(async () => { await browser?.close(); });

    it.each(['default', 'data-fixed', 'data-suppressed'])('controls hover and focus motion with %s', async (control) => {
      const page = await browser.newPage();
      try {
        await mount(page, 560, control === 'default' ? '' : control);
        const strip = page.getByRole('button', { name: 'Card 4' });
        const hint = page.locator('[data-part="hint"]').nth(3);
        const hitTarget = () => strip.evaluate((button) => getComputedStyle(button, '::before').content);
        const idle = await transforms(page);
        const idleTarget = await hitTarget();
        const expectMotion = (active: string[]) => {
          if (control === 'data-suppressed') expect.soft(active[3]).toBe(idle[3]);
          else expect.soft(active[3]).not.toBe(idle[3]);
          if (control === 'default') expect.soft(neighbours(active)).not.toEqual(neighbours(idle));
          else expect.soft(neighbours(active)).toEqual(neighbours(idle));
        };

        await strip.hover();
        expectMotion(await transforms(page));
        const hoverTarget = await hitTarget();
        if (control === 'data-suppressed') expect.soft(hoverTarget).toBe(idleTarget);
        else expect.soft(hoverTarget).not.toBe(idleTarget);
        const hintVisibility = control === 'data-suppressed' ? 'hidden' : 'visible';
        expect.soft(await hint.evaluate((el) => getComputedStyle(el).visibility)).toBe(hintVisibility);

        await page.mouse.move(0, 0);
        for (let i = 0; i < 4; i++) await page.keyboard.press('Tab');
        expect(await strip.evaluate((el) => el === document.activeElement)).toBe(true);
        expectMotion(await transforms(page));
        expect.soft(await hint.evaluate((el) => getComputedStyle(el).visibility)).toBe(hintVisibility);
      } finally { await page.close(); }
    });

    it.each([144, 145])('paints suppressed keyboard focus in a %ipx fan', async (width) => {
      const page = await browser.newPage({ viewport: { width: 320, height: 340 } });
      try {
        await mount(page, width, 'data-suppressed');
        const strip = page.getByRole('button', { name: 'Card 1' });
        expect(await strip.evaluate((el) => parseFloat(getComputedStyle(el).width) === 0)).toBe(width === 144);
        await page.keyboard.press('Tab');
        expect(await strip.evaluate((el) => el === document.activeElement)).toBe(true);
        const focused = await page.screenshot();
        await page.addStyleTag({ content: '[data-part="strip"], [data-part="face"] { outline-color: transparent !important; }' });
        const withoutOutline = await page.screenshot();
        expect(focused.equals(withoutOutline), 'The focus outline must change the rendered pixels').toBe(false);
      } finally { await page.close(); }
    });
  });
}
