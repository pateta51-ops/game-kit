// Pack opening, the pure part (node-safe): the seeded weighted draw, the opening reducer, the tear maths, the motes draw.
import type { Speed } from '../motion-frame/index.ts';

export interface PackDef {
  id: string;
  pool: string[];
  tiers: { weight: number }[];
  /** cards per pack (default 1) */
  slots?: number;
}
export interface Pull { item: string; tier: number }
/** a small integer-hash generator: the same seed always gives the same numbers in [0, 1) */
export function seededRng(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x9e3779b9) | 0;
    let z = Math.imul(s ^ (s >>> 16), 0x85ebca6b);
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
    return ((z ^ (z >>> 16)) >>> 0) / 4294967296;
  };
}
/** `owned` is a Set of `${tier}:${item}` keys */
export const ownedKey = (tier: number, item: string): string => `${String(tier)}:${item}`;
function remaining(def: PackDef, owned: ReadonlySet<string>, taken: Set<string>): string[][] {
  return def.tiers.map((_, t) => def.pool.filter((i) => !owned.has(ownedKey(t, i)) && !taken.has(i)));
}
export function packOdds(def: PackDef, owned: ReadonlySet<string>): { tier: number; probability: number; remaining: number }[] {
  const left = remaining(def, owned, new Set());
  const total = def.tiers.reduce((a, t, i) => a + (left[i]?.length ? t.weight : 0), 0);
  return def.tiers.map((t, i) => ({ tier: i, remaining: left[i]?.length ?? 0, probability: total > 0 && left[i]?.length ? t.weight / total : 0 }));
}
export const packComplete = (def: PackDef, owned: ReadonlySet<string>): boolean => packOdds(def, owned).every((o) => o.remaining === 0);
/** one pull per slot; an owned item is never drawn, nor one already drawn in this pack; empty tiers lose their weight */
export function rollPack(def: PackDef, owned: ReadonlySet<string>, rng: () => number): Pull[] {
  const out: Pull[] = [];
  const taken = new Set<string>();
  for (let s = 0; s < (def.slots ?? 1); s += 1) {
    const left = remaining(def, owned, taken);
    const total = def.tiers.reduce((a, t, i) => a + (left[i]?.length ? t.weight : 0), 0);
    if (!(total > 0)) break;
    let r = rng() * total;
    let tier = left.findIndex((l, i) => l.length > 0 && def.tiers[i]!.weight > 0);
    for (let i = 0; i < left.length; i += 1) {
      const w = left[i]?.length ? def.tiers[i]!.weight : 0;
      if (w <= 0) continue;
      tier = i;
      if (r < w) break;
      r -= w;
    }
    const list = left[tier]!;
    const item = list[Math.min(list.length - 1, Math.floor(rng() * list.length))]!;
    taken.add(item);
    out.push({ item, tier });
  }
  return out;
}

export interface TierTimes {
  /** the card's trembling before the flip, ms */
  charge: number;
  flip: number;
  /** half turns made: 0.5, 1.5, 2.5 */
  turns: number;
  /** px the card rises during the flip */
  lift: number;
  /** flash length, ms (0: none) */
  flash: number;
  rings: number;
  sparks: number;
  /** the breakthrough splash shows this long into the charge (0: no splash) */
  splashAt: number;
}
/** ms at speed 1; tiers 0, 1, 2 (low to top); a tier above 2 uses the last */
export const OPENING_TIMES = {
  rip: 680,
  charge: 780,
  burst: 680,
  deal: 720,
  dealStagger: 100,
  revealStagger: 150,
  tiers: [
    { charge: 620, flip: 740, turns: 0.5, lift: 10, flash: 440, rings: 1, sparks: 12, splashAt: 0 },
    { charge: 960, flip: 920, turns: 1.5, lift: 38, flash: 580, rings: 2, sparks: 42, splashAt: 0 },
    { charge: 2300, flip: 1440, turns: 2.5, lift: 48, flash: 720, rings: 3, sparks: 118, splashAt: 560 },
  ] as TierTimes[],
};
export const stillSpeed = (speed: Speed): boolean => speed === 'instant' || !(speed > 0);
const scale = (ms: number, speed: Speed): number => (stillSpeed(speed) ? 0 : ms * (speed as number));
export interface Times { rip: number; charge: number; burst: number; deal: number; dealStagger: number; revealStagger: number; tier: TierTimes }
/** every duration scaled by the speed factor; all 0 at 'instant' (and at 0) */
export function openingTimes(tier: number, speed: Speed): Times {
  const t = OPENING_TIMES.tiers[Math.max(0, Math.min(tier, OPENING_TIMES.tiers.length - 1))]!;
  const s = (ms: number): number => scale(ms, speed);
  return {
    rip: s(OPENING_TIMES.rip), charge: s(OPENING_TIMES.charge), burst: s(OPENING_TIMES.burst), deal: s(OPENING_TIMES.deal),
    dealStagger: s(OPENING_TIMES.dealStagger), revealStagger: s(OPENING_TIMES.revealStagger),
    tier: { ...t, charge: s(t.charge), flip: s(t.flip), flash: s(t.flash), splashAt: s(t.splashAt) },
  };
}

export const PACK_DEFAULTS = {
  shelf: { tiltX: 11, tiltY: 12, ease: 0.12, swayX: 3, swayY: 4.4, swayFreqX: 0.9, swayFreqY: 0.72, lift: 6, hoverScale: 1.03, pressLift: 2, pressScale: 0.99, aspect: 440 / 680 },
  stage: { tiltX: 6, tiltY: 7 },
  tear: { share: 0.42, min: 120, max: 240, complete: 0.94, release: 0.5, tapSlop: 8, lockDist: 4, line: 0.125, crackleFrom: 0.06 },
  motes: { narrow: 22, wide: 42, breakAt: 720, alpha: [0.16, 0.58] as [number, number], radius: [0.9, 2.8] as [number, number], rise: [0.14, 0.42] as [number, number], drift: 0.11, fps: 30, cyanAlpha: 0.85 },
  sparks: { burst: 96, max: 70 },
};

export type Phase = 'sealed' | 'charging' | 'burst' | 'cards' | 'revealed';
export interface OpeningState { phase: Phase; waited: boolean; ready: boolean; empty: boolean }
export type OpeningAction = { type: 'tear'; empty?: boolean } | { type: 'charged' } | { type: 'ready'; ready: boolean } | { type: 'burstEnd' } | { type: 'done' };
export const openingStart = (ready = true): OpeningState => ({ phase: 'sealed', waited: false, ready, empty: false });
/** phases advance strictly sealed, charging, burst, cards, revealed; charging leaves only when the charge time has passed and the art is ready */
export function openingStep(s: OpeningState, a: OpeningAction): OpeningState {
  const go = (n: OpeningState): OpeningState => (n.phase === 'charging' && n.waited && n.ready ? { ...n, phase: 'burst' } : n);
  switch (a.type) {
    case 'tear': return s.phase === 'sealed' ? (a.empty ? { ...s, phase: 'revealed', empty: true } : go({ ...s, phase: 'charging' })) : s;
    case 'charged': return s.phase === 'charging' ? go({ ...s, waited: true }) : s;
    case 'ready': return s.ready === a.ready ? s : go({ ...s, ready: a.ready });
    case 'burstEnd': return s.phase === 'burst' ? { ...s, phase: 'cards' } : s;
    case 'done': return s.phase === 'cards' ? { ...s, phase: 'revealed' } : s;
  }
}

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
export const tearTravel = (arenaWidth: number): number => Math.min(PACK_DEFAULTS.tear.max, Math.max(PACK_DEFAULTS.tear.min, arenaWidth * PACK_DEFAULTS.tear.share));
/** drag progress 0..1: horizontal travel only, either direction */
export const tearProgress = (dx: number, arenaWidth: number): number => clamp01(Math.abs(dx) / tearTravel(arenaWidth));
export const tearComplete = (progress: number): boolean => progress >= PACK_DEFAULTS.tear.complete;
/** on release: finish the tear, auto-rip (a tap), or spring back */
export const tearRelease = (progress: number, tap: boolean): 'complete' | 'rip' | 'reset' =>
  progress >= PACK_DEFAULTS.tear.release ? 'complete' : tap ? 'rip' : 'reset';

export interface MotesOpts { count?: number; colours: [string, string]; speed?: Speed; seed?: number }
const hs = (seed: number, i: number): number => (Math.imul(seed * 31 + i, 2654435761) >>> 0) / 4294967296;
/** a pure, seeded draw for effect-library `createAmbience`: drifting light motes (22 in a box under 720 px wide, else 42) */
export function motesDraw(o: MotesOpts): (ctx: CanvasRenderingContext2D, t: number, w: number, h: number) => void {
  const seed = o.seed ?? 1;
  const m = PACK_DEFAULTS.motes;
  return (ctx, t, w, h) => {
    if (stillSpeed(o.speed ?? 1) || w <= 0 || h <= 0) return;
    const n = o.count ?? (w < m.breakAt ? m.narrow : m.wide);
    const k = t / (1000 / 60);
    const H = h + 24;
    for (let i = 0; i < n; i += 1) {
      const r = (j: number): number => hs(seed, i * 16 + j);
      const vy = m.rise[0] + r(1) * (m.rise[1] - m.rise[0]);
      const s = (1 - r(2)) * H + vy * k;
      const cycle = Math.floor(s / H);
      const y = H - (s - cycle * H) - 12;
      const x0 = (cycle > 0 ? hs(seed, i * 977 + cycle) : r(0)) * w;
      const wob = Math.sin((t / 10000) * Math.PI * 2 + r(3) * 6.28) * 0.14 * k;
      const x = (((x0 + (r(4) - 0.5) * 2 * m.drift * k + wob) % w) + w) % w;
      const tw = 0.55 + 0.45 * (0.5 + 0.5 * Math.sin((t / 1000) * 1.9 + r(5) * 6.28));
      const cyan = i % 3 === 2;
      ctx.globalAlpha = (m.alpha[0] + r(6) * (m.alpha[1] - m.alpha[0])) * tw * (cyan ? m.cyanAlpha : 1);
      ctx.fillStyle = o.colours[cyan ? 1 : 0];
      ctx.beginPath();
      ctx.arc(x, y, m.radius[0] + r(7) * (m.radius[1] - m.radius[0]), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  };
}
