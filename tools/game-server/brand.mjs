// Puts the game's cover icon into a served build: the icon a phone or PC shortcut gets. The game's repository is not touched.
import { createHash } from 'node:crypto';
import { cpSync, existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const attr = (tag, name) => tag?.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'))?.slice(1).find((x) => x !== undefined);

export function brandDist(dist, icons, name) {
  const page = join(dist, 'index.html');
  if (!existsSync(icons) || !existsSync(page)) return false;
  const h = createHash('sha1');
  for (const f of readdirSync(icons).sort()) h.update(readFileSync(join(icons, f)));
  const v = h.digest('hex').slice(0, 8);
  const at = (f) => `/shelf-icons/${f}?${v}`;
  cpSync(icons, join(dist, 'shelf-icons'), { recursive: true });
  let html = readFileSync(page, 'utf8').replace(/\s*<link\b[^>]*>/gi, (t) => (/^(shortcut icon|icon|apple-touch-icon(-precomposed)?)$/i.test(attr(t, 'rel') ?? '') ? '' : t));
  const metas = html.match(/<meta\b[^>]*>/gi) ?? [];
  let file = attr((html.match(/<link\b[^>]*>/gi) ?? []).find((t) => /^manifest$/i.test(attr(t, 'rel') ?? '')), 'href')?.split('?')[0].replace(/^\.?\//, '');
  let tags = `<link rel="icon" type="image/png" sizes="32x32" href="${at('32.png')}"><link rel="icon" type="image/png" sizes="192x192" href="${at('192.png')}"><link rel="apple-touch-icon" sizes="180x180" href="${at('180.png')}">`;
  let m;
  if (file && existsSync(join(dist, file))) m = JSON.parse(readFileSync(join(dist, file), 'utf8'));
  else {
    const color = attr(metas.find((t) => attr(t, 'name') === 'theme-color'), 'content') ?? '#111111';
    m = { name, short_name: name, start_url: './', scope: './', display: 'standalone', background_color: color, theme_color: color };
    if (!file) tags += '<link rel="manifest" href="/shelf.webmanifest">';
    file ??= 'shelf.webmanifest';
  }
  m.icons = [
    { src: at('192.png'), sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: at('512.webp'), sizes: '512x512', type: 'image/webp', purpose: 'any' },
    { src: at('512-maskable.webp'), sizes: '512x512', type: 'image/webp', purpose: 'maskable' },
  ];
  writeFileSync(join(dist, file), JSON.stringify(m));
  html = html.replace(/<\/head>/i, (t) => tags + t);
  writeFileSync(page, html);
  const sw = join(dist, 'sw.js');
  if (existsSync(sw)) writeFileSync(sw, readFileSync(sw, 'utf8').replace(/("version":\s*"|CACHE = PREFIX \+ ["'])([^"'~]+)(~[0-9a-f]{8})?/, (_, a, b) => `${a}${b}~${v}`));
  return true;
}
