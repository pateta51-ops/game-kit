// Where a choice box goes beside the clicked target. Pure geometry; `placePanel` (tutorial) does the placing.
import { placePanel, type Rect } from '../tutorial/place.ts';

export type { Rect };

/** A window rect in a scaled stage's own units: minus the stage's corner, divided by its per-axis scale. */
export function toStageRect(rect: Rect, stageRect: Rect, scale: { readonly x: number; readonly y: number }): Rect {
  return { x: (rect.x - stageRect.x) / scale.x, y: (rect.y - stageRect.y) / scale.y, w: rect.w / scale.x, h: rect.h / scale.y };
}

/** The box's top-left: beside the target (above, below, right, left), inside the area, never on the target. */
export function anchorAt(targetRect: Rect, size: { readonly w: number; readonly h: number }, areaRect: Rect, gap = 8): { x: number; y: number } {
  return placePanel([targetRect], size, areaRect, gap);
}
