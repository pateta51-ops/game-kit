# glossary

Links glossary terms and icon codes to a lookup, shows a searchable glossary page, and checks glossary coverage. The game passes its entries as data and keeps its words, routes and look. Needs `anchored-prompt`, `phone-mode`, `state-machines` and the packages `react` and `zustand`. `index.ts` draws nothing and loads in node. `ui.ts` holds the React parts.

## Rules for agents

**What it does:** Links every glossary term and icon code in a game's texts to a lookup, and checks that the glossary covers what the game shows.

**You must:**
1. Install `react` and `zustand`. The component uses `phone-mode` for the sheet and `anchored-prompt` for opt-in placement. `GlossaryText` loads `glossary.css`.
2. Pass your entries as data to `<GlossaryProvider entries icon? renderIcon?>` and mount `<LookupHost>` once inside it.
3. Draw text with `<GlossaryText text>`; a link inside a button is `hold` (right-click or long press), elsewhere `click`.
4. Pass `closeOn` (your route) to `LookupHost` so the lookup closes on navigation; `hideRules` keeps rule ids out of the DOM.
5. Add a script that calls `runGlossaryCheck({ entries, texts, ... })` to the check chain; it exits 1 on findings.
6. Run `node kit/glossary/printed.ts --entries ... --source ...` in the check chain so summaries match the printed text.
7. Set `--glo-*` variables for the look.
8. To link card names (K843), pass the cards named in that line to `GlossaryText` and set `onCard(id, anchor, el)` on `GlossaryProvider` to open the game's card view.

**Optional screen**

9. For a full-page glossary (K845), put `GlossaryScreen` inside the provider and the game's screen frame. Pass the kinds in display order and, for a rules or lookup link, pass the entry id from the route as `initial`.

**Optional (off by default):** to link only a term's first occurrence, pass `once` to one `GlossaryText`, or draw a block's lines with `GlossaryOnce lines`; for lines you match yourself, pass each line's `matchText` segments through `firstTermOccurrences(segments, seen)` and carry `seen` to the next line. The lookup's own text: `LookupHost once` (or `EntryBody once`) links each entry only at its first occurrence across the summary and body, and never links the entry's own term (icon links stay). `card-zoom` and `rules-screen` link every occurrence.
10. (K820) Use `GlossaryText once` for a single line or `GlossaryOnce` for an ordered block when only the first occurrence of each term should link.
11. (K822, K824) Use `LookupHost once` to share the first-occurrence tracking across the entry summary and body. `EntryBody once` skips the current entry ID. Supply `skip` to `GlossaryOnce` to keep specified entry IDs as plain text.
12. (K857) Give `LookupHost prefer` vertical sides and return the current control rectangles from `avoid` when a lookup needs room above or below the word. Use `onPlaced` to draw a connector from the final rectangle. When two sides produce exactly the same rectangle, placement reports the first side in preference order. Measuring and moving `.kit-glo-pop` yourself can leave the reported side and rectangle out of sync with the popover.
13. (K858) Pass `renderExtra` to add related links or other content to an entry body. Use `GlossaryLink` with an id from the provider so the term follows within the open lookup or full glossary screen. A portal into the private `.kit-glo-body` relies on the lookup's DOM timing and can miss the initial placement or sheet focus.

**Common mistakes:**
- Showing rule ids on screen: use `hideRules`.
- `coverage: true` in `buildIndex` links every name, including `searchAliases` and `plain` entries' names; leave it for the coverage check.
- Expecting a `plain` entry to link in lower case: it links only its names in capitals.


## Matcher (`match.ts`)

- `GlossaryEntry`: `id`, `term`, `aliases?`, `kind?`, `icon?`, `tokens?`, `searchAliases?`, `plain?`, `summary`, `body?` (blank-line paragraphs), `rules?`, `see?`.
- `buildIndex(entries, { coverage?, icon? })`; `matchText(index, text)` gives text, term and icon segments; `linkedIds`, `coveredChars`, `iconEntry`. Longest name first, word boundaries, endings (s, es, d, ed, ing, doubled consonant), names in capitals only as written. Icons are `{code}` or `[[code]]` (or the game's `icon` regex); in an entry's `icon`/`tokens`, `*` is any value and `#` a number.
- `firstTermOccurrences(segments, seen?)` returns filtered segments and a new seen set for the next line. It tracks terms by entry id and leaves icons and both inputs intact.
- Linking index (default): `searchAliases` never link, a `plain` entry links only its names in capitals. `coverage: true` keeps every name.
- `glossaryProblems(entries)`, `searchEntries(entries, query)`, `paragraphs(body)`, `isPrinted`, `nameKey`.

## Check (`check.ts`)

The game's script reads its text sources (printed fields, describe output) and calls `runGlossaryCheck({ entries, texts: [{ where, text, generated? }], iconCodes?, required?, vocab?, headings?, ruleIds?, nothingToLink?, icon? }, { out?, err?, quiet? })`: exit code 0 or 1. Findings: SCHEMA, RULE, ICON (a code of the set or in a text with no entry), REQUIRED (a name that is not one whole entry), HEADING (capitals outside a link), VOCAB (a game word with no entry in the coverage index), LANGUAGE (a generated text that links nothing). `checkGlossary` returns them.

Printed words (`printed.ts`, node only, not in `index.ts`): `node kit/glossary/printed.ts --entries content/glossary.json --source <file or folder> [--source ...] [--icon <regex>] [--strip <regex>]... [--letters <class, default a-z0-9>] [--exempt <field>=<value>]...` in the game's check chain: exit 1 with a `PRINTED` line for each summary or body paragraph that is not in the source documents, icons (default `{code}`, `{code:value}`), case and punctuation aside. `--strip` removes markup from the sources; `--exempt source=arbiter` skips explanations. `printedFindings({ entries, sources, icon?, strip?, letters?, exempt? })` returns the lines.

## UI (`ui.ts`)

- `<GlossaryProvider entries icon? renderIcon? onCard?>`: `renderIcon(code, entry | undefined)` draws an icon; without it the entry's term (or the code) stands in. `useGlossary()`.
- `<GlossaryText text onTerm? mode? once? cards? onCard?>`: `mode` default `auto`: a glossary link inside a control (closest `button`, `[role=button]`, `label` or `[data-glossary-hold]`) is `hold`, elsewhere `click`; force either. `click` opens on a press; `hold` opens on right-click or a long press (`HOLD_MS`), a tap presses the control. `<GlossaryLink id>`.
- `cards?: readonly CardName[]` takes `{ name, id }` pairs. Every occurrence matches exactly as written. Whole words only, never inside icon markup; cards sharing a name are linked in the order given. At the same position the longest card name wins, and a card name inside a glossary term takes precedence. Click, Enter or Space calls `onCard(id, anchor, el)` with the id as given (opaque, e.g. a hidden face's ref), the link's viewport rectangle and the link element. A line's callback overrides the provider's. With neither callback the card name is plain text. A card link always opens on a press (no `hold` mode), so keep `cards` for text that is not inside a control.
- With `once`, the first word form per entry links and subsequent forms render as plain text. Icon links stay active.
- `<GlossaryOnce lines renderLine? skip? onTerm? mode? cards? onCard?>` (`skip`: entry ids never linked) links first occurrences across the ordered array of texts. Card names use the same matching and callbacks as `GlossaryText`. Each line renders in a `div` by default. Use `renderLine(content, index)` to wrap each line in document order. Computing the matches from the full array keeps links stable when a line renders independently.
- `<LookupHost once? closeOn? phone? words? kindTitle? ruleHref? glossaryHref? slideMs? hideRules? frame? prefer? avoid? onPlaced? renderExtra?>`: mounted once inside the provider. A popover placed by `lookupPosition`, or phone-mode's `Sheet` when `phone` (default: phone-mode's layout). Links inside follow, Back returns, Escape, Close or a press outside close. `hideRules` leaves rule ids out of the DOM (also on `EntryBody`). `frame` is a component `({icon, name, children})` that replaces the popover's head and wraps its body and buttons (desktop popover only; `icon` is the entry's `icon` through `renderIcon`). `closeOn`: the lookup also closes when this value changes (the game passes its route or path) and on `popstate` / `hashchange` (no router dependency). Store: `useLookup` (also exported from `ui.ts`), `openEntry`.
- `prefer?: readonly LookupSide[]` defaults to `['right', 'left']`. `LookupSide` is `'right' | 'left' | 'below' | 'above'`. Include `below` or `above` to use [`anchorAt`](../anchored-prompt/README.md). It tries the preferred sides first, then above, below, right and left, inside the viewport margin and clear of the link and every rectangle from `avoid?: () => readonly LookupAnchor[]` (default empty). It reads `avoid` at placement. If none fit, the usual horizontal placement uses the horizontal entries of `prefer` (right then left if only vertical sides were given). It takes a clear horizontal side if any fit, then an obstructed horizontal side if one fits, then centers horizontally.
- `onPlaced?: (placement: LookupPlacement) => void` is unset by default. After placing the desktop popover it receives `{ side, rect }`. `rect: LookupAnchor` is the popover's measured `{ left, top, right, bottom }` in viewport CSS pixels. `side: LookupSide | 'fallback'` gives the chosen side or `'fallback'` for the horizontally centered placement. The same value appears on `data-side` when `prefer` includes a vertical side or `onPlaced` is set. To draw a connector, pair `rect` with `useLookup((s) => s.anchor)` and show it while `useLookup((s) => s.trail.length)` is positive and the desktop popover is active.
- `<GlossaryScreen kinds initial? className? speed? once? cards? onCard? renderExtra? words?>` reads the provider's index and icon renderer. Pass ordered `kinds` as `{ id, title }[]`. Unlisted named kinds follow in entry order under their ids. Entries without a kind appear last under Other. Search matches every query word as a case-insensitive substring across the term, aliases (including `searchAliases`), summary and body. One entry opens in place through `EntryBody` with rule ids hidden. Following a term clears the search. Back or Escape anywhere in the screen restores the previous entry, search and toggle focus. With no history, Escape inside the open row closes it, and Escape in the search field uses the browser's default behavior (which may clear the search). A valid `initial` opens and focuses the entry on mount or when the id changes. The screen scrolls the focused toggle to the top of the view where possible so as much of the definition as fits is visible. A game can supply it from an AppFrame route's `parts[0]` and use the same URL in `LookupHost glossaryHref`. `speed={0}` (default) scrolls without motion; positive values opt into smooth scrolling when reduced motion is off. `words` overrides `search`, `hint`, `other`, `none`, `count(shown, total)` and `back`.
- `EntryBody` accepts `cards` and `onCard` as in `GlossaryText`. `GlossaryScreen` passes them to it, including with `once`. With no callback on the screen or provider, the card names remain plain text.
- `EntryBody`, `LookupHost` and `GlossaryScreen` accept `renderExtra?: RenderExtra | undefined`, where `RenderExtra = (entry: GlossaryEntry) => ReactNode` is exported from `ui.ts`. The default is `undefined`. The result goes after the entry's text, rules and “See also” inside the popover, phone sheet or expanded screen row. Return `null` for entries with no extra content. Term links in the result use the body's `onTerm` when supplied, including `GlossaryScreen`'s in-page navigation and Back. A link's own `onTerm` takes precedence.

## Look

`glossary.css` (loaded by `GlossaryText.tsx`) sets neutral values at zero specificity: with the value type each takes: `--glo-link` (colour), `--glo-link-line` (`text-decoration` shorthand), `--glo-focus` (colour), `--glo-icon-size` (length), `--glo-z` (number), `--glo-scrim` (colour), `--glo-pop-width` (length), `--glo-pop-pad` (length, one to four), `--glo-pop-bg` (colour), `--glo-pop-text` (colour), `--glo-pop-border` (`border` shorthand), `--glo-pop-radius` (length), `--glo-pop-shadow` (`box-shadow` shorthand), `--glo-font` (`font` shorthand), `--glo-kind` (colour), `--glo-kind-font` (`font` shorthand), `--glo-kind-opacity` (number), `--glo-head-font` (`font` shorthand), `--glo-meta-opacity` (number), `--glo-btn-h` (length), `--glo-btn-border` (`border` shorthand), `--glo-btn-radius` (length), `--glo-btn-bg` (colour), `--glo-btn-text` (colour), `--glo-btn-primary-bg` (colour), `--glo-btn-primary-text` (colour). The sheet takes phone-mode's `--pm-*`. Classes: `kit-glo-link`, `-link--hold`, `-icon`, `-scrim`, `-pop`, `-sheet`, `-head`, `-kind`, `-term`, `-body`, `-summary`, `-para`, `-rules`, `-rule`, `-see`, `-foot`, `-btn`, `-btn--primary`.

The screen supplies no page styles. Style `kit-glo-screen` (plus `className`) and the `kit-glo-screen-` parts `search`, `group`, `list`, `entry`, `toggle`, `icon`, `body` and `back`. Use the glossary link variables for the entry text. The game supplies the page heading and navigation, for example with `ScreenFrame`. See the [demo](../../gallery/glossary.html) through Vite.

Tests: `glossary.test.ts`, `printed.test.ts` (node), `ui.test.tsx`, `GlossaryScreen.test.tsx` (jsdom), `GlossaryScreen.e2e.test.ts` (Chromium), `LookupHost.e2e.test.ts` (Chromium and WebKit).

## Additional API

- `GlossaryIndex` indexes entries by ID, label prefix and exact icon code.
- `OnCard` receives the card ID, anchor and element when glossary text invokes a card link.
- `OnTerm` receives the glossary entry ID and anchor element for a term link.
- `besideAnchor(anchor, size, screen, gap = 12, { prefer?, avoid? } = {})` returns `{ left, top }`. `size` and `screen` have `width` and `height` in CSS pixels, and `avoid` is a `readonly LookupAnchor[]`. `lookupPosition` takes the same inputs and includes `side` in its result.

## Use it in 10 lines

```ts
import { buildIndex, matchText } from '../kit/glossary/index'

const index = buildIndex([{ id: 'g1', term: 'Shield', summary: 'Blocks one hit.' }])
console.log(matchText(index, 'Gain a Shield.')) // text segments, the term linked to its entry
```

```tsx
import { anchorOf } from '../kit/glossary/index'
import { GlossaryLink, GlossaryProvider, GlossaryScreen, LookupHost, type LookupPlacement, type RenderExtra } from '../kit/glossary/ui'

const entries = [
  { id: 'marker', term: 'Marker', kind: 'piece', summary: 'A wooden counter.' },
  { id: 'reserve', term: 'Reserve', kind: 'piece', summary: 'Holds unused counters.' },
]
const renderExtra: RenderExtra = (entry) => entry.id === 'marker' ? <GlossaryLink id="reserve">Reserve</GlossaryLink> : null
const kinds = [{ id: 'piece', title: 'Pieces' }]
export const GlossaryPage = ({ initial }: { initial?: string }) => (
  <GlossaryProvider entries={entries}>
    <h1>Glossary</h1>
    <GlossaryScreen kinds={kinds} initial={initial} renderExtra={renderExtra} />
  </GlossaryProvider>
)

// Mount inside a GlossaryProvider with the entries above.
export const BoardLookup = ({ keyElement, draw }: { keyElement: HTMLElement; draw: (placement: LookupPlacement) => void }) => (
  <LookupHost prefer={['right', 'below', 'above', 'left']}
    avoid={() => [anchorOf(keyElement)]} onPlaced={draw} renderExtra={renderExtra} />
)
```
