import { describe, expect, it } from 'vitest';
import { boardToViewport, clampView, fitRect, tweenView, viewportToBoard, zoomAbout } from './index.ts';
import type { ViewLimits } from './index.ts';

const limits: ViewLimits = {
  size: [200, 100],
  bounds: [0, 0, 400, 200],
  minScale: 0.5,
  maxScale: 4,
};
const fitted = { x: 0, y: 0, scale: 0.5 };

it.each([[90, 155, 30], [270, 45, 70]])('places and picks a space at %i°', (rotate, x, y) => {
  const view = fitRect([100, 50, 100, 50], limits, rotate);
  expect(boardToViewport(view, [130, 45])).toEqual([x, y]);
  expect(viewportToBoard(view, [x, y])).toEqual([130, 45]);
  const zoomed = zoomAbout(view, 2, [x, y], limits);
  expect(viewportToBoard(zoomed, [x, y])).toEqual([130, 45]);
});

it('fits the extents of a 45° rectangle and maps its center both ways', () => {
  const view = fitRect([100, 50, 100, 50], limits, 45);
  expect(view.scale).toBeCloseTo(Math.SQRT2 * 2 / 3);
  expect(boardToViewport(view, [150, 75])[0]).toBeCloseTo(100);
  expect(boardToViewport(view, [150, 75])[1]).toBeCloseTo(50);
  expect(viewportToBoard(view, [100, 50])[0]).toBeCloseTo(150);
  expect(viewportToBoard(view, [100, 50])[1]).toBeCloseTo(75);
});

it.each([[270, 0, 90], [0, 270, -90]])('eases from %i° to %i° through a %i° turn', (from, to, turn) => {
  for (let elapsed = 0; elapsed <= 350; elapsed += 43.75) {
    const { rotate = 0 } = tweenView({ ...fitted, rotate: from }, { ...fitted, rotate: to }, elapsed);
    const traveled = ((rotate - from) % 360 + 540) % 360 - 180;
    expect(traveled, `angle at ${elapsed} ms`).toBeGreaterThanOrEqual(Math.min(0, turn));
    expect(traveled, `angle at ${elapsed} ms`).toBeLessThanOrEqual(Math.max(0, turn));
  }
});

describe('view math', () => {
  it('keeps the board point under the cursor when zooming', () => {
    const view = zoomAbout(fitted, 2, [80, 30], limits);
    expect(view).toEqual({ x: -80, y: -30, scale: 1 });
    expect([(80 - view.x) / view.scale, (30 - view.y) / view.scale]).toEqual([
      160, 60,
    ]);
    expect(zoomAbout(view, 100, [80, 30], limits)).toEqual({
      x: -560,
      y: -210,
      scale: 4,
    });
  });

  it('clamps scale and offsets and centers a smaller axis with an offset origin', () => {
    expect(clampView({ x: 100, y: -1000, scale: 10 }, limits)).toEqual({
      x: 0,
      y: -700,
      scale: 4,
    });
    expect(clampView({ x: 5, y: 10, scale: 0.1 }, limits)).toEqual(fitted);
    expect(
      fitRect([10, 20, 100, 100], { ...limits, bounds: [10, 20, 100, 100] }),
    ).toEqual({
      x: 40,
      y: -20,
      scale: 1,
    });
  });

  it('fits the whole board or a target rect', () => {
    expect(fitRect(limits.bounds, limits)).toEqual(fitted);
    expect(fitRect([100, 50, 100, 50], limits)).toEqual({
      x: -200,
      y: -100,
      scale: 2,
    });
  });

  it('eases over the scaled duration and jumps at speed zero', () => {
    const target = { x: -80, y: -40, scale: 1.5 };
    expect(tweenView(fitted, target, 87.5)).toEqual({
      x: -10,
      y: -5,
      scale: 0.625,
    });
    expect(tweenView(fitted, target, 350, 2)).toEqual({
      x: -40,
      y: -20,
      scale: 1,
    });
    expect(tweenView(fitted, target, 700, 2)).toBe(target);
    expect(tweenView(fitted, target, 0, 0)).toBe(target);
  });
});
