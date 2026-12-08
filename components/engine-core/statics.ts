// K596: static abilities and restrictions read from card data by zone, never stored: an entry counts while its card is
// in effect for a seat (the game's test), its requirement holds and its `when` holds, and the game's `blanked` does not
// list its card. Ported in idea from a game's passives in effect per seat (derived from state, a restriction icon that
// wraps a passive, no grant feeding another) and another game's installed-ability reader (component.json sources).
import { active, type ContinuousEffect, type EffectsConfig } from './durations.ts';
import { EngineBugError } from './errors.ts';
import type { NumberModifier } from './numbers.ts';
import type { TimingState } from './timing.ts';

type Timed = { readonly timing?: TimingState };

export interface StaticEntry<P = unknown, R = unknown> {
  readonly kind: string;
  readonly value: number | string;
  /** A key in the game's `EffectsConfig.conditions`: the entry counts only while it holds. */
  readonly when?: string;
  /** The game's requirement: the entry counts only while `StaticTable.meets` says the seat meets it. */
  readonly requires?: R;
  /** The game's own data (the step from its card), handed back as it is. */
  readonly payload?: P;
}
export interface StaticTable<S, P = unknown, R = unknown> {
  /** Every seat, in the order an all-seats read lists them. */
  readonly seats: (s: S) => readonly string[];
  /** The cards in effect for a seat now, each once, in a stable order (the game decides which zones count, and any other test). */
  readonly inEffect: (s: S, seat: string) => readonly string[];
  /** A card's static entries, from its own data. */
  readonly entries: (s: S, card: string) => readonly StaticEntry<P, R>[];
  /** Whether the seat meets an entry's requirement; needed once an entry has `requires`. */
  readonly meets?: (s: S, seat: string, requires: R, card: string) => boolean;
  /** Whether a static (a grant) applies to an object (a unit, a card); needed by `staticsOn`. It reads printed data, never statics. */
  readonly selects?: (s: S, e: StaticEffect<P>, object: string) => boolean;
}
/** A static entry in effect, shaped as a lasting effect: `source` the card, `target` the seat. */
export interface StaticEffect<P = unknown> extends ContinuousEffect {
  readonly target: string;
  readonly seat: string;
  readonly card: string;
  /** The entry's place in the card's list. */
  readonly index: number;
  /** `seat|card|index`: what tells two statics apart (`id` is a hash of it, stable but not unique). */
  readonly key: string;
  readonly payload?: P;
}

let reading: string | null = null;
const hash = (k: string): number => {
  let h = 0x811c9dc5;
  for (let i = 0; i < k.length; i++) h = Math.imul(h ^ k.charCodeAt(i), 0x01000193);
  return -1 - (h >>> 0);
};

/** Every static in effect for `seat` (every seat when undefined), of `kind` (all when undefined): seat, card, entry order. */
export function staticsOf<S extends Timed, P, R>(s: S, table: StaticTable<S, P, R>, seat?: string, kind?: string, cfg: EffectsConfig<S> = {}): StaticEffect<P>[] {
  const what = kind ?? 'any kind';
  if (reading !== null) throw new EngineBugError(`statics: a callback read statics (${what}) while statics (${reading}) were being read: no static feeds another`);
  reading = what;
  try {
    const blanked = cfg.blanked?.(s) ?? [];
    const out: StaticEffect<P>[] = [];
    for (const st of seat === undefined ? table.seats(s) : [seat]) {
      for (const card of table.inEffect(s, st)) {
        table.entries(s, card).forEach((en, index) => {
          if (kind !== undefined && en.kind !== kind) return;
          if (en.requires !== undefined) {
            if (table.meets === undefined) throw new EngineBugError(`statics: "${en.kind}" of ${card} has a requirement and the table has no meets`);
            if (!table.meets(s, st, en.requires, card)) return;
          }
          const key = `${st}|${card}|${String(index)}`;
          const e: StaticEffect<P> = { id: hash(key), kind: en.kind, source: card, target: st, value: en.value, duration: { while: 'sourceInPlay' }, seat: st, card, index, key, ...(en.when === undefined ? {} : { when: en.when }), ...(en.payload === undefined ? {} : { payload: en.payload }) };
          if (active(s, e, cfg, blanked)) out.push(e);
        });
      }
    }
    return out;
  } finally {
    reading = null;
  }
}
/** Whether a static of `kind` is in effect for the seat (a rule a card switches on, a "cannot"). */
export const hasStatic = <S extends Timed, P, R>(s: S, table: StaticTable<S, P, R>, seat: string, kind: string, cfg: EffectsConfig<S> = {}): boolean =>
  staticsOf(s, table, seat, kind, cfg).length > 0;
/** The statics of `kind` for the seat (every seat when undefined) as modifiers for `numberParts`, mapped as `effectModifiers` maps. */
export function staticModifiers<S extends Timed, P, R>(
  s: S,
  table: StaticTable<S, P, R>,
  seat: string | undefined,
  map: (e: StaticEffect<P>) => NumberModifier | readonly NumberModifier[] | undefined,
  kind?: string,
  cfg: EffectsConfig<S> = {},
): NumberModifier[] {
  const list = staticsOf(s, table, seat, kind, cfg);
  reading = `${kind ?? 'any kind'} map`;
  try {
    return list.flatMap((e) => map(e) ?? []);
  } finally {
    reading = null;
  }
}
/** The statics of `kind` (every kind when undefined) of every seat whose `selects` holds for `object` (a grant to a unit); the selector runs under the same guard. */
export function staticsOn<S extends Timed, P, R>(s: S, table: StaticTable<S, P, R>, object: string, kind?: string, cfg: EffectsConfig<S> = {}): StaticEffect<P>[] {
  const list = staticsOf(s, table, undefined, kind, cfg);
  const selects = table.selects;
  if (selects === undefined) {
    if (list.length === 0) return list;
    throw new EngineBugError(`statics: staticsOn of "${kind ?? 'any kind'}" needs the table's selects`);
  }
  reading = `${kind ?? 'any kind'} selector`;
  try {
    return list.filter((e) => selects(s, e, object));
  } finally {
    reading = null;
  }
}
