# card-hand
A hand of cards as a fan that fits any number of cards in a width, lifts the card under the pointer or focus, shows the prompt's marks, reports taps and is a drag source. Ships the fan geometry CSS (`card-hand.css`, imported by `ui.tsx`); shadows, glow, badges and colours are the game's, on `data-part` hooks.


## Rules for agents

<!-- hooks: written by scripts/catalog.mjs from docs/catalog-notes.json; do not edit -->
**Hooks a game calls:**
- `CardHand`: show a card hand with animation speed and play glide controlled by the game. Use disableNeighbourSlide to lift a hand card without moving neighbours
<!-- /hooks -->

**What it does:** A fan of cards that fits any count in a width, lifts the card under the pointer or focus, shows the prompt's marks, reports taps and is a drag source; a grid layout serves phones.

**You must:**
1. Import `CardHand` from `kit/card-hand/ui`; it loads `card-hand.css` itself. Import `kit/card-hand/looks/tilt.css` too only when you pass `hoverTilt`.
2. Pass `view` (a card-zones `ZoneView`) and `face(id)`; a `null` card is drawn as a back (`back()`), with no id in the DOM, so an opponent's hand uses the same part.
3. Wire the prompt with `pick` from prompt-host `useBoardPick`; the strip button's click calls `pick.tap(id)`, and a barred card answers nothing.
4. `speed` is a rate: durations divide by it (`2` is faster, `0.5` slower); 0, `'instant'` and reduced motion turn every animation off. For a shared duration-factor setting (`0` Off, `0.5` Fast, `1` Normal, `2` Slow), pass `motionRate(factor)` from motion-frame to `CardHand`, `useGlideIn` and any explicit hover-tilt speed. See [the shared-setting guide](../motion-frame/README.md#one-motion-preference-across-components).
5. Size the hand with the CSS variables (`--hand-card-w`, `--hand-card-ratio`, `--hand-step-max`, `--hand-margin`, `--hand-lift`, `--hand-stand`, `--hand-grow`) on the hand or above it.
6. Give a drag via `drag` (drag-drop `useDragDrop`) and draw `DragGhost` yourself.
7. For the glide of a played card, put `data-glide="<id>"` on the element in play and call `useGlideIn(rootRef, ids, speed)`.
8. With `onTap`, call `pick.tap` yourself; a barred card still reaches `onTap`, so decide there.
9. On a phone use `layout="grid"` (and `phone`, `phoneTap="all"`, `onSheet` for a card sheet); the grid has no fan, lift or hint.
10. Word `label`, `cardLabel` and `hint` in the game; style on `data-part` hooks (hand, fan, card, strip, face, hint, back).
11. (K854) Use `disableNeighbourSlide` and `suppressLift` for fan motion controls. Never override `--spread`, `--turn`, `--rise`, or `--grow`. Those overrides can leave the lift hint and enlarged pointer target active while the card stays down. Use `suppressLift` for short states such as a drag or an open prompt. When cards fully overlap, as in a flat fan with many cards, the focus ring cannot show which card is focused while lift is suppressed.
12. (K872) In the fan and grid, `button[data-part='strip']` gets `cursor: pointer` for any mark other than `barred` and `cursor: default` for `barred` or a `disabled` strip. Unmarked cards use the usual cascade. Set `cursor` on the button in game CSS to override the zero-specificity defaults.
13. (K873) Set `refan` to glide the surviving faces to their new fan positions after a card joins or leaves. Keep taps on the strips, which take their new positions immediately even while a face is still gliding.

**Common mistakes:**
- Expecting a theme's blanket `button` rule to leave the strips alone: every button carries `data-kit`, so write `:where(button:not([data-kit]))`.
- `markOf` with a mark other than `barred`: it stays selectable (dim but selectable).

- Cards: `view` is a card-zones `ZoneView`; a `null` card (or a zone with only a `count`) is a back through `back()`, with no id, button or mark in the DOM, so an opponent's hand uses the same part. `face(id)` is the game's card face.
- Geometry (`fan.ts`, node): `fanOf(i, n, tilt)` true arc (angle step capped at 1.5 degrees, 14 across, radius 20 card widths: the gentle arc, K311; drop = radius x (1 - cos)); strips `--step` fit the width by container query (`stepOf`); strips never move, the last card's is the whole card; hover or focus lifts a card (straightened, rises, grows) and the neighbours slide away (`spreadOf`: 1, .65, .4, .2 steps, clamped to the fan's band, `shiftOf`); a picked card stands up; `[data-part="hint"]` shows above the lifted card.
- Size tokens (CSS custom properties on the hand or above): `--hand-card-w`, `--hand-card-ratio`, `--hand-step-max`, `--hand-margin`, `--hand-lift`, `--hand-stand`, `--hand-grow`.
- Marks: `pick` (prompt-host `useBoardPick`) gives `data-mark` (`legal`, `barred`, `armed`) and picked-state's `data-picked`; the strip button's click calls `pick.tap(id)`; a barred card answers nothing. Keyboard: the strip is a button, focus lifts like hover.
- Drag: pass `drag` (drag-drop `useDragDrop`): strips carry `data-drag`, the fan `data-drop-block`, the dragged card `data-dragging` (hidden in the fan). The game draws `DragGhost`.
- Animation (Web Animations and CSS transitions, `speed` divides the times; speed 0, `'instant'` or reduced motion: none): the lift and slide (`--hand-ms`, 280 ms), new cards rise in (300 ms), a tapped legal card is noted (`noteLaunch`) and the element in play with `data-glide="<id>"` glides from there with `useGlideIn(rootRef, ids, speed)` (420 ms).
- Hooks: `data-part` hand, fan, card (`data-card`, `data-mark`, `data-picked`, `data-dragging`), strip, face, hint, back. The game's words: `label`, `cardLabel`, `hint`.
- Game behaviour (K253, all optional, additive): `stripProps(id)` the game's props on each strip (title, aria-pressed/expanded, `data-*`, className; its `onClick` and `onPointerDown` are composed, the kit's `aria-label`, `aria-disabled`, `data-drag` win); `onTap(id, {via: 'pointer'|'key', detail})` replaces `pick.tap` (call it yourself; `detail` > 1 is dropped, a key tap makes no glide note, a barred card still reaches `onTap` and the game decides; without `onTap` a double click still calls `pick.tap`); `markOf(id)` `{mark?, why?}` replaces `data-mark` and sets `data-why` and the strip title (any mark but `barred` stays selectable: dim-but-selectable); `faceEvents` lets the face take pointer events (strips stay above); `phone` + `phoneTap="all"` + `onSheet(id)`: a tap on any card opens the card sheet and answers nothing.

- Phone grid (K262, ported from Imperium `Hand.tsx` + phone.css, defaults kept: 2 columns, 12px / 16px gaps, whole cards): `layout="grid"` with optional `columns` (the game passes 3 or 5 as Imperium does for an open dock or a wide screen), `header` (the game's "Hand · 7 cards · hand size 5"; `data-part="head"`), `empty` (`data-part="empty"`), `bandHeight` (a CSS length) to cap the band so it scrolls inside (off by default, as Imperium, so outlines and glows never clip). A picked or armed card does not move in the grid (Imperium only rings the card box). The list is `data-part="grid"`, the hand `data-layout="grid"`. No fan, lift or hint; strips cover the whole card; marks, `markOf`, `stripProps`, `onTap`, `phone`/`phoneTap="all"`/`onSheet`, drag and the draw-in rise are the same; nothing animates at speed 0 or reduced motion. From STCC and Unstoppable nothing was taken (their phone hands are fan wraps without a grid).
- Every `<button>` carries `data-kit`, so a theme can write `:where(button:not([data-kit]))` (K293).

## Additional API

- `msAt` scales a base animation duration by playback speed and returns zero for instant or reduced motion.
- `refan?: boolean` defaults to `false`. In the fan, surviving faces glide on card-list changes over `--hand-ms` (280 ms at speed 1, ease-out). The glide starts from the current position if interrupted. A width change during the update, speed 0, `'instant'` or reduced motion makes the new positions immediate. New cards still rise in.
- `disableNeighbourSlide?: boolean` defaults to `false`. When true, the hand has the CSS hook `data-no-neighbour-slide` and the neighbours stay in place during hover or focus lift.
- `suppressLift?: boolean` defaults to `false`. Pass a game flag such as a held drag or an open prompt. While true, the hand has the CSS hook `data-suppress-lift` and the fan suspends hover and focus lift, neighbour slide, the lift hint and the expanded hover target. With CSS anchor positioning, the fan draws a pointer-transparent outline above the stack when focus is anywhere inside a card, including at zero strip width and while the dragged face is hidden. Without anchor positioning, the focused strip gets an outline when it has width. Picked cards still stand up. Both CSS hooks are presence attributes on `[data-part="hand"]` and control the fan only.

## Use it in 10 lines
```tsx
import { CardHand } from '../kit/card-hand/ui'
import { useBoardPick } from '../kit/prompt-host/ui'

export function Hand({ prompt, answer, cards, dragHeld }: { prompt: Parameters<typeof useBoardPick>[0]; answer: Parameters<typeof useBoardPick>[1]; cards: (string | null)[]; dragHeld: boolean }) {
  const pick = useBoardPick(prompt, answer, { confirm: false })
  return <CardHand view={{ cards }} pick={pick} speed={1} label="Hand" face={(id) => <b>{id}</b>} hint={() => 'Play'}
    refan disableNeighbourSlide suppressLift={dragHeld} />
}
```

K270: the fan rule is `:where([data-part="hand"] [data-part="fan"])`, zero specificity on purpose, so a game can override it; card-pile has its own `[data-pile-fan]` rules.

## Hover tilt (K380)

Set `hoverTilt` and import the optional look to let a hovering pointer lean the card and lift its shadow. The options default to 6° maximum rotation and 8px shadow offset. Tilt inherits the hand's animation speed unless you pass a tilt speed. Speed 0 on either option, instant hand motion, and reduced motion disable the effect. Touch and keyboard focus leave the tilt flat.

Set `--hand-tilt-perspective`, `--hand-tilt-shadow-color` or `--hand-tilt-shadow-blur` on the hand or an ancestor to tune the look.

```tsx
import { CardHand } from '../kit/card-hand/ui'
import '../kit/card-hand/looks/tilt.css'

export function LeaningHand({ cards }: { cards: string[] }) {
  return <CardHand view={{ cards }} face={(id) => <b>{id}</b>} hoverTilt={{ maxDeg: 6, lift: 8, speed: 1 }} />
}
```
