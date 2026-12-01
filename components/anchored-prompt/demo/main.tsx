// K800 demo, not shipped: ?at=top|bottom|left|right|middle&scale=1|0.5|2. A card in a window or in a scaled stage with the box beside it.
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AnchoredPrompt } from '../ui.tsx';

const q = new URLSearchParams(location.search);
const at = q.get('at') ?? 'middle';
const scale = Number(q.get('scale') ?? 0);
const pos: Record<string, [number, number]> = { top: [0.45, 0], middle: [0.45, 0.4], bottom: [0.45, 0.82], left: [0, 0.4], right: [0.9, 0.4] };
const [fx, fy] = pos[at] ?? pos['middle']!;
const W = scale ? 800 : window.innerWidth;
const H = scale ? 600 : window.innerHeight;
const css = `body{margin:0;background:#1d2630;font:16px sans-serif}
.card{position:absolute;width:100px;height:140px;background:#a33;border:2px solid #fff;box-sizing:border-box;color:#fff}
.box{background:#fff;border:2px solid gold;padding:6px;display:flex;flex-direction:column;gap:4px;width:130px}
.stage{position:absolute;left:100px;top:60px;width:800px;height:600px;transform-origin:0 0;background:#2b3a4a}`;
export function Scene() {
  const [card, setCard] = useState<HTMLElement | null>(null);
  const [stage, setStage] = useState<HTMLElement | null>(null);
  const inner = (
    <>
      <div className="card" ref={setCard} style={{ left: fx * (W - 100), top: fy * (H - 140) }}>card</div>
      {card && (
        <AnchoredPrompt target={() => card} {...(scale ? { stage: () => stage } : {})} className="box">
          <button>Play</button>
          <button>Discard</button>
          <button>Cancel</button>
        </AnchoredPrompt>
      )}
    </>
  );
  return scale ? <div className="stage" ref={setStage} style={{ transform: `scale(${String(scale)})` }}>{inner}</div> : inner;
}
createRoot(document.getElementById('root')!).render(<><style>{css}</style><Scene /></>);
