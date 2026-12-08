// K596: static abilities and restrictions read from card data by zone on a fake game: cards on a seat's table count
// while "installed" (the game's own test), cards in hand never; restates a game's passives in effect per seat (a
// restriction icon wrapping a passive, no grant feeding another) and another game's installed-ability reader.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { addEffect, bar, blocked, canonicalJson, effectModifiers, EngineBugError, numberParts, randomInt, seedRng, type ContinuousEffect, type EffectsConfig, type KernelOption, type NumberModifier, type NumberOrder, type TimingState } from './index.ts';
import { hasStatic, staticModifiers, staticsOf, staticsOn, type StaticEffect, type StaticEntry, type StaticTable } from './timed.ts';
import { startTimed, timedGame } from './fake/timed.ts';

type Step = { readonly clause?: string; readonly op?: 'set' | 'add'; readonly selector?: string };
type Req = { readonly power: number };
type S = {
  readonly seats: readonly string[];
  readonly zones: Readonly<Record<string, readonly string[]>>;
  readonly installed: readonly string[];
  readonly power: Readonly<Record<string, number>>;
  readonly blank: readonly string[];
  readonly night: boolean;
  readonly timing?: TimingState;
};
const CARDS: Readonly<Record<string, readonly StaticEntry<Step, Req>[]>> = {
  eng: [{ kind: 'handSize', value: 2 }],
  ban: [{ kind: 'cannotAttack', value: 1 }],
  req: [{ kind: 'handSize', value: 2, requires: { power: 3 } }],
  lock: [{ kind: 'cannotAttack', value: 1, requires: { power: 3 } }],
  owl: [{ kind: 'handSize', value: 1, when: 'night' }],
  lift: [{ kind: 'skipCost', value: 'lift', payload: { clause: 'c1' } }, { kind: 'handSize', value: 1 }],
  dock: [{ kind: 'skipCost', value: 'dock', payload: { clause: 'c2' }, when: 'firstClause' }],
  set7: [{ kind: 'handSize', value: 7, payload: { op: 'set' } }],
  gPilot: [{ kind: 'grant', value: 'pilot', payload: { selector: 'officer' } }],
  gOfficer: [{ kind: 'grant', value: 'officer', payload: { selector: 'crew' } }],
};
const design = (card: string): string => card.split('@')[0] ?? card;
const TABLE: StaticTable<S, Step, Req> = {
  seats: (s) => s.seats,
  inEffect: (s, seat) => (s.zones[`table:${seat}`] ?? []).filter((c) => s.installed.includes(c)),
  entries: (_s, card) => CARDS[design(card)] ?? [],
  meets: (s, seat, r) => (s.power[seat] ?? 0) >= r.power,
};
const CFG: EffectsConfig<S> = {
  conditions: { night: (s) => s.night, firstClause: (_s, e) => (e.payload as Step | undefined)?.clause === 'c1' },
  blanked: (s) => s.blank,
};
const state = (table: readonly string[], more: Partial<S> = {}): S => ({
  seats: ['p1', 'p2'], zones: { 'table:p1': table, 'hand:p1': [] }, installed: table, power: {}, blank: [], night: false, ...more,
});
const ORDER: NumberOrder = { steps: ['set', 'add'] };
const toMod = (e: ContinuousEffect): NumberModifier | undefined =>
  typeof e.value === 'number' ? { source: e.source, op: (e.payload as Step | undefined)?.op ?? 'add', amount: e.value, ref: (e as StaticEffect).key ?? e.id } : undefined;
const handSize = (s: S, seat = 'p1'): number => numberParts(5, staticModifiers(s, TABLE, seat, toMod, 'handSize', CFG), ORDER).value;

// recipe:start
const canAttack = (s: S, seat: string): boolean => !hasStatic(s, TABLE, seat, 'cannotAttack', CFG); // a "cannot" as card data
const attack = (s: S, seat: string): KernelOption => (canAttack(s, seat) ? { id: 'attack', enabled: true } : bar('attack', 'cannotAttack')); // the game's bar, with its reason code
const size = (s: S, seat: string): number =>
  numberParts(5, [...staticModifiers(s, TABLE, seat, toMod, 'handSize', CFG), ...effectModifiers(s, toMod, 'handSize', undefined, CFG)], ORDER).value;
// recipe:end

describe('K596 statics', () => {
  it('K596 cards in two zones: the table card counts, the hand card does not', () => {
    const s = state(['eng@1'], { zones: { 'table:p1': ['eng@1'], 'hand:p1': ['eng@2'] }, installed: ['eng@1', 'eng@2'] });
    expect(staticsOf(s, TABLE, 'p1', undefined, CFG).map((e) => e.card)).toEqual(['eng@1']);
    expect(handSize(s)).toBe(7);
    expect(staticsOf(s, TABLE, 'p2', undefined, CFG)).toEqual([]);
  });

  it('K596 a numeric static and a rule switch: the number leaves as a NumberModifier, the switch through hasStatic', () => {
    const s = state(['eng@1', 'ban@1']);
    expect(staticModifiers(s, TABLE, 'p1', toMod, 'handSize', CFG)).toEqual([{ source: 'eng@1', op: 'add', amount: 2, ref: 'p1|eng@1|0' }]);
    expect(numberParts(5, staticModifiers(s, TABLE, 'p1', toMod, 'handSize', CFG), ORDER).parts).toEqual([{ source: 'eng@1', op: 'add', amount: 2, applied: 2, ref: 'p1|eng@1|0' }]);
    expect([attack(s, 'p1'), attack(state(['eng@1']), 'p1')]).toEqual([{ id: 'attack', enabled: false, reason: 'cannotAttack' }, { id: 'attack', enabled: true }]);
    expect(blocked({ options: [attack(s, 'p1')] })).toEqual([{ id: 'attack', reason: 'cannotAttack', why: undefined, missing: undefined }]);
    expect([hasStatic(s, TABLE, 'p1', 'cannotAttack', CFG), hasStatic(s, TABLE, 'p2', 'cannotAttack', CFG)]).toEqual([true, false]);
  });

  it('K596 the record: ContinuousEffect-shaped, card as source, seat as target, while sourceInPlay, a stable id and key', () => {
    const [e] = staticsOf(state(['eng@1']), TABLE, 'p1', undefined, CFG);
    expect(e).toEqual({ id: e?.id, kind: 'handSize', source: 'eng@1', target: 'p1', value: 2, duration: { while: 'sourceInPlay' }, seat: 'p1', card: 'eng@1', index: 0, key: 'p1|eng@1|0' });
    expect(e?.id).toBeLessThan(0);
    expect(staticsOf(state(['ban@1', 'eng@1']), TABLE, 'p1', undefined, CFG)[1]?.id).toBe(e?.id);
  });

  it.each([0, 2, 3, 5])('K596 an entry wrapped in a requirement counts only while its seat meets it (a restriction icon, power %s)', (power) => {
    const s = state(['req@1', 'lock@1'], { power: { p1: power } });
    expect(handSize(s)).toBe(power >= 3 ? 7 : 5);
    expect(canAttack(s, 'p1')).toBe(power < 3);
  });

  it('K596 a requirement with no meets in the table is an EngineBugError', () => {
    const { meets: _m, ...bare } = TABLE;
    expect(() => staticsOf(state(['req@1']), bare, 'p1', undefined, CFG)).toThrow(EngineBugError);
  });

  it('K596 a when condition from the EffectsConfig table: counts only while it holds; a condition reads the payload', () => {
    expect([handSize(state(['owl@1'])), handSize(state(['owl@1'], { night: true }))]).toEqual([5, 6]);
    expect(staticsOf(state(['lift@1', 'dock@1']), TABLE, 'p1', 'skipCost', CFG).map((e) => e.value)).toEqual(['lift']);
    expect(() => staticsOf(state(['owl@1']), TABLE, 'p1', undefined, {})).toThrow('no condition "night"');
  });

  it('K596 a blanked source counts for nothing', () => {
    expect(handSize(state(['eng@1', 'lift@1'], { blank: ['eng@1'] }))).toBe(6);
    expect(staticsOf(state(['eng@1'], { blank: ['eng@1'] }), TABLE, undefined, undefined, CFG)).toEqual([]);
  });

  it('K596 a card moves in and out of effect with no other call; nothing is stored', () => {
    const s0 = state([]);
    const s1 = { ...s0, zones: { ...s0.zones, 'table:p1': ['eng@1'] }, installed: ['eng@1'] };
    const before = canonicalJson(s1);
    const sizes = [handSize(s0), handSize(s1), handSize({ ...s1, zones: { 'table:p1': [] } })];
    expect(sizes).toEqual([5, 7, 5]);
    expect(canonicalJson(s1)).toBe(before);
    expect('timing' in s1).toBe(false);
  });

  it('K596 a numeric static and a lasting effect of one kind reach numberParts together: statics first, lasting effects after', () => {
    const timing = startTimed(timedGame({}, { turn: (ctx) => { addEffect(ctx, { kind: 'handSize', source: 'spell', value: 3, payload: { op: 'set' }, duration: { until: 'endOfTurn' } }); } })).timing;
    if (timing === undefined) throw new Error('no timing');
    const s = state(['set7@1', 'lift@1'], { timing });
    const r = numberParts(5, [...staticModifiers(s, TABLE, 'p1', toMod, 'handSize', CFG), ...effectModifiers(s, toMod, 'handSize', undefined, CFG)], ORDER);
    expect(r.parts.map((p) => [p.source, p.applied])).toEqual([['spell', -2], ['lift@1', 1]]); // setters 'last': the lasting effect's set wins
    expect([r.value, size(s, 'p1')]).toEqual([4, 4]);
    const hidden = { ...s, blank: ['spell', 'set7@1'] }; // one EffectsConfig hides both
    expect(size(hidden, 'p1')).toBe(6);
  });

  it('K596 a read from inside a callback throws an EngineBugError naming the kind, and the next read works', () => {
    const peek: EffectsConfig<S> = { ...CFG, conditions: { ...CFG.conditions, night: (s) => hasStatic(s, TABLE, 'p1', 'cannotAttack', CFG) } };
    expect(() => staticsOf(state(['owl@1']), TABLE, 'p1', 'handSize', peek)).toThrow(/cannotAttack.*handSize/);
    expect(() => staticsOf(state(['owl@1']), TABLE, 'p1', undefined, peek)).toThrow(EngineBugError);
    const inner: StaticTable<S, Step, Req> = { ...TABLE, inEffect: (s, seat) => (hasStatic(s, TABLE, seat, 'cannotAttack') ? [] : TABLE.inEffect(s, seat)) };
    expect(() => staticsOf(state(['eng@1']), inner, 'p1', undefined, CFG)).toThrow(EngineBugError);
    const req: StaticTable<S, Step, Req> = { ...TABLE, meets: (s, seat) => staticsOf(s, TABLE, seat).length > 0 };
    expect(() => staticsOf(state(['req@1']), req, 'p1', undefined, CFG)).toThrow(EngineBugError);
    expect(() => staticsOf(state(['eng@1']), TABLE, 'p1', undefined, { blanked: (s) => staticsOf(s, TABLE).map((e) => e.card) })).toThrow(EngineBugError);
    expect(() => staticModifiers(state(['eng@1']), TABLE, 'p1', (e) => (hasStatic(state([]), TABLE, 'p1', 'cannotAttack') ? undefined : toMod(e)), 'handSize', CFG)).toThrow(/cannotAttack.*handSize map/);
    expect(handSize(state(['eng@1']))).toBe(7);
  });

  it('K596 (a game\'s grants) the part runs a grant\'s selector on printed traits: a grant does not see another grant', () => {
    const printed: Readonly<Record<string, readonly string[]>> = { u1: ['crew'] };
    const grants: StaticTable<S, Step, Req> = { ...TABLE, selects: (_s, e, unit) => (printed[unit] ?? []).includes(e.payload?.selector ?? '') };
    const traits = (s: S, unit: string): string[] => [...(printed[unit] ?? []), ...staticsOn(s, grants, unit, 'grant', CFG).map((e) => String(e.value))];
    expect(traits(state(['gPilot@1', 'gOfficer@1']), 'u1')).toEqual(['crew', 'officer']); // no pilot: officer came from a grant
    expect(staticsOn(state(['gPilot@1', 'gOfficer@1'], { blank: ['gOfficer@1'] }), grants, 'u1', 'grant', CFG)).toEqual([]);
    const { selects: _x, ...bare } = grants;
    expect(() => staticsOn(state(['gPilot@1']), bare, 'u1', 'grant', CFG)).toThrow(EngineBugError);
  });

  it('K596 a grant\'s selector that reads statics throws an EngineBugError instead of recursing', () => {
    const feeds: StaticTable<S, Step, Req> = { ...TABLE, selects: (s, e, unit) => staticsOn(s, feeds, unit, 'grant', CFG).some((g) => g.value === e.payload?.selector) };
    expect(() => staticsOn(state(['gPilot@1', 'gOfficer@1']), feeds, 'u1', 'grant', CFG)).toThrow(EngineBugError);
    const peeks: StaticTable<S, Step, Req> = { ...TABLE, selects: (s) => hasStatic(s, TABLE, 'p1', 'cannotAttack', CFG) };
    expect(() => staticsOn(state(['gPilot@1']), peeks, 'u1', 'grant', CFG)).toThrow(/cannotAttack.*grant selector/);
    expect(handSize(state(['eng@1']))).toBe(7);
  });

  it('K596 (a game\'s installed abilities) a card in the zone but not installed gives nothing; an installed one comes back with its payload', () => {
    const s = state(['lift@1'], { installed: [] });
    expect(staticsOf(s, TABLE, 'p1', 'skipCost', CFG)).toEqual([]);
    const on = staticsOf({ ...s, installed: ['lift@1'] }, TABLE, 'p1', 'skipCost', CFG);
    expect(on.map((e) => [e.card, e.payload])).toEqual([['lift@1', { clause: 'c1' }]]);
  });

  it('K596 comparison: on seeded random states the part equals a naive walk of every card\'s data', () => {
    const rng = seedRng('k596');
    const designs = Object.keys(CARDS);
    for (let round = 0; round < 300; round++) {
      const pick = (n: number): string[] => Array.from({ length: randomInt(rng, n) }, (_, i) => `${designs[randomInt(rng, designs.length)] ?? ''}@${String(round)}-${String(i)}`);
      const zones: Record<string, string[]> = {};
      for (const seat of ['p1', 'p2']) { zones[`table:${seat}`] = pick(5); zones[`hand:${seat}`] = pick(3); }
      const all = Object.values(zones).flat();
      const s: S = {
        seats: ['p1', 'p2'], zones,
        installed: all.filter(() => randomInt(rng, 3) > 0), blank: all.filter(() => randomInt(rng, 5) === 0),
        power: { p1: randomInt(rng, 6), p2: randomInt(rng, 6) }, night: randomInt(rng, 2) === 0,
      };
      const naive: string[] = [];
      for (const seat of s.seats) for (const card of s.zones[`table:${seat}`] ?? []) {
        if (!s.installed.includes(card) || s.blank.includes(card)) continue;
        (CARDS[card.split('@')[0] ?? ''] ?? []).forEach((en, i) => {
          if (en.requires !== undefined && (s.power[seat] ?? 0) < en.requires.power) return;
          if (en.when === 'night' && !s.night) return;
          if (en.when === 'firstClause' && en.payload?.clause !== 'c1') return;
          naive.push(`${seat}|${card}|${String(i)}:${en.kind}=${String(en.value)}`);
        });
      }
      expect(staticsOf(s, TABLE, undefined, undefined, CFG).map((e) => `${e.key}:${e.kind}=${String(e.value)}`)).toEqual(naive);
      for (const seat of s.seats) {
        expect(staticsOf(s, TABLE, seat, 'handSize', CFG).map((e) => e.key)).toEqual(naive.filter((n) => n.startsWith(`${seat}|`) && n.includes(':handSize=')).map((n) => n.split(':')[0]));
        expect(hasStatic(s, TABLE, seat, 'cannotAttack', CFG)).toBe(naive.some((n) => n.startsWith(`${seat}|`) && n.includes(':cannotAttack=')));
      }
    }
  });

  it('K596 the README recipe is the code this file runs, line for line', () => {
    const src = readFileSync(fileURLToPath(import.meta.url), 'utf8').replaceAll('\r', '');
    const block = /\/\/ recipe:start\n([\s\S]*?)\n\/\/ recipe:end/.exec(src)?.[1]?.split('\n').map((l) => l.trim());
    const doc = readFileSync(new URL('README.md', import.meta.url), 'utf8').replaceAll('\r', '');
    const at = /## Statics \(K596\)[\s\S]*?```ts\n([\s\S]*?)```/.exec(doc)?.[1]?.trim().split('\n').map((l) => l.trim());
    expect(block).toHaveLength(4);
    expect(at).toEqual(block);
  });
});
