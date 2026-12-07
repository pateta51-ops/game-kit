// K884: an occurrence carries the game's `detail` record from `would` to triggers, replacements and prevention; ids are b+1+i.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  applyAction,
  cancelBatch,
  changeOccurrence,
  createGame,
  createSave,
  draftOf,
  exportSave,
  ignoreBatch,
  newHistory,
  recordAction,
  restoreSave,
  undo,
  would,
  type Occurrence,
  type OccurrenceInput,
  type TimingConfig,
} from "./index.ts";
import {
  answer,
  HIT,
  SHIELD,
  timedGame,
  type Timed,
  type TimedState,
} from "./fake/timed.ts";

const D = { where: "north", marks: [1, 2], at: { row: 3 } };
const WITH: OccurrenceInput = { ...HIT, detail: D };
const shield: Partial<TimingConfig<Timed>> = {
  preventions: () => [{ id: "shield", prevention: SHIELD }],
};
const start = (
  cfg: Partial<TimingConfig<Timed>>,
  items: readonly OccurrenceInput[] = [WITH],
) => {
  const g = timedGame(cfg, {
    chosen: (ctx) => {
      ctx.then({ kind: "timing.triggers" }, { kind: "end" });
      would(ctx, ctx.s.rules.items);
    },
  });
  const s0 = createGame(g, { seed: "k884" }, { items }, null).state;
  return { g, s0, s1: applyAction(g, s0, answer(s0, "hit"), null).state };
};
const occ = (s: TimedState, i = 0): Occurrence =>
  s.timing?.occurrences[i] as Occurrence;

describe("an occurrence carries detail (K884)", () => {
  it("K884 detail passed to would reaches the trigger condition and effect, the replacement match and the prevention prompt", () => {
    const seen: [string, unknown][] = [];
    const { g, s1 } = start({
      ...shield,
      prompt: (base, info) => {
        seen.push(["prompt", info.occurrence.detail]);
        return { ...base, player: info.player };
      },
      replacementsFor: (_s, o) => {
        seen.push(["match", o.detail]);
        return [];
      },
      triggersFor: (_s, o) => {
        seen.push(["condition", o.detail]);
        return [{ ability: "x", source: "v", player: "p2" }];
      },
      resolveTrigger: (_ctx, t) => {
        seen.push(["effect", t.occurrences[0]?.detail]);
      },
    });
    expect(occ(s1).detail).toBe(D);
    const s2 = applyAction(g, s1, answer(s1, "pass"), null).state;
    expect(s2.result).toEqual({ hp: 7 });
    expect(seen.map(([k]) => k)).toStrictEqual([
      "match",
      "prompt",
      "condition",
      "effect",
    ]);
    for (const [, d] of seen) expect(d).toStrictEqual(D);
    expect(seen[0]?.[1]).toBe(D);
  });

  it("K884 a replacement that rewrites amount keeps detail; cancel and ignore keep it too", () => {
    const happened: Occurrence[] = [];
    const { s1 } = start({
      replacementsFor: () => [
        { id: 1, controller: "p1", cls: 1, label: "Double" },
      ],
      applyReplacement: (ctx, _r, o) => {
        changeOccurrence(ctx, o.id, { amount: (o.amount ?? 0) * 2 });
        return "updated";
      },
      happen: (ctx, o) => {
        happened.push(o);
        draftOf(ctx).hp -= o.amount ?? 0;
      },
    });
    expect(s1.result).toEqual({ hp: 4 });
    expect(happened).toHaveLength(1);
    expect(happened[0]?.amount).toBe(6);
    expect(happened[0]?.detail).toBe(D);
    expect(
      occ(start({ ...shield, before: (ctx) => void ignoreBatch(ctx, 1) }).s1),
    ).toMatchObject({ ignored: true, detail: D });
    const g = timedGame({
      before: (ctx) => {
        cancelBatch(ctx, 1);
      },
    });
    const c0 = createGame(g, { seed: "k884" }, { items: [WITH] }, null).state;
    const c = applyAction(g, c0, answer(c0, "hit"), null).state;
    expect(occ(c)).toMatchObject({ state: "cancelled", detail: D });
  });

  it("K884 ids: would returns batch b and its i-th occurrence (from 0) is b+1+i, across batches of 3 and 2", () => {
    const got: [number, number][] = [];
    const batches: number[] = [];
    const g = timedGame(
      {
        happen: (_ctx, o) => {
          got.push([o.batch, o.id]);
        },
      },
      {
        chosen: (ctx) => {
          ctx.then({ kind: "end" });
          batches.push(would(ctx, [HIT, HIT, HIT]));
          batches.push(would(ctx, [HIT, HIT]));
        },
      },
    );
    const s0 = createGame(g, { seed: "k884" }, { items: [] }, null).state;
    applyAction(g, s0, answer(s0, "hit"), null);
    expect(batches).toStrictEqual([1, 5]);
    expect([...got].sort((a, b) => a[1] - b[1])).toStrictEqual([
      [1, 2],
      [1, 3],
      [1, 4],
      [5, 6],
      [5, 7],
    ]);
  });

  it("K884 ids: a would nested in resolveTrigger also gives b+1+i, but its b is not the last batch's b+1+n (trigger ids take numbers too)", () => {
    const got: [number, number][] = [];
    const batches: number[] = [];
    const g = timedGame(
      {
        happen: (_ctx, o) => {
          got.push([o.batch, o.id]);
        },
        triggersFor: (_s, o) =>
          o.batch === 1 ? [{ ability: "more", source: "v", player: "p2" }] : [],
        resolveTrigger: (ctx) => {
          batches.push(would(ctx, [HIT, HIT]));
        },
      },
      {
        chosen: (ctx) => {
          ctx.then({ kind: "timing.triggers" }, { kind: "end" });
          batches.push(would(ctx, [HIT]));
        },
      },
    );
    const s0 = createGame(g, { seed: "k884" }, { items: [] }, null).state;
    applyAction(g, s0, answer(s0, "hit"), null);
    expect(batches).toStrictEqual([1, 4]);
    expect(got).toStrictEqual([
      [1, 2],
      [4, 5],
      [4, 6],
    ]);
    const doc = readFileSync(new URL("timing.md", import.meta.url), "utf8");
    const bullet =
      doc
        .split(/\r?\n/)
        .find((l) => l.includes("**Facts an occurrence carries (K884).**")) ??
      "";
    expect(bullet).toContain("`b+1+i`");
    expect(bullet).toContain("the next batch id is not predictable");
    expect(bullet).not.toContain("b+1+n");
  });

  it("K884 detail survives a save/load round trip and an undo", () => {
    const { g, s0, s1 } = start(shield, [WITH, WITH]);
    expect(occ(s1).detail).toStrictEqual(D);
    const opts = { seed: "k884" };
    const save = createSave(
      g,
      {
        options: opts,
        rules: { items: [WITH, WITH] },
        actions: [answer(s0, "hit")],
        undoUsed: false,
        savedAt: "t",
      },
      null,
    );
    const back = restoreSave(g, JSON.parse(exportSave(save)), null);
    if (!back.ok) throw new Error(back.error);
    expect(occ(back.state).detail).toStrictEqual(D);
    expect(JSON.stringify(back.state)).toBe(JSON.stringify(s1));
    const h1 = recordAction(
      g,
      newHistory<Timed>(opts, { items: [WITH, WITH] }),
      answer(s0, "hit"),
      null,
    );
    const h2 = recordAction(g, h1.history, answer(s1, "pass"), null);
    expect(occ(h2.state as TimedState, 1)).toMatchObject({
      detail: D,
      state: "pending",
    });
    const u = undo(g, h2.history, "free", null);
    expect(u.ok).toBe(true);
    expect(occ(u.state as TimedState).detail).toStrictEqual(D);
    expect(JSON.stringify(u.state)).toBe(JSON.stringify(s1));
  });

  it("K884 an input without detail gives an occurrence with no detail key; one with detail has it", () => {
    const { s1 } = start(shield, [HIT, WITH]);
    expect(occ(s1)).toStrictEqual({
      id: 2,
      batch: 1,
      kind: "damage",
      keys: { player: "p2", source: "p1", target: "u1" },
      amount: 3,
      applied: [],
      state: "pending",
    });
    expect("detail" in occ(s1)).toBe(false);
    expect(JSON.stringify(occ(s1, 1))).toBe(
      JSON.stringify({
        id: 3,
        batch: 1,
        kind: "damage",
        keys: { player: "p2", source: "p1", target: "u1" },
        amount: 3,
        detail: D,
        applied: [],
        state: "pending",
      }),
    );
  });
});
