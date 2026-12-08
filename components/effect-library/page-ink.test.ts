// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createMotionPlayer, createVerbs, withReducedMotion, type Step } from '../motion-frame/index.ts';
import { INK_BLEED_DEFAULTS, PAGE_TURN_DEFAULTS, registerEffects, type EffectCtx } from './index.ts';

const cancel = vi.fn();
const animate = vi.fn<HTMLElement['animate']>().mockReturnValue({ cancel, currentTime: 0 } as unknown as Animation);
const actors = [{ id: 'a', at: [100, 50], w: 80, h: 40 }] as const;
let src: HTMLElement;

function play(step: Step, speed = 1, reduced = false) {
  const verbs = createVerbs<EffectCtx>();
  const layer = registerEffects(verbs, { resolve: () => src });
  const player = createMotionPlayer({
    specs: {}, stages: { default: () => undefined }, verbs, context: layer, speed: () => withReducedMotion(speed, reduced),
    onBeatStart: (run) => layer.start(run, actors), onBeatEnd: (run) => layer.end(run),
  });
  player.play({ id: 'k893', actors, steps: [step, { actor: 'a', t: 900, dur: 100, do: 'move', to: [0, 0] }] });
  vi.advanceTimersByTime(0);
  return { layer, player, actor: layer.el.firstElementChild as HTMLElement | null };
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

it('K893 page-turn keeps the old text in the clone and ends hidden over the new page on skip', () => {
  const { actor, player, layer } = play({ actor: 'a', t: 0, dur: 600, do: 'page-turn', spine: 'right' });
  src.textContent = 'new';
  expect(actor?.textContent).toBe('old');
  expect(actor?.style.transformOrigin).toBe('right center');
  expect(actor?.style.background).toContain('--fx-page');
  const frames = animate.mock.calls[0]?.[0] as Keyframe[];
  expect(String(frames[1]?.['transform'])).toContain('rotateY(90deg)');
  player.skipAll();
  expect(actor?.style.visibility).toBe('hidden');
  expect(layer.el.children).toHaveLength(0);
  expect(cancel).toHaveBeenCalled();
});

it('K893 page-turn: the end style of the animate callback is applied when the step ends', () => {
  const { actor } = play({ actor: 'a', t: 0, dur: 300, do: 'page-turn' });
  vi.advanceTimersByTime(300);
  expect(actor?.style.visibility).toBe('hidden');
});


it.each(['page-turn', 'ink-bleed'])('K893 K894 %s runs no verb and makes no clone under reduced motion or speed 0', (id) => {
  const a = play({ actor: 'a', t: 0, dur: 300, do: id }, 1, true);
  expect(animate).not.toHaveBeenCalled();
  expect(a.actor).toBeNull();
  const b = play({ actor: 'a', t: 0, dur: 300, do: id }, 0);
  expect(animate).not.toHaveBeenCalled();
  expect(b.actor).toBeNull();
});

it('K893 page-turn keeps the page\'s own background', () => {
  src.style.background = 'rgb(0, 128, 0)';
  const { actor } = play({ actor: 'a', t: 0, dur: 300, do: 'page-turn' });
  expect(actor?.style.background).toBe('rgb(0, 128, 0)');
});

it('K894 ink-bleed covers the clone content by default and keeps it with fill false', () => {
  expect(play({ actor: 'a', t: 0, dur: 300, do: 'ink-bleed' }).actor?.textContent).toBe('');
  document.body.replaceChildren();
  expect(play({ actor: 'a', t: 0, dur: 300, do: 'ink-bleed', fill: false }).actor?.textContent).toBe('old');
});


it('K894 ink-bleed front is a soft mask band that narrows to a sharp edge, from the point', () => {
  const { actor } = play({ actor: 'a', t: 0, dur: 300, do: 'ink-bleed', at: [20, 30], blur: 40 });
  const mask = actor?.style.getPropertyValue('mask-image') ?? '';
  expect(mask).toContain('radial-gradient(circle farthest-corner at 20% 30%');
  expect(mask).toContain('calc(var(--fx-ink-r) - var(--fx-ink-s))');
  const [a, b] = animate.mock.calls[0]?.[0] as Keyframe[];
  expect(a?.['--fx-ink-s']).toBe('40%');
  expect(b?.['--fx-ink-s']).toBe('0%');
  expect(a?.['--fx-ink-r']).toBe('0%');
  expect(b?.['--fx-ink-r']).toBe('140%');
});

it('K894 ink-bleed across runs a linear soft front', () => {
  const { actor } = play({ actor: 'a', t: 0, dur: 300, do: 'ink-bleed', across: true });
  expect(actor?.style.getPropertyValue('mask-image')).toContain('linear-gradient(to right');
});

it('K894 ink-bleed ends with the mask gone: fully spread, visible, painted --fx-ink', () => {
  const { actor } = play({ actor: 'a', t: 0, dur: 300, do: 'ink-bleed' });
  vi.advanceTimersByTime(300);
  expect(actor?.style.getPropertyValue('mask-image')).toBe('none');
  expect(actor?.style.background).toContain('--fx-ink');
});

it('K894 ink-bleed skipped mid-run jumps to the spread end, the ink stays until the beat ends, no clone is left', () => {
  const { actor, player, layer } = play({ actor: 'a', t: 0, dur: 300, do: 'ink-bleed', at: [20, 30] });
  vi.advanceTimersByTime(150);
  expect(actor?.style.getPropertyValue('mask-image')).toContain('radial-gradient');
  player.skipAll();
  expect(actor?.style.getPropertyValue('mask-image')).toBe('none');
  expect(actor?.style.visibility).toBe('visible');
  expect(layer.el.children).toHaveLength(0);
});

it('K894 ink-bleed takes its option defaults and ink fallback from INK_BLEED_DEFAULTS', () => {
  const saved = { ...INK_BLEED_DEFAULTS };
  Object.assign(INK_BLEED_DEFAULTS, { at: [11, 22], blur: 7, ink: '#123456' });
  try {
    const { actor } = play({ actor: 'a', t: 0, dur: 300, do: 'ink-bleed' });
    expect(actor?.style.getPropertyValue('mask-image')).toContain('at 11% 22%');
    expect(actor?.style.background).toContain('#123456');
    expect((animate.mock.calls[0]?.[0] as Keyframe[])[0]?.['--fx-ink-s']).toBe('7%');
    Object.assign(INK_BLEED_DEFAULTS, { across: true, fill: false });
    document.body.replaceChildren();
    const b = play({ actor: 'a', t: 0, dur: 300, do: 'ink-bleed' }).actor;
    expect(b?.style.getPropertyValue('mask-image')).toContain('linear-gradient');
    expect(b?.textContent).toBe('old');
  } finally { Object.assign(INK_BLEED_DEFAULTS, saved); }
});

it('K893 page-turn takes its option defaults and page colour fallback from PAGE_TURN_DEFAULTS', () => {
  const saved = { ...PAGE_TURN_DEFAULTS };
  Object.assign(PAGE_TURN_DEFAULTS, { spine: 'right', perspective: 321, shade: 'red', page: '#abcdef' });
  try {
    const { actor } = play({ actor: 'a', t: 0, dur: 300, do: 'page-turn' });
    expect(actor?.style.transformOrigin).toBe('right center');
    expect(actor?.style.background).toContain('#abcdef');
    const frames = animate.mock.calls[0]?.[0] as Keyframe[];
    expect(String(frames[1]?.['transform'])).toContain('perspective(321px)');
    expect(String(frames[1]?.['boxShadow'])).toContain('red');
  } finally { Object.assign(PAGE_TURN_DEFAULTS, saved); }
});
