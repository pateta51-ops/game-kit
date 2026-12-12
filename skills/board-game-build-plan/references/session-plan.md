# Session plan: batching phases and choosing models

Read at stage 7, after the phases (§11) exist, and whenever the owner asks which model should code what or how to batch the remaining phases of an existing plan. The output is §11.4 of the plan, in the formats given in `plan-template.md`. This file is the method.

The goal is the cheapest path to a plan that passes its own acceptance. Three things drive the cost of a build: how many times the same context gets read (batching), which model reads it (tiering), and how much the architect spends supervising (polling). The owner's policy, fixed across his builds: **Opus 5.5 at medium effort at most**, **Sonnet 5.5 at low or medium effort** only for small, clearly specified, mostly ported batches, **large batches and few PRs**, and **no polling**.

## 1. Rate every phase

Score each phase 1–5 on five factors, from what the plan actually says about it, not from the phase's name.

| Factor | 1 | 5 |
|---|---|---|
| **Spec completeness** | A goal and little else | Read-first sections, exact deliverables, scenario IDs and commands that must pass |
| **Novelty** | Wires a pulled kit component, or copies a pattern that already exists in the repo or in an earlier batch | First instance of a mechanism nothing else resembles |
| **Judgment required** | None: the spec and the interpretations table decide everything | Rule gaps, design or UX trade-offs left to the implementer |
| **Breadth** | One module, a few files | Cross-cutting: engine, data, UI and tests all change |
| **Verifiability** | Only a human can judge the result | Scenario tests, golden replays or an executable check cover the acceptance |

Rules of thumb:
- Rate from evidence. "Novelty 2" is a claim that the pattern exists: name where (a kit component's README, a section, an earlier batch).
- Split a phase that mixes design with mechanical work. "Add the remaining effect ops" is two phases: the first op of each new kind (novelty 4–5) and the ops that copy it (novelty 1–2). Give the parts their own headings in §11 (5a, 5b) so the batch table can name them.
- A phase whose acceptance is a scenario list is more verifiable than its description suggests; a phase whose acceptance is "the owner approves the mock" is less.

## 2. Form batches

A batch is one session, one branch, one PR. The owner prefers them large.

- **Batch for shared context.** Phases that touch the same modules, or form a chain where each is small, go together so the session reads the engine or the UI once. Two or three phases per batch is normal; a long engine chain is several sequential batches.
- **Fit one session.** Estimate the reading, the writing and two or three test iterations. Size S fits with room to spare; M fits (a long session, or two with a checkpoint handoff); L would need context compaction, so split it. More than about three phases, more than two subsystems, or any single phase that is M on its own, is a sign of L.
- **End at a checkpoint.** A batch ends where the acceptance can be run: tests pass, a replay matches, the board renders. Never end a batch in the middle of a mechanism.
- **Card batches have a hard size.** A batch that encodes cards holds at most 40 printed clauses and at most 10 patterns (a one-off counts as a pattern), whatever its size letter. Its row carries both (§7), and plancheck fails a row over either, a clause in no batch, or a total that differs from the catalogue's. In Radiance every card batch of 33 clauses or fewer landed without a split or a fix round, and every one of 54 or more needed one or shipped its defects unseen; the rate of defects was the same, the reach of the checks was not. This is the one exception to "batch large".
- **Keep tiers apart.** A design phase and a mechanical phase in one batch run on Opus, which wastes the cheap half. Separate them unless the split costs more context re-reading than it saves.
- **Pattern-first sequencing.** Order batches so each new mechanism appears once, early, in an Opus batch, and the batches that replicate it come after, on Sonnet where they qualify. The kernel before the loop; the first prompt kind before the other prompt kinds; the first encoded family before the families that copy it.
- **Separate what is blocked.** A phase that waits on the owner (a scan, a ruling, a mock approval) gets its own batch and a line saying exactly what is needed.
- **Respect the dependency diagram** in §11.1: the architect starts every batch whose dependencies are merged and whose files do not overlap a running batch (about five at once in the cloud container; fewer on the owner's PC). Name the critical path and what runs beside it.
- **Owner requests after the plan** (fixes, tweaks, review rounds) are grouped into batches of their own (`S12b`, `S12c`…), rated and tiered like the rest, and added to §11.4 with their decision file.

## 3. Choose the model and the effort

Two tiers only. Names change over time; say which versions you assumed, so the owner can substitute.

| Tier | Typical profile | Examples |
|---|---|---|
| **Sonnet 5.5, low or medium** | Spec 5, novelty ≤2, judgment 1, breadth ≤2, verifiability ≥4, and mostly pulled from the kit or copied from an existing pattern | The art pipeline from a clear manifest; a pulled kit component configured, mounted and skinned (bug reports, saves, settings); a kit lift of size S, or a kit fix; drivers on the kit's simulation pool; encoded families that only copy existing ops; scenario tests written from the Given/When/Then table; the release checklist with evidence |
| **Opus 5.5, medium** (the default and the ceiling) | Everything else: novelty ≥3, or breadth ≥3, or judgment ≥2, or anything later batches depend on | The scaffold and runner CI; a kit phase that defines what games plug into; the type contract and content build; the engine kernel and task stack; the turn loop; the AI opponent; the first instance of each effect-language mechanism; modules with special rules; table mocks and the table itself; glossary writing; the tutorial script; debugging an ordering bug |

Overrides, in order:
1. The first instance of a mechanism, and anything later batches depend on, runs on Opus regardless of its other scores.
2. If spec completeness is 3 or less, do not pay for coding-time guessing: tighten the spec in the plan (an architect pass that produces exact files, functions and acceptance) and then implement, usually on the same tier. Say so in the batch's Basis.
3. After an escalation, later batches in the same area move up to Opus until one finishes without escalating.
4. When both tiers seem equally likely to pass, pick Sonnet and tighten the prompt; the escalation rule is the safety net.
5. No tier above Opus medium: an Opus batch that cannot finish becomes a question to the owner, through the architect, with options and a recommendation.

Effort: medium by default; low for Sonnet batches that have strong tests. Never high. Never lower the effort to rescue a tier that is already marginal.

## 4. Write the prompt for the tier

The batch prompt is what the architect pastes into the batch session. The lower the tier, the more it must spell out:

| Tier | The prompt must name |
|---|---|
| Sonnet | The exact files to change, the pattern to copy (file and function, in this repo) or the kit component and its README, the commands to run after each change, the exact acceptance checks, and what not to touch |
| Opus | The sections to read, the constraints and invariants, the acceptance checks, and the decisions it may take itself versus record as questions |

Every batch prompt starts with AGENTS.md and the handoff, then `python kit/plan-checker/plancheck.py docs/BUILD_PLAN.md --batch <id>`. That command prints the shared preamble, the batch block and its phase blocks, so the prompt copies none of them. The prompt states the acceptance for the batch as a whole, carries the escalation rule, says to report once in the PR body, and says not to start the next batch. List mandatory sources explicitly in `Read first`, including applicable kit READMEs and the PR template; supply additional required files to preflight with `--read`. Touches identifies permitted writes, not mandatory recursive reading.

**Select context by the work.** Record-only content needs the public author contract and due acceptance. Changes to receivers, legality, timing, shared state, hidden information or resumption also need the affected engine contracts, regardless of model tier.

For content work, the batch's required sources must expose:

- its exact source clauses, verified operands, current rulings and relevant amendments;
- exact output files/Touches, kit orders, acceptance commands and due interaction obligations;
- the game's distinct identifier domains, permitted bindings/categories and required metadata, including a typed lifetime when the source requires a lasting effect;
- the implementing receiver or shared owner where relevant, and its prerequisite batch and existing readiness evidence.

Use the existing reviewed schema, catalogue/index and rulings; select their rows or generate a view, without a second registry. Derive obligations from sources, not authored records. Settle shared conventions in their owning batch before consumers; missing receivers return to that owner, gameplay ambiguities to the arbiter.

**Optional packet migration.** After checking one actual batch's selected sources and size, its plan may opt into `--packet`; use matching `brief-check.py --packet` or `--packet-manifest <file>`. Installed support alone never enables it. `--packet-check` rejects a stale saved manifest; `--context-budget` fails without truncating. Reference resolution proves neither author-contract completeness nor receiver readiness. The content gate checks due fields/obligations; keep original sources available. Counts estimate text size, not billed tokens. The applicability profile has one command, `plancheck.py --applicability <file>`, run separately from batch extraction; a batch prompt names no other profile command.

## 5. Confidence and escalation

**Confidence (0–100%)** is how likely the batch is to pass its acceptance on the recommended tier in one session.
- 85% or more: every factor was rated from explicit plan content; the pattern the batch relies on exists (a kit component at the pinned tag, the repo or an earlier batch); tests cover the acceptance.
- 60–84%: one factor is uncertain, usually because it depends on code an earlier batch has not written yet, on the owner's taste (mocks), or on a component the dossier lacks.
- Below 60%: the recommendation rests on assumptions. Say what would settle it, or tighten the spec.

The explanation names: the evidence behind each rating, the assumptions, the hazards that could make the batch harder than it looks, and the tier-up trigger (the specific finding that should move it to Opus before it starts).

**Escalation rule.** Each batch states when the running session stops and hands off. Defaults, adapted per batch:
- the acceptance fails after two complete attempts;
- the session starts rewriting the type contract (§6) or code outside the batch;
- the pattern the batch assumes is not there, or does not fit;
- an ability the effect language cannot express (stop and propose the op in the PR; the architect decides);
- a rules question comes up that the interpretations table (§3) does not cover (stop that item, record it in the PR body, continue with the rest).

On escalation the session stops, keeps its work on the branch, records in the PR body where it stopped and why, and the architect reruns the batch from the pushed branch on Opus, or raises it with the owner. Escalating early is cheaper than a long struggle on the wrong tier.

## 6. Keep the plan current

The session plan is a forecast; the handoff doc records the actuals. Each merged batch's handoff entry states the planned tier and what happened: finished, escalated, compacted, over-ran. The next planning pass (or the architect, in its first minutes) re-rates the remaining batches from that evidence: an escalation moves the area up; three clean Sonnet batches in a row are evidence that the next similar batch can try Sonnet too.

When the owner asks for this on an existing project:
1. Read CLAUDE.md, AGENTS.md, the handoff doc and the plan. Confirm "done" claims cheaply: the files exist, the test suite passes once with minimal output (or the runner's last run is green).
2. Inventory the remaining phases and the owner's new requests; rate only those; mark completed batches done in the table instead of deleting them, so every phase stays in exactly one batch.
3. Write or refresh §11.4 and bump the plan version with a "What changed" line. If the plan must not change, write `docs/session-batches.md` in the same format instead.
4. Add one pointer line to the handoff doc. Write no code.
5. Reply with the summary table and the questions whose answers would change the batching, on the review page if one exists.

## 7. The columns the architect schedules by

The architect reads the summary table and nothing else, so each row must let it decide alone.

- **Worker:** Claude, Codex or Director. Mock and look batches (UW, UK) are drawn by Codex workers; storyboard clips for the later releases are made by script in the director's passes and are no batch; when the game has a director, the director runs UW and UK itself and their Worker is "Director" (the architect only waits for them); building from an accepted wireframe and theme kit is Claude. Model for a Codex-drawn batch: "Codex".
- **Clauses, Patterns** (card batches; a dash elsewhere): the number of printed clauses the batch encodes and the ids of its patterns, from `docs/cards/catalogue.json`. Cut card batches in the AR map's order; a pattern over the cap is split across batches and keeps one encoding.
- **Touches:** the paths the batch writes, exact enough to tell two batches apart (`src/engine/`, `src/ui/table/`, `content/`, `docs/experience/kit/`). Two batches may run together only when their paths do not overlap; a batch that edits shared files (the type contract, the token file, `package.json`) says so, and runs alone. A kit batch writes `game-kit: components/<name>`: it overlaps no game batch, but two kit batches on one component never run together.
- **Gate:** `full` for engine and gameplay code and broad cross-cutting changes; `check` for UI, CSS, docs and assets; `kit check` for a kit batch (the kit's own CI).
- **Owner supplies:** an acceptance (wireframes, the theme kit, a clip), a scan, a choice, or a dash. Sequence these early: UW has no dependency and goes first, so the layout is accepted while the scaffold and engine batches run; UK follows as soon as the faces exist.
- **The mock gates are batches of their own:** UW, then UK, then UC (the theme kit in code), then the screens. No UI batch depends on anything less than UC.
- **Kit phases** (`GK<n>`) are batches of their own, one component each, built in the game-kit repository. Place each just before the first game batch that uses its component, so it runs beside earlier game batches; that game batch depends on it and starts with the pull. Rate a kit phase like any other: defining what games plug into is design work (Opus); a lift with tiny edits is not. A kit phase that waits for the owner's word (the kit's stage 4, size L) says so under Owner supplies.
- **The LLM playtest** (phase LP) is a batch of its own right after the drivers. Its Owner supplies is the API key in `.env.local` and the dollar cap per run: raise it early, so the first run does not wait. The paid runs are the architect's, not batches; their findings, and those of its test-depth audits, come back as fix batches (`S<n>b`…), rated and tiered like the rest.
- **A batch that changes a flow** (a set-up step, a prompt, a screen) names in its acceptance the e2e flows it runs, desktop and phone, before review.
- **Experience features** (X phases) batch by the engine hook they read, after the first screen exists: the first of a kind on Opus, the rest on Sonnet with the first as the pattern to copy.
