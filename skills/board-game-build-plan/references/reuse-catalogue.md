# Reuse catalogue: game-kit first, then the owner's builds

Rewritten 14 Nov 2026, when the shared repository was created; revised 21 Nov 2026. Every layer of a plan takes the first source that applies:

1. **Pull** it from game-kit.
2. **A kit phase** in this plan builds it in game-kit, then the game pulls it.
3. **A pattern** the kit describes, built in the game from a named example.
4. **A port** from one of the owner's builds, only for what the kit neither holds nor plans.
5. **New**, with a written reason.

## game-kit

`C:\projects\game-kit`: the private GitHub repository `game-kit` in the owner's account, CI on the runner labelled `kit`. It holds the best version of each shared component, for new games. A game pulls named components at a tag into its own `kit/` folder, runs `node kit/kit.mjs check` in its check chain, and never edits that copy.

The kit's own files are the truth, and this page does not repeat them. Never read `docs/PLAN.md` or `docs/CATALOG.md` whole (both are large and generated). After `git -C C:\projects\game-kit fetch --tags`, run `node kit.mjs state`, `list` and `search <word>`, then read only:

- `docs/recipes/README.md` and the recipe for each layer the game has (game systems first: it maps needs to parts; then card table, game store, prompts, card effect, timing, turn flow, dice, automa, AI opponent, content pipeline, upgrade);
- `components/<name>/README.md` (or `component.json`) for each component the game will use: what it passes in, and `needs`;
- `docs/SELECTION.md` and `docs/patterns/<name>.md` only where a layer is a pattern.

When a kit librarian runs (role `kit-librarian`), ask it first: it holds the whole catalogue and the core manuals in context and answers "in the kit, partly, or a gap" with the part and export to order (`references/planning-playbook.md`, stage 5). The reading list above is for a plan written with no kit librarian.

`docs/evaluation/` is for workers who lift a component. Never open another game's source for a layer the kit holds or plans.

## What the kit holds

Never copy the component list into a plan or here. Run `node C:\projects\game-kit\kit.mjs list` (components), `kit.mjs state` (what is done) and `kit.mjs search <plain words>` (it reads titles and tags; name a component in a reuse-map row as "`folder` (title)": the folder in backticks, outside the parentheses), and search `docs/CATALOG.md` for a part's entry. **Pin the latest tag** (`git tag | sort -V | tail -1`) in the plan, and grep the row in `docs/plan/K<n>.md` before you schedule a `GK<n>` phase: a row marked `done` is pulled, never scheduled. The new-game scaffold is `node kit.mjs new <dir> <id> "<Name>"`; the TypeScript flags and library majors come from the kit's `tsconfig.json` and `package.json`.

What `list` and `search` print at the pinned tag exists, and a plan never rebuilds it in the game. Before you design any rules code, fill in `game-sheet.md` (beside this page): it lists what to ask of the game for each kind of mechanic, and the kit's mechanics map names the parts. A game moves to a newer tag with `kit.mjs outdated`, then one `pull <tag>` (the whole kit).

Planning rules the kit does not hold:
- Candidate rows of the kit's plan (the page `docs/recipes/candidates.md` in game-kit lists them, and `node kit.mjs search <words>` prints them after built parts; older ones say `state: proposed`) are parts somebody already wanted and nobody built. Name the row in your build-own table: the steward adds this game to it, and two games wanting one row make it a kit phase.
- Still not in the kit: generic simulation runner (build on `sim-pool`), music by state with stems, highlight detection for a records screen.
- Dropped by the owner (16 Nov 2026): privacy guards and imported content packs. Competitive two-player only: information-set search, LLM opponent plumbing, Rust twin tooling.

Repos, all under `C:\projects\`: stcc = `Star-trek-captains-chair-game`, warps = `warps-edge-fan-prototype`, ebr = `earthborne-rangers-fan-prototype`, rome = `rome-fate-of-an-empire-fan-prototype`, jarl = `rise-of-a-jarl-fan-prototype`, imp = `imperium-horizon-fan-prototype`, unst = `unstoppable-fan-prototype`. Their local folders can be behind `origin/main`: fetch before you read one.

## How to use it

- **The rules are the skill's stage 5** (the kit first, the next-game test, what the owner decides, ports as the exception, never editing `kit/`, later releases in the first plan, existing games): this page does not repeat them.
- **The older engines are sources for kit parts, not for a new game.** STCC, Earthborne Rangers and Imperium hold the most tested versions of several rules mechanics. A new game ports rules code from them only as a Port row with its reason and a build-own row. When the steward's verdict is `kit phase`, the kit row names them as sources and their tests come first.
- **Keep this page true.** This page names no list of parts. Where a rule here no longer matches the kit, the kit wins: correct this page the next time the skill is edited.
