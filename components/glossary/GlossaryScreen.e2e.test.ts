import { existsSync } from 'node:fs';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import { expect, it } from 'vitest';

it.skipIf(!existsSync(chromium.executablePath()) && !process.env['CI'])('K845 deep link shows the definition with its focused toggle', async () => {
  const { outputFiles } = await build({ bundle: true, write: false, format: 'esm', jsx: 'automatic', loader: { '.css': 'empty' }, stdin: {
    loader: 'tsx', resolveDir: import.meta.dirname, contents: `
      import { createRoot } from 'react-dom/client';
      import { GlossaryProvider, GlossaryScreen } from './ui.ts';
      const entries = Array.from({ length: 200 }, (_, i) => ({ id: 'entry-' + i, term: 'Entry ' + i, summary: 'A definition.' }));
      createRoot(document.getElementById('root')).render(
        <GlossaryProvider entries={entries}><GlossaryScreen kinds={[]} initial="entry-193" /></GlossaryProvider>,
      );
    `,
  } });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.setContent('<style>.kit-glo-screen-toggle { min-height: 40px }</style><div id="root"></div>');
    await page.addScriptTag({ type: 'module', content: outputFiles[0]!.text });
    const toggle = page.getByRole('button', { name: 'Entry 193', expanded: true });
    const definition = await page.getByText('A definition.', { exact: true }).boundingBox();
    const box = await toggle.boundingBox();
    expect(await toggle.evaluate((el) => document.activeElement === el)).toBe(true);
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.y + box!.height).toBeLessThanOrEqual(900);
    expect(definition!.y + definition!.height).toBeLessThanOrEqual(900);
  } finally {
    await browser.close();
  }
});
