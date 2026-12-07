// K884: random batches with no `detail` give the state and log recorded from the code before K884 (fixture k884.compare.json).
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  applyAction,
  cancelBatch,
  changeOccurrence,
  createGame,
  draftOf,
  ignoreBatch,
  randomInt,
  seedRng,
  would,
  type OccurrenceInput,
  type TimingConfig,
} from "./index.ts";
import {
  answer,
  timedGame,
  type Timed,
  type TimedState,
} from "./fake/timed.ts";

const FIXTURE = new URL("fake/k884.compare.json", import.meta.url);
const KINDS = ["damage", "gain", "skip", "mute"];
const cfg: Partial<TimingConfig<Timed>> = {
  event: (o) => ({
    type: "damaged",
    n: o.amount ?? 0,
    target: JSON.stringify(o),
  }),
  before: (ctx, o) => {
    if (o.kind === "skip" && o.amount === 1) cancelBatch(ctx, o.batch);
    if (o.kind === "mute") ignoreBatch(ctx, o.batch);
  },
  preventions: (_s, o) =>
    o.keys.target === "u2"
      ? [{ id: "shield", prevention: { prevents: o.kind, max: 1 } }]
      : [],
  replacementsFor: (_s, o) => [
    ...(o.keys.source === "p1"
      ? [{ id: 1, controller: "p1", cls: 1, label: "Double" }]
      : []),
    ...(o.keys.player === "p1"
      ? [{ id: 2, controller: "p1", cls: 1, label: "Retarget" }]
      : []),
    ...((o.amount ?? 0) > 4
      ? [{ id: 3, controller: "p2", cls: 2, label: "Skip" }]
      : []),
  ],
  applyReplacement: (ctx, r, o) => {
    if (r.id === 3) return "skipped";
    changeOccurrence(
      ctx,
      o.id,
      r.id === 1 ? { amount: (o.amount ?? 0) * 2 } : { keys: { target: "u3" } },
    );
    return "updated";
  },
  triggersFor: (_s, o) =>
    o.kind === "damage"
      ? [
          {
            ability: "heal",
            source: `s${String(o.id)}`,
            player: o.keys.player ?? "p2",
            order: "interactive",
          },
        ]
      : [],
  resolveTrigger: (ctx) => {
    draftOf(ctx).hp += 1;
  },
};

const cases = (): OccurrenceInput[][] => {
  const rng = seedRng("k884");
  const pick = <T>(xs: readonly T[]): T => xs[randomInt(rng, xs.length)] as T;
  return Array.from({ length: 200 }, () =>
    Array.from({ length: 1 + randomInt(rng, 4) }, () => {
      const keys = Object.fromEntries(
        (["player", "source", "target", "other"] as const).flatMap((k) =>
          randomInt(rng, 3) === 0
            ? []
            : [
                [
                  k,
                  pick(
                    k === "target" || k === "other"
                      ? ["u1", "u2"]
                      : ["p1", "p2"],
                  ),
                ],
              ],
        ),
      );
      const amount = randomInt(rng, 7) - 1;
      return {
        kind: pick(KINDS),
        keys,
        ...(amount < 0 ? {} : { amount }),
        ...(randomInt(rng, 5) === 0 ? { unpreventable: true } : {}),
      };
    }),
  );
};

const play = (items: readonly OccurrenceInput[]): string => {
  const g = timedGame(cfg, {
    chosen: (ctx) => {
      ctx.then({ kind: "timing.triggers" }, { kind: "end" });
      would(ctx, ctx.s.rules.items);
      would(ctx, ctx.s.rules.items.slice(0, 1));
    },
  });
  let s: TimedState = createGame(g, { seed: "k884" }, { items }, null).state;
  const seen: TimedState[] = [];
  s = applyAction(g, s, answer(s, "hit"), null).state;
  seen.push(s);
  for (let i = 0; i < 30 && s.prompt !== null; i += 1)
    seen.push(
      (s = applyAction(
        g,
        s,
        answer(s, s.prompt.options[i % s.prompt.options.length]?.id ?? ""),
        null,
      ).state),
    );
  return JSON.stringify(seen);
};
const digest = (x: string): string =>
  createHash("sha256").update(x).digest("hex").slice(0, 16);

describe("a batch without detail is unchanged (K884)", () => {
  it("K884 200 seeded random batches: the state and log, as JSON text, match the values recorded from the code before K884", () => {
    const got = cases().map((c) => play(c));
    if (process.env["K884_RECORD"] === "1")
      writeFileSync(
        FIXTURE,
        `${JSON.stringify({ first: got[0], hashes: got.map(digest) }, null, 1)}
`,
      );
    const want = JSON.parse(readFileSync(FIXTURE, "utf8")) as {
      first: string;
      hashes: string[];
    };
    expect(got).toHaveLength(200);
    expect(got[0]).toBe(want.first);
    expect(got.map(digest)).toStrictEqual(want.hashes);
    expect(got.some((x) => x.includes('"detail"'))).toBe(false);
  });
});
