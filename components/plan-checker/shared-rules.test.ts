import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { candidates } from "./plancheck.ts";

const python = candidates(process.env, process.platform).find(
  ([exe = "python", ...args]) => {
    const version = spawnSync(exe, [...args, "--version"], {
      encoding: "utf8",
    });
    return (
      version.status === 0 &&
      /^Python 3\./.test(version.stdout + version.stderr)
    );
  },
);
const script = fileURLToPath(new URL("./plancheck.py", import.meta.url));
const fixedAbsent = [
  "Free actions available now",
  "What counts as a visit or a target",
  "Opponent gains",
  "Lasting effects",
  "Triggers and their order",
  "Final scoring",
  "Hidden information",
];
const GOOD = `# Plan

### 4.11 Reuse map

| Game sheet line | Answer | Kit part or build-own row |
|---|---|---|
| What can run out | Coins and food | \`card-language\` (\`gainResource\`); build-own: Stock owner |
| The phase list | Three steps and one bonus action a turn | \`turn-flow\` |
| Numbers several cards change | Build cost | \`engine-core\` (\`numberParts\`) |
| Dice | not in this game | |

| What the game builds | Words searched in the kit | Nearest kit part | Verdict | Register id or refusal |
|---|---|---|---|---|
| Stock owner (\`stock.ts\`) | "resource stock"; "gain spend cap" | \`card-language\` | game code | \`card-language\` \`gainResource\` keeps no record of a capped gain |
| Prices owner (\`prices.ts\`) | "cost modifier"; "price parts" | \`engine-core\` | game code | the build discount table is this game's own rule |
| Limits owner (\`limits.ts\`) | "once per turn"; "limit" | \`turn-flow\` | game code | the bonus action limit is this game's own rule |

### 4.14 Shared rules

| Quantity (codes) | Game sheet line | Source kinds | Owner module: write; read | Owner phase | First user | Kit part | Build-own row | Combination test | Bypass test |
|---|---|---|---|---|---|---|---|---|---|
| Coins \`{coin}\` (IX-01) | What can run out | cards, board spaces | \`stock.ts\`: \`gainStock\`; \`stockOf\` | 3 | C1 | none | Stock owner | \`tests/engine/stock.test.ts\`: every source on an empty stock | \`owners.json\` \`coins\` |
| Modified costs (IX-02) | Numbers several cards change | cards, tiles | \`prices.ts\`: \`priceOf\`; \`priceParts\` | 4 | C1 | \`engine-core:numberParts\` | Prices owner | \`tests/engine/prices.test.ts\`: each reduction and the floor | spy: \`tests/engine/prices-spy.test.ts\` |
| Once-per limits | The phase list | bonus actions, cards | \`limits.ts\`: \`claimLimit\`; \`limitOpen\` | 4 | C1 | \`turn-flow:markLimit\` | Limits owner | \`tests/engine/limits.test.ts\`: a second claim in one turn | \`owners.json\` \`limits\` |
${fixedAbsent.map((name) => `| ${name} | — | — | not in this game: nothing in this small game does that | — | — | — | — | — | — |`).join("\n")}

### 11.2 Shared preamble

\`\`\`\`text
Rules for this session:
- A shared quantity in §4.14 is written and read only through its owner's functions:
  Coins: \`stock.ts\`: \`gainStock\`; \`stockOf\`
  Modified costs: \`prices.ts\`: \`priceOf\`; \`priceParts\`
  Once-per limits: \`limits.ts\`: \`claimLimit\`; \`limitOpen\`
\`\`\`\`

#### Phase 3 — Stock

\`stock.ts\` with \`gainStock\` and \`stockOf\`; \`tests/engine/stock.test.ts\`; the \`owners.json\` entry \`coins\`.

#### Phase 4 — Prices and limits

\`prices.ts\` with \`priceOf\` and \`priceParts\`; \`tests/engine/prices.test.ts\` and \`tests/engine/prices-spy.test.ts\`.
\`limits.ts\` with \`claimLimit\` and \`limitOpen\`; \`tests/engine/limits.test.ts\`; the \`owners.json\` entry \`limits\`.

### 11.4 Session plan

| Batch | Phases | Model | Depends on |
|---|---|---|---|
| S1 | 1, 2 | Opus | — |
| S2 | 3, 4 | Opus | S1 |
| C1 | E1 | Sonnet | S2 |

#### Batch S2 — Owners

**Phases, in order:** 3, 4.
Must use: engine-core:numberParts, turn-flow:markLimit
`;
const catalogue = {
  clauses: [
    { id: "a#1", family: "action", text: "Gain 2 {coin}." },
    { id: "b#1", family: "tile", text: "Pay 1 {coin}." },
    { id: "b#2", family: "tile", text: "{food}" },
  ],
  interactions: [
    { id: "IX-01", quantity: "Coin gains", clauses: ["a#1"] },
    { id: "IX-02", quantity: "Build cost", clauses: ["b#1"] },
  ],
};
const missingTable =
  'no Shared rules table (first header cell "Quantity (codes)", with "Bypass test"; template §4.14)';
const missingCatalogue =
  "pass --catalogue docs/cards/catalogue.json, or --no-catalogue for a game with no printed card text";
const firstUserBlank =
  "Coins `{coin}` (IX-01): first user '' is not a batch id of §11.4 (the cell holds the id and nothing else)";
const OLD = GOOD.split("\n")
  .filter(
    (line) => !fixedAbsent.some((name) => line.startsWith(`| ${name} | `)),
  )
  .map((line) =>
    /^\| (Quantity|Coins|Modified|Once-per) |^\|(?:---\|){10}$/.test(line)
      ? line
          .split("|")
          .filter((_, index) => index !== 2 && index !== 8)
          .join("|")
      : line,
  )
  .join("\n");

type Case = [
  name: string,
  edit: (plan: string) => string,
  problem: string | null,
];
const replace = (from: string, to: string) => (plan: string) =>
  plan.replace(from, to);
const cases: Case[] = [
  ["good plan", (plan) => plan, null],
  [
    "first user blank",
    replace("| 3 | C1 | none |", "| 3 |  | none |"),
    firstUserBlank,
  ],
  [
    "first user with a note",
    replace("| 3 | C1 | none |", "| 3 | C1 (cards) | none |"),
    "Coins `{coin}` (IX-01): first user 'C1 (cards)' is not a batch id of §11.4 (the cell holds the id and nothing else)",
  ],
  [
    "first user is a phase id",
    replace("| 3 | C1 | none |", "| 3 | E1 | none |"),
    "Coins `{coin}` (IX-01): first user 'E1' is not a batch id of §11.4 (the cell holds the id and nothing else)",
  ],
  [
    "owner phase heading missing",
    replace("#### Phase 3 — Stock", "#### Phse 3 — Stock"),
    'Coins `{coin}` (IX-01): no "#### Phase 3" block',
  ],
  [
    "owner phase in no batch",
    replace("| S2 | 3, 4 |", "| S2 | 4 |"),
    "Coins `{coin}` (IX-01): owner phase '3' is in no batch of §11.4",
  ],
  [
    "tests are one word",
    replace(
      "`tests/engine/stock.test.ts`: every source on an empty stock | `owners.json` `coins`",
      "yes | yes",
    ),
    "Coins `{coin}` (IX-01): the combination test names no test file in backticks",
  ],
  [
    "bypass is one word",
    replace("| `owners.json` `coins` |", "| yes |"),
    "Coins `{coin}` (IX-01): no bypass test",
  ],
  [
    "bypass is prose",
    replace(
      "| `owners.json` `coins` |",
      "| a write outside `stock.ts` fails |",
    ),
    "Coins `{coin}` (IX-01): the bypass test names its entry as `owners.json` `<id>`, or a spy test as spy: `<test file>`",
  ],
  [
    "spy names no file",
    replace("spy: `tests/engine/prices-spy.test.ts`", "spy: the table fails"),
    "Modified costs (IX-02): the spy bypass test names no test file in backticks",
  ],
  [
    "owner names no functions",
    replace("`stock.ts`: `gainStock`; `stockOf` | 3", "somewhere; somehow | 3"),
    "Coins `{coin}` (IX-01): owner needs `module`: `write function`; `read function`",
  ],
  [
    "phase does not name the read function",
    replace("`gainStock` and `stockOf`;", "`gainStock`;"),
    "Coins `{coin}` (IX-01): Phase 3 does not name stockOf",
  ],
  [
    "kit part without its component",
    replace(
      "| `engine-core:numberParts` | Prices owner",
      "| `numberParts` | Prices owner",
    ),
    "Modified costs (IX-02): kit part '`numberParts`' is not `component:export` parts or none",
  ],
  [
    "kit part cell empty",
    replace("| C1 | none | Stock owner", "| C1 |  | Stock owner"),
    "Coins `{coin}` (IX-01): kit part '' is not `component:export` parts or none",
  ],
  [
    "kit export unknown",
    (plan) =>
      plan.replaceAll("engine-core:numberParts", "engine-core:numberPartz"),
    "Modified costs (IX-02): kit component engine-core has no numberPartz",
  ],
  [
    "kit component unknown",
    (plan) =>
      plan.replaceAll("engine-core:numberParts", "engine-kore:numberParts"),
    "Modified costs (IX-02): the kit has no component engine-kore",
  ],
  [
    "kit part not on Must use",
    replace(
      "Must use: engine-core:numberParts, turn-flow:markLimit",
      "Must use: turn-flow:markLimit",
    ),
    "Modified costs (IX-02): engine-core:numberParts missing from Batch S2 Must use",
  ],
  [
    "owner batch not before the first user",
    replace("| C1 | E1 | Sonnet | S2 |", "| C1 | E1 | Sonnet | S1 |"),
    "Coins `{coin}` (IX-01): owner batch S2 is not before C1 in its dependency chain",
  ],
  [
    "game owner cites no build-own row",
    replace("| none | Stock owner |", "| none | — |"),
    "Coins `{coin}` (IX-01): the owner is game code and cites no build-own row (its kit searches and the steward's verdict live there)",
  ],
  [
    "build-own row unknown",
    replace("| none | Stock owner |", "| none | Coin purse |"),
    "Coins `{coin}` (IX-01): build-own row 'Coin purse' is not a first cell of the build-own table",
  ],
  [
    "no game sheet line",
    replace("(IX-01) | What can run out |", "(IX-01) | — |"),
    "Coins `{coin}` (IX-01): no game sheet line",
  ],
  [
    "game sheet line unknown",
    replace("(IX-01) | What can run out |", "(IX-01) | What may run dry |"),
    "Coins `{coin}` (IX-01): 'What may run dry' is not a line of the game sheet (§4.11)",
  ],
  [
    "game sheet line answered not in this game",
    replace("(IX-01) | What can run out |", "(IX-01) | Dice |"),
    "Coins `{coin}` (IX-01): game sheet line 'Dice' answers \"not in this game\"",
  ],
  [
    "game sheet names a part the row drops",
    (plan) =>
      plan.replaceAll(
        "| `card-language` | game code | `card-language` `gainResource` keeps",
        "| none | game code | the pack keeps",
      ),
    "Coins `{coin}` (IX-01): game sheet line 'What can run out' names card-language; the kit part cell and the build-own row name none of them",
  ],
  [
    "game sheet names two parts and the row one",
    replace(
      "| `engine-core` (`numberParts`) |",
      "| `engine-core` (`numberParts`), `card-language` |",
    ),
    null,
  ],
  [
    "fixed row missing",
    (plan) =>
      plan
        .split("\n")
        .filter((line) => !line.startsWith("| Final scoring"))
        .join("\n"),
    'no row for "final scoring" (a row whose Quantity cell starts with it; "not in this game: <reason>" in its owner cell when the game has none)',
  ],
  [
    "not in this game without a reason",
    replace(
      "| Final scoring | — | — | not in this game: nothing in this small game does that |",
      "| Final scoring | — | — | not in this game: no |",
    ),
    'Final scoring: "not in this game" gives no reason of six words or more',
  ],
  [
    "not in this game on an icon row",
    replace(
      "`stock.ts`: `gainStock`; `stockOf` | 3",
      "not in this game: nothing in this small game does that | 3",
    ),
    'Coins `{coin}` (IX-01): only the nine fixed rows may say "not in this game"',
  ],
  [
    "interaction not cited",
    replace("Modified costs (IX-02)", "Modified costs"),
    "IX-02 (Build cost) is cited by no Shared rules row",
  ],
  [
    "shared code without a row",
    replace("Coins `{coin}`", "Coins"),
    "{coin} comes from 2 families (action, tile) and has no Shared rules row",
  ],
  [
    "preamble lacks an owner function",
    replace("  Coins: `stock.ts`: `gainStock`; `stockOf`\n", ""),
    "Coins `{coin}` (IX-01): the shared preamble does not name gainStock (sharedrules.py owners <plan> prints the lines)",
  ],
  [
    "row with a missing cell",
    replace("| `owners.json` `limits` |\n", "|\n"),
    "Once-per limits: 9 cells, the header has 10",
  ],
  [
    "pending owner",
    replace("`limits.ts`: `claimLimit`; `limitOpen`", "pending: audit F6"),
    "Once-per limits: owner pending (pending: audit F6)",
  ],
  [
    "no table",
    (plan) => plan.replaceAll("| Quantity (codes) |", "| Amount |"),
    missingTable,
  ],
  [
    "table inside a code fence only",
    (plan) =>
      plan
        .replaceAll(
          "### 4.14 Shared rules\n",
          "### 4.14 Shared rules\n\n```markdown",
        )
        .replaceAll("\n\n### 11.2", "\n```\n\n### 11.2"),
    missingTable,
  ],
];
type RunOptions = {
  flags?: string[];
  catalogue?: unknown;
  kit?: "checkout" | "locked" | "absent";
  defaultCatalogue?: boolean;
  invalidCatalogue?: boolean;
};

describe.skipIf(python === undefined)("shared rules (K878)", () => {
  const folders: string[] = [];
  afterEach(() => {
    for (const dir of folders.splice(0))
      rmSync(dir, { recursive: true, force: true });
  });

  function run(plan = GOOD, options: RunOptions = {}) {
    const dir = mkdtempSync(join(tmpdir(), "plancheck-shared-"));
    folders.push(dir);
    const docs = join(dir, "docs");
    const kit = join(dir, "kit");
    mkdirSync(docs);
    writeFileSync(join(docs, "plan.md"), plan);
    const cataloguePath = options.defaultCatalogue
      ? join(docs, "cards", "catalogue.json")
      : join(docs, "explicit.json");
    const data =
      options.catalogue === undefined ? catalogue : options.catalogue;
    const args = [
      "docs/plan.md",
      "--cards-optional",
      "--kit-optional",
      "--depth-optional",
    ];
    if (data !== null) {
      if (options.defaultCatalogue) mkdirSync(join(docs, "cards"));
      writeFileSync(
        cataloguePath,
        options.invalidCatalogue ? "{" : JSON.stringify(data),
      );
      if (!options.defaultCatalogue)
        args.push("--catalogue", "docs/explicit.json");
    }
    if (options.kit !== "absent") {
      const locked = options.kit === "locked";
      for (const [part, name] of [
        ["engine-core", "numberParts"],
        ["turn-flow", "markLimit"],
        ["card-language", "gainResource"],
      ] as const) {
        const folder = locked ? join(kit, part) : join(kit, "components", part);
        mkdirSync(folder, { recursive: true });
        writeFileSync(
          join(folder, "index.ts"),
          `export function ${name}() {}\n`,
        );
        if (locked)
          writeFileSync(
            join(folder, "component.json"),
            JSON.stringify({ name: part }),
          );
      }
      if (locked) writeFileSync(join(kit, "kit.lock.json"), "{}");
      else args.push("--kit", "kit");
    }
    const [exe, ...lead] = python as [string, ...string[]];
    const result = spawnSync(
      exe,
      [...lead, "-X", "utf8", script, ...args, ...(options.flags ?? [])],
      {
        cwd: dir,
        encoding: "utf8",
      },
    );
    expect(result.stderr).toBe("");
    return {
      status: result.status,
      output: result.stdout
        .replaceAll("\r\n", "\n")
        .replaceAll("docs\\explicit.json", "docs/explicit.json"),
    };
  }

  function problems(output: string) {
    return output
      .split("\n")
      .filter((line) => line.startsWith("PROBLEM shared:"));
  }

  function check(plan: string, problem: string | null, options?: RunOptions) {
    const result = run(plan, options);
    const shared = problems(result.output);
    if (problem === null) expect(shared).toEqual([]);
    else expect(shared).toContain(`PROBLEM shared: ${problem}`);
    // The source plan only supplies the sections the shared-rules check reads.
    const failures = result.output
      .split("\n")
      .filter((line) => line.startsWith("PROBLEM "));
    expect(result.status, result.output).toBe(failures.length ? 1 : 0);
  }

  it.each(cases)("%s", (name, edit, problem) => {
    const plan = edit(GOOD);
    if (name !== "good plan") expect(plan).not.toBe(GOOD);
    check(plan, problem);
  });

  it("accepts a range of interactions", () => {
    check(
      GOOD.replace("(IX-01)", "(IX-01..IX-02)").replace(
        "Modified costs (IX-02)",
        "Modified costs",
      ),
      null,
    );
  });

  it("accepts a pending owner with --pending-ok", () => {
    check(
      GOOD.replace(
        "`limits.ts`: `claimLimit`; `limitOpen`",
        "pending: audit F6",
      ),
      null,
      {
        flags: ["--pending-ok"],
      },
    );
  });

  it("asks for --kit when no checkout or locked copy was supplied", () => {
    check(
      GOOD,
      "pass --kit <game-kit folder>: the kit part cells and the game sheet lines are checked against it",
      {
        kit: "absent",
      },
    );
  });

  it("reports one missing catalogue problem and continues checks that need no catalogue", () => {
    const plan = GOOD.replace("| 3 | C1 | none |", "| 3 |  | none |");
    const result = run(plan, { catalogue: null });
    expect(result.status).toBe(1);
    expect(problems(result.output)).toEqual([
      `PROBLEM shared: ${firstUserBlank}`,
      `PROBLEM shared: ${missingCatalogue}`,
    ]);
  });

  it("accepts --no-catalogue for a game with no printed card text", () => {
    check(GOOD, null, { catalogue: null, flags: ["--no-catalogue"] });
  });

  it("reports when no clause can be read", () => {
    check(
      GOOD,
      'docs/explicit.json: no clause read (each clause needs "text" and "family": cards:catalogue adds the family; stage 5b)',
      {
        catalogue: {
          clauses: [{ id: "a#1", text: "Gain 2 {coin}." }],
          interactions: catalogue.interactions,
        },
      },
    );
  });

  it("reads catalogue clauses without ids", () => {
    check(
      GOOD.replace("Coins `{coin}`", "Coins"),
      "{coin} comes from 2 families (a, b) and has no Shared rules row",
      {
        catalogue: {
          faces: [
            { family: "a", text: "{coin}" },
            { family: "b", text: "{coin}" },
          ],
          interactions: catalogue.interactions,
        },
      },
    );
  });

  it("requires an interactions list", () => {
    check(GOOD, 'docs/explicit.json: no "interactions" list (stage 5b)', {
      catalogue: { clauses: catalogue.clauses },
    });
  });

  it("requires an interaction id", () => {
    check(
      GOOD,
      'docs/explicit.json: 1 interaction(s) without id "IX-nn" and "quantity" (one group per quantity; stage 5b)',
      {
        catalogue: {
          clauses: catalogue.clauses,
          interactions: [{ id: "a#1", changes: "cost" }],
        },
      },
    );
  });

  it("accepts interaction groups named by changes", () => {
    check(GOOD, null, {
      catalogue: {
        clauses: catalogue.clauses,
        interactions: [
          { id: "IX-01", changes: "Coin gains" },
          { id: "IX-02", changes: "Build cost" },
        ],
      },
    });
  });

  it("requires the link columns in a table before 7 Dec without the flag", () => {
    check(
      OLD,
      'the table has no "game sheet line" column (template §4.14; a plan whose table was written before 7 Dec 2026 passes --links-optional)',
    );
  });

  it("accepts a table before 7 Dec with --links-optional", () => {
    check(OLD, null, { flags: ["--links-optional"], kit: "absent" });
  });

  it("still checks the first user with --links-optional", () => {
    check(OLD.replace("| 3 | C1 | none |", "| 3 |  | none |"), firstUserBlank, {
      flags: ["--links-optional"],
      kit: "absent",
    });
  });

  it("--owners prints only the live owner lines", () => {
    const result = run(GOOD, { flags: ["--owners"] });
    expect(result.status).toBe(0);
    expect(result.output).toBe(
      [
        "  Coins: `stock.ts`: `gainStock`; `stockOf`",
        "  Modified costs: `prices.ts`: `priceOf`; `priceParts`",
        "  Once-per limits: `limits.ts`: `claimLimit`; `limitOpen`",
        "",
      ].join("\n"),
    );
  });

  it("uses the family matrix internally and only requires rows for codes shared across families", () => {
    const result = run(GOOD.replace("Coins `{coin}`", "Coins"));
    expect(result.status).toBe(1);
    expect(problems(result.output)).toEqual([
      "PROBLEM shared: {coin} comes from 2 families (action, tile) and has no Shared rules row",
    ]);
  });

  it("uses the default catalogue beside the plan and the installed kit", () => {
    const plan = GOOD.replace("Coins `{coin}`", "Coins").replaceAll(
      "engine-core:numberParts",
      "engine-core:numberPartz",
    );
    const result = run(plan, { defaultCatalogue: true, kit: "locked" });
    expect(result.status).toBe(1);
    expect(problems(result.output)).toEqual([
      "PROBLEM shared: Modified costs (IX-02): kit component engine-core has no numberPartz",
      "PROBLEM shared: {coin} comes from 2 families (action, tile) and has no Shared rules row",
    ]);
  });

  it("reports a malformed catalogue and continues checking the plan", () => {
    const plan = GOOD.replace("| 3 | C1 | none |", "| 3 |  | none |");
    const result = run(plan, { invalidCatalogue: true });
    expect(result.status).toBe(1);
    expect(problems(result.output)).toEqual([
      `PROBLEM shared: ${firstUserBlank}`,
      "PROBLEM shared: docs/explicit.json: cannot read catalogue as JSON",
    ]);
  });

  it("--shared-optional makes every shared problem a note and lets an otherwise passing plan exit 0", () => {
    const plan = `# Plan

## 1. Rules

- **SET-01** The stock starts empty.

## 2. Scenario catalogue

| ID | Rules | Expected |
|---|---|---|
| SC-01 | SET-01 | Stock is empty. |

## 3. Implementation phases

#### Phase 1 — Stock

SC-01
`;
    const flags = ["--sessions-optional"];
    const strict = run(plan, { catalogue: null, flags });
    const optional = run(plan, {
      catalogue: null,
      flags: [...flags, "--shared-optional"],
    });
    expect(strict.status).toBe(1);
    expect(problems(strict.output)).toContain(
      `PROBLEM shared: ${missingTable}`,
    );
    expect(problems(strict.output)).toContain(
      `PROBLEM shared: ${missingCatalogue}`,
    );
    expect(optional.status, optional.output).toBe(0);
    expect(problems(optional.output)).toEqual([]);
    expect(
      optional.output
        .split("\n")
        .filter((line) => line.startsWith("NOTE shared:")),
    ).toEqual(
      problems(strict.output)
        .map((line) => line.replace("PROBLEM", "NOTE"))
        .sort(),
    );
  });
});
