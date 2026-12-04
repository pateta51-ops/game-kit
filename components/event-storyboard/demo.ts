import { createStoryboard, type StoryboardEvent } from './index.ts';
import { createMotionPlayer, createVerbs, skipOnInput, withReducedMotion } from '../motion-frame/index.ts';

const events = [
  { kind: 'move', text: 'Moved the piece to the destination.' },
  { kind: 'delivery', text: 'Confirmed delivery.' },
  { kind: 'note', text: 'Recorded the result.' },
] as const;
type DemoEvent = typeof events[number];
type View = { slot: 'origin' | 'destination'; delivered: boolean };

const initial: View = { slot: 'origin', delivered: false };
const delivered: View = { slot: 'destination', delivered: true };
const projections: readonly View[] = [{ ...initial, slot: 'destination' }, delivered, delivered];
const piece = document.querySelector<HTMLElement>('.piece')!;
const status = document.querySelector('#board-status')!;
const log = document.querySelector('ol')!;
const play = document.querySelector<HTMLButtonElement>('#play')!;
const skip = document.querySelector<HTMLButtonElement>('#skip')!;
const next = document.querySelector<HTMLButtonElement>('#continue')!;
const motionInput = new EventTarget();
let visibleLog: readonly DemoEvent[] = [];
let release: (() => void) | undefined;

const speed = () => withReducedMotion(1);
const verbs = createVerbs();
verbs.register('slide', (call) => {
  if (!call.to) return;
  const distance = call.from[0] - call.to[0];
  const animation = piece.animate([{ transform: `translateX(${distance}px)` }, { transform: 'none' }], {
    duration: call.dur, easing: 'ease-in-out',
  });
  return () => animation.cancel();
});

const player = createMotionPlayer({
  specs: {}, verbs, speed, context: undefined,
  stages: {
    default: (id) => {
      const rect = document.getElementById(id)?.getBoundingClientRect();
      return rect && [rect.x, rect.y, rect.width, rect.height];
    },
  },
  onBeatStart: ({ data }) => {
    const entry = data as StoryboardEvent<DemoEvent> | undefined;
    if (entry?.isCurrent() && entry.event.kind === 'delivery') release = entry.wait();
  },
  onProblem: (message) => console.error(message),
});

const story = createStoryboard({
  player, speed,
  beatOf: (event: DemoEvent) => {
    if (event.kind === 'move') {
      return { id: 'move', steps: [{ t: 0, dur: 1600, actor: 'origin', do: 'slide', to: 'destination' }], maxMs: 1600 };
    }
    return event.kind === 'delivery' ? { id: 'delivery', steps: [], maxMs: 0 } : null;
  },
  viewAt: (i) => projections[i]!,
  show: (view) => {
    document.getElementById(view.slot)?.append(piece);
    status.textContent = view.delivered ? 'Delivered' : view.slot === 'destination' ? 'At destination' : 'Awaiting delivery';
  },
  logTo: (i) => {
    log.replaceChildren(...visibleLog.slice(0, i + 1).map(({ text }) => {
      const line = document.createElement('li');
      line.textContent = text;
      return line;
    }));
  },
});

const reset = () => {
  release = undefined;
  visibleLog = [];
  story.reset(initial);
};
const unbindSkip = skipOnInput(player, motionInput);
const unsubscribe = player.subscribe(() => {
  play.disabled = player.pending() > 0;
  skip.disabled = !play.disabled;
  next.disabled = !release || !player.held();
  if (!play.disabled) release = undefined;
});

play.addEventListener('click', () => {
  reset();
  visibleLog = events;
  story.answer({ events, after: delivered });
});
next.addEventListener('click', () => {
  const finish = release;
  release = undefined;
  finish?.();
});
skip.addEventListener('click', () => motionInput.dispatchEvent(new Event('pointerdown')));
document.querySelector('#reset')?.addEventListener('click', reset);
window.addEventListener('pagehide', () => {
  reset();
  unbindSkip();
  unsubscribe();
});
