/* eslint-disable react-refresh/only-export-components -- demo entry, not shipped */
// K918 demo, not shipped: ?mode=closed|open &speed=1|0 &w=. Placeholder faces drawn with CSS; some items owned, the rest silhouettes. Built and shot by shots.mjs.
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { CardAlbum } from '../ui.tsx';
import '../looks/album.css';

const q = new URLSearchParams(location.search);
const items = Array.from({ length: 22 }, (_, i) => ({ id: i + 1, owned: i % 3 !== 2 }));
const style = `
body{margin:0;background:#2a2f38;font:16px sans-serif;color:#eee}
.demo{--album-page:#efe6d2;--album-ink:#5a4a32;--album-select:#d4a017;--album-empty:#e3d8c0;--album-empty-line:#b9a98a;--album-edge:#cdbd9c;--album-edge-stripe:#a99a7b;
 --album-spine:#3b2f22;--album-spine-edge:#1e1710;--album-ring:#bfa14a;--album-ear:#7a5c2e;--album-shade:#000;--album-page-shade:#00000033;--album-cover:#2f4858;
 max-width:70rem;margin:1rem auto;padding:0 1rem}
.demo [data-part=cover-front]{height:24rem;display:grid;place-items:center;font-size:2rem;border:4px solid #b89b4a;border-radius:6px}
.face{display:block;height:10rem;border-radius:6px;border:2px solid #fff;box-sizing:border-box;display:grid;place-items:center;font-size:1.6rem;color:#fff}
.face.sil{background:#8a8272!important;color:#6a6252;border-style:dashed}
.demo [data-part=bar]{color:#eee}
.demo [data-part=bar] button{padding:.4rem 1rem}
`;
function Demo() {
  const [closed, setClosed] = useState(q.get('mode') === 'closed');
  const [sel, setSel] = useState<typeof items[number] | null>(null);
  return (
    <>
      <style>{style}</style>
      <div className="demo">
        <CardAlbum items={items} selected={sel} onSelect={setSel} speed={Number(q.get('speed') ?? 1)} cover={<span>Album</span>} closed={closed} onOpen={() => { setClosed(false); }}
          slot={(c) => <span className={c.owned ? 'face' : 'face sil'} style={{ background: `hsl(${String(c.id * 37)} 55% 38%)` }}>{c.owned ? `#${String(c.id)}` : '?'}</span>}
          labels={{ prev: 'Previous', next: 'Next', page: 'P.{n}', open: 'Open the album' }} />
      </div>
    </>
  );
}
createRoot(document.getElementById('root')!).render(<Demo />);
