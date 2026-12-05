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
      const cards = Array.from({ length: root.hasAttribute('data-long') ? 42 : 7 }, (_, i) => 'Card ' + (i + 1));
      const drag = root.hasAttribute('data-drag-active') ? {
        dragging: { source: cards[0] },
        sourceProps: (id) => ({ 'data-drag': id, onPointerDown() {} }),
      } : undefined;
      createRoot(root).render(<CardHand view={{ cards }} face={(id) => root.hasAttribute('data-face-control')
        ? <button style={{ marginLeft: 12 }}>Details for {id}</button> : <b>{id}</b>} cardLabel={(id) => id}
        hint={() => 'Choose'} speed="instant" disableNeighbourSlide={root.hasAttribute('data-fixed')}
        suppressLift={root.hasAttribute('data-suppressed')} drag={drag} faceEvents={root.hasAttribute('data-events')}
        tilt={root.hasAttribute('data-flat') ? { step: 0, total: 0 } : undefined}
        onTap={(id) => { root.dataset.tap = (root.dataset.tap ?? '') + id; }} />);
    ` } });
  script = bundle.outputFiles.find((file) => file.path.endsWith('.js'))!.text;
  css = bundle.outputFiles.find((file) => file.path.endsWith('.css'))!.text;
});

async function mount(page: Page, width: number, control = '', stylesheet = css) {
  await page.setContent(`<!doctype html><style>html{font-size:16px}body{margin:120px 60px}
    [data-part=face]{background:#222}</style><main id="root" style="width:${String(width)}px" ${control}></main>`);
  await page.addStyleTag({ content: stylesheet });
  await page.addScriptTag({ content: script });
  await page.getByRole('button', { name: 'Card 7', exact: true }).waitFor({ state: 'attached' });
}

const transforms = (page: Page) => page.locator('[data-part="face"]').evaluateAll((faces) =>
  faces.map((face) => getComputedStyle(face).transform));
const neighbours = (faces: string[]) => faces.filter((_, i) => i !== 3);

async function expectPaintedFocus(page: Page) {
  const focused = await page.screenshot();
  const hide = await page.addStyleTag({ content: `
    [data-part="strip"], [data-part="face"], [data-part="fan"]::after {
      outline-color: transparent !important;
    }
  ` });
  const withoutOutline = await page.screenshot();
  await hide.evaluate((style) => { style.parentNode?.removeChild(style); });
  expect(focused.equals(withoutOutline), 'The focus outline must change the rendered pixels').toBe(false);
}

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
        const strip = page.getByRole('button', { name: 'Card 1', exact: true });
        expect(await strip.evaluate((el) => parseFloat(getComputedStyle(el).width) === 0)).toBe(width === 144);
        await page.keyboard.press('Tab');
        expect(await strip.evaluate((el) => el === document.activeElement)).toBe(true);
        await expectPaintedFocus(page);
      } finally { await page.close(); }
    });

    it('paints the suppressed strip outline at 145px without anchor positioning', async () => {
      const page = await browser.newPage({ viewport: { width: 320, height: 340 } });
      try {
        // Emulate an engine that rejects both anchor positioning declarations and the feature query.
        const fallbackCss = css.replace(/^\s*(?:(?:anchor-name|position-anchor|position-visibility):|inset: anchor\()[^;]+;/gm, '')
          .replace('@supports (anchor-name: --a)', '@supports (anchor-name: 1)');
        await mount(page, 145, 'data-suppressed', fallbackCss);
        const strip = page.getByRole('button', { name: 'Card 1', exact: true });
        await page.keyboard.press('Tab');
        expect(await strip.evaluate((el) => el === document.activeElement)).toBe(true);
        await expectPaintedFocus(page);
      } finally { await page.close(); }
    });

    it('paints suppressed focus after Tab into a face control', async () => {
      const page = await browser.newPage({ viewport: { width: 320, height: 340 } });
      try {
        await mount(page, 144, 'data-suppressed data-events data-flat data-face-control');
        const strip = page.getByRole('button', { name: 'Card 1', exact: true });
        const control = page.getByRole('button', { name: 'Details for Card 1' });
        await page.keyboard.press('Tab');
        expect(await strip.evaluate((el) => el === document.activeElement)).toBe(true);
        await page.keyboard.press('Tab');
        expect(await control.evaluate((el) => el === document.activeElement)).toBe(true);
        await expectPaintedFocus(page);
      } finally { await page.close(); }
    });

    it.each([
      { state: 'the focused card is being dragged', width: 420, control: 'data-drag-active', stripWidth: 46, visibility: 'hidden' },
      { state: '42 flat cards overlap', width: 144, control: 'data-long data-flat', stripWidth: 0, visibility: 'visible' },
    ])('paints suppressed keyboard focus when $state', async ({ width, control, stripWidth, visibility }) => {
      const page = await browser.newPage();
      try {
        await mount(page, width, 'data-suppressed ' + control);
        const strip = page.getByRole('button', { name: 'Card 1', exact: true });
        expect(await strip.evaluate((el) => parseFloat(getComputedStyle(el).width))).toBe(stripWidth);
        await page.keyboard.press('Tab');
        expect(await strip.evaluate((el) => el === document.activeElement)).toBe(true);
        expect(await page.locator('[data-part="face"]').first().evaluate((el) => getComputedStyle(el).visibility)).toBe(visibility);
        await expectPaintedFocus(page);
      } finally { await page.close(); }
    });

    it('paints suppressed focus with faceEvents and leaves the neighbour strip clickable', async () => {
      const page = await browser.newPage();
      try {
        await mount(page, 420, 'data-suppressed data-events data-flat');
        const strip = page.getByRole('button', { name: 'Card 1', exact: true });
        const neighbour = page.getByRole('button', { name: 'Card 2' });
        const box = (await neighbour.boundingBox())!;
        const point = { x: box.x + 7, y: box.y + 30 };
        const hitsNeighbour = () => neighbour.evaluate((el, { x, y }) => document.elementFromPoint(x, y) === el, point);
        expect(await hitsNeighbour()).toBe(true);
        await page.keyboard.press('Tab');
        expect(await strip.evaluate((el) => el === document.activeElement)).toBe(true);
        await expectPaintedFocus(page);
        expect.soft(await hitsNeighbour()).toBe(true);
        expect.soft(await neighbour.evaluate((el, { x, y }) => document.elementFromPoint(x, y) === el, {
          x: point.x, y: box.y + 1,
        })).toBe(true);
        await page.mouse.click(point.x, point.y);
        expect(await page.locator('#root').getAttribute('data-tap')).toBe('Card 2');
      } finally { await page.close(); }
    });
  });
}
