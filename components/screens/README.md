Unstyled, data-driven main menu and new-game set-up form, with a pure default and validate model, plus reusable frames for non-table screens.

## Rules for agents

<!-- hooks: written by scripts/catalog.mjs from docs/catalog-notes.json; do not edit -->
**Hooks a game calls:**
- `MainMenu`: the main menu
- `SetupForm` + `defaultSetup` + `validateSetup` + `fitSetup` + `setupLocks`: the new game set-up form, its check, and fields a scenario fixes or narrows
- `ScreenFrame`: frame for settings, saves and rules screens
- `createThemeStore` + `ThemeToggle`: light and dark theme switch
- `Footer` + `disclaimer`: the footer line
<!-- /hooks -->

**What it does:** An unstyled main menu and new-game set-up form with a pure default and validate model, plus a frame, footer and theme toggle for non-table screens.

**You must:**
1. Import the model from `../kit/screens/index` (loads in Node) and the React parts from `../kit/screens/ui`; install `react`.
2. Pass every word in (`words`, entry and field labels); English defaults exist, nothing else is drawn. The menu and form are unstyled by default.
3. Start from `defaultSetup(spec)` and check with `validateSetup(spec, setup)`, which returns the failing field names (`seats`, `seat-kind`, `scenario`, `difficulty` or an extra key). `SetupForm` calls `onStart` only when the setup is valid.
4. Leave `SetupSpec.seats` out for a solo game; `setup.seats` is then `[]`.
5. For a Start button outside the form, pass `submit={false}` and `id`, and use `<button type="submit" form={id}>`.
6. Use `ScreenFrame` for settings, saves, rules and similar screens; pass `bodyAs="div"` when the screen sits inside the game's own `<main>`; import `looks/frame.css` only for its layout variables.
7. Create one theme store at app start with a game-specific storage key (`createThemeStore('mygame.theme')`); `store.destroy()` removes its OS listener.
8. Pass footer text, toggle labels and the back action from the game (`disclaimer(...)` gives neutral English); the back action has no default.

9. (K808) For a set-up field a chosen scenario fixes or narrows, give `SetupSpec.locks(setup)` returning `SetupLock[]` (`{ field, value?, among?, reason }`: `value` fixes the field, `among` narrows it to a list). The game computes them from its own rules and passes the reason words in. `setupLocks(spec, setup)` returns them (`[]` without `locks`); a lock on `seats`, on a select-many (`many`) key, or with an empty `among` is ignored (lock scenario, difficulty and extra fields only; a lock on a `many` key also calls `console.warn` once per field). A `value` lock wins over an `among` lock on the same field: an `among` that excludes the fixed value is ignored, with a `console.warn` naming the field. `fitSetup(spec, setup)` gives a fixed field its value; a narrowed field keeps its value when on the list, else takes the first; it repeats (at most 8 passes) until nothing changes, so a lock may depend on another field, but locks that never settle stop at the cap. `validateSetup` also returns the key of a field that breaks a lock. `SetupForm` runs every change through `fitSetup` (controlled or not; a controlled `value` that breaks a lock is shown fitted and `onChange` gets the fitted setup once, in an effect), shows a fixed field as text with its reason in `data-lock="<field>"`, and offers only the `among` options of a narrowed one. A game drawing a field with `renderField` reads `setupLocks` itself (the field's options passed to it are already narrowed; a fixed field gets only its fixed option). Call `fitSetup` on a setup you build yourself (first game, saved choice).
10. (K863) Import `looks/menu-setup.css` for menu and setup sizing. Set these variables on the corresponding `data-part` root or an ancestor instead of overriding the kit's classes or children. Remove existing overrides of the same properties so the variables can take effect. The optional stylesheet applies a property only when its variable is set.
    - `--scr-setup-column-width` (CSS `width`) sizes the setup column only when `[data-part="setup"]` generates a form box. Default is the existing form width (normally `auto`). With `display: contents` on the form, the variable has no effect. Size the setup track on the caller's outer grid, for example `.setup-layout { grid-template-columns: 18rem minmax(0, 1fr); }` when setup is the first track.
    - `--scr-menu-button-padding` (CSS `padding` shorthand) sizes the entry buttons of `[data-part="menu"]`. Default is the existing game or browser button padding. Use the wrapped menu for this variable. With `bare`, the game places and styles each button.
11. Bind button hover, press, flash and click sound with [button-feedback](../button-feedback/README.md) (`bindPressFeedback`, a game test as in button-feedback README rule 3: `checkFeedback(root)` returns `{ unbound, exempt }`, pin both); a game with its own button skin still binds it.

**Common mistakes:**
- Waiting for `onStart` on an invalid form: it never fires; show what `validateSetup` returns.

## Use it in 10 lines

```ts
import { defaultSetup, validateSetup, type SetupSpec } from '../kit/screens/index'

const spec: SetupSpec = {
  seats: { min: 1, max: 4, kinds: [{ value: 'human', label: 'Human' }, { value: 'bot', label: 'Bot' }] },
  scenarios: [{ value: 'a', label: 'A' }],
  difficulties: [{ value: 'easy', label: 'Easy' }],
}
const setup = defaultSetup(spec)
console.log(setup, validateSetup(spec, setup))
```

UI (`ui.ts`): `<MainMenu entries={[{ id: 'continue', label: 'Continue', disabled: true }]} onSelect={id => ...} />` and `<SetupForm spec={spec} onStart={setup => ...} />`. `onStart` gets `{ seats: [{ kind, name? }], scenario, difficulty, ...extra }`, only when valid; `validateSetup` returns the failing field names (`seats`, `seat-kind`, `scenario`, `difficulty`, or an extra key).

```css
@import '../kit/screens/looks/menu-setup.css';
[data-part="setup"] { --scr-setup-column-width: min(100%, 18rem); }
[data-part="menu"] { --scr-menu-button-padding: 0.4em 2em; }
```

Seams: `MainMenu bare` renders the entry buttons with no wrapping `nav` (each keeps `data-entry`, `className` goes on every button), so a game places each one in its own layout zone. A `MenuEntry.label` may be any `ReactNode` (two-line entry with an icon). `SetupForm` takes `value` + `onChange` for controlled use (uncontrolled stays default), `submit={false}` to leave out its Start button and `id` so the game's own `<button type="submit" form={id}>` elsewhere starts the game, and `renderField(field, value, set)` to draw a scenario, difficulty, extra or select-many field yourself (return `undefined` for the default). `SetupSpec.seats` is optional: leave it out for a solo game (no seat count or names; `setup.seats` is `[]`). `SetupSpec.many` lists select-many fields `{ key, label, options, min?, max?, default? }`: a checkbox group that keeps min/max, value `string[]`; `validateSetup` returns the key when out of range.

Locks (K672; from a game's set-up screen in `src/ui/screens/briefing.ts` and `Setup.tsx` at 96557fa):

```ts
import { fitSetup, validateSetup, type SetupSpec } from '../kit/screens/index'

const spec: SetupSpec = {
  scenarios: [{ value: 'day', label: 'Day' }, { value: 'night', label: 'Night' }],
  extra: [{ key: 'side', label: 'Side', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }] }],
  locks: (s) => (s.scenario === 'night' ? [{ field: 'side', value: 'b', reason: 'Night is played on side B.' }] : []),
}
const fitted = fitSetup(spec, { seats: [], scenario: 'night', side: 'a' })
console.log(fitted.side, validateSetup(spec, fitted))
```

## Screen frame (K360)

Pass the back link or button, header actions and footer as nodes. Each part has a `kit-scr-*` class. Pass `bodyAs="div"` when the screen sits inside the game's own `<main>` (default `"main"`). Override frame classes by part with `cls`, or pass a class string to the footer or toggle. Import `looks/frame.css` for an optional layout with `--scr-gap`, `--scr-width`, `--scr-height`, `--scr-pad` and `--scr-footer-border`.

Create one theme store at app startup with a game-specific storage key. It applies the saved choice or the fallback (default `system`) to `html[data-theme]` and keeps the choice in memory if storage fails. A third argument renames the attribute (default `data-theme`). In system mode the store also sets `data-theme-resolved` (`light` or `dark`, the attribute name plus `-resolved`), follows OS changes, and `store.destroy()` removes the OS listener; the optional CSS keys on the resolved value. The footer passes extra props (e.g. `data-testid`) to the disclaimer paragraph; the back action has no default, the game passes it. The toggle cycles system → light → dark → system and shows the next choice. Footer text and toggle labels come from the game. Use the disclaimer helper for neutral English wording or pass your own text.

```tsx
import { createThemeStore, disclaimer } from '../kit/screens/index';
import { Footer, ScreenFrame, ThemeToggle } from '../kit/screens/ui';

const store = createThemeStore('example.theme');
const words = { light: { label: 'Light theme' }, dark: { label: 'Dark theme' }, system: { label: 'System theme' } };
const footer = <Footer gameName="Example" stamp="Build 12" disclaimer={{ text: disclaimer('Example', 'Example Press') }} />;

export const Settings = () => (
  <ScreenFrame title="Settings" back={<a href="#/">Home</a>} actions={<ThemeToggle store={store} words={words} />} footer={footer}>
    <p>Game preferences</p>
  </ScreenFrame>
);
```
