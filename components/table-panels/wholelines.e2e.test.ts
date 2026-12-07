import { existsSync } from 'node:fs';
import { build } from 'esbuild';
import { chromium, type Browser, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

describe.skipIf(!existsSync(chromium.executablePath()) && !process.env['CI'])('K886 LogPanel wholeLines refits in Chromium', () => {
  let browser: Browser;
  let script: string;
  beforeAll(async () => {
    const result = await build({ bundle: true, write: false, jsx: 'automatic', stdin: { loader: 'tsx', resolveDir: import.meta.dirname, contents: `
      import { createRoot } from 'react-dom/client';
      import { LogPanel } from './ui.tsx';
      const lines = [1, 2, 3, 4, 5, 6, 7, 8].map((id) => ({ id, turn: id < 4 ? 1 : 2, text: 'row ' + id }));
      createRoot(document.getElementById('root')).render(<LogPanel lines={lines} wholeLines order="newest-first" renderLine={(l) => <span className="log-line">{l.text}</span>} />);
    ` } });
    script = result.outputFiles[0]!.text;
    browser = await chromium.launch();
  });
  afterAll(async () => { await browser?.close(); });

  const read = (page: Page) => page.evaluate(() => {
    const el = document.querySelector<HTMLElement>('[data-part=log-lines]')!;
    const top = el.getBoundingClientRect().top;
    return { fit: parseFloat(el.style.height), bottoms: [...el.querySelectorAll('h4, li')].map((x) => x.getBoundingClientRect().bottom - top) };
  });

  it('a row that grows with no change in line count: the box re-fits to a whole entry, with no observer loop', async () => {
    const page = await browser.newPage({ viewport: { width: 1000, height: 800 } });
    try {
      await page.setContent(`<style>
        #cell { height: 500px; } [data-part=log] { height: 100%; }
        [data-part=log-lines] { height: 100%; overflow: auto; }
        h4 { margin: 0; height: 20px; } ul { margin: 0; padding: 0; list-style: none; }
        li { height: 48.6px; }
      </style><div id="cell"><div id="root" style="display:contents"></div></div>`);
      await page.addScriptTag({ content: script });
      await page.waitForFunction(() => document.querySelector<HTMLElement>('[data-part=log-lines]')?.style.height);
      await page.evaluate(() => { const el = document.querySelector<HTMLElement>('[data-part=log-lines]')!; (window as unknown as { writes: number }).writes = 0; new MutationObserver(() => { (window as unknown as { writes: number }).writes++; }).observe(el, { attributes: true, attributeFilter: ['style'] }); });
      const before = await read(page);
      await page.evaluate(() => { document.querySelectorAll<HTMLElement>('li')[3]!.style.height = '78.6px'; });
      await page.waitForTimeout(500);
      const after = await read(page);
      const writes = await page.evaluate(() => (window as unknown as { writes: number }).writes);
      console.log('K886 e2e', JSON.stringify({ before: before.fit, after: after.fit, bottoms: after.bottoms.map((b) => +b.toFixed(2)), writes }));
      expect(after.bottoms.some((b) => Math.abs(b - after.fit) < 0.01)).toBe(true);
      expect(after.fit).not.toBe(before.fit);
      expect(writes).toBeLessThan(10);
    } finally { await page.close(); }
  });
});
