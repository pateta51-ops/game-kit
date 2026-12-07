import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { answer, HIT, startTimed, timedGame, type Timed } from './fake/timed.ts';
import {
  addEffect,
  applyAction,
  cancelBatch,
  ctxEvents,
  draftOf,
  hashValue,
  pendingTriggers,
  randomInt,
  seedRng,
  would,
  type Ctx,
  type GameRules,
  type TimingConfig,
  type TriggerOrder,
} from './index.ts';

type Op = 'add' | 'multiply' | 'set' | 'none';
interface Effect {
  readonly op: Op;
  readonly n?: number;
  readonly target?: 'hp' | 'other';
  readonly order?: TriggerOrder;
}

const add = (n: number): Effect => ({ op: 'add', n });
const addTwo = [add(2), add(3)];
const double: Effect = { op: 'multiply', n: 2 };
const noop: Effect = { op: 'none' };

const recipe: Partial<TimingConfig<Timed>> = {
  autoOrder: { view: ({ used: _resolved, ...state }) => state },
};

function game(
  effects: readonly Effect[],
  cfg: Partial<TimingConfig<Timed>> = {},
  extra: GameRules<Timed>['handlers'] = {},
) {
  return timedGame(
    {
      triggersFor: (_s, o) =>
        o.id === 2
          ? effects.map((effect, i) => ({
              ability: String(effects.length - i),
              source: String(i),
              player: 'p2',
              order: effect.order ?? 'interactive',
            }))
          : [],
      resolveTrigger: (ctx, p) => {
        const effect = effects[Number(p.source)];
        if (effect === undefined) return;
        const s = draftOf(ctx);
        const n = effect.n ?? 0;
        const current = effect.target === 'other' ? (s.used['other'] ?? 0) : s.hp;
        let next = current;
        if (effect.op === 'add') next += n;
        if (effect.op === 'multiply') next *= n;
        if (effect.op === 'set') next = n;
        if (effect.target === 'other') s.used = { ...s.used, other: next };
        else s.hp = next;
      },
      ...cfg,
    },
    {
      chosen: (ctx) => {
        ctx.then({ kind: 'timing.triggers' }, { kind: 'end' });
        would(ctx, [HIT]);
      },
      ...extra,
    },
  );
}

function hit(g: GameRules<Timed>) {
  const s = startTimed(g);
  return applyAction(g, s, answer(s, 'hit'), null);
}

const promptKind = (effects: readonly Effect[], cfg: Partial<TimingConfig<Timed>> = { autoOrder: {} }) =>
  hit(game(effects, cfg)).state.prompt?.kind;

const pick = (g: GameRules<Timed>, state: Timed['state'], id: string) =>
  applyAction(g, state, answer(state, id), null).state;

function askChoice(ctx: Ctx<Timed>, id: string): void {
  ctx.ask(
    {
      kind: 'may',
      min: 1,
      max: 1,
      options: [
        { id, enabled: true },
        { id: 'skip', enabled: true },
      ],
    },
    { kind: 'end' },
  );
}

function askLastTrigger(ctx: Ctx<Timed>): void {
  const last = ctxEvents(ctx).findLast((event) => event.type === 'healed');
  askChoice(ctx, String(last?.n));
}

describe('auto order (K591)', () => {
  it('skips the prompt for additive triggers and reaches the same state as a manual pick', () => {
    const auto = hit(game(addTwo, { autoOrder: {} }));
    const manual = game(addTwo);
    const asked = hit(manual);
    const settled = applyAction(manual, asked.state, answer(asked.state, '4'), null);
    expect(auto.state.prompt).toBeNull();
    expect(auto.state.hp).toBe(12);
    expect(auto.state).toEqual(settled.state);
  });

  it('asks when adding then doubling differs from doubling then adding', () => {
    expect(promptKind([add(2), double])).toBe('timing.order');
  });

  it('asks even when just one pair of three triggers fails to commute', () => {
    expect(promptKind([add(2), noop, double])).toBe('timing.order');
  });

  it('skips the prompt when all orders of three triggers with repeated no-ops agree', () => {
    expect(promptKind([noop, add(1), noop])).toBeUndefined();
  });

  it('asks the order when even one order reaches a follow-up choice', () => {
    const g = game(
      addTwo,
      {
        autoOrder: { handlers: () => g.handlers },
        resolveTrigger: (ctx, p) => {
          if (p.source === '0') ctx.then({ kind: 'may' });
          else draftOf(ctx).hp += 1;
        },
      },
      {
        may: (ctx) => {
          if (ctx.s.hp === 7)
            ctx.ask(
              {
                kind: 'may',
                min: 1,
                max: 1,
                options: [
                  { id: 'yes', enabled: true },
                  { id: 'no', enabled: true },
                ],
              },
              { kind: 'end' },
            );
        },
      },
    );
    expect(hit(g).state.prompt?.kind).toBe('timing.order');
  });

  it('asks when a source is invalidated in one order', () => {
    expect(
      promptKind(addTwo, {
        autoOrder: { view: () => 0 },
        invalid: (s, p) => (p.source === '1' && s.hp > 7 ? 'source left' : undefined),
      }),
    ).toBe('timing.order');
  });

  it('asks above the default cap, and accepts an explicit cap', () => {
    const five = Array.from({ length: 5 }, () => add(1));
    expect(promptKind(five)).toBe('timing.order');
    expect(promptKind(addTwo, { autoOrder: { cap: 1 } })).toBe('timing.order');
    expect(promptKind(five, { autoOrder: { cap: 5 } })).toBeUndefined();
  });

  it('uses the existing prompt and resume task when the game does not opt in', () => {
    const { state } = hit(game(addTwo));
    expect(state.prompt).toEqual({
      id: 2,
      kind: 'timing.order',
      seat: 'p2',
      options: [
        { id: '3', enabled: true },
        { id: '4', enabled: true },
      ],
      min: 1,
      max: 1,
    });
    expect(state.stack).toEqual([{ kind: 'end' }, { kind: 'timing.triggerPick', player: 'p2' }]);
  });

  it('ignores event order and keeps both additions before the continuation', () => {
    const { events, state } = hit(
      game(
        addTwo,
        {
          autoOrder: {},
          resolveTrigger: (ctx, p) => {
            const n = Number(p.source) + 1;
            draftOf(ctx).hp += n;
            ctx.emit({ type: 'healed', n });
          },
        },
        {
          end: (ctx) => {
            ctx.emit({ type: 'healed', n: 0 });
            draftOf(ctx).result = { hp: ctx.s.hp };
          },
        },
      ),
    );
    expect(state.prompt).toBeNull();
    expect(state.hp).toBe(10);
    expect(events.slice(1).map((event) => ('n' in event ? event.n : null))).toEqual([2, 1, 0]);
  });

  it('asks when a trigger can read the stock another trigger fills', () => {
    const { state } = hit(
      game(addTwo, {
        autoOrder: {},
        resolveTrigger: (ctx, p) => {
          if (p.source === '0') draftOf(ctx).used = { stock: 1 };
          else draftOf(ctx).hp += ctx.s.used['stock'] ?? 0;
        },
      }),
    );
    expect(state.prompt?.kind).toBe('timing.order');
  });

  it('starts trial action events empty, as a manual order pick does', () => {
    const setup = (auto: boolean) =>
      game(addTwo, {
        ...(auto ? { autoOrder: {} } : {}),
        resolveTrigger: (ctx, p) => {
          const s = draftOf(ctx);
          if (p.ability === '1') {
            if (!ctxEvents(ctx).some((event) => event.type === 'damaged')) s.used = { stock: 1 };
          } else if (s.used['stock'] === 1) {
            s.hp += 1;
            s.used = { stock: 0 };
          }
        },
      });
    const manual = setup(false);
    const { state } = hit(manual);
    expect(pick(manual, state, '4')).toMatchObject({ hp: 8, used: { stock: 0 } });
    expect(pick(manual, state, '3')).toMatchObject({ hp: 7, used: { stock: 1 } });
    expect(hit(setup(true)).state.prompt?.kind).toBe('timing.order');
  });

  it('asks the order when cancelling a batch leaves an optional follow-up above it', () => {
    const setup = (auto: boolean): GameRules<Timed> => {
      const g = game(
        addTwo,
        {
          ...(auto ? { autoOrder: { handlers: () => g.handlers } } : {}),
          resolveTrigger: (ctx, p) => {
            ctx.emit({ type: 'healed', n: Number(p.ability) });
            if (pendingTriggers(ctx.s).length === 0) {
              cancelBatch(ctx, p.batch);
              ctx.then({ kind: 'timing.triggers' }, { kind: 'later' });
            }
          },
        },
        {
          chosen: (ctx) => {
            ctx.then({ kind: 'timing.triggers' }, { kind: 'end', batch: 1 }, { kind: 'end', batch: 1 });
            would(ctx, [HIT]);
          },
          later: askLastTrigger,
        },
      );
      return g;
    };
    const manual = setup(false);
    const { state } = hit(manual);
    expect(pick(manual, state, '4').prompt).toMatchObject({ kind: 'may', options: [{ id: '2' }, { id: 'skip' }] });
    expect(pick(manual, state, '3').prompt).toMatchObject({ kind: 'may', options: [{ id: '1' }, { id: 'skip' }] });
    expect(hit(setup(true)).state.prompt?.kind).toBe('timing.order');
  });

  it('asks the order when the prompt disables the priority trigger', () => {
    const setup = (auto: boolean) =>
      game(
        addTwo,
        {
          ...(auto ? { autoOrder: {} } : {}),
          orderPrompt: (base, { player, triggers }) => ({
            ...base,
            kind: 'timing.order',
            seat: player,
            options: base.options.map((option) => ({
              ...option,
              enabled: !triggers.some((p) => p.ability === '2') || option.id !== '4',
            })),
          }),
          resolveTrigger: (ctx, p) => {
            draftOf(ctx).hp += 1;
            ctx.emit({ type: 'healed', n: Number(p.ability) });
          },
        },
        { end: askLastTrigger },
      );
    const manual = setup(false);
    const { state } = hit(manual);
    expect(pick(manual, state, '3').prompt).toMatchObject({ kind: 'may', options: [{ id: '1' }, { id: 'skip' }] });
    const automatic = setup(true);
    const asked = hit(automatic).state;
    expect(asked.prompt).toEqual(state.prompt);
    expect(asked.prompt?.options).toEqual([{ id: '3', enabled: true }, { id: '4', enabled: false }]);
    expect(pick(automatic, asked, '3').prompt).toEqual(pick(manual, state, '3').prompt);
  });

  it('asks the order when taking a silent trigger first changes a later prompt id', () => {
    const setup = (auto: boolean) =>
      game(
        [add(1), add(1), { ...add(1), order: 'silent' }],
        auto ? { autoOrder: {} } : {},
        { end: (ctx) => askChoice(ctx, 'yes') },
      );
    const manual = setup(false);
    const { state } = hit(manual);
    expect(pick(manual, state, '3').prompt).toMatchObject({ kind: 'may', id: 3 });
    expect(pick(manual, pick(manual, state, '5'), '3').prompt).toMatchObject({ kind: 'may', id: 4 });
    expect(hit(setup(true)).state.prompt?.kind).toBe('timing.order');
  });

  it('asks the order when the final trigger flush opens a choice on an empty stack', () => {
    const base = game(addTwo, { autoOrder: { handlers: () => g.handlers } });
    const g: GameRules<Timed> = {
      ...base,
      handlers: {
        ...base.handlers,
        chosen: (ctx) => {
          ctx.then({ kind: 'timing.triggers' });
          would(ctx, [HIT]);
        },
        'timing.triggers': (ctx, task) => {
          base.handlers['timing.triggers']?.(ctx, task);
          if (ctx.s.stack.length === 0) askChoice(ctx, 'yes');
        },
      },
    };
    const { state } = hit(g);
    expect(state.prompt?.kind).toBe('timing.order');
    expect(pick(g, state, '3').prompt?.kind).toBe('may');
  });

  it('asks when a follow-up queues another trigger, even if the view hides it', () => {
    const { state } = hit(
      game(addTwo, {
        autoOrder: { view: () => 0 },
        checkpoint: {},
        triggersFor: (_s, o) =>
          o.kind === 'damage'
            ? [
                { ability: 'a', source: '0', player: 'p2', order: 'interactive' },
                { ability: 'b', source: '1', player: 'p2', order: 'interactive' },
              ]
            : [{ ability: 'c', source: '2', player: 'p1' }],
        resolveTrigger: (ctx, p) => {
          if (p.source === '0') would(ctx, [{ kind: 'other', keys: {} }]);
        },
      }),
    );
    expect(state.prompt?.kind).toBe('timing.order');
    expect(state.timing?.pending?.map((p) => p.ability)).toEqual(['a', 'b']);
  });

  it('asks when a follow-up throws in just one order', () => {
    const g = game(
      addTwo,
      {
        autoOrder: { handlers: () => g.handlers },
        resolveTrigger: (ctx, p) => {
          if (p.source === '0') ctx.then({ kind: 'check' });
          else draftOf(ctx).hp += 1;
        },
      },
      {
        check: (ctx) => {
          if (ctx.s.hp === 7) throw new Error('missing prerequisite');
        },
      },
    );
    expect(hit(g).state.prompt?.kind).toBe('timing.order');
  });

  it('compares a game-owned resolution log by default and runs the documented view', () => {
    const resolveTrigger: NonNullable<TimingConfig<Timed>['resolveTrigger']> = (ctx, p) => {
      const s = draftOf(ctx);
      s.used = { ...s.used, [p.ability]: Object.keys(s.used).length + 1 };
      s.hp += 1;
    };
    const guide = readFileSync(new URL('./timing.md', import.meta.url), 'utf8');
    expect(guide).toContain('autoOrder: { view: ({ used: _resolved, ...state }) => state },');
    expect(promptKind(addTwo, { autoOrder: {}, resolveTrigger })).toBe('timing.order');
    const { state } = hit(game(addTwo, { ...recipe, resolveTrigger }));
    expect(state.prompt).toBeNull();
    expect(state.used).toEqual({ '1': 1, '2': 2 });
  });

  it('leaves the same state, hash, trigger ids, RNG and events as manual priority order', () => {
    const setup = (auto: boolean): GameRules<Timed> => {
      const g = game(
        [add(1), { ...add(1), order: { auto: 'last' } }, { ...add(1), order: 'silent' }],
        {
          ...(auto ? { autoOrder: { handlers: () => g.handlers } } : {}),
          checkpoint: {},
          resolveTrigger: (ctx) => ctx.then({ kind: 'follow' }),
          afterTrigger: (ctx) => ctx.then({ kind: 'after' }),
        },
        {
          follow: (ctx) => {
            addEffect(ctx, { kind: 'bonus', source: 'tile', value: 1, duration: { until: 'endOfTurn' } });
            draftOf(ctx).hp += 1;
          },
          after: (ctx) => ctx.emit({ type: 'healed', n: ctx.rng.int(30) }),
        },
      );
      return g;
    };
    const automatic = hit(setup(true));
    const manual = setup(false);
    const asked = hit(manual);
    const next = applyAction(manual, asked.state, answer(asked.state, '5'), null);
    const settled = applyAction(manual, next.state, answer(next.state, '3'), null);
    expect(automatic.state.prompt).toBeNull();
    expect(automatic.state).toEqual(settled.state);
    expect(hashValue(automatic.state)).toBe(hashValue(settled.state));
    expect(automatic.state.timing?.next).toBe(settled.state.timing?.next);
    expect(automatic.state.rng).toEqual(settled.state.rng);
    expect(automatic.events).toEqual([...asked.events, ...next.events, ...settled.events]);
  });

  it('matches a brute-force model for seeded arithmetic groups of two to four', () => {
    const ops: readonly Op[] = ['add', 'multiply', 'set', 'none'];
    const rng = seedRng('k591');
    for (let i = 0; i < 100; i += 1) {
      const size = 2 + randomInt(rng, 3);
      const effects = Array.from({ length: size }, (): Effect => ({
        op: ops[randomInt(rng, ops.length)] ?? 'none',
        n: randomInt(rng, 7) - 3,
        target: randomInt(rng, 2) === 0 ? 'hp' : 'other',
      }));
      const outcomes = new Set<string>();
      const applyAll = (remaining: readonly Effect[], hp: number, other: number): void => {
        if (remaining.length === 0) outcomes.add(JSON.stringify([hp, other]));
        remaining.forEach((effect, index) => {
          const value = effect.target === 'hp' ? hp : other;
          const n = effect.n ?? 0;
          const next = { add: value + n, multiply: value * n, set: n, none: value }[effect.op];
          const rest = remaining.filter((_, j) => j !== index);
          if (effect.target === 'hp') applyAll(rest, next, other);
          else applyAll(rest, hp, next);
        });
      };
      applyAll(effects, 7, 0);
      expect(promptKind(effects) === 'timing.order', JSON.stringify(effects)).toBe(outcomes.size > 1);
    }
  });
});
