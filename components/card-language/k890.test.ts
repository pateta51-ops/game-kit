import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { applyAction, hashValue, seedRng, type AnswerAction, type Draft, type GameRules, type KernelPrompt, type KernelState } from '../engine-core/index.ts';
import type { VerbTask } from './index.ts';
// README recipe imports (K890): each line below is the README's with its kit path
import { createGame, draftOf, type Ctx } from '../engine-core/index.ts';
import { askVerb, describeEffect, effectTasks, expectVerbs, posInt, str, validateEffect, verbHandler, type VerbTable } from './index.ts';
import { Scenario, type ScenarioGame } from '../card-harness/index.ts';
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

// README recipe (K890) starts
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
const EXAMPLES: Step[] = [{ op: 'lose', stamina: 2 }, { op: 'take', item: 'rope' }, { op: 'turnTo', a: 12, b: 40 }];
// the game's content check: every verb tested, every section valid, each section's words from the same data
function checkBook(verbs: VerbTable<G, Step>, book: G['content']): string[] {
  expectVerbs(verbs, EXAMPLES);
  return Object.values(book.sections).map((steps) => {
    const bad = validateEffect(verbs, steps);
    if (bad.length > 0) throw new Error(bad.join('; '));
    return describeEffect(verbs, steps);
  });
}
const handlers = {
  verb: verbHandler<G>(VERBS),
  read: (ctx: Ctx<G>, t: G['task']) => {
    const section = (t as { section: number }).section;
    draftOf(ctx).section = section;
    ctx.then(...effectTasks(ctx.content.sections[section] ?? []));
  },
};
// README recipe ends
const RULES: GameRules<G> = {
  handlers,
  blank: ({ seed }): Draft<S> => {
    const [a, b, c, d] = seedRng(seed);
    return { rng: { a, b, c, d }, stack: [], prompt: null, result: null, seq: 1, promptSeq: 1, log: [], stamina: 10, section: 0, items: [] };
  },
  setup: (ctx: Ctx<G>) => ctx.then({ kind: 'read', section: 1 }),
  contentHash: (c) => hashValue(c),
};
const content: G['content'] = { sections: { 1: [{ op: 'take', item: 'lantern' }, { op: 'turnTo', a: 12, b: 40 }, { op: 'take', item: 'map' }], 12: [{ op: 'lose', stamina: 2 }], 40: [{ op: 'take', item: 'rope' }] } };
// README recipe (K890) starts
const BOOK: ScenarioGame<G, 'pack'> = {
  rules: RULES,
  content,
  start: () => createGame({ ...RULES, setup: () => undefined }, { seed: 's' }, null, content).state,
  put: (s, item) => ((s.items = [...s.items, item]), item),
};
// README recipe ends

describe('K890 card-language and card-harness in a game with no cards', () => {
  it('K890 the README recipe runs: checkBook prints each section, and fails a bad section (validateEffect) or a verb text with a rule id (expectVerbs)', () => {
    expect(checkBook(VERBS, content)).toEqual(['Take the lantern. Turn to 12 or 40. Take the map.', 'Lose 2 stamina.', 'Take the rope.']);
    expect(() => checkBook(VERBS, { sections: { 1: [{ op: 'turnTo', a: 12 } as never] } })).toThrow('[0]: turnTo needs b');
    expect(() => checkBook({ ...VERBS, lose: { ...VERBS.lose, text: () => 'Lose stamina (TURN-12).' } }, content)).toThrow(/rule id TURN-12/u);
  });

  it('K890 a VerbTable with an asking verb runs through verbHandler and effectTasks on engine-core', () => {
    let { state } = createGame(RULES, { seed: 's' }, null, content);
    expect([state.items, state.prompt?.kind, state.prompt?.options.map((o) => o.id)]).toEqual([['lantern'], 'turnTo', ['12', '40']]);
    state = applyAction(RULES, state, { kind: 'answer', promptId: state.prompt?.id ?? 0, picks: ['12'] }, content).state;
    expect([state.section, state.stamina, state.prompt, state.items, state.stack]).toEqual([12, 8, null, ['lantern'], []]);
  });

  it('K890 the README recipe runs: Scenario builds the same game with its own put and answers the asking verb', () => {
    // README recipe (K890) starts
    const sc = new Scenario(BOOK, { strict: true });
    sc.put('pack', 'sword');
    sc.run({ kind: 'read', section: 1 });
    sc.answer('40').done();
    // README recipe ends
    expect([sc.history.map((h) => h.prompt?.kind ?? null), sc.s.items, sc.s.section, sc.s.stamina, sc.s.stack]).toEqual([['turnTo', null], ['sword', 'lantern', 'rope'], 40, 10, []]);
  });

  it('K890 the README recipe is the code these tests run', () => {
    const readme = readFileSync(new URL('./README.md', import.meta.url), 'utf8');
    const block = /## A game with no cards \(K890\)[\s\S]*?```ts\r?\n([\s\S]*?)```/u.exec(readme)?.[1] ?? '';
    const self = readFileSync(new URL('./k890.test.ts', import.meta.url), 'utf8');
    const regions = [...self.matchAll(/\/\/ README recipe \(K890\) starts\r?\n([\s\S]*?)\s*\/\/ README recipe ends/gu)].map((m) => m[1] ?? '');
    const lines = (s: string) => s.split(/\r?\n/u).map((l) => l.trim()).filter((l) => l !== '' && !l.startsWith('import ') && !l.startsWith('//'));
    expect(regions.length).toBe(3);
    expect(lines(block)).toEqual(lines(regions.join('\n')));
    const imports = block.split(/\r?\n/u).filter((l) => l.startsWith('import '));
    const local = (l: string) => l.replace(/'\.\.\/kit\/([\w-]+)\/index'/u, (m, c: string) => (c === 'card-language' ? "'./index.ts'" : m.replace(/\/kit/u, '').replace(/'$/u, ".ts'")));
    expect(imports.length).toBe(3);
    const own = self.split(/\r?\n/u);
    const at = own.findIndex((l) => l.startsWith('// README recipe imports (K890)'));
    expect(imports.map(local)).toEqual(own.slice(at + 1, at + 4));
  });
});
