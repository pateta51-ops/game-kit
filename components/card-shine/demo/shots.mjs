// Demo, not shipped. Run in WSL from a folder with node_modules (esbuild, playwright, react, react-dom):
//   node components/card-shine/demo/shots.mjs <outdir>   (use a folder under /tmp)
const dyn = (m) => import(m);
const { build } = await dyn('esbuild');
const { chromium } = await dyn('playwright').catch(() => dyn('playwright-core'));
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const out = process.argv[2] ?? 'shots';
mkdirSync(out, { recursive: true });
await build({ entryPoints: [join(here, 'main.tsx')], bundle: true, outdir: join(out, 'site'), loader: { '.css': 'css' }, jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' } });
writeFileSync(join(out, 'site', 'index.html'), '<meta charset=utf-8><link rel=stylesheet href=main.css><div id=root></div><script src=main.js></script>');
const url = (s) => `file://${join(out, 'site', 'index.html')}?${s}`;
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
const shot = async (name, s, act, wait = 700) => { await p.goto(url(s)); await p.waitForTimeout(200); if (act) await act(); await p.waitForTimeout(wait); await p.screenshot({ path: join(out, `${name}.png`) }); };
// cells sit at x = 40 + 276 * n, y = 40; the pointer goes to the top-left corner of the third card (holo)
await shot('rest', '');
await shot('pointer-corner', '', () => p.mouse.move(40 + 276 * 3 + 16, 56));
await shot('idle-1s', 'idle=1', null, 1000);
await shot('speed-0', 'speed=0', () => p.mouse.move(40 + 276 * 3 + 16, 56));
console.log(await p.$$eval('canvas[data-painted]', (c) => c.length), 'canvases painted');
await b.close();
