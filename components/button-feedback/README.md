An opt-in hover, press, flash and click-sound look for every button, bound once on a root element.

## Rules for agents

**What it does:** `bindPressFeedback(root, opts?)` is one delegated listener on `root` for every `button` and `[role=button]` inside it (also ones added later): it sets `data-pressed` while the pointer is held on a button, `data-flash` for `flashMs` after a click, and plays one cue on the click. `looks/feedback.css` draws those states. Nothing changes until a root is bound.

**You must:**

1. Call `bindPressFeedback` once on the game's root (`usePressFeedback(ref, opts)` in React) and import `looks/feedback.css` (it is keyed only on `[data-press-feedback]`, `data-pressed`, `data-flash` and `:hover`). The scaffold template does both.
2. A game that skins its own buttons instead of importing `looks/feedback.css` still gives hover, press, tap, flash and click sound, and calls `bindPressFeedback` so `checkFeedback` passes.
3. Keep a game test `expect(checkFeedback(root)).toEqual({ unbound: [], exempt: [] })` (node/jsdom; list the `data-no-feedback` paths you expect in `exempt`, so a new opt-out shows in review). It proves binding only: that every button sits inside a bound root, not that anything is drawn.
4. In the game's browser e2e keep `expect(checkFeedbackStyles(root)).toEqual({ unstyled: [], exempt: [...] })`: it sets `data-pressed`, then `data-flash`, on each enabled button and lists those whose computed `transform`, `translate`, `box-shadow`, `outline`, `filter`, `background-color` or `border-color` stays the same as at rest. A game that binds but styles nothing fails. Hover cannot be forced from script: check hover by eye in the browser smoke.
5. Portals: modal-dialog renders through `createPortal` into `document.body`, outside a game's app root. Bind `document.body` (the choice made here), not the app root, when the game has a dialog; the marker then sits on `body`, an ancestor of the portal. Binding both is harmless to the look but sounds twice per click on the inner buttons: bind one.
6. Pass `player` (sound-player, any `{ play(cue) }`) so a click plays `opts.cue` (default `'ui-click'`; a cue not in the game's table is silent, sound-player's rule). `cue: null` is silent, and no `player` plays nothing. A game that already plays its own cue on every button click passes `cue: null`, or it gets two sounds. Per-kind sounds (confirm, deny) are not here.
7. `speed: 0` (settings) gives no `data-flash`: the still look only. `flashMs` defaults to 200.
8. `data-no-feedback` on an element, or on a container (everything inside), opts out: no attribute, no sound, no look, and `checkFeedback` and `checkFeedbackStyles` skip it. Use it for a text link that acts as a button or a `span role="button"` card.
9. A disabled button (`disabled`, `aria-disabled="true"`, `data-disabled`) gets no attribute, no sound and no look.
10. A button with a `clip-path` (arrow, chamfer) keeps its shape in every state. Mark it `data-feedback-clip` and the hover edge and the flash ring are drawn by two layers cut to the same silhouette, so they follow its diagonals (the layers use the button's `::before` and `::after` while hovered or flashing, `isolation: isolate`, and the button gets `position: relative` unless the game sets its own position). The inner face is the button's own `background`; with a transparent one set `--feedback-face`. Without the marker the edge and ring are an inset box-shadow, clipped to the shape (nothing leaks, diagonals have none).
11. Set the look with the variables on `body` or any ancestor: `--feedback-edge-color`, `--feedback-edge-width` (2px), `--feedback-ring-color`, `--feedback-ring-width` (3px), `--feedback-sink` (2px), `--feedback-shade` (.8, the held darkening), `--feedback-flash-shade` (1.15), `--feedback-face`. `prefers-reduced-motion` drops the transition.
12. Bind once per root: a second binding on the same root (or a nested bound root) plays the cue twice, and unbinding one removes the shared `data-press-feedback` marker.
13. The ring shows from the press (`data-pressed`, with the sink and the shade) and stays about 200 ms after release (`data-flash`). The held look is `data-pressed`, never `:active`: on a phone tap Chrome keeps `:active` after the finger lifts.

**Common mistakes:**

- Binding the app root while a modal-dialog is open: the dialog's buttons are outside it and `checkFeedback(document.body)` lists them.
- Importing `looks/feedback.css` and not binding: nothing is drawn (the look is opt-in); `checkFeedback` lists every button.
- Expecting `pointerleave`: it does not bubble, so release is on `pointerout` leaving the button, `pointerup` on the document, or `pointercancel`.

## Use it in 10 lines

```tsx
import { useRef } from "react";
import { usePressFeedback } from "../kit/button-feedback/ui";
import "../kit/button-feedback/looks/feedback.css";

export const App = ({
  player,
}: {
  player: { play: (cue: string) => void };
}) => {
  const root = useRef<HTMLDivElement>(null);
  usePressFeedback(root, { player });
  return (
    <div ref={root}>
      <button type="button">Play</button>
    </div>
  );
};
```

```ts
import { bindPressFeedback, checkFeedback } from "../kit/button-feedback/index";

const unbind = bindPressFeedback(document.body, {
  cue: null,
  flashMs: 200,
  speed: 1,
});
checkFeedback(document.body); // { unbound: [], exempt: [] } when every button is inside a bound root
unbind();
```

- Flash and sound are keyed to `click`, so Enter and Space work and a release off the button does neither. Press is `pointerdown` (primary button).
- `checkFeedback(root)` returns `{ unbound, exempt }`: a short CSS path per button not inside `[data-press-feedback]`, and per button opted out with `data-no-feedback`; `checkFeedbackStyles(root)` runs in a real browser and returns `{ unstyled, exempt }`.
- Demo and browser smoke (Chromium and WebKit): `demo/`, `node demo/smoke.mjs <outdir>` through `heavy run`.
