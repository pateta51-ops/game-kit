// K800 demo, not shipped. Run in WSL from a folder with node_modules (esbuild, playwright, react, react-dom):
//   heavy run -- node components/anchored-prompt/demo/shots.mjs <outdir>
// Writes <outdir>/at-<edge>.png, scaled-0.5.png, scaled-2.png and contact-sheet.png (one page of all of them).
const dyn = (m) => import(m);
const { build } = await dyn('esbuild');
const { chromium } = await dyn('playwright');
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const out = process.argv[2] ?? 'shots';
mkdirSync(out, { recursive: true });
await build({ entryPoints: [join(here, 'main.tsx')], bundle: true, outdir: join(out, 'site'), jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' } });
writeFileSync(join(out, 'site', 'index.html'), '<meta charset=utf-8><div id=root></div><script src=main.js></script>');
const url = (s) => `file://${join(out, 'site', 'index.html')}?${s}`;
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1000, height: 700 } });
const names = [];
const shot = async (name, s) => { await p.goto(url(s)); await p.waitForTimeout(300); await p.screenshot({ path: join(out, `${name}.png`) }); names.push(name); };
for (const e of ['top', 'bottom', 'left', 'right']) await shot(`at-${e}`, `at=${e}`);
await shot('scaled-0.5', 'at=right&scale=0.5');
await shot('scaled-2', 'at=middle&scale=2');
await shot('scaled-1-bottom', 'at=bottom&scale=1');
const sheet = await b.newPage({ viewport: { width: 1500, height: 1150 } });
writeFileSync(join(out, "sheet.html"), `<body style="margin:0;display:grid;grid-template-columns:repeat(3,500px)">${names.map((n) => `<figure style="margin:0"><img src="${n}.png" width=500><figcaption>${n}</figcaption></figure>`).join('')}</body>`); await sheet.goto("file://" + join(out, "sheet.html"));
await sheet.waitForTimeout(500);
await sheet.screenshot({ path: join(out, 'contact-sheet.png') });
await b.close();
