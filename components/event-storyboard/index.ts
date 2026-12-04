import type { MotionPlayer, MotionSpec, Speed } from '../motion-frame/index.ts';

export interface StoryboardOptions<E, V> {
  player: MotionPlayer;
  beatOf: (event: E, i: number) => MotionSpec | null;
  viewAt: (i: number) => V;
  show: (view: V) => void;
  logTo: (i: number) => void;
  read?: (event: E) => string | null;
  showRead?: (message: string | null) => void;
  speed?: () => Speed;
}

export interface StoryboardEvent<E> {
  event: E;
  index: number;
  logIndex: number;
  generation: number;
  isCurrent(): boolean;
  wait(): () => void;
}

export function planStoryboard<E>(
  events: readonly E[], beatOf: StoryboardOptions<E, unknown>['beatOf'], read?: (event: E) => string | null,
) {
  return events.map((event, index) => ({
    event, index, beat: beatOf(event, index) ?? { id: 'storyboard-event', steps: [], maxMs: 0 },
    message: read?.(event) ?? null,
  }));
}

const controls: MotionSpec = { id: 'storyboard-settle', steps: [], maxMs: 0 };
const noop = () => undefined;
type Waits = { count: number; changed?: () => void };
type Reading = { pressed: boolean; holding: boolean };

export function createStoryboard<E, V>(options: StoryboardOptions<E, V>) {
  const { player, beatOf, viewAt, show, logTo, read, showRead } = options;
  const isOff = () => {
    const speed = options.speed?.() ?? 1;
    return speed === 'instant' || !(speed > 0);
  };
  let generation = 0;
  let active: StoryboardEvent<E> | undefined;
  let reading: Reading | undefined;
  let nextWaits: Waits = { count: 0 };
  let scope: Waits | undefined;

  const hold = (waits: Waits, isCurrent: () => boolean): (() => void) => {
    waits.count += 1;
    let released = false;
    return () => {
      if (released || !isCurrent()) return;
      released = true;
      waits.count -= 1;
      waits.changed?.();
    };
  };

  const clearRead = () => {
    if (!reading) return;
    reading = undefined;
    showRead?.(null);
  };

  return {
    answer({ events, after, logFrom = 0 }: { events: readonly E[]; after: V; logFrom?: number }) {
      const run = generation;
      const isCurrent = () => run === generation;
      for (const { event, index, beat, message } of planStoryboard(events, beatOf, read)) {
        if (!isCurrent()) return;
        const waits: Waits = { count: 0 };
        let reserved: Waits | undefined;
        let ended = false;
        let holding = false;
        const data: StoryboardEvent<E> = {
          event, index, logIndex: logFrom + index, generation: run, isCurrent,
          wait: () => isCurrent() && !ended ? hold(waits, isCurrent) : noop,
        };
        const releaseIfReady = () => {
          if (active !== data || !holding || waits.count > 0 || (reserved?.count ?? 0) > 0) return;
          holding = false;
          player.release();
        };
        const messageState = message === null ? undefined : { pressed: false, holding: false };
        const spec: MotionSpec = { ...beat, holdUntil: 'press' };
        delete spec.autoContinueMs;
        player.play(spec, {
          data,
          commit: () => {
            if (!isCurrent() || reserved) return;
            active = data;
            reserved = nextWaits;
            nextWaits = { count: 0 };
            reserved.changed = releaseIfReady;
            waits.changed = releaseIfReady;
            const previous = scope;
            scope = waits;
            try {
              clearRead();
              if (!isCurrent()) return;
              logTo(data.logIndex);
              if (!isCurrent()) return;
              reading = messageState;
              if (message !== null) showRead?.(message);
              if (!isCurrent()) return;
              const view = viewAt(index);
              if (isCurrent()) show(view);
            } finally {
              if (isCurrent()) scope = previous;
            }
          },
          onEnded: (how) => {
            ended = true;
            if (!isCurrent() || how === 'skipped') return;
            holding = player.held();
            releaseIfReady();
          },
        });
        if (messageState && isCurrent()) {
          const readingBeat: MotionSpec = {
            ...controls, id: 'storyboard-read', holdUntil: 'press',
            get autoContinueMs() { return isOff() ? 0 : 1500; },
          };
          player.play(readingBeat, {
            commit: () => { if (isCurrent()) active = undefined; },
            onEnded: (how) => {
              if (!isCurrent() || reading !== messageState || how === 'skipped') return;
              messageState.holding = true;
              if (messageState.pressed) player.release();
            },
          });
        }
      }
      if (!isCurrent()) return;
      player.play(controls, {
        commit: () => {
          if (!isCurrent()) return;
          active = undefined;
          clearRead();
          if (isCurrent()) show(after);
        },
      });
      if (isCurrent() && isOff() && player.pending() > 0) player.skipAll();
    },

    wait() {
      const run = generation;
      return hold(scope ?? nextWaits, () => run === generation);
    },

    continueReading() {
      if (!reading) return;
      reading.pressed = true;
      if (reading.holding) player.release();
    },

    reset(view: V) {
      const run = ++generation;
      active = undefined;
      nextWaits = { count: 0 };
      scope = undefined;
      player.skipAll();
      if (run !== generation) return;
      clearRead();
      if (run === generation) show(view);
      if (run === generation) logTo(Infinity);
    },
  };
}
