"""Cases for sharedrules.py. Run: python test_sharedrules.py"""
import json, os, shutil, subprocess, sys, tempfile
from pathlib import Path
SR = str(Path(__file__).resolve().parent / "sharedrules.py")
TMP = Path(tempfile.mkdtemp(prefix="sharedrules-"))
for comp, names in (("engine-core", "numberParts"), ("turn-flow", "markLimit"), ("card-language", "gainResource")):
    (TMP / "kit" / "components" / comp).mkdir(parents=True)
    (TMP / "kit" / "components" / comp / "index.ts").write_text(f"export function {names}() {{}}\n", encoding="utf-8")
CAT = {"clauses": [{"id": "a#1", "family": "action", "text": "Gain 2 {coin}."}, {"id": "b#1", "family": "tile", "text": "Pay 1 {coin}."}, {"id": "b#2", "family": "tile", "text": "{food}"}],
       "interactions": [{"id": "IX-01", "quantity": "Coin gains", "clauses": ["a#1"]}, {"id": "IX-02", "quantity": "Build cost", "clauses": ["b#1"]}]}
NOT = ["Free actions available now", "What counts as a visit or a target", "Opponent gains", "Lasting effects", "Triggers and their order", "Final scoring", "Hidden information"]
GOOD = """# Plan

### 4.11 Reuse map

| Game sheet line | Answer | Kit part or build-own row |
|---|---|---|
| What can run out | Coins and food | `card-language` (`gainResource`); build-own: Stock owner |
| The phase list | Three steps and one bonus action a turn | `turn-flow` |
| Numbers several cards change | Build cost | `engine-core` (`numberParts`) |
| Dice | not in this game | |

| What the game builds | Words searched in the kit | Nearest kit part | Verdict | Register id or refusal |
|---|---|---|---|---|
| Stock owner (`stock.ts`) | "resource stock"; "gain spend cap" | `card-language` | game code | `card-language` `gainResource` keeps no record of a capped gain |
| Prices owner (`prices.ts`) | "cost modifier"; "price parts" | `engine-core` | game code | the build discount table is this game's own rule |
| Limits owner (`limits.ts`) | "once per turn"; "limit" | `turn-flow` | game code | the bonus action limit is this game's own rule |

### 4.14 Shared rules

| Quantity (codes) | Game sheet line | Source kinds | Owner module: write; read | Owner phase | First user | Kit part | Build-own row | Combination test | Bypass test |
|---|---|---|---|---|---|---|---|---|---|
| Coins `{coin}` (IX-01) | What can run out | cards, board spaces | `stock.ts`: `gainStock`; `stockOf` | 3 | C1 | none | Stock owner | `tests/engine/stock.test.ts`: every source on an empty stock | `owners.json` `coins` |
| Modified costs (IX-02) | Numbers several cards change | cards, tiles | `prices.ts`: `priceOf`; `priceParts` | 4 | C1 | `engine-core:numberParts` | Prices owner | `tests/engine/prices.test.ts`: each reduction and the floor | spy: `tests/engine/prices-spy.test.ts` |
| Once-per limits | The phase list | bonus actions, cards | `limits.ts`: `claimLimit`; `limitOpen` | 4 | C1 | `turn-flow:markLimit` | Limits owner | `tests/engine/limits.test.ts`: a second claim in one turn | `owners.json` `limits` |
NOTROWS

### 11.2 Shared preamble

````text
Rules for this session:
- A shared quantity in §4.14 is written and read only through its owner's functions:
  Coins: `stock.ts`: `gainStock`; `stockOf`
  Modified costs: `prices.ts`: `priceOf`; `priceParts`
  Once-per limits: `limits.ts`: `claimLimit`; `limitOpen`
````

#### Phase 3 — Stock

`stock.ts` with `gainStock` and `stockOf`; `tests/engine/stock.test.ts`; the `owners.json` entry `coins`.

#### Phase 4 — Prices and limits

`prices.ts` with `priceOf` and `priceParts`; `tests/engine/prices.test.ts` and `tests/engine/prices-spy.test.ts`.
`limits.ts` with `claimLimit` and `limitOpen`; `tests/engine/limits.test.ts`; the `owners.json` entry `limits`.

### 11.4 Session plan

| Batch | Phases | Model | Depends on |
|---|---|---|---|
| S1 | 1, 2 | Opus | — |
| S2 | 3, 4 | Opus | S1 |
| C1 | E1 | Sonnet | S2 |

#### Batch S2 — Owners

**Phases, in order:** 3, 4.
Must use: engine-core:numberParts, turn-flow:markLimit
""".replace("NOTROWS", "\n".join(f"| {n} | — | — | not in this game: nothing in this small game does that | — | — | — | — | — | — |" for n in NOT))
OLD = "\n".join(("|".join(c for i, c in enumerate(l.split("|")) if i not in (2, 8)) if l.startswith(("| Quantity", "|---|---|---|---|---|---|---|---|---|---|", "| Coins", "| Modified", "| Once-per")) else l) for l in GOOD.split("\n") if not l.startswith(tuple("| " + n for n in NOT)))

def run(plan, cat=CAT, args=("--kit", str(TMP / "kit")), cmd="check"):
    (TMP / "plan.md").write_text(plan, encoding="utf-8")
    a = [sys.executable, SR, cmd, str(TMP / "plan.md")]
    if cmd == "check" and cat is not None:
        (TMP / "cat.json").write_text(json.dumps(cat), encoding="utf-8")
        a += ["--catalogue", str(TMP / "cat.json")]
    r = subprocess.run(a + (list(args) if cmd == "check" else []), capture_output=True, text=True, encoding="utf-8")
    return [l for l in r.stdout.splitlines() if l.startswith("shared-rules:")] if cmd == "check" else r.stdout.splitlines()

sub = lambda a, b: (lambda t: t.replace(a, b))
M = [
 ("good plan", lambda t: t, None),
 ("first user blank", sub("| 3 | C1 | none |", "| 3 |  | none |"), "is not a batch id"),
 ("first user with a note", sub("| 3 | C1 | none |", "| 3 | C1 (cards) | none |"), "is not a batch id"),
 ("first user is a phase id", sub("| 3 | C1 | none |", "| 3 | E1 | none |"), "is not a batch id"),
 ("owner phase heading missing", sub("#### Phase 3 — Stock", "#### Phse 3 — Stock"), 'no "#### Phase 3" block'),
 ("owner phase in no batch", sub("| S2 | 3, 4 |", "| S2 | 4 |"), "is in no batch"),
 ("tests are one word", sub("`tests/engine/stock.test.ts`: every source on an empty stock | `owners.json` `coins`", "yes | yes"), "names no test file"),
 ("bypass is one word", sub("| `owners.json` `coins` |", "| yes |"), "no bypass test"),
 ("bypass is prose", sub("| `owners.json` `coins` |", "| a write outside `stock.ts` fails |"), "names its entry"),
 ("spy names no file", sub("spy: `tests/engine/prices-spy.test.ts`", "spy: the table fails"), "spy bypass test names no test file"),
 ("owner names no functions", sub("`stock.ts`: `gainStock`; `stockOf` | 3", "somewhere; somehow | 3"), "owner needs"),
 ("phase does not name the read function", sub("`gainStock` and `stockOf`;", "`gainStock`;"), "Phase 3 does not name stockOf"),
 ("kit part without its component", sub("| `engine-core:numberParts` | Prices owner", "| `numberParts` | Prices owner"), "is not `component:export`"),
 ("kit part cell empty", sub("| C1 | none | Stock owner", "| C1 |  | Stock owner"), "is not `component:export`"),
 ("kit export unknown", lambda t: t.replace("engine-core:numberParts", "engine-core:numberPartz"), "has no numberPartz"),
 ("kit component unknown", lambda t: t.replace("engine-core:numberParts", "engine-kore:numberParts"), "no component engine-kore"),
 ("kit part not on Must use", sub("Must use: engine-core:numberParts, turn-flow:markLimit", "Must use: turn-flow:markLimit"), "missing from Batch S2 Must use"),
 ("owner batch not before the first user", sub("| C1 | E1 | Sonnet | S2 |", "| C1 | E1 | Sonnet | S1 |"), "is not before C1"),
 ("game owner cites no build-own row", sub("| none | Stock owner |", "| none | — |"), "cites no build-own row"),
 ("build-own row unknown", sub("| none | Stock owner |", "| none | Coin purse |"), "is not a first cell of the build-own table"),
 ("no game sheet line", sub("(IX-01) | What can run out |", "(IX-01) | — |"), "no game sheet line"),
 ("game sheet line unknown", sub("(IX-01) | What can run out |", "(IX-01) | What may run dry |"), "is not a line of the game sheet"),
 ("game sheet line answered not in this game", sub("(IX-01) | What can run out |", "(IX-01) | Dice |"), "not in this game"),
 ("game sheet names a part the row drops", lambda t: t.replace("| `card-language` | game code | `card-language` `gainResource` keeps", "| none | game code | the pack keeps"), "name none of them"),
 ("game sheet names two parts and the row one", sub("| `engine-core` (`numberParts`) |", "| `engine-core` (`numberParts`), `card-language` |"), None),
 ("fixed row missing", lambda t: "\n".join(l for l in t.split("\n") if not l.startswith("| Final scoring")), 'no row for "final scoring"'),
 ("not in this game without a reason", sub("| Final scoring | — | — | not in this game: nothing in this small game does that |", "| Final scoring | — | — | not in this game: no |"), "six words"),
 ("not in this game on an icon row", sub("`stock.ts`: `gainStock`; `stockOf` | 3", "not in this game: nothing in this small game does that | 3"), "only the nine fixed rows"),
 ("interaction not cited", sub("Modified costs (IX-02)", "Modified costs"), "IX-02 (Build cost) is cited by no"),
 ("shared code without a row", sub("Coins `{coin}`", "Coins"), "{coin} comes from 2 families"),
 ("preamble lacks an owner function", sub("  Coins: `stock.ts`: `gainStock`; `stockOf`\n", ""), "shared preamble does not name gainStock"),
 ("row with a missing cell", sub("| `owners.json` `limits` |\n", "|\n"), "cells, the header has"),
 ("pending owner", sub("`limits.ts`: `claimLimit`; `limitOpen`", "pending: audit F6"), "owner pending"),
 ("no table", lambda t: t.replace("| Quantity (codes) |", "| Amount |"), "no Shared rules table"),
 ("table inside a code fence only", lambda t: t.replace("### 4.14 Shared rules\n", "### 4.14 Shared rules\n\n```markdown").replace("\n\n### 11.2", "\n```\n\n### 11.2"), "no Shared rules table"),
]
bad = 0
def report(name, out, want):
    global bad
    ok = (not out) if want is None else any(want in l for l in out)
    bad += not ok
    print("ok  " if ok else "FAIL", name, "|", len(out), "|", (out[0][:150] if out else ""))
for name, f, want in M: report(name, run(f(GOOD)), want)
report("range of interactions", run(GOOD.replace("(IX-01)", "(IX-01..IX-02)").replace("Modified costs (IX-02)", "Modified costs")), None)
report("pending owner with --pending-ok", run(GOOD.replace("`limits.ts`: `claimLimit`; `limitOpen`", "pending: audit F6"), args=("--kit", str(TMP / "kit"), "--pending-ok")), None)
report("no --kit", run(GOOD, args=()), "pass --kit")
report("no --catalogue", run(GOOD, cat=None), "pass --catalogue")
report("--no-catalogue", run(GOOD, cat=None, args=("--kit", str(TMP / "kit"), "--no-catalogue")), None)
report("catalogue read no clause", run(GOOD, cat={"clauses": [{"id": "a#1", "text": "Gain 2 {coin}."}], "interactions": CAT["interactions"]}), "no clause read")
report("catalogue clauses without ids are read", run(GOOD.replace("Coins `{coin}`", "Coins"), cat={"faces": [{"family": "a", "text": "{coin}"}, {"family": "b", "text": "{coin}"}], "interactions": CAT["interactions"]}), "{coin} comes from 2 families")
report("catalogue without interactions", run(GOOD, cat={"clauses": CAT["clauses"]}), 'no "interactions" list')
report("interactions without ids", run(GOOD, cat={"clauses": CAT["clauses"], "interactions": [{"id": "a#1", "changes": "cost"}]}), 'without id "IX-nn"')
report("interaction groups named by changes", run(GOOD, cat={"clauses": CAT["clauses"], "interactions": [{"id": "IX-01", "changes": "Coin gains"}, {"id": "IX-02", "changes": "Build cost"}]}), None)
report("table before 7 Dec without the flag", run(OLD), 'no "game sheet line" column')
report("table before 7 Dec with --links-optional", run(OLD, args=("--links-optional",)), None)
report("table before 7 Dec: first user blank still fails", run(OLD.replace("| 3 | C1 | none |", "| 3 |  | none |"), args=("--links-optional",)), "is not a batch id")
out = run(GOOD, cmd="owners")
ok = len(out) == 3 and "gainStock" in out[0]
bad += not ok
print("ok  " if ok else "FAIL", "owners prints one line per live row |", len(out))
out = run(GOOD, cmd="matrix") if False else subprocess.run([sys.executable, SR, "matrix", str(TMP / "cat.json")], capture_output=True, text=True, encoding="utf-8").stdout.splitlines()
ok = bool(out) and out[0].startswith("{coin}\t2")
bad += not ok
print("ok  " if ok else "FAIL", "matrix lists the shared code first |", len(out))
shutil.rmtree(TMP, ignore_errors=True)
sys.exit(1 if bad else 0)
