# Architecture patterns for digital board-game adaptations

These patterns suit turn-based tabletop games (card games, deckbuilders, engine builders, worker placement, area control with discrete choices) built by LLM coding agents. Adopt them by default and deviate only for a reason, recorded as a locked decision.

## How to read this page: the kit holds most of these layers

**The plan never specifies a pulled component's insides: only what the game passes in, where it is mounted, and its skin.** A plan that describes how a kit part works invites a worker to build it again. So for a layer the kit holds, a section gives the part (**Kit:**), what stays the plan's to decide, and the pitfalls no kit README states. How the part works is in its `README.md`, section "Rules for agents", at your pin: §4 of the plan points there and repeats none of it. A section with no "Kit:" line is the game's own design.

Part names here are pointers beside a rule, never an inventory. They were checked against game-kit v0.344.1 on 7 Dec 2026. What exists at your pin is what `node kit.mjs list`, the kit's recipe `docs/recipes/game-systems.md`, its mechanics map and `node kit.mjs search` print: they win over this page, and a newer part may fit better than the one named. Correct a name that no longer matches the next time the skill is edited.

## 1. The engine: pure, deterministic, serialisable

**Kit:** `engine-core`, `card-zones`, `lint-preset`. §4.4 does not restate the kernel's API, its state rules or its purity rules.

**The plan decides:**
- the game's state shape, its tasks and handlers, its set-up, and what its content hash covers (§6);
- the game's api file: what the UI and the scripts may import beside the kernel (the view, scoring, text);
- which of the kernel's opt-in layers the game uses, each on purpose (the main file's reuse stage has the rule).

## 2. The task stack

**Kit:** `engine-core`. Board-game procedures pause for decisions midway ("discard 2, then draw 2; if you discarded a Region, also…"), so the kernel runs them as a stack of serialisable tasks, last in, first out. §5's pseudo-code is written in that notation.

**Pitfalls:**
- **Push order.** Separate `ctx.then(a); ctx.then(b)` calls run **b before a**. Push follow-ups in a single `then(a, b, c)` call that preserves order, and say so in the plan. This was the most common pseudo-code bug in reviews. (The kernel behaves this way at v0.344.1, and its rules for agents do not say so.)
- **Asking.** A prompt is opened together with its resume task, `ctx.ask(prompt, resume)`: a named task (e.g. `developChosen`), never a closure. The older form, `then(resume)` followed by `ask(prompt)`, is deprecated in the kit: do not write it in §5.
- **Collapse/instant loss:** say what happens to cards mid-resolution, so the invariants still hold.

## 3. Prompts, actions, events

**Kit:** `engine-core` (barred options and their reasons: its `legal.md`), `game-store`, `prompt-host`. §6 uses the kernel's prompt, answer and event shapes and defines none of its own.

**The plan decides:**
- **Option ids** follow documented conventions, because tests and drivers depend on them: verb first, then a colon (`play:<cardId>`, `exhaust:<holder>:<i>`, `end`).
- **Events to plan early:** discards, returns, tokens placed, AI slot moves and refills; *reasons* on AI skipped rows and steps (the UI wants them); card `defId`s (the log wants names).

**Pitfalls:**
- **A human chooser with one legal answer** (exactly one card or one payment plan: `min === max === legal`) is asked, unless the plan has the kernel take the only answer with its helper (`askOrTake`). The owner allowed that for a human player on 7 Dec 2026 ("Yes it can"), where before the engine always asked. The helper still asks when the lone option is one the player has not seen, and it returns a notice of what it took. So a plan that uses it marks the prompt kinds in its prompt-kind table (§9) and says where the notice is shown and logged, how the player's auto-answer setting reaches it, and which verbs still always ask: the owner once found his settings being ignored because the engine answered before any prompt existed.
- **Auto-answer** (one legal option) and **auto-pay** are UI settings that answer prompts, through the store's forced answers. The answers are recorded as actions, so replays need nothing else. The UI never auto-answers a prompt whose options are not all in sight (a look or scan result): the game marks every option over a hidden thing `unseen`, and nothing in the kit sets that mark for it. It never auto-answers the verbs the plan lists (in stcc: junking a card from the Market), whatever the settings say. The log says what was answered and why.
- **Any automation beyond that needs an invariant first:** answer only when the outcome equals the player's best manual choice. Prove it by simulating on a copy of the game, with adversarial tests on real content (caps, resources another line needs, conditions, triggers, forced follow-ups). "Obvious" heuristics break on real cards; one feature was rebuilt three times for lack of them.

## 4. Hidden information and views

**Kit:** `card-zones`, `game-store`, `opponent` (the leak test).

**The plan decides:**
- exactly what each viewer may see (decks: counts only; face-down slots; the AI's hidden cards), as an interpretation entry;
- the game's view of a seat, built from the zone view; hidden state kept outside zones is listed as a secret for the leak test;
- which events reveal hidden information, with the words the undo button shows, and whether a random result also bars Safe undo: the kit reads both from the game and sets neither;
- what the log tells each viewer: the game's line for an event says nothing that viewer may not read.

**Pitfall:** the screen and the opponent read the view, never the state.

## 5. Invariants

**Kit:** `engine-core`, `card-zones`, `sim-pool` (runs them after every action).

Write `INV-01…n` as a table in §4.4, and say for each row whether a kit helper checks it or the game writes it. Typical invariants: every card is in exactly one place; the total card count is constant; no negative resources; token counts are within limits; turn-state consistency; a terminal state has an empty stack; "once triggered, the end trigger never changes". The plan picks the policy (an invalid transition is rejected, or only reported) and documents any deliberate exemptions (shared supply cards, cards moving between players). A printed card id is not a physical copy: invariants count copies.

## 6. Data-driven content and effect languages

Most component variety is printed on components, so the engine implements **primitives** (one verb per keyword) and component behaviour is **data**.

**Kit:** `card-language`, `coverage-report`. The reuse stage's coverage diff says which printed texts the standard verb pack already covers: only the rest is design. The plan designs no grammar, validator, dry run or text generator of its own.

**The plan decides:**
- **The game's own verbs:** one per keyword the pack lacks, each a build-own row.
- **When an effect is offered.** The pack has one offer policy, and every setting of it is a ruling of this game, cited beside the setting: does a sentence resolve as much as it can; is an optional effect that would change nothing still asked; is a cost judged part by part, or paid in full or not at all ("X to Y": pay X only if you can, and Y only if X was paid); "choose N" with fewer than N there; what nobody can know yet. Whether triggers wait until the sentence ends is a ruling too, for the kernel's timing layer.
- **Costs that a card or rule changes** go through the pack's one cost hook, so the can-pay check, the payment and the reason on screen read one number (§5's Modifier order).
- **The AI chart** (if the game has an automa), designed separately because AI semantics differ: `attempt` (resolve in full or not at all); a *coupled* cost (pay nothing unless the result can happen); matching triggers on printed component data; row fallthrough when nothing in a row can resolve; `human` steps (bold/"you" text that prompts the human, with an Attack/defence window).

**Pitfall:** never a second "can this resolve" test, in a verb, in the AI or on screen: every reader asks the pack.

**Escape hatches and evolution:**
- custom verbs with a registered handler id, for one-off cards. An unregistered one is a validation warning before the registry exists, and an MVP-gate error afterwards.
- **Candidate ops `(cand.)`:** anticipated from rulebook examples; transcription may use them only with a `CANDIDATE_OP:` flag; the audit phase keeps, changes or deletes them.
- **Gap flags:** `DSL_GAP:`, `NEW_KEYWORD:`, `RULE_CONFLICT:` in transcripts, collected into a progress report.

**Text generation:** the words generated from the data come from the same verb table the engine runs. They serve transcription review and are the fallback where no printed text exists. A shared fixture of (input, expected text) cases keeps any second implementation (e.g. a Python ingestion tool) in lockstep.

**Printed words in the UI.** Every card, chart row and "you may" offer the game shows displays the printed words, with their marks (bold, colour, italics, `[[icon]]`, line breaks), never words rebuilt from the encoding. The printed text travels in the content (`printed` fields beside the encoding), is excluded from the rules hash, and a real-data test fails when a component has no printed words. Transcription errors found against a scan are fixed in the content itself, as a decision file citing the scan.

**Data flags, not ids.** When a rule needs to know that a particular card was used ("Perfect Plan was used this turn"), the card carries a data flag (`marksTurn: 'perfectPlanUsed'`) that the resolution path reads; the engine never tests the card's id. The engine never branches on a real card (the template's §2), and the kit's lint enforces it only when the plan gives it the game's card-id prefixes.

## 7. The AI opponent / automa

- **The AI never asks the human, and it is a kit bot, never engine code** (the main file, "Things that make or break the plan"). **Kit:** `automa` for an official solo chart, `opponent` for one that plays by the players' rules; one bot for the live game and the simulation. Start with the rule-based `opponent`; a learned one only when its validated strength plateaus. In a game without `kit/` it is engine code that decides from state.
- **Specify everything the rulebook leaves implicit:**
  - matching order;
  - fallthrough by resolvability;
  - the choice functions: which card, which target, tie-breaks, valuing "?" or "★" VP;
  - exact payment;
  - how the human's "each other player" effects apply to the AI, and how the AI chooses inside them;
  - clean-up and refill;
  - state flips mid-turn (and whether a row stays pinned to the side it matched on);
  - end triggers and AI scoring;
  - difficulty levels as data.
- **Pacing:** the opponent's turn is shown step by step at the pace setting by the kit's stepped view (`paced-view` or `event-storyboard`: each README says when) and the opponent-turn panel of `table-panels`. The engine opens no prompt for it. The plan says which events are steps and what each step says: the die, the matched rows, skipped rows with reasons, each step ✓/✗, enemy attacks one by one.
- **Before the real chart exists:** temporarily use a passive AI (rolls, cleans up), so full games run while the real AI is being built.

## 8. Extension modules for exotic factions

The game's own design. Which boxes and modules are switched on is the kit's expansion choice (`content-pack`).

- Generic rules plus data first: per-faction setup counts, clean-up tokens and scoring exceptions are fields on the faction definition.
- Anything that truly breaks the rules (a faction that wins on collapse, a faction with no draw deck) is a registered `FactionModule`/`AIModule` with named hooks: `onSetup`, `onCleanup`, `onCollapse`, `scoring`…
- Ship the registries empty in the MVP, tested with a fixture module. The validator errors on a module id that isn't registered.

## 9. Content packs, validation and coverage gates

**Kit:** `content-pack`, `card-language` (effect fields are checked against the verb table), `coverage-report`, `art-pipeline`. The content build, the expected counts and the content gate are the template's §8; the image spec and the art build are its §12.

**The plan decides** the kinds of record, each with its schema, its references and the fields that hold effects, and the game's extra checks (ranges, component sanity). A verb no real component uses is a candidate and is flagged.

- The **content gate** fails while any 1.0 component has an unregistered custom op, an unencoded ability or no printed words. That gate is the machine-checkable Definition of Done for content.
- **Asset resolution:** the art manifest entry if present (the owner's scan first, then the dossier's art), otherwise a generated face from the data; an error falls back to the generated face.

## 10. Content from the dossier; placeholders only for gaps

The game's own design. The pack is real from day one and placeholders exist only for what the dossier lacks (the template's Content decision and §8): no invented pack mirrors the real one, and the first UI batch shows the real cards.

- **Fixtures** are small synthetic packs that isolate single rules, replicas of the rulebook's worked examples, and deliberately broken packs with their expected error codes. They are test material, never game content.

## 11. Drivers, simulation and fuzzing

**Kit:** `sim-pool`, `opponent` (look-ahead), `perf`, `cheat-options`, `replay-cli`. The simulation sizes, the bands and the perf budget are the template's §10.6.

**The plan decides:**
- **The game's own drivers** (a greedy with this game's scoring, a planner): a pattern, built in the game, each a build-own row. They expose `reasons()` for each choice from day one: no UI reads them in 1.0, but a coach or an AI player will.
- **Simulation sized to the change:** a per-pairing band run (`sim:bands`) is an optional input; no 10,000-game fuzz by default (the owner dropped it; simulation sizes follow the change). The batch that introduces the bands records the observed values in a decision file.
- **Dev cheats** (a start bonus: hull, resources, tokens) are data the game hands to the kit, behind `allowCheats` in the options. Goldens, bands and `sim:smoke` always run without a bonus. The UI offers cheats only in dev mode.
- **Golden replays:** the rulebook examples plus N recorded games; an update is logged in a decision file. Keep line endings LF (`.gitattributes`) so hashes match on Windows and Linux.

**Pitfall:** a driver sees its own seat's view and takes its randomness from the driver's stream, never from the game's. A greedy that reads hidden state is a test pilot, not an opponent: the plan says which one it is writing.

## 12. Persistence, replays, undo

**Kit:** `saves`, `engine-core`, `game-store`.

**The plan decides:**
- **Undo is a setting with two modes** (the owner's standing choice): **Safe** (default: undo back to, not past, the last action whose result was revealed — a draw, a flip, a random pick; the button says why it is disabled) and **Free** (no limit; the first undo past a reveal sets `undoUsed`, shown on the game-over screen and in the save list). One Undo takes back one click of the player, with the answers the settings gave after it. Redo until a new action; no undo after the game is over.
- **Old saves get no work** until the owner declares the game complete (his words of 8 and 10 Nov 2026): a save from another build or other content is refused with its reason and a new game is offered. No migration, converter or old-version loader.
- the game's own database name and export file prefix: two games that share one overwrite each other's saves.
- **Concede** is an action, recorded like any other. It is the game's own.

## 13. UI architecture

**Kit:** `game-store`, `prompt-host` (one component per prompt kind; a missing kind fails to compile), `prompt-gallery`, `phone-mode`, `app-frame`, `card-zoom`, `table-panels`, `dev-autoplay`. The screens, the two layouts with their sizes, the table rules and the mock gates are the template's §9.

- The board is drawn only from the seat's view plus the content, with one geometry module in container units.
- **Two layouts, no more:** the 4K desktop table and the iPhone. No tablet, no laptop breakpoints.
- **Table rules,** the details the template leaves out: no card is drawn smaller than the layout's card size; the table-text layer is `z-index: var(--z-table-text)`, never a number; an open question allows no hover and has a large Cancel; icons for words is a data table and a setting; icons are decoded once at load and cached.
- **Card faces:** the real scan or photo where one exists; a hybrid face (photo plus digital text and icons in the card's fonts) where the owner wants crisp text; a generated face otherwise. Inline icons in every text through a private SVG set and `[[icon]]` markup, with word chips as the fallback.
- Feedback on resolvability: a card's glow coloured by how much of it resolves (all, some, none), the same colours on the chooser's effect boxes; a "fizzle" shake when nothing resolves. Only after the owner approved the mock. How much resolves is the card language's own answer (§6), never a second dry run.
- No proof sheet (owner, 23 Nov 2026: no longer required for any game).
- `?dev=1`: autoplay with a driver, peek, cheats.
- An animation is built from an approved schematic clip (§20). Mock pictures are plain with a short caption and are reviewed on the project's review page (the mock-review artifact).

## 14. Traceability

- Code comments cite rule IDs; test titles contain rule IDs and scenario IDs.
- The kit's `traceability` check extracts the IDs from §3 and reports or fails on uncovered ones, with a **pending list** (`scripts/traceability-pending.json`) that each batch empties for the IDs it finished; strict once the rules phases are done. Deferred families are excluded. The plan gives its config: the id shape of §3, the pending file, the engine folders whose files must cite a rule.
- **Pitfalls:** a title in a skipped, todo or expected-failure test covers nothing, so a rule whose only test is pinned as an expected failure stays on the pending list; by default a title that names more than six ids covers none of them.
- Keep UI test titles citing UI sections, not rule IDs, so they don't inflate rules coverage.
- **Card-language tests:** the floor and the whole programme are the template's §10.7, on the kit's `card-harness`; `plancheck.py` fails a plan without them. This page restates none of it.

## 15. The stack and the repository

**Kit:** `scaffold` (`node kit.mjs new` writes the repository: the stack, the TypeScript flags, the scripts, the game's port block), `ci-templates` (CI is rendered from them, never hand-written), `repo-gate`, `check-runner`. The plan's side is in the template: the stack and the repository budget (its locked decisions), the repository rules and the repo gate (§2), CI and phone serving (§4.12, §15.7), and AGENTS.md, CLAUDE.md, the handoff doc, decision files, `setup.ps1` and the settings file (§15).

What only this page says:
- A game compiles the kit's components as its own source, and the tests inside each component already ran in the kit's CI on the same bytes (the lock proves it): the game's test run and type check leave `kit/**/*.test.*` out, unless a component's README says otherwise.
- Use Python plus OpenCV only for scan tooling. Windows-friendly scripts only (Node/tsx); every Python text read or write names `encoding="utf-8"`. `.gitattributes` with `eol=lf`.
- Mocks are small (PNG, or a short MP4 under 2 MB) or outside git.
- Several games may share one runner PC, so a storm of unrelated timeouts is contention: rerun the failed jobs once.
- `.claude/settings.json` has no hooks (the owner removed every hook on 7 Nov 2026; never add one unless he asks). CLAUDE.md itself says: read the handoff first, which git-ignored files a fresh container lacks and the commands that rebuild them, and the end-of-session checklist.
- Decisions are one file each because a single shared, append-only DECISIONS.md becomes the most-conflicted file once two branches run at once.
- `docs/PROGRESS.md` and the handoff are edited on main only, by the architect. Keep `docs/VERIFY.md`. Each session may leave a dated note in `docs/handoff/`.
- A git-ignored asset with no committed command that rebuilds it is sent to the owner zipped in parts of 25 MB or less.

## 16. Reuse: game-kit, then the owner's builds

The rules of reuse are in the main file's reuse stage and in `reuse-catalogue.md`: the five kinds of layer, the locked `kit/`, kit phases, patterns, ports. The rule about a pulled component's insides opens this page. What only this page adds:

- **Generic means:** no game's rules, card names, zones, phases or texts in the component; the game's types arrive as type parameters or a small interface; what differs per game is data. A component that would need to ask which game it is in is not generic: split the game's part out and leave it in the game.
- Game-specific assumptions hide in generic-looking code in these places: component shapes, identification method, backing colour, schema names, ports.
- A shared fixture between two runtimes (TypeScript and Python, or TypeScript and Rust) catches drift.
- A port's "never copy" list names the game-specific code: rules, encodings, layouts, tutorial scripts, glossary entries, owner paths.
- **Shared tools stay shared.** Scanning is the kit's `scan-ingest`, run from the game's checkout. The game's knowledge (its component kinds with mm sizes, its orientation rules, where the output goes) is a plug-in kept in the game's own repository, written from the dossier's draft; a game never writes a crop script of its own. Anything else several games share is a kit part that takes the game's knowledge as data, a config or a plug-in kept in the game. Never forked copies that drift.

## 17. Teaching: glossary, lookups, tutorial

**Kit:** `glossary`, `tutorial`. The plan gives each its data, where it is mounted and its skin; what the glossary covers and the tutorial's script format are the template's §9.12 and §9.13.

- **Glossary entries** (`content/glossary.json`) are written in plain words for this game. Each names its rule IDs, for the checks and for the Rules screen's links. Rule ids are never shown to the player (owner, 10 Nov 2026): the lookup hides them.
- **The tutorial script** (`content/tutorial/script.json`) is the game's content: narration in the game's words; expected length 40–60 steps; it ends at a natural milestone with an invitation to finish the game freely. `tutorial:check` replays it headlessly in CI, so an engine change that breaks it fails the build.

## 18. In-game bug reports

**Kit:** `bug-reporter` (it needs `state-machines`). The plan gives what the game passes in (its id, its repository, the build id and a `snapshot()` of the open game), where the host, the floating button and the settings are mounted, and its skin through the `--bug-*` variables. What the component does is tested in the kit; the game's test is that it is mounted and that `snapshot()` returns the save of the open game.

- `docs/bug-reports.md` says how a session lists, reads, replays and closes them.

## 19. Roadmap hooks: sound, effects, the Rust twin, an AI player

1.0 ships without animation and without sound (owner, 14 Nov 2026). The ladder after it and the seams 1.0 leaves (the named beats, the pace setting, the music-state function, N seats) are in the main file ("Releases after 1.0") and the template (§1.2, §4.13, §14): each later release adds files and changes nothing upstream. What only this page adds:

- **Motion (1.1), kit:** `motion-frame`, `effect-library`. The 1.0 pace setting becomes the motion speed (Normal, Fast, Instant); any tap skips; a frequent beat never blocks input; a `docs/experience/motion/inventory.md` lists each beat, its trigger and its state.
- **Sound and music (1.2), kit:** `sound-player`. The game supplies the cue table, the files and the music-state function, and no clock, beat-to-sound map or state machine of its own (the template's sound phase). A music state holds at least 20 seconds. The owner picks every sound on a listening page before it is wired. Tests, simulations and undo replays are silent.
- **Voice (1.3), kit:** `voice`. Lines are keyed by beat.
- **Rust engine twin (`engine-rs/`):** the TypeScript engine stays the specification; the port mirrors it crate by crate with the same rule IDs; a repo gate (a setting of the kit's `repo-gate`) requires a PR that changes `src/engine/**` to change the twin or state `port: n/a (<reason>)`; `port:twin-ids` checks that every rule ID cited in TypeScript is cited in Rust; shared golden traces check both engines against each other. Purpose: fast self-play for AI training on the owner's PC.
- **AI player:** parked until the engine is proven card by card by the card-language tests; drivers expose `reasons()` and a search driver can be added without UI changes; a dev-mode start bonus gives a weak AI a handicap for testing.

## 20. Theme and experience as architecture

- **One theme kit:** the frame components and one token file (the template's §9.0 lists them), built in their own phase. They are the game's own: the kit shares frames as a pattern. Screens compose them and style nothing themselves, so a screen with no mock of its own still looks right. Frames are SVG (nine-slice or `border-image`, masks for torn or carved edges) and textures are small seamless tiles: sharp at 4K, light in the repository and in the phone's offline cache.
- **`theme:check`** (in `check`) is the kit's `theme-check`. The plan gives its config (the token file, the font families allowed, the logo component and the menu files that must render it) and says on which screens its browser steps run. A finding is fixed in the source; a rule is switched off only when the owner or the director says so.
- **Experience features read, never write.** Trackers, breakdowns, previews, reasons, moments, the game record and replays are UI modules over the engine's events, views and pure helpers. Their hooks are in the contract from the first engine batch, because UI work must not reopen the engine. The kernel holds the first three as opt-in parts: the plan opts in and writes none of them anew.
  - an event for every state change, with its cause (which card, which rule), so breakdowns and "what just happened" need no second source;
  - a reason on every barred option (why-disabled now, hints later);
  - a preview: a dry run that returns the events without applying them. The kernel's stops at the first reveal or random draw, so it never shows what the player could not know;
  - a pure odds helper over public information only: it takes the `PlayerView`, never the full state (`dice-odds` for dice; other odds are the game's);
  - replay bookmarks: an action index is enough, since a game is seed + options + actions;
  - per-game counters in the state for the game record (damage dealt, cards drawn, lead changes): cheap now, impossible to recover later. The counters are the game's; the records of finished games are the kit's `play-stats`.
- **Moments are detected, not scripted in the engine.** A pure `detectMoments(events, view)` in the UI layer flags a rare roll (probability under a threshold), a large swing, a close call, a combo; the staging reads the flags. Thresholds are data. Every staged sequence has a maximum length, obeys the speed setting and ends on any tap. Staging is 1.1 work; 1.0 only names the beats.
- **Automation is presentation.** The engine resolves upkeep itself; the UI shows the resulting events as steps at the pace setting (in 1.0 without motion). Nothing here answers a prompt for the player.
