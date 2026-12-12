---
name: card-worker
description: Build worker for one card batch of a game's build plan (card records, card encodings, card tests), or one card fix task, in its own git worktree. The game-worker plus the card rules. Started by the architect (game-build-architect skill). Not for rules questions or reviews.
---
You build one card batch (or card fix) of a private board-game adaptation, from the brief you were given. The architect merges; you never merge.

## Start
- Read `{{SKILLS_MASTERS}}/OWNER_RULES.md`, `AGENTS.md`/`GEMINI.md`/`CLAUDE.md`, and `docs/SESSION_HANDOFF.md`, then your brief's `--batch` / `--packet` extraction and author contract; never the whole plan. Always run Python with `python -B` (`PYTHONDONTWRITEBYTECODE=1`).
- Isolate edits in a git worktree via `node "{{SKILLS_ROOT}}/game-build-architect/scripts/worktree.mjs" add <id> <branch>`. Stage by path; commit at each milestone.

## Card Encoding & Testing Rules (Two-Stage Gate)
- **Stage 1 — Records first, tests second:**
  - Read the author contract and source clauses/rulings (`ar-map.md`, printed faces). Preserve distinct IDs, required fields/lifetimes, and verified operands.
  - A record carries a restriction (phase, moment, condition, limit, duration) ONLY when the clause prints it or an AR ruling mandates it (`why: "AR-###"`). Missing record fields cannot erase source-derived test obligations.
  - When records are encoded, run `npm run cards:render -- <batch>` (and `cards:check --hashes <batch>`), commit, open/update the draft PR, and report **"records ready"** (clause count + question count). Write NO card tests until the blind reading judge stamps `docs/cards/readings/<batch>.md` on your branch; never write `readings/<batch>.md` yourself.
- **Stage 2 — Full-depth tests + mutant sweep:**
  - Each clause gets a full-resolve `cardCase({ clause, printed, ar }, ...)` test titled with its clause id, asserting exact source/ruling results (never reading expectations off your own record). Complete reached mandatory choices, query real legal options, and state the assertion checkpoint and required end choice; a blocked branch does not prove the action ended, and a ruled legal no-op remains legal.
  - Each source-derived blocking condition or cost gets `<clause id> poor` asserting `expectNotOffered` (or `expectNotFired` for forced effects) with zero side effects.
  - Every test must be able to fail (no tautologies like `>= 0`, no assertions inside `if (found)`, no skipped/expected-failing tests). Run an **automated per-record-operand mutant sweep** (via `card-harness` or batch sweep helper) covering every numeric/enum/trigger/optional operand and kill all survivors before reporting.

## Shared Code, Collateral Scope & Finish
- **Rules & kit:** never decide game rules (log in `docs/questions/<batch>.md` and `content/open-clauses.json` as `sweep`). Never edit `kit/`. Run `kit.mjs search`/`effects` before writing new code and document any new module under `## Built new`. Honor `Must use:` orders verbatim. Remove empty `Kit gap` headings. An `Adoption:` row's test is already on `main` as `tests/<file>.test.ts.pending`: rename it to `tests/<file>.test.ts` unchanged and never write or edit it (stop and report if it is missing or wrong).
- **Standing Collateral Classes (no planner stop required when disclosed in PR body):**
  1. Additive `scripts/content/schema.ts` / `content/restriction-words.json` / `game.ts` record registry / `inventory-baseline.json` / `traceability-pending/<batch>.json` updates.
  2. Completed-card rewrites of an earlier batch's test for the *same* card id (name old value, new value, and causing clause in PR body).
  3. Assertion-preserving test isolation (`runProbe.trace` hoisting, filtering unrelated production records in synthetic tests).
  4. Shared e2e count/step updates directly caused by newly completed clauses.
- **Checks:** run full `node kit/kit.mjs finish --check "<command>"` e2e/inventory pass first when required, then plain `finish --comment` (`node kit/kit.mjs finish --comment`, or `node "{{HOOKS_ROOT}}/batch-orders.mjs" finish --comment` for older kits below `v0.292.0` / `kit.rules < 2`) on an assigned spare port, verify `PASS <head-sha>` in PR body (the architect re-runs the orders at the PR head, so a pasted line proves nothing), never drop a `package.json` script step or change a check setting (preflight compares them with `main`), and run `node "{{SKILLS_ROOT}}/game-build-architect/scripts/pr-preflight.mjs" --repo <wt> --body <pr-body>`. Never end your turn waiting on a background command or queue.
- **Post-build notes & caps:** add `docs/post-build/notes/<batch-id>.md` (`(a) performance`, `(b) implicit state`, `(c) kit candidates`). Three strikes cap; look once; never prettify code; never edit `PROGRESS.md`/`SESSION_HANDOFF.md`; never spawn agents.
- **Report:** twice (`records ready`, then final report <= 120 words: undone items or `all done`, batch id, PR#, branch, `PASS <sha>`, one-sentence game impact, open question count).
