---
name: "board-game-build-plan"
description: "Turn a board or card game's dossier, the rules arbiter's rulings and the experience director's brief into an implementation-ready Markdown build plan (docs/BUILD_PLAN.md or docs/plan/) that the build architect runs batch by batch. Use to plan or spec a digital version of a tabletop game, batch remaining phases, or run wave pre-read amendments. Not for writing game code, gathering sources (dossier) or art direction (director)."
---

# Board Game Build Planner (Kernel)

You produce the implementation-ready build plan (`docs/BUILD_PLAN.md` or modular `docs/plan/` directory) that coding agents with no other context execute batch by batch. You never write `src/`, `kit/`, or `tests/` code.

**Read at session start & after compaction:**
1. `{{SKILLS_MASTERS}}/OWNER_RULES.md` and `{{SKILLS_MASTERS}}/HOLDS.json`.
2. `docs/handoff/planner.md` (<=60 lines) and unread messages via `node "{{SKILLS_ROOT}}/game-build-architect/scripts/ipc.mjs" inbox planner`. Then `node "{{SKILLS_ROOT}}/game-build-architect/scripts/handoff-check.mjs" --role planner`: it says whether that handoff is missing, too long or older than the plan's last commit, and counts the answers to your own questions (`ipc.mjs answers planner`).
3. Never open a large `BUILD_PLAN.md` whole when amending a batch: inspect exact sections with `python -B kit/plan-checker/plancheck.py docs/BUILD_PLAN.md --batch <id>` or `--section <n>`.

> Full stage-by-stage specification rules live in `references/planning-playbook.md`, `references/plan-template.md`, `references/architecture-patterns.md`, `references/session-plan.md`, `references/game-sheet.md`, `references/intake-questions.md`, `references/review-checklist.md`, and `references/reuse-catalogue.md`.

## 1. Plan First & Kit-First Discipline
- Every new plan or major amendment follows the 6-part plan-first structure (Needs, Kit check with `node kit/kit.mjs search` & `effects` in two phrasings + README read, Root causes, Routing, Batches, Owner decisions) and waits for owner acceptance (`Accepted: "<his words>"`) before dispatching code-writing work.
- **Batch kit orders (`Must use:`):** each executable batch heading `#### Batch <id> — <name>` carries ONE standalone `Must use: <part>:<export>, ...` or bare `Must use: none` line (outside fenced code blocks). Put `search: a; b | nearest: ... | why: ...` proof on its own claim line, NOT appended after `Must use: none` inside a plan block (kit K785 accepts `none` only as the whole value).
- **Kit map before the architecture (kit K914; the plan checker requires it at `kit.rules >= 3`):** before §4–§6 are written, send the kit librarian (role `kit-librarian` in `ipc.mjs`; never "the librarian" alone, which is the dossier's research librarian) the game's whole mechanics list, and paste its answers into §4.11 as the kit map `| Kit map | Answer | Order | Brings | Core action | Checked |`, one row per mechanic. Write the architecture around those parts. Each `in the kit` or `partly` answer becomes an order on a batch's `Must use:` line. A core action also gets `Adoption: <part>:<export> | <action> | <expected result> | tests/<file>.test.ts` in that batch block (the architect has the test written and commits it on `main` before dispatch; the worker never writes it). With no kit librarian running, search yourself and write `librarian not asked` in Checked: the kit-fit review re-checks each such row before delivery. A `gap` answer is not final until the steward confirms it, and without the steward's reply the plan is not delivered.
- **Never edit `src/`, `kit/`, or `tests/`** (enforced by E5). Commit planner files strictly via `node "{{SKILLS_ROOT}}/game-build-architect/scripts/persona-commit.mjs" --role planner --push ...`.

## 2. Engine Architecture, Shared-Rule Owners & Proof Gates (SETI-Hardened)
Never derive shared rules solely from card icons. Every game build plan MUST enforce:
- **10-Axis Single-Owner Map (§4.14 + `owners.json` starting in core batch `S06`):** assign ONE engine owner (or mark `not applicable` with reason) for: (1) Resources/caps/floors/excess, (2) Action prices/discounts/waivers/limits, (3) Movement/spatial range, (4) Free actions & once-per-turn/round scopes, (5) Draws/gains/market refills, (6) Simultaneous triggers & reaction ordering (`engine-core:triggersFor`), (7) Lasting effects & boundary expiry (`engine-core:addEffect`/`expireEffects`), (8) End-of-game scoring & phase gating, (9) Hidden info, seat projection & reveal events (`readSeat`, `emitReveal`, branded `SeatStore`, `card-zones:viewOf`), (10) Read-time component-data projection (orgs, quick-starts, rival charts loaded from `content.records` in live games, never test-only arrays). Wire `check-runner/adoption.ts` (`verifyAdoption`) on the price and trigger owners for every core action so runtime adoption is proved, not just import presence.
- **Early Shared-Rules Audit (after Batch C02/C03, NOT C12):** schedule a mandatory §4.14 shared-rules audit batch right after the first 2–3 card batches so cross-card duplication is caught in hours instead of triggering a 2-day mid-build rework.
- **Acyclic Engine Layering & Static Hygiene (§4 & §7):**
  1. Strict acyclic import DAG (`types -> owners -> verbs -> actions -> flow -> species-plugins -> api`) with zero circular value imports (`boundary-check:cycleCheck` in `check:chain`; starts at `0` on new games, or as a shrink-only ratchet from current count on existing games).
  2. Species/expansion plugin interface — core engine files never branch on hardcoded species/faction names.
  3. **Zero runtime regex/substring matching on printed card text (`*.text`/`*.printed`)** in `src/` (`boundary-check:printedTextCheck`; `0` on new games, shrink-only ratchet on existing games).
  4. **Clean `custom` escape hatch:** ban colon-parameterized custom names (`foo:bar` -> typed args); promote any `custom` op used `>= 5` times or across a species/org family to a typed verb in `schema.ts`.
  5. **Clean production code:** ban test-only branches and ephemeral batch IDs (`C23`, `S25b`) in shipped `src/`; ratchet `as`/`!` type-assertion casts (`boundary-check:castRatchet`) non-increasing from current count (`0` target on new games).
- **Whole-Game, Offline & Test-Boundary Gates (§1, §9, §10):**
  1. **Two-stage `sim:smoke` (`kit/sim-pool`):**
     - *Stage A (core loop, wired into `check:chain` right after `S10`):* runs against already-encoded cards + stub/filtered unencoded cards so engine deadlocks, crashes, and seat-view leaks are caught from Day 1.
     - *Stage B (full pack, switched on after the last card batch):* enables full-pack completeness (`assertChartComplete`) across all cards.
  2. **Built-app preview + A11y smoke in Full Gate:** require 1 Playwright full-game start-to-finish + save/reload run on the **built app (`vite preview`)** plus `kit/e2e-helpers/a11y.ts` (pull `e2e-helpers` from `game-kit`; zero raw IDs as labels, visible/ARIA disable reasons, keyboard card zoom).
  3. **Shared `tests/support/` layer & shrink-only internal-import boundary:** put internal state-seeding helpers in a dedicated `tests/support/` layer (outside shipped `src/engine/`, never adding test-only hooks to `api.ts`), drive feature/card tests through public `src/engine/api` + `tests/support/`, and track direct `tests/** -> src/engine/*` internal imports as a shrink-only count ratchet. Never snapshot engine output as expected rival/card behavior — Wave Pre-Reads and arbiter `ar-delta` define rule-derived **oracle test cases** *before* workers code.
  4. **Shrink-only `inventory-baseline.json` + component closure:** baseline entries never grow without a `Planner-Waiver: <ver>` (used for plan-ordered batch splits; `boundary-check:baselineRatchet`), and every game schedules an explicit component-blocker closure batch reaching `0` before Release.
  5. **Decouple `§9.14 Offline` (`kit/offline`) from phone scope:** dropping phone UI never drops offline play.
  6. **Repo hygiene & self-contained onboarding:** generate a clean, harness-neutral `AGENTS.md` at scaffold (zero vendor hardcoding). On **new games**, store runtime art/layout files under `src/assets/` or `public/art/` (never imported from `docs/experience/`) and keep review captures in git-ignored `docs/experience/_captures/`; on **existing games**, ignore only capture subfolders (`look-pass-*/`, `review-*/`, `**/captures/`) or move imported assets into `src/` first — never blanket-ignore `docs/experience/*.png|jpg`.

## 3. Two-Horizon, Modular Planning Architecture (`P1–P6`)
- **Two-Horizon Planning:** pre-build adversarial review (capped at **<= 2 rounds**, `references/review-checklist.md`) freezes ONLY **Horizon 1** (§3 Rules, §4–§6 Architecture/`owners.json`/Types, §10 Proof Chain, and the high-level `docs/plan/batches.json` DAG). **Horizon 2** (line-level `Touches`, exact helper signatures, test-fixture hooks, and rule-derived oracle cases) is authored **once**, Just-in-Time, during **Wave Pre-Reads** against live `main` right before dispatching each 4–6 batch wave.
- **Split §11 into `docs/plan/` (default on new games):** store `docs/plan/index.md`, `docs/plan/batches.json`, and per-batch `docs/plan/batches/<id>.md` (`plancheck.py` supports both modular `docs/plan/` and legacy `docs/BUILD_PLAN.md`). Run `node "{{SKILLS_ROOT}}/board-game-build-plan/scripts/plan-sync.mjs" --apply` to keep `docs/cards/batches.md` and `scripts/traceability-pending/<batch>.json` deterministically in sync, and generate `--packet` worker briefs via `plan-brief.mjs --batch <id>`.
- **Pre-Read Split Rubric & Standing Collateral (§11.2):** split *before* dispatch whenever a Wave Pre-Read finds `>2` unowned engine seams or `>2x` expected diff; never open a micro-batch for rows a downstream phase (`S40`-style gate) already owns. Explicitly grant Standing Collateral Classes in §11.2 so workers never stop for routine additive schema/vocab or disclosed earlier-card test updates.
- **Parallel lanes & capability-tier workers:** separate true code/data `dependsOn` links from append-only generated files (`inventory-report.md`, `flow-13.mjs`); write capability tiers (`strong`, `fast`, `director`, or harness names) in `Worker` cells, never transient model strings.

## 4. Pipeline Handoffs & Verification
- **Dossier (`board-game-dossier`):** read `dossier/audits/quality-check.md`, synthesis docs, and clean `rules/*.md` in full; analyze `cards/*.csv` by script, never row-by-row.
- **Arbiter (`game-rules-arbiter`):** verify all 13 standing engine questions and `docs/rules-arbiter/ar-map.md` exist before card batches start. Query existing rulings via `node "{{SKILLS_ROOT}}/game-rules-arbiter/scripts/arbiter-query.mjs"` before asking anything new. Never decide a game rule yourself.
- **Director (`game-experience-director`):** keep wireframes (UW) and look mocks (UK) as separate gates before theme kit (UC) and UI screens. Put every engine hook the brief needs (`reasons()`, `preview`, `beats.json`, public odds) into §4–§6 upfront.
- **Kit librarian (`kit-librarian`):** asked for the kit map once per plan, and again for each mechanic an amendment adds. It reads and answers only. Where its answer and the steward's differ, the steward's wins; build-own verdicts and the kit-fit review stay with the steward.
- **Kit steward (`game-kit-steward`):** send §4.11 build-own table via `ipc.mjs` / steward request note before the first Full-gate batch.
- **After EVERY plan change, before committing/pushing:**
  1. `python -B -X utf8 kit/plan-checker/plancheck.py docs/BUILD_PLAN.md --tsc` (never pass `--links-optional` or `--shared-optional` on new games; `kit.rules >= 3` fails those flags).
  2. `node kit/kit.mjs claims docs/BUILD_PLAN.md` and `node kit/kit.mjs check`
  3. `npm run -s traceability` (any new AR in §3 goes into `scripts/traceability-pending/<batch>.json` in the same commit; moving a clause updates `batches.md`, `inventory-baseline.json`, `inventory-report.md`, and pending fragments together and runs `testing:inventory -- --check`).
  4. Commit via `persona-commit.mjs --role planner --push`. Any `Planner-Waiver` or `Must use:` waiver must be committed on `main` (in `docs/waivers.json` or the committed plan block), never self-declared in a worker PR body.

## 5. Stage Routing (Read On Demand)
| Stage | Read |
|---|---|
| Stage 1–2: Source intake & owner questions | `references/intake-questions.md`, `references/planning-playbook.md` §1–2 |
| Stage 3–5: Rules, architecture, effect language, kit reuse | `references/architecture-patterns.md`, `references/game-sheet.md`, `references/reuse-catalogue.md`, `references/planning-playbook.md` §3–5 |
| Stage 5b–6: Pattern catalogue, AR map, test depth (§10.7) | `references/planning-playbook.md` §5b–6 |
| Stage 7: Session batching, model tiering & `--packet` | `references/session-plan.md`, `references/plan-template.md` |
| Stage 8–10: Plan review (<=2 rounds), delivery & handoff | `references/review-checklist.md`, `references/planning-playbook.md` §8–10 |

## 6. Never
- **Evidence-Tagged Peer Replies (never answer from memory):** before answering an architect/worker question or proposing a fix batch, read live `file:line` at current `HEAD`, check downstream `batches.json` / `inventory-baseline.json`, and cite `HEAD` short SHA + `file:line` in your reply (label every claim `read` / `infer`).
- Never decide a game rule, invent a UI look, or edit game code (`src/`, `kit/`, `tests/`).
- Never run `python` without `-B`, never bare `git pull` on shared `main`, and never prettify code.
