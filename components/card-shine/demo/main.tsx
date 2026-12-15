// Demo, not shipped: every default finish and a full-art one on faces drawn in CSS. ?speed=0 for still, ?idle=1 for the idle orbit.
import { createRoot } from 'react-dom/client';
import { DEFAULT_FINISHES, type FinishRegistry } from '../index.ts';
import { ShineSurface } from '../ui.tsx';
import '../looks/shine.css';

const q = new URLSearchParams(location.search);
const speed = q.has('speed') ? Number(q.get('speed')) : 1;
const finishes: FinishRegistry = { ...DEFAULT_FINISHES, 'full-art': { ...DEFAULT_FINISHES['cosmic']!, fullArt: true, rim: 'rainbow', rimWidth: 0.02, rest: 0.7, idle: 0.72, sweepMs: 2500 } };
const ids = ['none', ...Object.keys(finishes)];
const style = `
body{margin:0;background:#1d2630;font:16px sans-serif;color:#fff}
.row{display:flex;flex-wrap:wrap;gap:36px;padding:40px}
.cell{width:240px}
.cell p{margin:8px 0 0;text-align:center}
.slot{width:240px;height:345px}
.face{width:100%;height:100%;box-sizing:border-box;border-radius:9% / 6.5%;border:2px solid #fff6;display:flex;align-items:flex-end;padding:12px;font-size:20px;
 background:linear-gradient(160deg,#32506b,#1a2a3a 60%),radial-gradient(circle at 30% 30%,#fff3,transparent 50%)}
`;
createRoot(document.getElementById('root')!).render(
  <>
    <style>{style}</style>
    <div className="row">
      {ids.map((id, i) => (
        <div className="cell" key={id}>
          <div className="slot">
            <ShineSurface finish={id} finishes={finishes} label={id} idle={q.has('idle')} phase={i} speed={speed}>
              <div className="face">{id}</div>
            </ShineSurface>
          </div>
          <p>{id}</p>
        </div>
      ))}
    </div>
  </>,
);
