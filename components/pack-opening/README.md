# pack-opening
A booster-pack presentation: a shelf pack that tilts with the pointer, an opening stage (tear, charge, burst, deal and flip reveal with more drama for higher tiers, ambient light motes), and a seeded weighted pack draw. Written new from a behaviour description; the game supplies art, colours, card faces, words and sound.

## Rules for agents

<!-- hooks: written by scripts/catalog.mjs from docs/catalog-notes.json; do not edit -->
**Hooks a game calls:**
- `PackOpening`: show the tear, charge, burst and card reveal stage with the player's speed, and hang sound on its cue callback
- `PackArt`: show the shelf pack that tilts with the pointer and opens on click
- `rollPack` + `packOdds`: draw a pack with weights per tier without repeating an owned item, using the game's seeded random source
<!-- /hooks -->

**What it does:** `PackArt` is the shelf pack. `PackOpening` is the stage: sealed pack with a cut hint, tear by drag (either direction), tap, the auto-tear button or Enter/Space, then charge (waits for `assetsReady`), burst, the card(s) face down, a click flips each. `index.ts` is node-safe: `rollPack`, `packOdds`, `packComplete`, `seededRng`, the opening reducer, the tear maths, `motesDraw`, and the exported defaults `OPENING_TIMES` and `PACK_DEFAULTS`.

**You must:**
1. Pass the player's `speed` (a `motion-frame` factor or `'instant'`): `PackArt` and `PackOpening` run it through `withReducedMotion` themselves. At `'instant'` (or 0) there is no sway, no motes, no sparks, no flash, no splash, every charge, burst, deal and flip takes 0 ms, the tear still needs one action, and the stage still reaches `revealed` with the footer. Where `matchMedia` is missing the kit reads reduced motion as off.
2. Put `<PackOpening>` inside the game's own dialog (`modal-dialog`); this part builds no dialog, no close button and no header.
3. Supply `art` (an image URL, or `{ render, mask }` with a mask image URL), the `aura` colours, `back()` and `face(item, tier)`. Every colour comes from your `--pack-*` variables (see `looks/pack.css`, opt-in) or from props (`aura`, `tierColours`, `moteColours`). Tiers are numbers `0`, `1`, `2` (low to top); a tier above 2 uses the top one's timing.
4. Hang sound and your own effects on `onCue(name, { tier, progress?, point? })`: `touch`, `tear`, `rip`, `burst`, `deal`, `charge`, `breakthrough` (the top tier's splash step), `flip`, `revealed`. Never time them yourself.
5. Draw with the game's seeded `rng` (an engine draw goes through the engine's `ctx.rng`, never `Math.random`): `rollPack(def, owned, rng)` returns `{ item, tier }[]`; `owned` is a `Set` of `` `${tier}:${item}` `` keys (`ownedKey(tier, item)`). An owned item is never drawn, nor one already drawn in the same pack; a tier with nothing left loses its weight; an empty array means nothing remains (pass it to `reward` for a footer-only stage).
6. Rarity marks are the game's: `PackDef` has no "rare" list. Show the odds with `packOdds` (probability per tier, 0 when nothing remains).
7. Pass `assetsReady` false while the reward art loads: charging waits for it. Give `onTear` (commit the opening there) and `onRevealed` (fires once).
8. With more than one `reward` card the stage deals them with a stagger into a wrapping row, each flips on click, and a "reveal all" button flips the rest in sequence with the top tier last (this is an extension of the single-card reveal).

**Common mistakes:**
- Creating your own timers for sound or effects: use `onCue`.
- Importing `ui.tsx` in node (it is browser only; `index.ts` is node-safe).
- Putting a colour in a fallback: set the `--pack-*` variables instead.

## Use it in 10 lines
```tsx
import { PackOpening, PackArt } from '../kit/pack-opening/ui'
import { rollPack, seededRng, type PackDef } from '../kit/pack-opening/index'

const def: PackDef = { id: 'p1', pool: ['a', 'b', 'c'], tiers: [{ weight: 75 }, { weight: 20 }, { weight: 5 }] }
const reward = rollPack(def, new Set(), seededRng(42))
export const Shelf = ({ open }: { open: () => void }) => <PackArt art="/pack.png" aura={['#58f', '#f58']} label="Open pack" speed={1} onOpen={open} />
export const Stage = () => <PackOpening art="/pack.png" reward={reward} speed={1} back={() => <i>back</i>} face={(item) => <b>{item}</b>}
  onCue={(name, { tier }) => { void name; void tier }} footer={<button>Done</button>} />
```

## Additional API
- `OPENING_TIMES` (ms at speed 1: `rip` 680, `charge` 780, `burst` 680, `deal` 720, `dealStagger`, `revealStagger`, and per tier `charge`, `flip`, `turns`, `lift`, `flash`, `rings`, `sparks`, `splashAt`) and `PACK_DEFAULTS` (shelf tilt and easing, sway, tear travel share and clamps, complete and release thresholds, tap and lock distances, mote counts, alpha, radius, rise and fps, burst spark count) are the kit defaults; `openingTimes(tier, speed)` scales them and gives 0 for every duration at `'instant'` or 0.
- The reducer: `openingStart(ready)`, `openingStep(state, action)` with `tear`, `charged`, `ready`, `burstEnd`, `done`; phases `sealed` then `charging` then `burst` then `cards` then `revealed`, never skipped, and `charging` leaves only when both the charge time has passed and the art is ready.
- Tear: `tearProgress(dx, arenaWidth)` (horizontal travel over 42% of the arena clamped to 120 to 240 px), `tearComplete(p)` (at 0.94 on move), `tearRelease(p, tap)` (`complete` at 0.5 or more, `rip` for a tap, else `reset`); cancel resets.
- `motesDraw({ count?, colours: [a, b], speed?, seed? })` returns the draw for `createAmbience`; 22 motes in a box under 720 px wide, else 42 (the box's width, not the window's); nothing is drawn at `'instant'`. Pass `moteColours` to `PackOpening` and it hosts the layer for you.
- `PackOpening` takes `tearAt` (the perforation as a fraction of the pack's height, default 0.125), `splash(tier)` (click to skip the top tier's charge), `tierColours` (`'r,g,b'` per tier for the sparks; without, the particle kit's own colour), `labels` (English defaults for the hint, buttons and status).
- Sparks at burst and flip are drawn with `effect-library` `particles` on an ambience layer over the stage; at most 70 are alive.
- `data-part` hooks: `pack-art`, `pack-stage`, `arena`, `pack`, `guide`, `meter`, `cards`, `card` (`data-step`, `data-tier`), `back`, `front`, `footer`, `splash`, `flash`, `ring`.
