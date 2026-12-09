# market-row

A market of offer slots refilled from decks: prices, buy and cycle options, refill at once or by slide, clear, a view of face-up slots and deck counts, and an unstyled row that deals new cards from the deck with a stagger. Needs `engine-core`, `card-zones`, `prompt-host`, `picked-state`, `motion-frame`; package `react`.

## Rules for agents

**What it does:** A market of offer slots refilled from decks, with its row view.

**You must:**
1. Spread `marketZones(rows)` into `newZones` so every slot is a card-zones zone (key `slotZone(row, i)`, face up); call `takeSlot`, `cycleSlot`, `refill`, `fillEmpty`, `clearMarket` only inside a handler, on the draft.
2. Build options with `marketOptions(s, cfg, afford)`; `afford` returns the reason a price cannot be paid. Payment, who may buy and where the bought card goes are the game's.
3. With `when: 'later'` call `refill` or `fillEmpty` yourself after the player's picks; a taken slot stays empty until then.
4. When a result has `pending` (a slot whose deck the player picks), ask the prompt, then `fillSlot(s, cfg, row, i, deck)` and `fillEmpty`.
5. Send the UI `marketView(viewOf(s, seat), rows)`, never the state; give `MarketRow` `speed` from settings (0 = no motion) and `pick` from `useBoardPick`.
6. Pass the market events of the last step as `events` so new cards fly from the deck they came from.
7. For a top offer make the deck `seen: 'top'` and offer `'top'` through `offersOf`.

**Common mistakes:**
- `fillSlot` with a deck that is not one of the slot's sources throws `EngineBugError`.
- `takeOffer` / `cycleOffer` on an empty slot or empty top throws `EngineBugError`.


- Slots are card-zones zones (`marketZones(rows)` spread into `newZones`, key `slotZone(row, i)`, face up), so every move goes through the copy-on-write barrier, replay, undo and saves. Call the moves inside a handler on the draft.
- `MarketCfg`: `rows` (`slots`, `decks`, `prices`, `cycle` per slot), `when` (`now`: a taken or cycled slot refills at once from its source, no slide; `later`: it stays empty until `refill`). Hooks: `source(s, row, i)` decks tried in order (fallback), `ask(s, row, i)` the player picks the deck, `price(s, row, i, card, base)` the game's modifiers, `home(s, row, card)` where a card goes back (default the row's first deck).
- `marketOptions(s, cfg, afford)`: `buy:row:i` and `cycle:row:i` (when the row has `cycle`) with `card`, `cost`; `afford(verb, cost, at)` returns the reason it cannot be paid (a disabled option with `why`). Payment is the game's. `parseOption(id)`.
- `takeSlot(s, cfg, row, i, to, at?)`, `cycleSlot` (to the bottom of `home`), `refill(s, cfg, slide = true)` (slide right, order kept, then fill from the left), `fillEmpty`, `slideRight`, `clearMarket` (bottoms, rows in order, slots left to right). Each returns `MarketEvent`s (`filled`, `slid`, `taken`, `returned`) for the game's events and log; both decks empty leaves a slot empty.
- `pending` (`{ row, slot, decks: [{ zone, empty }] }`): the fill stopped at a slot whose deck the player picks. The game asks its prompt (an `empty` deck disabled), then `fillSlot(s, cfg, row, i, deck)` (a deck that is not one of the slot's sources is an `EngineBugError`) and `fillEmpty` (no second slide).
- `marketView(viewOf(s, seat), rows)`: per row `slots` (ids or `null`) and `decks` (counts only).
- Not here: who may buy, discounts, unlocks or where a bought card goes. For a face-up row that checks triggers on addition or pays icon costs by discarding cards, use [discard-row](../discard-row/README.md).
- UI (`ui.ts`): `MarketRow` with `name`, `label`, `row` (a `RowView`), `face(id, slot)`, `deck(zone, count)`, `empty(slot)`, `events`, `labels(slot, id)` (price and cost as the game writes them), `pick` from `useBoardPick` (`data-mark`, `data-picked`, `data-dim`; a click taps `optionFor(slot, id)`, default `buy:<name>:<slot>`), `speed`. When `row.slots` changes, survivors slide (520 ms), then new cards fly from the deck element (`dealFrom(slot, id)`, else the `from` of the card's `filled` event in `events` (the market events of the last step), else the first deck) 520 ms each, 90 ms apart, scaled by `speed`; none at 0 or reduced motion. `rowMotions`, `flyFrames` are the pure part. Parts: `market-row decks deck slots slot card` (`data-empty`). Timing ported from Rome via STCC from LordOfTheRings (BSD-3, `LICENSE-LordOfTheRings.txt`).

- Top offer (K251): a row with `topOffer: true` shows the first deck's top card face up as one more offer, id `'top'` (make that deck `seen: 'top'`: seats see the top id only, never the order below). `offersOf(stateOrRowView, cfg, row)` lists the offers (filled slot indices, then `'top'` when the deck is not empty); `takeOffer(s, cfg, row, offer, to, at?)` and `cycleOffer(s, cfg, row, offer)` take a slot index or `'top'` (their events have `slot: -1`, `offer: 'top'` for the top). `marketView` gives `RowView.top` (`null` for an empty deck). The refill stays the game's: with `when: 'later'` the game calls `fillEmpty` after its picks (no slide unless asked); taking the top needs no fill, the next card is the new top. "Take one, cycle one, then refill" is two prompts in the game: the first lists `offersOf(...)` (option id = offer), the second the remaining offers; then `takeOffer`, `cycleOffer`, `fillEmpty`. Not fixed here (the game's): whether the cycle happens when one offer remains, an empty offer (`takeOffer`/`cycleOffer` throw `EngineBugError`), prices. A card cycled onto an empty deck is the new top offer. UI: the top is drawn on the first deck as `data-part="card" data-offer="top"`, `face(id, -1)`, tapped option `topOption(id)` (default `buy:<name>:top`); no motion for it.

Note (K250): for a separate pile-to-pile flight, `deck-motions` `dealFrom` flies stand-ins between `data-pile` anchors. K406: `MarketRow` handles its own turn-over refill. A new card turns over as it leaves the face-down deck (a back stand-in cloned from the deck element, then the card; neither shows face up on the deck before it leaves); `flip={false}` for a face-up deck, `flip={{ lift, perspective, start, end, axis, direction }}` to tune it; default off when the row shows a top offer.

## Use it in 10 lines

```ts
import { newZones, viewOf, type Zoned } from '../kit/card-zones/index'
import { marketOptions, marketView, marketZones, refill, takeSlot, type MarketCfg } from '../kit/market-row/index'

const rows = { a: { slots: 3, decks: ['A'], prices: [3, 2, 1], cycle: [2, 1, 0] } }
const cfg: MarketCfg = { rows, when: 'later' }
const s: Zoned = { zones: newZones({ ...marketZones(rows), A: { seen: 'count', cards: ['x', 'y', 'z', 'w'] }, hand: { seen: 'all' } }) }
refill(s, cfg) // inside a handler: the draft
takeSlot(s, cfg, 'a', 1, 'hand') // the slot stays empty until the next refill, which slides right first
console.log(marketOptions(s, cfg, (_verb, cost) => (cost > 2 ? 'needs Gold' : undefined)), marketView(viewOf(s, 'p1'), rows))
```
