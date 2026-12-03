import {
  cardsIn,
  draw,
  locate,
  moveCard,
  place,
  type Zoned,
} from "../card-zones/index.ts";
import {
  draftOf,
  EngineBugError,
  type Ctx,
  type GameTypes,
  type HandlerTable,
  type KernelTask,
} from "../engine-core/kernel.ts";
import { would } from "../engine-core/timed.ts";

type RowGame = GameTypes & { readonly state: Zoned };

export interface CardMarks {
  readonly class?: string;
  readonly tags?: readonly string[];
  readonly icons?: readonly string[];
}

export type RowRule =
  | {
      readonly field: "tags" | "icons";
      readonly value: string;
      readonly atLeast: number;
      readonly atMost?: number;
      readonly class?: string;
    }
  | { readonly all: readonly RowRule[] }
  | { readonly any: readonly RowRule[] }
  | { readonly predicate: string };

export interface Addition {
  readonly row: string;
  readonly card: string;
  readonly from?: string;
}

export interface RowConfig<G extends RowGame> {
  readonly cards: (state: G["state"], id: string) => CardMarks;
  readonly relatedRows?: (state: G["state"], row: string) => readonly string[];
  readonly rules: readonly { readonly id: string; readonly when: RowRule }[];
  readonly predicates?: Readonly<
    Record<
      string,
      (
        state: G["state"],
        addition: Addition,
        cards: readonly string[],
      ) => boolean
    >
  >;
  readonly window?: (ctx: Ctx<G>, addition: Addition) => string | undefined;
  readonly checked: (
    ctx: Ctx<G>,
    addition: Addition,
    held: readonly string[],
  ) => void;
}

type Source = { readonly card: string } | { readonly from: string };
type AddTask = KernelTask & {
  readonly row: string;
  readonly source: Source;
  readonly size?: number;
};
type CheckTask = KernelTask & {
  readonly addition: Addition;
  readonly refill?: AddTask;
};

const ADD = "discard-row.add";
const CHECK = "discard-row.check";

function add<G extends RowGame>(
  ctx: Ctx<G>,
  config: RowConfig<G>,
  task: AddTask,
): void {
  const { row, source, size } = task;
  if (size !== undefined && cardsIn(ctx.s, row).length >= size) return;
  const state = draftOf(ctx);
  let card: string | undefined;
  if ("from" in source) {
    if (row === source.from)
      throw new EngineBugError("discard-row: draw source is the row");
    [card] = draw(state, source.from, row);
  } else {
    card = source.card;
    const location = locate(state, card);
    if (location?.zone === row) return;
    if (location) moveCard(state, card, row, "bottom");
    else place(state, card, row, "bottom");
  }
  if (card === undefined) return;
  const addition: Addition = {
    row,
    card,
    ...("from" in source ? { from: source.from } : {}),
  };
  const check: CheckTask = {
    kind: CHECK,
    addition,
    ...(size === undefined ? {} : { refill: task }),
  };
  ctx.then(check);
  const kind = config.window?.(ctx, addition);
  if (kind !== undefined)
    would(ctx, [{ kind, keys: { source: row, target: card } }], {
      order: ["before"],
    });
}

export function addRowCard(row: string, source: Source): AddTask {
  return { kind: ADD, row, source };
}

export function refillRow(row: string, from: string, size = 0): AddTask {
  if (!Number.isSafeInteger(size) || size < 0)
    throw new EngineBugError(
      "discard-row: refill size must be a nonnegative integer",
    );
  return { kind: ADD, row, source: { from }, size };
}

export function clearRow(
  state: Zoned,
  rows: readonly string[],
  to: string,
): string[] {
  cardsIn(state, to);
  if (rows.includes(to))
    throw new EngineBugError(
      "discard-row: clear destination is a row being cleared",
    );
  const cards = [...new Set(rows)].flatMap((row) => cardsIn(state, row));
  for (const card of cards) moveCard(state, card, to);
  return cards;
}

export function rowHandlers<G extends RowGame>(
  config: RowConfig<G>,
): HandlerTable<G> {
  return {
    [ADD]: (ctx, task) => add(ctx, config, task as AddTask),
    [CHECK]: (ctx, task) => {
      const { addition, refill } = task as CheckTask;
      const { row } = addition;
      const rows = new Set([row, ...(config.relatedRows?.(ctx.s, row) ?? [])]);
      const ids = [...rows].flatMap((name) => cardsIn(ctx.s, name));
      const marks = ids.map((id) => config.cards(ctx.s, id));
      const holds = (rule: RowRule): boolean => {
        if ("all" in rule) return rule.all.every(holds);
        if ("any" in rule) return rule.any.some(holds);
        if ("predicate" in rule) {
          const predicates = config.predicates;
          const predicate =
            predicates && Object.hasOwn(predicates, rule.predicate)
              ? predicates[rule.predicate]
              : undefined;
          if (!predicate) {
            throw new EngineBugError(
              `discard-row: unknown predicate "${rule.predicate}"`,
            );
          }
          return predicate(ctx.s, addition, ids);
        }
        const count = marks.reduce((total, card) => {
          if (rule.class !== undefined && card.class !== rule.class)
            return total;
          return (
            total +
            (card[rule.field]?.filter((value) => value === rule.value).length ??
              0)
          );
        }, 0);
        return (
          count >= rule.atLeast &&
          (rule.atMost === undefined || count <= rule.atMost)
        );
      };
      const held = config.rules
        .filter(({ when }) => holds(when))
        .map(({ id }) => id);
      if (refill && held.length === 0) ctx.then(refill);
      config.checked(ctx, addition, held);
    },
  };
}
