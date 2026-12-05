import { existsSync, readFileSync } from 'node:fs';
import { build } from 'esbuild';
import { chromium, webkit } from 'playwright-core';
import { expect, it } from 'vitest';

for (const engine of [chromium, webkit]) {
  it.skipIf(!existsSync(engine.executablePath()) && (engine === webkit || !process.env['CI']))(
    `K857 reports below at the left edge in ${engine.name()}`,
    async () => {
      const { outputFiles } = await build({ bundle: true, write: false, format: 'esm', jsx: 'automatic', loader: { '.css': 'empty' }, stdin: {
        loader: 'tsx', resolveDir: import.meta.dirname, contents: `
          import { createRoot } from 'react-dom/client';
          import { anchorOf } from './index.ts';
          import { GlossaryProvider, GlossaryText, LookupHost } from './ui.ts';
          const entries = [{ id: 'marker', term: 'Marker', summary: 'A wooden counter.' }];
          const result = document.getElementById('placement');
          createRoot(document.getElementById('root')).render(
            <GlossaryProvider entries={entries}>
              <GlossaryText text="Marker" />
              <LookupHost phone={false} prefer={['right', 'below']}
                avoid={() => [anchorOf(document.getElementById('avoid'))]}
                onPlaced={(placement) => { result.textContent = JSON.stringify(placement); }} />
            </GlossaryProvider>,
          );
        `,
      } });
      const browser = await engine.launch();
      try {
        const page = await browser.newPage({ viewport: { width: 1000, height: 800 } });
        await page.setContent(`<style>
          .kit-glo-link { position: fixed; left: -40px; top: 350px; width: 40px; height: 20px; }
          #avoid { position: fixed; left: 100px; top: 250px; width: 200px; height: 100px; }
          .kit-glo-pop { box-sizing: border-box; width: 300px; height: 200px; }
        </style><div id="root"></div><div id="avoid"></div><output id="placement" hidden></output>`);
        await page.addStyleTag({ content: readFileSync(new URL('./glossary.css', import.meta.url), 'utf8') });
        await page.addScriptTag({ type: 'module', content: outputFiles[0]!.text });
        // The anchor is entirely off-screen, so dispatch its click without a pointer.
        await page.getByTestId('glossary-link').dispatchEvent('click');
        const popover = page.getByTestId('lookup');
        expect(await popover.boundingBox()).toEqual({ x: 12, y: 382, width: 300, height: 200 });
        expect(await popover.getAttribute('data-side')).toBe('below');
        expect(await page.locator('#placement').textContent()).toBe(JSON.stringify({
          side: 'below', rect: { left: 12, top: 382, right: 312, bottom: 582 },
        }));
      } finally {
        await browser.close();
      }
    },
  );
}
