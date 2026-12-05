# A card table: zones, hand, piles, drag

Component: `card-zones` (README). Cards and their places are data in engine state; the screen draws a view of them.

1. **Engine.** `zones: newZones({...})` in the game's state; per-seat keys by `seatZone('hand', seat)`. Move only inside handlers (`moveCard`, `draw`, `shuffleZone(ctx, zone)`, `reveal`); put `zoneProblems` in `GameRules.invariants`. Never keep a card's place on the card.
2. **View.** The game's player view is built from `viewOf(state, seat)`; a hidden card is `null` (draw a back). The same view feeds the opponent: `hiddenFrom(state, seat)` is the secrets list for its `viewLeaks` test ([ai-opponent.md](ai-opponent.md)).
3. **Faces.** `card-parts` and `card-zoom` ([card-face-zoom.md](card-face-zoom.md)); the game owns the layout.
4. **Choosing a card** is an engine prompt answered by option id ([prompts.md](prompts.md)); `look.label(o, p)` returns the card face for the option's card id.
5. **Hand** is [card-hand](../../components/card-hand/README.md): `<CardHand view={viewOf(...)[zone]} face pick drag speed />` (a `null` card is a back; the same part draws an opponent's hand). Set the size tokens, style the `data-part` hooks (shadow, glow, badges). Drag: [drag-drop](../../components/drag-drop/README.md). Piles: [card-pile](../../components/card-pile/README.md) (below).
   Pass `disableNeighbourSlide` to keep the fan's neighbours still, and bind `suppressLift` to a drag or prompt flag to suspend fan lift while keeping the focus outline.
   Pass `refan` to glide surviving faces when the fan's card list changes. Keep click handling on the strips at their new positions.
6. **Panels around the table** (`table-panels`, unstyled): `LogPanel` over `logLines(events, words)` (the game writes the words; `wholeLines` never half cuts an entry, also inside a scaled stage), `TurnBanner` over its phase list, `GameOver` over `gameResult(scores)`. For `OpponentTurnPanel` use `opponentTurn(steps, ...)` with paced-view `skip`, or build the panel's `OpponentTurn` from [event-storyboard](../../components/event-storyboard/README.md) commits and bind skipping with motion-frame. Follow [table-panels' rules](../../components/table-panels/README.md#rules-for-agents) for viewer-safe descriptions. The game owns layout and look.

Proof: a test that moves every card through every zone with `zoneProblems` clean, and a `viewLeaks` test.

## How the parts fit (K218, K219, K220, K250)
- All of them read card-zones `ZoneView`s and show a hidden card as a back with no id in the DOM, so one part draws your hand and an opponent's.
- Marks and taps come from prompt-host `useBoardPick`: pass the same `pick` to `CardHand` and `Pile`; a legal card is `data-mark="legal"`, a click calls `pick.tap(id)`. A prompt with `max > 1` toggles several.
- Drag: one `useDragDrop` per table; the hand's cards and any element with `drag.sourceProps(id)` are sources, elements with `data-drop="<optionId>"` are targets. A drop answers as tap source then tap target, so one undo step. Draw `DragGhost` once.
- Deck motions: `card-pile` draws `data-pile="<id>"`; `deck-motions` finds piles by it. The game diffs its old and new views and lists the `Move`s (deal, refill, cycle); the part flies the cards and riffles a shuffled deck. For a bottom insertion use `dir: 'in', under: true` and pass a `lift` hook to raise the pile. For a different face on each top-view card, supply an indexed painter or a list in `topBack`. The side view draws each bent card at one depth. To show the game's cut in either view, pass `drops` with one half per final card, bottom to top (0 left, 1 right).
- Every motion takes `speed`; 0 or prefers-reduced-motion is still. The game owns the layout of the zones and the look (`data-part` hooks, size tokens).

## Other table parts
A resource number that counts up, bumps and tags its change, with a `data-res` anchor for flights: `counter` (`Counter`, `bumpCounter`; README).

A row of spaces with a marker that glides, on a drawn row or on a mat image; a hop-and-fill bar with a multiplier badge; a step list with one lit step: `track` (`Track`, `HopTrack`, `StepTrack`; README).

A stack you may look through, with picks from it and a phone grid: `card-pile` (`Pile` over a `ZoneView`, marks from `useBoardPick`; README).

A mat of named zones whose cards fit (two rows, a fan below the readable minimum), zones as motion anchors: `player-board` (`planBoard`, `PlayerBoard`; README). `matRect` draws one band of a printed board image as the mat; `matInset` offsets the mat inside its box.

## Attachments and card tokens (K245)
Cards tucked under or fanned past a host, with a pure `footprint` for the row layout, and tokens on a card (a row, ×N past 5, number boxes): `card-attachments` (`HostStack`, `TokenRow`, `NumberBox`; README). The game passes its own token render.

## Market (K243)
Offer slots refilled from decks, buy and cycle options, slide refill and the deal animation: `market-row` (slots are card-zones zones; payment and rules stay the game's; README). By default, `MarketRow` flips its own refill cards as it deals them from a face-down deck.

For a face-up row that checks triggers after each addition or pays icon costs by discarding cards, use [discard-row](../../components/discard-row/README.md).
For separately choreographed flights, flips, deck cycles and riffles, use `deck-motions` (piles by `data-pile`; the game says which cards move; README).

- Remember which cards a player peeked at and show those faces on demand. [`looked-at`](../../components/looked-at/README.md)
- Use a two-tap control when the first tap should open a guard and the second should commit. [`guarded-button`](../../components/guarded-button/README.md)
