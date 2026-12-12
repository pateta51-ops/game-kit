"""Consistency checks for a board-game build plan (Markdown), game-independent.

Checks:
- balanced code fences;
- every table-of-contents anchor `](#...)` names a heading;
- every section reference (§N.N) resolves to a numbered heading;
- every table row has the header's column count, and no code span inside a table holds an unescaped pipe;
- every ```json block parses;
- IDs are defined once: an ID is "defined" where it appears bolded (**ABC-01**) or as the first cell of a table row,
  anywhere outside the scenario catalogue (rules, interpretations IR-nn, invariants INV-nn, decisions Dn, leads L-nn,
  VERIFY V-nn, exceptions CARD-nnn...). An ID defined more than once is reported;
- every ID a scenario cites (the second column of the scenario catalogue tables) is defined; ranges (`SET-01…11`,
  `SET-01–SET-11`), slash lists (`ACT-01/02/05`) and family wildcards (`RSH-*`) are expanded or matched;
- every scenario (SC-...) is referenced by some phase in the implementation-phases section. A numeric scenario ID
  may end in one lowercase letter. SC-10 and SC-10b are separate IDs in rows and citations;
- the session plan: every phase heading ("#### Phase N — ...") in the implementation-phases section appears in exactly
  one batch row of the session-plan summary table (first column the batch id, a "Phases" column with comma-separated
  phase ids, ranges like `2–4` allowed), every batch names a phase that exists, and every row has a non-empty "Model"
  cell and a "Confidence" cell holding a percentage; the Worker, Touches, Gate and Owner columns are filled (a NOTE,
  not a problem, when an older plan lacks a column);
- every experience feature (XP-nn) defined in the plan names an existing phase or "Roadmap" in the last cell of its
  table row, or is cited in the phases section or under a Roadmap heading;
- test depth (problems prefixed "depth:"; with --depth-optional they are NOTEs, for a plan written before 18 Nov 2026):
  the card-test section ("Card-language test programme") names expectNotOffered and has a depth table (columns
  Family, Full resolve, Poor setup) whose every row has a full-resolve depth and names expectNotOffered or
  expectNotFired in its Poor setup cell; the Definition of Done names expectNotOffered, "default-off" and
  "LLM playtest"; the test-layers section ("Layers") names "LLM playtest"; a phase block in the phases section names
  llm-playtester; the shared preamble names e2e and heavy (the machine queue);
- card encoding (problems prefixed "cards:"; with --cards-optional they are NOTEs, for a plan written before 20 Nov 2026
  only): the catalogue file exists (--catalogue PATH, else cards/catalogue.json beside the plan; contract
  {"summary": {"clauses": <int>}, "patterns": [{"id": "P-01", ...}, ...]}); the plan names ar-map.md; a "Modifier order"
  heading whose table rows each hold an AR-n or IR-n id (header and separator rows, and rows starting "<", skipped); the
  card-test section names cardCase and "interaction"; a "Screen-text scan" heading; the Definition of Done names
  cards:check, cards:screen and cards:whole-game; a phase block names cards:whole-game; the session table has Clauses
  and Patterns columns, no row over --max-clauses (default 40) clauses or --max-patterns (default 10) patterns (ids
  comma-separated), the Clauses cells sum to the catalogue's summary.clauses, and every catalogue pattern id is in a
  Patterns cell;
- game-kit reuse (problems prefixed "kit:"; with --kit-optional they are NOTEs, for a plan written before 21 Nov 2026
  only), read from the section whose heading contains "Reuse map" (--reuse TEXT), tables inside code fences skipped
  (cases: test_kit_checks.py beside this file):
  * the reuse map is each table whose header has Layer, Kind and Source cells; every Kind starts with Pull, Kit phase,
    Pattern, Port or New. A Pull row names in backticks at least one component available at the pin, at a declared
    planned pull tag at or above the pin, or from a Kit phase row. With a kit checkout, declare a planned tag on a
    standalone prose line such as S01 pulls v0.227.2. Fenced examples are ignored. A backticked name matching
    [a-z0-9]+(?:-[a-z0-9]+)* outside parentheses must resolve when the tag inventories are available. The pin is
    the first vX.Y.Z on a visible line of the section that says pin, pinned or tag as a word, excluding planned pull lines,
    else kit/kit.lock.json's ref, else the first visible vX.Y.Z of the section. Fenced lines never supply the pin.
    Pull rows with no pin at all are a problem. A NOTE
    always says whether the Pull rows were checked and against which tag. With no kit checkout (--kit PATH, $KIT_DIR,
    the checkout holding this script, ~/game-kit), the Pull rows are checked against the game's locked copy (K568):
    kit/ beside the plan's docs folder, or the folder holding this script, when it holds kit.lock.json; its parts are
    the lock's components, the folders holding component.json and every component kit/CATALOG.md lists (the whole
    kit at the lock's tag); a plan pin other than the lock's ref is a NOTE. A Kit phase row names a GK<n> that is a
    "Phase GK<n>" heading, and a new kit phase also has a build-own row;
  * a game sheet table (a header cell names "Game sheet") with a row for each of the sheet's 22 questions
    (SHEET_QUESTIONS; always asked for, K584), each with an answer, and with a backticked kit part or the words "build-own" in its third cell
    unless the answer starts "not in this game"; more than half the lines absent is a NOTE;
  * a build-own table (a header cell names "What the game builds"; columns: what, words searched, nearest kit part,
    verdict, register id or refusal) with a row for every New, Port and Pattern row of the reuse map by its Layer text,
    and a row starting "Game verbs" when a Source cell of the map names card-language or a heading contains "Effect
    language" (one "Game verbs: none" row is allowed, with the coverage diff's counts in its second cell); K690: a row
    starting "Screen" when a heading starts "Phase UC" or "Phase U<n>", "Motion" for "Phase V"/"Phase V<n>", "Sound"
    for "Phase AU"/"Phase AU<n>" ("Screen: none", "Motion: none" or "Sound: none" alone of its kind, with a reason of
    six words or more, is allowed). Every other
    row: two phrasings searched (two parts around a ";", or two quoted or backticked strings); a verdict cell that
    starts with kit phase, candidate or game code; for kit phase and candidate a K<n> id or "steward not asked" in the
    last cell; for game code a reason of six words or more; a kit phase with K<n> needs a "Phase GK<n>" heading;
  * the kit-fit review (plan-review/kit-fit.md beside the plan) exists, is not empty and names every build-own row;
  * a line starting "Kit steward's reply (" with a ">" line within the next three, unless every build-own row says
    "steward not asked";
  * every Modifier order row holds a backticked name or the words "build-own", in its "Kit function" cell when the
    table has one;
  * K914, the kit map (a header cell names "Kit map"; columns: game sheet line, answer, order, what the part brings,
    core action, checked at): required when package.json beside the docs folder has kit.rules >= 3, checked below
    that when the table is there. A row for every game sheet line that is in this game; an answer that starts with
    in the kit, partly or gap; an in-the-kit or partly row names `part:export` orders that a batch's Must use line
    carries and says what the part brings; a gap row names its build-own row; the last cell holds the kit tag the
    row was checked at, or "librarian not asked" with a kit-fit review line that names the row and its re-checked
    answer; a row with a core action has an "Adoption: <part>:<export> | <action> | <expected result> |
    tests/<file>.test.ts" line in a batch block whose Must use line orders that export;
  * K584, the mechanics map (kit/recipes/mechanics.md beside the plan's docs folder, or --map PATH; skipped when the
    file is missing or with --sheet-optional): its lines sit under "## <question>" headings. Warnings only, never a
    problem: a sheet row answering "not in this game", or build-own with no backticked part, while the map has a built
    line (a part, whole or partly, not pending) under that question, naming those lines' first phrases; a sheet row
    whose backticked parts no map line under its question names; a plan with no game sheet table (one WARN). The map's
    lines need no row of their own (the K531 and K567 failure is gone);
  * a build-own row whose verdict is candidate and whose K<n> is a row the kit's docs/plan/K<n>.md marks "state: done"
    gets a WARN naming the part that closed it (its docs/mechanics.json line, else the row's first backticked name or
    leading "name:");

- shared rules (problems prefixed "shared:"; with --shared-optional they are NOTEs, for a plan written before 6 Dec 2026):
  the template §4.14 table has the fixed quantities, owner functions, owner phase and first-user batch dependency,
  kit parts, combination and bypass tests, game sheet and build-own links, and owners in the shared preamble.
  The catalogue (--catalogue PATH, else cards/catalogue.json beside the plan) supplies icon codes shared by multiple
  card families and interaction IDs. Use --no-catalogue for a game with no printed card text. --kit PATH checks
  the kit parts and their names against a checkout or a locked copy; an installed kit is used when available.
  --pending-ok accepts pending owners. --links-optional accepts a table written before 7 Dec 2026 with the older
  columns and checks.
  Legacy name checks are textual only, not public-export or pin evidence. --public-exports requires --kit pointing
  to a Git checkout, Node and TypeScript. It resolves public symbols from the pinned tag's index.ts or catalog entry
  metadata, including reexports. A planned tag applies only after an unambiguous predecessor in the owner's batch
  dependency chain. Notes distinguish installed, declared-only and planned-not-installed results. Unavailable tags,
  unreadable metadata and compiler failures are problems. Cannot combine with --shared-optional.
- strict applicability (--applicability PATH): a version 1 JSON profile requires cards and llmPlaytest and accepts
  optional sharedRules and kitMap. Each entry has mode "required" or "none". Mode "none" needs a nonblank reason.
  sharedRules with mode "none" excludes the shared-rules checks. If omitted, shared-rules checks run by default.
  kitMap with mode "none" excludes only the K914 demand for a kit map table under kit.rules >= 3, for a plan that is
  not a game's build plan (the scaffold's starter plan). It is refused on a file named BUILD_PLAN*.md and on a plan
  that carries a kit map table. If omitted, the kit map is required as kit.rules says.

Extraction (prints and exits, no checks):
  --section 5.3   one numbered section
  --batch S4      a worker's order: the shared preamble, the batch block, its phase blocks, and the line ranges of
                  the sections those phases list under "Read first"
  --owners        the shared rule owner lines for the shared preamble
  --context       with --batch, the source-qualified reading (K899); without it --batch prints the legacy navigation
  --strict-refs   with --batch, fail missing/ambiguous mandatory reading references
  --packet       with --batch, exact source excerpts; --packet-manifest for fingerprints and ranges
  --context-report / --context-budget N   report selected characters; fail rather than truncate required text
  --packet-check FILE   regenerate and compare a saved packet manifest

Checks, continued:
- with --sessions-optional: a plan with no session-plan heading is not a problem (the session checks still run when
  the heading is there);
- with --scenarios-end TEXT: the scenario catalogue runs up to the heading for TEXT, so sibling headings that continue
  it ("10.4.1 ...") are read too;
- with --cover TEXT: every id defined in the section for TEXT (bolded, or first in a table row when its family
  is in --cover-rows IR,ICON; a word may end the id, as in ICON-TRAIN) appears in the scenario catalogue;
  --cover-skip P2,XP leaves out those families;
- with --tsc: the ```ts blocks of the type-definitions section compile under strict flags (needs `tsc` on PATH or in
  ./node_modules/.bin). --types "A;B..C;D" compiles several sections as one file, in the order given; "B..C" runs
  from the heading for B up to the heading for C. --tsc-stub TEXT adds TEXT as a last line (a type the plan leaves
  to the code). --tsc-at DIR compiles the blocks as a file inside DIR (a folder of the game checkout, such as
  src/engine/types) instead of a temp folder, so relative imports like ../../kit/engine-core/index.ts resolve.
  --tsc-prelude FILE prepends TypeScript and removes an optional // stand-in:start ... // stand-in:end block.
  --tsc-assert FILE type-checks a companion file that can import the contract as 'plancheck-contract'. Both files'
  imports resolve from the compile folder; pass their filenames relative to the command's working directory.

Sections are found by heading keywords (case-insensitive); override them if your plan names them differently:
  --scenarios "Scenario catalogue"  --phases "Implementation phases"  --types "Type definitions"
  --sessions "Session plan"  --cards "Card-language test programme"  --done "Definition of Done"  --layers "Layers"

Warnings (never fail; skipped quietly when no game-kit checkout is found: --kit PATH, else $KIT_DIR, the checkout holding this script or
~/game-kit): the kit pin (kit/kit.lock.json beside the plan's docs folder, else a "kit ... pin ... vX.Y.Z" line) is 5+
minor versions behind the latest kit tag; a "Phase GKnn" heading or its "targets" lines name a K row that the kit's
docs/PLAN.md marks done.

Usage: python plancheck.py docs/BUILD_PLAN.md [--tsc] [--scenarios TEXT] [--phases TEXT] [--types TEXT] [--tsc-stub TEXT]
       [--sessions TEXT] [--sessions-optional] [--scenarios-end TEXT] [--cover TEXT] [--cover-rows A,B]
       [--cover-skip A,B] [--tsc-at DIR] [--tsc-prelude FILE] [--tsc-assert FILE] [--cards TEXT] [--done TEXT] [--layers TEXT] [--depth-optional]
       [--cards-optional] [--catalogue PATH] [--max-clauses N] [--max-patterns N] [--kit-optional] [--reuse TEXT] [--kit PATH]
       [--map PATH] [--sheet-optional] [--applicability PATH] [--shared-optional] [--links-optional]
       [--no-catalogue] [--pending-ok]
Exit code 0 when no problems were found.
"""
from __future__ import annotations

import contextlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from unicodedata import category

# An ID: uppercase family segments, then a number. Examples: KW-ACQ-02, BOT-RES-10, SET-01, IR-07, INV-03, V-12,
# CARD-001, L-05. Lowercase-free so prose words never match.
ID = r"(?:[A-Z][A-Z0-9]*-)+\d{1,3}"
LETTERED_SCENARIO_ID = r"SC-(?:[A-Z][A-Z0-9]*-)*[0-9]+[a-z]"
SCENARIO_ROW_ID = rf"(?:SC-[A-Z0-9-]+|{LETTERED_SCENARIO_ID})"
RANGE_CHARS = "…–-"
ID_REFERENCE = re.compile(rf"\b(?:(?<!-)({LETTERED_SCENARIO_ID})|"
                          rf"((?:[A-Z][A-Z0-9]*-)+)(\d+)((?:/\d+)*)(?:\s*[{RANGE_CHARS}]\s*(?:\2)?(\d+))?)(?![\w-])")
# Source citations look like ids (FAQ #1, RB p.12) but are not; strip them before scanning a scenario's rules cell.
CITATION = re.compile(r"\b[A-Z]{2,5}\s*#[\d–\-/, ]+|\b[A-Z]{2,4} pp?\.[\d–\-, ]+")


def safe_console() -> None:
    """A Windows console in a legacy code page cannot print § or …: replace what it cannot encode, never crash."""
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(errors="replace")  # type: ignore[union-attr]
        except (AttributeError, ValueError):
            pass


def anchor(h: str) -> str:
    a = re.sub(r"[^\w\- ]", "", h.strip().lower())
    return a.replace(" ", "-")


def opt(name: str, default: str) -> str:
    if name in sys.argv:
        i = sys.argv.index(name)
        if i + 1 < len(sys.argv):
            return sys.argv[i + 1]
    return default


def applicability() -> dict | None:
    if "--applicability" not in sys.argv:
        return None
    incompatible = {"--cards-optional", "--depth-optional", "--kit-optional", "--sessions-optional", "--sheet-optional",
                    "--shared-optional", "--links-optional", "--cover-skip", "--skip-without-python", "--section", "--batch"} & set(sys.argv)
    if incompatible:
        raise ValueError("cannot combine --applicability with " + ", ".join(sorted(incompatible)))
    value = opt("--applicability", "")
    if sys.argv.count("--applicability") != 1 or not value or value.startswith("--"):
        raise ValueError("--applicability needs exactly one file")
    def unique(pairs):
        out = {}
        for key, val in pairs:
            if key in out:
                raise ValueError("duplicate key " + key)
            out[key] = val
        return out
    data = json.loads(Path(value).read_text(encoding="utf-8"), object_pairs_hook=unique)
    required = {"version", "cards", "llmPlaytest"}
    if (not isinstance(data, dict) or not required <= data.keys() <= required | {"sharedRules", "kitMap"}
            or type(data["version"]) is not int or data["version"] != 1):
        raise ValueError("expected version 1 with cards and llmPlaytest and optionally sharedRules and kitMap")
    for key in sorted(data.keys() - {"version"}):
        part = data[key]
        if (not isinstance(part, dict) or "mode" not in part or set(part) - {"mode", "reason"}
                or part["mode"] not in ("required", "none")):
            raise ValueError(key + " needs mode required or none; only mode and reason are allowed")
        if (part["mode"] == "none" or "reason" in part) and (not isinstance(part.get("reason"), str) or not part["reason"].strip()):
            raise ValueError(key + " needs a nonblank reason")
    return data


QUOTE = re.compile(r"^ {0,3}> ?")
ITEM = re.compile(r"^ {0,3}(?:[-+*]|\d{1,9}[.)])( +)")
BLOCK_START = re.compile(r"^ {0,3}(?:#{1,6}(?:[ \t]|$)|`{3,}[^`]*$|~{3,}|<!--|>|"
                         r"(?:[-+*]|1[.)])[ \t]|(?:=+|-+)[ \t]*$|(?:\*[ \t]*){3,}$|(?:_[ \t]*){3,}$)")
HTML_BLANK = re.compile(r"^[ \t]*$")
HTML_TAGS = ("address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|"
             "dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|"
             "main|menu|menuitem|nav|noframes|ol|optgroup|option|p|param|section|source|summary|table|tbody|td|tfoot|th|thead|"
             "title|tr|track|ul")
HTML_BLOCKS = (
    (re.compile(r"^ {0,3}<(?:pre|script|style|textarea)(?=[ \t]|>|$)", re.I), re.compile(r"</(?:pre|script|style|textarea)>", re.I)),
    (re.compile(r"^ {0,3}<!--"), re.compile(r"-->")),
    (re.compile(r"^ {0,3}<\?"), re.compile(r"\?>")),
    (re.compile(r"^ {0,3}<![A-Z]"), re.compile(r">")),
    (re.compile(r"^ {0,3}<!\[CDATA\["), re.compile(r"\]\]>")),
    (re.compile(r"^ {0,3}</?(?:" + HTML_TAGS + r")(?=[ \t]|/?>|$)", re.I), HTML_BLANK),
)
HTML_ATTR = r'''[A-Za-z_:][A-Za-z0-9_.:-]*(?:[ \t\n]*=[ \t\n]*(?:"[^"]*"|'[^']*'|[^ \t\n"'=<>`]+))?'''
INLINE_HTML = re.compile(r"(?:</[A-Za-z][A-Za-z0-9-]*[ \t\n]*>|<[A-Za-z][A-Za-z0-9-]*(?:[ \t\n]+"
                      + HTML_ATTR + r")*[ \t\n]*/?>)")
HTML_TAG = re.compile(r"^ {0,3}" + INLINE_HTML.pattern + r"[ \t]*$")
LINK_ESCAPE = r"(?:\\[!-/:-@\[-`{-~]|\\(?![!-/:-@\[-`{-~]))"
REF_LABEL_LIMIT = 999
LINK_LABEL = r"\[((?:" + LINK_ESCAPE + r"|[^\[\]\\]){0," + str(REF_LABEL_LIMIT) + r"})\]"
LINK_PAD = r"[ \t]*(?:\n[ \t]*)?"
LINK_SPACE = r"(?:[ \t]+|[ \t]*\n[ \t]*)"
LINK_CHAR = r"(?:[^\\()\x00-\x20\x7f]|" + LINK_ESCAPE + ")"
LINK_DEST = LINK_CHAR
for _ in range(3):
    LINK_DEST = r"(?:" + LINK_CHAR + r"|\(" + LINK_DEST + r"*\))"
LINK_DEST = r"(?P<dest><(?:[^<>\n\\]|" + LINK_ESCAPE + r")*>|(?!<)" + LINK_DEST + r"+)"
LINK_TITLE = r"""(?P<title>"(?:[^"\\]|{escape})*"|'(?:[^'\\]|{escape})*'|\((?:[^()\\]|{escape})*\))""".format(escape=LINK_ESCAPE)
INLINE_LINK = re.compile(r"\(" + LINK_PAD + r"(?:" + LINK_DEST + r")?(?:" + LINK_SPACE + LINK_TITLE + r")?" + LINK_PAD + r"\)")
REF_DEF = re.compile(r" {0,3}" + LINK_LABEL + ":" + LINK_PAD + LINK_DEST + "(?:" + LINK_SPACE + LINK_TITLE + r")?[ \t]*(?=\n|$)")
REF_LABEL = re.compile(LINK_LABEL)


def html_block_end(body: str, paragraph: bool) -> re.Pattern[str] | None:
    if not re.match(r"^ {0,3}<", body):
        return None
    for start, end in HTML_BLOCKS:
        if start.match(body):
            return end
    return HTML_BLANK if not paragraph and HTML_TAG.match(body) else None


def match_containers(raw: str, containers: list[int | None]) -> tuple[str, int]:
    body = raw.expandtabs(4)
    for depth, width in enumerate(containers):
        if width is None:
            marker = QUOTE.match(body)
            if not marker:
                return body, depth
            body = body[marker.end():]
        elif body.startswith(" " * width) or not body.strip():
            body = body[width:]
        else:
            return body, depth
    return body, len(containers)


def inline_lines(lines: list[str], row: int, containers: list[int | None]):
    for i in range(row, len(lines)):
        raw = lines[i]
        if i != row:
            body, depth = match_containers(raw, containers)
            if (not body.strip() or BLOCK_START.match(body) or html_block_end(body, True) or body.lstrip().startswith("|")
                    or (depth < len(containers) and ITEM.match(body))):
                break
        yield i, raw


def inline_end(lines: list[str], row: int, start: int, ticks: int, containers: list[int | None]) -> tuple[int, int] | None:
    runs = re.compile(r"`+")
    for i, raw in inline_lines(lines, row, containers):
        offset = start if i == row else 0
        if ticks:
            for run in runs.finditer(raw, offset):
                if len(run[0]) == ticks:
                    return i, run.end()
        elif (end := raw.find("-->", offset)) >= 0:
            return i, end + 3
    return None


def raw_offset(raw: str, body: str) -> int:
    prefix = len(raw.expandtabs(4)) - len(body)
    column, offset = 0, 0
    while column < prefix:
        column += 4 - column % 4 if raw[offset] == "\t" else 1
        offset += 1
    return offset


def inline_match(lines: list[str], row: int, start: int, containers: list[int | None], pattern: re.Pattern[str]):
    text, result = "", None
    for i, raw in inline_lines(lines, row, containers):
        offset = start if i == row else 0
        if i != row and containers:
            offset = raw_offset(raw, match_containers(raw, containers)[0])
        before = len(text)
        text += raw[offset:] + "\n"
        if (match := pattern.match(text)) and match.end() > before:
            result = (i, offset + match.end() - before, match)
            if pattern is not REF_DEF or match["title"] or i + 1 == len(lines):
                break
            next_body, _ = match_containers(lines[i + 1], containers)
            if not next_body.lstrip().startswith(('"', "'", "(")):
                break
        if pattern in (REF_LABEL, REF_DEF) and before > 2 * REF_LABEL_LIMIT + 4 and not REF_LABEL.match(text.lstrip(" ")):
            break
    return result


def inline_raw_end(lines: list[str], row: int, end: int, opening: str) -> tuple[int, int]:
    tag = re.match(r"<(style|script)(?=[ \t\n/>])", opening, re.I)
    if not tag:
        return row, end
    closer = re.compile(r"</" + tag[1] + r"[ \t]*>", re.I)
    for i in range(row, len(lines)):
        if close := closer.search(lines[i], end if i == row else 0):
            return i, close.end()
    return len(lines) - 1, len(lines[-1])


def empty_emphasis(raw: str, line: str) -> str:
    if raw == line:
        return line
    pending, chars, end = [], list(line), 0
    for run in re.finditer(r"(\\*)(\*+|_+)", raw):
        start, stop = run.span(2)
        if line[start:stop] != run[2] or len(run[1]) % 2:
            continue
        if line[end:start].strip():
            pending.clear()
        end = stop
        before, after = (raw[start-1] if start else " "), (raw[stop] if stop < len(raw) else " ")
        before_punct, after_punct = category(before)[0] in "PS", category(after)[0] in "PS"
        opens = not after.isspace() and (not after_punct or before.isspace() or before_punct)
        closes = not before.isspace() and (not before_punct or after.isspace() or after_punct)
        if run[2][0] == "_":
            opens, closes = opens and (not closes or before_punct), closes and (not opens or after_punct)
        if closes and pending and pending[-1][2] == run[2] and raw[pending[-1][1]:start].strip():
            left, right, _ = pending.pop()
            chars[left:right] = " " * (right - left)
            chars[start:stop] = " " * (stop - start)
        elif opens:
            pending.append((start, stop, run[2]))
        else:
            pending.clear()
    return "".join(chars)


def emphasis_lines(lines: list[str], projected: list[str], continuation: list[bool], offsets: list[int]) -> list[str]:
    i = 0
    while i < len(lines):
        j = i + 1
        while j < len(lines) and continuation[j]:
            j += 1
        if j == i + 1:
            projected[i] = empty_emphasis(lines[i], projected[i])
        else:
            raw = "\n".join(" " * offsets[k] + lines[k][offsets[k]:] for k in range(i, j))
            text = "\n".join(" " * offsets[k] + projected[k][offsets[k]:] for k in range(i, j))
            for k, row in enumerate(empty_emphasis(raw, text).split("\n"), i):
                projected[k] = projected[k][:offsets[k]] + row[offsets[k]:]
        i = j
    return projected


def visible_markdown(lines: list[str], *, source_links: list[dict] | None = None) -> tuple[list[str], list[tuple[int, str, str]], bool, list[str]]:
    out, blocks, content, anchors = [], [], [], []
    definitions, reference_uses, openers, brackets, masked, links = {}, [], [], [], [], []
    containers: list[int | None] = []
    fence, html = None, None
    paragraph, unclosed = False, False
    inline = re.compile(r"(\\*)(<!--|`+|</?[A-Za-z]|!?\[|\])")
    span_row, span_end = -1, 0
    hidden_row, hidden_end = -1, 0
    continuation, offsets = [False] * len(lines), [0] * len(lines)
    can_continue = False
    for i, raw in enumerate(lines):
        body, depth = match_containers(raw, containers)
        joined = can_continue and depth == len(containers)
        can_continue = False
        if html and depth < html[0]:
            html = None
        if fence and depth < fence[3]:
            unclosed, fence = True, None
        if i > max(span_row, hidden_row):
            del containers[depth:]
            while html is None and fence is None:
                if marker := QUOTE.match(body):
                    containers.append(None)
                    body = body[marker.end():]
                elif item := ITEM.match(body):
                    spaces = len(item[1])
                    width = item.start(1) + (spaces if spaces <= 4 else 1)
                    containers.append(width)
                    body = body[width:]
                else:
                    break
                paragraph, joined = False, False
        mark = re.match(r"^ {0,3}(`{3,}|~{3,})(.*)$", body)
        if fence:
            if mark and mark.group(1)[0] == fence[0][0] and len(mark.group(1)) >= len(fence[0]) and not mark.group(2).strip():
                blocks.append((fence[1], fence[2], "\n".join(content)))
                fence = None
            else:
                content.append(body if containers else raw)
            out.append(" " * len(raw))
            continue
        block_start = i > max(span_row, hidden_row)
        if html is None and block_start and (close := html_block_end(body, paragraph)):
            html = (len(containers), close)
        if html:
            if html[1].search(body):
                html = None
            paragraph = False
            out.append(" " * len(raw))
            continue
        if block_start and mark and (mark.group(1)[0] == "~" or "`" not in mark.group(2)):
            fence = (mark.group(1), i, mark.group(2).strip(), len(containers))
            content = []
            paragraph = False
            out.append(" " * len(raw))
            continue
        if block_start and not paragraph and body.startswith("    "):
            out.append(" " * len(raw))
            continue
        can_continue = bool(body.strip()) and not BLOCK_START.match(body) and not body.lstrip().startswith("|")
        continuation[i], offsets[i] = joined and can_continue, raw_offset(raw, body)
        if block_start and (not paragraph or body.lstrip().startswith("|")):
            brackets.clear()
        pos = len(raw) if i < span_row else span_end if i == span_row else 0
        if block_start and not paragraph and re.match(r"^ {0,3}\[", body):
            label = REF_LABEL.match(body.lstrip(" "))
            if not label or label.string.startswith(":", label.end()):
                if (definition := inline_match(lines, i, raw_offset(raw, body), containers, REF_DEF)) and definition[2][1].strip():
                    hidden_row, hidden_end, ref = definition
                    definitions.setdefault(" ".join(ref[1].split()).casefold(), ref['dest'])
        visible = list(raw)
        while pos < len(raw):
            if i <= hidden_row:
                stop = hidden_end if i == hidden_row else len(raw)
                visible[pos:stop] = " " * (stop - pos)
                pos, hidden_row = stop, -1 if i == hidden_row else hidden_row
            elif match := inline.search(raw, pos):
                escaped = len(match[1]) % 2
                pos = match.end()
                if match[2] == "<!--":
                    if not escaped and (end_of_comment := inline_end(lines, i, pos, 0, containers)):
                        hidden_row, hidden_end = end_of_comment
                        pos = match.start(2)
                elif match[2].startswith("<"):
                    if not escaped and (end_of_tag := inline_match(lines, i, match.start(2), containers, INLINE_HTML)):
                        hidden_row, hidden_end = inline_raw_end(lines, end_of_tag[0], end_of_tag[1], end_of_tag[2][0])
                        pos = match.start(2)
                elif match[2].endswith("["):
                    if not escaped or match[2] == "![":
                        brackets.append((i, pos - 1, match[2] == "![" and not escaped))
                elif match[2] == "]":
                    if not escaped and brackets:
                        row, col, image = brackets.pop()
                        if raw.startswith("(", pos) and (link := inline_match(lines, i, pos, containers, INLINE_LINK)):
                            hidden_row, hidden_end, target = link
                            if source_links is not None:
                                links.append((row, col - int(image), hidden_row, hidden_end, target['dest'], 'inline link'))
                            pos = match.start(2)
                            if image:
                                masked.append((row, col - 1, hidden_row, hidden_end))
                            else:
                                openers.append((row, col))
                                brackets = [item for item in brackets if item[2]]
                                if not brackets and target["dest"] and target["dest"].startswith("#") and len(target["dest"]) > 1:
                                    anchors.append(target["dest"][1:])
                        else:
                            ref = inline_match(lines, i, pos, containers, REF_LABEL) if raw.startswith("[", pos) else None
                            if ref and ref[2][1]:
                                label = ref[2][1]
                            else:
                                first = inline_match(lines, row, col, containers, REF_LABEL)
                                if not first or first[:2] != (i, pos):
                                    continue
                                label = first[2][1]
                            end_row, end = ref[:2] if ref else (i, pos)
                            reference_uses.append((" ".join(label.split()).casefold(), row, col, image, i, match.start(2), end_row, end, ref is not None))
                elif (width_of_span := len(match[2]) - escaped) and (end_of_span := inline_end(lines, i, pos, width_of_span, containers)):
                    span_row, span_end = end_of_span
                    pos = span_end if i == span_row else len(raw)
            else:
                break
        out.append("".join(visible))
        paragraph = bool(out[-1].strip()) and not re.match(r"^ {0,3}(?:#{1,6}\s|\||[-_*=]{3,}\s*$)", body)
    for label, row, start, image, close_row, close, end_row, end, explicit in reference_uses:
        if source_links is not None and (label in definitions or explicit):
            links.append((row, start - int(image), end_row, end, definitions.get(label), label))
        if label in definitions:
            if image:
                masked.append((row, start - 1, end_row, end))
            else:
                openers.append((row, start))
                masked.append((close_row, close, end_row, end))
    for start_row, start, end_row, end in masked:
        for i in range(start_row, end_row + 1):
            a, b = start if i == start_row else 0, end if i == end_row else len(out[i])
            out[i] = out[i][:a] + " " * (b - a) + out[i][b:]
    for row, start in openers:
        out[row] = out[row][:start] + " " + out[row][start + 1:]
    out = emphasis_lines(lines, out, continuation, offsets)
    if source_links is not None:
        # Source readers need destinations in place of labels. Keep the ordinary
        # lint projection unchanged, including its exact columns and masking.
        selected = []
        for link in sorted(links, key=lambda item: (item[0], item[1], -item[2], -item[3])):
            if not any((parent[0], parent[1]) <= (link[0], link[1]) and
                       (link[2], link[3]) <= (parent[2], parent[3]) for parent in selected):
                selected.append(link)
        for row, start, end_row, end, destination, label in reversed(selected):
            if destination is not None:
                destination = destination[1:-1] if destination.startswith('<') and destination.endswith('>') else destination
                destination = re.sub(r'\\([!-/:-@\[-`{-~])', r'\1', destination)
            replacement = '`' + destination + '`' if destination else ''
            for i in range(row, end_row + 1):
                a, b = start if i == row else 0, end if i == end_row else len(out[i])
                value = replacement if i == row else ''
                for prior in source_links:
                    if prior['line'] == i and prior['column'] >= b:
                        prior['column'] += len(value) - (b - a)
                out[i] = out[i][:a] + value + out[i][b:]
            source_links.append({'line': row, 'column': start, 'destination': destination, 'label': label})
    return out, blocks, unclosed or fence is not None, anchors


def strict_inventory(rules: str, rule_rows: list[list[str]], scenarios: list[list[str]], defined: set[str]) -> list[str]:
    problems, ids = [], set()
    for line in rules.splitlines():
        match = re.match(rf"^\s*[-*]\s+\*\*({ID})\*\*\s*(.*)$", line)
        if match:
            rule, text = match.groups()
            ids.add(rule)
            if not text.strip(" -—–"):
                problems.append("rule " + rule + " has no text")
    for cells in rule_rows:
        if match := re.fullmatch(rf"\**({ID})\**", cells[0]):
            rule = match.group(1)
            ids.add(rule)
            if not " ".join(cells[1:]).strip(" -—–"):
                problems.append("rule " + rule + " has no text")
    if not ids:
        problems.append("rule inventory is empty (define rules under Rules or --cover TEXT)")
    seen, covered = set(), set()
    for cells in scenarios:
        scenario = cells[0]
        if scenario in seen:
            problems.append(scenario + " is defined more than once")
        seen.add(scenario)
        cited = CITATION.sub(" ", cells[1] if len(cells) > 1 else "")
        exact = set(expand_ids(cited)) | set(re.findall(r"\bD\d+\b", cited))
        wild = tuple(f + "-" for f in re.findall(r"\b((?:[A-Z][A-Z0-9]*-)*[A-Z][A-Z0-9]*)-\*", cited))
        matches = {rule for rule in defined if rule in exact or rule.startswith(wild or ("\0",))}
        if not matches:
            problems.append(scenario + " cites no defined rule or decision")
        covered |= ids & matches
        if len(cells) < 3 or not cells[2].strip(" -—–"):
            problems.append(scenario + " has no expected outcome")
    if not seen:
        problems.append("scenario inventory is empty")
    problems += ["rule " + rule + " is not covered by any scenario" for rule in sorted(ids - covered)]
    return ["applicability: " + problem for problem in problems]


# K890: a game with no cards may pull card-language's verb table; the card programme still contradicts cards none.
NONCARD_EXPORTS = ("VerbTable", "Verb", "VerbTask", "AnyVerbTable", "StepOf", "verbHandler", "effectTasks", "askVerb",
                   "validateEffect", "validateStep", "describeEffect", "expectVerbs", "verbProblems", "grammarOf",
                   "posInt", "int", "str", "bool", "oneOf", "listOf", "optional", "effectOf")


def noncard_language(cell: str) -> str:
    """Why a reuse-map Source cell naming card-language is card work under cards none ('' when it is not)."""
    bad = [m.group(0) for m in re.finditer(r"\bcardPack\b", cell)
           if not re.search(r"\b(?:no|without)\s*`?$", cell[:m.start()], re.I)]
    bad += re.findall(r"\b(?:cardTriggers|cardCase|contentGate|cardsCheck)\b", cell)
    # code names: identifiers inside any code span (N backticks to the next run of exactly N), and every name after a colon that follows [A-Za-z0-9_-]
    code = {w for span in re.finditer(r"(?<!`)(`+)(?!`)(.*?)(?<!`)\1(?!`)", cell, re.S) for w in re.findall(r"\w+", span.group(2))} | set(re.findall(r"(?<=[A-Za-z0-9_-]):([A-Za-z0-9_]+)", cell))
    bad += [n for n in ("when", "offer", "inventory", "mutations") if n in code]
    if bad:
        return "names " + ", ".join(dict.fromkeys(bad))
    plain = ("Verb", "int", "str", "bool", "optional")  # ordinary words: count only as code names
    if not (any(re.search(r"\b" + n + r"\b", cell) for n in NONCARD_EXPORTS if n not in plain) or any(n in code for n in plain)):
        return "names no verb-table export"
    return ""


def applicability_conflicts(profile: dict, path: Path, src: str, cards: str, phases: str, layers: str,
                            maprows: list[list[str]], sheet: list[list[str]], clauses: int, patterns: list[str]) -> list[str]:
    """Check declared exclusions against known inputs, not arbitrary game code."""
    problems, scripts = [], {}
    docs_dir = plan_docs_dir(path)
    package = docs_dir.resolve().parent / "package.json"
    if package.exists():
        try:
            data = json.loads(package.read_text(encoding="utf-8"))
            if not isinstance(data, dict) or not isinstance(data.get("scripts", {}), dict):
                raise ValueError("expected a scripts object")
            scripts = data.get("scripts", {})
            if any(not isinstance(v, str) for v in scripts.values()):
                raise ValueError("script commands must be strings")
        except (ValueError, OSError) as error:
            scripts = {}
            problems.append(f"applicability: cannot inspect {package}: {error}")
    if profile["cards"]["mode"] == "none":
        found = []
        if cards:
            found.append("a card-language test programme")
        if re.search(r"\bcardCase\b", src):
            found.append("cardCase in the plan")
        for row in maprows:
            if re.search(r"\bcard-language\b", row[2]):
                why = noncard_language(row[2])
                if why:
                    found.append(f"card-language in the reuse map (row {row[0]!r}: {why}; with cards none a row passes naming "
                                 f"at least one of {', '.join(NONCARD_EXPORTS)} (Verb, int, str, bool, optional only in backticks or as "
                                 f"card-language:<name>) and no card-programme name)")
        for row in sheet:
            question = re.sub(r"\s+", " ", re.sub(r"[*`]", "", row[0])).strip().lower()
            answer = re.sub(r"[*`]", "", row[1]).strip().lower() if len(row) > 1 else ""
            if question.startswith("cards as data") and not answer.startswith("not in this game"):
                found.append("the Cards as data game-sheet answer (use 'not in this game' for an excluded card workflow)")
        if clauses or patterns:
            found.append("card clause or pattern work in session batches")
        if re.search(r"\bcards:[\w-]+", src) or any(
                name.startswith("cards:") or re.search(r"\b(?:cards:[\w-]+|card-harness|card-language)\b", command)
                for name, command in scripts.items()):
            found.append("a cards script declaration")
        # Always inspect the conventional catalogue too: --catalogue must not hide known work.
        default_cat = docs_dir / "cards" / "catalogue.json"
        catalogues = {default_cat, Path(opt("--catalogue", str(default_cat)))}
        for catalogue in sorted(catalogues):
            if not catalogue.exists():
                continue
            try:
                data = json.loads(catalogue.read_text(encoding="utf-8"))
                summary = data.get("summary") if isinstance(data, dict) else None
                count = summary.get("clauses") if isinstance(summary, dict) else None
                if type(count) is not int or count < 0 or not isinstance(data.get("patterns"), list):
                    raise ValueError("expected summary.clauses (nonnegative integer) and patterns (array)")
                if count or data["patterns"] or any(data.get(key) for key in ("oneOffs", "interactions", "cards", "clauses")):
                    found.append(f"nonempty catalogue {catalogue}")
            except (ValueError, OSError) as error:
                found.append(f"unreadable or invalid catalogue {catalogue}: {error}")
        problems += ["applicability: cards none contradicts " + item for item in found]
    if profile["llmPlaytest"]["mode"] == "none":
        found = []
        if "llm-playtester" in phases.lower():
            found.append("an llm-playtester phase")
        if "llm playtest" in layers.lower():
            found.append("an LLM playtest layer")
        if any(re.search(r"(?:^|:)(?:playtest:llm|llm:playtest|llm-playtest(?:er)?)(?:$|:)", name, re.I)
               or re.search(r"\bllm[-:]playtest(?:er)?\b", command, re.I) for name, command in scripts.items()):
            found.append("an LLM playtest script")
        problems += ["applicability: llmPlaytest none contradicts " + item for item in found]
    return problems


def headings(lines: list[str], original: list[str] | None = None) -> list[tuple[int, int, str]]:
    """(line index, level, text) of every heading outside code fences."""
    out, in_code = [], False
    for i, l in enumerate(lines):
        if original is None and l.strip().startswith("```"):
            in_code = not in_code
            continue
        if not in_code:
            m = re.match(r"^ {0,3}(#{1,6})[ \t]+(.*)$" if original is not None else r"^(#{1,6})\s+(.*)$", l)
            if m and (original is None or re.match(r"^ {0,3}#{1,6}[ \t]+", original[i])):
                out.append((i, len(m.group(1)), m.group(2).strip()))
    return out


def find_heading(heads: list[tuple[int, int, str]], keyword: str) -> int | None:
    """Index of the heading for `keyword`: the first whose text starts with it (after any numbering), else the
    first that merely contains it. So "11.4 Session plan" wins over "§11 Implementation phases and session plan"."""
    kw, best = keyword.lower(), None
    for k, (_, _, text) in enumerate(heads):
        low = text.lower()
        if kw in low:
            if re.sub(r"^[§\d.\s—–-]+", "", low).startswith(kw):
                return k
            if best is None:
                best = k
    return best


def section(lines: list[str], heads: list[tuple[int, int, str]], keyword: str) -> str:
    """The text of the heading `find_heading` picks for `keyword`, up to the next heading of the same or a higher
    level."""
    k = find_heading(heads, keyword)
    if k is None:
        return ""
    i, lvl, _ = heads[k]
    end = next((j for j, l2, _ in heads[k + 1:] if l2 <= lvl), len(lines))
    return "\n".join(lines[i:end])


def section_headings(heads: list[tuple[int, int, str]], keyword: str) -> list[tuple[int, int, str]]:
    """The headings nested under the heading `find_heading` picks for `keyword` (the same span as `section`)."""
    k = find_heading(heads, keyword)
    if k is None:
        return []
    lvl, out = heads[k][1], []
    for h in heads[k + 1:]:
        if h[1] <= lvl:
            break
        out.append(h)
    return out


def phase_tokens(cell: str) -> list[str]:
    """Phase ids in a batch row's Phases cell: `0, 1`, `S0`, `5a, 5b`, `2–4` (numeric ranges expanded)."""
    out: list[str] = []
    cell = re.sub(rf"(\w)\s*([{RANGE_CHARS}])\s*(\w)", r"\1\2\3", cell)
    for part in re.split(r"[,;+]|\s+and\s+|\s+", cell.strip()):
        part = part.strip().strip("`*")
        if not part or part.lower() in ("phase", "phases", "none", "-", "–", "—"):
            continue
        m = re.fullmatch(rf"(\d+)[{RANGE_CHARS}](\d+)", part)
        if m and int(m.group(2)) >= int(m.group(1)):
            out += [str(n) for n in range(int(m.group(1)), int(m.group(2)) + 1)]
        else:
            out.append(part)
    return out


def expand_ids(text: str) -> list[str]:
    """Every id token in `text`, with `X-01…11`, `X-01…X-11`, `X-01–11` and `X-01/02/05` expanded."""
    out: list[str] = []
    for m in ID_REFERENCE.finditer(text):
        scenario, prefix, first, slashes, last = m.groups()
        if scenario:
            out.append(scenario)
            continue
        width = len(first)
        nums = [first] + [s for s in slashes.split("/") if s]
        if last is not None and int(last) >= int(first):
            nums = [str(n).zfill(width) for n in range(int(first), int(last) + 1)]
        out += [f"{prefix}{n}" for n in nums]
    return out


def table_cells(l: str) -> list[str]:
    out, cur, esc = [], "", False
    for ch in l.strip().strip("|"):
        if ch == "|" and not esc:
            out.append(cur)
            cur = ""
        else:
            cur += ch
        esc = ch == "\\"
    out.append(cur)
    return out


def strict_tables(lines: list[str], original: list[str]):
    pipes = re.compile(r"(?<!\\)\|")

    def cells(raw: str, evidence: str) -> list[str]:
        separators = list(pipes.finditer(raw))
        starts = [0] + [m.end() for m in separators]
        ends = [m.start() for m in separators] + [len(raw)]
        start = 1 if separators and not raw[:ends[0]].strip() else 0
        end = len(ends) - 1 if separators and not raw[starts[-1]:].strip() else len(ends)
        return [evidence[a:b].strip() for a, b in zip(starts[start:end], ends[start:end])]

    i = 0
    while i + 1 < len(lines):
        header, separator = original[i:i + 2]
        marks = cells(separator, separator)
        if (not lines[i].strip() or not lines[i + 1].strip()
                or not re.match(r"^ {0,3}\S", header) or not re.match(r"^ {0,3}\S", separator)
                or BLOCK_START.match(header) or not (pipes.search(header) or pipes.search(separator))
                or not marks or len(cells(header, header)) != len(marks)
                or not all(re.fullmatch(r":?-+:?", mark) for mark in marks)):
            i += 1
            continue
        start, table_rows = i, []
        i += 2
        while i < len(lines) and lines[i].strip() and re.match(r"^ {0,3}\S", original[i]) and not BLOCK_START.match(original[i]):
            table_rows.append((i, cells(original[i], lines[i])))
            i += 1
        yield start, cells(header, lines[start]), table_rows


def legacy_session_tables(lines: list[str]):
    in_code, i = False, 0
    while i < len(lines):
        line = lines[i].strip()
        if line.startswith("```"):
            in_code = not in_code
        if not in_code and line.startswith("|") and i + 1 < len(lines) and re.match(r"^\|[\s\-:|]+\|$", lines[i + 1].strip()):
            header, table_rows = table_cells(line), []
            i += 2
            while i < len(lines) and lines[i].strip().startswith("|"):
                table_rows.append((i, table_cells(lines[i])))
                i += 1
            yield header, table_rows
        else:
            i += 1


def span_of(lines: list[str], heads: list[tuple[int, int, str]], k: int) -> tuple[int, int]:
    i, lvl, _ = heads[k]
    return i, next((j for j, l2, _ in heads[k + 1:] if l2 <= lvl), len(lines))


def numbered(heads: list[tuple[int, int, str]], num: str) -> int | None:
    return next((k for k, (_, _, t) in enumerate(heads) if re.match(rf"§?\s*{re.escape(num)}(?![\d.]*\d)", t)), None)


CONTEXT_FLAGS = {'--context', '--strict-refs', '--packet', '--packet-manifest', '--context-report', '--packet-check', '--context-budget'}


def extract(path: Path, lines: list[str], heads: list[tuple[int, int, str]], *,
            extra_sources: list[Path] | tuple[Path, ...] = ()) -> int:
    """--section N.N prints one numbered section. --batch ID prints a worker's order: the shared preamble, the
    batch block, its phase blocks, and the line ranges of the sections those phases list under "Read first"."""
    try:
        sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[union-attr]
    except (AttributeError, ValueError):
        pass

    context_mode = bool(CONTEXT_FLAGS & set(sys.argv))
    selection_errors, batch_row = [], None
    if context_mode:
        try:
            from worker_context import build_context, manifest, navigation, operative_markdown, packet_text, validate_packet
        except ModuleNotFoundError as error:
            if error.name != 'worker_context':
                raise
            print("plancheck: worker_context.py must sit beside plancheck.py for --context, --strict-refs and the packet options")
            return 1
        projected, _, _, _ = visible_markdown(lines)
        heads = headings(projected, lines)
        operative = operative_markdown(lines, projected)
        active_rows = {row for row, _, _ in headings(operative, lines)}
    else:
        operative, active_rows = lines, {row for row, _, _ in heads}

    def matches(pattern: str) -> list[int]:
        return [k for k, (row, _, text) in enumerate(heads) if row in active_rows and re.match(pattern, text)]

    def selection_error(code: str, message: str) -> None:
        selection_errors.append({'code': code, 'message': message})

    def context_heading(keyword: str, label: str) -> int | None:
        choices = [k for k, (row, _, text) in enumerate(heads) if row in active_rows and keyword.lower() in text.lower()]
        preferred = [k for k in choices if re.sub(r"^[§\d.\s—–-]+", "", heads[k][2].lower()).startswith(keyword.lower())]
        choices = preferred or choices
        if len(choices) > 1:
            selection_error('ambiguous-' + label,
                            f"expected one executable {keyword!r} section, found {len(choices)}")
            return None
        return choices[0] if choices else None

    def show(k: int) -> str:
        a, b = span_of(lines, heads, k)
        return "\n".join(lines[a:b]).rstrip() + "\n"
    if "--section" in sys.argv:
        k = numbered(heads, opt("--section", "").lstrip("§"))
        if k is None:
            print(f"no section {opt('--section', '')}")
            return 1
        print(show(k))
        return 0
    bid = opt("--batch", "")
    boundary = r"(?=\s|$|[—–:])" if context_mode else r"\b"
    batch_matches = matches(rf"Batch\s+{re.escape(bid)}{boundary}")
    kb = batch_matches[0] if len(batch_matches) == 1 or (batch_matches and not context_mode) else None
    if kb is None and not context_mode:
        print(f"no 'Batch {bid}' heading")
        return 1
    if kb is None:
        selection_error('ambiguous-batch' if batch_matches else 'missing-batch',
                        f"expected one executable 'Batch {bid}' heading, found {len(batch_matches)}")
    toks: list[str] = []
    header: list[str] = []
    if context_mode:
        k = context_heading(opt("--sessions", "Session plan"), 'sessions')
        mapped = []
        if k is not None:
            start, end = span_of(lines, heads, k)
            for row, labels, rows in strict_tables(operative, lines):
                lower = [label.lower().strip('`* ') for label in labels]
                phases = [i for i, label in enumerate(lower) if 'phase' in label]
                if not start <= row < end or not lower or not lower[0].startswith('batch') or not phases:
                    continue
                for line, cells in rows:
                    if cells and cells[0].strip('`* ') == bid:
                        mapped.append((line, labels, cells, phases[0]))
        if k is not None and len(mapped) != 1:
            selection_error('ambiguous-batch-row' if mapped else 'missing-batch-row',
                            f"expected one executable session row for {bid}, found {len(mapped)}")
        elif mapped:
            row, labels, cells, phase_column = mapped[0]
            if len(cells) != len(labels):
                selection_error('batch-row', f"session row for {bid} has {len(cells)} cells, expected {len(labels)}")
            else:
                toks = phase_tokens(cells[phase_column])
                if not toks or len(toks) != len(set(toks)):
                    selection_error('batch-row', f"session row for {bid} needs a nonempty list of distinct phase IDs")
                else:
                    batch_row = {'line': row + 1, 'cells': dict(zip(labels, cells))}
    else:
        for l in section(lines, heads, opt("--sessions", "Session plan")).split("\n"):
            if l.strip().startswith("|"):
                cells = [c.strip() for c in table_cells(l)]
                if any("phase" in c.lower() for c in cells) and cells[0].lower().startswith("batch"):
                    header = [c.lower() for c in cells]
                elif header and cells[0].strip("`*") == bid and len(cells) == len(header):
                    toks = phase_tokens(cells[next(i for i, c in enumerate(header) if "phase" in c)])
    out, blocks = [], []
    def include(k: int, kind: str, name: str) -> None:
        a, b = span_of(lines, heads, k)
        out.append(show(k))
        blocks.append({'kind': kind, 'name': name, 'start': a, 'end': b})
    kp = context_heading('Shared preamble', 'preamble') if context_mode else find_heading(heads, 'Shared preamble')
    if kp is not None:
        include(kp, 'preamble', heads[kp][2])
    if kb is not None:
        include(kb, 'batch', bid)
    for t in toks:
        found = matches(rf"Phase\s+{re.escape(t)}{boundary}")
        k = found[0] if len(found) == 1 or (found and not context_mode) else None
        if k is None:
            out.append(f"(no 'Phase {t}' heading)\n")
            if context_mode:
                selection_error('ambiguous-phase' if found else 'missing-phase',
                                f"expected one executable 'Phase {t}' heading, found {len(found)}")
            continue
        include(k, 'phase', t)
    if not (CONTEXT_FLAGS & set(sys.argv)):
        reads: list[str] = []
        briefs: list[str] = []

        def read_refs(text: str) -> None:
            on = False
            for l in text.split("\n"):
                if "read first" in l.lower():
                    on = True
                elif on and (not l.strip() or l.lstrip().startswith(("**", "#"))):
                    on = False
                if on:
                    briefs.extend(re.findall(r"BRIEF\s*§(\d+(?:\.\d+)*)", l))
                    reads.extend(re.findall(r"(?<!BRIEF )(?<!BRIEF)§(\d+(?:\.\d+)*)", l))
                    for m in re.finditer(r"(BRIEF\s*)?§((?:\d+\.)*)(\d+)\s*[-–]\s*§?\2(\d+)\b", l):  # a range of one major: every section in it
                        (briefs if m.group(1) else reads).extend(f"{m.group(2)}{i}" for i in range(int(m.group(3)) + 1, int(m.group(4)) + 1))

        for text in out[1 if kp is not None else 0:]:
            read_refs(text)
        print("\n".join(out))
        for r in dict.fromkeys(briefs):
            print(f"BRIEF §{r}: section {r} of docs/experience/BRIEF.md")
        if reads:
            print(f'"Read first" sections in {path} (Read with these line ranges, or --section N.N):')
            led = set(reads)
            for r in dict.fromkeys(reads):
                parts = r.split(".")
                for p in (".".join(parts[:n]) for n in range(1, len(parts))):  # K788: an unlisted parent's lead text
                    k = None if p in led else numbered(heads, p)
                    led.add(p)
                    if k is not None and k + 1 < len(heads) and heads[k + 1][1] > heads[k][1]:
                        a, b = heads[k][0], heads[k + 1][0]
                        while b > a + 1 and not lines[b - 1].strip():
                            b -= 1
                        if b > a + 1:
                            print(f"  §{p} (lead text): lines {a + 1}-{b}  {heads[k][2]}")
                k = numbered(heads, r)
                if k is None:
                    print(f"  §{r}: not found")
                else:
                    a, b = span_of(lines, heads, k)
                    print(f"  §{r}: lines {a + 1}-{b}  {heads[k][2]}")
        return 0
    sys.stdout.reconfigure(newline='\n')  # type: ignore[union-attr]
    context = build_context(path, lines, bid, blocks, visible_markdown, headings,
                            batch_row=batch_row, selection_errors=selection_errors,
                            id_pattern=ID_REFERENCE, expand_identifiers=expand_ids,
                            extra_sources=extra_sources)
    if '--context-budget' in sys.argv:
        try:
            budget = int(opt('--context-budget', ''))
            if budget < 1:
                raise ValueError()
            if context['context']['unmeasuredAttachments']:
                context['diagnostics'].append({'code': 'budget', 'message': 'required attachments have no text-size bound; provide their viewing context separately'})
            if context['context']['characters'] > budget:
                context['diagnostics'].append({'code': 'budget', 'message': f"mandatory context exceeds budget {budget} characters; split the batch or stage explicitly; no text was truncated"})
        except ValueError:
            context['diagnostics'].append({'code': 'budget', 'message': '--context-budget requires a positive character count'})
        context['complete'] = not context['diagnostics'] and not any(n.get('incomplete') for n in context['notes'])
    if '--packet-check' in sys.argv:
        validate_packet(context, Path(opt('--packet-check', '')))
    if '--packet-manifest' in sys.argv:
        print(json.dumps(manifest(context), ensure_ascii=False, indent=2))
    elif '--context-report' in sys.argv:
        print(json.dumps({key: context[key] for key in ('batch', 'kit', 'complete', 'context', 'diagnostics')}, ensure_ascii=False, indent=2))
    elif '--packet' in sys.argv:
        print(packet_text(context), end='')
    else:
        print("\n".join(out))
        navigation(context, path)
    strict = CONTEXT_FLAGS - {'--context'} & set(sys.argv)
    return 1 if strict and not context['complete'] else 0


# K584: the game sheet's questions, [id, words]. The one place: scripts/mechanics-check.mjs and scripts/catalog.mjs read this literal (it is JSON too)
SHEET_QUESTIONS = [
    ["player", "Who the player controls"],
    ["run-out", "What can run out"],
    ["clocks", "Clocks and tracks"],
    ["phases", "The phase list"],
    ["opposition", "Where the opposition comes from"],
    ["dice", "Dice"],
    ["positions", "Positions"],
    ["numbers", "Numbers several cards change"],
    ["costs", "Costs and payment"],
    ["offered", "May an effect be offered"],
    ["lasting", "Lasting effects and status"],
    ["triggers", "Triggers and windows"],
    ["cards", "Cards as data"],
    ["hidden", "Hidden information"],
    ["objectives", "Objectives and scoring"],
    ["setup", "Set-up picks"],
    ["between", "Between games"],
    ["content", "Loading the content"],
    ["attacks", "Attacks and damage"],
    ["tokens", "Tokens and markers"],
    ["levels", "Levels and upgrades"],
    ["markets", "Markets and rows"]]
SHEET_LINES = tuple(w.lower() for _, w in SHEET_QUESTIONS)


def plan_docs_dir(path: Path) -> Path:
    """Resolve the game's docs/ folder for both docs/BUILD_PLAN.md and modular docs/plan/index.md."""
    resolved = path.resolve()
    if resolved.parent.name == "plan" and resolved.parent.parent.name == "docs":
        return path.parent.parent if path.parent.name == "plan" and path.parent.parent.name == "docs" else resolved.parent.parent
    return path.parent


def kit_dir() -> Path | None:
    for c in ([Path(opt("--kit", ""))] if "--kit" in sys.argv else ([Path(os.environ["KIT_DIR"])] if os.environ.get("KIT_DIR") else []) + [Path(__file__).resolve().parents[2], Path.home() / "game-kit"]):
        if (c / "docs" / "PLAN.md").is_file() and (c / "components").is_dir() and (c / "kit.mjs").is_file():
            return c
    return None


def locked_kit_dir(path: Path) -> Path | None:
    return next((d for d in (plan_docs_dir(path).resolve().parent / "kit", Path(__file__).resolve().parents[1])
                 if (d / "kit.lock.json").is_file()), None)


def kit_version(tag: str) -> tuple[int, ...]:
    return tuple(int(x) for x in tag[1:].split("."))


def kit_components(kit: Path, ref: str) -> set[str] | None:
    with contextlib.suppress(OSError):
        result = subprocess.run(["git", "-C", str(kit), "ls-tree", "-d", "--name-only", ref + ":components"],
                                capture_output=True, text=True, encoding="utf-8")
        if result.returncode == 0:
            return set(result.stdout.split())
    return None


def kit_unchecked_tag(kit: Path, ref: str, label: str) -> str:
    git = ["git", "-C", str(kit)]
    with contextlib.suppress(OSError):
        if subprocess.run([*git, "rev-parse", "--verify", ref], capture_output=True).returncode != 0:
            return f"{label} not in {kit} (could not be checked: git fetch --tags)"
        tree = subprocess.run([*git, "ls-tree", "-d", "--name-only", ref, "--", "components"], capture_output=True)
        if tree.returncode == 0 and not tree.stdout:
            return f"{label} has no components tree in {kit} and could not be checked"
    return f"{label} could not be checked in {kit}"


def kit_warnings(path: Path, lines: list[str]) -> set[str]:
    out: set[str] = set()
    kit = kit_dir()
    if kit is None:
        return out
    try:
        tags = subprocess.run(["git", "-C", str(kit), "tag"], capture_output=True, text=True, encoding="utf-8").stdout.split()
    except OSError:
        return out
    tags = [t for t in tags if re.fullmatch(r"v\d+\.\d+\.\d+", t)]
    if tags:
        latest = max(tags, key=kit_version)
        pin = None
        lock = plan_docs_dir(path).resolve().parent / "kit" / "kit.lock.json"
        if lock.is_file():
            try:
                lk = json.loads(lock.read_text(encoding="utf-8")); refs = [lk["ref"]] if lk.get("ref") else [c.get("ref", "") for c in lk.get("components", {}).values()]
                refs = [r for r in refs if re.fullmatch(r"v\d+\.\d+\.\d+", r)]
                pin = min(refs, key=kit_version) if refs else None
            except (ValueError, AttributeError):
                pass
        if pin is None:
            for l in lines:
                if re.search(r"kit.*pin|pin.*kit", l, re.I) and (m := re.search(r"v\d+\.\d+\.\d+", l)):
                    pin = m.group(0)
                    break
        if pin and (kit_version(latest)[0] > kit_version(pin)[0] or (kit_version(latest)[0] == kit_version(pin)[0] and kit_version(latest)[1] - kit_version(pin)[1] >= 5)):
            out.add(f"WARN kit pin {pin} is far behind the latest kit tag {latest}")
    done = {}
    for l in (kit / "docs" / "PLAN.md").read_text(encoding="utf-8").split("\n"):
        cells = [c.strip() for c in table_cells(l)] if l.startswith("|") else []
        if len(cells) > 2 and re.fullmatch(r"K\d+", cells[0]) and cells[-1].lower().startswith(("done", "covered")):
            done[cells[0]] = cells[-1]
    heads = headings(lines)
    for i, (k, _, h) in enumerate(heads):
        if not re.match(r"Phase GK\d+", h):
            continue
        end = heads[i + 1][0] if i + 1 < len(heads) else len(lines)
        text = h + "\n" + "\n".join(l for l in lines[k + 1:end] if re.search(r"\btargets?\b", l, re.I))
        for r in sorted(set(re.findall(r"\bK\d+\b", text))):
            if r in done:
                out.add(f"WARN {h.split(' ')[1]} targets kit row {r}, which the kit's PLAN marks {done[r]}")
    return out


TSC_INPUTS = ("--tsc-prelude", "--tsc-assert")


def tsc_input(flag: str) -> tuple[str, str] | None:
    if flag not in sys.argv:
        return None
    name = opt(flag, "")
    if not name or name.startswith("--"):
        raise ValueError(f"{flag}: expected a filename")
    try:
        return name, Path(name).read_text(encoding="utf-8-sig")
    except (OSError, UnicodeError) as error:
        raise ValueError(f"{flag}: cannot read {name}: {error}") from error


def with_tsc_prelude(code: str, prelude: str) -> str:
    markers = list(re.finditer(r"^[ \t]*// stand-in:(start|end)[ \t]*$", code, re.M))
    if markers:
        if [m[1] for m in markers] != ["start", "end"]:
            raise ValueError("--tsc-prelude: expected one ordered // stand-in:start and // stand-in:end pair")
        code = code[:markers[0].start()] + code[markers[1].end():]
    return prelude + "\n" + code


def tsc_input_output(output: str, sources: dict[Path, str], problems: list[str]) -> str:
    # Resolution traces still name missing imports when @ts-expect-error suppresses their diagnostics.
    missing = set()
    for module, importer in re.findall(r"^=+ Resolving module '(.*?)' from '(.*)'\. =+$", output, re.M):
        source = sources.get(Path(importer))
        module = module.replace("\\", "/")
        if not source or not module.startswith(("./", "../")):
            continue
        target = Path(os.path.abspath(Path(importer).parent / module))
        part = next((p for p in (target, *target.parents) if p.parent.name == "kit"), None)
        if part and re.fullmatch(r"[a-z][a-z0-9-]*", part.name) and not part.is_dir():
            missing.add((source, part.name))
    for source, part in sorted(missing):
        problems.append(f"{source}: kit part {part} is not installed")
    diagnostic = re.search(r"^(?:.*\(\d+,\d+\): )?(?:error|warning) TS\d+:", output, re.M)
    return output[diagnostic.start():] if diagnostic else ""


SHARED_FIXED = ("free actions available now", "once-per limits", "what counts as a visit or a target", "modified costs",
                "opponent gains", "lasting effects", "triggers and their order", "final scoring", "hidden information")
SHARED_COLUMNS = ("quantity (codes)", "source kinds", "owner module: write; read", "owner phase", "first user", "kit part",
                  "combination test", "bypass test")
SHARED_LINKS = ("game sheet line", "build-own row")
SHARED_EMPTY = ("", "—", "-", "none")


def shared_tables(text: str):
    visible, fence = [], ""
    for line in text.splitlines():
        run = re.match(r"\s*(`{3,})", line)
        if run and not fence:
            fence = run[1]
        elif run and len(run[1]) >= len(fence) and line.strip() == run[1]:
            fence = ""
        visible.append("" if fence or run else line)
    i = 0
    while i + 1 < len(visible):
        if not visible[i].startswith("|") or not re.match(r"\|\s*:?-", visible[i + 1]):
            i += 1
            continue
        header = [cell.strip().lower() for cell in table_cells(visible[i])]
        rows = []
        i += 2
        while i < len(visible) and visible[i].startswith("|"):
            rows.append([cell.strip() for cell in table_cells(visible[i])])
            i += 1
        yield header, rows


def shared_table(tables, match):
    return next(((header, rows) for header, rows in tables if match(header)), ([], []))


def shared_quantities(tables):
    return shared_table(tables, lambda h: h[0].startswith("quantity") and "bypass test" in h)


def shared_ticks(cell: str) -> list[str]:
    return re.findall(r"`([^`]+)`", cell)


def shared_owners(text: str) -> int:
    header, raw = shared_quantities(shared_tables(text))
    for cells in raw:
        row = dict(zip(header, cells))
        owner = row.get("owner module: write; read", "")
        if not owner.lower().startswith(("not in this game", "pending")):
            quantity = re.split(r"[`({]", row.get("quantity (codes)", ""), maxsplit=1)[0].strip()
            print(f"  {quantity}: {owner}")
    return 0


def shared_dependencies(tables, explicit=False):
    header, rows = shared_table(tables, lambda h: h[0] == "batch" and any("depends on" in c for c in h)
                                and any("phase" in c for c in h))
    deps, phase_batches = {}, {}
    if header:
        phase = next(i for i, c in enumerate(header) if "phase" in c)
        depends = next(i for i, c in enumerate(header) if "depends on" in c)
        declared = {row[0].strip("`* ") for row in rows if len(row) > max(phase, depends)}
        for row in rows:
            if len(row) <= max(phase, depends):
                continue
            batch = row[0].strip("`* ")
            if explicit:
                cell, depth = '', 0
                for char in row[depends]:
                    if char == '(':
                        depth += 1
                    elif char == ')' and depth:
                        depth -= 1
                    elif not depth:
                        cell += char
                names = sorted(declared, key=len, reverse=True)
                token = r'(?:' + '|'.join(re.escape(name) for name in names if name) + r'|[A-Z]+\d+[a-z]?)'
                deps[batch] = set()
                for part in re.split(r'[,;]', cell):
                    rest = part.strip(' `*')
                    while match := re.match(r'(' + token + r')(?![\w-])', rest):
                        deps[batch].add(match[1])
                        rest = rest[match.end():].lstrip(' `*')
                        if not re.match(r'^and\s+', rest):
                            break
                        rest = re.sub(r'^and\s+', '', rest)
                for token in phase_tokens(row[phase]):
                    phase_batches.setdefault(token, batch)
            else:
                deps[batch] = set(re.findall(r"\b([A-Z]+\d+[a-z]?)\b", row[depends]))
                for token in re.split(r"[,\s]+", row[phase]):
                    if token.strip("`*."):
                        phase_batches.setdefault(token.strip("`*."), batch)
    return header, deps, phase_batches


def shared_chain(batch: str, deps: dict[str, set[str]]) -> set[str]:
    seen = set()
    remaining = list(deps.get(batch, ()))
    while remaining:
        item = remaining.pop()
        if item not in seen:
            seen.add(item)
            remaining.extend(deps.get(item, ()))
    return seen


def shared_block(text: str, kind: str, name: str) -> str | None:
    match = re.search(r"^#### " + kind + " " + re.escape(name) + r"(?!\w).*?(?=^#{1,4} |\Z)", text, re.M | re.S)
    return match[0] if match else None


def shared_components(kit: Path | None) -> dict[str, Path] | None:
    if kit is None:
        return None
    checkout = (kit / "components").is_dir()
    root = kit / "components" if checkout else kit
    try:
        return {d.name: d for d in root.iterdir() if d.is_dir() and (checkout or (d / "component.json").is_file())}
    except OSError:
        return None


def shared_mention(path: Path, name: str, cache: dict[Path, str]) -> bool:
    if path not in cache:
        sources = []
        for root, dirs, files in os.walk(path):
            if "node_modules" in dirs:
                dirs.remove("node_modules")
            for filename in files:
                file = Path(root) / filename
                if file.suffix in (".ts", ".tsx", ".mjs", ".js", ".py", ".md"):
                    with contextlib.suppress(OSError):
                        sources.append(file.read_text(encoding="utf-8", errors="ignore"))
        cache[path] = "\n".join(sources)
    return re.search(r"\b" + re.escape(name) + r"\b", cache[path]) is not None


def shared_public_exports(text: str, kit: Path | None, plan: Path, obligations, deps, notes: set[str]) -> list[str]:
    prose = visible_markdown(text.splitlines())[0]
    pull = re.compile(r" {0,3}(?:Batch[ \t]+)?([A-Z][A-Z0-9-]*)[ \t]+pulls[ \t]+(?:tag[ \t]+)?(`?)(v\d+\.\d+\.\d+)\2\.?[ \t]*")
    upgrades = [(m[1], m[3]) for line in prose if (m := pull.fullmatch(line))]
    reuse = section(prose, headings(prose), opt("--reuse", "Reuse map"))
    versions = [(m[0], line) for line in reuse.splitlines() if not pull.fullmatch(line)
                for m in re.finditer(r"v\d+\.\d+\.\d+", line)]
    pins = {v for v, line in versions if re.search(r"\b(pin|pinned|tag)\b", line, re.I)}
    installed = locked_kit_dir(plan)
    actual, lock_ref = "not installed", None
    if installed:
        actual = "installed lock unreadable"
        with contextlib.suppress(OSError, ValueError, AttributeError):
            lock = json.loads((installed / "kit.lock.json").read_text(encoding="utf-8"))
            lock_ref = lock.get("ref")
            actual = f"installed {lock_ref}@{lock.get('commit', '?')}"
    base = next(iter(pins)) if len(pins) == 1 else lock_ref
    problems, requests, labels = [], [], []
    for quantity, owner, component, export in obligations:
        ancestors = shared_chain(owner, deps) if owner else set()
        eligible = [(batch, ref) for batch, ref in upgrades if batch in ancestors and batch != owner]
        latest = [(batch, ref) for batch, ref in eligible
                  if not any(batch != other and batch in shared_chain(other, deps) for other, _ in eligible)]
        targets = {ref for _, ref in latest}
        ref = next(iter(targets)) if len(targets) == 1 else base
        after = ", ".join(sorted({batch for batch, _ in latest}))
        label = f"{quantity}: {component}:{export}; owner {owner or '?'}; required {ref or '?'}" + (f" (after {after})" if after else "")
        error = ("ambiguous declared pins" if len(pins) > 1 else
                 "no declared or installed release tag" if not isinstance(base, str) or not re.fullmatch(r"v\d+\.\d+\.\d+", base) else
                 "owner dependency chain is missing or cyclic" if owner not in deps or ancestors - deps.keys() or
                 any(item in shared_chain(item, deps) for item in ancestors | {owner}) else
                 "ambiguous predecessor upgrades" if len(targets) > 1 else
                 "planned upgrade precedes the declared pin" if latest and kit_version(ref) < kit_version(base) else None)
        if error:
            problems.append(f"{label}; actual {actual}: unable to verify: {error}")
            continue
        requests.append({"ref": ref, "component": component, "export": export, "planned": bool(latest)})
        labels.append(label)
    if not requests:
        return problems
    payload = {"source": str(kit.resolve()) if kit else None, "base": base,
               "installed": str(installed.resolve()) if installed else None, "requests": requests}
    try:
        result = subprocess.run(["node", str(Path(__file__).with_name("public-exports.mjs"))], input=json.dumps(payload),
                                capture_output=True, text=True, encoding="utf-8", timeout=120, check=True)
        checked = json.loads(result.stdout)
        if not isinstance(checked, list) or len(checked) != len(requests) or any(
            not isinstance(row, dict) or not isinstance(row.get("ok"), bool) or not isinstance(row.get("message"), str)
            or not isinstance(row.get("actual"), str) for row in checked
        ):
            raise ValueError("invalid public export checker result")
    except (OSError, ValueError, subprocess.SubprocessError):
        return problems + [f"{label}; actual {actual}: unable to verify: public export checker failed (requires Node and TypeScript)" for label in labels]
    for label, result in zip(labels, checked):
        message = f"{label}; actual {result['actual']}: {result['message']}"
        if result["ok"]:
            notes.add("shared: " + message)
        else:
            problems.append(message)
    return problems


def shared_catalogue(cat: Path, named: str, links_optional: bool) -> list[str]:
    try:
        data = json.loads(cat.read_text(encoding="utf-8"))
    except (OSError, ValueError, RecursionError):
        return [f"{cat}: cannot read catalogue as JSON"]
    codes: dict[str, set[str]] = {}
    clause_count = 0
    pending = [data]
    while pending:
        value = pending.pop()
        if isinstance(value, dict):
            if isinstance(value.get("text"), str) and "family" in value:
                clause_count += 1
                for code in re.findall(r"\{([a-z0-9:-]+)\}", value["text"]):
                    codes.setdefault(code, set()).add(str(value["family"]).split(" / ")[0])
            pending.extend(value.values())
        elif isinstance(value, list):
            pending.extend(value)

    problems = []
    if not clause_count:
        problems.append(f'{cat}: no clause read (each clause needs "text" and "family": cards:catalogue adds the family; stage 5b)')
    for code, families in sorted(codes.items()):
        if len(families) > 1 and "{" + code + "}" not in named:
            problems.append(f'{{{code}}} comes from {len(families)} families ({", ".join(sorted(families))}) and has no Shared rules row')
    if links_optional:
        return problems

    interactions = data.get("interactions") if isinstance(data, dict) else None
    if not isinstance(interactions, list):
        problems.append(f'{cat}: no "interactions" list (stage 5b)')
        return problems
    valid = [e for e in interactions if isinstance(e, dict) and re.fullmatch(r"IX-\d+", str(e.get("id", "")))
             and (e.get("quantity") or e.get("changes"))]
    if len(valid) != len(interactions):
        problems.append(f'{cat}: {len(interactions) - len(valid)} interaction(s) without id "IX-nn" and "quantity" (one group per quantity; stage 5b)')
    cited = set(re.findall(r"IX-\d+", named))
    ranges = []
    for a, b in re.findall(r"IX-(\d+)\s*(?:\.\.|to)\s*IX-(\d+)", named):
        with contextlib.suppress(ValueError):
            ranges.append((int(a), int(b), len(a)))
    for e in valid:
        interaction = e["id"]
        if interaction in cited:
            continue
        with contextlib.suppress(ValueError):
            number = int(interaction[3:])
            if any(a <= number <= b and interaction == f"IX-{number:0{width}d}" for a, b, width in ranges):
                continue
        quantity = str(e.get("quantity") or e.get("changes"))[:40]
        problems.append(f"{interaction} ({quantity}) is cited by no Shared rules row")
    return problems


def shared_rules(text: str, cat: Path | None, kit: Path | None, pending_ok: bool, links_optional: bool,
                 no_catalogue: bool, public_plan: Path | None = None, notes: set[str] | None = None) -> list[str]:
    tables = list(shared_tables(text))
    problems = []
    report = problems.append
    header, raw = shared_quantities(tables)
    if not header:
        report('no Shared rules table (first header cell "Quantity (codes)", with "Bypass test"; template §4.14)')
    for column in SHARED_COLUMNS + (() if links_optional else SHARED_LINKS):
        if header and column not in header:
            suffix = "; a plan whose table was written before 7 Dec 2026 passes --links-optional" if column in SHARED_LINKS else ""
            report(f'the table has no "{column}" column (template §4.14{suffix})')
    for cells in raw:
        if len(cells) != len(header):
            report(f"{cells[0][:50]}: {len(cells)} cells, the header has {len(header)}")
    rows = [dict(zip(header, cells)) for cells in raw]
    batch_header, deps, phase_batches = shared_dependencies(tables, explicit=public_plan is not None)
    if not batch_header:
        report('no batch table (header "Batch | Phases | ... | Depends on"; §11.4)')
    sheet = shared_table(tables, lambda h: h[0] == "game sheet line")[1]
    build_own = shared_table(tables, lambda h: "what the game builds" in h[0])[1]
    components = shared_components(kit)
    sources: dict[Path, str] = {}
    obligations = []
    preamble = re.search(r"^#{2,4} [^\n]*Shared preamble.*?(?=^#{1,4} |\Z)", text, re.M | re.S)
    if not links_optional:
        if components is None:
            report("pass --kit <game-kit folder>: the kit part cells and the game sheet lines are checked against it")
        if not sheet:
            report('no game sheet table (first header cell "Game sheet line"; §4.11)')
        if not build_own:
            report('no build-own table (first header cell "What the game builds"; §4.11)')
        if not preamble:
            report('no "Shared preamble" section (§11.2)')

    seen = set()
    for row in rows:
        quantity = row.get("quantity (codes)", "?")
        q = quantity[:50]
        owner = row.get("owner module: write; read", "")
        title = next((f for f in SHARED_FIXED if quantity.lower().lstrip("*` ").startswith(f)), None)
        if title:
            seen.add(title)
        if owner.lower().startswith("not in this game"):
            if not title:
                report(f'{q}: only the nine fixed rows may say "not in this game"')
            elif len(re.findall(r"\w+", owner.partition(":")[2])) < 6:
                report(f'{q}: "not in this game" gives no reason of six words or more')
            continue
        if owner.lower().startswith("pending"):
            if not pending_ok:
                report(f"{q}: owner pending ({owner})")
            continue
        match = re.match(r"(.*?):(.*?);(.*)$", owner, re.S)
        modules, writes, reads = [shared_ticks(cell) for cell in match.groups()] if match else ([], [], [])
        if not (modules and writes and reads):
            report(f"{q}: owner needs `module`: `write function`; `read function`")
        test = [name for name in shared_ticks(row.get("combination test", "")) if "test" in name.lower()][:1]
        if not test:
            report(f"{q}: the combination test names no test file in backticks")
        bypass = row.get("bypass test", "")
        bypass_names = []
        if bypass.lower() in SHARED_EMPTY or len(bypass.split()) < 2:
            report(f"{q}: no bypass test")
        elif not links_optional:
            bypass_names = [name for name in shared_ticks(bypass) if name != "owners.json"]
            if bypass.lower().startswith("spy"):
                if not any("test" in name.lower() for name in bypass_names):
                    report(f"{q}: the spy bypass test names no test file in backticks")
            elif "owners.json" not in bypass or not bypass_names:
                report(f"{q}: the bypass test names its entry as `owners.json` `<id>`, or a spy test as spy: `<test file>`")
        phase = row.get("owner phase", "").strip("` ")
        user = row.get("first user", "").strip("` ")
        batch = phase_batches.get(phase)
        if batch_header and not batch:
            report(f"{q}: owner phase {phase!r} is in no batch of §11.4")
        if batch_header and user not in deps:
            report(f"{q}: first user {user!r} is not a batch id of §11.4 (the cell holds the id and nothing else)")
        elif batch and batch not in shared_chain(user, deps):
            report(f"{q}: owner batch {batch} is not before {user} in its dependency chain")
        block = shared_block(text, "Phase", phase)
        if block is None:
            report(f'{q}: no "#### Phase {phase}" block')
        else:
            for name in writes + reads + test + bypass_names[:1]:
                if name.rstrip("()*") not in block:
                    report(f"{q}: Phase {phase} does not name {name}")

        kit_cell = row.get("kit part", "")
        ticks = shared_ticks(kit_cell)
        parts = [part for part in ticks if re.fullmatch(r"[a-z0-9-]+:[A-Za-z0-9_]+", part)]
        if kit_cell.lower().strip("` ") not in SHARED_EMPTY[1:] and (not parts or len(parts) != len(ticks)):
            report(f"{q}: kit part {kit_cell!r} is not `component:export` parts or none")
        must_use = re.search(r"^Must use: (.*)$", shared_block(text, "Batch", batch) or "", re.M) if batch else None
        for part in parts:
            if batch and part not in (must_use[1] if must_use else ""):
                report(f"{q}: {part} missing from Batch {batch} Must use")
            component, export = part.split(":")
            if public_plan is not None:
                obligations.append((q, batch, component, export))
            elif components is not None:
                if notes is not None:
                    notes.add("shared: textual name checks only; public exports and pins are unverified (use --public-exports)")
                if component not in components:
                    report(f"{q}: the kit has no component {component}")
                elif not shared_mention(components[component], export, sources):
                    report(f"{q}: kit component {component} has no {export}")

        if links_optional:
            continue
        own_row, own_text = row.get("build-own row", "").strip("` "), ""
        if own_row.lower() in SHARED_EMPTY:
            if any(not module.startswith("kit/") for module in modules):
                report(f"{q}: the owner is game code and cites no build-own row (its kit searches and the steward's verdict live there)")
        else:
            hit = next((r for r in build_own if r[0].lower().strip("`* ").startswith(own_row.lower())), None)
            if hit:
                own_text = " | ".join(hit)
            else:
                report(f"{q}: build-own row {own_row!r} is not a first cell of the build-own table")
        lines = [line.strip() for line in row.get("game sheet line", "").split(";") if line.strip().lower() not in SHARED_EMPTY]
        if not lines:
            report(f"{q}: no game sheet line")
        for line in lines:
            hits = [r for r in sheet if r[0].lower().startswith(line.lower())]
            if not hits:
                report(f"{q}: {line!r} is not a line of the game sheet (§4.11)")
            elif components is not None:
                if all(len(r) > 1 and r[1].lower().startswith("not in this game") for r in hits):
                    report(f'{q}: game sheet line {line!r} answers "not in this game"')
                    continue
                names = [[c for c in shared_ticks(r[2] if len(r) > 2 else "") if c in components] for r in hits]
                if all(group and not any(c in kit_cell or c in own_text for c in group) for group in names):
                    report(f'{q}: game sheet line {line!r} names {", ".join(names[0])}; the kit part cell and the build-own row name none of them')
        if preamble:
            for name in writes + reads:
                if name.rstrip("()*") not in preamble[0]:
                    report(f"{q}: the shared preamble does not name {name} (sharedrules.py owners <plan> prints the lines)")

    if not links_optional and header:
        for title in SHARED_FIXED:
            if title not in seen:
                report(f'no row for "{title}" (a row whose Quantity cell starts with it; "not in this game: <reason>" in its owner cell when the game has none)')
    if cat is not None:
        named = " ".join(row.get("quantity (codes)", "") for row in rows)
        problems.extend(shared_catalogue(cat, named, links_optional))
    elif not no_catalogue:
        report("pass --catalogue docs/cards/catalogue.json, or --no-catalogue for a game with no printed card text")
    if obligations:
        problems.extend(shared_public_exports(text, kit, public_plan, obligations, deps, notes if notes is not None else set()))
    return problems


def _load_plan_source(path: Path) -> tuple[Path, str, list[Path]]:
    """Load single-file BUILD_PLAN.md or modular docs/plan/ (+ batches/*.md) and return (base, text, extra_sources)."""
    base = path
    if base.is_dir():
        resolved_base = next((base / cand for cand in ("index.md", "BUILD_PLAN.md") if (base / cand).is_file()), None)
        if resolved_base is None:
            raise FileNotFoundError(f"{base}: directory contains neither index.md nor BUILD_PLAN.md")
        base = resolved_base
    text = base.read_text(encoding="utf-8")
    batches_dir = (base.parent / "batches") if (base.parent / "batches").is_dir() else (base.parent / "plan" / "batches")
    if not batches_dir.is_dir():
        return base, text, []
    batch_files = sorted(p for p in batches_dir.glob("*.md") if p.is_file())
    if not batch_files:
        return base, text, []
    # Respect deterministic order from batches.json when present
    order: list[str] = []
    dag_file = batches_dir.parent / "batches.json"
    if dag_file.is_file():
        try:
            dag = json.loads(dag_file.read_text(encoding="utf-8"))
            raw_batches = dag.get("batches") if isinstance(dag, dict) else None
            order = [str(b.get("id", "")) for b in raw_batches if isinstance(b, dict) and b.get("id")] if isinstance(raw_batches, list) else []
        except Exception:
            order = []
    rank = {bid: i for i, bid in enumerate(order)}
    batch_files.sort(key=lambda p: (rank.get(p.stem, len(order)), p.name.lower()))
    visible_base = "\n".join(visible_markdown(text.split("\n"))[0])
    existing = set(re.findall(r"(?m)^#{2,6}\s+Batch\s+([A-Za-z0-9._-]+)\b", visible_base))
    chunks: list[str] = []
    included: list[Path] = []
    for bf in batch_files:
        if bf.stem in existing:
            continue
        btxt = bf.read_text(encoding="utf-8").strip()
        if btxt:
            chunks.append(btxt)
            included.append(bf)
    if not chunks:
        return base, text, []
    extra_sources = ([dag_file] if dag_file.is_file() else []) + included
    joined = "\n\n".join(chunks)
    if "<!-- include-batches -->" in text:
        text = text.replace("<!-- include-batches -->", joined, 1)
    else:
        m = re.search(r"(?m)^##\s+12\.", text)
        if m:
            text = text[:m.start()] + joined + "\n\n" + text[m.start():]
        else:
            text = text.rstrip() + "\n\n" + joined + "\n"
    return base, text, extra_sources


def load_plan_source(path: Path) -> tuple[Path, str]:
    """Load single-file BUILD_PLAN.md or modular docs/plan/ (+ batches/*.md) transparently."""
    base, text, _ = _load_plan_source(path)
    return base, text


def main() -> int:
    safe_console()
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    for flag in ("--scenarios", "--phases", "--types", "--sessions", "--section", "--batch", "--scenarios-end", "--cover",
                 "--cover-rows", "--cover-skip", "--tsc-stub", "--kit", "--tsc-at", "--cards", "--done", "--layers",
                 "--catalogue", "--max-clauses", "--max-patterns", "--reuse", "--map", "--applicability", "--context-budget", "--packet-check", *TSC_INPUTS):
        if flag in sys.argv:
            v = opt(flag, "")
            if v in args:
                args.remove(v)
    if not args:
        print(__doc__)
        return 2
    if "--public-exports" in sys.argv and "--shared-optional" in sys.argv:
        print("PROBLEM --public-exports cannot be combined with --shared-optional")
        return 1
    path = Path(args[0])
    if CONTEXT_FLAGS & set(sys.argv) and ('--batch' not in sys.argv or '--section' in sys.argv):
        print('PROBLEM worker context options require --batch and cannot combine with --section')
        return 1
    if "--owners" in sys.argv:
        with contextlib.suppress(AttributeError, ValueError):
            sys.stdout.reconfigure(encoding="utf-8")
        try:
            _, owner_src, _ = _load_plan_source(path)
        except (OSError, ValueError) as error:
            print(f"PROBLEM {error}")
            return 1
        return shared_owners(owner_src)
    if any(flag in sys.argv for flag in TSC_INPUTS) and (
        "--tsc" not in sys.argv or "--section" in sys.argv or "--batch" in sys.argv
    ):
        print("PROBLEM --tsc-prelude and --tsc-assert require --tsc validation")
        return 1
    try:
        profile = applicability()
    except (ValueError, OSError) as error:
        print(f"PROBLEM applicability: {error}")
        return 1
    cards_required = profile is None or profile["cards"]["mode"] == "required"
    llm_required = profile is None or profile["llmPlaytest"]["mode"] == "required"
    try:
        path, raw_src, extra_sources = _load_plan_source(path)
    except (OSError, ValueError) as error:
        print(f"PROBLEM {error}")
        return 1
    src = raw_src
    lines = src.split("\n")
    original = None
    fences: list[tuple[int, str, str]] = []
    inline_anchors: list[str] = []
    if profile is None:
        unclosed = sum(1 for l in lines if l.strip().startswith("```")) % 2
    else:
        original = lines
        lines, fences, unclosed, inline_anchors = visible_markdown(lines)
        src = "\n".join(lines)
    heads = headings(lines, original)
    if "--section" in sys.argv or "--batch" in sys.argv:
        return extract(path, lines, heads, extra_sources=extra_sources)
    problems: list[str] = []
    notes: set[str] = set()
    if profile is not None:
        for name in profile.keys() - {"version"}:
            part = profile[name]
            notes.add(f"applicability: {name} {part['mode']}" + (f" — {part['reason']}" if "reason" in part else ""))

    # --- code fences ---
    if unclosed:
        problems.append("unbalanced code fences")

    # --- anchors and § references ---
    anchors = {anchor(h) for _, _, h in heads}
    for t in (re.findall(r"\]\(#([^)]+)\)", src) if profile is None else inline_anchors):
        if t not in anchors:
            problems.append(f"broken anchor #{t}")
    numbered = {m.group(1) for _, _, h in heads if (m := re.match(r"^(\d+(?:\.\d+)*)", h))}
    for r in sorted({r for r in re.findall(r"(?<!BRIEF )(?<!BRIEF)§(\d+(?:\.\d+)*)", src) if r not in numbered}):
        problems.append(f"unresolved §{r}")

    # --- tables; collect first-cell definitions ---
    first_cell_defs: list[str] = []
    xp_rows: dict[str, str] = {}
    scen_sec = section(lines, heads, opt("--scenarios", "Scenario catalogue"))
    if scen_sec and "--scenarios-end" in sys.argv:
        ks, ke = find_heading(heads, opt("--scenarios", "Scenario catalogue")), find_heading(heads, opt("--scenarios-end", ""))
        if ke is None or ke <= ks:
            problems.append(f"--scenarios-end: no heading contains {opt('--scenarios-end', '')!r} after the catalogue")
        else:
            scen_sec = "\n".join(lines[heads[ks][0]:heads[ke][0]])
    scen_start = src.find(scen_sec) if scen_sec else -1
    scen_lines = range(src[:scen_start].count("\n"), src[:scen_start].count("\n") + scen_sec.count("\n") + 1) \
        if scen_sec else range(0)
    in_code, i = False, 0
    while i < len(lines):
        l = lines[i]
        if l.strip().startswith("```"):
            in_code = not in_code
            i += 1
            continue
        if (not in_code and l.strip().startswith("|") and i + 1 < len(lines)
                and re.match(r"^\|[\s\-:|]+\|$", lines[i + 1].strip())):
            n, j = len(table_cells(l)), i + 2
            while j < len(lines) and lines[j].strip().startswith("|"):
                cells = table_cells(lines[j])
                if len(cells) != n:
                    problems.append(f"line {j + 1}: table row has {len(cells)} cells, header has {n}")
                for span in re.findall(r"`[^`]*`", lines[j]):
                    if re.search(r"(?<!\\)\|", span):
                        problems.append(f"line {j + 1}: unescaped | inside code span {span}")
                if j not in scen_lines:
                    m = re.match(rf"^\s*\**({ID}|D\d+)\**", cells[0])
                    if m:
                        first_cell_defs.append(m.group(1))
                        if m.group(1).startswith("XP-"):
                            xp_rows[m.group(1)] = cells[-1]
                j += 1
            i = j
            continue
        i += 1

    # --- JSON blocks ---
    json_blocks = re.findall(r"```json\n(.*?)```", src, re.S) if profile is None else [block for _, lang, block in fences if lang == "json"]
    for k, block in enumerate(json_blocks, 1):
        try:
            json.loads(block)
        except Exception as ex:  # noqa: BLE001
            problems.append(f"json block {k}: {ex}")

    # --- bold definitions (outside the scenario catalogue), duplicates ---
    outside = src.replace(scen_sec, "") if scen_sec else src
    tables = list(strict_tables(lines, original)) if original is not None else []
    table_rows = [(i, cells[:len(header)]) for _, header, rows in tables for i, cells in rows]
    if profile is not None:
        first_cell_defs = [m.group(1) for i, row in table_rows if i not in scen_lines
                           and (m := re.match(rf"^\**({ID}|D\d+)(?=\s|\*|$)", row[0]))]
    bold = re.findall(rf"^\s*[-*]\s+\*\*({ID})\*\*", outside, re.M)
    seen: set[str] = set()
    for b in bold + first_cell_defs:
        if b in seen:
            problems.append(f"{b} is defined more than once")
        seen.add(b)
    defined = seen
    families = {d.rsplit("-", 1)[0] for d in defined}

    # --- scenario citations ---
    scenario_cells = []
    if profile is None:
        rows = re.findall(rf"^\|\s*({SCENARIO_ROW_ID})\s*\|([^|\n]*)\|", scen_sec, re.M)
    else:
        scenario_cells = [cells for i, cells in table_rows if i in scen_lines and re.fullmatch(SCENARIO_ROW_ID, cells[0])]
        rows = [(cells[0], cells[1] if len(cells) > 1 else "") for cells in scenario_cells]
    scenarios = sorted({sc for sc, _ in rows})
    if not scen_sec:
        problems.append(f"no heading contains {opt('--scenarios', 'Scenario catalogue')!r} (use --scenarios)")
    for sc, cited in rows:
        cited = CITATION.sub(" ", cited)
        for fam in re.findall(r"\b((?:[A-Z][A-Z0-9]*-)*[A-Z][A-Z0-9]*)-\*", cited):
            if not any(f == fam or f.startswith(fam + "-") for f in families):
                problems.append(f"{sc}: no rule of the family {fam}-* is defined")
        for d in re.findall(r"\b(D\d+)\b", cited):
            if d not in defined:
                problems.append(f"{sc}: {d} is not a defined decision")
        for tok in expand_ids(cited):
            if tok.startswith("SC-"):
                continue
            if tok not in defined:
                problems.append(f"{sc}: {tok} is not defined")

    if profile is not None:
        rules_kw = opt("--cover", "Rules")
        rules_heading = find_heading(heads, rules_kw)
        a, b = span_of(lines, heads, rules_heading) if rules_heading is not None else (0, 0)
        rule_rows = [cells for i, cells in table_rows if a <= i < b]
        problems += strict_inventory(section(lines, heads, rules_kw), rule_rows, scenario_cells, defined)

    # --- --cover: every id of the rules section appears in the catalogue ---
    if "--cover" in sys.argv:
        rules = section(lines, heads, opt("--cover", ""))
        if not rules:
            problems.append(f"--cover: no heading contains {opt('--cover', '')!r}")
        wide = r"[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+"
        skip = tuple(x.strip() + "-" for x in opt("--cover-skip", "").split(",") if x.strip())
        fams = tuple(x.strip() + "-" for x in opt("--cover-rows", "").split(",") if x.strip())
        ids = set(re.findall(rf"\*\*({wide})\*\*", rules)) | {
            d for d in re.findall(rf"^\|\s*\**({wide})\**\s*\|", rules, re.M) if d.startswith(fams or ("~",))}
        cited = set(expand_ids(scen_sec)) | set(re.findall(rf"(?<![\w-])({wide})(?![\w-])", scen_sec))
        wild = tuple(f + "-" for f in re.findall(r"\b((?:[A-Z][A-Z0-9]*-)*[A-Z][A-Z0-9]*)-\*", scen_sec))
        for d in sorted(ids):
            if not d.startswith(skip or ("\0",)) and d not in cited and not d.startswith(wild or ("\0",)):
                problems.append(f"rule {d} is not covered by any scenario")

    # --- every scenario assigned to a phase ---
    phase_kw = opt("--phases", "Implementation phases")
    phases = section(lines, heads, phase_kw)
    phase_ids: list[str] = []
    phase_blocks: list[str] = []
    kph = find_heading(heads, phase_kw)
    if kph is not None:
        for k, (_, _, h) in enumerate(section_headings(heads, phase_kw), kph + 1):
            if m := re.match(r"Phase\s+([A-Za-z0-9]+)\b", h):
                phase_id = m.group(1)
                if profile is not None and phase_id in phase_ids:
                    problems.append(f"applicability: Phase {phase_id} is defined more than once")
                phase_ids.append(phase_id)
            if m or (profile is None and re.match(r"Phase\s+\w", h)):
                phase_blocks.append("\n".join(lines[slice(*span_of(lines, heads, k))]))
    if profile is not None and not phase_ids:
        problems.append("applicability: no implementation phase headings")
    if not phases:
        problems.append(f"no heading contains {opt('--phases', 'Implementation phases')!r} (use --phases)")
    else:
        phase_text = "\n".join(phase_blocks) if profile is not None else phases
        refs = {t for t in expand_ids(phase_text) if t.startswith("SC-")}
        if profile is not None:
            problems += [f"applicability: phase references {s} but that scenario is not defined"
                         for s in sorted(refs - set(scenarios))]
        for s in scenarios:
            if s not in refs:
                problems.append(f"{s} is not assigned to any phase")

    # --- session plan: every phase in exactly one batch; every batch has a model and a confidence ---
    sess_kw = opt("--sessions", "Session plan")
    sess = section(lines, heads, sess_kw)
    cd: list[str] = []
    ch, csum, pids = [0, 0], 0, []
    maxc, maxp = int(opt("--max-clauses", "40")), int(opt("--max-patterns", "10"))
    if phases and not sess:
        if "--sessions-optional" not in sys.argv:
            problems.append(f"no heading contains {sess_kw!r} (use --sessions)")
    elif sess and phases:
        where: dict[str, list[str]] = {p: [] for p in phase_ids}
        batches = 0
        if original is None:
            session_tables = legacy_session_tables(sess.split("\n"))
        else:
            a, b = span_of(lines, heads, find_heading(heads, sess_kw))
            session_tables = ((header, rows) for i, header, rows in tables if a <= i < b)
        for header, rows in session_tables:
            header = [c.strip().lower() for c in header]
            cols = {name: next((k for k, c in enumerate(header) if name in c), None)
                    for name in ("phase", "model", "confidence")}
            if None in cols.values():
                continue
            cc, pc = (next((k for k, c in enumerate(header) if w in c), None) for w in ("clauses", "patterns"))
            ch[0] |= cc is not None
            ch[1] |= pc is not None
            for j, cells in rows:
                if len(cells) != len(header):
                    continue
                cells = [c.strip() for c in cells]
                batch = cells[0].strip("`*") or f"row {j + 1}"
                batches += 1
                if cc is not None and cells[cc].strip("`*").isdigit():
                    csum += int(cells[cc].strip("`*"))
                    if int(cells[cc].strip("`*")) > maxc:
                        cd.append(f"{batch} has {cells[cc].strip('`*')} clauses (cap {maxc})")
                if pc is not None:
                    ids = [x.strip("`* ") for x in cells[pc].split(",")]
                    ids = [x for x in ids if x.strip("-—– ")]
                    pids += ids
                    if len(ids) > maxp:
                        cd.append(f"{batch} has {len(ids)} patterns (cap {maxp})")
                toks = phase_tokens(cells[cols["phase"]])
                if not toks:
                    problems.append(f"{batch}: no phases listed")
                for t in toks:
                    if t in where:
                        where[t].append(batch)
                    else:
                        problems.append(f"{batch}: phase {t} has no 'Phase {t}' heading in the phases section")
                if cells[cols["model"]].strip("-—– ") == "":
                    problems.append(f"{batch}: no model")
                if not re.search(r"\d+\s*%", cells[cols["confidence"]]):
                    problems.append(f"{batch}: confidence is not a percentage")
                for name, need in (("worker", r"claude|codex|director|antigravity|gemini|agent|strong|fast"), ("touches", r"\w"), ("gate", r"check|full"),
                                   ("owner", r"\S")):
                    c = next((k for k, h in enumerate(header) if name in h), None)
                    if c is None:
                        notes.add(f"session table has no '{name}' column (the architect schedules by it)")
                    elif not re.search(need, cells[c], re.I):
                        problems.append(f"{batch}: '{name}' cell is empty or not understood")
        if not batches:
            problems.append("session plan has no batch table (columns Batch, Phases, Model, Confidence)")
        else:
            for p, bs in where.items():
                if not bs:
                    problems.append(f"Phase {p} is in no batch")
                elif len(bs) > 1:
                    problems.append(f"Phase {p} is in {len(bs)} batches ({', '.join(bs)})")

    # --- experience features: every defined XP id has a phase or a roadmap entry ---
    road = "\n".join("\n".join(lines[slice(*span_of(lines, heads, k))]) for k, (_, _, t) in enumerate(heads)
                     if "roadmap" in t.lower())
    placed = set(expand_ids(phases)) | set(expand_ids(road))
    for d in sorted(defined):
        if d.startswith("XP-") and d not in placed:
            last = xp_rows.get(d, "")
            if "roadmap" in last.lower() or any(x in phase_ids for x in phase_tokens(last)):
                continue
            problems.append(f"{d} has no phase and no roadmap entry")

    # --- test depth: card tests per clause, default-off paths, the LLM playtest, e2e before review ---
    depth: list[str] = []
    cards = section(lines, heads, opt("--cards", "Card-language test programme"))
    if cards_required and not cards:
        depth.append(f"no heading contains {opt('--cards', 'Card-language test programme')!r} (use --cards)")
    elif cards_required:
        if "expectNotOffered" not in cards:
            depth.append("card tests: the poor-setup helper expectNotOffered is not named")
        nrows, hdr = 0, None
        for l in cards.split("\n"):
            cells = [c.strip() for c in table_cells(l)] if l.strip().startswith("|") else []
            if not cells:
                hdr = None
            elif hdr is None:
                hdr = tuple(next((k for k, c in enumerate(cells) if w in c.lower()), None) for w in ("family", "full", "poor"))
            elif None not in hdr and len(cells) > max(hdr) and not re.fullmatch(r"[\s:-]*", cells[0]):
                nrows += 1
                if not cells[hdr[1]].strip("-—– "):
                    depth.append(f"card tests: family {cells[0]!r} has no full-resolve depth")
                if not re.search(r"expectNot(Offered|Fired)", cells[hdr[2]]):
                    depth.append(f"card tests: family {cells[0]!r} names no poor-setup helper (expectNotOffered or expectNotFired); no family is exempt")
        if not nrows:
            depth.append("card tests: no depth table (columns Family, Full resolve, Poor setup)")
    done = section(lines, heads, opt("--done", "Definition of Done"))
    if not done:
        depth.append(f"no heading contains {opt('--done', 'Definition of Done')!r} (use --done)")
    for need, what in (("expectNotOffered", "the card-test depth gate (a poor test that calls expectNotOffered)"),
                       ("default-off", "the default-off paths"), ("llm playtest", "the LLM playtest")):
        if (need == "expectNotOffered" and not cards_required) or (need == "llm playtest" and not llm_required):
            continue
        if done and need.lower() not in done.lower():
            depth.append(f"the Definition of Done lacks {what}")
    layers = section(lines, heads, opt("--layers", "Layers"))
    if profile is not None and not re.sub(r"^\s*#+.*$", "", layers, flags=re.M).strip():
        depth.append("no nonempty test Layers section")
    if llm_required and "llm playtest" not in layers.lower():
        depth.append(f"the test layers ({opt('--layers', 'Layers')!r}, use --layers) do not name the LLM playtest")
    if kph is not None and llm_required and not any("llm-playtester" in block for block in phase_blocks):
        depth.append("no phase builds the LLM playtest (the kit's llm-playtester)")
    kpre = find_heading(heads, "Shared preamble")
    pre = "\n".join(lines[slice(*span_of(lines, heads, kpre))]) if kpre is not None else ""
    if "e2e" not in pre.lower() or "heavy" not in pre:
        depth.append("the shared preamble does not send a changed flow through the e2e suites and the machine queue (e2e, heavy run)"
                     if pre else "no heading contains 'Shared preamble'")
    if "--depth-optional" in sys.argv:
        notes |= {f"depth: {d}" for d in depth}
    else:
        problems += [f"depth: {d}" for d in depth]

    # --- card encoding: catalogue, AR map, modifier order, screen-text scan, whole-game check, batch size ---
    docs_dir = plan_docs_dir(path)
    cat = Path(opt("--catalogue", str(docs_dir / "cards" / "catalogue.json")))
    if not cat.exists():
        cd.append(f"no catalogue ({cat}): stage 5b")
    if "ar-map.md" not in src:
        cd.append("the plan does not name ar-map.md")
    mo = section(lines, heads, "modifier order")
    if not mo:
        cd.append("no heading contains 'Modifier order'")
    ml = mo.split("\n")
    for n, l in enumerate(ml[:-1]):
        c0 = [c.strip() for c in table_cells(l)] if l.strip().startswith("|") else []
        if (c0 and re.match(r"^\|[\s\-:|]+\|$", ml[n + 1].strip()) is None and not re.fullmatch(r"[\s:-]*", c0[0])
                and not c0[0].startswith("<") and not re.search(r"\b(?:AR|IR)-\d+", l)):
            cd.append(f"Modifier order: row {c0[0]!r} has no AR or IR id")
    if "cardCase" not in cards or "interaction" not in cards.lower():
        cd.append("the card-test section does not name cardCase and 'interaction'")
    if find_heading(heads, "screen-text scan") is None:
        cd.append("no heading contains 'Screen-text scan'")
    for need in ("cards:check", "cards:screen", "cards:whole-game"):
        if need not in done:
            cd.append(f"the Definition of Done lacks {need}")
    if kph is not None and not any("cards:whole-game" in block for block in phase_blocks):
        cd.append("no phase names cards:whole-game")
    for w, on in (("Clauses", ch[0]), ("Patterns", ch[1])):
        if not on:
            cd.append(f"the session table has no {w} column")
    if cat.exists():
        try:
            cj = json.loads(cat.read_text(encoding="utf-8"))
            tot, cp = cj["summary"]["clauses"], [p["id"] for p in cj["patterns"]]
            if ch[0] and tot != csum:
                cd.append(f"{tot} clauses in the catalogue, {csum} in batches")
            cd += [f"pattern {p} is in no batch" for p in cp if ch[1] and p not in pids]
        except Exception:  # noqa: BLE001
            cd.append(f"catalogue ({cat}) does not parse or lacks summary.clauses / patterns")
    if cards_required:
        if "--cards-optional" in sys.argv:
            notes |= {f"cards: {d}" for d in cd}
        else:
            problems += [f"cards: {d}" for d in cd]

    if profile is None or profile.get("sharedRules", {}).get("mode") != "none":
        no_catalogue = "--no-catalogue" in sys.argv
        shared_cat = cat if "--catalogue" in sys.argv or (not no_catalogue and cat.exists()) else None
        shared_kit = Path(opt("--kit", "")) if "--kit" in sys.argv else locked_kit_dir(path)
        shared = shared_rules(raw_src, shared_cat, shared_kit, "--pending-ok" in sys.argv,
                              "--links-optional" in sys.argv, no_catalogue,
                              path if "--public-exports" in sys.argv else None, notes)
        if "--shared-optional" in sys.argv:
            notes |= {f"shared: {problem}" for problem in shared}
        else:
            problems += [f"shared: {problem}" for problem in shared]

    # --- game-kit reuse: Pull rows, the game sheet, the build-own table, the kit-fit review ---
    kd: list[str] = []
    norm = lambda c: re.sub(r"\s+", " ", re.sub(r"[*`]", "", c)).strip().lower()
    slug = r"`([a-z0-9]+(?:-[a-z0-9]+)*)`"
    named = lambda c: "`" in c or "build-own" in c.lower()
    ru = section(lines, heads, opt("--reuse", "Reuse map"))
    if not ru:
        kd.append(f"no heading contains {opt('--reuse', 'Reuse map')!r} (use --reuse)")
    tabs: dict[str, list[list[str]]] = {}
    seen: set[str] = set()
    th, fence, pos = None, False, (0, 1, 2)
    for l in ru.split("\n"):
        if l.strip().startswith(("```", "~~~")):
            fence = not fence
        cells = [c.strip() for c in table_cells(l)] if l.strip().startswith("|") and not fence else []
        if not cells:
            th = None
        elif th is None:
            low = [norm(c) for c in cells]
            th = ("kitmap" if any("kit map" in c for c in low) else "sheet" if any("game sheet" in c for c in low) else "own" if any("what the game builds" in c for c in low)
                  else "map" if all(any(w in c for c in low) for w in ("layer", "kind", "source")) else "x")
            seen.add(th)
            if th == "map":
                pos = tuple(next(k for k, c in enumerate(low) if w in c) for w in ("layer", "kind", "source"))
        elif not all(re.fullmatch(r"[\s:-]*", c) for c in cells):
            trows = tabs.setdefault(th, [])
            if th == "map":
                if len(cells) <= max(pos):
                    continue
                cells = [cells[pos[0]], cells[pos[1]], cells[pos[2]], " ".join(cells)]
            if not norm(cells[0]) and trows:
                cells[0] = trows[-1][0]
            trows.append(cells)
    own, sheet, maprows = tabs.get("own", []), tabs.get("sheet", []), tabs.get("map", [])
    if profile is not None:
        problems += applicability_conflicts(profile, path, src, cards, phases, layers, maprows, sheet, csum, pids)
    if ru and "map" not in seen:
        kd.append("the reuse map has no table with Layer, Kind and Source columns")
    kit, comps = kit_dir(), set()
    pull_line = re.compile(r" {0,3}(?:Batch[ \t]+)?[A-Z][A-Z0-9-]*[ \t]+pulls[ \t]+(?:tag[ \t]+)?(`?)(v\d+\.\d+\.\d+)\1\.?[ \t]*")
    prose = lines if profile is not None else visible_markdown(lines)[0]
    planned = set()
    if any(pull_line.fullmatch(l) for l in lines):
        planned = {m[2] for l in prose if (m := pull_line.fullmatch(l))}
    pin_section = ru if profile is not None else section(prose, headings(prose), opt("--reuse", "Reuse map"))
    vs = [(m.group(0), l) for l in pin_section.split("\n") if not planned or not pull_line.fullmatch(l.lstrip())
          for m in [re.search(r"v\d+\.\d+\.\d+", l)] if m]
    tag = next((v for v, l in vs if re.search(r"\b(pin|pinned|tag)\b", l, re.I)), None)
    if not tag:
        with contextlib.suppress(Exception):
            tag = json.loads((docs_dir.resolve().parent / "kit" / "kit.lock.json").read_text(encoding="utf-8")).get("ref")
    tag = tag or (vs[0][0] if vs else None)
    if not tag and any(norm(r[1]).startswith("pull") for r in maprows):
        kd.append("the reuse map names no kit pin (a line that says pin or tag, with vX.Y.Z)")
    eligible, planned_tags, unchecked_tags = [], [], []
    planned_parts, pin_checked = set(), False
    if kit and tag:
        if planned and re.fullmatch(r"v\d+\.\d+\.\d+", tag):
            eligible = sorted((t for t in planned - {tag} if kit_version(t) >= kit_version(tag)), key=kit_version)
        pin_ref = "refs/tags/" + tag if eligible else tag
        pin_parts = kit_components(kit, pin_ref)
        comps = pin_parts or set()
        pin_checked = pin_parts is not None if eligible else bool(comps)
        if eligible:
            if not pin_checked:
                unchecked_tags.append(tag)
                notes.add(f"kit: Pull rows: {kit_unchecked_tag(kit, pin_ref, f'pin tag {tag}')}")
            for t in eligible:
                ref = "refs/tags/" + t
                if (parts := kit_components(kit, ref)) is not None:
                    planned_tags.append(t)
                    planned_parts.update(parts)
                else:
                    unchecked_tags.append(t)
                    notes.add(f"kit: Pull rows: {kit_unchecked_tag(kit, ref, f'planned pull tag {t}')}")
    locked = None if kit else locked_kit_dir(path)
    if locked and tag:
        with contextlib.suppress(Exception):
            lk = json.loads((locked / "kit.lock.json").read_text(encoding="utf-8"))
            cat = locked / "CATALOG.md"
            comps = set(lk.get("components", {})) | ({d.name for d in locked.iterdir() if (d / "component.json").is_file()}) | (set(re.findall(r"\[`([a-z0-9-]+)`\]\(#", cat.read_text(encoding="utf-8"))) if cat.is_file() else set())
            if lk.get("ref") and lk["ref"] != tag:
                notes.add(f"kit: the plan pins {tag} but {locked / 'kit.lock.json'} holds {lk['ref']}: Pull rows checked against the locked copy")
            tag = lk.get("ref") or tag
        notes.add(f"kit: Pull rows checked against the locked copy {locked} at {tag} (no kit checkout; candidate rows not checked: --kit PATH or $KIT_DIR)" if comps else f"kit: Pull rows NOT checked (no kit checkout; the locked copy {locked} names no component)")
    elif not planned_tags and (not eligible or pin_checked):
        notes.add(f"kit: Pull rows checked against {tag} in {kit}" if pin_checked else "kit: Pull rows NOT checked ("
              + ("no kit checkout" if not kit else "no kit pin in the reuse map" if not tag else f"tag {tag} not in {kit}: git fetch --tags") + ")")
    ownset = {norm(o[0]) for o in own}
    phased = {n for r in maprows if norm(r[1]).startswith("kit phase") for n in re.findall(slug, r[2])}
    at_pin = comps | phased
    allowed = at_pin | planned_parts
    planned_rows = []
    checked_at = tag if not eligible or pin_checked else "any checked tag"
    pull_hint = f" ({', '.join(unchecked_tags)} could not be checked. Run git fetch --tags or correct the tag)" if unchecked_tags else ""
    if planned_tags:
        pull_tags = f"planned pull {'tag' if len(planned_tags) == 1 else 'tags'} {', '.join(planned_tags)}"
        checked_at = f"{tag} or {pull_tags}" if pin_checked else pull_tags
    for layer, kindc, srcc, whole in maprows:
        kind, bare = norm(kindc), srcc
        if not kind.startswith(("pull", "kit phase", "pattern", "port", "new")):
            kd.append(f"reuse map: row {layer!r} has Kind {kindc!r} (use Pull, Kit phase, Pattern, Port or New)")
        if kind.startswith("pull") and (comps or eligible):
            while (b2 := re.sub(r"\([^()]*\)", "", bare)) != bare:
                bare = b2
            names, bare_names = set(re.findall(slug, srcc)), re.findall(slug, bare)
            missing = [n for n in bare_names if n not in allowed]
            if pin_checked and names & allowed and not missing and (not names & at_pin or any(n not in at_pin for n in bare_names)):
                planned_rows.append(repr(layer))
            if not names & allowed:
                kd.append(f"reuse map: Pull row {layer!r} names no kit part of {checked_at}{pull_hint}")
            kd += [f"reuse map: `{n}` (row {layer!r}) is no kit part at {checked_at}{pull_hint}" for n in missing]
        if kind.startswith("kit phase") and not any(re.match(rf"Phase {re.escape(g)}\b", t) for g in re.findall(r"\bGK\w+", whole) for _, _, t in heads):
            kd.append(f"reuse map: Kit phase row {layer!r} names no GK phase of this plan (GK<n> in the row, 'Phase GK<n>' as a heading)")
        if (kind.startswith(("new", "port", "pattern")) or (kind.startswith("kit phase") and "new" in kind)) and norm(layer) not in ownset:
            kd.append(f"reuse map: {'Kit phase' if kind.startswith('kit') else kind.split()[0].capitalize()} row {layer!r} is not in the build-own table")
    if planned_tags:
        pin_label = f"pin {tag} and " if pin_checked else ""
        rows_label = ", ".join(dict.fromkeys(planned_rows)) or "none"
        rows_note = f" (rows requiring a planned tag: {rows_label})" if pin_checked else ""
        notes.add(f"kit: Pull rows checked against {pin_label}{pull_tags} in {kit}{rows_note}")
    mp = Path(opt("--map", "")) if "--map" in sys.argv else docs_dir.resolve().parent / "kit" / "recipes" / "mechanics.md"
    if "sheet" not in seen:
        kd.append("the reuse map has no game sheet table (a header cell names 'Game sheet'): stage 5")
    else:
        kd += [f"game sheet: no row for the line {t!r}" for t in SHEET_LINES if not any(norm(r[0]).startswith(t) for r in sheet)]
        for r in sheet:
            ans = norm(r[1]) if len(r) > 1 else ""
            if not ans.strip("-—– "):
                kd.append(f"game sheet: line {r[0]!r} has no answer")
            elif not ans.startswith("not in this game") and (len(r) < 3 or not named(r[2])):
                kd.append(f"game sheet: line {r[0]!r} names no kit part (in backticks) and no build-own row")
        absent = [r[0] for r in sheet if len(r) > 1 and norm(r[1]).startswith("not in this game")]
        if len(absent) * 2 > len(SHEET_LINES):
            notes.add(f"kit: the game sheet says 'not in this game' on {len(absent)} lines: {', '.join(absent)}")
    # K584: the map's lines under each question of the sheet (kit/recipes/mechanics.md beside the docs folder, or --map): warnings only
    if "--sheet-optional" not in sys.argv and not mp.is_file() and "sheet" in seen:
        notes.add(f"kit: game sheet NOT checked against the mechanics map (no {mp}; --map PATH)")
    if "--sheet-optional" not in sys.argv and mp.is_file():
        if "sheet" not in seen:
            notes.add(f"WARN kit: the plan has no game sheet table, so it was not checked against the mechanics map {mp}")
        else:
            byq, cur, nmap = {}, None, 0
            for l in mp.read_text(encoding="utf-8").splitlines():
                if l.startswith("## "):
                    cur = norm(l[3:])
                c = [x.strip() for x in table_cells(l)] if l.strip().startswith("|") else []
                if len(c) < 2 or re.fullmatch(r"[\s:-]*", c[0]) or norm(c[0]) == "mechanic":
                    continue
                nmap += 1
                if cur in SHEET_LINES:
                    byq.setdefault(cur, []).append((c[0].split(",")[0].strip(), c[1]))
            for t in SHEET_LINES:
                under = byq.get(t, [])
                mnames = {x for _, a in under for x in re.findall(r"`([^`]+)`", a)}
                built = [p for p, a in under if re.match(r"(partly: )?`", a) and "(pending:" not in a]
                for r in sheet if under else []:
                    if not norm(r[0]).startswith(t):
                        continue
                    third = " ".join(r[2:])
                    rn, gone = set(re.findall(slug, third)), len(r) > 1 and norm(r[1]).startswith("not in this game")
                    if built and (gone or (not rn and "build-own" in third.lower())):
                        notes.add(f"WARN kit: game sheet line {r[0]!r} answers {'not in this game' if gone else 'build-own'}, and the mechanics map has built lines under that question: {', '.join(built)}")
                    elif not gone and rn and not rn & mnames:
                        notes.add(f"WARN kit: game sheet line {r[0]!r} names kit part {', '.join(sorted(rn))}, which no mechanics map line under that question names")
            notes.add(f"kit: game sheet checked against the mechanics map {mp} ({nmap} lines under {len(byq)} questions)" if byq else f"kit: the mechanics map {mp} groups no line under a game sheet question ('## <question>' headings): its {nmap} lines were not compared")
    gv = [o for o in own if norm(o[0]).startswith("game verbs")]
    if "own" not in seen:
        kd.append("the reuse map has no build-own table (a header cell names 'What the game builds'): stage 5")
    elif not gv and (any("card-language" in r[2] for r in maprows) or find_heading(heads, "effect language") is not None):
        kd.append("build-own table: no 'Game verbs' row (one per family of the game's own verbs, or 'Game verbs: none' with the coverage diff's counts)")
    # K690: screen, motion and sound code the plan's phases build need build-own rows of their kind
    UIK = (("screen", r"Phase (UC|U\d+)\b"), ("motion", r"Phase V\d*\b"), ("sound", r"Phase AU\d*\b"))
    for w, rx in UIK if "own" in seen else ():
        ph = next((m.group(0) for _, _, t in heads for m in [re.match(rx, t)] if m), None)
        if ph and not any(norm(o[0]).startswith(w) for o in own):
            kd.append(f"build-own table: the plan builds {w} code ({ph}) but has no '{w.capitalize()}' row (one per {w} part the game writes, '{w.capitalize()}: <part>', or '{w.capitalize()}: none' with a reason of six words or more)")
    fit = docs_dir / "plan-review" / "kit-fit.md"
    fit_text = fit.read_text(encoding="utf-8", errors="replace") if fit.is_file() else ""
    fitt = norm("\n".join(visible_markdown(fit_text.split("\n"))[0]) if profile is not None else fit_text)
    if not fitt:
        kd.append(f"no kit-fit review ({fit} is missing or empty): stage 9")
    answered = False
    for o in own:
        o = o + [""] * (5 - len(o))
        name, v, last = norm(o[0]), norm(o[3]).replace("-", " "), o[4]
        if name.endswith(": none"):
            if name in ("screen: none", "motion: none", "sound: none"):
                if sum(norm(x[0]).startswith(name[:-6]) for x in own) > 1:
                    kd.append(f"build-own table: {o[0]!r}: a kind with rows of its own may not also say none")
                elif len(" ".join(o[1:]).replace("-", " ").split()) < 6:
                    kd.append(f"build-own table: {o[0]!r} gives no reason of six words or more")
                continue
            if name != "game verbs: none" or len(gv) > 1:
                kd.append(f"build-own table: {o[0]!r}: only one row, 'Game verbs: none', may say none")
            elif not re.search(r"\d", o[1]):
                kd.append("build-own table: 'Game verbs: none' gives no counts from the coverage diff in its second cell")
            continue
        asked, kid = "steward not asked" in last.lower(), re.search(r"\bK(\d+)\b", last)
        answered = answered or not asked
        if len([x for x in o[1].split(";") if re.search(r"[A-Za-z]", x)]) < 2 and len(re.findall(r"\"[^\"]+\"|`[^`]+`", o[1])) < 2:
            kd.append(f"build-own table: {o[0]!r} names fewer than two phrasings searched in the kit (separate them with ';')")
        if not v.startswith(("kit phase", "candidate", "game code")):
            kd.append(f"build-own table: {o[0]!r} has no verdict (the cell starts with kit phase, candidate or game code)")
        if v.startswith(("kit phase", "candidate")) and not kid and not asked:
            kd.append(f"build-own table: {o[0]!r} has no kit row id (K<n>) and does not say 'steward not asked'")
        if v.startswith("game code") and len(re.sub(r"steward not asked", "", last, flags=re.I).split()) < 6:
            kd.append(f"build-own table: {o[0]!r} is game code with no reason of six words or more")
        if v.startswith("kit phase") and kid and not any(re.match(rf"Phase GK{kid.group(1)}\b", t) for _, _, t in heads):
            kd.append(f"build-own table: {o[0]!r} is a kit phase on row K{kid.group(1)} but the plan has no 'Phase GK{kid.group(1)}' heading")
        if fitt and name not in fitt:
            kd.append(f"kit-fit review: no line for the build-own row {o[0]!r}")
        if v.startswith("candidate") and kit:
            for k in re.findall(r"\bK\d+\b", last):
                rf = kit / "docs" / "plan" / f"{k}.md"
                rt = rf.read_text(encoding="utf-8") if rf.is_file() else ""
                if not re.search(r"^state:\s*done\b", rt, re.M):
                    continue
                part = None
                with contextlib.suppress(Exception):
                    part = next((m["part"] for m in json.loads((kit / "docs" / "mechanics.json").read_text(encoding="utf-8"))["lines"] if m.get("row") == k and m.get("part")), None)
                body = rt.split("---", 2)[-1].strip()
                part = part or next(iter(re.findall(slug, body)), None) or (m.group(1) if (m := re.match(r"([a-z0-9]+(?:-[a-z0-9]+)+):", body)) else None)
                notes.add(f"WARN kit: build-own row {o[0]!r} names candidate {k}, which the kit closed (state: done): use " + (f"`{part}`" if part else f"the part {k}.md names"))
    rl = ru.split("\n")
    if answered and not any(re.match(r"[\s>*-]*Kit steward['’]s reply \(", l) and any(x.lstrip().startswith(">") for x in rl[i + 1:i + 4])
                            for i, l in enumerate(rl)):
        kd.append("the reuse map has no line starting \"Kit steward's reply (<date>)\" with the reply under it as a > block, though build-own rows carry answers")
    mh, mfence = None, False
    for l in ml:
        if l.strip().startswith(("```", "~~~")):
            mfence = not mfence
        c0 = [c.strip() for c in table_cells(l)] if l.strip().startswith("|") and not mfence else []
        if not c0:
            mh = None
        elif mh is None:
            mh = next((k for k, c in enumerate(c0) if "kit function" in c.lower()), -1)
        elif not re.fullmatch(r"[\s:-]*", c0[0]) and not c0[0].startswith("<") and not named(c0[mh] if 0 <= mh < len(c0) else l):
            kd.append(f"Modifier order: row {c0[0]!r} names no kit function (in backticks) and no build-own row")
    # K914: the kit map, the kit librarian's answer for every game sheet line that is in this game: required under kit.rules >= 3
    # (package.json beside the docs folder), checked below that when the table is there
    krules = 0
    with contextlib.suppress(Exception):
        krules = int(json.loads((docs_dir.resolve().parent / "package.json").read_text(encoding="utf-8"))["kit"]["rules"])
    if profile is not None and profile.get("kitMap", {}).get("mode") == "none":
        # the one exemption, for a plan that is not a game's build plan (the scaffold's starter plan, which the build plan replaces)
        if re.match(r"BUILD_PLAN", path.name, re.I):
            problems.append(f"applicability: kitMap none contradicts the plan file {path.name}: a game's build plan carries the kit map")
        if "kitmap" in seen:
            problems.append("applicability: kitMap none contradicts the plan's own kit map table (set kitMap to required, or leave it out)")
    elif "kitmap" not in seen and krules >= 3:
        kd.append("the reuse map has no kit map table (a header cell names 'Kit map'): one row per game sheet line that is in this game, from the kit librarian's answers")
    if "kitmap" in seen:
        order = r"[a-z0-9-]+:[A-Za-z0-9_$*]+"
        mused, adopts, bmu, blevel = set(), [], None, 0
        for l in prose:
            if (h := re.match(r"(#{1,6})\s+(Batch\s+\S+)?", l)):
                if h[2] or len(h[1]) <= blevel:
                    bmu, blevel = (set(), len(h[1])) if h[2] else (None, 0)
            elif (m := re.match(r"[\s>*`-]*must use\**\s*:\**\s*(.*)", l, re.I)):
                mused |= (names := set(re.findall(order, m[1])))
                if bmu is not None:
                    bmu |= names
            elif (m := re.match(r"[\s>*`-]*adoption\**\s*:\**\s*(.*\|.*)", l, re.I)):
                adopts.append(([c.strip() for c in re.sub(r"[*`]", "", m[1]).split("|")], bmu))
        ordered = lambda o, names: o in names or o.split(":")[0] + ":*" in names
        kmap = tabs.get("kitmap", [])
        for r in sheet:
            t = next((x for x in SHEET_LINES if norm(r[0]).startswith(x)), norm(r[0]))
            if len(r) > 1 and norm(r[1]).strip("-—– ") and not norm(r[1]).startswith("not in this game") and not any(norm(k[0]).startswith(t) for k in kmap):
                kd.append(f"kit map: no row for the game sheet line {r[0]!r}")
        for k in kmap:
            k = k + [""] * (6 - len(k))
            ans, od, row = norm(k[1]), re.findall(f"`({order})`", k[2]), f"kit map: row {k[0]!r}"
            kitted, asked = ans.startswith(("in the kit", "partly")), "librarian not asked" not in k[5].lower()
            if not kitted and not ans.startswith("gap"):
                kd.append(f"{row} has no answer (the cell starts with in the kit, partly or gap)")
                continue
            if kitted and not od:
                kd.append(f"{row} is {ans.split(':')[0]!r} but names no order (`part:export` in backticks)")
            kd += [f"{row}: `{o}` is in no batch's Must use line" for o in od if kitted and not ordered(o, mused)]
            if kitted and len(k[3].split()) < 3:
                kd.append(f"{row} does not say what the part brings (three words or more: the tests, state or checks it comes with)")
            if not kitted and "build-own" not in k[2].lower():
                kd.append(f"{row} is a gap but names no build-own row")
            if asked and not re.search(r"\bv\d+\.\d+\.\d+\b", k[5]):
                kd.append(f"{row} names no kit tag it was checked at (vX.Y.Z), and does not say 'librarian not asked'")
            if not asked and not any(norm(k[0]) in (x := norm(f)) and re.search(r"\b(in the kit|partly|gap)\b", x) for f in fit_text.split("\n")):
                kd.append(f"{row} says 'librarian not asked' and the kit-fit review has no line that names the row with its re-checked answer (in the kit, partly or gap)")
            if kitted and norm(k[4]).strip("-—– ") not in ("", "none") and not any(c[0] in od for c, _ in adopts):
                kd.append(f"{row} names a core action, and no batch block has an 'Adoption: <part>:<export> | <action> | <expected result> | <test file>' line for its order")
        for c, names in adopts:
            if len(c) != 4 or not re.fullmatch(r"[a-z0-9-]+:[A-Za-z0-9_$]+", c[0]) or not c[1] or not c[2] or not re.fullmatch(r"tests/[\w./-]+\.test\.tsx?", c[3]) or ".." in c[3]:
                kd.append(f"adoption line {' | '.join(c)!r} is not 'Adoption: <part>:<export> | <action> | <expected result> | tests/<file>.test.ts'")
            elif names is None or not ordered(c[0], names):
                kd.append(f"adoption line for {c[0]}: the Must use line of its batch block does not order that export")
    if "--kit-optional" in sys.argv:
        notes |= {f"kit: {d}" for d in kd}
    else:
        problems += [f"kit: {d}" for d in kd]

    # --- the type contract ---
    if "--tsc" in sys.argv:
        specs, blocks = opt("--types", "Type definitions").split(";"), []
        for spec in specs:
            a, _, b = (x.strip() for x in spec.partition(".."))
            if not a or (_ and not b):
                problems.append(f"--tsc: empty section name in --types {spec!r}")
                continue
            if b:
                ka, kb = find_heading(heads, a), find_heading(heads, b)
                span = None if ka is None or kb is None or kb <= ka else (heads[ka][0], heads[kb][0])
            else:
                ka = find_heading(heads, a)
                span = None if ka is None else span_of(lines, heads, ka)
            if span is None and (b or len(specs) > 1):
                problems.append(f"--tsc: no section for {spec.strip()!r} (--types)")
            if span is not None:
                start, end = span
                blocks += re.findall(r"```ts\n(.*?)```", "\n".join(lines[start:end]), re.S) if profile is None else [
                    block for i, lang, block in fences if start <= i < end and lang == "ts"]
        code = "\n".join(blocks)
        try:
            prelude = tsc_input("--tsc-prelude")
            assertions = tsc_input("--tsc-assert")
            if code and prelude:
                code = with_tsc_prelude(code, prelude[1])
        except ValueError as error:
            problems.append(str(error))
            code = None
        if code == "":
            problems.append("--tsc: no ```ts blocks found in the type-definitions section")
        elif code is not None:
            if "--tsc-stub" in sys.argv:
                code += "\n" + opt("--tsc-stub", "") + "\n"
            local = Path("node_modules") / ".bin" / ("tsc.cmd" if sys.platform == "win32" else "tsc")
            tsc = str(local.resolve()) if local.exists() else shutil.which("tsc")
            if not tsc:
                problems.append("--tsc: TypeScript not found (npm i -D typescript, or install tsc globally)")
            else:
                at = opt("--tsc-at", "") if "--tsc-at" in sys.argv else ""
                if at and not Path(at).is_dir():
                    problems.append(f"--tsc-at: no folder {at}")
                    at = None
                with (contextlib.nullcontext(at) if at else tempfile.TemporaryDirectory()) as tmp:
                    f = Path(tmp) / f"plancheck-contract-{os.getpid()}.ts"
                    cfg = Path(tmp) / f"plancheck-tsconfig-{os.getpid()}.json"
                    staged = Path(tmp) / f"plancheck-assertions-{os.getpid()}.ts"
                    options = {"noEmit": True, "strict": True, "exactOptionalPropertyTypes": True,
                        "noUncheckedIndexedAccess": True, "noImplicitOverride": True, "target": "es2023", "lib": ["es2023", "dom", "dom.iterable"], "jsx": "react-jsx", "module": "esnext",
                        "moduleResolution": "bundler", "allowImportingTsExtensions": True, "skipLibCheck": True}
                    files = [f, cfg]
                    try:
                        f.write_text(code, encoding="utf-8")
                        roots = [f.name]
                        sources = {}
                        if prelude:
                            sources[f.resolve()] = f"--tsc-prelude: contract with {prelude[0]}"
                        if assertions:
                            files.append(staged)
                            staged.write_text(assertions[1], encoding="utf-8")
                            roots.append(staged.name)
                            sources[staged.resolve()] = f"--tsc-assert: {assertions[0]}"
                            options["paths"] = {"plancheck-contract": ["./" + f.name]}
                        if sources:
                            options["traceResolution"] = True
                        cfg.write_text(json.dumps({"compilerOptions": options, "files": roots}), encoding="utf-8")  # TS 6 refuses command-line files beside a tsconfig.json
                        r = subprocess.run([tsc, "-p", cfg.name], cwd=tmp, capture_output=True, text=True, encoding="utf-8")
                        output = tsc_input_output(r.stdout, sources, problems) if sources else r.stdout
                        if assertions:
                            count = len(assertions[1].splitlines())
                            span = f"lines 1–{count}" if count else "empty file"
                            notes.add(f"--tsc-assert: {assertions[0]} {span} compiled")
                            output = output.replace(staged.name + "(", assertions[0] + "(")
                        output += r.stderr
                    finally:
                        for x in files:
                            x.unlink(missing_ok=True)
                    if r.returncode != 0:
                        diagnostics = re.sub(r"\((\d+),(\d+)\): (error|warning) TS", r" line \1:\2 \3 TS", output)  # CI's tsc matcher would annotate the original format
                        problems.append("type contract does not compile:\n" + (diagnostics if assertions else diagnostics[:3000]))

    notes |= kit_warnings(path, lines)

    print(f"{path}: {len(lines)} lines, {len(defined)} defined IDs, {len(scenarios)} scenarios")
    for n in sorted(notes):
        print("NOTE", n)
    for p in problems:
        print("PROBLEM", p)
    print("OK" if not problems else f"{len(problems)} problem(s)")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
