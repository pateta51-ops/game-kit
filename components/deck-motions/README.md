# deck-motions

Cards fly from a pile to their places (deal, refill turn-over, deck cycle) and a pile riffles, anchored on piles found by `[data-pile="<id>"]` (the attribute card-pile draws). Uses motion-frame types for verb registration. `index.ts` is the pure timing (node); `ui.ts` the DOM.

## Rules for agents

**What it does:** Cards fly from a pile to their places (deal, refill, cycle) and a pile riffles; piles are found by `[data-pile="<id>"]`. `index.ts` is pure timing, `ui.ts` the DOM.

**You must:**
1. Render every pile (card-pile does) with `data-pile="<id>"`; the game lists `Move`s (`id`, `dir`, `pile`, `at`, `faceDown`) from its view diff.
2. Call `dealFrom` after the new view is rendered; it lays stand-ins on `document.body` and returns `{ plan, done }`.
3. Pass `speed` from settings: speed 0 or less, reduced motion, or no Web Animations means nothing plays (empty plan).
4. Provide `back(pile, rect)` for the card back (default an empty `div[data-pile-back]`) and `face(id, el)` if cloning the place is wrong.
5. Call `finishOnInput()` once, and `finishDeckMotions()` on undo and when leaving the screen.
6. To riffle from a motion spec, call `registerRiffle(verbs, ...)` on motion-frame `createVerbs()`; with `natural: true` give the step at least 2200 ms of scaled time.
7. A riffle needs a sized deck element; one riffle per deck at a time.
8. For a different top-view face on each physical card, pass a painter with a required fourth parameter for the index or a list of images and painters. Index 0 is the bottom card. Every bend strip uses its card's baked face.
9. K837. To put a card on the bottom, set `under: true` on an incoming move. Supply `lift: (pile, speed) => pileLift(pile, { speed })` to raise the destination. Without the hook the card slides beneath a stationary pile. Await `done` for completion when a custom settle can run late.
10. K840. When the game supplies the cut, list each card's half in `drops` in final pile order, bottom to top. Use 0 for the left half and 1 for the right. Each half opens with its last listed card on top. The halves may be any sizes (6 and 1, 13 and 12), as long as each has a card. To shuffle several piles at once (`shuffleDecks`, or a deal's `shuffled` piles), give each its own cut with `pileDrops: { <pile id>: drops }`; a pile it does not list uses `drops`. Through the `riffle` verb, a step's own `drops` (`{ do: 'riffle', drops }`) is that shuffle's cut and overrides the one given to `registerRiffle`.
11. (K835) Pass an indexed painter with four declared parameters or a list of backs to the top riffle when each physical card needs its own back.
12. (K836, K839, K842) Use the side riffle’s own card projection and paint order. It begins and ends at the flat deck’s depth and sorts whole cards by their inner edge during the shuffle.

**Common mistakes:**
- Calling `dealFrom` before the new view is rendered: the places are not found.
- Not calling `finishDeckMotions` on undo or leaving: stand-ins stay on the page.
- Using it for a market row slide: market-row has its own `rowMotions`.
- K706: the top view asks for an antialiased WebGL2 canvas (`antialias: true`) and each side-view strip has a transparent 1px outline so Chrome smooths its 3D-transformed edges; keep both when you change the riffle, or the edges go stair-stepped at pixel ratios like 1.5.


- The game diffs its views and lists `Move`s: `{ id, dir: 'out' | 'in', pile, at, faceDown, refill?, far?, under? }`. `at` is a pile id or `() => element` (where the card is drawn). `out`: pile to place; `in`: place to pile (a face-down card vanishes into it). `cycleMove(id, discard, deck)`: the top of the discard carried into the deck.
- `planDeal(moves, { speed, shuffled, departs })`: cards going in (90 ms apart, 520 ms each), then a riffle (2200 ms) for the `shuffled` piles that received one, then cards out in turn. Each bottom insertion adds 250 ms for lift and 300 ms for settle at speed 1. Bottom insertions into the same pile run in input order, last card deepest. A card starting on the pile spends half its flight withdrawing before the lift. Refills (`refill`) start together once the departing card landed (`departs`) plus 160 ms, lift 1.06, `far` flies 1.5x longer. Speed 0 or less: an empty plan.
- `dealFrom(moves, { speed, back, face, unit, shuffled, departs, lift, drops })` plays stand-ins with Web Animations after the new view is rendered and returns `{ plan, done }`. A card approaching the bottom of a pile travels over the document. The pile covers the overlap while the exposed edge stays visible across clipped zones. `back(pile, rect)` is the game's card back (default an empty `div[data-pile-back]`), `face(id, el)` the face (default a clone of the place's element), `unit(pile)` the px unit the riffle's offsets follow (default `--u`, else 21.6, the 4K table); `axis` the turn-over: `'x'` side to side (default), `'y'` top to bottom; `direction` `1` a front flip (default), `-1` a back flip.
- `lift(pile, speed)` receives the element marked `data-pile` once the card is clear. Its optional handle supplies `settle()` at landing and optionally `end()` to release animations on completion or skip. Custom hooks should finish raising within `UNDER_LIFT_MS * speed` and settling within `UNDER_SETTLE_MS * speed`. A promise returned by `settle()` joins `done`. If it resolves late, the next bottom insertion into that pile starts late and plays its full withdrawal, lift, insertion and settle. `planDeal` still reports the on-time total.
- K406 turn-over: a card leaving a face-down pile (or going face down into one) turns about its own axis with perspective: back and face fly one path, swap at edge-on and lift. `faceDown` unset = turn unless the pile has `data-face="up"`; a pile with `data-face="down"` (card-pile's `browse={false}`) always turns. Options `flipLift` (default the refill's lift, else `FLIP_LIFT` 1.08), `perspective` (`FLIP_PERSPECTIVE` 800 px), `flipStart`/`flipEnd` (share of the travel, `FLIP_START` 0.25, `FLIP_END` 0.75). `flipFrames(from, opts)` gives the pure keyframes.
- K443 intro spread (from STCC `gameStart.ts`): `dealFrom` options `dealMs`/`staggerMs` (flight and stagger at speed 1; defaults 520/90, STCC's opening uses 680/190; also `planDeal` opts) and `liftCurve(u)` (0..1 across the turn gives the share of `flipLift`; default a sine; STCC lifts 1.07 on a triangle, `u => 1 - Math.abs(2*u - 1)`). A `Move` may carry `from: { x, y, tilt, scale }` (px added to the pile-derived start, start rotation in degrees, a factor on the start scale: a heap-to-place flight from a tilt and 0.9) and `turn` (resting rotation in degrees). `flipFrames` `from` takes `rot` and `rest` the same way. All unset = unchanged; speed 0 still plays nothing.
- K445 resize box (STCC `lookFan.ts` fan entrance): `flipFrames(from, { box: { from, to } })` animates the copy's `left/top/width/height` (px) from a pile card's box to a different-size fan card's box, with `rotateY` only and no `perspective()` in the transform: the parent holds one fixed perspective, returned as `perspective` (default 4x the start height). Both sides share each box, the swap is exactly edge-on. Without `box` nothing changes.
- `riffle(deck, speed, opts)`, `shuffleDecks(piles, speed, opts)` (K396): the owner-approved riffle study (18 Nov 2026). `view: 'top'` (default) splits, riffles, bridges and squares a stack drawn on one canvas (WebGL2 strips, 2D canvas strips without WebGL2); `view: 'side'` tilts edge-on, riffles thumb-bent halves, bridges and tilts back (DOM strips drawn together at one depth per card; K839: the flat pile's top card sits at depth 0 at the start and the end, so it matches the real deck's size and does not snap). Options: `orientation` `'portrait' | 'landscape'` (default from the deck's shape), `cards` (defaults to `drops.length` when supplied, otherwise `RIFFLE_DECK_CARDS` 20), `durations` the four phases in ms at speed 1 (split or tilt in, riffle, bridge, square or tilt out; default `RIFFLE_PHASES_MS`, the study's `RIFFLE_STUDY_MS` 450/1350/750/450 scaled to `RIFFLE_MS` 2200 so `planDeal` still matches; `dealFrom` passes custom ones to `planDeal` as `riffleMs`), `topBack` the top view's back (`back` on `riffleTop`). A single image or `(ctx, w, h)` painter bakes once. A `(ctx, w, h, index)` painter bakes once per card: the mode is chosen by the painter's declared parameter count (`length >= 4`), so a painter whose fourth parameter has a default or is a rest parameter counts as shared; pass a list, or a plain four-parameter function, for one back per card. A list picks `list[index % list.length]` and passes the physical index to each painter. An omitted back or empty list uses `drawNeutralBack`. The side view takes `back(pile, rect)` for its back element (default a clone of the top card). Speed is a time factor (2 = twice as long). The deck is hidden meanwhile and restored after; one riffle per deck at a time; a deck with no size, speed 0 or reduced motion: none. `riffleFrames` (the v2 keyframes, STCC D-428) stays exported but nothing plays it.
  The side view paints each whole card by its height at the inner edge where the halves interleave, with the higher card index on top when heights tie.
- `drops?: readonly (0 | 1)[]` selects the half for each final card in both views, using the same index as `topBack`. Cards keep their order within each half and release on the usual seeded beats. For example, `[1, 0, 1, 1]` opens with index 1 on the left and index 3 on the right. A length that differs from an explicit `cards`, an entry other than 0 or 1, or an empty half raises a `RangeError`. `dealFrom` forwards the cut to each shuffled pile.
- `registerRiffle(verbs, { resolvePile?, back?, topBack?, view?, orientation?, cards?, drops?, durations?, shake? })` adds the
  `riffle` verb with the same per-card `topBack` options. The step's actor or zone id names the pile. By default it
  resolves via `[data-pile="<id>"]`. The riffle runs for the scaled step duration.
  With `natural: true` it uses the sum of `durations` (2200 ms by default), so give the step at least that much
  scaled time for the full riffle. Step end or skip restores the pile immediately.
  The player skips the verb at instant speed.
- Pass `shake: { degrees: 4, pixels: 3 }` for Imperium's smaller stack motion. A step may carry its own `shake` (`{ t, dur, actor, do: 'riffle', shake: {...} }`); the registration value is the default.
  It animates the pile's last child, or the pile itself when it has no children.
- None at speed 0, reduced motion or without Web Animations. `finishDeckMotions()` ends everything now; `finishOnInput()` does so on any press or key (call `finishDeckMotions` on undo and leaving the screen too).
- Not here: which cards move, the look, a market row slide. `market-row` keeps its own deal (`rowMotions`, same 520/90 timing): it is one flight from the deck element and needs no riffle or cycle; since K406 it turns its new cards over with `flipFrames`.
- Ported from STCC `8e6f55b` `dealing.ts`, from LordOfTheRings (BSD-3, `LICENSE-LordOfTheRings.txt`).

## Additional API

- `FlipOpts` configures the geometry and timing of the card flip.
- `vanish` fades the far face out at the end of the flip.

## Use it in 10 lines

```ts
import { cycleMove, flipFrames, planDeal, type Move } from '../kit/deck-motions/index'
import { dealFrom, finishOnInput } from '../kit/deck-motions/ui'

const moves: Move[] = [
  cycleMove('c9', 'p1.discard', 'p1.deck'),
  { id: 'c1', dir: 'out', pile: 'p1.deck', at: () => document.querySelector<HTMLElement>('[data-card-id=c1]'), faceDown: true },
]
console.log(planDeal(moves, { shuffled: ['p1.deck'] }).total)
finishOnInput()
void dealFrom(moves, { speed: 1, shuffled: ['p1.deck'], back: (pile) => Object.assign(document.createElement('div'), { className: `back ${pile}` }) }).done
const stop = new AbortController()
const fan = flipFrames({ x: 0, y: 0, sx: 1, sy: 1 }, { box: { from: { left: 0, top: 0, width: 80, height: 112 }, to: { left: 300, top: 40, width: 200, height: 280 } } })
console.log(fan.perspective)
void dealFrom([{ ...moves[1]!, from: { tilt: 9, scale: 0.9 }, turn: -3 }], { speed: 1, dealMs: 680, staggerMs: 190, liftCurve: (u) => 1 - Math.abs(2 * u - 1) }).done
void dealFrom(moves, { onCardStart: (index, id) => console.log('takes off', index, id), signal: stop.signal }).done
```

`onCardStart(index, id)` (K402): called when each card takes off, after its stagger delay at the speed in force (the plan's `delay`; `index` is its place in `moves`); under speed 0 or reduced motion every call fires at once, in order. `finishDeckMotions` fires the starts still waiting. `signal`: on abort the flight finishes at its end state and no further `onCardStart` is called.

```ts
import { createVerbs } from '../kit/motion-frame/player'
import { registerRiffle } from '../kit/deck-motions/ui'

const verbs = createVerbs()
registerRiffle(verbs)
```

```ts
import { drawNeutralBack, finishDeckMotions, riffle, shuffleDecks } from '../kit/deck-motions/ui'

const deck = document.querySelector<HTMLElement>('[data-pile="p1.deck"]')
const back = () => Object.assign(document.createElement('div'), { className: 'card-back' })
if (deck) {
  void riffle(deck, 1, { cards: 16, orientation: 'landscape', topBack: drawNeutralBack })
  finishDeckMotions()
  void riffle(deck, 1.5, { view: 'side', durations: [450, 1350, 750, 450], back })
}
void shuffleDecks(['p1.deck', 'p2.deck'], 0.5)
```
