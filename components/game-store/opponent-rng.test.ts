// K892: game-store's opponent and bot drivers draw from the store's stream `<seed>|opponent|<prompt id>` under any run name.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { draftOf, hashValue, seedRng, type AnswerAction, type Draft, type GameRules, type KernelPrompt, type KernelState } from '../engine-core/index.ts';
import { bySeat, DriverRng, legalAnswers, playOne, randomDriver, type Bot, type Driver, type SimGame } from '../sim-pool/index.ts';
import { botOpponent, createGameStore, defineGame } from './index.ts';
import { botDriverOf, opponentDriverOf, simGameOf } from './sim.ts';

type Seat = 'a' | 'b';
interface S extends KernelState {
  readonly stack: readonly { readonly kind: string; readonly answer?: readonly string[] }[];
  readonly prompt: (KernelPrompt & { readonly seat: Seat }) | null;
  readonly t: number;
  readonly chosen: readonly string[];
  readonly secret: Readonly<Record<Seat, string>>;
  readonly log: readonly { readonly seq: number; readonly type: string }[];
}
interface G {
  readonly state: S; readonly action: AnswerAction; readonly task: S['stack'][number]; readonly prompt: NonNullable<S['prompt']>;
  readonly event: S['log'][number]; readonly stamped: never; readonly content: { readonly big: boolean };
  readonly options: { readonly seed: string }; readonly rules: object;
}
type V = { seat: Seat; mine: string; prompt: G['prompt'] | null; peek?: string };
const ids = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `o${String(i)}`, enabled: true }));
// Seat a answers a one-option prompt (no choice); seat b picks 1-2 of 5 (15 answers) or any of 12 (4096 answers: over ANSWER_CAP, sampled).
const RULES: GameRules<G> = {
  handlers: {
    turn: (ctx) => {
      const s = draftOf(ctx);
      if (s.t >= 8) return void (s.result = { winner: 'a' });
      if (s.t % 2 === 0) ctx.ask({ kind: 'ok', seat: 'a', min: 1, max: 1, options: ids(1) }, { kind: 'done' });
      else ctx.ask({ kind: 'pick', seat: 'b', min: ctx.content.big ? 0 : 1, max: ctx.content.big ? 12 : 2, options: ids(ctx.content.big ? 12 : 5) }, { kind: 'done' });
    },
    done: (ctx, t) => {
      const s = draftOf(ctx);
      s.chosen = [...s.chosen, (t.answer ?? []).join('+')];
      s.t += 1;
      ctx.then({ kind: 'turn' });
    },
  },
  blank: ({ seed }): Draft<S> => {
    const [a, b, c, d] = seedRng(seed);
    return { rng: { a, b, c, d }, stack: [], prompt: null, result: null, seq: 1, promptSeq: 1, log: [], t: 0, chosen: [], secret: { a: 'sa', b: 'sb' } };
  },
  setup: (ctx) => ctx.then({ kind: 'turn' }),
  contentHash: (c) => hashValue(c),
};
const view = (s: S, seat: Seat): V => ({ seat, mine: s.secret[seat], prompt: s.prompt?.seat === seat ? s.prompt : null });
const seenPeek: (string | undefined)[] = [];
const bot: Bot<V> = { name: 'opponent', choose: (v, answers, rng) => { seenPeek.push(v.peek); return answers[rng.int(answers.length)] as AnswerAction; } };
const defOf = (big: boolean) => defineGame<G, V, Seat>({
  rules: RULES, content: { big }, seats: ['a', 'b'], start: (seed) => ({ options: { seed }, rules: {} }), view, opponent: botOpponent<V, G['prompt']>(bot),
});
const SEED = 'k892';

const storePicks = (big: boolean): readonly string[] => {
  const store = createGameStore(defOf(big), { seat: 'a', seed: SEED });
  for (let p = store.get().state.prompt; p !== null && store.get().state.result === null; p = store.get().state.prompt) store.answer(['o0'], p.id);
  expect(store.get().state.result).not.toBeNull();
  return store.get().state.chosen;
};
type Make = (def: ReturnType<typeof defOf>) => Driver<G>;
const DRIVERS: Record<string, Make> = { opponentDriverOf: (def) => opponentDriverOf(def), botDriverOf: (def) => botDriverOf(def, bot) };
const sim = (def: ReturnType<typeof defOf>, drivers: Record<string, Driver<G>>, aliases?: Record<string, string>) =>
  simGameOf(def, { drivers, ...(aliases ? { aliases } : {}), summary: (s) => s.chosen });
const RUNS: Record<string, (def: ReturnType<typeof defOf>, d: Driver<G>) => [SimGame<G>, string]> = {
  opponent: (def, d) => [sim(def, { opponent: d }), 'opponent'],
  x: (def, d) => [sim(def, { x: d }), 'x'],
  alias: (def, d) => [sim(def, { x: d }, { legacy: 'x' }), 'legacy'],
  bySeat: (def, d) => [sim(def, { seats: bySeat({ b: d }, randomDriver<G>()) }), 'seats'],
};
const simPicks = (big: boolean, make: Make, run: string) => {
  const def = defOf(big);
  const [game, driver] = RUNS[run]!(def, make(def));
  const rec = playOne(game, def.content, { index: 0, seed: SEED, driver });
  expect(rec.error).toBeUndefined();
  return rec.summary as readonly string[];
};
// Recorded from main's code (before K892): both drivers under the run name `opponent`, small prompt.
const MAIN_SMALL_OPPONENT: Record<string, readonly string[]> = {
  opponentDriverOf: ["o0", "o0", "o0", "o2+o4", "o0", "o1+o2", "o0", "o3+o4"],
  botDriverOf: ["o0", "o0", "o0", "o2+o4", "o0", "o1+o2", "o0", "o3+o4"],
};

describe('K892 the store stream under any run name', () => {
  for (const name of Object.keys(DRIVERS)) for (const big of [false, true]) for (const run of Object.keys(RUNS)) {
    it(`K892 ${name} ${big ? 'over the answer cap' : 'small prompt'} run ${run}: the store's opponent picks equal the simulated picks`, () => {
      expect(simPicks(big, DRIVERS[name]!, run)).toEqual(storePicks(big));
    });
  }
  for (const name of Object.keys(DRIVERS)) it(`K892 ${name} called directly without a run context draws the rng it is given`, () => {
    const def = defOf(true);
    const p = { id: 2, seat: 'b' as const, kind: 'pick', min: 0, max: 12, options: ids(12) };
    const s = { ...createGameStore(def, { seat: 'a', seed: SEED }).get().state, prompt: p };
    const d = DRIVERS[name]!(def);
    const given = legalAnswers(p, new DriverRng('list'));
    const picks = (rng: DriverRng) => (d.choose(s, given, rng) as AnswerAction).picks;
    const r = new DriverRng('other');
    // opponentDriverOf: def.opponent (botOpponent) builds its own list from the rng; botDriverOf: the bot picks from the list given.
    const from = name === 'opponentDriverOf' ? legalAnswers(p, r) : given;
    expect(picks(new DriverRng('other'))).toEqual(from[r.int(from.length)]!.picks);
    expect(picks(new DriverRng('other'))).not.toEqual(picks(new DriverRng(`${SEED}|opponent|2`)));
  });
  for (const name of Object.keys(DRIVERS)) it(`K892 ${name} small prompt run opponent: the picks recorded from main`, () => {
    expect(simPicks(false, DRIVERS[name]!, 'opponent')).toEqual(MAIN_SMALL_OPPONENT[name]);
  });
});

const peek = (s: S, seat: Seat): V => ({ ...view(s, seat), peek: s.secret.a });
const hiddenGame = (d: Driver<G>): SimGame<G> => ({
  ...sim(defOf(false), { x: d }),
  reshuffleHidden: (s, seat) => ({ ...s, secret: { ...s.secret, [seat === 'a' ? 'b' : 'a']: 'shuffled' } }),
});
const peeking: Bot<V> = { name: 'peeking', choose: (v, answers, rng) => answers[v.peek === 'sa' ? 0 : Math.min(1 + rng.int(answers.length), answers.length - 1)] as AnswerAction };

describe('K892 hidden check, view callback', () => {
  it('K892 the hidden-shuffle check still passes for both drivers on the store stream', () => {
    for (const make of Object.values(DRIVERS)) {
      const rec = playOne(hiddenGame(make(defOf(false))), { big: false }, { index: 0, seed: SEED, driver: 'x' }, undefined, { hidden: true });
      expect(rec.error).toBeUndefined();
      expect(rec.actions).toBe(8);
    }
  });

  it('K892 the hidden-shuffle check still compares the driver choice (a view callback that peeks fails it)', () => {
    const def = defOf(false);
    const rec = playOne(hiddenGame(botDriverOf(def, peeking, { view: peek })), def.content, { index: 0, seed: SEED, driver: 'x' }, undefined, { hidden: true });
    expect(rec.error).toMatch(/the driver answered differently when only hidden state changed/);
  });

  it('K892 a field from the view callback reaches the bot (botDriverOf and opponentDriverOf)', () => {
    const def = defOf(false);
    const tagged = (s: S, seat: Seat): V => ({ ...view(s, seat), peek: 'from-view-callback' });
    for (const d of [botDriverOf(def, bot, { view: tagged }), opponentDriverOf(def, { view: tagged })]) {
      seenPeek.length = 0;
      expect(playOne(sim(def, { x: d }), def.content, { index: 0, seed: SEED, driver: 'x' }).error).toBeUndefined();
      expect(seenPeek.length).toBe(8);
      expect(new Set(seenPeek)).toEqual(new Set(['from-view-callback']));
    }
  });

  it('K892 the view callback is read through readDriverView: a secret in it fails view validation at the driver seat', () => {
    const def = defOf(false);
    for (const d of [botDriverOf(def, bot, { view: peek }), opponentDriverOf(def, { view: peek })]) {
      const game = simGameOf(def, { drivers: { x: d }, viewValidation: { secrets: (s, seat) => seat === 'b' ? [s.secret.a] : [] } });
      expect(playOne(game, def.content, { index: 0, seed: SEED, driver: 'x' }, undefined, { view: true }).error).toMatch(/driver seat b.*view leak: sa/);
    }
  });

  it('K892 sim.ts builds both drivers on DriverRng, readDriverView and botDriver', () => {
    const src = readFileSync(new URL('./sim.ts', import.meta.url), 'utf8');
    expect(src).toMatch(/new DriverRng\(`\$\{run\.spec\.seed\}\|opponent\|/);
    expect(src).toMatch(/readDriverView\(/);
    expect(src).toMatch(/botDriver<G, V>\(bot, o\.view \?\? def\.view\)/);
  });
});
