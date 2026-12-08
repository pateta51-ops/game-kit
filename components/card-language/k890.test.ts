import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { applyAction, createGame, draftOf, hashValue, seedRng, type AnswerAction, type Ctx, type Draft, type GameRules, type KernelPrompt, type KernelState } from '../engine-core/index.ts';
import { Scenario, type ScenarioGame } from '../card-harness/index.ts';
import { askVerb, describeEffect, effectTasks, expectVerbs, posInt, str, validateEffect, verbHandler, type VerbTable, type VerbTask } from './index.ts';

// K890: a game with no cards (one seat, no card zones, no cardPack): a gamebook whose sections' effects are data.
type Step =
  | { readonly op: 'lose'; readonly stamina: number }
  | { readonly op: 'take'; readonly item: string }
  | { readonly op: 'turnTo'; readonly a: number; readonly b: number };
type Task = VerbTask<Step> | { readonly kind: 'read'; readonly section: number };
interface S extends KernelState {
  stamina: number;
  section: number;
  items: string[];
  stack: readonly Task[];
  log: readonly { readonly seq: number; readonly type: string }[];
}
interface G {
  readonly state: S;
  readonly action: AnswerAction;
  readonly task: Task;
  readonly prompt: KernelPrompt;
  readonly event: { readonly seq: number; readonly type: string };
  readonly stamped: never;
  readonly content: { readonly sections: Readonly<Record<number, readonly Step[]>> };
  readonly options: { readonly seed: string };
  readonly rules: null;
}

const VERBS: VerbTable<G, Step> = {
  lose: { fields: { stamina: posInt }, run: (ctx, s) => void (draftOf(ctx).stamina -= s.stamina), text: (s) => `Lose ${String(s.stamina)} stamina.` },
  take: { fields: { item: str }, run: (ctx, s) => void (draftOf(ctx).items = [...ctx.s.items, s.item]), text: (s) => `Take the ${s.item}.` },
  turnTo: {
    fields: { a: posInt, b: posInt },
    run: (ctx, s) => askVerb(ctx, { kind: 'turnTo', seat: 'reader', min: 1, max: 1, options: [s.a, s.b].map((n) => ({ id: String(n), enabled: true })) }, s),
    resume: (ctx, _s, _env, answer) => ctx.then({ kind: 'read', section: Number(answer[0]) }),
    text: (s) => `Turn to ${String(s.a)} or ${String(s.b)}.`,
  },
};
const RULES: GameRules<G> = {
  handlers: {
    verb: verbHandler<G>(VERBS),
    read: (ctx, t) => {
      const section = (t as { section: number }).section;
      draftOf(ctx).section = section;
      ctx.then(...effectTasks(ctx.content.sections[section] ?? []));
    },
  },
  blank: ({ seed }): Draft<S> => {
    const [a, b, c, d] = seedRng(seed);
    return { rng: { a, b, c, d }, stack: [], prompt: null, result: null, seq: 1, promptSeq: 1, log: [], stamina: 10, section: 0, items: [] };
  },
  setup: (ctx: Ctx<G>) => ctx.then({ kind: 'read', section: 1 }),
  contentHash: (c) => hashValue(c),
};
const content: G['content'] = { sections: { 1: [{ op: 'take', item: 'lantern' }, { op: 'turnTo', a: 12, b: 40 }], 12: [{ op: 'lose', stamina: 2 }], 40: [{ op: 'take', item: 'rope' }] } };
const BOOK: ScenarioGame<G, 'pack'> = {
  rules: RULES,
  content,
  start: () => createGame({ ...RULES, setup: () => undefined }, { seed: 's' }, null, content).state,
  put: (s, item) => ((s.items = [...s.items, item]), item),
};

describe('K890 card-language and card-harness in a game with no cards', () => {
  it('K890 a VerbTable with an asking verb runs through verbHandler and passes expectVerbs, validateEffect and describeEffect', () => {
    expectVerbs(VERBS, [{ op: 'lose', stamina: 2 }, { op: 'take', item: 'rope' }, { op: 'turnTo', a: 12, b: 40 }]);
    expect(validateEffect(VERBS, content.sections[1])).toEqual([]);
    expect(validateEffect(VERBS, [{ op: 'turnTo', a: 12 }])).toEqual(['[0]: turnTo needs b']);
    expect(describeEffect(VERBS, content.sections[1] ?? [])).toBe('Take the lantern. Turn to 12 or 40.');
    let { state } = createGame(RULES, { seed: 's' }, null, content);
    expect([state.items, state.prompt?.kind, state.prompt?.options.map((o) => o.id)]).toEqual([['lantern'], 'turnTo', ['12', '40']]);
    state = applyAction(RULES, state, { kind: 'answer', promptId: state.prompt?.id ?? 0, picks: ['12'] }, content).state;
    expect([state.section, state.stamina, state.prompt]).toEqual([12, 8, null]);
  });

  it('K890 Scenario builds the same game with its own put and answers the asking verb', () => {
    const sc = new Scenario(BOOK, { strict: true });
    expect(sc.put('pack', 'sword')).toEqual(['sword']);
    sc.run({ kind: 'read', section: 1 });
    expect([sc.prompt?.kind, sc.options()]).toEqual(['turnTo', ['12', '40']]);
    sc.answer('40').done();
    expect([sc.s.items, sc.s.section, sc.s.stamina]).toEqual([['sword', 'lantern', 'rope'], 40, 10]);
  });

  it('K890 the no-cards recipe in the README is this test file', () => {
    const readme = readFileSync(new URL('./README.md', import.meta.url), 'utf8');
    const block = /## A game with no cards \(K890\)[\s\S]*?```ts\r?\n([\s\S]*?)```/u.exec(readme)?.[1] ?? '';
    const lines = block.split(/\r?\n/u).map((l) => l.trim()).filter((l) => l !== '' && !l.startsWith('import ') && !l.startsWith('//'));
    const self = readFileSync(new URL('./k890.test.ts', import.meta.url), 'utf8');
    expect(lines.length).toBeGreaterThan(5);
    expect(lines.filter((l) => !self.includes(l))).toEqual([]);
  });
});
