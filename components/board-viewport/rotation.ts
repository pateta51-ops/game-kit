import type { Point, Rect, Size } from './index.ts';

export function turn([x, y]: Point, degrees = 0): Point {
  const angle = degrees % 360;
  if (!angle) return [x, y];
  if (angle === 90 || angle === -270) return [-y, x];
  if (angle === 180 || angle === -180) return [-x, -y];
  if (angle === 270 || angle === -90) return [y, -x];
  const rad = angle * Math.PI / 180;
  const c = Math.cos(rad), s = Math.sin(rad);
  return [c * x - s * y, s * x + c * y];
}

export function rotatedRect(rect: Rect, rotate = 0): Rect {
  if (!(rotate % 360)) return rect;
  const [x, y, width, height] = rect;
  const [left, top] = turn([x, y], rotate);
  const [ax, ay] = turn([width, 0], rotate);
  const [bx, by] = turn([0, height], rotate);
  return [
    left + Math.min(0, ax) + Math.min(0, bx),
    top + Math.min(0, ay) + Math.min(0, by),
    Math.abs(ax) + Math.abs(bx),
    Math.abs(ay) + Math.abs(by),
  ];
}

export function fitScale(rect: Rect, [w, h]: Size, rotate?: number): number {
  const [, , width, height] = rotatedRect(rect, rotate);
  return Math.min(w / width, h / height);
}
