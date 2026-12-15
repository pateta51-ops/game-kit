import { createElement as h } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { PackArt, PackOpening } from '../../components/pack-opening/ui.tsx';
import { OPENING_TIMES, PACK_DEFAULTS, rollPack, seededRng } from '../../components/pack-opening/index.ts';
import { CardAlbum } from '../../components/card-album/ui.tsx';
import { ALBUM_DEFAULTS } from '../../components/card-album/index.ts';

export { OPENING_TIMES, PACK_DEFAULTS, ALBUM_DEFAULTS, rollPack, seededRng };

const sv = (body) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 440 680">${body}</svg>`)}`;
export const ART = sv('<path d="M30 20h380l-10 40 10 40-10 40 10 40v440q0 40-40 40H70q-40 0-40-40V180l10-40-10-40 10-40-10-40z" fill="#3b5bdb"/><rect x="60" y="260" width="320" height="300" rx="24" fill="#f0b429"/><circle cx="220" cy="410" r="70" fill="#fff" opacity=".8"/>');
const hue = ['#4ab', '#a5c', '#fb3'];
const card = (bg, text) => h('div', { style: { width: '100%', height: '100%', borderRadius: 10, background: bg, color: '#111', display: 'grid', placeItems: 'center', font: 'bold 1rem sans-serif', border: '2px solid #fff' } }, text);
const back = () => h('div', { style: { width: '100%', height: '100%', borderRadius: 10, background: 'repeating-linear-gradient(45deg,#334,#334 8px,#445 8px,#445 16px)', border: '2px solid #aab' } });

const mount = (el) => { const r = createRoot(el); return (node) => flushSync(() => r.render(node)); };

export function mountShelf(el) { const d = mount(el); return (s) => d(h(PackArt, { art: ART, aura: s.aura, label: 'Open pack', speed: s.speed, onOpen: s.onOpen })); }

// s: { key, reward, speed, motes, moteColours, tierColours, onCue }
export function mountStage(el) {
  const d = mount(el);
  return (s) => d(h(PackOpening, { key: s.key, art: ART, reward: s.reward, speed: s.speed, moteColours: s.motes ? s.moteColours : undefined, tierColours: s.tierColours, onCue: s.onCue,
    back, face: (item, tier) => card(hue[tier], item), splash: () => h('b', { style: { fontSize: '2.4rem' } }, 'Top tier!'),
    footer: h('span', null, 'Revealed: ', s.reward.map((r) => r.item).join(', ')) }));
}

const items = Array.from({ length: 24 }, (_, i) => ({ id: i + 1, owned: i % 3 !== 2 }));
// s: { key, perPage, twoPageMin, speed, cover, closed, onOpen }
export function mountAlbum(el) {
  const d = mount(el);
  return (s) => d(h(CardAlbum, { key: s.key, items, perPage: s.perPage, twoPageMin: s.twoPageMin, speed: s.speed, cover: s.cover ? h('span', null, 'Album') : undefined, closed: s.cover && s.closed, onOpen: s.onOpen,
    slot: (c) => h('span', { className: c.owned ? 'face' : 'face sil', style: { background: `hsl(${c.id * 37} 55% 38%)` } }, c.owned ? `#${c.id}` : '?'),
    labels: { prev: 'Previous', next: 'Next', page: 'P.{n}', open: 'Open the album' } }));
}
