import { cardsIn, locate, moveCard, type Zoned } from "../card-zones/index.ts";
import { EngineBugError, type KernelOption } from "../engine-core/kernel.ts";

export interface ExtraPayer {
  readonly id: string;
  readonly icons: readonly string[];
  readonly whole?: boolean;
}

export interface PayerUse {
  readonly id: string;
  readonly icons: readonly string[];
}

export interface PaymentOption extends KernelOption {
  readonly enabled: true;
  readonly payers: readonly PayerUse[];
}

export interface PaymentSpec {
  readonly rows: readonly string[];
  readonly second?: { readonly zone: string; readonly max: number };
  readonly discard: string;
  readonly icons: (card: string, zone: string) => readonly string[];
  readonly target?: string;
  readonly neverPays?: readonly string[];
  readonly extras?: readonly ExtraPayer[];
  readonly canSpend?: (extras: readonly PayerUse[]) => boolean;
  readonly spend?: (extra: PayerUse) => void;
}

interface Payer extends ExtraPayer {
  readonly max: number;
  readonly extra?: true;
}

function sources(state: Zoned, spec: PaymentSpec): Payer[] {
  const rows = [...new Set(spec.rows)];
  if (
    spec.second &&
    (!Number.isSafeInteger(spec.second.max) ||
      spec.second.max < 0 ||
      rows.includes(spec.second.zone))
  ) {
    throw new EngineBugError("discard-row: invalid second zone or icon limit");
  }
  if (spec.second) rows.push(spec.second.zone);
  if (rows.includes(spec.discard))
    throw new EngineBugError(
      "discard-row: discard destination is a payer zone",
    );
  const cards = rows.flatMap((zone) =>
    cardsIn(state, zone).map((id): Payer => ({
      id,
      icons: spec.icons(id, zone),
      max: zone === spec.second?.zone ? spec.second.max : 1,
    })),
  );
  const extras = (spec.extras ?? []).map((extra): Payer => ({
    ...extra,
    max: 1,
    extra: true,
  }));
  const payers = [...cards, ...extras];
  if (
    new Set(payers.map(({ id }) => id)).size !== payers.length ||
    extras.some(({ id }) => locate(state, id))
  ) {
    throw new EngineBugError("discard-row: payer ids must be distinct");
  }
  return payers
    .filter(
      ({ id, max, extra }) =>
        id !== spec.target && max > 0 && (!extra || spec.spend !== undefined),
    )
    .sort((a, b) => (a.id < b.id ? -1 : Number(a.id > b.id)));
}

export function payments(
  state: Zoned,
  cost: readonly string[],
  spec: PaymentSpec,
): PaymentOption[] {
  const blocked = new Set(spec.neverPays);
  if (cost.some((icon) => blocked.has(icon))) return [];
  const due = [...cost].sort();
  const left = new Map<string, number>();
  for (const icon of due) left.set(icon, (left.get(icon) ?? 0) + 1);
  const payers = sources(state, spec).map((payer) => ({
    ...payer,
    icons: payer.icons.filter((icon) => left.has(icon)).sort(),
  }));
  const room = (p: (typeof payers)[number], icon?: string) =>
    p.whole ? 0 : Math.min(p.max, icon === undefined ? p.icons.length : p.icons.filter((i) => i === icon).length);
  const wholeFits = left.size === 1 && payers.some((p) => p.whole && p.icons.length > 0);
  if (
    !wholeFits &&
    (payers.reduce((n, p) => n + room(p), 0) < due.length ||
      [...left].some(([icon, need]) => payers.reduce((n, p) => n + room(p, icon), 0) < need))
  )
    return [];
  const capacity = new Map<string, number[]>();
  for (const icon of left.keys()) {
    const suffix: number[] = [];
    suffix[payers.length] = 0;
    for (let i = payers.length - 1; i >= 0; i--) {
      const payer = payers[i]!;
      const count = payer.whole
        ? 0
        : Math.min(
            payer.max,
            payer.icons.filter((offer) => offer === icon).length,
          );
      suffix[i] = suffix[i + 1]! + count;
    }
    capacity.set(icon, suffix);
  }
  const whole =
    left.size === 1 &&
    payers.some((payer) => payer.whole && payer.icons.length > 0);
  const result = new Map<string, PaymentOption>();
  const uses: PayerUse[] = [];
  const extras: PayerUse[] = [];

  function record(): void {
    const key = JSON.stringify(uses.map(({ id }) => id));
    if (
      result.has(key) ||
      (extras.length > 0 && spec.canSpend?.(extras) === false)
    )
      return;
    result.set(key, {
      id: JSON.stringify(uses),
      enabled: true,
      payers: [...uses],
    });
  }

  function cover(start: number, remaining: number): void {
    if (remaining === 0) {
      record();
      return;
    }
    if (start > 0 || !whole) {
      for (const [icon, need] of left) {
        if (need > capacity.get(icon)![start]!) return;
      }
    }
    for (let index = start; index < payers.length; index++) {
      const payer = payers[index]!;
      const assign = (icons: readonly string[]): void => {
        const entry = { id: payer.id, icons };
        uses.push(entry);
        if (payer.extra) extras.push(entry);
        cover(index + 1, remaining - icons.length);
        if (payer.extra) extras.pop();
        uses.pop();
      };
      if (payer.whole) {
        if (uses.length === 0 && left.size === 1 && payer.icons.length > 0)
          assign(due);
        continue;
      }
      const chosen: string[] = [];
      const choose = (from: number): void => {
        for (let i = from; i < payer.icons.length; i++) {
          const icon = payer.icons[i]!;
          const need = left.get(icon)!;
          if (need === 0 || (i > from && icon === payer.icons[i - 1])) continue;
          chosen.push(icon);
          left.set(icon, need - 1);
          assign([...chosen]);
          if (chosen.length < Math.min(payer.max, remaining)) choose(i + 1);
          left.set(icon, need);
          chosen.pop();
        }
      };
      choose(0);
    }
  }

  cover(0, due.length);
  return [...result.values()];
}

export function pay(
  state: Zoned,
  cost: readonly string[],
  spec: PaymentSpec,
  id: string,
): boolean {
  const option = payments(state, cost, spec).find((choice) => choice.id === id);
  if (!option) return false;
  const extras = new Set(spec.extras?.map((extra) => extra.id));
  const cards = option.payers.filter((payer) => !extras.has(payer.id));
  const spends = option.payers.filter((payer) => extras.has(payer.id));
  const spend = spec.spend;
  if (spends.length > 0 && spend === undefined) return false;
  if (cards.length > 0) {
    cardsIn(state, spec.discard);
    for (const card of cards) moveCard(state, card.id, spec.discard);
  }
  spends.forEach((payer) => spend?.(payer));
  return true;
}
