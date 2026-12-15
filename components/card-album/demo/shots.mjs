// K918 demo, not shipped. Run in WSL from a folder with node_modules (esbuild, playwright, react, react-dom):
//   node components/card-album/demo/shots.mjs <outdir>
// Writes the shots and sheet.png (all of them on one page). Never committed.
const dyn = (m) => import(m);
const { build } = await dyn('esbuild');
const { chromium } = await dyn('playwright').catch(() => dyn('playwright-core'));
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const out = process.argv[2] ?? 'shots';
mkdirSync(out, { recursive: true });
await build({ entryPoints: [join(here, 'main.tsx')], bundle: true, outdir: join(out, 'site'), loader: { '.css': 'css' }, jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' } });
writeFileSync(join(out, 'site', 'index.html'), '<meta charset=utf-8><link rel=stylesheet href=main.css><div id=root></div><script src=main.js></script>');
const url = (s) => `file://${join(out, 'site', 'index.html')}?${s}`;
const b = await chromium.launch();
const names = [];
async function shot(name, s, w, act) {
  const p = await b.newPage({ viewport: { width: w, height: w > 700 ? 760 : 900 } });
  await p.goto(url(s)); await p.waitForTimeout(200);
  if (act) await act(p);
  await p.screenshot({ path: join(out, `${name}.png`) }); names.push(name); await p.close();
}
await shot('cover-closed', 'mode=closed', 1280);
await shot('open-spread', '', 1280);
await shot('mid-turn-next', '', 1280, async (p) => { await p.locator('[data-part=next]').click(); await p.waitForTimeout(200); });
await shot('mid-turn-previous', '', 1280, async (p) => { await p.locator('[data-part=next]').click(); await p.waitForTimeout(700); await p.locator('[data-part=prev]').click(); await p.waitForTimeout(200); });
await shot('phone-open', '', 390);
await shot('phone-mid-turn', '', 390, async (p) => { await p.locator('[data-part=next]').click(); await p.waitForTimeout(200); });
await shot('speed-0-after-next', 'speed=0', 1280, async (p) => { await p.locator('[data-part=next]').click(); await p.waitForTimeout(100); });
const sp = await b.newPage({ viewport: { width: 1600, height: 1500 } });
await sp.setContent(`<body style="margin:0;background:#111;display:flex;flex-wrap:wrap;gap:8px">${names.map((n) => `<figure style="margin:0;color:#fff;font:12px sans-serif"><img style="width:${n.startsWith('phone') ? 180 : 780}px" src="data:image/png;base64,${readFileSync(join(out, `${n}.png`)).toString('base64')}"><figcaption>${n}</figcaption></figure>`).join('')}</body>`);
await sp.screenshot({ path: join(out, 'sheet.png'), fullPage: true });
await b.close();
