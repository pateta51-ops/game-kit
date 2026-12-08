// K892: game-store's opponent and bot drivers draw from the store's stream `<seed>|opponent|<prompt id>` under any run name.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { draftOf, hashValue, seedRng, type AnswerAction, type Draft, type GameRules, type KernelPrompt, type KernelState } from '../engine-core/index.ts';
import { ANSWER_CAP, bySeat, DriverRng, legalAnswers, playOne, randomDriver, type Bot, type Driver, type SimGame } from '../sim-pool/index.ts';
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
  readonly event: S['log'][number]; readonly stamped: never; readonly content: { readonly shapes: readonly Shape[] };
  readonly options: { readonly seed: string }; readonly rules: object;
}
type Shape = { readonly n: number; readonly min: number; readonly max: number };
type V = { seat: Seat; mine: string; prompt: G['prompt'] | null; peek?: string };
const ids = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `o${String(i)}`, enabled: true }));
// Seat a answers a one-option prompt (no choice); seat b's k-th prompt picks min..max of n options (shapes[k % length]): 1-2 of 5 is 15 answers, any of 12 is 4096 (over ANSWER_CAP, sampled).
const RULES: GameRules<G> = {
  handlers: {
    turn: (ctx) => {
      const s = draftOf(ctx);
      if (s.t >= 8) return void (s.result = { winner: 'a' });
      if (s.t % 2 === 0) ctx.ask({ kind: 'ok', seat: 'a', min: 1, max: 1, options: ids(1) }, { kind: 'done' });
      else { const sh = ctx.content.shapes[((s.t - 1) / 2) % ctx.content.shapes.length]!; ctx.ask({ kind: 'pick', seat: 'b', min: sh.min, max: sh.max, options: ids(sh.n) }, { kind: 'done' }); }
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
const SMALL: readonly Shape[] = [{ n: 5, min: 1, max: 2 }];
const BIG: readonly Shape[] = [{ n: 12, min: 0, max: 12 }];
const defOf = (shapes: readonly Shape[]) => defineGame<G, V, Seat>({
  rules: RULES, content: { shapes }, seats: ['a', 'b'], start: (seed) => ({ options: { seed }, rules: {} }), view, opponent: botOpponent<V, G['prompt']>(bot),
});
const SEED = 'k892';

const storePicks = (shapes: readonly Shape[], seed = SEED): readonly string[] => {
  const store = createGameStore(defOf(shapes), { seat: 'a', seed });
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
const simPicks = (shapes: readonly Shape[], make: Make, run: string, seed = SEED) => {
  const def = defOf(shapes);
  const [game, driver] = RUNS[run]!(def, make(def));
  const rec = playOne(game, def.content, { index: 0, seed, driver });
  expect(rec.error).toBeUndefined();
  return rec.summary as readonly string[];
};
// Recorded from main's code (before K892): both drivers under the run name `opponent`, small prompt.
const MAIN_SMALL_OPPONENT: Record<string, readonly string[]> = {
  opponentDriverOf: ["o0", "o0", "o0", "o2+o4", "o0", "o1+o2", "o0", "o3+o4"],
  botDriverOf: ["o0", "o0", "o0", "o2+o4", "o0", "o1+o2", "o0", "o3+o4"],
};

describe('K892 the store stream under any run name', () => {
  for (const name of Object.keys(DRIVERS)) for (const [big, shapes] of [[false, SMALL], [true, BIG]] as const) for (const run of Object.keys(RUNS)) {
    it(`K892 ${name} ${big ? 'over the answer cap' : 'small prompt'} run ${run}: the store's opponent picks equal the simulated picks`, () => {
      expect(simPicks(shapes, DRIVERS[name]!, run)).toEqual(storePicks(shapes));
    });
  }
  // A comparison that stays: random seeds and random prompt shapes, under and over ANSWER_CAP; the expected picks come from the store itself.
  const count = (sh: Shape) => { let c = 0, b = 1; for (let k = 0; k <= sh.max; k += 1) { if (k >= sh.min) c += b; b = (b * (sh.n - k)) / (k + 1); } return c; };
  const gen = new DriverRng(`k892-cases|${String(Date.now())}`);
  const CASES = Array.from({ length: 12 }, (_, i) => {
    const shapes = Array.from({ length: 4 }, (): Shape => { const n = 1 + gen.int(14); const min = gen.int(Math.min(n, 2) + 1); return { n, min, max: min + gen.int(n - min + 1) }; });
    if (i % 2 === 0) shapes[gen.int(4)] = { n: 10 + gen.int(5), min: 0, max: 10 + gen.int(5) };
    return { seed: `k892-${String(i)}-${String(gen.int(1e9))}`, shapes };
  });
  it('K892 the random cases hold prompts under and over the answer cap', () => {
    const counts = CASES.flatMap((c) => c.shapes.map((sh) => count({ ...sh, max: Math.min(sh.max, sh.n) })));
    expect(counts.some((c) => c > ANSWER_CAP)).toBe(true);
    expect(counts.some((c) => c <= ANSWER_CAP)).toBe(true);
  });
  for (const name of Object.keys(DRIVERS)) for (const run of Object.keys(RUNS)) {
    it(`K892 ${name} run ${run}, random seeds and prompts: the store's opponent picks equal the simulated picks`, () => {
      for (const c of CASES) expect([c.seed, c.shapes, simPicks(c.shapes, DRIVERS[name]!, run, c.seed)]).toEqual([c.seed, c.shapes, storePicks(c.shapes, c.seed)]);
    });
  }
  for (const name of Object.keys(DRIVERS)) it(`K892 ${name} called directly without a run context draws the rng it is given`, () => {
    const def = defOf(BIG);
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
    expect(simPicks(SMALL, DRIVERS[name]!, 'opponent')).toEqual(MAIN_SMALL_OPPONENT[name]);
  });
});

const peek = (s: S, seat: Seat): V => ({ ...view(s, seat), peek: s.secret.a });
const hiddenGame = (d: Driver<G>): SimGame<G> => ({
  ...sim(defOf(SMALL), { x: d }),
  reshuffleHidden: (s, seat) => ({ ...s, secret: { ...s.secret, [seat === 'a' ? 'b' : 'a']: 'shuffled' } }),
});
const peeking: Bot<V> = { name: 'peeking', choose: (v, answers, rng) => answers[v.peek === 'sa' ? 0 : Math.min(1 + rng.int(answers.length), answers.length - 1)] as AnswerAction };

describe('K892 hidden check, view callback', () => {
  it('K892 the hidden-shuffle check still passes for both drivers on the store stream', () => {
    for (const make of Object.values(DRIVERS)) {
      const rec = playOne(hiddenGame(make(defOf(SMALL))), { shapes: SMALL }, { index: 0, seed: SEED, driver: 'x' }, undefined, { hidden: true });
      expect(rec.error).toBeUndefined();
      expect(rec.actions).toBe(8);
    }
  });

  it('K892 the hidden-shuffle check still compares the driver choice (a view callback that peeks fails it)', () => {
    const def = defOf(SMALL);
    const rec = playOne(hiddenGame(botDriverOf(def, peeking, { view: peek })), def.content, { index: 0, seed: SEED, driver: 'x' }, undefined, { hidden: true });
    expect(rec.error).toMatch(/the driver answered differently when only hidden state changed/);
  });

  it('K892 a field from the view callback reaches the bot (botDriverOf and opponentDriverOf)', () => {
    const def = defOf(SMALL);
    const tagged = (s: S, seat: Seat): V => ({ ...view(s, seat), peek: 'from-view-callback' });
    for (const d of [botDriverOf(def, bot, { view: tagged }), opponentDriverOf(def, { view: tagged })]) {
      seenPeek.length = 0;
      expect(playOne(sim(def, { x: d }), def.content, { index: 0, seed: SEED, driver: 'x' }).error).toBeUndefined();
      expect(seenPeek.length).toBe(8);
      expect(new Set(seenPeek)).toEqual(new Set(['from-view-callback']));
    }
  });

  it('K892 the view callback is read through readDriverView: a secret in it fails view validation at the driver seat', () => {
    const def = defOf(SMALL);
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
