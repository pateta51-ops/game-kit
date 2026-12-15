# card-shine
A pointer-driven holographic shine on a card face: it tilts the card toward the pointer, moves a light across it and paints a finish (colour bands, sparkles, glare, rim) chosen from data the game registers. Light and tilt are CSS variables on the surface only; the face never restyles.

## Rules for agents

<!-- hooks: written by scripts/catalog.mjs from docs/catalog-notes.json; do not edit -->
**Hooks a game calls:**
- `ShineSurface`: wrap a card face so it tilts and glows with the pointer
- `bindShine`: add the same light to an element the game already draws
- `DEFAULT_FINISHES`: start from a ladder of foil finishes, or register your own
<!-- /hooks -->

**What it does:** `ShineSurface` wraps a card face. A finish is a `FinishDef` (palette, rainbow, rim, resting light, CSS glow strings); `DEFAULT_FINISHES` is a ladder `matte`, `satin`, `holo`, `prism`, `radiant`, `cosmic`; `fullArt: true` on any finish draws the rainbow mode. `'none'` and any id the registry lacks draw nothing but still write the tilt and light variables.

**You must:**
1. Import `kit/card-shine/looks/shine.css`; without it the surface is a plain wrapper. The surface fills its parent's box (`width` and `height` 100%, overridable): give the parent a size and word `label`.
2. Pass the player's `speed` (a number, `'instant'`, or a function read at each use). `withReducedMotion` applies inside: `0`, `'instant'` and reduced motion mean no tilt, no idle, no animation frame; the light still follows the pointer once per event. Without `matchMedia` motion counts as not reduced (the kit's rule).
3. Call `destroy()` on a `bindShine` binding; `ShineSurface` does it. One surface per card face; never nest two.
4. Finishes are data the game registers under its own names and colours (`finishes`); the ladder is only the kit default.
5. Pass a stable `finishes` object and a stable `speed` (a module constant or memoised): an inline one rebinds the surface on every render and resets its state.
6. Give `onActivate` to make the surface a button (Enter, Space on release, click; a press that moved more than 8 px does not activate); without it the surface is a group. Both are focusable.

- Pure (`index.ts`, node-safe): `FinishDef`, `FinishRegistry`, `DEFAULT_FINISHES`, `SHINE_DEFAULTS` (max tilt, spring, orbit, frame caps, sweep cycle: the tuner's "Kit default"), `resolveFinish`, `pointerVars`, `pointerFractions`, `springStep`, `easeStep`, `settled`, `orbitAt`, `rgbOf`.
- `bindShine(el, { finish, finishes?, speed?, idle?, phase?, maxDeg?, onActivate? })` returns `{ update(opts), destroy() }`. It writes `--shine-x`, `-y`, `-fx`, `-fy`, `-sx`, `-sy`, `-light`, `-tilt-x`, `-tilt-y`, `-shadow-x`, `-shadow-y` and the finish colours on `el`, and sets `data-shine-idle` and `data-shine-inspecting`. Keys: arrows move the light 12 percent a press, Escape and Home reset. It pauses while the document is hidden or the surface is off screen.
- `paintShine(canvas, params)` (`gl.ts`): one shared WebGL context for every surface, copied into each surface's own 2D canvas; a 2D gradient fallback when WebGL, a shader or the document is missing (nothing at or below `FALLBACK_THRESHOLD` unless full-art). The first context loss restores; the second stays on the fallback. `data-painted` marks a painted canvas. Etched ridges and the second sparkle field are CSS layers only.
- Look variables (set by the game on the surface or above): `--shine-shadow-ink` is the colour of the card's cast shadow (nothing without it); the finish supplies the glow, ink, sweep and rim colours.
- `ShineSurface` props: `finish`, `label`, `finishes?`, `idle?`, `phase?`, `maxDeg?`, `speed?`, `onActivate?`, `className?`.

## Use it in 10 lines

```ts
import { bindShine } from '../kit/card-shine/shine';
import { DEFAULT_FINISHES } from '../kit/card-shine/index';

declare const card: HTMLElement;
const mine = { ...DEFAULT_FINISHES, gilded: { ...DEFAULT_FINISHES['prism']!, fullArt: true } };
const shine = bindShine(card, { finish: 'gilded', finishes: mine, speed: () => 1, idle: true });
shine.update({ finish: 'holo', speed: 0 }); // still: the light follows the pointer, no tilt
shine.destroy();
```

```tsx
import { ShineSurface } from '../kit/card-shine/ui';
import '../kit/card-shine/looks/shine.css';

export const Face = () => <ShineSurface finish="holo" label="Scout" onActivate={() => undefined}><img alt="" src="scout.png" /></ShineSurface>;
```
