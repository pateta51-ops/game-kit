// Demo, not shipped. Run in WSL from a folder with node_modules (esbuild, playwright-core, react, react-dom):
//   node components/pack-opening/demo/shots.mjs <outdir>
const dyn = (m) => import(m);
const { build } = await dyn('esbuild');
const { chromium } = await dyn('playwright-core');
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const out = process.argv[2] ?? 'shots';
mkdirSync(out, { recursive: true });
await build({ entryPoints: [join(here, 'main.tsx')], bundle: true, outdir: join(out, 'site'), loader: { '.css': 'css' }, jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' } });
writeFileSync(join(out, 'site', 'index.html'), '<meta charset=utf-8><link rel=stylesheet href=main.css><div id=root></div><script src=main.js></script>');
const url = (s) => `file://${join(out, 'site', 'index.html')}?${s}`;
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 900, height: 700 }, deviceScaleFactor: 1 });
const names = [];
const shot = async (name, s, act, wait = 300) => { await p.goto(url(s)); await p.waitForTimeout(200); if (act) await act(); await p.waitForTimeout(wait); await p.screenshot({ path: join(out, `${name}.png`) }); names.push(name); };
const open = async () => { await p.getByRole('button', { name: 'Auto tear' }).click(); };
const reveal = async (ms) => { await p.waitForSelector('[data-phase=cards]', { timeout: 6000 }); await p.getByRole('button', { name: 'Reveal card' }).first().click(); await p.waitForTimeout(ms); };
await shot('shelf-rest', 'view=shelf', null, 600);
await shot('shelf-tilted', 'view=shelf', () => p.mouse.move(300, 250), 700);
await shot('mid-tear', 'view=stage', async () => { await p.mouse.move(450, 330); await p.mouse.down(); await p.mouse.move(530, 330, { steps: 5 }); }, 300);
await shot('burst', 'view=stage', async () => { await open(); await p.waitForTimeout(1620); }, 100);
for (const t of [0, 1, 2]) await shot(`revealed-tier-${t}`, `view=stage&tiers=${t}&n=1`, async () => { await open(); await reveal(t === 2 ? 4600 : 2400); }, 100);
await shot('five-after-reveal-all', 'view=stage&tiers=0,0,1,0,2&n=5', async () => { await open(); await p.waitForSelector('[data-phase=cards]', { timeout: 6000 }); await p.getByRole('button', { name: 'Reveal all' }).click(); await p.waitForTimeout(7500); }, 100);
await shot('speed-0', 'view=stage&speed=0&tiers=2&n=1', async () => { await open(); await reveal(300); }, 200);
const sheet = await b.newPage({ viewport: { width: 1800, height: 1500 } });
await sheet.setContent(`<body style="margin:0;background:#000;display:grid;grid-template-columns:repeat(3,600px);gap:4px">${names.map((n) => `<figure style="margin:0;color:#fff;font:14px sans-serif"><img width=600 src="data:image/png;base64,${readFileSync(join(out, `${n}.png`)).toString('base64')}">${n}</figure>`).join('')}</body>`);
await sheet.waitForTimeout(500);
await sheet.screenshot({ path: join(out, 'contact-sheet.png'), fullPage: true });
await b.close();
