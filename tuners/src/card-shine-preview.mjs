import { createElement as h } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { ShineSurface } from '../../components/card-shine/ui.tsx';
import { DEFAULT_FINISHES, SHINE_DEFAULTS } from '../../components/card-shine/index.ts';

export { DEFAULT_FINISHES, SHINE_DEFAULTS };

// s: { ids, finishes, idle, maxDeg, speed }
export function mount(el) {
  const r = createRoot(el);
  return (s) => flushSync(() => r.render(h('div', { className: 'cards' }, s.ids.map((id, i) =>
    h('div', { className: 'cell', key: id + s.key },
      h('div', { className: 'slot' },
        h(ShineSurface, { finish: id, finishes: s.finishes, label: id, idle: s.idle, phase: i, maxDeg: s.maxDeg, speed: s.speed },
          h('div', { className: 'face' }, h('b', null, id)))),
      h('p', null, id))))));
}
