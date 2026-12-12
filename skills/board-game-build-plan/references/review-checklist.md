# Review checklist

Use it twice: as a self-check before calling the plan done (stage 8), and as the brief for an independent reviewer (stage 9).

## A. Mechanical checks
- [ ] `python scripts/plancheck.py <plan>` (this skill's copy) reports OK. With TypeScript available, also run `--tsc`: the type contract compiles under the plan's strict flags.
- [ ] plancheck confirms the session plan: every phase heading in §11 sits in exactly one batch row of the §11.4 summary table, and every row names a model and a confidence percentage.
- [ ] Every type the pseudo-code and the architecture use is defined in the contract. Common misses: the context type, slot-index types, validation-result and invariant-violation types, module interfaces.
- [ ] Every event the pseudo-code emits exists in the event union. Every prompt kind used has a row in the UI interaction table.
- [ ] Every scenario cites defined IDs and is assigned to a phase. Every phase's acceptance names its scenarios.
- [ ] Section references resolve; tables are well formed; JSON examples parse.
- [ ] plancheck reports no test-depth problem, without `--depth-optional` (that flag is only for a plan written before 18 Nov 2026).
- [ ] `python scripts/plancheck.py <plan> --catalogue <catalogue.json> --kit <game-kit folder>` reports 0 `shared:` problems (none are checked when the applicability profile says `sharedRules: none`; `sharedrules.py check` is retired, owner 8 Dec 2026): every shared quantity has a §4.14 row, an owner built before its first user, its build-own row, both tests and its line in the preamble. The bypass test is the row's `owners.json` entry for `kit.mjs check`, or a named spy test where no pattern can match the bypass. One reviewer's whole brief is to hunt for sources the table does not list and for checks that bypass the owner.
- [ ] plancheck reports no `kit:` problem, without `--kit-optional` (that flag is only for a plan written before 21 Nov 2026).
- [ ] Any applicability `none` entry is justified by actual game scope or an already accepted decision. Standing owner defaults remain; no worker has used the profile to waive required work. Inapplicable template checks are adapted to that reason, using the existing profile rather than a second exemption mechanism.
- [ ] The build plan's applicability profile never sets `kitMap` to `none`: that entry is for the scaffold's starter plan only, and plancheck refuses it on `BUILD_PLAN.md` and on any plan that carries a kit map (kit K914).

## B. Classic bug classes in engine pseudo-code
Hand-trace each procedure for these. Each was found in a real plan review.
- [ ] **LIFO ordering:** separate `then()` calls run in reverse. Check round, turn, AI turn, end-of-round effects, trigger flushes and per-target loops.
- [ ] **Unbounded loops:** draw → empty deck → reshuffle → "add a card from X" → X empty or unpayable → draw again… Every loop needs a termination condition (`canAdd…`) and a test.
- [ ] **Computed too early:** a value computed before the side effects it depends on, e.g. "draw up to hand size" computed before the clean-up discards. Compute inside a later task.
- [ ] **Cost vs benefit wording:** "Do X to do Y" (X is a cost; Y only if X is paid) versus "Do X and Y", and "if you did" versus a separate sentence. Encode the difference in the language and test both.
- [ ] **"If able" and dry runs:** what counts as resolvable for playability; whether optional or conditional costs count; whether `ifYouDid` counts (usually not).
- [ ] **Timing of instant states:** collapse or instant loss fires mid-procedure; what happens to cards in flight; whether the end trigger fires once only.
- [ ] **Per-player-count numbers:** setup counts, card removals by player-count marks, shared-deck sizes.
- [ ] **Symmetry assumptions:** rules written for "the player" that the AI also triggers; the human's effects targeting the AI.
- [ ] **Mid-turn state changes:** a faction flips state mid-AI-turn. Does a matched row stay pinned to its side?
- [ ] **Order of setup steps** when two sources list them differently.

## C. Rules fidelity
- [ ] Every rule cites a source; every number matches the source; errata are applied ahead of printed text where they say so.
- [ ] Every designer ruling that settles an edge case appears as a rule, an interpretation or a scenario.
- [ ] Each rulebook worked example is walked step by step and reproduced as a golden scenario.
- [ ] The opponent is the kit's `automa` or `opponent` bot answering its seat's prompts from its seat's view; the Definition of Done has the `viewLeaks` and `hidden: true` checks and names every mode and difficulty tier the simulation must play.
- [ ] The AI section covers matching, fallthrough, every choice function and tie-break, payment, the human's effects on the AI, clean-up, difficulty, end triggers and scoring.
- [ ] Gaps are interpretations with reasoning; contested ones are config flags. No "TBD" anywhere.
- [ ] Facts that only the physical components can settle are VERIFY items and live in data or config.

## D. Agent-executability
- [ ] Each phase is small enough for one agent session and one PR, with read-first sections, deliverables, executable acceptance and a paste-ready prompt.
- [ ] The phase order lets most work proceed before real component data exists. Phases needing real data say so.
- [ ] The shared preamble covers scope discipline, ID citation, the ambiguity procedure, real content only, printed words shown as printed, checkpoints and one report, the escalation rule and the check command.
- [ ] Owner-facing instructions are complete PowerShell commands with full paths.
- [ ] The Definition of Done is a list of checks, each verifiable, and includes the tutorial, the glossary, offline play on the phone, both undo modes and a bug report.
- [ ] The content pack is built from the dossier; every component of 1.0 has an encoding row in §8 with its printed text; placeholders are listed by id with the VERIFY item that retires each; the art manifest and the owner-scan override are specified.
- [ ] §12 names the in-game image spec (JPEG q90, ≈470 px per inch, one size, `<component-id>-<side>.jpg`), the `scanpipe` plug-in phase with a calibration sheet, the scan groups in priority order, the exact PowerShell commands with the owner's paths, and puts no scan on the critical path.
- [ ] The standard features are phases with batches: glossary and lookups, tutorial (with SCRIPT.md approval and `tutorial:check`), phone layouts, offline PWA with the port and the Tailscale command, bug reports, undo modes, dev cheats (no proof sheet, owner 23 Nov 2026), the card-language test programme, the LLM playtest, the rulebook audit.
- [ ] Test depth (§10.7, §0.2), the Radiance lesson of 18 Nov 2026:
  - the inventory lists every clause of every family, with blocking-condition/cost obligations derived from reviewed printed clauses and rulings; the encoding inventory must agree, so deleting a condition/cost cannot delete its negative obligation;
  - every family's row of the depth table has a full-resolve depth and a poor-setup helper; no family is exempt; the family extras are there (a clause for one area tested in the other, flip thresholds from both sides, a near miss per objective, a full scripted game per custom handler);
  - a poor test is titled `<clause id> poor` and calls `expectNotOffered` (a chosen effect) or `expectNotFired` (a forced one): the blocked effect/branch is not offered or fired and causes no change; another legal branch may remain available. "Resolves to nothing" is not evidence that an illegal choice was unavailable;
  - the arbiter's rulings on what blocks an effect are cited by AR id; a clause with no poor item names the ruling that leaves it usable;
  - the gate and the Definition of Done count per clause (a full-resolve test; a helper-calling poor test); nowhere does "a test names it" or "is cited" stand for card coverage;
  - every module, variant, option and difficulty tier has a scenario switched on and one on its default-off path.
- [ ] LLM playtest (§10.9): a test layer, a phase with its batch after the drivers, and a line of the Definition of Done; the adapter is `src/drivers/llm-adapter.ts` on the kit's `llm-playtester`; the key comes from the git-ignored `.env.local` under the game's own name, never `ANTHROPIC_API_KEY`; the owner's dollar cap is under Owner supplies; runs at the lowest difficulty when the table is built and on the release candidate; findings become fix batches; it never runs through the machine queue.
- [ ] E2E (§10.8, the shared preamble): a batch that changes a flow (set-up, a prompt, a screen) runs the suites, desktop and phone, before its review, through the machine queue, and its acceptance names the flows; the Full gate is not the first run of any flow.
- [ ] Every roadmap hook (staged moments, sound, replays and records, Rust twin, AI player, two players) names its seam in §4.13 and appears in §14 in the owner's order; none of them has 1.0 build work.
- [ ] The reuse map (§4.11) starts with the kit pin (path, tag, commit) and gives every layer a kind: Pull, Kit phase, Pattern, Port or New. It has the fit check, a "never copy" list, the game sheet, the build-own table and the kit steward's reply.
- [ ] The session plan (§11.4) holds up:
  - every batch is size S or M, ends at a checkpoint the acceptance can run, and lists its phases in order; batches are as large as one session allows;
  - every rating is backed by plan content (a novelty of 1–2 names the pattern being copied; a verifiability of 4–5 names the scenarios);
  - the first instance of each mechanism, and anything later batches depend on, is on Opus and precedes the batches that copy it;
  - no design or under-specified phase is on Sonnet; no model above Opus medium, and no effort above medium, anywhere;
  - Sonnet batch prompts name the files, the pattern to copy (in this repo) or the kit component, the commands and the exact acceptance checks;
  - every batch has a confidence score with evidence, assumptions and a tier-up trigger, and an escalation rule that says when to stop (Sonnet → Opus; Opus → an owner question);
  - blocked batches say what the owner must supply; the critical path and what runs beside it are named.
- [ ] Process is not restated: §0 points to the game-build-architect skill; the plan sets only the gate's contents, the Gate column, PRs in flight, decision files, post-build notes, the automation rule (invariants and never-automated verbs), verification sizes, rebuildable assets, the repository budget and gate, `setup.ps1` in Phase 0 and no hooks; AGENTS.md is the worker rules in 15 lines or fewer.
- [ ] Theme and experience (§9.0): fonts by role with their files; the logo on every menu; the theme kit's components and tokens, with `theme:check` in `check`; every screen names its accepted wireframe; UW precedes UK precedes UC precedes every UI phase; every XP id the owner kept has a phase or a roadmap entry, and its engine hook is in §4 to §6; no XP feature automates a decision, changes a rule or shows hidden information; nothing in §9 would pass for another game (default panels, a system font, a generic menu).
- [ ] Every unresolved or conflicting rule names its source or AR id, gives a concrete fixture to the arbiter, and blocks only the affected acceptance or release. Superseded rulings cannot silently re-enter a batch.
- [ ] Extract one actual batch and verify its `Must use` orders reach the launch brief and full finish from the accepted plan. Check that the batch has a behavior test for bypass of a critical kit integration.
- [ ] The §11.4 table has Worker, Touches, Gate and Owner supplies for every batch; no two batches that may run together share a Touches path; mock batches are Codex-drawn (Worker Codex, or Director when the game has one); `plancheck.py --batch <id>` prints the intended work order; a batch explicitly adopting `--packet` also passes strict references without unrelated expansion.
- [ ] The content-author view preserves source clauses/rulings, distinct ID domains, required fields/lifetimes, bindings, outputs, orders and source-derived tests/interactions. The existing gate rejects wrong-domain or missing metadata. Receivers are ready before consumption. Fixtures state reached choices, legal availability and observation checkpoints; expected values come independently from sources. Engine changes receive implementation reading. Use existing contracts, not another registry.
- [ ] A shared-tool or dispatch change preserves the owning README/API and existing caller behavior. Run the owner's tests and a real consumer's old invocation, including applicable hooks/wrappers; record platform or live-repository checks that could not run. A synthetic pass is not their substitute.
- [ ] Releases: no 1.0 phase contains animation or sound work; the beats are named in 1.0 with nothing listening; V (1.1), AU (1.2) and VO (1.3) exist as later phases built from the director's accepted specs.
- [ ] game-kit (§4.11, §11):
  - every Pull names a component that exists at the pinned tag (plancheck's `NOTE kit: Pull rows checked against <tag>`), with the components it needs;
  - nothing the kit holds or plans is ported from a game or rebuilt, and no phase edits `kit/`;
  - every kit phase passes the next-game test, carries no rule, name, zone, text or look of this game, says what this game needs from it, and comes before its first user;
  - stage 4 and size L kit work is on the review page, and its batch waits for his word;
  - `node kit/kit.mjs check` is in `check`;
  - every Port has its reason; the effect-language coverage diff is there; what each component family gets beyond the test-depth floor is stated with its reason;
  - every line of the game sheet is answered, and no answer says "not in this game" for something §3 holds;
  - the kit map has a row for every game sheet line that is in the game; each `in the kit` or `partly` row names an order that a batch's `Must use:` line carries and says what the part brings; each core action has an `Adoption:` line in the batch that orders its export; no row says `librarian not asked` without its re-checked line in `docs/plan-review/kit-fit.md`; no `gap` row is without the steward's reply; and §4–§6 keep no copy of state or checks that a row's Brings cell lists;
  - every piece of rules or engine code the game writes (New, Port and Pattern rows, game verb families, custom handlers, engine modules, test helpers, parts proposed as kit phases) has a build-own row with the words searched, the nearest kit part, the steward's verdict and its row id or a refusal;
  - every Modifier order row of §5 names the kit function its number goes through, or a build-own row;
  - `docs/plan-review/kit-fit.md` exists, each of its "the kit has it" findings is answered by a pull or a refusal, and a plan that says "Kit phases: none" gives the coverage diff's counts beside it.
- [ ] Cards (stage 5b, §5, §7, §8.1, §10): the catalogue and the AR map exist and plancheck reports no `cards:` problem without `--cards-optional`; every card batch names its patterns and AR ids, at most 40 clauses and 10 patterns; C0 and 7a come before the first card batch, IX and WG after the last; §5 has a Modifier order row with an AR for every number more than one card changes; no card batch depends on a family reading pass.

## E. Independent-review brief (paste to a reviewer subagent)

With an arbiter, point 1 goes to the arbiter instead (it checks §3 area by area), and each reviewer gets only its sections and its points: 2 to 4 with §3 to §7; 5, 8 and 10 with §8, §10 and §0.2; 9 with §9 and the experience brief; 7 with §11. Replace "Read the sources and the plan in full" to match: §3 is their rules reference, and they write findings to `docs/plan-review/<part>.md`.

```text
You are reviewing docs/BUILD_PLAN.md, a build plan that LLM coding agents will follow to implement a digital
version of <Game>. The rules sources are in <path> (list them, with their precedence). Read the sources and the
plan in full. Find, with evidence (plan section + source citation):
1. Rules that are wrong, missing, mis-cited, or contradict a higher-precedence source (errata, designer rulings).
2. Bugs in the engine pseudo-code: ordering on the LIFO task stack, non-terminating loops, values computed before
   the side effects they depend on, unhandled empty decks/zones, instant-loss timing.
3. Gaps an implementer would have to guess at (especially in the solo/AI rules), and interpretations that
   contradict a source.
4. Type-contract gaps: types used but not defined; events or prompts used but not declared.
5. Acceptance criteria or scenarios that cannot be checked mechanically, or cite undefined IDs.
6. Places where a coding agent could reasonably build the wrong thing.
7. Session-plan errors (§11.4): a batch too large for one session; a phase in no batch or in two; a design or
   under-specified phase assigned to Sonnet; any model above Opus or effort above medium; the first instance of
   a mechanism scheduled after the batch that copies it; a Sonnet prompt that does not name the files, pattern
   and checks; a batch without an escalation rule.
8. Content and features: a 1.0 component with no encoding row or no printed text in §8; an invented placeholder
   for a component the dossier holds; a standard feature (glossary, tutorial, phone, offline, bug reports, undo
   modes, cheats, card-language tests) with no phase; a roadmap hook with no named seam, or with
   1.0 build work.
9. Theme and experience (§9.0, against docs/experience/BRIEF.md): a kept XP feature with no phase or roadmap
   entry; a moment with no engine event; a screen with no accepted wireframe; a UI phase that does not wait on
   both mock gates and the theme kit; a look that would fit any game (default panels, system fonts, generic menus).
10. Test depth (§10.7, §0.2): a component family with an uncovered source-defined blocking condition or cost; a
   poor setup that does not prove the blocked effect/branch unavailable and without effects through expectNotOffered or expectNotFired; a
   gate or Definition-of-Done line that a test merely naming a clause would satisfy; a module, option or difficulty
   tier tested only switched on; no LLM playtest as a layer, a phase or a Definition-of-Done line; a changed flow
   that first runs in the Full gate.
11. Cards: a card batch over 40 clauses or 10 patterns, or with no patterns and AR ids; a number several cards change
   with no Modifier order row; the card gates (C0) or the legal-move driver (7a) scheduled after a card batch; no
   whole-game batch; a Definition of Done that passes with an LLM run stopped at a cap.
12. Shared rules (§4.14): a source of a shared quantity (a card family, a board space, a tile, an upgrade, a
   set-up step, the opponent) that the table does not list; a check that reads the quantity without going through
   the owner's read function; an owner phase after the first batch that adds a source; an owner that rebuilds what
   the kit part on its game sheet line already does.
Return a numbered list of findings, each with: severity (blocker / major / minor), location, evidence, and the
concrete fix. Do not rewrite the plan. Do not report style issues.
```

## F. Kit-fit review brief (its own reviewer, never part of another brief)

Start it as `subagent_type: "game-reviewer"` with `model: "opus"`. Fill in the game, the full path of this skill's `scripts/plancheck.py` and the three section numbers (the Modifier order, the game's own verbs, the session plan: `--section` takes numbers only). The loop in point 1 was tried on a plan with 78 pulled parts: seven calls, about 25 in all. A review that runs out of turns leaves no file, and the plan cannot ship: give it nothing else to do.

```text
You are the kit-fit reviewer of docs/BUILD_PLAN.md for <Game>. Change nothing except one file,
docs/plan-review/kit-fit.md. You have no Write tool: write it with Bash, 40 table rows per call
(cat > docs/plan-review/kit-fit.md <<'KITFIT' ... KITFIT, then cat >> for the rest), and end with wc -l on it.
You have 60 turns. Any step over many parts or rows is one Bash loop, never one call per part; a Bash result
is cut at 30,000 characters, so print 12 parts per call. PC = <full path of plancheck.py>. KIT = C:/projects/game-kit (the kit checkout).
Read, in this order, and nothing else of the plan:
a. python PC docs/BUILD_PLAN.md --section 4.11      (reuse map, game sheet, build-own table)
b. python PC docs/BUILD_PLAN.md --section <5.n>     (Modifier order)   and   --section <7.n>   (the game's own verbs)
c. dossier/implementation-notes.md, the section "Unusual for a digital build"
d. python PC docs/BUILD_PLAN.md --kit-optional | grep "kit:"      (what the checker already found)
e. the kit phases and the batch order: grep -n "^#### Phase GK" docs/BUILD_PLAN.md, then sed -n '<line>,+25p' docs/BUILD_PLAN.md
   for each, and python PC docs/BUILD_PLAN.md --section <11.n> | grep "^| " | cut -c1-220      (the session table)
Never read the kit's docs/PLAN.md or docs/CATALOG.md whole, the rules sources, or any game's code.
1. Every Pull row. Print the top of each named part's rules, 12 parts per call:
   cd KIT && for p in <12 names>; do echo "## $p"; awk '/^## Rules for agents/{f=1;next} /^\*\*Common mistakes/{f=0} /^## /{f=0} f' components/$p/README.md; done
   For engine-core also read timing.md, legal.md and idle.md (one call). Verdict per row, against the lines of c:
   fits / fits with a seam missing (name it) / misfit.
2. Every build-own row, and anything in b that the game writes and that has no build-own row. In one call per
   phrasing run node KIT/kit.mjs search <words> | head -4 for all of them (two phrasings each; the three lines printed above
   "not in the kit by that name" are near misses, not hits). Then one call:
   grep -il -E "<word>|<word>|..." KIT/docs/plan/K*.md | xargs grep -l -E "^state: (candidate|proposed|open)"
   Verdict: the kit has it (part and file) / the kit has it with a seam missing / a candidate, proposed or open
   row covers it (its id, and the games it names) / truly this game's.
3. Every Modifier order row: does it name a kit function, or a build-own row?
4. Every game sheet line: is the answer true to c and to the plan (a line answered "not in this game" that the
   plan contradicts; a kit part named that the reuse map does not pull)?
5. Every Kit phase row and its GK block: would the next game use it unchanged; no rule, name, zone, text or look
   of this game; it stands before its first user in the session table; head -8 KIT/docs/plan/K<n>.md names this part and its state is not done.
   Every Port row: one source and a reason.
6. Every kit map row (the table whose first header cell is "Kit map"). For a row whose Checked cell says
   "librarian not asked": search the kit for it as in 2 and read the named part's rules as in 1, then give your own
   answer: in the kit (part and export), partly (what the part covers and what the game builds) or gap. For every
   other row: does a batch's Must use line carry its order, and do sections b keep their own copy of state or
   checks the row's Brings cell lists?
Write docs/plan-review/kit-fit.md: one table (row, verdict, evidence: the README line or the search result, fix),
with a row for every Pull row, every build-own row (its first cell copied exactly), every Modifier order row,
every game sheet line and every kit map row marked "librarian not asked" (its first cell copied exactly, and the
verdict starting with in the kit, partly or gap); then a summary of 100 words at most. Do not rewrite the plan.
Do not report style.
```

After the review, verify each finding against the sources yourself; reviewers are sometimes wrong. Then:
- fix every confirmed finding;
- add a regression scenario for each bug class;
- bump the version and add a "What changed" note;
- re-run plancheck and the affected regression checks, including a nearby valid control;
- have an independent reader challenge the changed contract again, fixing each confirmed finding and repeating the focused checks until it holds. Reopen only affected obligations; do not restart unrelated whole-plan reviews.
