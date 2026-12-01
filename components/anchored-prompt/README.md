A choice box that appears beside the card or piece the player clicked, never on top of it (a popover menu), placed with tutorial `placePanel`, in a fitted stage's own units when given one.

## Use it in 10 lines

```ts
import { anchorAt } from '../kit/anchored-prompt/index';

const at = anchorAt({ x: 400, y: 300, w: 100, h: 140 }, { w: 200, h: 100 }, { x: 0, y: 0, w: 1000, h: 800 }, 8); // { x, y }: beside the card, never on it
console.log(at);
```

```tsx
import { AnchoredPrompt } from '../kit/anchored-prompt/index';

export const CardMenu = ({ card, stage, close }: { card: HTMLElement | null; stage: HTMLElement | null; close: () => void }) => (
  <AnchoredPrompt target={() => card} stage={() => stage} gap={8} onDismiss={close}>
    <button onClick={close}>Play</button>
    <button onClick={close}>Discard</button>
  </AnchoredPrompt>
);
```

`<AnchoredPrompt target area? stage? gap? docked? onDismiss? className?>{children}</AnchoredPrompt>`. The children are yours (prompt-host `OptionList` / `OptionButton`s, or anything). It measures its own size and the target's rect, places itself beside the target inside `area` (default: the stage when `stage` is given, else the window), and re-places itself on every render, on window resize and when its own size changes. Esc, or a pointer press outside both the box and the target, calls `onDismiss` (a press on the target is the game's own toggle).

- No stage: `position: fixed`, window coordinates. With `stage`: mount it inside the stage element (which must be a positioned element, e.g. `position: relative`); it is `position: absolute` and every rect (target, area) is converted into the stage's units with `toStageRect(rect, stageRect, scale)`, the scale measured per axis as `TutorialHighlight` does.
- `anchorAt(targetRect, size, areaRect, gap = 8)` is the pure placing step (a wrapper of `placePanel` for one target); `toStageRect` is pure too. Both are tested without a DOM.
- Unstyled: the game gives the box its look (`className`, CSS variables). No arrow or leader.

## Rules for agents

- You must place the box with this component (or `anchorAt`); never with your own offset math, and never with CSS that puts it over the target.
- You must pass `stage` when the box sits inside a CSS-scaled fitted stage, and mount it inside that stage; without it the placement is in window units and is wrong when scaled.
- You must use phone-mode's dock on a phone: pass `docked` (the game decides). Docked does no positioning, no outside-click dismiss (Esc still calls `onDismiss`) and renders the children in place; put it in the dock.
- You must keep the prompt's options logic in the game (prompt-host's widgets); this part only places.
- `target` and `area` are read on each render and resize: return the current element (null hides nothing, it just leaves the last place).
