A character select screen before a game: roster by set, hero, deck browser, track slot, opponent strip, modes, folded options and Begin; the game supplies the data, slots and look.

## Rules for agents

**What it does:** A pre-game character select screen: roster, hero, deck browser, opponent strip, modes, folded options and Begin. The game supplies data, slots and look.

**You must:**
1. Import `CharacterSelect` from `ui` and `looks/layout.css`; set the `--cs-*` variables for colours and fonts (neutral defaults otherwise).
2. Pass `roster` (each `Character` with a `set` listed in `sets`), and `opponents` unless every mode has `opponents: false`.
3. Pass `icons` for every `[name]` icon used in summaries; only names in `icons` are drawn as icons.
4. Build the new game from `onBegin(choice)` (`mode`, `pick`, `opponent`, `options`); options of fields hidden in the chosen mode are already dropped.
5. Return reasons from `problems(choice)` to disable Begin; use `canPick` / `canOppose` for roster and opponent rules (the default only stops a character opposing itself).
6. To use your own controls, return your part from `slots.control(kind, props)` (null keeps the built-in) and wire `onClick`/`onChange` from `props`. `slots.begin` wins over `control("begin")`.
7. With `slots.renderText` the game draws its own text links; set `phone` for the phone layout.
8. (K863) Set these variables on `[data-part="character-select"]` or an ancestor. An unlayered game rule setting the same property wins over a layered kit rule. The phone set display and entry track and height rules are unlayered, so competing unlayered rules follow specificity and source order. To migrate an override, set the variable to its value and remove the old property declaration, including any `!important`. For a full-front portrait, give the entry and portrait automatic height and set a ratio matching the art. A ratio alone leaves the default fixed entry height.
   - `--cs-roster-set-display` (CSS `display`) defaults to block flow in the wide layout and `flex` on phones. Use `grid` with `--cs-roster-set-columns` (CSS grid tracks, default `none`) to put entries in the same row.
   - `--cs-roster-label-column` (CSS `grid-column`, default `auto`). Set `1 / -1` to span the columns with a set label in wide mode. The phone layout hides set labels.
   - `--cs-entry-columns` (CSS grid tracks) defaults to `calc(var(--cs-u) * 5.6) 1fr` in the wide layout and `11vw 1fr` on phones. Use one track to stack the portrait above the text.
   - `--cs-entry-height` (CSS `height`) defaults to `calc(var(--cs-u) * 4.25)` in the wide layout and `13vw` on phones. `--cs-entry-portrait-height` (CSS `height`) defaults to `100%`.
   - `--cs-entry-portrait-ratio` (CSS `aspect-ratio`, default `auto`) sizes roster portraits. `--cs-card-max-width` (CSS `max-width`, default `none`) caps each card in the deck browser.

**Common mistakes:**
- Expecting `renderText` to keep the kit links: it replaces `RichText` wholesale.
- Drawing the sub-picker, track, field or options bodies expecting the kit to wire their buttons: the game draws those itself.


## Use it in 10 lines

```tsx
import { CharacterSelect, type Character } from "../kit/character-select/ui";
import "../kit/character-select/looks/layout.css";

const roster: Character[] = [
  { id: "ada", name: "Ada Quill", set: "core", stat: 2, summary: "Gains [coin] from every <FRIEND>." },
  { id: "bram", name: "Bram Holt", set: "core", stat: 5 },
];

export const Select = () => (
  <CharacterSelect roster={roster} sets={[{ id: "core", label: "Core box" }]} opponents={roster} onBegin={(c) => console.log(c)} />
);
```

```css
[data-part="character-select"][data-layout="wide"] {
  --cs-roster-set-display: grid;
  --cs-roster-set-columns: repeat(2, minmax(0, 1fr));
  --cs-roster-label-column: 1 / -1;
  --cs-entry-columns: minmax(0, 1fr);
  --cs-entry-height: auto;
  --cs-entry-portrait-height: auto;
  --cs-entry-portrait-ratio: 4 / 3;
  --cs-card-max-width: 7rem;
}
```

## Data

- `roster`: `Character` (`id`, `name`, `short`, `set`, `stat` 0..`statMax` for the meter, `statLine`, `meta`, `summary`, `full`, `links`, `portrait`, `deck`). Give it in the order to show; `sortRoster(list, sets)` orders by set, then stat. The roster groups by `sets` (`{ id, label }`).
- `opponents`: `Opponent` (`id`, `name`, `statLine`, `meta`, `summary`, `full`, `portrait`). By default the character picked cannot be its own opponent; `canOppose(id, choice)` replaces that rule (`{ ok, why }`, `why` is the tooltip). `canPick(id)` does the same for the roster.
- `modes`: tabs (`id`, `label`, `line` beside the options toggle; `opponents: false` replaces the strip with `note`). One mode shows no tabs.
- `fields`: the folded "Game options" (`select` with `choices` and a `disabled` reason, `text`, `check`; `modes` limits a field to some modes). `initial` sets the first `mode`, `pick`, `opponent` and `options`.
- `onBegin(choice)` gets `{ mode, pick, opponent, options }` (no opponent in a mode without one; options of fields hidden in the mode are dropped). The game builds its own new-game options from it. `onChange` reports every change; `problems(choice)` returns reasons that disable Begin and show beside it.

## Text, cards and portraits

- `summary` and `full` take `[name]` icons (only names in `icons`), `<NAME>` chips and the phrases of `links` (each linked once, the longest first; a link is a button with `data-card`, reported to `onCard`). `renderGlyph(piece)` draws an icon or chip; `pieces(text, icons, links)` is the parser. The full text opens on hover or on the "Full text" button (tap).
- `deck`: `{ id, name, kind }`. Tabs: All, then each kind in `kindOrder` (others after) with counts, labelled by `kindLabel`; search by name; pages of `perPage` (default 5, phone 3). `renderCard(card)` draws a card; a card click goes to `onCard`.
- `portrait`: `{ src, focus }` covers the box with the image at the focus point; add `crop: { width, ratio, bottom, top, faceAt }` to cut a region (a card's art box) out of a larger image fitted to the box's real aspect (`portraitCrop`).

## Controls, text and Begin slots

- `ControlSlot` is the optional `(kind, props) => ReactNode` callback type for `slots.control`.

`slots.control(kind, props)` is called for every interactive element the screen draws; return your own part, or null/undefined to keep the built-in (defaults render exactly as without it). `props` is `ControlProps`: `children` (the built-in content to reuse), `onClick`, `disabled`, `on`, `expanded`, `title`, `label` (aria label), `id`, `value`, `onChange(v)`, `placeholder`, `choices`. Fields not listed for a kind are undefined.

| kind | element | props used |
| --- | --- | --- |
| `mode` | mode tab | `id` (mode id), `children` (label), `on`, `onClick` |
| `options-toggle` | Game options fold toggle | `children`, `expanded`, `on`, `onClick` |
| `field-check` | option checkbox | `id`, `label`, `value` (boolean), `onChange` |
| `field-select` | option select | `id`, `label`, `value`, `onChange`, `choices` (`value`, `label`, `disabled` reason) |
| `field-text` | option text input | `id`, `label`, `value`, `onChange` |
| `entry` | roster entry | `id` (character id), `children`, `on`, `disabled`, `title`, `onClick` |
| `deck-tab` | deck kind tab (`ALL` or a kind) | `id` (kind), `children`, `on`, `onClick` |
| `search` | deck search box | `value`, `onChange`, `placeholder`, `label` |
| `prev`, `next` | deck paging arrows | `children`, `label`, `disabled`, `onClick` |
| `card` | deck card button | `id` (card id), `children`, `title`, `onClick` |
| `more` | full-text toggle | `children`, `expanded`, `on`, `onClick` |
| `link` | linked phrase in a text | `id` (card id), `children`, `onClick` |
| `opponent-pick` | opponent strip entry | `id`, `children`, `on`, `disabled`, `title`, `onClick` |
| `begin` | Begin | `children`, `disabled`, `onClick` |

The `sub` slot (Day/Night style sub-pickers) and `track`, `field` and `options` bodies are the game's own markup: the game draws their buttons itself. `slots.renderText(text, links)` renders summary and detail text itself (return null to keep `RichText`, with its icons, chips and links; a game that renders text itself draws its own links). `slots.begin({ choice, disabled, problems, label }, onBegin)` replaces the primary Begin and wins over `control('begin')`; null keeps the built-in.

## Slots and words

`slots`: `frame(screen)` wraps the screen, `header` sits above the mode tabs, `plate(c, where)` replaces the name plate in `roster`, `hero` or `opponent`, `track(c, choice)` is the game's own panel under the deck (a board, a ladder), `sub(c, choice)` a sub-picker in the hero (a board side). `field(f, value, set)` renders one option field instead of the native control (return null to keep the native one); `options(choice, set(id, value))` replaces the whole folded body. `words` replaces the labels (roster title, deck heading, search, tabs, pager, opponent heading, options, Begin, full-text toggle). `phone` sets `data-layout="phone"`.

## Look

Import `looks/layout.css`. Every part has a `data-part`; the screen is `[data-part="character-select"]` with `data-layout` and `data-mode`. Colours and fonts are variables with neutral defaults: `--cs-bg`, `--cs-panel`, `--cs-edge`, `--cs-text`, `--cs-muted`, `--cs-accent`, `--cs-on`, `--cs-begin-bg`, `--cs-begin-text`, `--cs-font`, `--cs-label-font`, `--cs-radius`; sizes `--cs-u` (the unit, a share of the viewport), `--cs-gap`, `--cs-roster-w`, `--cs-hero-w`, `--cs-bottom-h`, `--cs-card-ratio`. Wide: header across, roster left, hero, deck and track right, opponents and Begin along the bottom. Phone: one column, a horizontal roster strip, Begin pinned to the bottom.

Demo: `demo/` (a made-up game); `demo/shots.mjs` makes the contact sheets `demo/sheet-4k.png` and `demo/sheet-phone.png`.
