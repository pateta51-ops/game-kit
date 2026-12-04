Fit, zoom and pan a large SVG or DOM board, and move the camera to a game-supplied rectangle.

## Rules for agents

**What it does:** Fits, zooms and pans a large SVG or DOM board, and moves the camera to a rectangle the game supplies.

**You must:**
1. Import the math from `kit/board-viewport/index` (node-safe) and the wrapper from `kit/board-viewport/ui`.
2. Pass `bounds` as `[x, y, width, height]` in board units with positive width and height; draw the children at those intrinsic board dimensions.
3. Give the viewport its width and height through its class or style; it clips overflow.
4. Pass `speed` from the game's motion setting; speed 0 makes `focus` immediate, and reduced motion does the same.
5. (K813) Control the camera through the ref: `fit()` for an immediate upright whole-board fit, `focus(rect, { rotate })` for an eased move with an optional angle in degrees (omitting `rotate` returns upright). The Promise resolves when the move ends or is interrupted; await it, never poll `view`. Put the camera buttons beside the viewport, in the game.
5b. (K817, K823) For a scripted shot call `const release = camera.current.hold()`: while any hold is open `focus`, `fit` and a resize refit do not move the view, and the last move asked for runs when the last hold is released (a held `focus` Promise resolves when that move ends, or at once if a newer move replaces it). Each `release` works once. Holds belong to the component (a re-render or your effect re-running keeps them); unmount drops them. A player's wheel, pinch or drag still moves the view. Use `hold({ keepOnInput: true })` to keep the waiting move through that input while any open hold has the option, even if plain holds are also open. When only plain holds are open, that input cancels the waiting move (its Promise resolves). A plain click keeps it. A hold opened while a move runs stops that move and does not resume it, so await `focus` before `hold()`. Release in a `finally`, never skip it.
5a. (K709) `wheel="pan"` (default `"zoom"`) makes the plain wheel pan the board, vertically, and horizontally with shift or a horizontal delta, clamped to the board edges; ctrl+wheel (also trackpad pinch) and touch pinch still zoom. Use it for a board taller than its viewport with a hand pinned below.
6. Set `minScale` / `maxScale` (CSS pixels per board unit) only to override the defaults (whole-board fit up to eight times that).
7. Keep the view math inputs finite, with positive ordered scale limits.
8. To check taps in a real browser run `node components/board-viewport/e2e/tap.mjs` in WSL (`NODE_PATH=$HOME/codex/base/node_modules`).
9. K844: Turn sideways print upright with `focus(rect, { rotate })`. Never rotate the board picture with game CSS. Draw click areas and highlights inside the viewport with the board. For `AnchoredPrompt`, point `target` at the board element and use `track` to follow the camera.

**Common mistakes:**
- A wrapper with no height: the board has no viewport to fit into.
- Using it for scroll containers on a phone: motion-frame's phone pan handles those.

Use `index.ts` for package-free view math in Node and `ui.ts` for the React wrapper. This component keeps the existing `board-layout` drawing and hit-area utilities package-free. It operates on a board transform and follows motion-frame's 350 ms ease-in-out and manual-input cancellation. Motion-frame's phone pan keeps handling scroll containers.

## View math

A `Rect` is `[x, y, width, height]` in board units with positive width and height. A `View` rotates a board point about the board origin by `rotate` degrees clockwise, multiplies by `scale`, then adds `x` and `y` in viewport CSS pixels. An absent `rotate` means 0 degrees. Supply finite dimensions and angles and positive, ordered scale limits.

- `boardToViewport(view, point)` maps a board point to viewport pixels. `viewportToBoard(view, point)` maps viewport pixels back to board units for coordinate-based picks.
- `zoomAbout(view, factor, point, limits)` uses a viewport pixel point. Clamping at a board edge or centering an undersized axis can move the point.
- `clampView(view, limits)` holds the board's rotated extents against the viewport edges and centers any axis that fits.
- `fitRect(rect, limits, rotate?)` centers the rotated rect as closely as the board bounds and scale limits allow.
- `tweenView(from, to, elapsedMs, speed?, around?)` uses a duration of 350 ms multiplied by speed. Speed 0 returns the target immediately. Rotation follows the shortest turn around the `around` board point (default `[0, 0]`).

## React

Give the viewport a width and height through its class or style. Draw children at their intrinsic board dimensions. The wrapper clips overflow and uses one transform for the entire board. Wheel and pinch zoom (with `wheel="pan"` the wheel pans and ctrl+wheel zooms), a five client-pixel drag pans, and a shorter press still clicks the piece. Put game-supplied camera controls beside the viewport.

The ref exposes the live `view` (including `view.rotate` while turned), `fit()` for an immediate upright whole-board fit, and `focus(rect, opts?: { rotate?: number }): Promise<void>` for an eased fit to a board rectangle. `rotate` is an absolute clockwise angle in degrees. Any finite angle works. Omit it for an upright focus. `focus` resolves when the move ends, at once for speed 0 or reduced motion, and when a newer `focus`, `fit`, a wheel, a drag, a resize refit or an unmount interrupts it. `hold(opts?: { keepOnInput?: boolean })` returns a release function. With `keepOnInput: true`, wheel, pinch and drag leave the waiting move queued while that hold is open (rule 5b). A viewport resize refits the most recent camera rectangle at its requested angle. The default scale range is whole-board fit at the current angle through eight times that scale. `minScale` and `maxScale` override those limits in CSS pixels per board unit.

## Additional API

- `className` adds a class to the viewport wrapper.

## Use it in 10 lines

```tsx
import { useRef } from 'react';
import { BoardViewport, type BoardViewportHandle } from '../kit/board-viewport/ui';

export function Board() {
  const camera = useRef<BoardViewportHandle>(null);
  return <><button onClick={() => camera.current?.fit()}>Fit</button>
    <button onClick={() => void camera.current?.focus([400, 300, 100, 100])}>Focus</button>
    <BoardViewport ref={camera} bounds={[0, 0, 1200, 800]} style={{ height: 400 }}>
      <svg width={1200} height={800}><rect x={400} y={300} width={100} height={100} /></svg>
    </BoardViewport></>;
}
```

Open `components/board-viewport/fake/index.html` through Vite to try the SVG grid.

## Tap check (real browser)
`components/board-viewport/e2e/tap.mjs` starts its own Vite on the demo and checks a phone tap (390x844, touch), a mouse click and a mouse/touch drag that must not click. Run in WSL: `export NODE_PATH=$HOME/codex/base/node_modules; node components/board-viewport/e2e/tap.mjs`. A click is swallowed only after a real drag past 5 px; stale contacts (release outside, pointercancel, older than 1.5 s) are dropped.
