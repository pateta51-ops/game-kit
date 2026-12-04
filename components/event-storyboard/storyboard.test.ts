import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMotionPlayer, createVerbs, skipOnInput, type PlayOptions, type Speed } from '../motion-frame/index.ts';
import { createStoryboard, type StoryboardEvent } from './index.ts';

const events = ['move', 'note', 'score'];
const fixture = (speed: Speed = 1, read?: string, onStart?: (event: StoryboardEvent<string>) => void) => {
  const trace: string[] = [];
  const problems: string[] = [];
  const player = createMotionPlayer({
    specs: {}, stages: { default: () => [0, 0, 10, 10] }, verbs: createVerbs(), speed: () => speed, context: undefined,
    onBeatStart: ({ timeline, data }) => {
      const entry = data as StoryboardEvent<string> | undefined;
      if (!entry?.isCurrent()) return;
      if (events.includes(timeline.id)) trace.push(`start ${timeline.id}`);
      onStart?.(entry);
    },
    onBeatEnd: ({ timeline, data }) => {
      if ((data as StoryboardEvent<string> | undefined)?.isCurrent() && events.includes(timeline.id)) trace.push(`end ${timeline.id}`);
    },
    onProblem: (message) => problems.push(message),
  });
  const play = vi.spyOn(player, 'play');
  const logTo = vi.fn((i: number) => { trace.push(`log ${i}`); });
  const show = vi.fn((view: string) => { trace.push(`view ${view}`); });
  const showRead = vi.fn();
  const story = createStoryboard({
    player, beatOf: (event: string) => event === 'note' ? null : {
      id: event, steps: [{ t: 0, dur: 50, actor: 'slot', do: 'move' }], maxMs: 50,
    },
    viewAt: (i) => String(i), show, logTo, speed: () => speed,
    read: (event) => event === 'note' ? read ?? null : null, showRead,
  });
  return { story, player, play, show, logTo, showRead, trace, problems };
};

beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] }); });
afterEach(() => { vi.useRealTimers(); });

describe('event storyboard', () => {
  it('starts each event only after its predecessor ends', () => {
    const { story, trace, problems } = fixture();
    story.answer({ events: ['move', 'score'], after: 'after' });
    expect(trace).toEqual(['start move', 'log 0', 'view 0']);
    vi.advanceTimersByTime(49);
    expect(trace).not.toContain('start score');
    vi.advanceTimersByTime(1);
    expect(trace.slice(3)).toEqual(['end move', 'start score', 'log 1', 'view 1']);
    vi.runAllTimers();
    expect(problems).toEqual([]);
  });

  it('commits each projection once and shows the authoritative answer last', () => {
    const { story, show } = fixture();
    story.answer({ events, after: 'after' });
    vi.runAllTimers();
    expect(show.mock.calls.flat()).toEqual(['0', '1', '2', 'after']);
  });

  it('releases each log entry at start, including the event without a picture', () => {
    const { story, trace, logTo } = fixture();
    story.answer({ events, after: 'after' });
    vi.runAllTimers();
    expect(logTo.mock.calls.flat()).toEqual([0, 1, 2]);
    expect(trace).toEqual([
      'start move', 'log 0', 'view 0', 'end move', 'log 1', 'view 1',
      'start score', 'log 2', 'view 2', 'end score', 'view after',
    ]);
  });

  it('waits for each external release before starting the next event', () => {
    const { story, player, logTo } = fixture();
    const land = story.wait();
    const continueNow = story.wait();
    story.answer({ events, after: 'after' });
    vi.runAllTimers();
    expect(player.held()).toBe(true);
    expect(logTo.mock.calls.flat()).toEqual([0]);
    land();
    land();
    expect(logTo.mock.calls.flat()).toEqual([0]);
    continueNow();
    vi.runAllTimers();
    expect(logTo.mock.calls.flat()).toEqual([0, 1, 2]);
    expect(player.pending()).toBe(0);
  });

  it.each(['press', 'automatic'] as const)('holds a read until %s', (mode) => {
    const { story, player, logTo, showRead, show } = fixture(0.5, 'Read this');
    story.answer({ events: ['note'], after: 'after' });
    expect(logTo.mock.calls.flat()).toEqual([0]);
    expect(showRead).toHaveBeenLastCalledWith('Read this');
    vi.advanceTimersByTime(740);
    expect(player.held()).toBe(true);
    expect(show.mock.calls.flat()).toEqual(['0']);
    if (mode === 'press') story.continueReading();
    else vi.advanceTimersByTime(20);
    expect(showRead).toHaveBeenLastCalledWith(null);
    expect(show.mock.calls.flat()).toEqual(['0', 'after']);
  });

  it('ignores an old release, scoped wait, commit and log after reset', () => {
    const { story, play, player, trace } = fixture();
    const oldRelease = story.wait();
    story.answer({ events: ['move', 'score'], after: 'obsolete' });
    const old = play.mock.calls.find(([spec]) => typeof spec !== 'string' && spec.id === 'score')?.[1];
    expect(old?.commit).toBeTypeOf('function');
    story.reset('restored');
    expect(trace.slice(-2)).toEqual(['view restored', 'log Infinity']);
    const release = story.wait();
    story.answer({ events: ['note'], after: 'new' });
    vi.runAllTimers();
    const stale = (old as PlayOptions).data as { wait: () => () => void };
    stale.wait()();
    oldRelease();
    old?.commit?.();
    expect(player.held()).toBe(true);
    expect(trace.slice(-2)).toEqual(['log 0', 'view 0']);
    release();
    vi.runAllTimers();
    expect(trace.at(-1)).toBe('view new');
  });

  it('keeps an event hook’s wait separate from its early Continue press', () => {
    let landed: (() => void) | undefined;
    const { story, player, logTo } = fixture(1, 'Read this', (entry) => {
      if (entry.event === 'note') landed = entry.wait();
    });
    story.answer({ events: ['note', 'score'], logFrom: 8, after: 'after' });
    story.continueReading();
    vi.runAllTimers();
    expect(player.held()).toBe(true);
    expect(logTo.mock.calls.flat()).toEqual([8]);
    landed?.();
    vi.runAllTimers();
    expect(logTo.mock.calls.flat()).toEqual([8, 9]);
    expect(player.pending()).toBe(0);
  });

  it('keeps a new wait held when an earlier skipped event releases late', () => {
    const { story, player, show } = fixture();
    const late = story.wait();
    story.answer({ events: ['note'], after: 'first' });
    vi.runAllTimers();
    player.skipAll();
    const release = story.wait();
    story.answer({ events: ['note'], after: 'second' });
    vi.runAllTimers();
    late();
    expect(player.held()).toBe(true);
    expect(show.mock.calls.flat()).toEqual(['0', 'first', '0']);
    release();
    expect(show).toHaveBeenLastCalledWith('second');
  });

  it.each(['skipAll', 'skipOnInput', 'zero'] as const)('commits and logs every event once with %s', (mode) => {
    const { story, player, show, logTo } = fixture(mode === 'zero' ? 0 : 1, 'Read this');
    story.wait();
    story.answer({ events, after: 'after' });
    if (mode === 'skipAll') player.skipAll();
    if (mode === 'skipOnInput') {
      const input = new EventTarget();
      const unbind = skipOnInput(player, input);
      input.dispatchEvent(new Event('keydown'));
      unbind();
    }
    expect(show.mock.calls.flat()).toEqual(['0', '1', '2', 'after']);
    expect(logTo.mock.calls.flat()).toEqual([0, 1, 2]);
    expect(player.pending()).toBe(0);
  });
});
