# Plan template

The skeleton of a build plan, with the format of every recurring table. Section numbers matter: phases and code cite them (`§5.9`), and `plancheck.py` resolves them. Rename sections to fit the game (e.g. "Factions" vs "Nations", "Automa" vs "Bot"), but keep the roles and the heading keywords plancheck looks for ("Rules specification", "Type definitions", "Scenario catalogue", "Implementation phases", "Session plan").

## Contents
- Title block
- §0 How to use this document (0.1 Locked decisions, 0.2 Definition of Done, 0.3 Working practices)
- §1 Scope · §2 Source material and the repository
- §3 Rules specification (with Interpretations, Exceptions, Leads)
- §4 Architecture · §5 Pseudo-code · §6 Type contract · §7 Effect languages
- §8 Content pack · §9 UI · §10 Testing · §11 Phases and session plan · §12 Art pipeline and the owner's scans
- §13 VERIFY · §14 Roadmap · §15 Appendices · §16 Sources

---

## Title block

```markdown
# <Game> — Digital Prototype Build Plan

**Purpose:** a complete, implementation-ready specification that LLM coding agents follow to build a playable, private digital version of <game and boxes> in this repository. The first release (v1.0.0) is <what it plays, on which screens, with which art, with the tutorial and lookups>. The release after it adds <polish>. The architecture leaves room for <roadmap hooks>.

| Field | Value |
|---|---|
| Plan version | 1.0, <date> |
| Prototype target | v1.0.0: … |
| Stack | … (versions) |
| Repository | `pateta51-ops/<game>-fan-prototype`, **private**. Holds the dossier, the art, the content and the code |
| Rules sources | `dossier/` in this repository (§16) |
| Content | real data only: built from the dossier's transcriptions into `content/*.json`; placeholders only for <components the dossier lacks> |
| Art | the dossier's game-ready faces (`dossier/art/game/`: JPEG q90, ≈1170×1635 px per standard card, one size), committed; the owner's scans replace files one by one through `scanpipe` (§12) |
| Shared code | game-kit `<tag>` (`C:\projects\game-kit`), pulled into `kit/`; kit phases in this plan: <GK ids, or none>; ported from `<repo>`: <what, or nothing> (§4.11) |
| Play | `npm run dev` on the PC; `npm run phone` + Tailscale Serve for the iPhone, installed to the home screen (§9.14, §15.7) |

**Owner's decisions behind this version (<date>).** <the intake answers, in prose: scope, art, screens, teaching, reuse, models, batches, runner, undo, input, rules decisions>
```

After an independent review, add **"What changed in 1.1"**: the fixes, grouped (pseudo-code, effect language, rules corrections, new interpretations, settled VERIFY items, gates, batches moved between tiers).

## §0 How to use this document

- **Audience:** the coding agents (one batch at a time); the build-architect session (runs batches, reviews major PRs, merges; say whether it runs on the owner's PC or in the cloud); the owner (plays builds, approves mocks, answers questions on the review page, supplies scans later). He is on Windows in PowerShell and is not a developer, so every instruction for him is a complete, copy-pasteable PowerShell command with full paths.
- **Workflow:** numbered, from the scaffold and the first kit pull through content, engine, wireframes, the look, UI, teaching, phone, release 1.0, then the releases 1.1 to 1.3.
- **Batches:** one batch of §11.4 (one phase, or several that share files) = one session = one branch = one PR. The architect runs every unblocked batch whose files do not overlap a running batch. A batch ends when its acceptance passes in the full local suite and on the owner's runner.
- **Process:** how the build runs (models by task, workers, checkpoints, reviews, merging, reports) belongs to the game-build-architect skill, which outranks this plan; it is not restated here. This plan sets only: the contents of `check` and the Full gate (§4.12), which batches need the Full gate (§11.4), PRs in flight (default 2), decisions one file each in `docs/decisions/` (§15.4), post-build notes in every PR (§15.5), the automation rule (no automation of player decisions beyond a UI setting under a written invariant and adversarial tests on real content), verification on real data (a run, or a 3840×2160 screenshot, and 390×664 for the phone), and the e2e suites before review for a batch that changes a flow (§10.8).
- **Mocks in two gates** (§9.0): the layout as plain wireframes first; a themed mock with real components only for an accepted layout; UI code only after both.
- **Normative language:** MUST / SHOULD / MAY (RFC 2119).
- **Rule IDs:** every rule has an ID; code cites it in a comment, tests cite it in their titles, and the kit's `traceability` check with a pending list enforces both (§10.3).
- **Citations:** the abbreviation list (RB p.N, FAQ #N, ERR, `R0nn` rulings, `C0n` conflicts, `CARD`/`DASH` printed component text, forum files…).
- **Tags:**
  - `[IR-nn]`: an interpretation (⚙ = runtime config option);
  - `[VERIFY]`: unconfirmed against the physical components the dossier lacks, so it must live in data or config;
  - `(cand.)`: a candidate op not yet needed by any component.

### 0.1 Locked decisions

```markdown
| # | Decision | Choice |
|---|---|---|
| D1 | Language and runtime | TypeScript strict (`exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`), Node LTS, ES modules |
| D2 | UI framework | React + Zustand + Immer, Vite, Tailwind plus hand CSS |
| D3 | Hosting | The owner's PC: `npm run dev`; `npm run phone` serves a production build on `127.0.0.1:<port>`, published to the iPhone by Tailscale Serve on HTTPS `<port>` (one origin per game: list the ports the other games use). Installable to the home screen; works offline |
| D4 | Scope of v1.0 | <boxes and components>; <what is out> |
| D5 | Players | Solo … / N seats in state; every rule takes a PlayerId |
| D6 | Content | One real pack built from the dossier by a script (§8). Placeholders only for <components the dossier lacks>, flagged, retired when real ones arrive. Tests use the real content plus small synthetic fixtures where a rule needs isolating |
| D7 | Determinism | one seeded PRNG in state; a game is `(seed, options, actions)` and replays exactly |
| D8 | Precedence | owner's decisions > <designated authoritative source> > official rulings > latest printed component text > rulebook text > community consensus (§3.1) |
| D9 | Effect language(s) | component text → card language; AI chart → AI language; both data, validated, with a `custom` escape hatch. The engine never branches on a real component's name or id |
| D10 | The opponent is a kit bot | the kit's `automa` or `opponent` answers its seat's prompts from its seat's view; the human is asked only for the human's own choices inside its effects |
| D11 | Undo | A setting: Safe (default: back to the last reveal) or Free (marked `undoUsed`) (§4.9) |
| D12 | Input | Tap a card or token, then tap a target (same on desktop and phone); drag-and-drop on desktop as a convenience |
| D13 | Art | Every face is one JPEG, quality 90, ≈470 px per inch (a standard 63.5 × 88.9 mm card is about 1170 × 1635 px), one size, no thumbnails, named `<component-id>-<side>.jpg`; the dossier's faces now, the owner's `scanpipe` crops later, through the art manifest (§12) |
| D14 | Look | From the experience brief (`docs/experience/BRIEF.md`) and the owner-accepted wireframes and theme kit: the game's fonts by role, its traced logo on every menu, palette and materials from the components, every UI element an object of the game's world, one theme kit of frame components and tokens (§9.0) |
| D15 | Teaching | Guided tutorial and tap-to-explain lookups on every icon and keyword (§9.12, §9.13) |
| D16 | Reuse | game-kit first: every layer the kit holds is pulled at tag `<tag>` into `kit/`, which is never edited here; what the game needs and the kit lacks is built in the kit (phases GK…, §4.11) and then pulled; an earlier build is a source only for what the kit neither holds nor plans; a layer is new only with a written reason |
| D17 | Audience | One person; 4K desktop and iPhone; no accessibility layer beyond sensible defaults |
| D18 | Models and workers | Per batch in §11.4: Opus 5.5 (medium at most) or Sonnet 5.5 (low or medium); mock and look batches on Codex. The architect may move a batch up a tier |
| D19 | Delivery | Large batches, few PRs. PR checks run on the owner's self-hosted runner (label `<game>`); the architect merges once checks pass and, for gameplay PRs, an adversarial review agrees |
| D20 | AI-turn presentation | 1.0: shown step by step at a pace setting (Normal / Fast / Instant), no motion; any tap skips. Motion arrives in 1.1 |
| D21 | Repository budget | No file over 50 MB, no Git LFS; committed art under <N> MB; repository under 1.5 GB; mocks small or outside git |
| D22 | Releases | 1.0: no animation, no sound. 1.1: visual effects. 1.2: sound effects and music. 1.3: AI voice-over, if wanted. Then replays and records, the Rust twin, the AI player, two players. Each has its seam from 1.0 (§1.2) |
| D23 | Experience features | The owner's picks from the brief's XP list (§9.0), each with its phase or roadmap entry; none automates a decision, changes a rule or shows hidden information |
```

### 0.2 Definition of Done for v1.0.0

Write it as checkable bullets:
- The owner plays a complete game with every <faction / fighter / scenario> on the 4K desktop and on the iPhone, start to finish, using the UI alone.
- `npm run content:build` turns the dossier into `content/*.json`; `npm run content:check` reports zero errors and every component resolves (no unregistered `custom` handler, no unencoded ability).
- Every rule ID in §3 is implemented and cited by at least one test (traceability gate strict, empty pending list); every scenario in §10.4 passes; the golden replays of §10.5 pass.
- Card-test depth (§10.7): `npm run testing:inventory -- --check` passes with an empty baseline, which means every used language piece is cited, every clause of every component family has a full-resolve test, and every source-derived blocking condition or cost has a `<clause id> poor` test that calls `expectNotOffered` or `expectNotFired` at the blocked effect or branch scope (§10.7). A test that only names a clause, or only shows an effect resolving to nothing, counts for nothing.
- Every module, variant, option and difficulty tier is tested switched on and on its default-off path (§10.4).
- An LLM playtest (§10.9) played the release candidate at the lowest difficulty to the end of a game, and every finding affecting an in-scope release obligation is resolved with evidence on that candidate. A parked finding does not satisfy the release gate; only an owner-accepted scope amendment can remove the affected obligation.
- The card gates pass on the release commit: cards:check, cards:screen and cards:whole-game (§7, §8.1, §10.6, §10.10).
- `npm run sim -- --games <a few hundred> --all`: zero exceptions, zero invariant violations; the sanity bands of §10.6 hold. The run has games in every mode, scenario and difficulty tier in scope (name them here), and the fuzz run (sim-pool `fuzzMain`) reports no `exception`, `violation`, `runaway`, `endless` or dead end.
- The opponent or automa decides from its own seat's view only: the `viewLeaks` test finds nothing and the fuzz run with `hidden: true` reports no `hidden-info` finding.
- Save and resume across reloads and app restarts on the iPhone; export and import of a save; a replay reproduces the final state hash.
- Undo works in both modes and never crosses a reveal in Safe mode.
- The tutorial plays from start to end on the desktop and on the phone; `tutorial:check` passes.
- Every icon and keyword in every rules text opens its glossary entry; `glossary:check` passes.
- Every screen uses only the theme kit (`theme:check` passes), matches its accepted wireframe and passed the director's pass; every XP feature scheduled for 1.0 works.
- 1.0 contains no animation and no sound; every beat of the brief's beat sheet is emitted by name (a test asserts the list).
- The app installs to the iPhone home screen and plays offline (owner check).
- A bug report filed from the game arrives as an issue with its screenshot and save.
- `npm run check` passes on the owner's runner; the Full gate (e2e included) passes once on the release commit.

### 0.3 Working practices in AGENTS.md and CLAUDE.md

§15.1 and §15.2 hold the exact text: AGENTS.md is the worker rules in 15 lines or fewer (Codex workers read it instead of the `game-worker` definition); CLAUDE.md points to it and to the handoff doc and carries the owner-rules block. Neither restates the architect's process.

## §1 Scope

- **1.1 In version 1.0:** the game and boxes, every component family with counts, expansion mixing, options (every ⚙ interpretation, undo mode, presentation speed, cheats in dev mode), the table, teaching, persistence, phone, tooling.
- **1.2 Architected for, not built in 1.0 (each has a hook):** motion in 1.1, sound and music in 1.2 and voice in 1.3 (all three attach to the named beats of `content/beats.json`, which 1.0 emits with nothing listening; the pace setting; the music-state function), replays and records (bookmarks, counters), the Rust engine twin (`engine-rs/`, the twin gate), an AI player (drivers expose `reasons()`), two human players (N seats), variants not yet collected.
- **1.3 Out of scope:** multiplayer over a network, accounts, servers, public hosting, app-store packaging, unofficial variants.

## §2 Source material and the repository

The project is private and personal. What remains are practical rules:

- The repository stays private. Nothing in this plan publishes the game or its art.
- Real card names, card text and art may appear anywhere: content, code comments, tests, fixtures, docs, mocks.
- The engine still never *branches on* a real component's name or id (D9). This is an engineering rule, not an IP rule: behaviour comes from data and registered handlers so that errata, a new printing or the owner's scans change data, not code.
- The dossier under `dossier/` is the source of truth for rules and component text. Agents read it; they MUST NOT edit it except to fix a transcription error, and such a fix is its own decision file citing the scan.
- Fonts: free substitutes (SIL OFL) are copied into `public/fonts/` with their licences; the owner's licensed or traced fonts may be committed, each listed in `public/fonts/LICENSES.md`; paid fonts the owner does not own are never committed.
- Credits: name any community data source and its licence in `README.md` (e.g. a card database under CC BY-NC).
- Repository budget (D21) and the repo gate (§15.7): size, raw scans, secrets, session URLs, tailnet hosts, runner names. No term, card-id or art-folder rules.

## §3 Rules specification (normative)

Subsections by area. Typical areas: source precedence; vocabulary and zones; components and counts; setup (per mode); game structure and end; each step of a turn; keywords (one subsection per keyword family); resources; shared areas; triggers and timing; end of game and scoring; the AI opponent (setup, turn, resolution, choices, effects of the human's cards on it, difficulty, scoring); modules (ships, factions, bosses with special rules); expansion mixing; interpretations; component-specific exceptions; deferred rules; leads.

**Rule format.** One bullet per rule. Quote the printed words when they are the rule:

```markdown
- **KW-ACQ-02** When you acquire a card from the market, also take every token on it (RB p.14; FAQ #3).
- **DMG-03** "A stunned enemy does not attack this round" (RB p.9; R012 confirms it applies to section attacks).
```

ID families are short uppercase area codes (`SET`, `TURN`, `ACT`, `CLN`, `SCR`, `END`…), `KW-<KEYWORD>` for keywords and `<AI>-<AREA>` for the AI (e.g. `BOT-RES`). Number them two digits from 01 within each family. Keep each rule atomic enough to test.

**Interpretations table** (§3.x):

```markdown
| ID | Situation | Decision (implement exactly) |
|---|---|---|
| IR-01 ⚙ | <the gap> | <the decision, with evidence and citations>; config `<key>: <default>` |
```

**Component-specific exceptions** (filled as real components are encoded):

```markdown
| ID | Component | Exception | Rules affected | Encoding | Scenarios |
|---|---|---|---|---|---|
| CARD-001 | <name> `<id>` | … | … | … | SC-… |
```

**Leads** (expected behaviour of components the dossier does not yet hold, *not data*):

```markdown
| # | Component (deck) | Expected pattern | Language features it exercises |
|---|---|---|---|
| L-01 | … | "…" | `op`, `op` |
```

## §4 Architecture

Subsections:
- **4.1 Stack**, with versions and why.
- **4.2 Repository layout:** a tree with comments, marking generated files and where the dossier, the content, the art, the mocks, the bug reports and the tooling live; `kit/` is the locked copy of game-kit (written by `kit.mjs pull`, committed, never edited).
- **4.3 Layering rules:** what may import what, enforced by lint; game code imports a kit component through its index file, and nothing in `kit/` imports game code.
- **4.4 Engine design:**
  - principles;
  - the game's api file over the kernel (code block);
  - state shape;
  - the task stack, prompts, actions and events, in the kernel's shapes and notation;
  - hidden information;
  - the invariants table (`| INV-01 | statement |`).
- **4.5 The AI opponent** (or "enemies are automation, not opponents" for a solo game with no choices of its own).
- **4.6 Extension modules.**
- **4.7 Content system:** the pack built from the dossier, validation layers, coverage gate, the art manifest, asset resolution (scan if present, else a generated face).
- **4.8 UI architecture.**
- **4.9 Persistence, replays and undo:** the kit's `saves` and the kernel's undo by step, pulled: what the game passes in and where the saves screen is mounted; undo as a setting, Safe and Free, one Undo taking back one click, redo, no undo after game over; which events reveal, and whether a random result bars Safe undo; old saves get no work until the owner declares the game complete (his words of 8 and 10 Nov 2026).
- **4.10 Drivers and simulation:** the kit's `sim-pool` with its random driver; the game's own drivers (greedy, planner) as build-own rows, each seeing its own seat's view only and drawing from the driver's randomness; `reasons()` exposed; the bands.
- **4.11 Reuse map:** the kit pin first (the checkout path, the tag and its commit), then one row per layer of `references/reuse-catalogue.md`, the later releases included: `| Layer | Kind | Source | What the game supplies or changes | Phase |`. Kind is Pull (the component and tag), Kit phase (the GK id; planned or new), Pattern (the kit's note, or the example and its path), Port (repo and path in the owner's current clone, and why the kit does not cover it) or New (why). Below the table:
  - the kit phases this plan adds, and which of them wait for the owner's word;
  - the fit check: what is unusual about this game against each pulled component's README, and the kit phase that answers each misfit;
  - a "never copy" list of game-specific code;
  - the result of the effect-language coverage diff (how many distinct ability texts an existing piece covers, and the list that needs new pieces);
  - the game sheet (`references/game-sheet.md`): `| Game sheet line | Answer | Kit part or build-own row |`, every line answered;
  - the kit map, pasted from the kit librarian's answers (kit K914; plancheck requires it at `kit.rules >= 3`): `| Kit map | Answer | Order | Brings | Core action | Checked |`, one row for every game sheet line that is in the game (the first cell starts with the sheet line; an empty first cell continues the line above). Answer starts with `in the kit`, `partly` or `gap`. An in-the-kit or partly row names its `part:export` orders in backticks, each also on a batch's `Must use:` line, and says in three words or more what the part brings. A gap row names its build-own row. Core action is the game action that must run through the part, or `none`. Checked is the kit tag the answer was checked at, or `librarian not asked`;
  - the build-own table: `| What the game builds | Words searched in the kit | Nearest kit part | Verdict | Register id or refusal |`. One row for every New, Port and Pattern row above (the same Layer text), every family of game verbs (rows starting "Game verbs"; one row "Game verbs: none", with the coverage diff's counts in its second cell, when the pack covers every clause; no other row may say none, apart from the three below), every screen part, motion module and sound module the game writes (rows starting "Screen: ", "Motion: " or "Sound: " and the piece's name; plancheck requires at least one row of each kind whose phase the plan has, Phase UC or U<n> for Screen, V for Motion, AU for Sound, and a kind with nothing to build gets one row "Screen: none", "Motion: none" or "Sound: none" with a reason of six words or more), every custom handler, every engine module the kit does not supply, every test helper, and every part you propose as a kit phase. Words searched: two phrasings at least, separated by `;`. The Verdict cell starts with the kit steward's word: kit phase, candidate or game code. The last cell: for kit phase and candidate the steward's row id (`K<n>`; a kit phase also needs its "Phase GK<n>" block); for game code the reason in six words or more (the nearest part and why it does not fit, or why it is this game's alone);
  - the kit steward's reply to that table: the line "**Kit steward's reply (<date>):**", then the reply as a `>` block.

  In the Source cell of a Pull row, component names in backticks stand outside parentheses; verbs, files and recipes go inside parentheses (`plancheck.py` checks each name against the pinned tag, which it reads from the line that says "pin" or "tag"). Kind is one of the five words. A "Pull later" row is checked like a Pull: a part for a later release that does not exist at the pin is a Kit phase row.

  Say "`kit/` is never edited here; a port reads the owner's current clone at `C:\projects\<repo>` and never edits it".
- **4.12 CI/CD on the owner's runner:**
  - the workflows and runner scripts are the kit's `ci-templates` with its three placeholders filled;
  - PR CI (`npm run check`, which includes `node kit/kit.mjs check`) on the self-hosted runner, label `<game>`, under about 6 minutes;
  - the Full gate by `workflow_dispatch` only for engine or gameplay code, broad changes, or once when a whole batch merges; CI skips draft PRs; a changed flow has already passed the e2e suites in its worker's hands (§10.8);
  - the fallback when the runner is off (`tools/architect/local-ci.sh` under a lock, or the steps by hand on the owner's PC);
  - how the runner is installed on the owner's PC (service or not, autostart or not, which user, Python available);
  - never `pull_request_target`; nobody polls;
  - phone serving: `npm run phone` port and the Tailscale Serve command (§15.7).
- **4.13 Roadmap hooks:** one line per hook in §1.2, naming the component or file that is the seam.
- **4.14 Shared rules:** one row for each quantity that two or more kinds of source grant, change or check (a resource, a price, a movement allowance, a limit).
  - **Columns:** `| Quantity (codes) | Game sheet line | Source kinds | Owner module: write; read | Owner phase | First user | Kit part | Build-own row | Combination test | Bypass test |`.
  - **Where the rows come from**, all three checked:
    1. every icon code that `scripts/sharedrules.py matrix <catalogue>` shows in two or more card families, as `{code}` in a Quantity cell;
    2. every interaction group of the catalogue, as its `IX-nn` in a Quantity cell;
    3. nine rows no icon shows, each with its title first in the Quantity cell: Free actions available now; Once-per limits; What counts as a visit or a target; Modified costs (one row for the quantities of §5's Modifier order, naming the same function); Opponent gains; Lasting effects; Triggers and their order; Final scoring; Hidden information. A game without one writes `not in this game: <reason of six words or more>` in its owner cell and `—` in the rest.
  - **Game sheet line:** the §4.11 game sheet line the quantity falls under (two with `;`).
  - **Owner:** `` `module`: `write function`; `read function` ``: one write that every source calls, one read that every check uses.
  - **Owner phase and first user:** the owner phase is an engine phase, and its block names the functions and both tests. First user is the id of the first later batch that adds a source or a check, and nothing else in the cell; the owner's batch is in its dependency chain.
  - **Kit part and build-own row:** the kit parts the owner is built on, as `component:export` (each also on the owner batch's `Must use` line), or `none`. Build-own row is the first cell of the owner module's row in §4.11's build-own table, where its kit searches and the steward's verdict live; `—` only when the owner is a kit module. When the game sheet line names kit components, at least one is in the Kit part cell or named in that build-own row: a row never says less about the kit than its game sheet line.
  - **Tests:** the combination test is table-driven on the poorest state (no fixture that masks a missing grant), named by its test file. The bypass test is the row's entry in the game-root `owners.json`, written `` `owners.json` `<id>` `` (`{ id, owner, match, flags?, hook }`; `id` holds only letters, digits, `_` and `-`; `node kit/kit.mjs check` fails a matching `src/` line outside the owner files), when a pattern can match the write. Where the bypass is a decision or a computation made without the owner, it is a spy test: `` spy: `<test file>` ``. The owner batch writes it.
  - **Every brief:** §11.2's preamble lists the owners; `scripts/sharedrules.py owners <plan>` prints the lines.
  - **Card batches:** a card batch adds a source as data, plus one row in its owner's combination test. If it would compute a shared quantity itself, it stops with a plan gap. (SETI, 6 Dec 2026: movement had seven grant paths and no owner, and one card batch took eight review rounds.)

See `architecture-patterns.md`.

## §5 Engine algorithms (pseudo-code)

One subsection per procedure with ordering subtleties: runner, createGame, round, turn, play a card, text interpreter, payment, market, draw/reshuffle, leaving play, triggers/passives, scoring, the AI's turn, AI clean-up, module procedures, views. Write the pseudo-code in the same notation as the real engine (task pushes, prompts) and cite rule IDs in headings. End with the prompt names used → `PromptKind` table.

**Modifier order** (a subsection of its own; keep the heading text, plancheck reads it). One row for each number that more than one card can change, from the AR map. The engine computes each through one function that every reader and every payment calls, target lists and affordability checks included; a discount is offered at the moment of paying, never banked as something the player must use first.

| Quantity | Applied in this order | Floors and caps | Read or paid at | Kit function or build-own row | AR |
|---|---|---|---|---|---|
| <the cost of a card> | <increases; reductions; halving; free amounts last> | <each reduction keeps its printed minimum> | <every payment; every list that asks "can you pay"> | <`layered`, or "build-own: cost function"> | AR-… |

A game with no ruling for a row has an open question, not an order: the row blocks the batches that encode its modifiers.

## §6 Type definitions (contract)

TypeScript (or the chosen language) blocks for ids, content, both effect languages, config and options (including `cheats` and `allowCheats`), state, tasks/prompts/actions/events, views and module hooks. **They must compile together under the strict flags of §4.1.** plancheck `--tsc` checks it. Anything the pseudo-code uses must be defined here. Expose the author contract from these schemas/catalogue: identifier domains, bindings, required fields and receiver owners. Its owner resolves conventions before consumers; select it as `session-plan.md` §4 describes.

## §7 Effect language(s) reference

- the grammar (card text → blocks → sentences → steps);
- amounts, filters, selectors, conditions;
- the op reference table (`| op | fields | rules | notes |`, with `(cand.)` marks);
- **Identifier domains:** label the game's distinct clause IDs, record keys and receiver/test identities with their stored or derived uses. Its existing validator rejects unknown/wrong-domain values; add no domain the game lacks;
- JSON examples quoting real cards from the dossier;
- the AI language;
- candidates, gaps and the `custom` handler registry;
- text generation (data → readable text; the reading judge's comparison tool, and a fallback where no printed text exists; the UI shows the printed words).
- **No unprinted scope.** A record's phase, moment (start or end), trigger, condition, limit, optional or forced, and duration are its restrictions; the grammar names which keys they are. Each restriction traces to words of its own printed clause or to an AR id on the record (`why: "AR-…"`), and each printed restriction word traces to a restriction on a record of that clause. `content/restriction-words.json` maps restriction values to the printed phrases that justify them ("Start of" for a start moment, "this round" for a round's duration, "you may" for optional), written from the catalogue's wording variants. Lasting effects carry their required typed duration. A record run by a custom handler or a rule switch declares its restrictions in data. The author view preserves those fields and allowed values. `npm run cards:check` fails on any miss. An exception is data with an AR id; one that matches nothing fails.
- **One pattern, one encoding.** All clauses of a catalogue pattern use the same pieces and the same restriction keys, unless the AR map splits the pattern; `cards:check` lists a pattern with two shapes.

## §8 Content pack: built from the dossier

- **8.1 Inputs and mapping:** which dossier files feed which `content/*.json`, by a script (`npm run content:build`), with printed text carried as-is (`printed` fields) beside the encoding. Clause ids and clause text come from `docs/cards/catalogue.json` (stage 5b); the content build never splits text a second time. `npm run cards:check` (in `content:check`) fails when: a face's clauses joined in order differ from its printed text; a clause does not end where a printed sentence or paragraph ends; a face's clause count differs from the catalogue's; a record names a clause that does not exist; a printed clause has no record and is not in `content/open-clauses.json` with its reason (a line that is only data, such as a list of places; or `sweep`, a question that is out).
- **8.2–8.n Encodings per component family:** one table per family (id, printed text, encoding, rule IDs, notes), every component of 1.0.
- **Art references:** how each component names its art file: `<component-id>-<side>.jpg`, the same id the dossier and the owner's scans use (§12).
- **Expected counts (content check):** the component totals and the clauses per family the build must produce; `content:check` fails on a mismatch, an unregistered custom handler or an unencoded ability.
- **Placeholders, if any:** only for components the dossier lacks, listed by id with a `PLACEHOLDER` flag and the VERIFY item that retires each.
- **Fixtures:** small synthetic packs that isolate single rules, replicas of the rulebook's worked examples, and deliberately broken packs with their expected error codes.

## §9 UI specification

**9.0 Experience and theme** (a numbered heading in the plan, `### 9.0 …`, since batches cite it; from `docs/experience/BRIEF.md`, cited by section, its tables not copied):
- the world in five lines and the forbidden looks (BRIEF §1, §2);
- the theme kit: the frame components (`Panel`, `QuestionBox`, `Button`, `Tab`, `Tracker`, `Popover`, `Sheet`, `Notice`, `Divider`) and the token file, each mapped to its K-n entry (BRIEF §3); the fonts by role and where their files live; the logo and the screens that carry it (every menu); `theme:check`;
- the layout: each screen with its accepted wireframe file (BRIEF §4); a screen with no accepted wireframe has no UI phase yet;
- the experience table, one row per feature the owner kept:

```markdown
| XP | Feature | Engine hook (§) | Phase, or roadmap entry |
|---|---|---|---|
| XP-03 | Attack breakdown on tap | modifier sources, §6.4 | X1 |
| XP-11 | Highlight reel | replay bookmarks, §4.9 | Roadmap: after 1.3 |
```

- the beat sheet (BRIEF §7) as `content/beats.json` (beat id and trigger): in 1.0 the UI emits each beat by name and nothing listens; the music-state function (BRIEF §9) exists and is tested, and nothing plays.

With no director, write the first three points yourself from the dossier (`fonts.md`, `vector/`, the components) and schedule the wireframe gate first.

Sections: screens and routes; the desktop table (3840×2160 first; 2560×1440 scaled); cards, tokens and zoom; the prompt → interaction table; AI-turn presentation; feedback and motion (with the speed setting); log; the phone (portrait 390×664 and landscape; tabs, docked decision, bottom sheet, second-tap commit); game over; settings; glossary and lookups; tutorial; offline and home-screen install; bug reports (no proof sheet: owner, 23 Nov 2026).

```markdown
| Prompt kind | Interaction |
|---|---|
| chooseCard | … |
```

Table rules that hold in every build: no thumbnails; table text under every card (`z-index: var(--z-table-text)`); a question that must be answered sits above the board; zoom beside the card within 250 ms on a stable side; icons instead of words in generated text where an icon exists; printed words shown as printed with their icons (`[[icon]]`), never rebuilt from the encoding; a human chooser is asked even with one legal answer, unless the auto-answer setting is on or the plan has the kernel take the only answer for that prompt kind (allowed by the owner, 7 Dec 2026; the prompt-kind table above marks each such kind); the only answer is never taken when the options are not all in sight (a look or scan result), nor for the verbs the plan lists as never automated.

Mock gates: UW (wireframes: grey boxes with titles, every screen, 4K and phone) is accepted before UK (the theme-kit sheet and four key screens with real components); UC builds the theme kit in code; UI phases wait on all three; 1.0 has no animation. No accessibility section beyond sensible defaults (visible keyboard focus, no hover-only actions).

**9.12 Glossary and lookups:** entries for every icon, VOC term, step, token, special-rule heading and keyword, each naming its rule IDs (never shown to the player: owner, 10 Nov 2026); the kit's `glossary`, pulled: where the lookup host is mounted, which texts are drawn through it, its skin; `glossary:check`.

**9.13 Tutorial:** the scenario (a fixed seed chosen so that within N turns the player meets every main mechanic, listed); the script format (narration ≤ 3 sentences, highlight, one locked move or Next or automatic); `docs/tutorial/SCRIPT.md` generated for approval before the UI; `tutorial:check` in CI; expected length.

**9.14 Offline and home-screen install:** manifest, icons, iOS meta, the service worker precaching the app and the art, saves surviving restarts, save export.

**9.15 Bug reports:** the kit's `bug-reporter`, pulled: what the game passes in (its id, its repository, the build id, a snapshot of the open game), where the host, the floating button and the settings are mounted (Menu → Report a bug on every layout), its skin; the repo gate rejects token shapes.

## §10 Testing strategy and scenario catalogue

- **10.1 Layers** (unit, scenario, property, golden, card-language, real-data, e2e, LLM playtest) and where each lives.
- **10.2 Fixtures and helpers:** state builders, a scenario builder (`gameScenario`, `synthScenario`), a prompt-delivery harness, action drivers, assertions.
- **10.3 The traceability gate:** the regex for rule IDs in test titles; deferred families excluded; a pending list that batches empty; strict once the rules phases are done.
- **10.4 Scenario catalogue:**

```markdown
| ID | Rules | Given | When | Then |
|---|---|---|---|---|
| SC-01 | SET-01…11, INV-02 | Real pack, seed `s1`, … | `createGame` | hand 5; … (exact numbers) |
```

  Group scenarios by area. Include regression scenarios for every bug class the review found. "Then" must be checkable: exact counts, exact events, exact prompt kinds.

  **Default-off paths.** Every module, variant, option and difficulty tier gets a set-up scenario with it switched on and one in the plain default game (everything optional off), each asserting the whole set-up the rules give that case. What a rule grants without its module (a difficulty that adds a companion while the Companions module is off) is found only by the second.
- **10.5 Golden examples:** the rulebook's worked examples as replay tests, plus N recorded games; `golden:update` is logged in a decision file.
- **10.6 Simulation and sanity bands:** `sim:smoke` (in `check`): about 50 games; the Full gate: a few hundred games with `--bands`; bands start as warnings and become errors at 1.0; a failing band is a rules or driver bug, never a content change; a perf budget on `applyAction`.
  **Whole-game check** (`npm run cards:whole-game`; batch WG, after the last card batch; the card batches count as done only when it passes). Two runs of one driver that answers only with the engine's legal options, never with an answer of its own making, and with no effect stubbed or skipped; every module of 1.0 is switched on in at least one configuration. The plain run plays by the rules, <N, stated here; at least 200> games per mode and difficulty tier, each to a result the rules give: it proves games finish. The coverage run is the same player with a much larger starting bonus (owner, 20 Nov 2026: starting ahead should on average let it last longer and sometimes win, not guarantee it), through the game's cheat options (`allowCheats`, marked in the record), and nothing else rigged: no stacked deck or hand, no free plays; it plays until its list of unreached clauses stops shrinking. It passes when no game of the plain run ends on a cap, a dead end, an exception or an invariant, and none of the coverage run on an exception or an invariant; every clause of the catalogue resolved in at least one game of either run, or is listed in `tests/whole-game/unreached.json` (its own full-resolve test covers it; a clause run by a custom handler also needs a scripted game that reaches it); and `content/open-clauses.json` holds no `sweep` entry. It writes `docs/testing/whole-game.md`: games started and finished per mode and tier, findings by kind with seed and replay line, clauses never resolved. The same driver exists before the first card batch (phase 7a), and 50 games of it are part of every card batch's acceptance.
- **10.7 Card-language test programme** (keep the heading text and the two helper names: `plancheck.py` and the inventory read them), on the kit's `card-harness`. Depth is counted per clause; a test that merely names a card or a clause counts for nothing.
  - **Inventory** (`npm run testing:inventory`; `--check` in `check`): the language pieces; every distinct printed clause of every component family, by clause id; and, as items of kind `poor`, every clause with a blocking condition or cost, derived from the reviewed printed-clause catalogue and applicable rulings in every family. Use the existing source index. Missing encoding fields cannot remove source-derived test obligations.
  - **Full resolve:** every clause has a test built with `cardCase({ clause, printed, ar }, …)` (the kit's `card-harness` when `node kit/kit.mjs search cardCase` finds it, else the game's helper under that name), titled with its clause id, in a setup where the whole clause resolves, asserting the exact result (state, events, prompt kinds). `printed` is the clause's text from the catalogue, word for word; `ar` is the ruling its pattern has in the AR map. Derive expectations independently from sources/rulings. Specify every reached mandatory choice and assertion checkpoint; query real legal availability. The gate counts a clause only when `printed` equals its text and `ar` is in the rulings log.
  - **Poor setup:** every `poor` item has a test titled `<clause id> poor`, with one setup for each blocking condition the clause itself prints: a false "If", an absent "When" or "After" trigger, an unpayable "X to do Y" cost, the wrong phase or step for a printed one. The test MUST assert that the source-defined blocked effect or branch cannot be taken or fired, and that attempting it causes no effects, through one of two helpers. If only one branch is blocked, the enclosing action and its other legal branches may remain available; the assertion scope must match that distinction:
    - `expectNotOffered(…)` for an effect a player chooses (the player's cards and abilities, any "you may"): the blocked effect or branch is absent from the real legal options (a free-action window included); a prompt cannot offer that blocked choice, and its attempted selection changes no state or events. A prompt naming the enclosing clause for another legal branch is allowed;
    - `expectNotFired(…)` for a forced or triggered effect (enemies, events, locations, the opponent's cards): the blocked effect produces no event or prompt and makes no state change. Unrelated effects and legal sibling branches are checked separately, not mistaken for the blocked effect.

    They are `card-harness`'s when `node kit/kit.mjs search expectNotOffered` finds them, else the game's card-test helpers under the same names, written by the batch that starts the programme. Verify the installed helper API; its existing owner supplies any branch adapter before consumers. "It resolves to nothing" is never a poor test: it passes while the engine offers an illegal choice. What blocks an effect in this game (may an effect that would do nothing be used? is an unpayable "spend X to do Y" offered?) is the arbiter's to rule: cite the AR ids here. A clause those rulings leave usable has no not-offered obligation, and its AR id is the reason; its source-defined branch/partial-resolution behavior is still tested. A refused branch does not prove the action ended: use the actual legal continuation/end choices when completion is asserted.
  - **Interaction rows** (inventory pieces of kind `interaction`, ids `IX-nn`, built from the catalogue's interaction section; cited by test titles only). A test titled with the id for each of: (a) every modifier at every place its row says it must apply, the case where the player did nothing beforehand included, and at every place it must not apply; (b) per quantity of §5's modifier order, a pair of real cards for each two neighbouring steps of the order, every modifier in at least one pair, asserting the ruled result and each floor; (c) every lasting effect resolved twice inside its duration, and read once after it ends; (d) every card with several abilities that share one limit or one cost. Derive due rows from reviewed sources; the encoding scan, including custom/rule-switch records, must agree. Missing rows fail; omitted duration/limit/category fields cannot erase obligations. A row whose second card is not yet encoded waits in the baseline under the batch that will encode it; the baseline is empty before the whole-game check.
  - **Depth table**, one row per component family. No family is exempt from the two middle columns; the Poor setup cell names the helper (plancheck fails a row without one). Extras are the family's own risks:

    ```markdown
    | Family | Full resolve | Poor setup (every source-defined blocker/cost) | Extras | Reason |
    |---|---|---|---|---|
    | Player cards, 96 faces; skills, 48 | every clause | `expectNotOffered` | — | unique texts; player choices in timing windows |
    | Enemies, 30 | every clause | `expectNotFired` | area-prefixed clauses also in the other area (must not apply) | forced effects |
    | Companions, Shades | every clause | `expectNotOffered` for "you may", else `expectNotFired` | flip conditions on both sides of the threshold | few cards, high impact |
    | Side Quests, 37 | every objective completed; every reward | `expectNotFired` | one near miss per objective | objectives are watches that can misfire |
    | Limited Quests 8, Barons 12 | every clause | `expectNotFired` | a full scripted game per requirement and per defeat | custom handlers, first of kind |
    ```
  - **The gate** (`testing:inventory --check`, baseline empty at 1.0) fails on: a language piece no test cites; a clause with no full-resolve test; a `poor` item with no `<clause id> poor` test, or one whose body calls neither helper; a test counted although its body asserts nothing; a stale report; a full-resolve test whose printed text differs from its clause or whose AR is not in the log; an interaction piece that no test title names; a modifier in no interaction row; an encoding inventory or author view that omits a due source-derived obligation or required contract field. In the existing validator, test wrong-domain IDs and missing required metadata/lifetimes, with valid controls. Clause ids are literal in test titles. What the harness's inventory does not measure itself, the game's inventory script does, by passing in only the titles that count.
  - Known bugs are pinned as `it.fails('EXPECTED FAILURE: …')`; fixture-pack tests retire kind by kind as real-card tests cover them; the programme runs in `check` while `check` stays under about 8 minutes, else the family suites move to the Full gate and `check` keeps the inventory gate.
- **10.8 End-to-end flows:** a numbered list (new game; a full turn by tap-tap; the AI turn skipped by a tap; buy or pay; save, reload, export, import; the tutorial's first steps; a bug report dry run), on desktop and phone viewports. A batch that changes a flow (a set-up step, a prompt, a screen) updates the flow and runs both suites before its review, through the machine queue (`heavy run -- <command>`, or npm scripts that wrap it; the kit's `tools/heavy-queue`), never on local Windows; its acceptance names the flows. The Full gate runs them again; it is never where a changed flow first runs.
- **10.9 LLM playtest** (the kit's `llm-playtester`; read its README): Claude reads the rules and plays whole games to win, headless, through one adapter the game supplies, `src/drivers/llm-adapter.ts` (a `GameAdapter`: `rulesText`, `start`, `view` as text from the seat's view only, `options` as the engine's legal answers, `choose`, `done`, `replay`), and an `llm-play` npm script. The API key is read from the git-ignored `.env.local` under the game's own name (`<GAME>_CLAUDE_API_KEY`), never `ANTHROPIC_API_KEY`; each run has a dollar cap the owner sets. Runs: at the lowest difficulty, when the table is built and on the release candidate (the architect starts them; never through the machine queue, since they wait on the API). A free `--dummy` game to the end is part of the phase's acceptance and stays as a replay test. Each finding (an option the rules forbid, a missing set-up piece, a step with no legal answer, a `BUG:` reason) becomes a fix batch with a pinned test; a rules doubt goes to the arbiter. One run ends with a result before the card batches count as done: its decision cap is the whole-game check's longest game times 1.5, its dollar cap the cost the playtester prints for that many decisions, and a run that stops at a cap is no run. Its report gives the result, each finding once, and what was never reached.
- **10.10 Screen-text scan** (`npm run cards:screen`, in `check` from the first UI batch that shows a card; keep the heading text). Over every card face, and every prompt the card tests open (the delivery harness records each with the clause that opened it): the zoom text equals the printed text, every `{code}` drawn as an icon whose label is not empty; a prompt names its clause and shows that clause's printed words with their icons; a prompt that takes a payment shows the amount and who pays what; the options on screen are the engine's options, one for one; a custom handler's own text equals its printed clause (`describeCheck`); no rule id (`plain-text`). A clause that opens a prompt in play and in no card test fails: it was never scanned. Whether the wording makes clear what will happen is not a script's to judge; the LLM playtest and the playtester report that.

## §11 Implementation phases, prompts and session plan

### 11.1 Workflow

A mermaid flowchart of batch dependencies, then: which chain is the critical path, what runs beside it (art, mocks, teaching), where the owner's acceptances sit (the two mock gates, first), and that each batch = one session = one branch (`batch/<id>-<slug>`) = one PR.

### 11.2 Shared preamble

````text
You are a coding session for the <Game> digital prototype (private repository pateta51-ops/<repo>).
Read first: AGENTS.md; docs/SESSION_HANDOFF.md; §15.5.

Use the required sources selected for your batch and phases. The plan is the specification; the dossier under
<folder>/ is the rules source; do not edit the dossier.

Rules for this session:
- Work on branch batch/<id>-<slug> from current main. Your worktree is committed and pushed for you every 15 minutes; also commit
  at every milestone. One PR at the end, body in the template of BUILD_PLAN §15.5. Report once, at
  the end; no timed reports.
- Build exactly what your phases list. Offer extras in one line in the report; do not build them.
- Obtain your work order with `python kit/plan-checker/plancheck.py docs/BUILD_PLAN.md --batch <id>`.
  Read the listed ranges; do not open the plan whole. Add `--packet` only when this batch explicitly adopts it.
- UI work uses only the theme kit's components and tokens (§9.0) and matches the accepted wireframe; a look or
  layout question goes to the director (<slug>-director), never guessed.
- Every rule you implement cites its rule ID in a code comment; every scenario test is titled
  "SC-nn RULE-IDs: ..."; remove the IDs you finished from scripts/traceability-pending.json.
- The engine never branches on a component name or id (D9): behaviour comes from content data and registered
  handlers.
- A shared quantity is written and read only through its owner's functions, listed here (§4.14). A card batch adds
  its source as data plus one row in the owner's combination test; if you would compute such a quantity yourself,
  stop: plan gap.
  <one line per §4.14 row, as `sharedrules.py owners` prints them: Quantity: `module`: `write`; `read`>
- Real content only (D6). Small synthetic fixtures only where a rule needs isolating.
- The UI shows printed words as printed, with their icons; a human chooser with one legal answer is asked, unless the prompt-kind table of §9 says the kernel takes it.
- Shared code: kit/ is a locked copy of game-kit. Read a component's README before using it. Never edit kit/,
  copy it into src/ or rebuild what it holds. A bug or a missing feature there goes in the PR body under
  "Kit gap", with the case that fails. Port from an earlier build only where §4.11 says so; read it, never edit it.
- A kit phase (GK…) is built in the game-kit repository, in your own worktree of it, as its README says
  ("Changing the kit"). Nothing of this game's rules, names, zones, texts or look goes into it.
- Before reporting that something works, run it: npm run check, plus a 3840x2160 screenshot for any UI change
  (390x664 too when the phone layout changed). Say plainly what you could not check.
- A change to a flow (a set-up step, a prompt, a screen) also runs the e2e suites, desktop and phone, before you
  report: through the machine queue (heavy run -- <command>, or the npm scripts that wrap it), never on local Windows.
- Card tests follow §10.7: a full-resolve test per clause, titled with its clause id; for each source-defined blocking
  condition or cost also "<clause id> poor", which calls expectNotOffered or expectNotFired for that blocked effect/branch. Build each with cardCase (the printed clause, its AR id); write no card test before the reading judge's file for your batch is on your branch. A test that cannot fail
  (a bound that always holds, an assertion inside an if, a pattern that also matches the opposite) is rejected
  in review.
- When a rule is unclear, do not guess and do not message the arbiter: follow §3 or the AR map if either covers it; otherwise write the question in docs/questions/<batch>.md, leave that item unbuilt and listed, and go on.
- Escalation: if the batch's escalation rule (BUILD_PLAN §11.4) triggers, stop, push the branch, write in the
  PR body where you stopped and why, and end the session.
- At your first context compaction: commit, push, report where you are, and stop.
````

### Phase format (repeat per phase)

````markdown
#### Phase N — <Name>

**Read first:** §…

**Deliverables**
- …

**Acceptance:** SC-…; coverage …; commands that pass.

**Prompt**
```text
Phase N. <3–6 lines: what to build, by section reference.>
```
````

### Kit phase format (a phase built in game-kit)

````markdown
#### Phase GK4 — game-kit: <component> (kit batch K4)

**Repository:** game-kit (`C:\projects\game-kit`), branch `k4-<name>`. Not this repository.
**Read first:** in the kit, `README.md` ("Changing the kit"), `docs/PLAN.md` ("How a batch works" and the row), the component's rows in `docs/SELECTION.md` and the evidence file they name. In this plan, §… (the interface this game will use).
**What this game needs from it:** <what the game passes in (data, a small interface) and what it calls; the cases of this game the component must handle>.
**New row** (only for work the kit's plan does not list): <the row's text, with the id the kit steward reserved for it (never an id you chose); for a new component, its base for `docs/SELECTION.md`>.

**Deliverables**
- `components/<name>/` with its tests on a fake game, `component.json` and a README of 30 lines at most; the row marked done.

**Acceptance:** the kit's `npm run check` green on its runner; no game's name, rule, zone, card or text in the component; interfaces changed only by addition.
**Pulled by:** Phase <id> of this plan, at the tag the architect gives the merge.

**Prompt**
```text
Phase GK4, in the game-kit repository. <3–6 lines: the component, the seam, what must not go in.>
```
````

The phase id is `GK` plus the number of the kit's batch, so the two plans stay in step; work the kit's plan does not list takes the K number the kit steward reserves.

### Standard phase sequence (adapt)

The last column is a starting point for §11.4; the rating in `session-plan.md` decides.

| Phase | Name | Waits on | Typical model |
|---|---|---|---|
| 0 | Scaffold: `kit.mjs new` (`--existing` when the plan is already committed): the project shell on the kit's TypeScript flags and library versions, the first kit pull and tooling; CI from `ci-templates` on the owner's runner; `check` with what exists, the kit check included; AGENTS.md/CLAUDE.md; `.claude/settings.json` (idle compaction off, no hooks); `setup.ps1` | Nothing | Opus medium (CI wiring on a new runner is the risk) |
| GK<n> | Kit phases: one per kit batch the game needs (`K<n>` in the kit's `docs/PLAN.md`), built in the game-kit repository and ending with a tag. Each sits just before the first game phase that uses it | The kit's own order | Opus medium when it defines what games plug into; Sonnet medium for a lift of size S or a fix |
| 1 | Types and schemas (§6), the content build from the dossier, validator, content check, coverage, text generation, fixtures, the traceability config | 0 | Opus medium (the contract compiles; CSV and transcription edge cases) |
| A | Art pipeline: link the dossier's game-ready faces, the manifest, the owner-scan override, `art:check` | 0 | Sonnet medium (mechanical, with a clear manifest) |
| S0 | Scanning setup: the game's `scanpipe` plug-in from the dossier's draft, the calibration sheet, the import command | A | Opus medium (sizes and orientation rules need judgment on the calibration sheet) |
| S1–Sn | Scan groups in priority order: the owner scans, the session imports, transcribes what the dossier lacked, commits the crops | S0, owner | Opus medium for rules-bearing faces (vision); Sonnet medium for display-only faces |
| 2 | The game on `engine-core` (pulled: RNG, runner, apply, replay, undo, save): its state, zones, invariants, setup, module registries, views, test utilities | 1 | Opus medium (everything depends on it) |
| 3 | The turn loop and the core rules | 2 | Opus medium (the largest surface; first instance of most mechanisms) |
| 4 | The AI opponent / enemy automation | 3 | Opus medium |
| C0 | Card gates before any card: the source-derived obligation inventory and author contract view from existing metadata, its depth gate, `cardCase`, the two not-offered helpers, `cards:check` and interaction pieces; targeted wrong-domain/missing-field controls in the existing gate, all in `check` | 4, GK4 | Opus medium |
| 7a | The legal-move driver on the kit's simulation pool (answers only with the engine's options); 50 games join every card batch's acceptance | 4 | Sonnet medium |
| 5a…5n | Card encoding in the AR map's order, most clauses first: each batch at most 40 clauses and 10 patterns; validated public author contract; records, the reading judge, then tests | C0, 7a, the AR map, relevant receiver/shared-owner batches | Opus medium when the batch has a pattern flagged `engine change: yes`, a one-off or a custom handler; Sonnet medium for `no` patterns whose pieces exist |
| 6 | Modules with special rules (ships, bosses, factions) | 5 | Opus medium |
| 7 | Drivers on the kit's simulation pool, goldens, bands, perf budget | 6, GK9 | Sonnet medium (the pool is pulled) |
| IX | The interaction rows still in the baseline; it ends empty | the last card batch | Opus medium |
| LP | LLM playtest (§10.9): the game's adapter on the kit's `llm-playtester`, the `llm-play` script, a `--dummy` game kept as a replay test. The paid runs are the architect's (lowest difficulty, to win, when the table is built and on the release candidate); their findings come back as fix batches | 7; the owner's API key and dollar cap | Opus medium (the view is the whole game in words, from the seat's view only) |
| WG | The whole-game check (§10.6) and one LLM game to a result (§10.9): card work counts as done here | 6, 7, LP, IX | Sonnet medium; the runs are machine time |
| UW | Wireframes: every screen as grey boxes with titles, 4K and phone, for the owner's acceptance. Run by the director when the game has one (then done, or Worker "Director"); otherwise a Codex batch | Nothing | Codex (design) |
| UK | The look: the theme-kit sheet and four key screens with real components (4K table, phone table, home menu, game over). Same owner as UW | UW accepted; the dossier's faces | Codex (design) |
| UC | The theme kit in code: frame components, token file, fonts, logo, `theme:check` | UK accepted, 0 | Opus medium (every screen copies it) |
| U1–U2 | The table from the accepted wireframe and the theme kit; one component per prompt kind; AI-turn presentation; log; zoom; the screen-text scan (§10.10) joins `check` here | 3, UC | Opus medium (match to the wireframe) |
| U3–U4 | Phone layouts on the kit's phone mode; saves and settings from the kit, skinned; game over | 6, U1, GK5, GK6, GK8 | Opus medium |
| T1 | Glossary entries; lookups on the kit's matcher | U1, GK7 | Opus medium (plain-language writing) |
| T2 | Tutorial engine: the kit's `tutorial`, pulled and mounted | U1 | Sonnet medium |
| T3 | Tutorial script: seed search, script, SCRIPT.md for approval, `tutorial:check` | 7, T1, T2 | Opus medium |
| P | Offline install from the kit, home-screen install, `npm run phone`, Tailscale instructions | U3, GK5 | Sonnet medium (pulled) |
| B | In-game bug reports: `bug-reporter` pulled, configured, mounted, skinned | U3 | Sonnet medium |
| X1–Xn | The experience features for 1.0 (§9.0), grouped by the engine hook they read: trackers and breakdowns; previews and reasons; the game record. Each X phase lists its XP ids under Deliverables | U1, the hook's phase | Opus medium for the first of a kind; Sonnet medium for the rest |
| R | Release 1.0: the Definition of Done walked with evidence (the depth gate and the LLM playtest of the release candidate included), the play checklist; the owner tags the release | everything | Sonnet medium |
| V | Release 1.1, visual effects: the kit's motion frame and effect library (GK11, GK12), then the accepted motion specs as data, frequent beats first | R, the director's motion pass | Opus medium for the layer; Sonnet medium for the specs |
| AU | Release 1.2, sound and music: the kit's sound player (GK13) wired as its README says (beat cues from the motion frame's `onCue`, music states in its table; no clock, beat-to-sound map or state machine of the game's own), the owner's picks | V, the director's sound pass | Sonnet medium |
| VO | Release 1.3, voice-over, if wanted: the kit's voice-over (GK14), the accepted script | AU, the director's voice pass | Sonnet medium |
| D | Later: replays and records, the Rust twin, the AI player | R | Opus medium |

Phases that wait on the owner (a scan, a mock approval, a ruling) get their own batch and a line saying exactly what is needed.

V, AU and VO, and the kit phases they need (GK11 to GK14), are written in full by the amendment for their release. The 1.0 plan carries them as one row each in this sequence and in the reuse map, nothing more.

### 11.4 Session plan

The single place that says which phases run together, on which model, at what effort, with what confidence and when to escalate. `plancheck.py` reads the summary table: every phase heading in §11 must appear in exactly one batch row, and every row needs a model and a confidence percentage. Keep the heading text "Session plan".

**Summary table** (phase ids only in the Phases column, comma-separated; split a mixed phase into 5a/5b in §11 first). The architect schedules from this table alone: Worker is Claude, Codex, or Director (a mock gate the director runs; the architect only waits for it); Touches is the paths the batch writes (batches run together only when these do not overlap; `game-kit: …` for a kit batch, which runs in the kit's repository); Gate is `check`, `full`, or `kit check` for a kit batch; Owner supplies is an acceptance, a scan, a choice or a dash. The evidence behind each confidence figure goes in the per-batch block, not here:

```markdown
| Batch | Phases | Model | Effort | Size | Clauses | Patterns | Confidence | Worker | Touches | Gate | Depends on | Owner supplies | Escalation rule |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| S1 | 0 | Opus 5.5 | medium | M | — | — | 85% | Claude | repo root, `.github/`, `scripts/`, `kit/` | check | — | The runner's PC and label | CI on the runner still red after two fixes → owner question (runner setup) |
| S2 | UW | Codex | medium | S | — | — | 80% | Director | `docs/experience/wireframes/` | check | — | Acceptance of the wireframes | Rejected twice → the director sets a new direction with the owner |
| S3 | A | Sonnet 5.5 | medium | S | — | — | 85% | Claude | `scripts/art/`, `public/art/` | check | S1 | — | A component with no art → stop, list them |
| S5 | 2, 3a | Opus 5.5 | medium | M | — | — | 80% | Claude | `src/engine/` | full | S4 | — | An invariant that cannot hold as specified → stop, plan gap to the planner |
| S7 | 5c | Opus 5.5 | medium | M | 36 | P-02, P-17 | 75% | Claude | `content/effects/`, `tests/cards/` | full | S6 | — | A clause the AR map does not cover → leave it unbuilt, question file |
| S6 | GK4 | Opus 5.5 | medium | M | — | — | 80% | Claude | `game-kit: components/card-harness` | kit check | — | — | The harness cannot be made generic without this game's zone names → stop, plan gap to the planner |
| S9 | LP | Opus 5.5 | medium | S | — | — | 80% | Claude | `src/drivers/llm-adapter.ts`, `tests/replays/`, `package.json` | check | S8 | The API key in `.env.local` and the dollar cap per run | The view cannot be written from the seat's view alone → stop, plan gap to the planner |
| S11 | UK | Codex | medium | M | — | — | 75% | Director | `docs/experience/kit/` | check | S2 accepted | Acceptance of the theme kit and the four key screens | Rejected twice → the director sets a new direction with the owner |
```

**Per batch** (repeat):

````markdown
#### Batch S4 — <Name>

**Phases, in order:** 2, 3a.
**Why batched:** <shared files or dependency chain>.
**Depends on:** S2 merged.
**Size:** M (reads §4.4, §5, §6; writes the kernel and its tests; two test iterations).
**Ratings:** Phase 2 — spec 5, novelty 4, judgment 2, breadth 3, verifiability 4 (SC-01…09).
**Model and effort:** Opus 5.5, medium. <one line on why, and why not Sonnet>.
**Worker, touches, gate:** Claude; `src/engine/`; full.
**Owner supplies:** —.
**Confidence:** 80%. Evidence: … Assumptions: … Hazards: … Tier-up trigger: …
**Escalation:** <the specific trigger> → stop, push, record in the PR body; the architect raises it with the owner.
Must use: <part>:<export>, ...
Adoption: <part>:<export> | <action> | <expected result> | tests/<file>.test.ts
**Acceptance:** SC-01…09; `npm run check`; the property suite.

(The `Adoption:` line is there only when a kit map row gives one of this batch's `Must use:` exports a core action: one line per action, the export on this block's `Must use:` line. Leave it out otherwise. The test file is written before dispatch by someone other than the worker.)

**Prompt**
```text
Batch S4 (Opus 5.5, medium effort). Read AGENTS.md and docs/SESSION_HANDOFF.md, then run
`python kit/plan-checker/plancheck.py docs/BUILD_PLAN.md --batch S4`: it prints this work order and required
reading ranges. Follow them; do not open the plan whole. Implement the phases on one branch.
<Only for an explicitly migrated batch: add --packet and verify its required sources before dispatch.>
<For a Sonnet batch: the files to change, the pattern to copy (file and function), the commands and the exact
acceptance checks.>
Acceptance for this batch: SC-01…09 pass; `npm run check` passes on the owner's runner.
Escalation: <the rule above>.
Finish with the PR body in the template of §15.5. Do not start S5.
```
````

After the per-batch blocks: which batches can start now, the critical path, what runs beside it, the batches blocked on the owner with what each needs, and the escalation tiers (Sonnet → Opus medium; Opus → the owner, as a question with options, through the architect). On an existing project, mark finished batches `done` rather than deleting them.

## §12 Physical components: art pipeline and the owner's scans

The owner's scanning time is the scarcest resource in the project (a full-time job, a family). The plan never puts a scan on the critical path: the dossier's faces ship in 1.0, and the owner's scans replace them group by group, rules-bearing faces first.

- **12.1 Sources:** the dossier's game-ready faces (`dossier/art/game/<item-slug>/<component-id>-<side>.jpg`, with `dossier/art/index.md` saying which are clean, usable or missing); the vector assets (`dossier/vector/`: tokens, glyphs, fonts); the faces still missing (`dossier/gaps.md` and `dossier/scanning/rescan.md`), grouped by priority: G1 faces whose numbers or text the engine needs and the dossier could not verify; G2 rules-bearing faces with usable but imperfect art; G3 display-only faces; G4 backs and tokens.
- **12.2 The in-game image spec (every build of the owner's):** JPEG, quality 90, about 470 px per inch, so a standard 63.5 × 88.9 mm card is about 1170 × 1635 px and a 80.4 × 120.7 mm chart card about 1490 × 2235 px; one size only, drawn at the layout's card size or larger, never a thumbnail; sRGB, no transparency (the cut-out's rounded corners are drawn by the UI); named `<component-id>-<side>.jpg`; committed under `media/scans/<batch>/` (the owner's crops) or `public/art/<source>/` (the dossier's), never more than about 600 KB each; raw TIFFs, PNG cut-outs and overlays stay on the owner's PC.
- **12.3 Build (`npm run art:build`):** reads the dossier's `art/index.md` and the batch manifests, checks every file against the spec (format, size, orientation, dimensions within 2 % of the kind's size), writes `public/art/art-manifest.json` (`{ id, side, source, path, width, height, batch }`), prefers an owner crop over a dossier face when both exist; `art:check` in `check` (every face resolves, every manifest file exists, size limits, manifest up to date, no raw scan formats anywhere).
- **12.4 Scanning with the kit's `scan-ingest` (owner, Windows PowerShell):** the tool is the kit's `scan-ingest` part (Python `scanpipe`), run from the game's checkout; its README ("Rules for agents") is the authority on the command, the backing sheet and the flags. The game's knowledge is one plug-in class in the game's own repository, outside `kit/`. Phase S0 writes it from the dossier's draft (`dossier/scanning/plugin-draft.md`: each component kind with its measured mm size, its orientation rule and its output naming), checks it with the part's plug-in contract test, and asks the owner for a **calibration sheet** with one item of each kind; the session measures the sizes from its manifest, fixes the plug-in and returns the go-ahead. Items larger than the glass are scanned in halves and named `-top` / `-bottom`. Naming: `<group>-<nn>-<side>` in reading order (`g1-01-a`, `g1-01-b`). The plan gives the exact command from that README, with the owner's paths.

  Then `npm run art:import -- <the scan's output folder>` converts the PNG cut-outs to the spec of 12.2 (flattened on white, resized to 470 px per inch from the manifest's `sizeMm`, JPEG q90), copies them to `media/scans/<batch>/`, reports what it replaced and what it could not match, and `art:build` relinks them.
- **12.5 The loop per group:** the owner scans a group and runs `scanpipe`; zips the output folder and uploads it to Google Drive (or commits it when the architect runs on his PC); a session imports it, transcribes what the dossier lacked (vision, Opus for rules-bearing faces, Sonnet for display-only), writes the values into the content with a `source` field naming the crop, commits the crops, and opens a PR that lists each value beside its crop, so the owner can check them before merge.
- **12.6 Transcription conventions (only where the dossier lacked the text):** numbers exactly as printed, never estimated; `null` with `"flag": "UNREADABLE"` and the crop name for what cannot be read; flags `DSL_GAP:`, `RULE_CONFLICT:` (card text wins), `NEW_KEYWORD:`.
- **12.7 Reuse map for the pipeline:** the kit's `scan-ingest` (Pull) and the game's plug-in; for the `art:import` step, search the kit first (`art-pipeline`), and port it only with a reason.

## §13 VERIFY checklist

```markdown
| ID | Item | Current value / interpretation | Where to check |
|---|---|---|---|
| V-01 | … | … (or **Settled from …**) | the component / source |
```

## §14 Roadmap

In the owner's order: 1.1 visual effects, 1.2 sound effects and music, 1.3 AI voice-over if wanted (each built from the director's accepted specs and specified here by amendment when its pass is accepted; every XP feature and beat not built in 1.0 is listed by id with its seam), then replays and records, then the Rust engine twin and an AI player trained against it, two human players, then further boxes or variants. For each, which hook it uses (§1.2, §4.13), what is data-only and what needs code.

## §15 Appendices

- **15.1 AGENTS.md** and **15.2 CLAUDE.md** exact text for Phase 0. AGENTS.md: the worker rules in 15 lines or fewer (read CLAUDE.md and the handoff doc, your batch through `plancheck.py --batch`, your branch, never edit `kit/`, never decide a rule or a look, your own checks only, three strikes, look once, one script for many files, the draft PR with post-build notes, one report of 120 words). CLAUDE.md: the pointer to AGENTS.md and the handoff doc, the owner-rules block, the session names (`<slug>-dossier`, `-arbiter`, `-director`, `-builder`, `-architect`), PowerShell conventions for anything the owner runs. Neither restates the architect's process.
- **15.3 The first `docs/SESSION_HANDOFF.md`,** in the architect's shape and 60 lines at most: where the build stands (nothing built), the kit tag pinned, the session names of the arbiter, the director and the planner, the first three batches, what the owner must supply and for which batch, open review-page items, environment quirks. The architect rewrites it after every merge.
- **15.4 Decision files:** `docs/decisions/<nnn>-<slug>.md` or `<date>-<slug>.md`, one per decision, numbered by the session that merges; never deleted; `docs/decisions/README.md`.
- **15.5 PR template (keep concise, `<= 8 KB`):** summary of what now works, `PASS <sha>` + quoted check/e2e lines, `Must use:` / `Built new` lines, Standing Collateral / `Planner-Waiver` disclosures, rules/look questions, not done, and kit gaps (omit empty headings). Put verbose per-clause, mutant, or inventory tables in committed batch notes (`docs/post-build/notes/<batch>.md`), not inline in the PR body.
- **15.6 `setup.ps1` outline:** git identity, Node, packages, the content and art builds, free ports, Tailscale, the runner (optional), a summary of what's left.
- **15.7 Playing on the iPhone (owner commands):** `npm run phone`, the one-time `tailscale serve --bg --https=<port> http://127.0.0.1:<port>`, the home-screen install steps; and the repo gate (`npm run repogate` or `repo-gate` in `check`).
- **15.8 `.gitignore`** and **`.claude/settings.json`**: `"idleCompaction": false`, no hooks.
- **15.9 Quick reference:** one round in the rulebook's own words.

## §16 Sources

```markdown
| Abbrev. | File | Weight |
|---|---|---|
| RB | rulebook.pdf (edition, printing) | The rules baseline |
```

Also list the code sources: game-kit with its tag and commit, and any of the owner's repos ported from, with the clone path.
