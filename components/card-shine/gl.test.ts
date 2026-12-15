// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_FINISHES } from './index.ts';
import { FALLBACK_THRESHOLD, paintShine, resetShineGl } from './gl.ts';

function fake2d() {
  return { clearRect: vi.fn(), createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })), createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })), fillRect: vi.fn(), drawImage: vi.fn(), globalAlpha: 1, fillStyle: '' };
}
const fakeGl = () => new Proxy({}, { get: (_t, k) => (k === 'getShaderParameter' || k === 'getProgramParameter' ? () => true : typeof k === 'string' && /^[A-Z_0-9]+$/.test(k) ? 1 : () => ({})) });
const holo = DEFAULT_FINISHES['holo']!;
let ctx: ReturnType<typeof fake2d>;
let webgl: unknown;
let builds: number;
let canvases: HTMLCanvasElement[];

beforeEach(() => {
  resetShineGl();
  ctx = fake2d();
  webgl = null;
  builds = 0;
  canvases = [];
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement, kind: string) {
    if (kind === '2d') return ctx as never;
    if (webgl) { builds++; canvases.push(this); return webgl as never; }
    return null;
  } as never);
});
afterEach(() => { vi.restoreAllMocks(); });

const paint = (intensity: number, finish = holo) => {
  const c = document.createElement('canvas');
  const ok = paintShine(c, { fx: 0.3, fy: 0.4, intensity, time: 0, finish });
  return { c, ok };
};

describe('card-shine 2D fallback (no WebGL)', () => {
  it('draws a gradient above the threshold and marks the canvas painted', () => {
    const { c, ok } = paint(0.5);
    expect(ok).toBe(true);
    expect(ctx.createLinearGradient).toHaveBeenCalledTimes(1);
    expect(ctx.fillRect).toHaveBeenCalled();
    expect(c.hasAttribute('data-painted')).toBe(true);
  });

  it('draws nothing at or below the threshold unless the finish is full-art', () => {
    paint(FALLBACK_THRESHOLD);
    expect(ctx.createLinearGradient).not.toHaveBeenCalled();
    paint(0, { ...holo, fullArt: true });
    expect(ctx.createLinearGradient).toHaveBeenCalledTimes(1);
  });

  it('removes the painted mark when the canvas has no 2D context', () => {
    ctx = null as never;
    const c = document.createElement('canvas');
    c.setAttribute('data-painted', '');
    expect(paintShine(c, { fx: 0, fy: 0, intensity: 1, time: 0, finish: holo })).toBe(false);
    expect(c.hasAttribute('data-painted')).toBe(false);
  });
});

describe('card-shine shared WebGL context', () => {
  it('rebuilds after the first loss and stays on the fallback after the second', () => {
    webgl = fakeGl();
    paint(0.5);
    expect(builds).toBe(1);
    expect(ctx.drawImage).toHaveBeenCalledTimes(1);
    const lose = (): boolean => {
      const shared = canvases.at(-1)!;
      const e = new Event('webglcontextlost', { cancelable: true });
      shared.dispatchEvent(e);
      return e.defaultPrevented;
    };
    const restore = (): void => { canvases.at(-1)!.dispatchEvent(new Event('webglcontextrestored')); };
    expect(lose()).toBe(true);
    paint(0.5);
    expect(builds).toBe(1);
    expect(ctx.createLinearGradient).toHaveBeenCalledTimes(1);
    restore();
    paint(0.5);
    expect(builds).toBe(2);
    expect(lose()).toBe(false);
    paint(0.5);
    expect(builds).toBe(2);
    expect(ctx.createLinearGradient).toHaveBeenCalledTimes(2);
    restore();
    paint(0.5);
    expect(builds).toBe(2);
    expect(ctx.createLinearGradient).toHaveBeenCalledTimes(3);
  });

  it('uses the fallback when the shader fails to build', () => {
    webgl = new Proxy({}, { get: (_t, k) => (k === 'getShaderParameter' ? () => false : () => ({})) });
    paint(0.5);
    expect(ctx.createLinearGradient).toHaveBeenCalledTimes(1);
    paint(0.5);
    expect(builds).toBe(1);
  });
});
