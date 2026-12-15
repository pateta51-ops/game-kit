export interface FinishDef {
  /** two palette colours (hex) the rainbow is tinted toward, and the share of that tint (0..1) */
  palette: readonly [string, string];
  mix: number;
  rainbow: boolean;
  /** ribbon time speed (1 = normal) */
  speed: number;
  holo: number;
  /** 0 turns the etched ridges off; sparkle is the star gain (0 off) */
  etch: number;
  sparkle: number;
  rim: 'none' | 'plain' | 'blend' | 'rainbow';
  rimColors: readonly [string, string];
  /** rim width as a fraction of the card */
  rimWidth: number;
  /** ceiling of the drawn alpha, canvas CSS opacity */
  alpha: number;
  canvas: number;
  /** intensity of the drawn light at rest, and the light level of the idle orbit */
  rest: number;
  idle: number;
  /** CSS colour strings: halo at rest and while inspecting, etch and sparkle ink, swept band colours */
  glow: string;
  glowActive: string;
  ink: string;
  sweep: readonly [string, string];
  sweepMs: number;
  fullArt?: boolean;
}

export type FinishRegistry = Readonly<Record<string, FinishDef>>;

export const SHINE_DEFAULTS = {
  maxDeg: 12,
  spring: { stiffness: 0.14, damping: 0.74, light: 0.15 },
  orbit: { x: 34, y: 24, rate: 0.6, yRatio: 1.25, ease: 0.12, lightEase: 0.1, tiltScale: 0.16 },
  frameMs: { idle: 42, active: 33 },
  keyStep: 12,
  clickSlopPx: 8,
  shadow: { base: 14, perDeg: 1.4 },
  sheen: { from: 37, to: 63 },
  sweepMs: 3600,
  textureSize: { w: 240, h: 345 },
} as const;

const base = { speed: 1, rim: 'none', rimColors: ['#ffffff', '#ffffff'], rimWidth: 0, etch: 0, sparkle: 0, rainbow: false, mix: 0, holo: 0, sweepMs: 3600 } as const;

export const DEFAULT_FINISHES: FinishRegistry = {
  matte: { ...base, palette: ['#d9dccd', '#f4f1e8'], alpha: 0.34, canvas: 0.6, rest: 0.3, idle: 0.22, glow: 'rgb(220 220 200 / 18%)', glowActive: 'rgb(220 220 200 / 34%)', ink: 'rgb(255 255 255 / 40%)', sweep: ['rgb(255 255 255 / 0%)', 'rgb(255 255 255 / 30%)'] },
  satin: { ...base, palette: ['#7fc4ee', '#f2fbff'], alpha: 0.46, canvas: 0.7, rest: 0.38, idle: 0.3, glow: 'rgb(120 190 235 / 22%)', glowActive: 'rgb(120 190 235 / 40%)', ink: 'rgb(235 248 255 / 45%)', sweep: ['rgb(255 255 255 / 0%)', 'rgb(210 240 255 / 38%)'] },
  holo: { ...base, palette: ['#35c9b8', '#e0709a'], rainbow: true, mix: 0.55, holo: 0.36, etch: 0.22, sparkle: 0.4, rim: 'blend', rimColors: ['#35c9b8', '#e0709a'], rimWidth: 0.012, alpha: 0.78, canvas: 0.85, rest: 0.5, idle: 0.4, glow: 'rgb(53 201 184 / 30%)', glowActive: 'rgb(224 112 154 / 55%)', ink: 'rgb(240 255 250 / 60%)', sweep: ['rgb(53 201 184 / 0%)', 'rgb(190 255 245 / 45%)'] },
  prism: { ...base, palette: ['#f0b43c', '#e8643c'], rainbow: true, mix: 0.56, holo: 0.36, etch: 0.22, sparkle: 0.4, rim: 'plain', rimColors: ['#f0b43c', '#f0b43c'], rimWidth: 0.012, alpha: 0.78, canvas: 0.88, rest: 0.56, idle: 0.46, glow: 'rgb(240 180 60 / 32%)', glowActive: 'rgb(232 100 60 / 55%)', ink: 'rgb(255 245 220 / 60%)', sweep: ['rgb(240 180 60 / 0%)', 'rgb(255 235 170 / 45%)'] },
  radiant: { ...base, palette: ['#7bd2ff', '#c8a0ff'], rainbow: true, mix: 0.62, holo: 0.32, etch: 0.22, sparkle: 0.45, rim: 'blend', rimColors: ['#7bd2ff', '#c8a0ff'], rimWidth: 0.014, alpha: 0.78, canvas: 0.92, rest: 0.62, idle: 0.52, glow: 'rgb(123 210 255 / 32%)', glowActive: 'rgb(200 160 255 / 58%)', ink: 'rgb(245 250 255 / 62%)', sweep: ['rgb(123 210 255 / 0%)', 'rgb(225 240 255 / 48%)'] },
  cosmic: { ...base, palette: ['#3d4bff', '#ff5fd0'], rainbow: true, mix: 0.5, holo: 0.3, etch: 0.14, sparkle: 0.25, rim: 'blend', rimColors: ['#3d4bff', '#ff5fd0'], rimWidth: 0.012, alpha: 0.78, canvas: 0.95, rest: 0.7, idle: 0.6, glow: 'rgb(61 75 255 / 34%)', glowActive: 'rgb(255 95 208 / 58%)', ink: 'rgb(235 235 255 / 60%)', sweep: ['rgb(61 75 255 / 0%)', 'rgb(220 200 255 / 45%)'] },
};

export const NO_FINISH = 'none';

/** 'none' (and any id the registry lacks) is the built-in finish with nothing drawn */
export function resolveFinish(id: string | null | undefined, finishes: FinishRegistry = DEFAULT_FINISHES): FinishDef | null {
  if (id == null || id === NO_FINISH || !Object.prototype.hasOwnProperty.call(finishes, id)) return null;
  return finishes[id] ?? null;
}

export function rgbOf(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const f = h.length === 3 ? [...h].map((c) => c + c).join('') : h.padEnd(6, '0');
  return [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16) / 255) as [number, number, number];
}

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
export const clamp01 = (v: number): number => clamp(Number.isFinite(v) ? v : 0, 0, 1);

export interface PointerVars {
  x: number; y: number; fx: number; fy: number; sx: number; sy: number;
  tiltX: number; tiltY: number; shadowX: number; shadowY: number;
}

/** fractions 0..1 of the surface (top-left origin) to the percent, sheen, tilt and shadow variables */
export function pointerVars(fx: number, fy: number, maxDeg: number = SHINE_DEFAULTS.maxDeg): PointerVars {
  const a = clamp01(fx);
  const b = clamp01(fy);
  const m = Math.max(0, maxDeg);
  const { from, to } = SHINE_DEFAULTS.sheen;
  const tiltX = clamp((1 - 2 * b) * m, -m, m) + 0;
  const tiltY = clamp((2 * a - 1) * m, -m, m) + 0;
  const { base: sb, perDeg } = SHINE_DEFAULTS.shadow;
  return {
    x: a * 100, y: b * 100, fx: a, fy: b,
    sx: from + (to - from) * a, sy: from + (to - from) * b,
    tiltX, tiltY, shadowX: -tiltY * perDeg + 0, shadowY: sb + tiltX * perDeg,
  };
}

export function pointerFractions(clientX: number, clientY: number, rect: { left: number; top: number; width: number; height: number }): { fx: number; fy: number } {
  return { fx: clamp01((clientX - rect.left) / (rect.width || 1)), fy: clamp01((clientY - rect.top) / (rect.height || 1)) };
}

export interface Spring { p: number; v: number }

/** one frame of the position spring */
export function springStep(s: Spring, target: number, k: number = SHINE_DEFAULTS.spring.stiffness, damping: number = SHINE_DEFAULTS.spring.damping): Spring {
  const v = (s.v + (target - s.p) * k) * damping;
  return { p: s.p + v, v };
}

export const easeStep = (cur: number, target: number, rate: number): number => cur + (target - cur) * rate;

export function settled(s: Spring, target: number): boolean {
  return Math.abs(s.p - target) < 0.1 && Math.abs(s.v) < 0.05;
}

/** idle light position in percent at time t (seconds); a phase offsets the angle so neighbours shimmer out of step */
export function orbitAt(t: number, phase = 0): { x: number; y: number } {
  const { x, y, rate, yRatio } = SHINE_DEFAULTS.orbit;
  const a = rate * t + phase;
  return { x: 50 + x * Math.sin(a), y: 50 + y * Math.sin(a * yRatio) };
}
