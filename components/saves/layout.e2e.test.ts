import { existsSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { CONTENT, COUNTER } from '../engine-core/fake/counter.ts';
import { makeSaves } from './index.ts';
import { SavesScreen } from './ui.ts';

it.skipIf(!existsSync(chromium.executablePath()) && !process.env['CI'])('K863 keeps native file-button padding until configured', async () => {
  const saves = makeSaves({ game: COUNTER, content: CONTENT, database: 'layout-test', filePrefix: 'layout' });
  const markup = renderToStaticMarkup(createElement(SavesScreen, {
    saves, history: null, summary: () => '', onLoad: () => undefined,
  }));
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.setContent(`<!doctype html><main>${markup}</main><input id="native" type="file">`);
    await page.addStyleTag({ content: readFileSync(new URL('./saves.css', import.meta.url), 'utf8') });
    const padding = (selector: string) => page.locator(selector)
      .evaluate((input) => getComputedStyle(input, '::file-selector-button').padding);
    const picker = '[data-testid="save-import"]';
    expect(await padding(picker)).toBe(await padding('#native'));
    await page.addStyleTag({ content: 'main { --sav-control-padding: 9px 15px; }' });
    expect(await padding(picker)).toBe('9px 15px');
  } finally {
    await browser.close();
  }
});
