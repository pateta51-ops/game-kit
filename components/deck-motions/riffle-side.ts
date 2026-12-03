// K396: the side-view riffle (camera tilts edge-on, thumb-bent halves riffle, bridge, back to the pile). Ported from the
// approved riffle study (game-kit branch riffle-preview 610c8d6, tuners/src/riffle-side.mjs).
import { animatePile, cloneBack, ease, makeSurface, mix, phase, riffleCardCount, type PileMotion, type RiffleCards } from './riffle-surface.ts';

export interface RiffleSideOpts extends RiffleCards {
  speed?: number;
  orientation?: 'portrait' | 'landscape' | undefined;
  /** Seconds at speed 1: tilt in / split, riffle, bridge, tilt out / square. */
  durations?: readonly number[];
  back?: (top: HTMLElement) => HTMLElement;
}

export function riffleSide(deck: HTMLElement, {
  speed = 1,
  cards,
  drops,
  orientation,
  durations = [0.45, 1.35, 0.75, 0.45],
  back = cloneBack,
}: RiffleSideOpts = {}): PileMotion {
  const count = riffleCardCount({ cards, drops });
  const [enter = 0, riffleTime = 0, bridgeTime = 0, exit = 0] = durations;
  return animatePile(deck, { speed, durations }, (layer, { width, height }, top) => {
    const landscape = orientation ? orientation.toLowerCase() === 'landscape' : width > height;
    const length = Math.max(width, height);
    const depth = Math.min(width, height);
    const unit = length / 132;
    const pitch = 1.2;
    const segments = 7;
    const sliceWidth = 132 / segments;
    const plane = layer.ownerDocument.createElement('div');
    const shadow = layer.ownerDocument.createElement('div');
    const perspective = `perspective(${String(850 * unit)}px)`;
    plane.style.transformStyle = 'preserve-3d';
    Object.assign(shadow.style, {
      position: 'absolute',
      width: `${String(290 * unit)}px`,
      height: `${String(135 * unit)}px`,
      left: `${String(-145 * unit)}px`,
      top: `${String(-67.5 * unit)}px`,
      background: 'radial-gradient(ellipse, #070809be, transparent 69%)',
    });
    plane.append(shadow);
    layer.append(plane);
    let seed = 82;
    const levels = [0, 0];
    const packetCards = Array.from({ length: count }, (_, index) => {
      seed = Math.imul(seed, 1664525) + 1013904223 >>> 0;
      const { card, strips } = makeSurface(layer, top, back, length, depth, segments);
      const hand = drops?.[index] ?? index % 2;
      return { card, slices: strips, index, rank: levels[hand]!++, direction: hand * 2 - 1, jitter: seed / 4294967296 - 0.5, height: 0 };
    });
    const lighterHand = levels[0]! < levels[1]! ? -1 : 1;
    return (time) => {
      const out = phase(time - (enter + riffleTime + bridgeTime), exit);
      // Ease the last few degrees to rest and hold the flat pose for the final 5% of tilt-out.
      const tilt = ease(phase(time, enter)) * (1 - ease(out)) * (1 - ease((out - 0.75) / 0.2));
      const riffle = phase(time - enter, riffleTime);
      const bridge = phase(time - enter - riffleTime, bridgeTime);
      const camera = `${perspective} rotateX(${String(tilt * 79)}deg)`;
      plane.style.transform = camera;
      const rotation = `${camera} rotateZ(${String(landscape ? 0 : (1 - tilt) * 90)}deg)`;
      const split = ease(riffle / 0.24);
      const square = ease((bridge - 0.7) / 0.22);
      const tap = bridge === 1 ? 0 : Math.sin(Math.PI * ease((bridge - 0.91) / 0.09));
      for (const packet of packetCards) {
        const { card, slices, index, rank, direction, jitter } = packet;
        const releaseStart = 0.28 + 0.52 * (index + jitter * 0.66) / count;
        const release = ease((riffle - releaseStart) / 0.17);
        const arch = ease(bridge / 0.29) * (1 - ease((bridge - 0.32 - 0.19 * index / count) / 0.23));
        const x = direction * split * mix(78, 22, release) * (1 - square) + 2 * tap;
        const z = mix(index, rank, split * (1 - release)) * pitch * tilt;
        const curl = split * (1 - release) * (24 + rank * 0.65);
        const flutter = Math.sin(release * Math.PI * 2) * Math.sin(release * Math.PI) * (3 + 2 * jitter);
        const bend = (localX: number) => {
          const inner = 0.5 - direction * localX / 132;
          const crown = Math.max(0, 1 - ((x + localX) / (132 / 2 + 22)) ** 2);
          return curl * inner ** 3 + flutter * inner ** 2 + 39 * arch * crown;
        };
        // At the split, compare heights where the smaller packet's tip overlaps the other. During
        // release the held part of each card overlaps its pile. Both halves bridge at the crown.
        const tip = lighterHand * (Math.abs(x) - 66) - x;
        const overlap = split < 1 ? Math.max(-66, Math.min(66, tip)) : arch ? -x : direction * 33;
        packet.height = z + bend(overlap);
        let left = -132 / 2;
        let crownOffset = 0;
        for (const [segment, slice] of slices.entries()) {
          const start = -132 / 2 + segment * sliceWidth;
          const z0 = bend(start);
          const angle = Math.asin(Math.max(-0.86, Math.min(0.86, (bend(start + sliceWidth) - z0) / sliceWidth)));
          const run = sliceWidth * Math.cos(angle);
          // Keep the world-space crown at x=0 as bending shortens each strip's horizontal run.
          if (arch && x + start <= 0 && x + start + sliceWidth > 0) crownOffset = x + left - (x + start) * run / sliceWidth;
          slice.style.transform = `var(--riffle-pose) translate3d(${String(left * unit)}px, 0, ${String(z0 * unit)}px) rotateY(${String(-angle)}rad)`;
          left += run;
        }
        // Project on the strips themselves: WebKit flattens the bend before a parent's camera transform.
        card.style.setProperty('--riffle-pose', `${rotation} translate3d(${String((x - crownOffset) * unit)}px, ${String((count - index - 1) * 0.17 * (1 - tilt) * unit)}px, ${String(z * unit)}px)`);
      }
      packetCards.sort((a, b) => a.height - b.height || a.index - b.index);
      packetCards.forEach(({ card }, order) => { card.style.zIndex = String(order); });
      return bridge === 1 && tilt === 0;
    };
  });
}
