# boundary-check

Pure static boundary, cycle, printed-text and ratchet helpers (zero dependencies, no game types).

## Rules for agents

<!-- hooks: written by scripts/catalog.mjs from docs/catalog-notes.json; do not edit -->
**Hooks a game calls:**
- `cycleCheck`: find circular relative imports ignoring type-only imports by default
- `printedTextCheck`: flag runtime regex or substring matching against printed card text
- `castRatchet`: count unsafe type casts and non-null assertions against a ceiling
- `baselineRatchet`: shrink-only diff ratchet for baseline exception files
<!-- /hooks -->

**What it does:** Eight small pure helpers: a type-check file that proves forbidden imports stay forbidden, a violation list for screens, a card catalogue check, a release-ladder check for kit imports, a Tarjan SCC import-cycle check, a printed-text regex/substring check, a cast ratchet and a baseline shrink-only ratchet.

**You must:**
1. Write the output of `boundaryFile(forbidden)` to a `*.check.ts` file and run `tsc` over it; each path must stay unimportable, or `tsc` reports the unused `@ts-expect-error`.
2. Run `catalogueCheck(cards, id, rules)` from one test that loops the whole catalogue; a rule's `fails(card)` returns a reason string, or null when the card is fine.
3. Pass `releaseCheck(release, files)` the game's release (`1.0` to `1.3`) and its source files as path-to-text; loop `src/` through it in a game test.
4. Show `violationList(vs)` on the screen with its links, and never block the move because of it.
5. Keep all types of your own cards in the game; the helpers carry none.
6. K910: pass `cycleCheck(files, options?)` relative source paths; it ignores type-only imports (`import type`, `export type`, `{ type A, type B }`) by default, so pass `{ includeTypeImports: true }` only when checking type dependencies.
7. K910: pass `printedTextCheck(files, options?)` source files; excuse intentional UI search filters with `// boundary-allow printed-text: <reason>` (with a non-empty reason) on the same line or the line immediately above.
8. K910: pass `castRatchet(files, maxCasts, options?)` your ceiling; it excludes `as const`, import/export aliases, `!=`, `!==` and unary `!`, and counts non-null `!` unless `{ countNonNull: false }`. Lower `maxCasts` using `result.count` as assertions shrink.
9. K910: pass `baselineRatchet(previous, current, options?)` category-to-keys JSON maps; any newly added `<category>:<key>` not in `options.allowedAdditions` fails even if total count shrank.

**Common mistakes:**
- An unknown release string: `releaseCheck` / `releaseForbidden` throw `unknown release`, listing the valid ones.
- Importing motion-frame, effect-library, pieces-3d-verbs, sound-player or voice in a 1.0 game: the release check lists each such import.
- Writing `// boundary-allow printed-text:` without a reason text: `printedTextCheck` ignores allowances without a reason.

| Helper | Use |
|---|---|
| `boundaryFile(forbidden)` | Text for a `*.check.ts` file: one `@ts-expect-error` import per internal path. Run `tsc` on it; if a path ever becomes importable, `tsc` reports the unused directive. For "UI never touches the engine" freezes. |
| `violationList(vs)` | `{ rule, text, links?, severity? }[]` from the view: repeats dropped, errors first. The screen lists them with the links and never blocks the move. |
| `catalogueCheck(cards, id, rules)` | Each card against each `{ name, fails(card) }`; returns `id: rule: why` lines. One test loops the whole catalogue (a card with victory points must show them). |
| `releaseCheck(release, files)` | K238: the game's `release` (`1.0` to `1.3`, the release ladder) and its source files (path to text); lists each import of a kit component that comes later (1.0: motion-frame, effect-library, pieces-3d-verbs, sound-player, voice). `releaseForbidden(release)` names them. A game test loops its `src/` through it. |
| `cycleCheck(files, options?)` | K910: Tarjan SCC cycle detection on relative `import` / `export ... from` edges (`./`, `../`, `.ts`/`.tsx`/`.js`/`.mjs`, `/index.ts`), ignoring type-only edges by default; returns `cycle (N files): a.ts -> ...` lines. |
| `printedTextCheck(files, options?)` | K910: flags runtime regex or substring matching against printed text fields (`text`, `printed`, `description`, `effectText` by default); honors `// boundary-allow printed-text: <reason>`. |
| `castRatchet(files, maxCasts, options?)` | K910: counts `as <Type>` (excluding `as const`) and optional `!` assertions (`countNonNull` default `true`), failing when `count > maxCasts`. |
| `baselineRatchet(previous, current, options?)` | K910: shrink-only diff for category-to-keys baselines, returning `added`, `removed` and failure `problems` for unapproved additions. |

Its own component: the checks need no card-language, scenario or gate runner types, so they fit neither card-harness nor check-runner.

Use [engine-core](../engine-core/README.md) for the derived-data `query` channel and [card-harness](../card-harness/README.md) for `Scenario.cast` in card tests.

## Use it in 10 lines

```ts
import { baselineRatchet, castRatchet, catalogueCheck, cycleCheck, printedTextCheck, violationList } from '../kit/boundary-check/index'

type Card = { id: string; vp?: number; shownVp?: boolean }
const lines = catalogueCheck<Card>(
  [{ id: 'c1', vp: 2, shownVp: false }],
  (c) => c.id,
  [{ name: 'vp-shown', fails: (c) => (c.vp && !c.shownVp ? 'victory points not shown' : null) }],
)
const cycles = cycleCheck({ 'a.ts': "import { b } from './b'", 'b.ts': 'export const b = 1;' })
const textHits = printedTextCheck({ 'a.ts': "card.text.includes('gain')" })
const casts = castRatchet({ 'a.ts': 'const x = raw as Foo; const y = [1] as const;' }, 1)
const base = baselineRatchet({ casts: ['old'] }, { casts: [] })
console.log(lines, cycles, textHits, casts.problems, base.removed, violationList([{ rule: 'R1', text: 'Not enough gold', severity: 'error' }]))
```
