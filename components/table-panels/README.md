# table-panels

The panels every game writes around its table, as logic plus unstyled slots: log, opponent's turn, game over, turn banner. The game owns words, layout and look (parts carry `data-part` / `data-action` hooks only). Logic in `index.ts` (node-testable); React in `ui.tsx`.

## Rules for agents

**What it does:** The panels around a table (log, opponent's turn, game over, turn banner) as node-testable logic plus unstyled React slots.

**You must:**
1. Import logic from `index` and the React panels from `ui`; the component needs `game-log` and `paced-view`.
2. Pass the game's words to `logLines(events, words, { turnOf, seatOf, slots })`; an event type without words gives no line.
3. Keep hidden fields out of the word table or strip them in `slots`: words are filled from the raw event.
4. Make `describe(e, viewer)` return null for anything the viewer may not read. With paced-view, pass the steps to `opponentTurn` and wire `onSkip` to `skip`. With [event-storyboard](../event-storyboard/README.md), build the panel's `OpponentTurn` from storyboard progress using the same `describe`. Use only the storyboard queue for playback. (K866) The panel renders “Skip to end” only while `turn.current` is present. Keep a ref on a wrapper around the panel. In a layout effect that runs when the button appears or the player changes, query `[data-action="skip"]` within that wrapper. If found, bind it with motion-frame's `skipOnInput(player, button)` and return the unbind as cleanup so the next mount binds the new button. Pass a no-op `onSkip`. The binding also handles click-only activations. Use `skipOnInput` for “Skip to end” because `hurryOnInput` leaves beats marked `hurry: 'keep'` playing. Never call `skipAll()` from your own click handler (kit rule `skip-from-own-listener`).
5. Give `gameResult(scores, { lowWins })` the game's own scoring; ties share a rank.
6. For a solo or reasoned end use `title`, `reason`, `standings={false}` and `<GameOverActions>` instead of the winner line.
6a. K738: pass `cheated` (game-store `get().cheated`) to `GameOver` to show the cheated mark (`data-part="game-over-cheated"`, `labels.cheated`, default "Cheats on", or a node).
7. Supply `turnName`, `phaseName`, `seatName` for any wording; `TurnBanner` fires `onPhase` on a change, not on first show.
8. (K710, K716, K816) For a log with the newest line first pass `order="newest-first"` (it stays scrolled to the top, turns and lines reversed, grouping and seat filter unchanged); for a fixed-height box with no half-cut line pass `wholeLines`: true measures every turn heading and entry, so entries that wrap to different heights are never half cut (the box snaps down to the last whole one; the oldest that do not fit scroll out of view; inside a stage scaled with `transform` or `zoom` it measures in stage px, so the fit is the same at any scale); a number is a fixed line height in px and snaps to whole lines (1070 px, 29 px lines: 36 lines, 1044 px). Both are opt-in, the defaults are unchanged. (K886) The box also re-fits when any heading or entry changes height with no change in line count (a late icon, a text swap); you must not re-trigger the fit by hand.
9. Style by `data-part` / `data-action`; every `<button>` carries `data-kit`, so theme resets use `:where(button:not([data-kit]))`.
10. (K734) Pass `extra` to `GameOver` or `GameOverActions` for an additional action node after Home in the action row.

**Common mistakes:**
- Expecting default English words in the log: no words, no line.
- Describing an opponent's hidden event in `describe`: it leaks to the viewer.

- `logLines(events, words, { turnOf, seatOf, slots })`: `words` maps event `type` to text with `{slots}` (read from the event, or from `slots(e)`). No words, no line. `rowLines` does the same from game-log rows. `filterSeat(lines, seat|null)` (lines with no seat pass), `groupByTurn(lines)`.
- `logLines` fills words from the raw event, so keep hidden fields out of the word table, or strip them in `slots`.
- `<LogPanel lines seats? seatName? turnName? renderLine? />`: grouped by turn, scrolled to the newest (`order` `'newest-first' | 'oldest-first'`, `wholeLines` boolean or line px; `wholeLinesHeight(boxPx, linePx)` is the sum; `wholeEntriesHeight(boxPx, entries, fromEnd?, endPx?)` the mixed-height fit), seat filter buttons when `seats` is given.
- `opponentTurn(steps, isStep, describe, viewer)` builds `OpponentTurn` from paced-view `Steps`. `<OpponentTurnPanel turn onSkip renderStep? hidden? title? />` accepts a plain `OpponentTurn`: `{ done, current, left, total }`. For a storyboard, track the current event at each finite `logTo` commit, use its `logIndex` as `StepLine.index`, and move earlier lines to `done`. With multiple submissions, set each `logFrom` to the absolute index of its first event so the line indices stay unique as React keys. Set `left` to the number of events after the current event and `total` to the number of events in the turn. Clear `current` on settlement. On reset, `logTo(Infinity)` reveals the full log and tells you to clear the panel's progress. There is no event to pass to `describe` for that call. Each `StepLine` has `{ index, text, hidden }`. Set `text` from `describe(e, viewer)`, using empty text and `hidden: true` when it returns `null`. The panel displays the `hidden` slot for those lines. Bind skip as in rule 4.
- `gameResult(scores, { lowWins })`: `{ standings, winners, tied }` from the game's scoring function; ties share a rank. `<GameOver result breakdown? onRematch? onReview? onHome? labels? extra? />` (K734: `extra` ReactNode renders inside the actions div after the built-in buttons, also on `<GameOverActions>`). Solo or reasoned end (K301): `title` (ReactNode) replaces "Winner: seat", `reason` shows under it, `standings={false}` or an empty list hides the list, a standing's `score` is optional, `actions={false}` plus `<GameOverActions onRematch? onReview? onHome? labels? />` places the buttons elsewhere.
- `banner(phases, turn, seat, phaseId)`, `phaseChanged(prev, next)`; `<TurnBanner phases turn seat phase seatName? turnName? phaseName? onPhase />` (`turnName(turn)` replaces the printed "Turn n"; `phaseName(banner)` replaces the phase words, `null` drops the phase span) fires `onPhase` on a change, not on first show.
- Every `<button>` carries `data-kit`, so a theme can write `:where(button:not([data-kit]))` (K293).

## Use it in 10 lines

```ts
import { gameResult, logLines, banner } from '../kit/table-panels/index'

type Ev = { type: 'hit'; seat: string; turn: number; n: number }
const lines = logLines<Ev>([{ type: 'hit', seat: 'a', turn: 1, n: 2 }], { hit: '{seat} takes {n} damage' })
console.log(lines[0]?.text, gameResult({ a: 3, b: 5 }).winners, banner([{ id: 'u1', name: 'Upkeep' }], 1, 'a', 'u1').phase)
```
