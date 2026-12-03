import { readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import {
  cardsIn,
  moveCard,
  newZones,
  seatZone,
  type Zoned,
} from "../card-zones/index.ts";
import {
  applyAction,
  createGame,
  draftOf,
  own,
  randomInt,
  seedRng,
  timingHandlers,
  type Draft,
  type GameRules,
  type GameTypes,
} from "../engine-core/index.ts";
import {
  addRowCard,
  clearRow,
  pay,
  payments,
  refillRow,
  rowHandlers,
  type PaymentSpec,
  type RowConfig,
} from "./index.ts";

const row = seatZone("row", "a");
const state = () => ({
  zones: newZones({
    [row]: { seen: "all", owner: "a", cards: ["a", "b"] },
    shared: { seen: "all", cards: ["c"] },
    reserve: { seen: "all", cards: ["d"] },
    discard: { seen: "all" },
  }),
});
const payment: PaymentSpec = {
  rows: [row, "shared"],
  second: { zone: "reserve", max: 2 },
  discard: "discard",
  icons: () => ["x", "x", "y"],
};

describe("payments", () => {
  it("rejects an impossible cost in under 500 ms", () => {
    const s = {
      zones: newZones({
        [row]: {
          seen: "all",
          cards: Array.from({ length: 42 }, (_, i) => String(i)),
        },
        discard: { seen: "all" },
      }),
    };
    const cost = [...Array<string>(9).fill("x"), "y"];
    const start = performance.now();
    expect(
      payments(s, cost, {
        rows: [row],
        discard: "discard",
        icons: () => ["x"],
      }),
    ).toEqual([]);
    expect(performance.now() - start).toBeLessThan(500);
  });

  it("rejects costs no payer set can reach, before any table or search", () => {
    const zoned = (n: number) => ({
      zones: newZones({
        [row]: { seen: "all", cards: Array.from({ length: n }, (_, i) => String(i)) },
        discard: { seen: "all" },
      }),
    });
    const start = performance.now();
    const huge = Array.from({ length: 6000 }, (_, i) => `d${i}`);
    expect(payments(zoned(6000), huge, { rows: [row], discard: "discard", icons: () => [] })).toEqual([]);
    const both = [...Array<string>(15).fill("x"), ...Array<string>(16).fill("y")];
    expect(payments(zoned(30), both, { rows: [row], discard: "discard", icons: () => ["x", "y"] })).toEqual([]);
    expect(performance.now() - start).toBeLessThan(500);
  });

  it("omits extra payments and rejects their ids without a spend callback", () => {
    const s = state();
    const spec: PaymentSpec = {
      ...payment,
      extras: [{ id: "e", icons: ["x"] }],
    };
    const option = payments(s, ["x"], { ...spec, spend: () => undefined }).find(
      ({ payers }) => payers[0]?.id === "e",
    )!;
    expect(pay(s, ["x"], spec, option.id)).toBe(false);
    expect(payments(s, ["x"], spec)).toEqual(payments(s, ["x"], payment));
  });

  it("matches an exhaustive subset and icon-choice oracle on seeded small inputs", () => {
    const rng = seedRng("discard-row");
    const roll = (max: number) => randomInt(rng, max);
    const icons = () =>
      Array.from({ length: roll(4) }, () => ["x", "y", "z"][roll(3)]!);
    for (let trial = 0; trial < 240; trial++) {
      const offers = Array.from({ length: 5 }, icons);
      const [extra] = offers.slice(4);
      const ids = ["a", "b", "c", "d", "e"];
      const cost = icons();
      const max = roll(4);
      const target = roll(2) === 0 ? "a" : "d";
      const blocked = roll(2) === 0 ? ["z"] : [];
      const whole = roll(2) === 0;
      const spec: PaymentSpec = {
        ...payment,
        second: { zone: "reserve", max },
        icons: (id) => offers[ids.indexOf(id)]!,
        target,
        neverPays: blocked,
        extras: [{ id: "e", icons: extra!, whole }],
        spend: () => undefined,
      };
      const expected = new Set<string>();
      for (let subset = 0; subset < 1 << ids.length; subset++) {
        const chosen = ids.filter((_, i) => subset & (1 << i));
        if (chosen.includes(target)) continue;
        let ways: string[][] = [[]];
        for (const id of chosen) {
          const offered = offers[ids.indexOf(id)]!;
          const choices: string[][] = [];
          for (let mask = 1; mask < 1 << offered.length; mask++) {
            const picked = offered.filter((_, i) => mask & (1 << i));
            if (
              picked.length > (id === "d" ? max : 1) ||
              picked.some((icon) => blocked.includes(icon))
            )
              continue;
            if (id === "e" && whole) {
              if (
                chosen.length === 1 &&
                cost.length &&
                cost.every((icon) => icon === picked[0])
              )
                choices.push(cost);
            } else choices.push(picked);
          }
          ways = ways.flatMap((way) =>
            choices.map((choice) => [...way, ...choice]),
          );
        }
        if (
          ways.some((way) => [...way].sort().join() === [...cost].sort().join())
        )
          expected.add(chosen.sort().join());
      }
      const actual = payments(state(), cost, spec);
      expect(
        new Set(
          actual.map((option) =>
            option.payers
              .map(({ id }) => id)
              .sort()
              .join(),
          ),
        ),
      ).toEqual(expected);
      expect(actual).toHaveLength(expected.size);
      expect(actual).toEqual(payments(state(), [...cost].reverse(), spec));
      for (const option of actual) {
        expect(option.enabled).toBe(true);
        expect(option.payers.flatMap(({ icons }) => icons).sort()).toEqual(
          [...cost].sort(),
        );
      }
    }
  });

  it("refuses self-payment, forbidden icons and stale answers without spending", () => {
    const s = state();
    const option = payments(s, ["x"], payment).find(
      (choice) => choice.payers[0]?.id === "a",
    )!;
    expect(option).toBeDefined();
    expect(pay(s, ["x"], { ...payment, target: "a" }, option.id)).toBe(false);
    expect(pay(s, ["x"], { ...payment, neverPays: ["x"] }, option.id)).toBe(
      false,
    );
    expect(cardsIn(s, row)).toEqual(["a", "b"]);
    expect(pay(s, ["x"], payment, option.id)).toBe(true);
    expect(cardsIn(s, "discard")).toEqual(["a"]);
    expect(pay(s, ["x"], payment, option.id)).toBe(false);
  });

  it("commits mixed card and extra payments and supports a whole-kind source", () => {
    const s = state();
    const spent: string[] = [];
    const spec: PaymentSpec = {
      ...payment,
      extras: [
        { id: "e", icons: ["z"] },
        { id: "f", icons: ["z"], whole: true },
      ],
      spend: ({ id }) => spent.push(id),
    };
    const whole = payments(s, ["z", "z"], spec);
    expect(whole.map(({ payers }) => payers)).toEqual([
      [{ id: "f", icons: ["z", "z"] }],
    ]);
    expect(pay(s, ["z", "z"], spec, whole[0]!.id)).toBe(true);
    expect(cardsIn(s, "discard")).toEqual([]);
    const mixed = payments(s, ["x", "x", "z"], spec).find(
      ({ payers }) => payers.length === 2,
    )!;
    expect(
      pay(s, ["x", "x", "z"], { ...spec, canSpend: () => false }, mixed.id),
    ).toBe(false);
    expect(cardsIn(s, "reserve")).toEqual(["d"]);
    expect(pay(s, ["x", "x", "z"], spec, mixed.id)).toBe(true);
    expect(cardsIn(s, "discard")).toEqual(["d"]);
    expect(spent).toEqual(["f", "e"]);
  });
});

interface Fake extends GameTypes {
  state: GameTypes["state"] & Zoned & { readonly checks: readonly string[][] };
  task: GameTypes["task"] & { readonly card?: string };
  content:
    "add" | "window" | "refill" | "cap" | "reset" | "queued" | "duplicate";
}

const config: RowConfig<Fake> = {
  relatedRows: () => ["shared"],
  cards: (_s, id) => ({
    class: id === "r" ? "other" : "unit",
    tags: ["t"],
    icons: id === "b" ? ["y", "y"] : ["x"],
  }),
  rules: [
    {
      id: "both",
      when: {
        all: [
          { field: "icons", value: "x", atLeast: 2, class: "unit" },
          { field: "icons", value: "y", atLeast: 2 },
        ],
      },
    },
    {
      id: "last",
      when: {
        any: [
          { predicate: "special" },
          { field: "tags", value: "t", atLeast: 5 },
        ],
      },
    },
  ],
  predicates: {
    special: (_s, { card }, cards) => card === "r" && cards.includes(card),
  },
  window: (ctx, { card }) =>
    ctx.content === "window" && card === "b" ? "offerResponse" : undefined,
  checked: (ctx, { row }, held) => {
    own(draftOf(ctx), "checks").push([...held]);
    if (ctx.content === "reset" && held.includes("both"))
      clearRow(draftOf(ctx), [row, "shared"], "discard");
  },
};

const game: GameRules<Fake> = {
  handlers: {
    ...rowHandlers(config),
    ...timingHandlers<Fake>({
      before: (ctx, occ) => {
        if (occ.kind === "offerResponse") {
          ctx.ask(
            {
              min: 1,
              max: 1,
              options: [
                { id: "remove", enabled: true },
                { id: "pass", enabled: true },
              ],
            },
            { kind: "respond", card: occ.keys.target! },
          );
        }
      },
      happen: () => undefined,
    }),
    respond: (ctx, task) => {
      if (task.answer?.[0] === "remove")
        moveCard(draftOf(ctx), task.card!, "discard");
    },
  },
  blank: () => ({
    zones: newZones({
      [row]: { seen: "all", owner: "a" },
      shared: { seen: "all", cards: ["seed"] },
      deck: { seen: "none", cards: ["a", "b", "r"] },
      discard: { seen: "all" },
    }) as Draft<Zoned["zones"]>,
    checks: [],
    stack: [],
    prompt: null,
    log: [],
    seq: 0,
    promptSeq: 0,
    result: null,
    rng: { a: 1, b: 2, c: 3, d: 4 },
  }),
  setup: (ctx) => {
    if (ctx.content === "refill") ctx.then(refillRow(row, "deck", 3));
    else if (ctx.content === "cap") ctx.then(refillRow(row, "deck", 1));
    else if (ctx.content === "queued") {
      ctx.then(
        addRowCard(row, { from: "deck" }),
        addRowCard(row, { from: "deck" }),
      );
    } else if (ctx.content === "duplicate") {
      ctx.then(
        addRowCard(row, { from: "deck" }),
        addRowCard(row, { from: "deck" }),
        addRowCard(row, { card: "a" }),
      );
    } else {
      ctx.then(
        addRowCard(row, { from: "deck" }),
        addRowCard(row, { from: "deck" }),
        addRowCard(row, { card: "r" }),
        addRowCard(row, { from: "deck" }),
      );
    }
  },
  contentHash: (content) => content,
};

const start = (content: Fake["content"]) =>
  createGame(game, { seed: "test" }, null, content).state;

it("checks each draw and effect placement against the personal and shared rows", () => {
  const s = start("add");
  expect(s.checks).toEqual([[], ["both"], ["both", "last"]]);
  expect(cardsIn(s, row)).toEqual(["a", "b", "r"]);
  expect(start("queued").checks).toEqual([[], ["both"]]);
  const reset = start("reset");
  expect(reset.checks).toEqual([[], ["both"], ["last"]]);
  expect(cardsIn(reset, row)).toEqual(["r"]);
  expect(cardsIn(reset, "discard")).toEqual(["seed", "b", "a"]);
});

it("leaves an existing row card in place without checking again", () => {
  const s = start("duplicate");
  expect(s.checks).toEqual([[], ["both"]]);
  expect(cardsIn(s, row)).toEqual(["a", "b"]);
});

it("runs the timing response after addition and before checking current cards", () => {
  const s = start("window");
  expect(cardsIn(s, row)).toEqual(["a", "b"]);
  expect(s.checks).toEqual([[]]);
  expect(s.prompt).not.toBeNull();
  const answer = (pick: string) =>
    applyAction(
      game,
      s,
      { kind: "answer", promptId: s.prompt!.id, picks: [pick] },
      "window",
    ).state;
  expect(answer("remove").checks).toEqual([[], [], ["last"]]);
  expect(answer("pass").checks).toEqual([[], ["both"], ["both", "last"]]);
});

it("refills to the requested size or first trigger, and clears to the named zone", () => {
  const capped = start("cap");
  expect(capped.checks).toEqual([[]]);
  expect(cardsIn(capped, row)).toEqual(["a"]);
  const s = start("refill");
  expect(s.checks).toEqual([[], ["both"]]);
  expect(cardsIn(s, "deck")).toEqual(["r"]);
  const draft = {
    zones: newZones({
      [row]: { seen: "all", cards: ["a", "b"] },
      shared: { seen: "all", cards: ["c"] },
      discard: { seen: "all", cards: ["old"] },
    }),
  };
  expect(clearRow(draft, [row, "shared"], "discard")).toEqual(["a", "b", "c"]);
  expect(cardsIn(draft, row)).toEqual([]);
  expect(cardsIn(draft, "shared")).toEqual([]);
  expect(cardsIn(draft, "discard")).toEqual(["c", "b", "a", "old"]);
});

it("runs the README recipe", () => {
  const readme = readFileSync(new URL("./README.md", import.meta.url), "utf8");
  const recipe = readme.match(
    /## Use it in 10 lines\s+```ts\n([\s\S]+?)```/,
  )?.[1];
  expect(recipe).toBeDefined();
  const { outputText } = ts.transpileModule(recipe!, {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  });
  const exports = {};
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  const run = new Function("require", "exports", outputText) as (
    load: (path: string) => unknown,
    result: object,
  ) => void;
  run(
    (path) =>
      path.includes("/card-zones/") ? { newZones, cardsIn } : { payments, pay },
    exports,
  );
  expect(exports).toMatchObject({ paid: true, discarded: ["payer"] });
});
