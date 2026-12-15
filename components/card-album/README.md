# card-album
A collection album: card pockets laid out on pages as a book (two pages wide, one on a phone) with a two-faced leaf page turn, ArrowLeft/ArrowRight and swipe, page numbers, dog-ears, an optional cover that opens, and the pure paging helpers. The faces, words and colours are the game's. Needs `motion-frame`; `index.ts` loads in node, `ui.tsx` adds React.

## Rules for agents

<!-- hooks: written by scripts/catalog.mjs from docs/catalog-notes.json; do not edit -->
**Hooks a game calls:**
- `CardAlbum` + `filterItems`: show owned cards in a book with page turns, pass the player's speed and the filtered items
- `spreadCount` + `pageOf` + `stackEdges`: page count, page numbers and edge thickness for a game's own layout
<!-- /hooks -->

**What it does:** Lays the game's (already filtered) items in pockets, four to a page; draws the page turn itself and reports it. It has no filter, search, tabs, detail panel or zoom: those are the game's (use `card-zoom` / `modal-dialog` for a zoom).

**You must:**
1. Pass the player's `speed` (a duration factor or `'instant'`); reduced motion is applied through motion-frame's `withReducedMotion` / `prefersReducedMotion`, read when each turn or cover opening starts. At `'instant'` there is no leaf, no cover rotation and no hover lift: the page changes at once.
2. Supply `slot(item)` (a filled pocket's face: an owned card, or a silhouette: the game decides), `labels` (`prev`, `next`, `page` with `{n}`, `open`: no word is built in) and the filtered `items`; `filterItems(items, query, textOf, predicate?)` helps.
3. A page change inside a motion beat is `effect-library` `page-turn`, not this: this leaf is the album's own.
4. `page` is a zero-based spread index; with `page` + `onPage` it is controlled (set it straight from `onPage`: the album draws a turn from its own from/to state, so the new spread never shows before the leaf lands). `onPage` fires at the start of the turn; `onTurn(dir)` is the sound hook.
5. Style with `data-part` hooks (album, viewport, spread, pages, page, page-number, grid, pocket, edge, spine, dog-ear, bar, leaf, cover); import `kit/card-album/looks/album.css` and set the `--album-*` variables (`paper`/`page`, `ink`, `select`, `empty`, `empty-line`, `edge`, `edge-stripe`, `spine`, `spine-edge`, `ring`, `ear`, `shade`, `cover`, `page-shade`); it has no colour of its own.
6. Read the defaults from `ALBUM_DEFAULTS` (per page, two-page width, turn and cover time, cover angle, swipe threshold, stack edges).

**Common mistakes:**
- Putting the filtered list in `slot` instead of `items`: the page count follows `items`.
- Expecting a left dog-ear, a bar or arrow keys with one spread: there are none. Keys go to the window only while the album is open and focus is not in a text field.
- Expecting a pocket to be focusable when empty: empty pockets are decorative. During a turn the pockets are plain copies.

## Use it in 10 lines
```ts
import { createElement } from 'react'
import { CardAlbum } from '../kit/card-album/ui'
import { filterItems, swipeTurn } from '../kit/card-album/index'

const cards = ['Ace', 'King', 'Queen', 'Jack', 'Ten']
export const shown = filterItems(cards, 'a', (c) => c)
export const edge = swipeTurn(-60)
export const album = createElement(CardAlbum<string>, { items: shown, slot: (c) => c, speed: 1,
  labels: { prev: 'Back', next: 'Forward', page: 'Page {n}', open: 'Open' }, onSelect: (c) => void c })
```

## API
- `index.ts`: `ALBUM_DEFAULTS`; `spreadCount(n, perPage, twoPage)` (at least 1); `spreadOfItem(index, perPage, twoPage)`; `pageOf(spread, twoPage, right?)` (`2n+1`/`2n+2`, or `n+1`); `clampSpread(spread, count)`; `stackEdges(spread, count)` (3 px plus 3 px per page behind, at most 14); `swipeTurn(dx, min = 48)`; `filterItems`; `turnStep(state, dir, count, instant?)` / `turnEnd(state)`: idle, then `turning(dir, from, to)`, then idle; a turn during a turn snaps the old one and starts from the page it landed on; out of range does nothing; instant has no `turning`.
- `<CardAlbum items slot labels perPage? twoPageMin? page? onPage? onSelect? selected? empty? speed? onTurn? cover? closed? onOpen?>`: a `selected` item set from outside jumps to its spread with no turn; when `items` change the page is clamped. `cover` with `closed` and `onOpen`: the cover rotates open about its left edge (a second open during that time is ignored; Enter and Space open it); closing swaps at once.
- The leaf is two-faced: for next the right page lifts over the spine, its front the old right page, its back the new left page; beneath, the left half shows the old left page and the right half the new right page. Prev mirrors it. One page wide: the leaf shows the old page and lifts off the new one (no back).
