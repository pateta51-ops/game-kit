import { describe, expect, it } from 'vitest';
import { verifyAdoption, type AdoptionObligation } from '../components/check-runner/adoption.ts';
import { makeStocks, moveIds, type Stocks } from '../components/token-bag/stock.ts';
import { numberParts, hasStatic, staticModifiers, type StaticTable, type StaticEffect, type NumberModifier, type TimingState } from '../components/engine-core/timed.ts';
import { createGame, applyAction, draftOf, seedRng, timingHandlers, would, type AnswerAction, type Ctx, type GameRules, type KernelState, type KernelTask } from '../components/engine-core/index.ts';
import { effectTasks, int, verbHandler, type VerbTable, type VerbTask } from '../components/card-language/index.ts';
import { orders } from '../scripts/agent.mjs';

const obligation = (component: string, exported: string, entry = 'index.ts'): AdoptionObligation => ({
  id: exported, component, script: 'test:critical', behavior: 'The synthetic action depends on its declared public operation.', consumerKind: 'test',
  adoption: { export: exported, entry, owner: 'src/engine/adapter.ts', operation: 'synthetic action', callPath: ['action', exported], scenario: 'SC-' + exported, negativeControl: 'bypass-' + exported, batch: 'B1', status: 'required' },
});
const finite = (n: number) => Number.isFinite(n) ? [] : ['expected a finite numeric observation'];

type Step = { readonly op: 'gain'; readonly amount: number } | { readonly op: 'double' };
interface Card { readonly id: string; readonly name: string; readonly effect: readonly Step[] }
interface State extends KernelState { readonly cash: number; readonly result: { readonly cash: number } | null }
interface Game {
  readonly state: State; readonly action: AnswerAction; readonly task: KernelTask | VerbTask<Step>; readonly prompt: NonNullable<State['prompt']>;
  readonly event: { readonly type: 'damage'; readonly n: number; readonly seq: number }; readonly stamped: never;
  readonly content: readonly Card[]; readonly options: { readonly seed: string }; readonly rules: Record<string, never>;
}
const cards: readonly Card[] = [{ id: 'sample', name: 'Synthetic', effect: [{ op: 'gain', amount: 3 }] }];
const verbs: VerbTable<Game, Step> = { gain: { fields: { amount: int }, run: (ctx, step) => { draftOf(ctx).cash += step.amount; }, text: step => `Gain ${String(step.amount)}.` },
  double: { fields: {}, run: ctx => { draftOf(ctx).cash *= 2; }, text: () => 'Double.' } };
const runtimeVerb = verbHandler<Game>(verbs);
const rules = (action: (ctx: Ctx<Game>) => void, runtime = runtimeVerb, before?: (ctx: Ctx<Game>) => void): GameRules<Game> => ({
  handlers: { ...timingHandlers<Game>({ happen: (ctx, o) => { draftOf(ctx).cash -= o.amount ?? 0; }, ...(before ? { before } : {}) }),
    verb: runtime,
    choose: ctx => { ctx.then({ kind: 'play' }); ctx.ask({ min: 1, max: 1, options: [{ id: 'go', enabled: true }] }); },
    play: action,
  },
  blank: options => { const [a, b, c, d] = seedRng(options.seed); return { cash: 10, rng: { a, b, c, d }, stack: [], prompt: null, result: null, seq: 1, promptSeq: 1, log: [] }; },
  setup: ctx => ctx.then({ kind: 'choose' }), contentHash: () => 'synthetic',
});
const freshAction = (r: GameRules<Game>, content = cards): (() => number) => {
  const state = createGame(r, { seed: 'adoption' }, {}, content).state;
  return () => applyAction(r, state, { kind: 'answer', promptId: state.prompt?.id ?? -1, picks: ['go'] }, content).state.cash;
};

describe('K901 public operation integration controls', () => {
  it('shows why imported and integrated are separate levels, without changing the legacy import gate', () => {
    expect(orders('Must use: token-bag:moveIds', new Map([['token-bag', new Set(['moveIds'])]]))).toEqual({ line: 'ORDERS 1/1', probs: [] });
  });
  it('stock movement rejects a manual move even when visible positions are identical', async () => {
    const initial = () => makeStocks({ supply: { cube: 1 }, board: {} });
    const visible = (s: Stocks) => s.places;
    const report = await verifyAdoption(obligation('token-bag', 'moveIds', 'stock.ts'), {
      actual: moveIds, substitute: s => s,
      prepare: move => { const s = initial(); const wrapper = () => move(s, ['cube#1'], 'board'); return () => visible(wrapper()); },
      bypass: () => { const s = initial(); return () => visible({ ...s, places: { supply: [], board: ['cube#1'] } }); },
      expected: { supply: [], board: ['cube#1'] }, validate: o => Object.values(o).flat().length === 1 ? [] : ['piece inventory changed'],
    });
    expect(report.status).toBe('verified');
    expect(report.bypass).toMatchObject({ calls: 0, matches: true });
  });
  it('numbers reject a duplicated calculation and accept a wrapper around numberParts', async () => {
    const report = await verifyAdoption(obligation('engine-core', 'numberParts', 'timed.ts'), {
      actual: numberParts, substitute: base => ({ base, value: base, parts: [] }),
      prepare: calculate => () => calculate(3, [{ source: 'synthetic', op: 'add', amount: 2 }], { steps: ['add'] }).value,
      bypass: () => () => 3 + 2, expected: 5, validate: finite,
    });
    expect(report.status).toBe('verified');
  });
  it('card resolution observes the returned runtime handler, not merely factory initialization', async () => {
    const prepare = (run: typeof runtimeVerb) => freshAction(rules(ctx => ctx.then(...effectTasks(cards[0]!.effect)), run));
    const bypass = () => { verbHandler<Game>(verbs); return freshAction(rules(ctx => { draftOf(ctx).cash += 3; })); };
    const report = await verifyAdoption(obligation('card-language', 'verbHandler'), {
      actual: runtimeVerb, substitute: (ctx, task) => { runtimeVerb(ctx, task); draftOf(ctx).cash += 1; }, prepare, bypass, expected: 13, validate: finite,
    });
    expect(report.status).toBe('verified');
    expect((await verifyAdoption(obligation('card-language', 'verbHandler'), {
      actual: runtimeVerb, substitute: () => undefined, prepare: bypass, bypass, expected: 13, validate: finite,
    })).problems).toContain('baseline bypassed the required operation during the action');
  });
  it('timing detects a manual equivalent effect outside would', async () => {
    const actual = would<Game>;
    const report = await verifyAdoption(obligation('engine-core', 'would', 'timed.ts'), {
      actual, substitute: () => undefined,
      prepare: schedule => freshAction(rules(ctx => schedule(ctx, [{ kind: 'damage', amount: 3, keys: {} }]))),
      bypass: () => freshAction(rules(ctx => { draftOf(ctx).cash -= 3; })), expected: 7, validate: finite,
    });
    expect(report.status).toBe('verified');
  });
  it('valid sibling public entry points do not need a spy on their internal staticsOf binding', async () => {
    const state: { readonly timing?: TimingState; readonly active: readonly string[] } = { active: ['sample'] };
    const table: StaticTable<typeof state> = { seats: () => ['a'], inEffect: s => s.active, entries: () => [{ kind: 'power', value: 2 }] };
    const actual = hasStatic<typeof state, unknown, unknown>;
    expect((await verifyAdoption(obligation('engine-core', 'hasStatic', 'timed.ts'), {
      actual, substitute: () => false, prepare: read => () => Number(read(state, table, 'a', 'power')),
      bypass: () => () => 1, expected: 1, validate: finite,
    })).status).toBe('verified');
    const modifiers = staticModifiers<typeof state, unknown, unknown>;
    expect((await verifyAdoption(obligation('engine-core', 'staticModifiers', 'timed.ts'), {
      actual: modifiers, substitute: () => [],
      prepare: read => () => read(state, table, 'a', (e: StaticEffect) => ({ source: e.card, op: 'add', amount: Number(e.value) }), 'power').reduce((n: number, m: NumberModifier) => n + m.amount, 0),
      bypass: () => () => 2, expected: 2, validate: finite,
    })).status).toBe('verified');
  });
});

const resolveData = (content: readonly Card[], pick = 0, identityBranch = false) => freshAction(rules(ctx => {
  const card = ctx.content[pick];
  if (card) {
    if (identityBranch) { if (card.id === 'sample') draftOf(ctx).cash += 3; }
    else ctx.then(...effectTasks(card.effect));
  }
}), content)();

describe('K901 representative behavior depends on effect data', () => {
  it('renaming an ID or display name preserves behavior', () => {
    expect(resolveData([{ ...cards[0]!, id: 'renamed', name: 'Different display' }])).toBe(13);
  });
  it('equal names can carry different effects and magnitude changes are observed', () => {
    expect(resolveData([{ ...cards[0]!, effect: [{ op: 'gain', amount: 8 }] }])).toBe(18);
    expect(resolveData([...cards, { id: 'other', name: 'Synthetic', effect: [{ op: 'gain', amount: 6 }] }], 1)).toBe(16);
  });
  it('moving or removing an effect changes only the card carrying the data', () => {
    const moved = [{ ...cards[0]!, effect: [] }, { id: 'other', name: 'Other', effect: cards[0]!.effect }];
    expect(resolveData(moved)).toBe(10);
    expect(resolveData(moved, 1)).toBe(13);
    expect(resolveData([{ ...cards[0]!, effect: [] }])).toBe(10);
  });
  it('swapping the order of two steps changes the outcome (double then gain vs gain then double)', () => {
    const gain: Step = { op: 'gain', amount: 3 }, double: Step = { op: 'double' };
    expect(resolveData([{ ...cards[0]!, effect: [gain, double] }])).toBe(26);
    expect(resolveData([{ ...cards[0]!, effect: [double, gain] }])).toBe(23);
  });
  it('the same renaming control detects a deliberately introduced identity branch', () => {
    expect(resolveData(cards, 0, true)).toBe(13);
    expect(resolveData([{ ...cards[0]!, id: 'renamed' }], 0, true)).not.toBe(13);
  });
});
