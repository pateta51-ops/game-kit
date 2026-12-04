import type { MotionPlayer, MotionSpec, Speed } from '../motion-frame/index.ts';

type Read = string | { text: string; auto?: boolean } | null;

export interface StoryboardOptions<E, V> {
  player: MotionPlayer;
  beatOf: (event: E, i: number) => MotionSpec | { spec: MotionSpec; beside?: MotionSpec[] } | null;
  viewAt: (i: number, event: E) => V;
  show: (view: V) => void;
  logTo: (i: number) => void;
  read?: (event: E) => Read;
  showRead?: (message: string | null) => void;
  speed?: () => Speed;
  readMs?: (speed: number) => number;
  readCountsMotion?: boolean;
}

export interface StoryboardEvent<E> {
  event: E;
  index: number;
  logIndex: number;
  generation: number;
  isCurrent(): boolean;
  wait(): () => void;
  commit(fn: () => void): void;
}

export function planStoryboard<E>(
  events: readonly E[], beatOf: StoryboardOptions<E, unknown>['beatOf'], read?: (event: E) => Read,
) {
  return events.map((event, index) => {
    const planned = beatOf(event, index);
    const { spec: beat, beside } = planned && !('id' in planned) ? planned : {
      spec: planned ?? { id: 'storyboard-event', steps: [], maxMs: 0 }, beside: undefined,
    };
    return { event, index, beat, ...(beside && { beside }), message: read?.(event) ?? null };
  });
}

const controls: MotionSpec = { id: 'storyboard-settle', steps: [], maxMs: 0 };
const noop = () => undefined;
type Waits = { count: number; changed?: () => void };
type Reading = { pressed: boolean; holding: boolean };

export function createStoryboard<E, V>(options: StoryboardOptions<E, V>) {
  const { player, beatOf, show, logTo, read, showRead } = options;
  const speed = options.speed ?? (() => 1);
  let resetting = 0;
  const isOff = () => {
    const factor = speed();
    return factor === 'instant' || !(factor > 0);
  };
  const drainIfOff = () => {
    if (resetting > 0 || !isOff()) return;
    nextWaits = { count: 0 };
    if (player.pending() > 0) player.skipAll();
  };
  let generation = 0;
  let invalidateEvent: (() => void) | undefined;
  let reading: Reading | undefined;
  let nextWaits: Waits = { count: 0 };
  let scope: Waits | undefined;

  const closeEvent = () => {
    const invalidate = invalidateEvent;
    invalidateEvent = undefined;
    invalidate?.();
  };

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
    answer({ events, after, viewAt = options.viewAt, logFrom = 0 }: {
      events: readonly E[]; after: V; viewAt?: StoryboardOptions<E, V>['viewAt']; logFrom?: number;
    }) {
      const run = generation;
      const sameGeneration = () => run === generation;
      player.batch(() => {
        for (const { event, index, beat, beside = [], message } of planStoryboard(events, beatOf, read)) {
          if (!sameGeneration()) return;
          const waits: Waits = { count: 0 };
          const commits = new Set<() => void>();
          let reserved: Waits | undefined;
          let release: (() => void) | undefined;
          let current = true;
          let remaining = 0;
          let motionStarted = 0;
          let motionMs = 0;
          const isCurrent = () => current && sameGeneration();
          const invalidate = () => { current = false; };
          const data: StoryboardEvent<E> = {
            event, index, logIndex: logFrom + index, generation: run, isCurrent,
            wait: () => isCurrent() && !isOff() ? hold(waits, isCurrent) : noop,
            commit(fn) {
              if (!isCurrent() || commits.has(fn)) return;
              commits.add(fn);
              fn();
            },
          };
          const releaseIfReady = () => {
            if (!release || (sameGeneration() && !isOff() &&
              (remaining > 0 || (current && (waits.count > 0 || (reserved?.count ?? 0) > 0))))) return;
            invalidate();
            const done = release;
            release = undefined;
            done();
          };
          const motionEnded = () => {
            if (!release) return;
            if (remaining === 0) motionMs = performance.now() - motionStarted;
            releaseIfReady();
          };
          const messageState = message === null ? undefined : { pressed: false, holding: false };
          const text = typeof message === 'string' ? message : message?.text ?? null;
          const auto = typeof message === 'string' || message?.auto !== false;
          player.play(beat, {
            data,
            onSkip: invalidate,
            holdAfter: (done) => {
              release = done;
              motionEnded();
            },
            commit: () => {
              if (!sameGeneration() || reserved) return;
              closeEvent();
              if (!sameGeneration()) return;
              invalidateEvent = () => {
                invalidate();
                releaseIfReady();
              };
              reserved = nextWaits;
              nextWaits = { count: 0 };
              reserved.changed = releaseIfReady;
              waits.changed = releaseIfReady;
              const previous = scope;
              scope = waits;
              try {
                clearRead();
                if (!sameGeneration()) return;
                logTo(data.logIndex);
                if (!sameGeneration()) return;
                motionStarted = performance.now();
                reading = messageState;
                if (text !== null) showRead?.(text);
                if (!sameGeneration()) return;
                const view = viewAt(index, event);
                if (sameGeneration()) show(view);
                for (const side of beside) {
                  if (!isCurrent()) break;
                  const { holdUntil: _hold, autoContinueMs: _auto, ...spec } = side;
                  remaining += 1;
                  player.play({ ...spec, hurry: beat.hurry === 'keep' ? 'keep' : 'snap' }, {
                    parallel: true, parallelPan: true, data,
                    onEnded: () => {
                      remaining -= 1;
                      motionEnded();
                    },
                  });
                }
              } finally {
                if (sameGeneration()) scope = previous;
              }
            },
          });
          if (messageState) {
            let delay = 0;
            let factor = 1;
            let skipped = false;
            const readBeat: MotionSpec = {
              ...controls, id: 'storyboard-read', holdUntil: 'press',
              get autoContinueMs() { return delay / factor; },
            };
            player.play(readBeat, {
              onSkip: () => { skipped = true; },
              commit: () => {
                if (skipped || !sameGeneration() || reading !== messageState || !auto) return;
                const scale = speed();
                if (scale === 'instant' || !(scale > 0)) return;
                factor = scale;
                const elapsed = options.readCountsMotion ? motionMs : 0;
                const fallback = 1500 * factor;
                delay = Math.max(0, fallback - elapsed);
                delay = Math.max(0, (options.readMs?.(factor) ?? fallback) - elapsed);
              },
              onEnded: (how) => {
                if (!sameGeneration() || reading !== messageState || how === 'skipped') return;
                messageState.holding = true;
                if (messageState.pressed || (auto && delay === 0)) player.release();
              },
            });
          }
        }
        if (!sameGeneration()) return;
        player.play(controls, {
          commit: () => {
            if (!sameGeneration()) return;
            closeEvent();
            if (!sameGeneration()) return;
            clearRead();
            if (sameGeneration()) show(after);
          },
        });
      });
      if (sameGeneration()) drainIfOff();
    },

    wait() {
      const run = generation;
      return isOff() ? noop : hold(scope ?? nextWaits, () => run === generation);
    },

    continueReading(): boolean {
      if (!reading) return false;
      reading.pressed = true;
      if (reading.holding) player.release();
      return true;
    },

    speedChanged: drainIfOff,

    reset(view: V) {
      const run = ++generation;
      invalidateEvent = undefined;
      nextWaits = { count: 0 };
      scope = undefined;
      resetting += 1;
      try {
        player.batch(() => {
          player.skipAll();
          if (run !== generation) return;
          clearRead();
          if (run === generation) show(view);
          if (run === generation) logTo(Infinity);
        });
      } finally {
        resetting -= 1;
      }
      if (player.pending() > 0) drainIfOff();
    },
  };
}
