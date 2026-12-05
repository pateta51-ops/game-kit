# settings

Settings declared as data, a persisted store of their values and a screen drawn from them. The game keeps its keys, words, sections and the frame around the screen. Needs the packages `react` and `zustand`. `index.ts` draws nothing and loads in node; `ui/index.ts` (import `./ui`) holds the screen.

## Rules for agents

**What it does:** Settings declared as data (sliders, toggles, choices), a persisted zustand store of their values, and a screen drawn from the schema.

**You must:**
1. Install `react` and `zustand`; import the schema and store from `index` (loads in Node) and the screen from `./ui`.
2. Write the schema `as const satisfies SettingsSchema` so `Values<typeof schema>` types every key; give it a game-specific `storageKey`.
3. Create one store with `createSettingsStore(schema)` and read values only from it; a stored value is kept only if it is a boolean (toggle), one of the options (choice) or a number in range (slider), otherwise the default is used.
4. Pass `speed`, reduced motion and similar values to other kit parts from the store's values; the settings component does not apply them.
5. Mark developer-only settings with `dev: true` and pass `dev` to `<SettingsScreen>` to show them; `reset()` with no keys also resets the hidden `dev` ones.
6. Put the game's own rows in `extra` (keyed by section id) or `children`; do not portal into the screen by heading text.
7. For a layout setting use `layoutSetting(...)` and wire phone-mode's viewport with `setting: () => store.getState().values.layout` and `onSetting: (f) => store.subscribe(f)`; for a Resolution use `resolutionSetting(...)`.
8. Use `onRelease(key, value)` on the screen to play a sample when a slider is let go.
9. (K863) Set these variables on `.kit-set` or an ancestor. An unlayered game rule setting the same property wins over the kit's layered rule. To migrate an override, set the variable to its value and remove the old property declaration, including any `!important`. Use the native controls to size radios and checkboxes. Plate buttons, selects and sliders have their own sizing.
   - `--set-section-columns` and `--set-section-rows` (CSS grid track lists) size the section grid. Both default to `none` (implicit tracks, sections stacked).
   - `--set-control-size` (CSS length) sets native checkbox and radio width and height. The default keeps browser sizing.

**Common mistakes:**
- Changing a choice's option values: a stored value that is no longer one of the options falls back to the default.
- Using one storage key for two games' stores.

## Schema (`schema.ts`)

`{ storageKey, version?, sections: [{ id, title, settings }] }`. A setting is a slider `{ kind: 'range', key, label, min, max, step?, default, hint?, dev? }` (a number; the screen's `onRelease(key, value)` fires when it is let go, so the game plays a sample at the new level) or a toggle `{ kind: 'toggle', key, label, default, hint?, dev? }` or a choice `{ kind: 'choice', key, label, options: [{ value, label, line? }], default, hint?, dev?, select? }` (values are strings or numbers; `select` draws a drop-down). Write the schema `as const satisfies SettingsSchema` and `Values<typeof schema>` types every key.

- `defaults(schema)`, `readSettings(schema, raw)`: a stored value is kept only when it is a boolean (toggle), one of the options (choice) or a number in range (slider); anything else, or a missing key, is the default.
- `layoutSetting(key, label, words, def?)`: a choice of `auto`, `phone`, `desk`, the values phone-mode's `layoutModeFor` reads. A game passes it to phone-mode's viewport as `setting: () => store.getState().values.layout` and `onSetting: (f) => store.subscribe(f)`.
- `resolutionSetting(key, label, windowWord, def?, sizes?)`: a drop-down of screen sizes `WxH` (labels `W × H`, default `3840x2160`) and `window`; `resolutionSize(v)` gives `{ w, h }` or null.

## Store (`store.ts`)

`createSettingsStore(schema, storage?)`: a zustand store `{ values, set(key, value), reset(keys?) }`, persisted as JSON under `storageKey` and read back through `readSettings`. `reset()` with no keys also resets the `dev` settings the screen hides. The default storage is `safeStorage` (localStorage with every call guarded: blocked storage keeps the values for the session).

## Screen (`ui.ts`)

`<SettingsScreen schema store dev? className?>`: one fieldset per section, named by its heading; a checkbox per toggle, a radio group (or a drop-down) per choice, the hint and each option's line under it. Each change writes the store at once. Settings with `dev` show only when `dev` is set; a section with nothing shown is left out. Ids come from `useId`, so two screens never share one. Test ids: `setting-<key>`, `setting-<key>-<value>` for a radio.

## Look

`settings.css` (loaded by the screen) sets neutral values at zero specificity: with the value type each takes: `--set-gap` (length), `--set-text` (colour), `--set-font` (`font` shorthand), `--set-pad` (length), `--set-border` (`border` shorthand), `--set-radius` (length), `--set-bg` (colour), `--set-row-gap` (length), `--set-title-font` (`font` shorthand), `--set-title-color` (colour), `--set-label-weight` (number or `bold`), `--set-hint` (colour), `--set-hint-opacity` (number), `--set-accent` (colour). Classes: `kit-set`, `kit-set-section`, `-title`, `-row`, `-choice`, `-label`, `-option`, `-hint`.

Tests: `settings.test.ts` (node), `ui.test.tsx` (jsdom).

`look="plates"` (with `onOff` labels, default On/Off): each toggle or choice option is a button (`aria-pressed`, class `kit-set-plate-on` when chosen), no checkbox or radio; test ids `setting-<key>-on|off` and `setting-<key>-<value>`; drop-downs stay. `showLine` (default off) adds the chosen option's `line` under the plates, class `kit-set-line`, test id `setting-<key>-line`.

`extra` (`{ [sectionId]: ReactNode }`): custom rows drawn inside that section's fieldset after its settings; a section with only an extra still shows. `children` draw after the last section. A game no longer portals into the screen by title text.

## Use it in 10 lines

```ts
import { createSettingsStore, defaults, type SettingsSchema } from '../kit/settings/index'

const schema = {
  storageKey: 'mygame-settings',
  sections: [{ id: 'sound', title: 'Sound', settings: [{ kind: 'toggle', key: 'music', default: true, label: 'Music' }] }],
} as const satisfies SettingsSchema
const useSettings = createSettingsStore(schema)
useSettings.getState().set('music', false)
console.log(defaults(schema).music, useSettings.getState().values.music)
```

```css
.kit-set {
  --set-section-columns: minmax(0, 1fr) minmax(0, 2fr);
  --set-control-size: 1.4em;
}
```

## Plate slots

```tsx
import { SettingsScreen } from '../kit/settings/ui'
import { createSettingsStore, type SettingsSchema } from '../kit/settings/index'

const schema = { storageKey: 'mine', sections: [{ id: 'a', title: 'Sound', settings: [{ kind: 'toggle', key: 'music', default: true, label: 'Music' }] }] } as const satisfies SettingsSchema
const store = createSettingsStore(schema)
export const Mine = () => (
  <SettingsScreen schema={schema} store={store} plateClass="my-plate"
    renderPlate={(p) => <section className={p.className}><h2 id={p.titleId}>{p.title}</h2>{p.children}</section>} />
)
```

`plateClass` is added to each section container; `renderPlate({ title, children, className, titleId })` draws the container instead (the title element must carry `titleId`). Without them the screen is unchanged.
