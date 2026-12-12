"""Cases for plancheck.py's kit: checks. Run: python test_kit_checks.py  (needs a game-kit checkout that has tag v0.227.1)."""
import os, shutil, subprocess, sys, tempfile
from pathlib import Path
PC = str(Path(__file__).resolve().parent / "plancheck.py")
TMP = tempfile.mkdtemp(prefix="kitchecks-")
L = ["Who the player controls", "What can run out", "Clocks and tracks", "The phase list", "Where the opposition comes from", "Dice", "Positions", "Numbers several cards change", "Costs and payment", "May an effect be offered", "Lasting effects and status", "Triggers and windows", "Cards as data", "Hidden information", "Objectives and scoring", "Set-up picks", "Between games", "Loading the content", "Attacks and damage", "Tokens and markers", "Levels and upgrades", "Markets and rows"]
SHEET = "| Game sheet line | Answer | Kit part or build-own row |\n|---|---|---|\n" + "".join(f"| {t} | {'not in this game' if i % 4 == 3 else 'one hero'} | {'' if i % 4 == 3 else '`player-board`'} |\n" for i, t in enumerate(L))
GOOD = r"""# Plan v2.0.0

### 4.11 Reuse map

**Kit pin:** `C:\projects\game-kit`, tag v0.227.1.

| Layer | Kind | Source | What the game supplies or changes | Phase |
|---|---|---|---|---|
| Kernel | Pull | `engine-core` (`timing.md`, `layered`) | state | 1 |
| Effect language | Pull | `card-language` (`cardPack`) | verbs | 3 |
| Walled grid | **Kit phase, new** | `grid-map` (new) | cells | GK530 |
| Map | Pull | `board-model`, `grid-map` | spaces | 2 |
| Spy movement | New | game code | the arrow deck | 5 |
| Greedy player | Pattern | the kit's note | scores | 7 |

SHEETHERE
| What the game builds | Words searched in the kit | Nearest kit part | Verdict | Register id or refusal |
|---|---|---|---|---|
| Spy movement | "arrow deck"; "movement deck" | `automa` | game code | `automa` picks among legal answers; this deck moves a piece by printed arrows |
| Greedy player | "greedy"; "look ahead" | `opponent` | candidate | K424 |
| Walled grid | "grid"; "line of sight" | `board-model` | kit phase | K530 |
| Game verbs: none | 12 clauses, 12 covered by the pack | - | - | - |

**Kit steward's reply (21 Nov 2026):**
> Spy movement: game code. Greedy player: candidate K424. Walled grid: kit phase K530.

### 5.14 Modifier order

| Quantity | Applied in this order | Floors and caps | Read or paid at | Kit function or build-own row | AR |
|---|---|---|---|---|---|
| Roll | set, add | floor 1 | the roll | `layered` | `AR-001` |

#### Phase GK530 — game-kit: grid-map

x
""".replace("SHEETHERE", SHEET)
FIT = "| row | verdict |\n|---|---|\n| Spy movement | truly this game's |\n| Greedy player | candidate |\n| Walled grid | kit phase |\n"


def run(text, fit=FIT, extra=()):
    d = os.path.join(TMP, "m", "docs")
    shutil.rmtree(os.path.join(TMP, "m"), ignore_errors=True)
    os.makedirs(os.path.join(d, "plan-review"))
    open(os.path.join(d, "P.md"), "w", encoding="utf-8").write(text)
    if fit is not None:
        open(os.path.join(d, "plan-review", "kit-fit.md"), "w", encoding="utf-8").write(fit)
    r = subprocess.run([sys.executable, PC, os.path.join(d, "P.md"), "--sessions-optional", "--depth-optional", "--cards-optional", *extra],
                       capture_output=True, text=True, encoding="utf-8", errors="replace", env={**os.environ, "PYTHONIOENCODING": "utf-8"})
    if r.stderr.strip():
        print("STDERR", r.stderr.strip().splitlines()[-1])
    return [l for l in r.stdout.splitlines() if l.startswith("PROBLEM kit:")]


REPLY = "**Kit steward's reply (21 Nov 2026):**"
M = [  # name, change, words expected in a problem (None: no kit problem)
 ("good plan", lambda t: t, None),
 ("kind game-owned", lambda t: t.replace("| Spy movement | New |", "| Spy movement | Game-owned |"), "has Kind"),
 ("port without build-own row", lambda t: t.replace("| Greedy player | Pattern |", "| Other thing | Port |"), "Port row 'Other thing' is not in the build-own"),
 ("pull, wrong name outside parentheses", lambda t: t.replace("`engine-core` (", "`engine-core`, `dice-oddz` ("), "`dice-oddz`"),
 ("pull, only a wrong name", lambda t: t.replace("| `engine-core` (`timing.md`, `layered`) |", "| Kernel (`enginecore`) |"), "names no kit part"),
 ("pull written as title (folder)", lambda t: t.replace("| `engine-core` (`timing.md`, `layered`) |", "| Game rules engine core (`engine-core`) |"), None),
 ("pull of the part its own kit phase builds", lambda t: t.replace("| `board-model`, `grid-map` |", "| `grid-map` |"), None),
 ("another version before the pin", lambda t: t.replace("**Kit pin:**", "Since v0.2.1 the kernel exists. At this stage the plan is v9.9.9.\n\n**Kit pin:**"), None),
 ("no pin at all", lambda t: t.replace(", tag v0.227.1", ""), "names no kit pin"),
 ("kit phase row without a GK heading", lambda t: t.replace("| cells | GK530 |", "| cells | GK7 |"), "names no GK phase"),
 ("new kit phase without build-own row", lambda t: t.replace("| Walled grid | \"grid\"; \"line of sight\" | `board-model` | kit phase | K530 |\n", ""), "Kit phase row 'Walled grid' is not in the build-own"),
 ("sheet line missing", lambda t: t.replace("| Dice | one hero | `player-board` |\n", ""), "no row for the line 'dice'"),
 ("sheet third cell empty", lambda t: t.replace("| Positions | one hero | `player-board` |", "| Positions | one hero | |"), "names no kit part"),
 ("sheet third cell n/a", lambda t: t.replace("| Positions | one hero | `player-board` |", "| Positions | n/a | n/a |"), "names no kit part"),
 ("verdict word buried", lambda t: t.replace("| `opponent` | candidate | K424 |", "| `opponent` | undecided, not a candidate yet | K424 |"), "has no verdict"),
 ("one phrasing", lambda t: t.replace('"greedy"; "look ahead"', "greedy"), "fewer than two phrasings"),
 ("words searched is a semicolon", lambda t: t.replace('"greedy"; "look ahead"', ";"), "fewer than two phrasings"),
 ("candidate without id", lambda t: t.replace("| candidate | K424 |", "| candidate | soon |"), "no kit row id"),
 ("game code with a short reason", lambda t: t.replace("`automa` picks among legal answers; this deck moves a piece by printed arrows", "n/a"), "six words"),
 ("kit phase verdict without GK heading", lambda t: t.replace("| kit phase | K530 |", "| kit phase | K531 |"), "no 'Phase GK531'"),
 ("another none row", lambda t: t.replace("| Game verbs: none |", "| Engine modules: none | - | - | - | - |\n| Game verbs: none |"), "may say none"),
 ("game verbs none without counts", lambda t: t.replace("12 clauses, 12 covered by the pack", "-"), "no counts"),
 ("no reply label", lambda t: t.replace(REPLY, "Reply:"), "Kit steward's reply"),
 ("reply label with nothing under it", lambda t: t.replace("> Spy movement: game code.", "Spy movement: game code."), "Kit steward's reply"),
 ("reply label with a typographic apostrophe", lambda t: t.replace("Kit steward's reply", "Kit steward’s reply"), None),
 ("every row says steward not asked", lambda t: t.replace("by printed arrows |", "by printed arrows; steward not asked |").replace("| K424 |", "| steward not asked |").replace("| kit phase | K530 |", "| kit phase | steward not asked |").replace(REPLY, "x"), None),
 ("modifier row names no function", lambda t: t.replace("| `layered` | `AR-001` |", "| the engine | `AR-001` |"), "Modifier order: row 'Roll'"),
 ("hyphenated verdict", lambda t: t.replace("| game code |", "| Game-code |"), None),
 ("table inside a code fence", lambda t: t.replace(REPLY, "```\n| Layer | Kind | Source |\n|---|---|---|\n| Example | New | x |\n```\n\n" + REPLY), None),
 ("second table with a Kind column", lambda t: t.replace(REPLY, "| Kit phase | Kind |\n|---|---|\n| GK530 | new |\n\n" + REPLY), None),
]
bad = 0
for name, f, want in M:
    out = run(f(GOOD))
    ok = (not out) if want is None else any(want in l for l in out)
    bad += not ok
    print("ok  " if ok else "FAIL", name, "|", len(out), "|", out[0][:140] if out else "")
for name, out, want in (("empty kit-fit file", run(GOOD, fit=""), "missing or empty"), ("kit-fit lacks a row", run(GOOD, fit="| Spy movement | x |\n"), "no line for the build-own row"),
                        ("no kit-fit file", run(GOOD, fit=None), "missing or empty")):
    ok = any(want in l for l in out)
    bad += not ok
    print("ok  " if ok else "FAIL", name, "|", len(out))
out = run(GOOD.replace("| candidate | K424 |", "| candidate | soon |"), extra=("--kit-optional",))
bad += bool(out)
print("ok  " if not out else "FAIL", "--kit-optional gives no problem |", len(out))
shutil.rmtree(TMP, ignore_errors=True)
sys.exit(1 if bad else 0)
