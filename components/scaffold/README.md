# scaffold

Generate an empty starter or a supported, explicitly configured game slice from the kit. Run it from the game-kit checkout; the game's repo does not carry this component.

## Rules for agents

**What it does:** Creates a working starter, with executable rules and adapters for an explicitly supported assembly.

**You must:**
1. Run it from the game-kit checkout as `node kit.mjs new <dir> <id> "<Name>"`; a game repository does not carry this component.
2. Register the game's port block first: `node tools/game-server/server.mjs add <id> "<Name>" <dir>`, then commit `ports.json` and `docs/PORTS.md` in game-kit. The scaffold reads `games.<id>` (with `serve.local`), stops with that command if it is missing, and never picks a port.
3. Use an empty or new folder: any other is refused ("is not empty") unless `--existing`, which writes only missing files and, if any template file already exists, writes nothing and lists the clashes.
4. Re-running is safe: each step (git init, first commit, `gh repo create`, `gh repo edit --delete-branch-on-merge`) prints what it did and a failure names the step. Use `--no-remote` offline; `--no-install` or `--link` skips `npm install`.
5. After it: set `ci.config.json` (`repo`, `runnerLabel`), run `node kit/ci-templates/render.mjs`, then `npm run check`.
6. Write template files with the `.tpl` ending and only the placeholders `{{id}} {{name}} {{dev}} {{preview}} {{e2e}} {{phone}} {{repo}} {{runner}}`; any other `{{x}}` throws "unknown {{x}}".
7. For a specification-driven start, resolve the spec at the intended kit ref, register its port block, and then generate into a new or empty directory. Keep the registry entry the same between attempts. Profiles select components; only an explicit supported `assembly` adds executable rules and acceptance. Other rules and gate configuration remain game work. For existing games, use the [pinned package plan](../../tools/package-plan/README.md).
8. For a profile-only starter, do the TODOs in its generated `CLAUDE.md` (traceability, theme-check, plan-checker, plain-text, repo-gate's `cardIdLiteral` and `artFolder`). Three of them fail `node kit/kit.mjs check` once their part is in use (rule 16). The courier assembly wires its own applicable gates with authored inputs; those inputs do not certify another game.
9. Keep `node_modules` local, whether installed or linked. For a local `spec generate` result, run `git init`, `git add -A`, then `npm run check`. Generated ignores cover both dependency forms.
10. Keep game engine code pure. Use pure kit APIs such as `defineGame` from `kit/game-store/index.ts`. The UI imports game engine code through `src/engine/api.ts`.
11. Run `npm run browser:install` (or set `PW_CHROMIUM_PATH` to an installed Chromium), then `npm run test:e2e` for the scaffold stub. Replace the stub smoke with the game's own browser acceptance as its rules and UI are implemented.
12. The opt-in `courier` assembly implements only the original rules below. Supply a winning `acceptanceRoute` from those rules and explicit setup allowances. Run the generated `npm run test:acceptance`; generation validates the configuration route but does not claim bootstrap or gameplay acceptance. The pilot is a public-view test driver, not an official automa. Do not add other mechanics or opponents to this assembly without implementing their adapters.
13. For courier gates, install Python 3 and read the generated plan, applicability declarations and independent executable rule inventory. Keep plancheck, traceability, plain-text and theme-check in both the check chain and declared lanes. Keep actual nonempty rendered-content assertions; static/jsdom checks do not replace the browser lane.
14. For `reference-cards`, supply supported card records, separately authored printed expectations and bounded setup as described below. Keep the canonical `reference-cards/` adapter shared with the compatibility reference. Run its generated acceptance; missing browser execution remains an unmet game acceptance gate.
14a. (K754) Run the generated Chromium smoke after setup. Full `finish` selects the e2e command for scaffold UI changes and any additional `kit.e2eRoots`. The full gate provides `E2E_PORT`.
15. (K772) Use the generated receipt commands on a clean committed consumer. `test:bootstrap` records the non-browser check plan; `test:acceptance` includes the actual browser scenario. A matching bootstrap receipt is not a game-slice acceptance, and a generated or validated configuration is neither receipt. The card assembly excludes retained output under `evidence/` from source control and source lint; keep authored source outside that directory.
16. (K786, K912, K913) Keep `"kit": { "rules": 3, "maxKitAllows": 0 }` in the game's `package.json`: the scaffold template writes `rules: 3` and `maxKitAllows: 0` alongside `e2eRoots`, and `node kit.mjs new` ensures `rules: 3` and `maxKitAllows` (default `0`) on every brand-new `package.json` (an existing `package.json` is never changed). Absent is 1. With 2, the checks of K785 and K786 fail instead of warn; with 3 (K912), `kit check` also detects modular plans (`docs/plan/batches.json`, `docs/plan/index.md`), fails legacy `--links-optional` / `--shared-optional` plancheck flags, fails `owners.json` removal or weakening relative to the merge base, enforces `kit.maxKitAllows` (default `0`, anti-raise vs merge base), and requires a non-noop `ci.config.json` `gate.simScript` (`sim:smoke` in the starter) when `sim-pool` is pulled. K786, in `node kit/kit.mjs check`, one line each saying what to set and where: an engine file (`engineFolders` of `repo-gate.config.json`, default `src/engine/`) imports `kit/card-language` and `cardIdLiteral` is missing or empty (engine test files, `*.test.*` and `__tests__/`, count only with `engineTests: true`; a `repo-gate.config.json` that does not parse is reported instead, with the parse error); `kit/plan-checker` is pulled, a plan exists and no script the check runs holds `plancheck.py` (or the `plancheck.ts` wrapper); `kit/traceability` is pulled and no script the check runs holds `kit/traceability/`. The scripts the check runs are those named in `scripts/check-runner.config.json` (every `package.json` script when that file is absent), the scripts they call with `npm run`, and the game's own script files those commands name (backslashes in paths read as forward slashes). Never lower or delete `kit.rules`: in a git repository `kit check` also reads it from `package.json` at the merge base with `origin/main` (else `main`), uses the higher value, and fails with `kit.rules lowered from <n>: restore it in package.json` when the working tree's is lower (no git, no such branch, no merge base or no `package.json` there: the working tree's value).
17. (K748) For a declarative starter, run `kit.mjs spec resolve` to resolve the chosen component profile and exact kit pin before `kit.mjs spec generate`. Follow the [new game recipe](../../docs/recipes/new-game.md).
18. (K913) Keep `owners.json`, `tests/boundaries.test.ts` (static `cycleCheck`, `printedTextCheck`, `castRatchet` from `kit/boundary-check/index.ts` plus runtime `verifyAdoption` from `kit/check-runner/adoption.ts`), and `tests/sim-smoke.mjs` (`npm run sim:smoke`, wired in `ci.config.json` `gate.simScript` alongside `statePathsIgnore: true`) updated as the game replaces the stub engine.

**Common mistakes:**
- Editing `ports.json` by hand instead of using `server.mjs add`.
- Skipping `npm install`: the generated CI's `npm ci` needs `package-lock.json`.

1. Ports: `kit.mjs new` runs `node tools/game-server/server.mjs add <id> "<Name>" <dir>` itself when `ports.json` has no entry (then commit `ports.json` and `docs/PORTS.md` in game-kit; never edit them by hand). After the files it also does `git init`, the first commit, `gh repo create <owner>/<id> --private --source . --push` and `gh repo edit --delete-branch-on-merge` (owner from `gh api user`, or `--repo`); each step prints what it did, skips when done, and a failure stops naming the step, so re-running is safe. `--no-remote` skips the first commit and GitHub operations. A new directory can still get `git init`; `--ports <file>` never registers. The scaffold reads `games.<id>` in `ports.json` (dev = block, preview = block + 1, e2e = block + 2, phone = `serve.local`) and stops with that command if the entry is missing. It never picks a port.
2. `node kit.mjs new <dir> <id> "<Name>" [--ref <tag|commit>] [--repo <owner/name>] [--runner <label>] [--link <node_modules folder>] [--no-install] [--existing] [--trailer <text>] [--ports <file>]`; `--runner` defaults to the id, `--trailer` replaces the first commit's trailer (empty: none)
3. The command ends with `npm install` in `<dir>` (it writes `package-lock.json`, which the generated CI's `npm ci` needs); `--no-install` skips it (tests, offline), and `--link` (a junction to an existing `node_modules`) skips it too. Then set `ci.config.json` (`repo`, `runnerLabel`), run `node kit/ci-templates/render.mjs`, then `npm run check`.

`--ref` defaults to the latest tag. The folder must be empty or new, unless `--existing`: then it may hold files and history; it overwrites nothing (if any template file or rendered workflow already exists it writes nothing and lists the clashes in one line), but merges two cases: an existing `kit/` is pulled over at the chosen tag, and an existing `.gitignore` gets its missing lines appended; it keeps every file and any `.git` / origin, writes only the missing ones, and makes no first commit. It writes: `package.json` (dev, build, phone, lint, typecheck, test, test:e2e, sim:smoke, browser:install, kit:check, ci:check, repo-gate, size, check; `kit: { e2eRoots: ["src/ui"], rules: 3, maxKitAllows: 0 }`), `tsconfig.json`, `vite.config.ts`, `vitest.config.ts` (`.test.ts` and `tests/**/*.test.tsx`), `eslint.config.js` (lint-preset: engine pure, UI through `src/engine/api.ts`), `.nvmrc`, `.gitignore`, `owners.json`, `ci.config.json` (`statePathsIgnore: true`, `gate.simScript: "sim:smoke"`) with the rendered `.github/workflows/`, `scripts/check-runner.config.json`, `repo-gate.config.json`, `CLAUDE.md`, `index.html`, `src/main.tsx`, and `src/engine/` (`rules.ts`: a stub `GameRules` with one move and the one `GAME_DEF = defineGame(...)`; `api.ts`), `src/ui/store.ts` (settings schema, saves, set-up spec, the game store) and `src/ui/App.tsx` (app-frame routes menu, setup, play, settings, saves over `screens`, settings and saves; the stub game has one move), `tests/smoke.test.ts` (the rules, then the store with undo), `tests/boundaries.test.ts` (static `cycleCheck`, `printedTextCheck`, `castRatchet` and runtime `verifyAdoption`), `tests/sim-smoke.mjs` (fast `sim-pool` smoke with `view: true` and `undoCheck: true`), `tests/ui.test.tsx` (menu, set-up, play, undo; settings and saves screens), and `tests/scaffold.e2e.mjs` (Chromium stub smoke). It pulls `BASE` (engine-core, game-store, sim-pool, state-machines, app-frame, settings, saves, screens, lint-preset, ci-templates, check-runner, repo-gate, bundle-size, boundary-check, and their needs) and runs `git init`.

Template files end in `.tpl` (the kit's own lint and tests skip them); `{{id}} {{name}} {{dev}} {{preview}} {{e2e}} {{phone}} {{repo}} {{runner}}` are filled in.

Hook for the reference game (K205): `scaffold({ dir, id, name, kit, ports, overlay: [<template folder>], components: [...] })` from `scaffold.js` applies more template folders over the base one (same path replaces) and pulls more components.

- `existingCheck({ dir, overlay?, link? })` from `scaffold.js` checks the destination without writing. It throws on template and workflow collisions, and on an existing `node_modules` when a link was requested. An existing `.gitignore` can be merged.

Profile-only gates wired: tests, lint, types, kit check, CI check, repo-gate (default config, engine folder only) and bundle size (`size.config.json`: 2 MB first download, 500 KB chunk). Its TODOs still need the game's own inputs: traceability, theme-check, plan-checker, plain-text; repo-gate's `cardIdLiteral` and `artFolder`. `kit check` fails the unset `cardIdLiteral`, the missing plan-checker lane and the missing traceability lane once the part is in use and `package.json` has `kit.rules: 2` (rule 16). The courier overlay below supplies the first four for its bounded rules and UI.

## Scaffold browser smoke

The browser command starts the generated Vite app and plays menu → setup → step → undo in Chromium. By default it uses the registered e2e port; the full gate supplies `E2E_PORT`. The regular `npm run check` works without a browser install. When a batch changes the scaffold UI, full `finish` appends the browser command. Existing games can set `package.json kit.e2eRoots` for extra UI directories and keep their existing e2e script. See the [agent workflow](../../docs/recipes/agent-workflow.md).

Record scaffold readiness after install, kit lock verification, the baseline check and successful stub smoke. Validate a game slice by executing its own declared acceptance, including a browser scenario for its actual gameplay when applicable.

## Use it in 10 lines

```ts
import { scaffold } from '../kit/scaffold/scaffold.js'

// after `node tools/game-server/server.mjs add demo "Demo" C:/projects/demo` (ports first)
const made = scaffold({ dir: 'C:/projects/demo', id: 'demo', name: 'Demo', kit: 'C:/projects/game-kit', repo: 'me/demo', runner: 'demo-wsl' })
console.log(made.ref, made.ports.dev) // then: cd C:/projects/demo && npm run check
```

## Declarative starter (K551, first increment)

[K748](../../docs/plan/K748.md) tracks the delivered specification, pinned component selection and transactional scaffold. [K551](../../docs/plan/K551.md) tracks the remaining executable system adapters, setup integration and game-specific validation gates.

Run from the game-kit checkout. A JSON spec with version 1, id, name, optional profiles, components, opponent, mechanics and buildOwn selects a pinned set of components before creating files. Profiles are component-selection recipes, not completed game engines. Supported profiles: deck-builder, lcg, bag-builder, dice-placement, tactical-board, campaign. Opponent: none, automa, heuristic, learned.

```json
{"version":1,"id":"demo","name":"Demo","profiles":["deck-builder"],"mechanics":["draw a card"],"opponent":"automa"}
```

```sh
node kit.mjs spec resolve game-spec.json --ref HEAD
node tools/game-server/server.mjs add demo "Demo" demo --pending
node kit.mjs spec generate game-spec.json --dir demo --ref HEAD
```

Use a release tag for real games. Resolution uses the generator, templates, mechanics registry, and manifests from the selected commit and lists the required npm packages. A ref with its own declarative starter supplies its own profile definitions. Older refs use the original version 1 profile definitions and are supported when they ship a compatible scaffold and all required components. An incompatible ref fails before generation. Match an exact comma-separated mechanic alias (case insensitive). Use search to discover aliases. Partial or unmapped mechanics block generation unless the spec has a nonempty `buildOwn` reason keyed by the requested mechanic. Fully mapped mechanics cannot be overridden with `buildOwn`.

Register the game once with `server.mjs add … --pending`, or pass an existing registry with `--ports`. The entry must contain the game's block and phone slot. Earlier drafts of `spec generate` registered missing entries automatically. Generation now reads the registry, stages a new or empty destination beside the requested path, and publishes it after source generation, lock validation, and installation succeed. A normal failure clears the staging directory and leaves the destination ready to retry. An interrupted process can leave a `.kit-spec-*` directory beside the destination. Remove that staging directory after the process exits and retry.

Generation makes a local scaffold. It pulls the resolved components at the exact commit, adds missing declared npm dependencies, and saves `docs/game-spec.json` and `docs/kit-assembly.json`. Use `--link` for an existing `node_modules` or `--no-install` for offline work. Generation adds a `node_modules` ignore when an older template only ignores directories, so `git add -A` skips a dependency link too. After `git init` and `git add -A`, run `npm run check` for the scaffold's baseline checks, then its browser command. With a profile-only spec, build executable game rules, system adapters, setup and game-specific gate configuration in the game project. The opt-in courier assembly below supplies its declared slice.

Use the generated `npm run repo-gate` command for repository validation. With an older kit pin, generation adds a project script that flags a force-staged `node_modules` link before invoking the pinned gate. The kit files stay byte-for-byte pinned. Direct invocation of an older kit's `repo-gate.ts` uses that release's behavior.

## Bounded courier assembly

Add `assembly` to opt into a playable original synthetic game. The existing profile-only spec still produces the empty starter. The selected kit pin must contain this assembly; a newer checkout never supplies its executable templates to an older pin.

```json
{
  "version": 1,
  "id": "demo",
  "name": "Courier Demo",
  "profiles": ["tactical-board"],
  "assembly": {
    "kind": "courier",
    "version": 1,
    "board": {"rows": 2, "cols": 3, "walls": [[0, 0, "e"]]},
    "depot": "r0c0",
    "pickup": "r1c1",
    "destination": "r0c2",
    "allowances": [5, 1],
    "acceptanceRoute": ["r1c0", "r1c1", "r0c1", "r0c2"]
  }
}
```

Resolve and generate with the same `spec resolve` / `spec generate` commands above, at a release containing the assembly. One existing `grid-map` supplies wall-aware adjacency and pilot routing. One `defineGame` supplies the store and `simGameOf`; the UI reads its public view. Setup selects an allowance, each move costs one, visiting the pickup permanently collects the parcel, and reaching the destination with it wins even on the last move. Otherwise spending the last move loses. The first allowance is the default. All information is public. The rules have no extra actions, resource payments, diagonal movement, response windows or opponent.

Supported inputs are a grid from 1 to 20 rows and columns, walls, three distinct valid cell IDs, one to ten distinct allowances from 1 to 1000, and an authored winning route within the default allowance. Generation replays that route through the real kernel in staging; invalid routes fail without publishing a destination. Additional profiles, mechanics and opponent policies are refused. Extra explicit components may be selected, but the assembly does not wire their behavior.

The output includes the complete rule statement in `docs/COURIER_RULES.md`, typed configuration, a shared rule factory, setup/store/UI adapters, node-only simulation, strict state invariants, semantic tests, and browser acceptance. `npm run check` runs the baseline and applicable authored gates below; `npm run test:acceptance` also requires Chromium and plays actual movement, cost, undo, pickup and delivery. Tests cover a mid-decision save/restore, refusal without state changes, exhausted allowance, deterministic simulation/store agreement and invariant failures. `docs/kit-assembly.json` records configuration validation and leaves bootstrap/game-slice checks as `not-run`; record their executed evidence separately.

`docs/PLAN.md` contains seven rules, nine scenarios, phases, sessions and the actual reuse map. `npm run plancheck` uses Python 3 and `docs/check-applicability.json`: cards and LLM playtesting are explicitly absent, with reasons, and so are the Shared rules table and the kit map (K914), which belong to the game's own build plan; structural, scenario, session, reuse and applicable depth requirements remain strict. There are no fabricated card sections or legacy optional flags. The independently maintained `trace.config.json` inventory drives `npm run traceability` through K744's actual setup/action assertions, including atomic refused moves, wall/diagonal/remote choices, permanent pickup, destination-before-pickup, last-move delivery, undo and restored play. Missing rules, truncated evidence or absent fixtures fail.

`npm run plain-text` mounts the actual five UI routes, requires their expected nonempty content and checks visible text with plain-text. `npm run theme-check` checks the game-owned token file and styles without disabling rules. Browser acceptance separately uses theme-check's layout, coverage and 26px phone-font checks on rendered controls, including an empty-screen refusal. The regular test lane excludes the dedicated presentation test, so the plain-text lane executes it once. These four gates are wired in the default and PR lanes; the existing check runner rejects an omitted lane. Generation does not run them or claim their result.

`courier/` is the shared synthetic-rule overlay for the compatibility reference: it exports `createCourier`, the default `COURIER`, and a node-only `src/courier-sim.ts`. `courier-ui/` is the thin executable-scaffold overlay. They are templates, not components to vendor. Both use the kit's existing engine; games own any different rules. Two generated configurations and injected bad cost/button controls protect the integration.

This is a bounded increment of K551, which remains open. The applicable K430 plan and gate wiring is delivered for this courier input contract only. K430 remains open for other game-specific contracts and its still-unspecified architect-wrapper behavior. Other profiles retain the empty starter and require their own rules and gate inputs.

## Bounded reference card assembly

Use `assembly.kind: "reference-cards"`, `version: 1`, `opponent: "automa"`, no profiles, and the three required fields `cards`, `printed`, and `setup`. [reference-cards.examples.json](reference-cards.examples.json) contains two complete original examples. Copy one example object into a spec, register its ID's ports, then use the same pinned `spec resolve` and `spec generate` commands. The selected pin must contain this adapter.

The assembly supports one human in seat 0 and one automa in seat 1. Its turn offers an optional draw of two cards, plays one card, then strikes for one; life at zero loses, and higher life after the declared last round wins. The original rich clauses are Rally's owned hit bonus of two until turn end, Ward's replacement by physical discard, and Mend's optional heal of one after damage. The independently supplied `printed` inventory states those rules separately from executable effect records. Both sides can be valid while disagreeing; generation then fails by running actual card and rule evidence in staging. No destination is published on that failure.

Supported data comprises five to twenty unique definitions, including `jab`, `blow`, `rally`, `ward`, and `mend`. Each definition has one to twenty physical copies; the complete deck has ten to one hundred. Jab, Blow and additional cards have exactly one hit of one to five. The three rich shapes remain fixed; extra verbs, mandatory Mend, additional triggers and unknown fields fail explicitly. Every record needs a unique matching `.1` clause and independently supplied printed expectation with a unique rule ID. Setup requires two life totals from ten to thirty, one to twelve rounds, and easy, normal or hard difficulty. Other profiles, mechanics and opponent modes need their own adapters and are refused here.

Card controls derive wording from the runtime rules. A Ward definition may omit `text` or supply the exact Ward replacement wording. Other display text overrides are refused. When the configured paired games miss the optional Mend prompt, acceptance adds a deterministic deal and plays it through the same simulation and hidden comparison.

`src/engine/card-config.ts` holds the declared data and setup; `docs/CARD_RULES.md` holds its rule inventory. The canonical `reference-cards/` overlay supplies the same game-owned rules, `defineGame`, store, view, simulator, hidden redistribution and acceptance used by `reference-game`. `reference-cards-ui/` adds the composition's fixed-seat setup, authored plan, tests and commands. There is no second card reducer or store. The two maintained examples vary hit values, physical deck content, life, rounds and difficulty while using identical runtime files.

`npm run cards:check` runs loaded content through actual card dispatch, delayed duration/replacement/trigger resolution, independent rule assertions and valid semantic mutants. It also executes sim-pool's paired hidden-world checker on the configured pack and setup. `cards:whole-game` runs that hidden-world suite directly. `traceability` invokes the same executable evidence, including play legality. Unsupported content, missing evidence, wrong values, surviving semantic mutants, no hidden variation, incomplete games and leaking policies fail. The supplied expectations still need independent rules review.

The generated `test` command covers configured setup, illegal and stale answer refusal, pending-prompt save/load, undo/redo, replay, and live-store/simulation agreement through a terminal game. The UI tests mount the real card controls and automated response. `cards:screen` checks nonempty route content and player text, `theme-check` checks the declared tokens, and `plancheck` checks the authored card programme. These applicable gates are in both the check chain and the runner lanes. `test:e2e` separately runs menu, fixed-seat setup, draw, card play, undo, automated response and a terminal game in Chromium. Its negative integration control disconnects the real card answer callback; no native-browser pass is inferred from mounted tests.

Generation validates configuration but leaves bootstrap and game acceptance unexecuted. Commit the generated consumer cleanly before recording receipts. `npm run test:bootstrap` executes the declared non-browser check plan and writes `evidence/bootstrap.json`. `npm run test:acceptance` executes that plan plus `test:e2e` and writes `evidence/acceptance.json`; `npm run acceptance:verify` verifies the latter against unchanged source and explicit inputs. Both use the existing check-runner receipt mechanism: consumer tree, kit lock/pin, specification, acceptance definition, configuration, scripts, command results and output digests are bound. `docs/acceptance.json` also declares the specific store/simulation observation for component evidence. Keep the original step logs alongside the receipt because a digest does not archive them.

A failed, stopped, missing, truncated, stale or unfinished command cannot produce accepted-game evidence. A full command without Chromium fails. These are local execution bindings, not signed attestations, independent rule review, or proof of ignored/environmental dependencies. The assembly is an original bounded compatibility fixture; broader card-game conventions and new mechanics require explicit work.
