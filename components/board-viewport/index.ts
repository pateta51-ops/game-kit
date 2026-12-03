export type Point = readonly [x: number, y: number];
export type Size = readonly [width: number, height: number];
export type Rect = readonly [
  x: number,
  y: number,
  width: number,
  height: number,
];
export type View = Readonly<{ x: number; y: number; scale: number; rotate?: number }>;

export type ViewLimits = {
  size: Size;
  bounds: Rect;
  minScale: number;
  maxScale: number;
};

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

function turn([x, y]: Point, degrees = 0): Point {
  const angle = degrees % 360;
  if (!angle) return [x, y];
  if (angle === 90 || angle === -270) return [-y, x];
  if (angle === 180 || angle === -180) return [-x, -y];
  if (angle === 270 || angle === -90) return [y, -x];
  const rad = angle * Math.PI / 180;
  const c = Math.cos(rad), s = Math.sin(rad);
  return [c * x - s * y, s * x + c * y];
}

export function boardToViewport(view: View, point: Point): Point {
  const [x, y] = turn(point, view.rotate);
  return [view.x + x * view.scale, view.y + y * view.scale];
}

export function viewportToBoard(view: View, [x, y]: Point): Point {
  return turn([(x - view.x) / view.scale, (y - view.y) / view.scale], -(view.rotate ?? 0));
}

function rotatedRect(rect: Rect, rotate = 0): Rect {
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

function clampAxis(
  offset: number,
  size: number,
  start: number,
  length: number,
  scale: number,
) {
  const spare = size - length * scale;
  return (
    (spare >= 0 ? spare / 2 : clamp(offset + start * scale, spare, 0)) -
    start * scale
  );
}

export function clampView(
  view: View,
  { size, bounds, minScale, maxScale }: ViewLimits,
): View {
  const scale = clamp(view.scale, minScale, maxScale);
  const [x, y, width, height] = rotatedRect(bounds, view.rotate);
  return {
    x: clampAxis(view.x, size[0], x, width, scale),
    y: clampAxis(view.y, size[1], y, height, scale),
    scale,
    ...(view.rotate ? { rotate: view.rotate } : {}),
  };
}

export function zoomAbout(
  view: View,
  factor: number,
  [x, y]: Point,
  limits: ViewLimits,
): View {
  const scale = clamp(view.scale * factor, limits.minScale, limits.maxScale);
  const ratio = scale / view.scale;
  return clampView(
    { ...view, x: x - (x - view.x) * ratio, y: y - (y - view.y) * ratio, scale },
    limits,
  );
}

export function fitRect(rect: Rect, limits: ViewLimits, rotate = 0): View {
  const [w, h] = limits.size;
  const [x, y, width, height] = rotatedRect(rect, rotate);
  const scale = clamp(
    Math.min(w / width, h / height),
    limits.minScale,
    limits.maxScale,
  );
  return clampView(
    {
      x: (w - width * scale) / 2 - x * scale,
      y: (h - height * scale) / 2 - y * scale,
      scale,
      ...(rotate ? { rotate } : {}),
    },
    limits,
  );
}

export function tweenView(
  from: View,
  to: View,
  elapsedMs: number,
  speed = 1,
  around: Point = [0, 0],
): View {
  const t = speed <= 0 ? 1 : clamp(elapsedMs / (350 * speed), 0, 1);
  if (t === 1) return to;
  if (t === 0) return from;
  const eased = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
  const mix = (a: number, b: number) => a + (b - a) * eased;
  const scale = mix(from.scale, to.scale);
  if (from.rotate || to.rotate) {
    const start = (from.rotate ?? 0) % 360;
    const end = (to.rotate ?? 0) % 360;
    const rotate = start + (((end - start) % 360 + 540) % 360 - 180) * eased;
    const [fx, fy] = boardToViewport(from, around);
    const [tx, ty] = boardToViewport(to, around);
    const [x, y] = turn(around, rotate);
    return {
      x: mix(fx, tx) - x * scale,
      y: mix(fy, ty) - y * scale,
      scale,
      ...(rotate ? { rotate } : {}),
    };
  }
  return {
    x: mix(from.x, to.x),
    y: mix(from.y, to.y),
    scale,
  };
}
