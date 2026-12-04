import { afterEach, expect, it, vi } from 'vitest';
import { createMotionPlayer, createVerbs } from './player.ts';

afterEach(() => vi.useRealTimers());

const setup = (onProblem?: (message: string) => void) => createMotionPlayer({
  specs: {}, stages: { default: () => [0, 0, 1, 1] }, verbs: createVerbs(), speed: () => 1, context: undefined,
  ...(onProblem && { onProblem }),
});

it('reads a plain hurry decision once and skips according to that decision', () => {
  vi.useFakeTimers();
  const player = setup();
  const onEnded = vi.fn();
  let reads = 0;
  player.play({ id: 'beat', steps: [{ t: 0, dur: 30, actor: 'slot', do: 'draw' }], get hurry() { return ++reads === 1 ? 'snap' : 'keep'; } }, { onEnded });
  vi.advanceTimersByTime(5);
  player.hurry();
  expect(onEnded).toHaveBeenCalledExactlyOnceWith('skipped');
  expect(reads).toBe(1);
  expect(player.pending()).toBe(0);
});

it('rechecks a soft hurry decision before finishing a beat with no step in progress', () => {
  vi.useFakeTimers();
  const player = setup();
  const onEnded = vi.fn();
  let reads = 0;
  player.play({ id: 'beat', steps: [{ t: 10, dur: 20, actor: 'slot', do: 'draw' }], get hurry() { return ++reads === 1 ? 'keep' : 'snap'; } }, { onEnded });
  vi.advanceTimersByTime(5);
  player.hurry({ finishStep: true });
  expect(onEnded.mock.calls).toEqual([['skipped']]);
  expect(reads).toBe(2);
  expect(player.pending()).toBe(0);
});

it('keeps a named target behind a scoped hold', () => {
  vi.useFakeTimers();
  const player = setup();
  const commit = vi.fn();
  let release: (() => void) | undefined;
  player.play({ id: 'anchor', steps: [{ t: 0, dur: 20, actor: 'slot', do: 'draw' }] }, { holdAfter: (done) => { release = done; } });
  player.play({ id: 'side', steps: [{ t: 0, dur: 10, actor: 'slot', do: 'draw' }], holdUntil: 'target' }, { parallel: true });
  player.play({ id: 'target', steps: [], maxMs: 0 }, { commit });
  vi.advanceTimersByTime(35);
  expect(commit).not.toHaveBeenCalled();
  expect(release).toBeDefined();
  release?.();
  expect(commit).toHaveBeenCalledTimes(1);
  vi.runAllTimers();
  expect([player.pending(), player.held()]).toEqual([0, false]);
});

it('notifies holdAfter after the end hook for a missing name without a commit', () => {
  const log: string[] = [];
  const player = setup((message) => log.push(message));
  let release: (() => void) | undefined;
  player.play('missing', {
    onEnded: (how) => log.push(how),
    holdAfter: (done) => { log.push('hold'); release = done; },
  });
  expect(log).toEqual(['motion-frame: no spec named missing', 'done', 'hold']);
  expect(player.held()).toBe(true);
  release?.();
  expect([player.pending(), player.held()]).toEqual([0, false]);
});
