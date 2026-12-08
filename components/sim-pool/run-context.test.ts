// K892: every `Driver.choose` call gets the run context: the spec, and the answer list rebuilt on the given state as the run builds it.
import { expect, it } from 'vitest';
import { canonicalJson } from '../engine-core/index.ts';
import { CONTENT, COUNTER, RULES, type Counter } from '../engine-core/fake/counter.ts';
import { breakAt, bySeat, DriverRng, playOne, randomDriver, randomPortDriver, type Driver, type GameSpec, type PortDriver, type PortSimGame, type SimGame } from './index.ts';
import { forMode } from './fake/hidden-answers.ts';
import { simGame as portGame, type PortGame } from './fake/port-game.ts';

type Seen = { spec: GameSpec | undefined; same: boolean };
const recording = <D extends Driver<never> | PortDriver<never>>(inner: D, seen: Seen[]): D => ({
  ...inner,
  choose: (state: { prompt?: { id: unknown } | null }, answers: readonly unknown[], rng: DriverRng, run?: { spec: GameSpec; answers(s: unknown, r: DriverRng): readonly unknown[] }) => {
    const id = state.prompt?.id;
    seen.push({ spec: run?.spec, same: run !== undefined && canonicalJson(run.answers(state, new DriverRng(`${run.spec.seed}|${run.spec.driver}|${String(id)}`))) === canonicalJson(answers) });
    return (inner.choose as (...a: unknown[]) => unknown)(state, answers, rng);
  },
});

const counter = (seen: Seen[]): SimGame<Counter> => ({
  rules: COUNTER, content: () => CONTENT, start: (spec) => ({ options: { seed: spec.seed }, rules: RULES }),
  driver: () => bySeat<Counter>({}, recording(randomDriver<Counter>() as never, seen)),
});

it('K892 playOne and breakAt pass the run context; its answers rebuild legalAnswers (through bySeat)', () => {
  const seen: Seen[] = [];
  const spec = { index: 0, seed: 'ctx', driver: 'random' };
  expect(playOne(counter(seen), CONTENT, spec).error).toBeUndefined();
  breakAt(counter(seen), CONTENT, spec, 3);
  expect(seen.length).toBeGreaterThan(3);
  expect(seen.every((s) => s.spec === spec && s.same)).toBe(true);
});

it('K892 the run context rebuilds SimGame.answers, in the live and the hidden check\'s alternate world', () => {
  const seen: Seen[] = [];
  const base = forMode('public');
  const spec = { index: 0, seed: 'paired', driver: 'first' };
  const rec = playOne({ ...base, driver: (name, sp, c) => recording(base.driver(name, sp, c) as never, seen) }, null, spec, undefined, { hidden: true });
  expect(rec.error).toBeUndefined();
  expect(seen.length).toBe(2);
  expect(seen.every((s) => s.spec === spec && s.same)).toBe(true);
});

it('K892 the port runner passes the run context; its answers rebuild PortSimGame.answers', async () => {
  const seen: Seen[] = [];
  const game: PortSimGame<PortGame> = { ...portGame, driver: () => recording(randomPortDriver<PortGame>() as never, seen) };
  const spec = { index: 0, seed: 'port', driver: 'random' };
  expect(playOne(game, await game.content(), spec).error).toBeUndefined();
  expect(seen.length).toBe(3);
  expect(seen.every((s) => s.spec === spec && s.same)).toBe(true);
});
