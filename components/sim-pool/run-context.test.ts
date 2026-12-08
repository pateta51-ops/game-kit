// K892: every `Driver.choose` call gets the run context: the spec, and the answer list rebuilt on the given state as the run builds it.
import { expect, it } from 'vitest';
import { canonicalJson } from '../engine-core/index.ts';
import { CONTENT, COUNTER, RULES, type Counter } from '../engine-core/fake/counter.ts';
import { breakAt, bySeat, DriverRng, playOne, randomDriver, randomPortDriver, type Driver, type GameSpec, type PortDriver, type PortSimGame, type SimGame } from './index.ts';
import { forMode } from './fake/hidden-answers.ts';
import type { Game } from './fake/public-greedy.ts';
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

it('K892 the run context rebuilds SimGame.answers on the state handed to choose, in the live and the hidden check\'s alternate world', () => {
  // The hidden check fails a run whose two lists differ, so the list alone cannot show which state the rebuild ran on;
  // the state SimGame.answers is called with does: in the alternate world it must be that world's own state (another deck).
  const base = forMode('public');
  const spec = { index: 0, seed: 'paired', driver: 'first' };
  let last: Game['state'] | undefined;
  const seen: { spec: GameSpec | undefined; same: boolean; onState: boolean; deck: unknown }[] = [];
  const game: SimGame<Game> = {
    ...base,
    answers: (st, c, r) => { last = st; return base.answers!(st, c, r); },
    driver: (name, sp, c) => {
      const inner = base.driver(name, sp, c);
      return { ...inner, choose: (st, answers, rng, run) => {
        const rebuilt = run?.answers(st, new DriverRng(`${spec.seed}|${spec.driver}|${String(st.prompt?.id)}`));
        seen.push({ spec: run?.spec, same: canonicalJson(rebuilt) === canonicalJson(answers), onState: last === st, deck: st.deck });
        return inner.choose(st, answers, rng);
      } };
    },
  };
  expect(playOne(game, null, spec, undefined, { hidden: true }).error).toBeUndefined();
  expect(seen.map((s) => [s.spec === spec, s.same, s.onState])).toEqual([[true, true, true], [true, true, true]]);
  expect(canonicalJson(seen[0]!.deck)).not.toBe(canonicalJson(seen[1]!.deck));
});

it('K892 the port runner passes the run context; its answers rebuild PortSimGame.answers', async () => {
  const seen: Seen[] = [];
  const game: PortSimGame<PortGame> = { ...portGame, driver: () => recording(randomPortDriver<PortGame>() as never, seen) };
  const spec = { index: 0, seed: 'port', driver: 'random' };
  expect(playOne(game, await game.content(), spec).error).toBeUndefined();
  expect(seen.length).toBe(3);
  expect(seen.every((s) => s.spec === spec && s.same)).toBe(true);
});
