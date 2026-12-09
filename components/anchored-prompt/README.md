A choice box that appears beside the card or piece the player clicked, never on top of it (a popover menu), placed with tutorial `placePanel`, in a fitted stage's own units when given one.

## Additional API

- `Side` names one placement edge for `AnchorOptions.sides`.

## Use it in 10 lines

```ts
import { anchorAt } from '../kit/anchored-prompt/index';

const at = anchorAt({ x: 400, y: 300, w: 100, h: 140 }, { w: 200, h: 100 }, { x: 0, y: 0, w: 1000, h: 800 }, 8); // { x, y }: beside the card, never on it
console.log(at);
```

```tsx
import { AnchoredPrompt } from '../kit/anchored-prompt/index';

export const CardMenu = ({ card, stage, close }: { card: HTMLElement | null; stage: HTMLElement | null; close: () => void }) => (
  <AnchoredPrompt target={() => card} stage={() => stage} gap={8} onDismiss={close}>
    <button onClick={close}>Play</button>
    <button onClick={close}>Discard</button>
  </AnchoredPrompt>
);
```

`<AnchoredPrompt target area? stage? gap? sides? keepClear? onCovers? track? replaceRef? docked? onDismiss? className?>{children}</AnchoredPrompt>`. The children are yours (prompt-host `OptionList` / `OptionButton`s, or anything). It measures its own size and the target's rect, places itself beside the target inside `area` (default: the stage when `stage` is given, else the window; `clipToWindow` (true = 1 px inset, a number = inset in client px) cuts that area to the visible window, so a stage taller than the window never lets the box go off screen, K882), and re-places itself on every render, on window resize when its own size, the target's or the stage's changes, and on a scroll of anything (a capture `scroll` listener on window, so a panned board-viewport counts). Esc (skipped when another owner already called `preventDefault` on it; the box calls it when it dismisses), or a pointer press outside both the box and the target, calls `onDismiss` (a press on the target is the game's own toggle).

- `sides` (list of `'right' | 'left' | 'below' | 'above'`): the preferred order; the box takes the first side that fits inside the area, clear of every target and `keepClear` rect; then above, below, right and left of the target, each clear of `keepClear`; none clear: the usual rule over the target alone, which may then cover a `keepClear` element. `keepClear: () => Element[]`: elements the box keeps clear of when any side allows it (e.g. the other valid targets). `anchorAt(..., gap, { sides, keepClear: Rect[] })` takes the same. Nothing set: placement as before.
- `onCovers(covered)`: gets the covered `keepClear` Elements (from that placement's `keepClear()` call), called after a placement whose covered set differs from the last (compared by element, in order), `[]` included (back to clear); also `[]` once when the box stops being placed (docked, no target, unmount) while the last set was not empty; starts as `[]`, so a clear first placement is silent; never called again for an unchanged set, nor every frame under `track`. It only tells: the box does not move. `coveredBy(at, size, rects)` is the pure helper (edge-touching is not covered).
- `track`: re-places every animation frame while mounted (a target moved by a CSS-transform pan fires no scroll or resize); stops on unmount or when `track` turns false. With `track`, `target()` and `keepClear()` run every frame, so keep them cheap. `replaceRef`: a `{ current }` the box fills with a function that re-places now (null when unmounted), for a game that knows when its board moved.
- No stage: `position: fixed`, window coordinates. With `stage`: mount it inside the stage element (which must be a positioned element, e.g. `position: relative`); it is `position: absolute`, placed against its `offsetParent` (rect plus `clientLeft`/`clientTop`, divided by the stage scale; a positioned zone inside the stage works), and every rect (target, area) is converted into the stage's units with `toStageRect(rect, stageRect, scale)`, the scale measured per axis as `TutorialHighlight` does.
- `anchorAt(targetRect | rects[], size, areaRect, gap = 8)` is the pure placing step (a wrapper of `placePanel`: never on a target; a list is placed clear of each rect; only when the result still covers a real rect it goes outside the area, on the side of their union that leaves it least); `toStageRect` is pure too. Both are tested without a DOM.
- (K888) Your own placing maths (for example a check of which areas a side would cover) must use the same area the box uses: `promptArea({ stage?, area?, clipToWindow? })` returns it in client px (the `area` element, else the stage's inside, else the window, cut to the window when `clipToWindow` is set), and `toStageRect(promptArea(...), originRect, scale)` gives it in stage units (originRect = the box's offsetParent's client rect, else the stage's, moved in by that element's `clientLeft`/`clientTop` border, as the component does). `clipArea(area, inset, viewport)` is the pure cut (client px; `viewport` = `documentElement.clientWidth`/`clientHeight`, not `innerWidth`; an empty cut returns `area` unchanged). Never copy the clip formula.
- Unstyled: the game gives the box its look (`className`, CSS variables). No arrow or leader.

## Rules for agents

<!-- hooks: written by scripts/catalog.mjs from docs/catalog-notes.json; do not edit -->
**Hooks a game calls:**
- `AnchoredPrompt` + `track`: keep the menu near a moving target during a board pan
<!-- /hooks -->

1. (K807) You must expect Esc to be ignored when something earlier (modal-dialog, a Sheet, `useBoardPick`) already called `preventDefault` on it.
2. (K800) You must place the box with this component (or `anchorAt`); never with your own offset math, and never with CSS that puts it over the target.
3. (K800) You must pass `stage` when the box sits inside a CSS-scaled fitted stage, and mount it inside that stage; without it the placement is in window units and is wrong when scaled.
4. (K800) You must use phone-mode's dock on a phone: pass `docked` (the game decides). Docked does no positioning, no outside-click dismiss (Esc still calls `onDismiss`) and renders the children in place; put it in the dock.
5. (K800) You must keep the prompt's options logic in the game (prompt-host's widgets); this part only places.
6. (K807) `target` and `area` are read on each render and resize: return the current element (null hides nothing, it just leaves the last place).
7. (K809) You must pass a prompt that belongs to several zones as a list (`target` returns `[a, b]` and can contain nulls; `anchorAt([ra, rb], ...)`), never one hidden element covering their union: a union leaves no free place and the box goes outside the area. A press on any target is not an outside press.
8. (K811) You must pass `track` (or call `replaceRef.current()` after each move) when the board moves by a CSS transform; scroll and resize alone do not see it. Pass the other valid targets in `keepClear`; never hand-move the box. Pass `sides` for a preferred side order. Placement tries to clear the entire `keepClear` list when a side fits.
9. (K818) You must use `onCovers` to learn that the box still covers a `keepClear` element (no side kept clear); never measure the overlap yourself or move the box. The callback reports a changed list, including an empty list after the obstruction clears.
10. (K882) You must pass `clipToWindow` when the stage can be taller than the window and the target may sit near the window edge; never clamp the box yourself. For your own area maths use `promptArea` (K888).

For definitions opened from a word or icon, use [`LookupHost`](../glossary/README.md#ui-uits) with `prefer` and `avoid` to use the same side placement in viewport units (K857).
