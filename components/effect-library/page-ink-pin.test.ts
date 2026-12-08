// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createMotionPlayer, createVerbs, withReducedMotion, type Step } from '../motion-frame/index.ts';
import { registerEffects, type EffectCtx } from './index.ts';

const animate = vi.fn<HTMLElement['animate']>().mockReturnValue({ cancel: vi.fn(), currentTime: 0 } as unknown as Animation);
const actors = [{ id: 'a', at: [100, 50], w: 80, h: 40 }] as const;
let src: HTMLElement;

function out(step: Step) {
  const verbs = createVerbs<EffectCtx>();
  const layer = registerEffects(verbs, { resolve: () => src });
  const player = createMotionPlayer({ specs: {}, stages: { default: () => undefined }, verbs, context: layer, speed: () => withReducedMotion(1, false), onBeatStart: (run) => layer.start(run, actors), onBeatEnd: (run) => layer.end(run) });
  player.play({ id: 'k894', actors, steps: [step, { actor: 'a', t: 900, dur: 100, do: 'move', to: [0, 0] }] });
  vi.advanceTimersByTime(0);
  const el = layer.el.firstElementChild as HTMLElement;
  const start = { mask: el.style.getPropertyValue('mask-image'), background: el.style.background, text: el.textContent };
  const frames = animate.mock.calls[0]?.[0];
  vi.advanceTimersByTime(300);
  return { start, frames, end: { mask: el.style.getPropertyValue('mask-image'), webkit: el.style.getPropertyValue('-webkit-mask-image'), visibility: el.style.visibility, background: el.style.background, origin: el.style.transformOrigin, backface: el.style.backfaceVisibility, transform: el.style.transform } };
}

beforeEach(() => {
  vi.useFakeTimers();
  src = document.createElement('div');
  src.textContent = 'old';
  Object.defineProperty(HTMLElement.prototype, 'animate', { configurable: true, value: animate });
});
afterEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
  Reflect.deleteProperty(HTMLElement.prototype, 'animate');
  document.body.replaceChildren();
});

it('K894 ink-bleed pins what the default options produce', () => {
  expect(out({ actor: 'a', t: 0, dur: 300, do: 'ink-bleed' })).toMatchInlineSnapshot(`
    {
      "end": {
        "background": "var(--fx-ink, #1b1511)",
        "mask": "none",
        "visibility": "visible",
        "webkit": "none",
      },
      "frames": [
        {
          "--fx-ink-r": "0%",
          "--fx-ink-s": "30%",
        },
        {
          "--fx-ink-r": "130%",
          "--fx-ink-s": "0%",
        },
      ],
      "start": {
        "background": "var(--fx-ink, #1b1511)",
        "mask": "radial-gradient(circle farthest-corner at 50% 50%, #000 calc(var(--fx-ink-r) - var(--fx-ink-s)), transparent var(--fx-ink-r))",
        "text": "",
      },
    }
  `);
});

it('K894 ink-bleed pins what at, across, blur and fill false produce', () => {
  expect(out({ actor: 'a', t: 0, dur: 300, do: 'ink-bleed', at: [20, 30], across: true, blur: 10, fill: false })).toMatchInlineSnapshot(`
    {
      "end": {
        "background": "",
        "mask": "none",
        "visibility": "visible",
        "webkit": "none",
      },
      "frames": [
        {
          "--fx-ink-r": "0%",
          "--fx-ink-s": "10%",
        },
        {
          "--fx-ink-r": "110%",
          "--fx-ink-s": "0%",
        },
      ],
      "start": {
        "background": "",
        "mask": "linear-gradient(to right, #000 calc(var(--fx-ink-r) - var(--fx-ink-s)), transparent var(--fx-ink-r))",
        "text": "old",
      },
    }
  `);
});

it('K894 ink-bleed pins the radial mask with at and blur', () => {
  expect(out({ actor: 'a', t: 0, dur: 300, do: 'ink-bleed', at: [20, 30], blur: 10 })).toMatchInlineSnapshot(`
    {
      "end": {
        "background": "var(--fx-ink, #1b1511)",
        "mask": "none",
        "visibility": "visible",
        "webkit": "none",
      },
      "frames": [
        {
          "--fx-ink-r": "0%",
          "--fx-ink-s": "10%",
        },
        {
          "--fx-ink-r": "110%",
          "--fx-ink-s": "0%",
        },
      ],
      "start": {
        "background": "var(--fx-ink, #1b1511)",
        "mask": "radial-gradient(circle farthest-corner at 20% 30%, #000 calc(var(--fx-ink-r) - var(--fx-ink-s)), transparent var(--fx-ink-r))",
        "text": "",
      },
    }
  `);
});


it('K893 page-turn pins what the default options produce', () => {
  expect(out({ actor: 'a', t: 0, dur: 300, do: 'page-turn' })).toMatchInlineSnapshot();
});

it('K893 page-turn pins what spine, perspective and shade produce', () => {
  expect(out({ actor: 'a', t: 0, dur: 300, do: 'page-turn', spine: 'right', perspective: 900, shade: 'rgba(1, 2, 3, .5)' })).toMatchInlineSnapshot();
});
