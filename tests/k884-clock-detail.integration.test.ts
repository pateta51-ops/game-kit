// K884: a clock crossing's threshold data reaches an engine-core trigger as `detail.data` through the clock README's recipe (rule 9).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  newClock,
  occurrences,
  step,
  type ClockSpec,
  type ClockState,
} from "../components/clock/index.ts";
import {
  applyAction,
  createGame,
  draftOf,
  seedRng,
  timingHandlers,
  would,
  type AnswerAction,
  type GameRules,
  type KernelPrompt,
  type KernelState,
  type KernelTask,
  type Occurrence,
  type PendingTrigger,
} from "../components/engine-core/index.ts";

interface S extends KernelState {
  readonly clock: ClockState;
  readonly prompt: KernelPrompt | null;
  readonly result: string | null;
}
interface G {
  readonly state: S;
  readonly action: AnswerAction;
  readonly task: KernelTask & { readonly occ?: number };
  readonly prompt: KernelPrompt;
  readonly event: { readonly type: string; readonly seq: number };
  readonly stamped: never;
  readonly content: null;
  readonly options: { readonly seed: string };
  readonly rules: null;
}
const SPEC: ClockSpec<{ readonly reward: string; readonly n: number }> = {
  spaces: 6,
  start: 0,
  thresholds: [
    {
      id: "gift",
      at: 2,
      on: "landOrPass",
      kind: "reward",
      data: { reward: "gem", n: 2 },
    },
  ],
};
const RECIPE =
  "occurrences(r.crossings, 'clock.', true).map((o) => ({ ...o, detail: { data: o.data, space: o.space, how: o.how, way: o.way } }))";

const READ = "occ.detail?.['data']";

describe("clock crossings carry their data to triggers (K884)", () => {
  it("K884 clock rule 9 recipe: a crossing with threshold data arrives at a trigger with detail.data equal to it", () => {
    const fired: PendingTrigger[] = [];
    const game: GameRules<G> = {
      handlers: {
        ...timingHandlers<G>({
          happen: () => undefined,
          triggersFor: (_s, o) =>
            o.kind === "clock.reward"
              ? [{ ability: "reward", source: "clock", player: "p1" }]
              : [],
          resolveTrigger: (_ctx, t) => {
            fired.push(t);
          },
        }),
        turn: (ctx) => {
          ctx.then({ kind: "move" });
          ctx.ask({ min: 1, max: 1, options: [{ id: "go", enabled: true }] });
        },
        move: (ctx) => {
          const r = step(SPEC, ctx.s.clock, 3);
          draftOf(ctx).clock = {
            value: r.state.value,
            fired: [...r.state.fired],
          };
          ctx.then({ kind: "timing.triggers" }, { kind: "end" });
          would(
            ctx,
            occurrences(r.crossings, "clock.", true).map((o) => ({
              ...o,
              detail: { data: o.data, space: o.space, how: o.how, way: o.way },
            })),
          );
        },
        end: (ctx) => {
          draftOf(ctx).result = "done";
        },
      },
      blank: () => {
        const [a, b, c, d] = seedRng("k884");
        return {
          rng: { a, b, c, d },
          clock: { ...newClock(SPEC), fired: [] },
          stack: [],
          prompt: null,
          result: null,
          seq: 1,
          promptSeq: 1,
          log: [],
        };
      },
      setup: (ctx) => ctx.then({ kind: "turn" }),
      contentHash: () => "k884",
    };
    const s0 = createGame(game, { seed: "k884" }, null, null).state;
    const s1 = applyAction(
      game,
      s0,
      { kind: "answer", promptId: s0.prompt?.id ?? -1, picks: ["go"] },
      null,
    ).state;
    expect(s1.result).toBe("done");
    expect(fired).toHaveLength(1);
    expect(fired[0]?.occurrences[0]?.detail).toStrictEqual({
      data: { reward: "gem", n: 2 },
      space: 2,
      how: "pass",
      way: "forward",
    });
    expect(fired[0]?.occurrences[0]?.detail?.["data"]).toBe(
      SPEC.thresholds[0]?.data,
    );
    const readme = readFileSync(
      new URL("../components/clock/README.md", import.meta.url),
      "utf8",
    );
    expect(
      readme
        .split("\n")
        .filter(
          (l) =>
            l.startsWith("9. ") || l.includes("Expecting engine-core to keep"),
        )
        .map((l) => l.includes(RECIPE)),
    ).toStrictEqual([true, true]);
    const read = /a trigger reads `([^`]+)`/.exec(readme)?.[1] ?? "";
    expect(read).toBe(READ);
    // The README's read, as written there (type-checked here): occ.detail?.['data']
    const occ = fired[0]?.occurrences[0] as Occurrence;
    expect(occ.detail?.["data"]).toBe(SPEC.thresholds[0]?.data);
  });
});
