import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMotionPlayer, createVerbs, skipOnInput, type PlayerOptions, type PlayOptions, type Speed } from '../motion-frame/index.ts';
import { createStoryboard, type StoryboardEvent, type StoryboardOptions } from './index.ts';

const events = ['move', 'note', 'score'];
const fixture = (
  speed: Speed | (() => Speed) = 1, read?: string, onStart?: (event: StoryboardEvent<string>) => void,
  overrides?: Partial<StoryboardOptions<string, string>>, pan?: PlayerOptions['pan'],
) => {
  const trace: string[] = [];
  const problems: string[] = [];
  const getSpeed = typeof speed === 'function' ? speed : () => speed;
  const verbs = createVerbs();
  const player = createMotionPlayer({
    specs: {}, stages: { default: () => [0, 0, 10, 10] }, verbs, speed: getSpeed, context: undefined,
    visible: () => false, ...(pan && { pan }),
    onBeatStart: ({ timeline, data }) => {
      const entry = data as StoryboardEvent<string> | undefined;
      if (!entry?.isCurrent()) return;
      trace.push(`start ${entry.event} (${timeline.id})`);
      onStart?.(entry);
    },
    onBeatEnd: ({ timeline, data }) => {
      const entry = data as StoryboardEvent<string> | undefined;
      if (entry?.isCurrent()) trace.push(`end ${entry.event} (${timeline.id})`);
    },
    onProblem: (message) => problems.push(message),
  });
  const play = vi.spyOn(player, 'play');
  const logTo = vi.fn((i: number) => { trace.push(`log ${i}`); });
  const show = vi.fn((view: string) => { trace.push(`view ${view}`); });
  const showRead = vi.fn();
  const story = createStoryboard({
    player, beatOf: (event: string) => event === 'note' ? null : {
      id: event, steps: [{ t: 0, dur: 50, actor: 'slot', do: 'move' }], maxMs: 50, whenVisible: getSpeed() === 0,
    },
    viewAt: (i) => String(i), show, logTo, speed: getSpeed,
    read: (event) => event === 'note' ? read ?? null : null, showRead, ...overrides,
  });
  return { story, player, play, show, logTo, showRead, trace, problems, verbs };
};

beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] }); });
afterEach(() => { vi.useRealTimers(); });

describe('event storyboard', () => {
  it('starts each event only after its predecessor ends', () => {
    const { story, trace, problems } = fixture();
    story.answer({ events: ['move', 'score'], after: 'after' });
    expect(trace).toEqual(['start move (move)', 'log 0', 'view 0']);
    vi.advanceTimersByTime(49);
    expect(trace).not.toContain('start score (score)');
    vi.advanceTimersByTime(1);
    expect(trace.slice(3)).toEqual(['end move (move)', 'start score (score)', 'log 1', 'view 1']);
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
      'start move (move)', 'log 0', 'view 0', 'end move (move)',
      'start note (storyboard-event)', 'log 1', 'view 1', 'end note (storyboard-event)',
      'start score (score)', 'log 2', 'view 2', 'end score (score)', 'view after',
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
    expect(trace.slice(-2)).toEqual(['log Infinity', 'view restored']);
    const release = story.wait();
    story.answer({ events: ['note'], after: 'new' });
    vi.runAllTimers();
    const stale = (old as PlayOptions).data as { wait: () => () => void };
    stale.wait()();
    oldRelease();
    old?.commit?.();
    expect(player.held()).toBe(true);
    expect(trace.slice(-3)).toEqual(['log 0', 'view 0', 'end note (storyboard-event)']);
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
    vi.advanceTimersByTime(20);
    expect(logTo.mock.calls.flat()).toEqual([8, 9]);
    vi.runAllTimers();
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

const timed = (id: string, maxMs = 25) => ({
  id, maxMs, steps: [{ t: 0, dur: maxMs, actor: 'slot', do: id }],
});

describe('storyboard review regressions', () => {
  it('invalidates a kept beat’s pending game commits when later commits snap', () => {
    const gameCommit = vi.fn();
    const { story, player, show, logTo } = fixture(1, undefined, (entry) => {
      if (entry.event === 'move') setTimeout(() => entry.commit(gameCommit), 15);
    }, {
      beatOf: (event) => event === 'note' ? null : { ...timed(event), hurry: event === 'move' ? 'keep' : 'snap' },
    });
    story.answer({ events, after: 'after', logFrom: 60 });
    vi.advanceTimersByTime(5);
    player.hurry();
    expect(logTo.mock.calls.flat()).toEqual([60, 61, 62]);
    expect(show).toHaveBeenLastCalledWith('after');
    vi.advanceTimersByTime(70);
    expect(gameCommit).not.toHaveBeenCalled();
    expect([player.pending(), player.held()]).toEqual([0, false]);
  });

  it('keeps side visuals running without publishing contacts after settlement', () => {
    const contacts = vi.fn();
    const { story, player, show, logTo, verbs } = fixture(1, undefined, undefined, {
      beatOf: (event) => event === 'note' ? null : {
        spec: { ...timed('anchor', 20), hurry: 'keep' },
        beside: [{ id: 'side', maxMs: 60, steps: [
          { t: 15, dur: 1, actor: 'slot', do: 'contact' },
          { t: 45, dur: 15, actor: 'slot', do: 'contact' },
        ] }],
      },
    });
    verbs.register('contact', ({ step }, run) => {
      contacts(step.t);
      const entry = run.data as StoryboardEvent<string>;
      if (entry.isCurrent()) show(`contact ${step.t}`);
      return undefined;
    });
    story.answer({ events: ['move', 'note'], after: 'after', logFrom: 200 });
    vi.advanceTimersByTime(5);
    player.hurry();
    expect(logTo.mock.calls.flat()).toEqual([200, 201]);
    expect(show).toHaveBeenLastCalledWith('after');
    vi.advanceTimersByTime(55);
    expect(contacts.mock.calls.flat()).toEqual([15, 45]);
    expect(show.mock.calls.flat()).toEqual(['0', '1', 'after']);
    expect([player.pending(), player.held()]).toEqual([0, false]);
  });

  it('clears an external wait already held by a kept event when hurry settles', () => {
    const { story, player, show } = fixture(1, undefined, (entry) => {
      if (entry.event === 'move') entry.wait();
    }, {
      beatOf: (event) => event === 'move' ? { ...timed(event), hurry: 'keep' } : null,
    });
    story.answer({ events: ['move', 'note'], after: 'after' });
    vi.advanceTimersByTime(25);
    expect(player.held()).toBe(true);
    player.hurry();
    expect(show).toHaveBeenLastCalledWith('after');
    expect([player.pending(), player.held()]).toEqual([0, false]);
  });

  it('queues a reentrant answer behind the whole first answer', () => {
    const { story, show, logTo } = fixture();
    show.mockImplementationOnce(() => story.answer({ events: ['score'], after: 'new', logFrom: 90 }));
    story.answer({ events: ['move', 'note'], after: 'old', logFrom: 80 });
    vi.runAllTimers();
    expect(logTo.mock.calls.flat()).toEqual([80, 81, 90]);
    expect(show.mock.calls.flat()).toEqual(['0', '1', 'old', '0', 'new']);
  });

  it.each([
    [1, 'skipAll'], [0, 'skipAll'], [1, 'hurry'], [0, 'hurry'], [1, 'no skip'], [0, 'no skip'],
  ] as const)('publishes the reset view and full log before a reentrant answer at speed %s with %s', (speed, action) => {
    const { story, show, trace, logTo, player } = fixture(speed);
    show.mockImplementationOnce((view) => {
      trace.push(`view ${view}`);
      story.answer({ events: ['move', 'note'], after: 'new', logFrom: 260 });
      if (action !== 'no skip') player[action]();
    });
    story.reset('restored');
    vi.runAllTimers();
    expect(logTo.mock.calls.flat()).toEqual([Infinity, 260, 261]);
    expect(trace.slice(0, 2)).toEqual(['log Infinity', 'view restored']);
    expect(show).toHaveBeenLastCalledWith('new');
  });

  it('skips the entire answer when the first show skips', () => {
    const { story, show, player, logTo } = fixture();
    show.mockImplementationOnce(() => player.skipAll());
    story.answer({ events: ['move', 'score'], after: 'after' });
    expect(player.pending()).toBe(0);
    expect(logTo.mock.calls.flat()).toEqual([0, 1]);
    expect(show.mock.calls.flat()).toEqual(['0', '1', 'after']);
  });

  it('keeps each answer’s viewAt and passes the event to both projection callbacks', () => {
    const fallback = vi.fn((i: number, event: string) => `fallback ${i} ${event}`);
    const { story, show } = fixture(1, undefined, undefined, { viewAt: fallback });
    story.answer({ events: ['move', 'note'], after: 'A', logFrom: 20, viewAt: (i, event) => `A ${i} ${event}` });
    story.answer({ events: ['score'], after: 'B', logFrom: 22 });
    vi.runAllTimers();
    expect(show.mock.calls.flat()).toEqual(['A 0 move', 'A 1 note', 'A', 'fallback 0 score', 'B']);
    expect(fallback.mock.calls).toEqual([[0, 'score']]);
  });

  it('holds a failed stage for its start hook’s wait', () => {
    let landed: (() => void) | undefined;
    const { story, player, logTo, problems } = fixture(1, undefined, (entry) => {
      if (entry.event === 'move') landed = entry.wait();
    }, { beatOf: (event) => event === 'move' ? { ...timed(event), stage: 'missing' } : null });
    story.answer({ events: ['move', 'note'], after: 'after' });
    vi.advanceTimersByTime(20);
    expect(logTo.mock.calls.flat()).toEqual([0]);
    expect(player.held()).toBe(true);
    expect(problems).toEqual(['motion-frame move: stage missing is not known']);
    landed?.();
    vi.runAllTimers();
    expect(logTo.mock.calls.flat()).toEqual([0, 1]);
    expect(player.pending()).toBe(0);
  });

  it('drops in-flight waits and drains when speed changes to Off', () => {
    let speed = 1;
    const { story, player, logTo, show } = fixture(() => speed);
    const landed = story.wait();
    story.answer({ events, after: 'after' });
    vi.advanceTimersByTime(60);
    expect(player.held()).toBe(true);
    speed = 0;
    story.speedChanged();
    expect(logTo.mock.calls.flat()).toEqual([0, 1, 2]);
    expect(show).toHaveBeenLastCalledWith('after');
    expect([player.pending(), player.held()]).toEqual([0, false]);
    landed();
  });

  it('plays panned beside beats with shared data and waits for their contact commits', async () => {
    const entries: StoryboardEvent<string>[] = [];
    const ensure = vi.fn(() => Promise.resolve());
    const { story, logTo, trace, verbs } = fixture(1, undefined, (entry) => entries.push(entry), {
      beatOf: (event) => event === 'note' ? null : {
        spec: {
          id: 'contacts', maxMs: 25, steps: [
            { t: 5, dur: 1, actor: 'slot', do: 'contact' },
          ],
        },
        beside: [{ id: 'visual', maxMs: 60, pan: 'destination', steps: [
          { t: 15, dur: 45, actor: 'slot', do: 'contact' },
        ] }],
      },
    }, () => ({ ensure, back: () => Promise.resolve() }));
    const once = () => trace.push('once');
    verbs.register('contact', ({ step }, run) => {
      const entry = run.data as StoryboardEvent<string>;
      entry.commit(once);
      entry.commit(() => trace.push(`contact ${step.t}`));
      return undefined;
    });
    story.answer({ events: ['move', 'note'], after: 'after' });
    expect(ensure).toHaveBeenCalledExactlyOnceWith('destination');
    await vi.advanceTimersByTimeAsync(0);
    expect(trace.filter((line) => line.startsWith('start'))).toEqual(['start move (contacts)', 'start move (visual)']);
    expect(entries[0]).toBe(entries[1]);
    vi.advanceTimersByTime(40);
    expect(trace.filter((line) => /^(once|contact)/.test(line))).toEqual(['once', 'contact 5', 'contact 15']);
    expect(logTo.mock.calls.flat()).toEqual([0]);
    await vi.advanceTimersByTimeAsync(25);
    expect(logTo.mock.calls.flat()).toEqual([0, 1]);
    entries[0]?.commit(() => trace.push('late'));
    expect(trace).not.toContain('late');
  });

  it('keeps a manual read until Continue consumes a press', () => {
    const { story, player, showRead } = fixture(1, undefined, undefined, {
      read: () => ({ text: 'Manual', auto: false }),
    });
    story.answer({ events: ['note'], after: 'after' });
    expect(showRead).toHaveBeenLastCalledWith('Manual');
    vi.advanceTimersByTime(5000);
    expect(player.held()).toBe(true);
    expect(story.continueReading()).toBe(true);
    expect(story.continueReading()).toBe(false);
    expect(player.held()).toBe(false);
    vi.runAllTimers();
    expect(player.pending()).toBe(0);
  });

  it('uses the selected reading slot less its own motion time', () => {
    const readMs = vi.fn(() => 100);
    const { story, logTo } = fixture(0.5, undefined, undefined, {
      read: (event) => event === 'move' ? { text: 'Timed' } : null, readMs, readCountsMotion: true,
    });
    story.answer({ events: ['move', 'note'], after: 'after' });
    vi.advanceTimersByTime(90);
    expect(logTo.mock.calls.flat()).toEqual([0]);
    vi.advanceTimersByTime(20);
    expect(logTo.mock.calls.flat()).toEqual([0, 1]);
    expect(readMs).toHaveBeenCalledWith(0.5);
  });

  it('leaves no reading hold when readMs resets the storyboard', () => {
    const f = fixture(1, 'Read this', undefined, {
      readMs: (): number => { f.story.reset('restored'); return 0; },
    });
    f.story.answer({ events: ['note', 'move'], after: 'obsolete', logFrom: 220 });
    vi.advanceTimersByTime(5);
    f.story.answer({ events: ['move'], after: 'fresh', logFrom: 230 });
    vi.advanceTimersByTime(995);
    expect([f.player.pending(), f.player.held()]).toEqual([0, false]);
    expect(f.logTo.mock.calls.flat()).toEqual([220, Infinity, 230]);
    expect(f.show).toHaveBeenLastCalledWith('fresh');
  });

  it('reports a throwing readMs and uses the default reading slot', () => {
    const { story, player, problems, logTo, show } = fixture(0.5, 'Read this', undefined, {
      readMs: () => { throw new Error('reading time failed'); },
    });
    story.answer({ events: ['note', 'move'], after: 'after', logFrom: 240 });
    vi.advanceTimersByTime(740);
    expect(problems).toEqual(['storyboard-read commit: reading time failed']);
    expect(player.held()).toBe(true);
    expect(logTo.mock.calls.flat()).toEqual([240]);
    vi.advanceTimersByTime(60);
    expect(logTo.mock.calls.flat()).toEqual([240, 241]);
    expect(show).toHaveBeenLastCalledWith('after');
    expect([player.pending(), player.held()]).toEqual([0, false]);
  });

  it('skips a reading marker without calling its reading policy', () => {
    const readMs = vi.fn(() => 100);
    const { story, player, show } = fixture(1, 'Read this', undefined, { readMs });
    story.answer({ events: ['note'], after: 'after' });
    player.hurry();
    expect(readMs).not.toHaveBeenCalled();
    expect(show).toHaveBeenLastCalledWith('after');
  });

  it.each(['skip', 'hurry', 'reset'] as const)('invalidates delayed work from live and queued events on %s', (mode) => {
    const delayed = vi.fn();
    const { story, player, play } = fixture(1, undefined, (entry) => {
      setTimeout(() => { if (entry.isCurrent()) delayed(); }, 60);
    });
    story.answer({ events: ['move', 'score'], after: 'after' });
    const queued = play.mock.calls.find(([spec]) => typeof spec !== 'string' && spec.id === 'score')?.[1]?.data as StoryboardEvent<string>;
    expect(queued).toBeDefined();
    if (mode === 'reset') story.reset('restored');
    else if (mode === 'hurry') player.hurry();
    else player.skipAll();
    vi.advanceTimersByTime(80);
    expect(delayed).not.toHaveBeenCalled();
    expect(queued.isCurrent()).toBe(false);
  });
});
