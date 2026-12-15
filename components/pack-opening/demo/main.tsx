// Demo, not shipped: ?view=shelf|stage&tiers=0,1,2&speed=1|instant|0&n=1..5. Placeholder art drawn as inline SVG data URLs.
import { createRoot } from 'react-dom/client';
import { PackArt, PackOpening } from '../ui.tsx';
import type { Speed } from '../../motion-frame/index.ts';
import '../looks/pack.css';

const q = new URLSearchParams(location.search);
const sv = (body: string): string => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 440 680">${body}</svg>`)}`;
const art = sv('<path d="M30 20h380l-10 40 10 40-10 40 10 40v440q0 40-40 40H70q-40 0-40-40V180l10-40-10-40 10-40-10-40z" fill="#3b5bdb"/><rect x="60" y="260" width="320" height="300" rx="24" fill="#f0b429"/><circle cx="220" cy="410" r="70" fill="#fff" opacity=".8"/>');
const raw = q.get('speed') ?? '1';
const speed: Speed = raw === 'instant' ? 'instant' : Number(raw);
const tiers = (q.get('tiers') ?? '0').split(',').map(Number);
const n = Number(q.get('n') ?? tiers.length);
const reward = Array.from({ length: n }, (_, i) => ({ item: `Card ${String(i + 1)}`, tier: tiers[i % tiers.length]! }));
const hue = ['#4ab', '#a5c', '#fb3'];
const root = createRoot(document.getElementById('root')!);
const vars = '--pack-sheen:#fff8;--pack-prism-1:#f9a;--pack-prism-2:#fe8;--pack-prism-3:#8fe;--pack-prism-4:#a8f;--pack-glare:#fff;--pack-shadow:#0008;--pack-focus:#fc3;--pack-slit:#ffd36b;--pack-mouth:#ffe9a8;--pack-cut:#fff;--pack-meter-bg:#fff3;--pack-meter:#ffd36b;--pack-ink:#fff;--pack-button:#223;--pack-edge:#667;--pack-stage:#161a2e;--pack-flash:#fff;--pack-splash:#000c;--pack-tier-0:#4ab;--pack-tier-1:#a5c;--pack-tier-2:#fb3;--pack-w:12rem;--pack-card-w:8rem;';
document.body.style.cssText = `margin:0;font:16px sans-serif;${vars}`;
if (q.get('view') === 'shelf') root.render(<div style={{ height: '100vh', background: '#161a2e', display: 'grid', placeItems: 'center' }}><PackArt art={art} aura={['#7af', '#f7a']} label="Open pack" speed={speed} onOpen={() => undefined} /></div>);
else root.render(<div style={{ height: '100vh' }}><PackOpening art={art} reward={reward} speed={speed} moteColours={['#fd7', '#7df']} tierColours={['80,190,200', '170,90,200', '255,190,60']}
  back={() => <div style={{ width: '100%', height: '100%', borderRadius: 10, background: 'repeating-linear-gradient(45deg,#334,#334 8px,#445 8px,#445 16px)', border: '2px solid #aab' }} />}
  face={(item, tier) => <div style={{ width: '100%', height: '100%', borderRadius: 10, background: hue[tier], color: '#111', display: 'grid', placeItems: 'center', font: 'bold 1.1rem sans-serif', border: '2px solid #fff' }}>{item}</div>}
  splash={() => <b style={{ fontSize: '3rem' }}>Breakthrough</b>} footer={<span>Revealed: {reward.map((r) => r.item).join(', ')}</span>} /></div>);
