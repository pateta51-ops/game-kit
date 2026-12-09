import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMotionPlayer, createVerbs } from './player.ts';
import type { MotionSpec } from './timeline.ts';

const spec = (panAt?: 'commit'): MotionSpec => ({ id: 'b', maxMs: 100, steps: [], pan: '.x', ...(panAt && { panAt }) });

afterEach(() => vi.useRealTimers());

const run = async (panAt?: 'commit') => {
  const log: string[] = [];
  const player = createMotionPlayer({
    specs: { b: spec(panAt) }, stages: { default: () => undefined }, verbs: createVerbs(), speed: () => 1, context: undefined,
    onBeatStart: () => log.push('start'),
    onBeatEnd: () => log.push('end'),
    pan: () => ({
      ensure: () => { log.push('pan'); return new Promise<void>((r) => setTimeout(() => { log.push('pan settled'); r(); }, 400)); },
      back: () => { log.push('back'); return Promise.resolve(); },
    }),
  });
  player.play('b', { commit: () => log.push('commit') });
  await vi.advanceTimersByTimeAsync(1000);
  return log;
};

describe('K452 panAt', () => {
  it('default: pan before commit', async () => {
    vi.useFakeTimers();
    const log = await run();
    expect(log.indexOf('pan')).toBeLessThan(log.indexOf('commit'));
    vi.useRealTimers();
  });
  it("panAt 'commit': pan right after commit, the beat ends and back runs only after it settles", async () => {
    vi.useFakeTimers();
    expect(await run('commit')).toEqual(['start', 'commit', 'pan', 'pan settled', 'end', 'back']);
    vi.useRealTimers();
  });

  it('does not open a camera for a commit that skips its beat', async () => {
    vi.useFakeTimers();
    const log: string[] = [];
    const player = createMotionPlayer({
      specs: { b: spec('commit') }, stages: { default: () => undefined }, verbs: createVerbs(), speed: () => 1, context: undefined,
      pan: () => {
        log.push('camera');
        return {
          ensure: () => { log.push('ensure'); return Promise.resolve(); },
          back: () => { log.push('back'); return Promise.resolve(); },
        };
      },
    });
    player.play('b', { commit: () => {
      player.skipAll();
      player.play({ id: 'fresh', steps: [], maxMs: 5 }, { onEnd: () => log.push('fresh end') });
    } });
    await vi.advanceTimersByTimeAsync(1000);
    expect(log).toEqual(['fresh end']);
    expect(player.pending()).toBe(0);
  });

  it('shares one pan session between opted-in parallel beats while the anchor plays', async () => {
    vi.useFakeTimers();
    const log: string[] = [];
    const camera = vi.fn(() => ({
      ensure: (zone: unknown) => { log.push(`ensure ${String(zone)}`); return Promise.resolve(); },
      back: () => { log.push('back'); return Promise.resolve(); },
    }));
    const player = createMotionPlayer({
      specs: {}, stages: { default: () => [0, 0, 1, 1] }, verbs: createVerbs(), speed: () => 1, context: undefined, pan: camera,
      onBeatStart: ({ timeline }) => log.push(`start ${timeline.id}`),
    });
    player.play({ id: 'anchor', steps: [{ t: 0, dur: 100, actor: 'slot', do: 'draw' }] });
    for (const id of ['left', 'right']) {
      player.play({ id, steps: [], maxMs: 20, pan: id }, { parallel: true, parallelPan: true });
    }
    await vi.advanceTimersByTimeAsync(30);
    expect(log).toEqual(['start anchor', 'ensure left', 'ensure right', 'start left', 'start right']);
    expect(camera).toHaveBeenCalledTimes(1);
    expect(player.pending()).toBe(1);
    await vi.advanceTimersByTimeAsync(100);
    expect(log.at(-1)).toBe('back');
    expect(player.pending()).toBe(0);
  });
});
