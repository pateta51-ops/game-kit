# Saves, settings and app-frame wiring

Components: [`screens`](../../components/screens/README.md), [`saves`](../../components/saves/README.md), [`settings`](../../components/settings/README.md), [`app-frame`](../../components/app-frame/README.md), [`resolution-frame`](../../components/resolution-frame/README.md), [`state-machines`](../../components/state-machines/README.md).

**Settings**
1. Declare a `SettingsSchema` as data (`toggle`, `choice`, `range`; `layoutSetting`, `resolutionSetting` helpers). `createSettingsStore(schema)` persists it (zustand); the settings screen is drawn from the schema.
2. A rules-conflict setting defaults to the designer's latest version (owner rule).

**Saves**
1. `makeSaves({ game, content, database, filePrefix })` over engine-core's `SaveFile`: `writeAutosave`, `saveNamed`, `listNamed`, `exportText` / `importNamed`, `restore`.
2. A history is engine-core's `History` (`newHistory`, `appendAction`, `undo`). The save holds options and actions, never a state snapshot you invent.
3. **No old-save fixing** until the game is complete (owner rule): a save from another build restores as `OLDER_BUILD`, never migrated by hand.
4. Crash screens: `<CrashScreen getSave>` from `app-frame` offers the save for download.
5. Set `named={false}` on `SavesScreen` to show the current saves and import without the named-save form and list.
6. To keep local records on `importAllData`, give them a named store whose `write` validates and merges by ID. [Merge records on import](../../components/saves/README.md#merge-records-on-import)

**Frame**
1. Route names in a `defineMachine` table; `parseHash`, `routeHref`, `follow` (a move checked against the machine).
2. `<AppFrame routes home .../>` with lazy `load` per route; each route has its own error boundary. `startApp(app, { root })` renders.
3. A fixed design stage (e.g. 3840x2160): `<Stage layout>`; `resolution-frame` scales it to the window (a Resolution setting). Phones: [phone-mode.md](phone-mode.md).

**Menu and set-up** ([`screens`](../../components/screens/README.md))
1. A `SetupSpec` as data (seat kinds, scenarios, difficulties); `defaultSetup(spec)` is the first value, `validateSetup` lists failing fields.
2. `<MainMenu entries onSelect>` and `<SetupForm spec onStart>`; `onStart` gets a valid set-up only. A field a scenario fixes or narrows: `SetupSpec.locks` (the form fits every change with `fitSetup` and shows the reason); call `fitSetup` on a set-up you build yourself. Start the game from it in the store (the reference game's `startGame`).
3. A campaign keeps its log beside the save: [game-systems.md](game-systems.md#campaign).

Set layout variables on the screen roots for menu and setup sizing, settings tracks and controls, character roster and deck sizing, or saves layout and single-column wrapping. The [screen layout demo](../demos/screen-layout/index.html) shows all four with defaults and with variables set.

**Screen states** that are not engine state (dialogs, sheets) are explicit machines (`defineMachine`), not scattered flags.

Proof: the component tests' pattern (`ui.test.tsx` with jsdom) in your game; `node kit/kit.mjs check`.

- Generate an installable app’s icons and web manifest from its mark. [`app-icons`](../../components/app-icons/README.md)
- Precache a built app for offline launch and surface the service-worker update state. [`offline`](../../components/offline/README.md)
- Use a setup screen for grouped rosters and a deck browser. [`character-select`](../../components/character-select/README.md)
- Provide a searchable in-app rulebook with glossary links and reference sheets. [`rules-screen`](../../components/rules-screen/README.md)
- Summarize finished-game records and track play time. [`play-stats`](../../components/play-stats/README.md)
- Evaluate feats against finished-game summaries. [`achievements`](../../components/achievements/README.md)
- Offer a setup restriction and its triggered penalties as a content item. [`challenges`](../../components/challenges/README.md)
- Give every button hover, press, flash and a click sound, and keep a test that every button is bound. [`button-feedback`](../../components/button-feedback/README.md)
