import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMotionPlayer, createVerbs } from '../motion-frame/player.ts';
import { dealFrom, finishDeckMotions, registerRiffle, riffle, riffleSide, riffleTop, shuffleDecks, type RiffleVerbOpts } from './ui.ts';

const rect = { left: 0, top: 0, width: 10, height: 14 } as DOMRect;
const made: { frames: Keyframe[]; opts: KeyframeAnimationOptions }[] = [];

const setup = () => {
  document.body.innerHTML = '<div data-pile="deck"><i></i></div><div id="slot"></div>';
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(rect);
  HTMLElement.prototype.animate = function (this: HTMLElement, frames: Keyframe[], opts: KeyframeAnimationOptions) {
    let ok!: () => void;
    const finished = new Promise<Animation>((r) => { ok = () => { r(a); }; });
    const a = { finished, effect: { target: this }, finish: () => { ok(); } } as unknown as Animation;
    made.push({ frames, opts });
    return a;
  };
};
// K396: a fake frame clock and canvas (jsdom has neither WebGL2 nor a 2D context): `frame(ms)` draws the riffle at ms.
let next: FrameRequestCallback | undefined;
const asked: string[] = [];
const drawn: unknown[][] = [];
const frame = (ms: number) => { const f = next; next = undefined; f?.(ms); };
const fakeCanvas = (transforms: number[][] = []) => {
  next = undefined;
  asked.length = 0;
  drawn.length = 0;
  vi.spyOn(window.performance, 'now').mockReturnValue(0);
  window.requestAnimationFrame = (f) => { next = f; return 1; };
  window.cancelAnimationFrame = () => { next = undefined; };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement, type: string, opts?: unknown) {
    asked.push(type);
    askedOpts.push(opts);
    if (type !== '2d') return null;
    const target = { canvas: this, drawImage: (...a: unknown[]) => { drawn.push(a); },
      setTransform: (...args: number[]) => { transforms.push(args); } } as Record<string, unknown>;
    return new Proxy(target, { get: (t, k: string) => k in t ? t[k] : () => ({ addColorStop: () => undefined }), set: () => true }) as never;
  } as never);
};
const askedOpts: unknown[] = [];
const layer = () => document.querySelector('[data-riffle-motion="deck"]');
afterEach(() => { made.length = 0; vi.restoreAllMocks(); });

const slot = () => document.getElementById('slot');

describe('deck-motions DOM', () => {
  it('flies a face-down card out as a back and a face, and removes the stand-ins when finished', async () => {
    setup();
    const d = dealFrom([{ id: 'c1', dir: 'out', pile: 'deck', at: slot, faceDown: true }], { speed: 1 });
    expect(made).toHaveLength(2);
    expect(document.querySelectorAll('[data-motion-standin]')).toHaveLength(2);
    finishDeckMotions();
    await d.done;
    expect(document.querySelectorAll('[data-motion-standin]')).toHaveLength(0);
  });
  it('turns over side to side by default and top to bottom with axis y', () => {
    setup();
    dealFrom([{ id: 'c1', dir: 'out', pile: 'deck', at: slot, faceDown: true }], { speed: 1 });
    expect(String(made[0]?.frames.at(-1)?.transform)).toContain('rotateY(90deg)');
    made.length = 0;
    dealFrom([{ id: 'c1', dir: 'out', pile: 'deck', at: slot, faceDown: true }], { speed: 1, axis: 'y' });
    expect(String(made[0]?.frames.at(-1)?.transform)).toContain('rotateX(90deg)');
    expect(String(made[1]?.frames[0]?.transform)).toContain('rotateX(-90deg)');
    finishDeckMotions();
  });
  it('turns the other way with direction -1', () => {
    setup();
    dealFrom([{ id: 'c1', dir: 'out', pile: 'deck', at: slot, faceDown: true }], { speed: 1, direction: -1 });
    expect(String(made[0]?.frames.at(-1)?.transform)).toContain('rotateY(-90deg)');
    expect(String(made[1]?.frames[0]?.transform)).toContain('rotateY(90deg)');
    finishDeckMotions();
  });
  it('K406: a face-down pile deals face down, then turns over (faceDown unset)', () => {
    setup();
    dealFrom([{ id: 'c1', dir: 'out', pile: 'deck', at: slot }], { speed: 1 });
    expect(made).toHaveLength(2);
    const [back, face] = made.map((m) => m.frames);
    expect(back![0]).toMatchObject({ opacity: 1 });
    expect(String(back![0]!.transform)).toContain('rotateY(0deg)');
    expect(face![0]).toMatchObject({ opacity: 0 });
    expect(face!.at(-1)).toMatchObject({ opacity: 1 });
    expect(String(face!.at(-1)!.transform)).toContain('rotateY(0deg)');
    finishDeckMotions();
  });
  it('K406: a pile marked face down turns even with faceDown false; one marked face up opts out', () => {
    setup();
    document.querySelector('[data-pile=deck]')!.setAttribute('data-face', 'down');
    dealFrom([{ id: 'c1', dir: 'out', pile: 'deck', at: slot, faceDown: false }], { speed: 1 });
    expect(made).toHaveLength(2);
    made.length = 0;
    document.querySelector('[data-pile=deck]')!.setAttribute('data-face', 'up');
    dealFrom([{ id: 'c1', dir: 'out', pile: 'deck', at: slot }], { speed: 1 });
    expect(made).toHaveLength(1);
    finishDeckMotions();
  });
  it('K406: the deck cycle turns the card face down on its way in, then it vanishes', () => {
    setup();
    dealFrom([{ id: 'c1', dir: 'in', pile: 'deck', at: slot, faceDown: true }], { speed: 1 });
    expect(made).toHaveLength(2);
    expect(made[0]!.frames[0]).toMatchObject({ opacity: 1 });
    expect(made[1]!.frames.at(-1)).toMatchObject({ opacity: 0 });
    expect(String(made[1]!.frames.at(-1)!.transform)).toContain('rotateY(0deg)');
    finishDeckMotions();
  });
  it('K406: the flip takes lift, perspective and its share of the travel', () => {
    setup();
    dealFrom([{ id: 'c1', dir: 'out', pile: 'deck', at: slot }], { speed: 1, flipLift: 1.2, perspective: 500, flipStart: 0.1, flipEnd: 0.5 });
    const back = made[0]!.frames;
    expect(back.map((k) => k.offset)).toContain(0.1);
    expect(String(back.find((k) => k.offset === 0.3)!.transform)).toMatch(/scale\(1\.2\) perspective\(500px\) rotateY\(90deg\)/);
    finishDeckMotions();
  });
  it('K443: dealFrom takes its timing; defaults stay 520/90', () => {
    setup();
    const two = [{ id: 'a', dir: 'out' as const, pile: 'deck', at: slot, faceDown: false }, { id: 'b', dir: 'out' as const, pile: 'deck', at: slot, faceDown: false }];
    dealFrom(two, { speed: 1 });
    expect(made.map((x) => [x.opts.duration, x.opts.delay])).toEqual([[520, 0], [520, 90]]);
    made.length = 0;
    dealFrom(two, { speed: 1, dealMs: 680, staggerMs: 190 });
    expect(made.map((x) => [x.opts.duration, x.opts.delay])).toEqual([[680, 0], [680, 190]]);
    finishDeckMotions();
  });
  it('K443: a move starts from a tilt and a scale and rests at its own turn (flat and turning)', () => {
    setup();
    dealFrom([{ id: 'a', dir: 'out', pile: 'deck', at: slot, faceDown: false, from: { x: 5, y: -4, tilt: 9, scale: 0.9 }, turn: -4 }], { speed: 1 });
    const fr = made[0]!.frames;
    expect(String(fr[0]!.transform)).toBe('translate(5px, -4px) scale(0.9, 0.9) rotate(9deg)');
    expect(String(fr.at(-1)!.transform)).toBe('translate(0px, 0px) scale(1, 1) rotate(-4deg)');
    made.length = 0;
    dealFrom([{ id: 'a', dir: 'out', pile: 'deck', at: slot, faceDown: true, from: { tilt: 9, scale: 0.9 }, turn: -4 }], { speed: 1, liftCurve: () => 1, flipLift: 1.07 });
    expect(String(made[0]!.frames[0]!.transform)).toContain('rotate(9deg)');
    expect(String(made[1]!.frames.at(-1)!.transform)).toContain('rotate(-4deg)');
    expect(String(made[0]!.frames.find((k) => k.offset === 0.5)!.transform)).toContain('scale(1.07)');
    finishDeckMotions();
  });
  it('plays nothing at speed 0', async () => {
    setup();
    await dealFrom([{ id: 'c1', dir: 'out', pile: 'deck', at: slot, faceDown: false }], { speed: 0 }).done;
    expect(made).toHaveLength(0);
  });
  it('finishing cancels the pending riffle: none starts later', async () => {
    vi.useFakeTimers();
    setup();
    const d = dealFrom([{ id: 'c1', dir: 'in', pile: 'deck', at: slot, faceDown: true }], { speed: 1, shuffled: ['deck'] });
    const n = made.length;
    finishDeckMotions();
    await d.done;
    vi.advanceTimersByTime(5000);
    expect(made).toHaveLength(n);
    vi.useRealTimers();
  });
  it('K396: riffles the top view by default: 20 cards, RIFFLE_MS in all, the deck hidden then restored', async () => {
    setup();
    fakeCanvas();
    const deck = document.querySelector<HTMLElement>('[data-pile=deck]')!;
    let over = false;
    const p = riffle(deck, 1).then(() => { over = true; });
    expect(layer()?.querySelector('canvas')).not.toBeNull();
    expect(drawn).toHaveLength(20);
    expect(deck.style.visibility).toBe('hidden');
    frame(2199);
    expect(layer()).not.toBeNull();
    frame(2200);
    await p;
    expect(over).toBe(true);
    expect(layer()).toBeNull();
    expect(deck.hasAttribute('style')).toBe(false);
  });
  it('K396: takes cards, durations and speed', () => {
    setup();
    fakeCanvas();
    const deck = document.querySelector<HTMLElement>('[data-pile=deck]')!;
    void riffle(deck, 2, { cards: 8, durations: [100, 200, 300, 400] });
    expect(drawn).toHaveLength(8);
    frame(1999);
    expect(layer()).not.toBeNull();
    frame(2000);
    expect(layer()).toBeNull();
  });
  it('K396: one riffle per deck at a time; finishDeckMotions restores the deck at once', async () => {
    setup();
    fakeCanvas();
    const deck = document.querySelector<HTMLElement>('[data-pile=deck]')!;
    deck.style.color = 'red';
    const p = riffle(deck, 1);
    expect(riffle(deck, 1, { view: 'side' })).toBe(p);
    expect(document.querySelectorAll('[data-riffle-motion]')).toHaveLength(1);
    finishDeckMotions();
    await p;
    expect(layer()).toBeNull();
    expect(deck.style.visibility).toBe('');
    expect(deck.style.color).toBe('red');
    expect(next).toBeUndefined();
  });
  it('K396: still at speed 0 and under reduced motion', async () => {
    setup();
    fakeCanvas();
    const deck = document.querySelector<HTMLElement>('[data-pile=deck]')!;
    await riffle(deck, 0);
    window.matchMedia = ((q: string) => ({ matches: q.includes('reduce') })) as never;
    await riffle(deck, 1);
    Reflect.deleteProperty(window, 'matchMedia');
    expect(asked).toHaveLength(0);
    expect(layer()).toBeNull();
  });
  it('K396: the side view turns a portrait deck, not a landscape one, and draws the game back', () => {
    setup();
    fakeCanvas();
    const deck = document.querySelector<HTMLElement>('[data-pile=deck]')!;
    const back = vi.fn(() => Object.assign(document.createElement('b'), { className: 'mine' }));
    void riffle(deck, 1, { view: 'side', back });
    expect(back).toHaveBeenCalledWith('deck', rect);
    expect(layer()?.querySelectorAll('b.mine')).toHaveLength(20 * 7);
    expect(layer()?.innerHTML).toContain('rotateZ(90deg)');
    finishDeckMotions();
    void riffle(deck, 1, { view: 'side', orientation: 'landscape' });
    expect(layer()?.innerHTML).toContain('rotateZ(0deg)');
    expect(layer()?.querySelector('canvas')).toBeNull();
    finishDeckMotions();
  });
  it('K706: the top view asks for an antialiased WebGL2 canvas; side strips carry a transparent outline', () => {
    setup();
    fakeCanvas();
    askedOpts.length = 0;
    const deck = document.querySelector<HTMLElement>('[data-pile=deck]')!;
    void riffle(deck, 1);
    expect(askedOpts).toContainEqual(expect.objectContaining({ antialias: true }));
    finishDeckMotions();
    void riffle(deck, 1, { view: 'side' });
    const strip = layer()!.querySelector<HTMLElement>('div[style*="overflow"]')!;
    expect(strip.style.outline).toContain('transparent');
    finishDeckMotions();
  });
  it('K396: the top view falls back to 2D canvas strips without WebGL2', () => {
    setup();
    fakeCanvas();
    void riffle(document.querySelector<HTMLElement>('[data-pile=deck]')!, 1);
    expect(asked).toContain('webgl2');
    expect(asked.at(-1)).toBe('2d');
    expect(drawn.length).toBeGreaterThan(0);
    finishDeckMotions();
  });
  it('K835: bakes an indexed back once per card and paints every bent strip from its card', () => {
    setup();
    fakeCanvas();
    const faces: HTMLCanvasElement[] = [];
    const indices: number[] = [];
    void riffle(document.querySelector<HTMLElement>('[data-pile=deck]')!, 1, { cards: 5,
      topBack: (ctx, _w, _h, index) => { faces.push(ctx.canvas); indices.push(index); } });
    drawn.length = 0;
    frame(200);
    expect(indices).toEqual([0, 1, 2, 3, 4]);
    expect(new Set(faces).size).toBe(5);
    expect(drawn.map(([source]) => faces.indexOf(source as HTMLCanvasElement)))
      .toEqual(indices.flatMap(index => Array<number>(10).fill(index)));
    finishDeckMotions();
  });
  it('K835: cycles a mixed list of image and draw backs by physical index', () => {
    setup();
    fakeCanvas();
    const image = document.createElement('img');
    const indices: number[] = [];
    const painted: HTMLCanvasElement[] = [];
    void riffle(document.querySelector<HTMLElement>('[data-pile=deck]')!, 1, { cards: 5,
      topBack: [image, (ctx, _w, _h, index) => { indices.push(index); painted.push(ctx.canvas); }] });
    expect(indices).toEqual([1, 3]);
    expect(drawn.filter(([source]) => source === image)).toHaveLength(3);
    const sources = drawn.slice(-5).map(([source]) => source);
    expect(new Set(sources).size).toBe(5);
    expect(sources[1]).toBe(painted[0]);
    expect(sources[3]).toBe(painted[1]);
    finishDeckMotions();
  });
  it('K835: keeps a single back bake and the original top-view draw commands', () => {
    setup();
    const transforms: number[][] = [];
    fakeCanvas(transforms);
    const back = vi.fn((_ctx: CanvasRenderingContext2D, _w: number, _h: number) => {});
    const deck = document.querySelector<HTMLElement>('[data-pile=deck]')!;
    void riffle(deck, 1, { topBack: back });
    for (const time of [200, 950, 1600, 2199]) frame(time);
    expect(back.mock.calls).toEqual([[expect.anything(), rect.width, rect.height]]);
    expect(new Set(drawn.map(([source]) => source)).size).toBe(1);
    const commands = JSON.stringify([transforms, drawn.map(args => args.slice(1))]);
    expect(createHash('sha256').update(commands).digest('hex')).toBe('ed2a807a2ea7d168370f0f28ea0bd585fca6aeac1f52e67b3dee4ba07aa59c74');
    finishDeckMotions();
    const image = document.createElement('img');
    drawn.length = 0;
    void riffle(deck, 1, { topBack: image });
    expect(drawn.filter(([source]) => source === image)).toHaveLength(1);
    expect(new Set(drawn.slice(1).map(([source]) => source)).size).toBe(1);
    finishDeckMotions();
  });
  it('K836: paints each portrait side card as a group at 950 ms and through the shuffle', () => {
    setup();
    fakeCanvas();
    void riffle(document.querySelector<HTMLElement>('[data-pile=deck]')!, 1, {
      view: 'side', orientation: 'portrait', cards: 18, back: () => document.createElement('b'),
    });
    for (const time of [950, 1100, 1500, 2050]) {
      frame(time);
      const strips = Array.from(layer()!.querySelectorAll('b'), face => face.parentElement!);
      expect(strips).toHaveLength(18 * 7);
      // A flat ancestor composites its 3D descendants together at one depth.
      const groups = strips.map(strip => {
        let group = strip.parentElement!;
        while (group.style.transformStyle === 'preserve-3d') group = group.parentElement!;
        return group;
      });
      expect(new Set(groups).size).toBe(18);
      for (let i = 0; i < strips.length; i += 7) {
        expect(groups.slice(i, i + 7).every(group => group === groups[i])).toBe(true);
      }
    }
    finishDeckMotions();
  });
  it('K839: the flat side pile keeps its top card at depth 0, so it does not snap at the start or the end', () => {
    setup();
    fakeCanvas();
    void riffle(document.querySelector<HTMLElement>('[data-pile=deck]')!, 1, {
      view: 'side', orientation: 'portrait', cards: 18, back: () => document.createElement('b'),
    });
    for (const time of [0, 2199]) {
      frame(time);
      const top = layer()!.lastElementChild as HTMLElement;
      const z = Number(/translate3d\([^,]+, [^,]+, ([^)]+)px\)$/.exec(top.style.getPropertyValue('--riffle-pose'))?.[1]);
      expect(Math.abs(z)).toBeLessThan(0.01);
    }
    finishDeckMotions();
  });
  it.each([
    { drops: '0110010111001000110101100', higher: 21, lower: 25 },
    { drops: '', higher: 22, lower: 24 },
  ])('K840: paints released card $higher above $lower until the latter rises past it', ({ drops, higher, lower }) => {
    setup();
    fakeCanvas();
    void riffle(document.querySelector<HTMLElement>('[data-pile=deck]')!, 1, {
      view: 'side', cards: 25, durations: [450, 1350, 750, 450],
      drops: drops ? Array.from(drops, hand => hand === '0' ? 0 : 1) : undefined,
    });
    const order = (card: number) => Number((layer()!.children[card] as HTMLElement).style.zIndex);
    frame(1590);
    expect(order(higher)).toBeGreaterThan(order(lower));
    frame(1800);
    expect(order(lower)).toBeGreaterThan(order(higher));
    finishDeckMotions();
  });
  it.each([{ drops: '0001000', tip: 4 }, { drops: '1000000', tip: 1 }])('K840: paints the raised split tip of card $tip over the other packet', ({ drops, tip }) => {
    setup();
    fakeCanvas();
    void riffle(document.querySelector<HTMLElement>('[data-pile=deck]')!, 1, {
      view: 'side', durations: [450, 1350, 750, 450], drops: Array.from(drops, hand => hand === '0' ? 0 : 1),
    });
    frame(585);
    const groups = layer()!.children;
    expect(Number((groups[tip] as HTMLElement).style.zIndex)).toBeGreaterThan(Number((groups[7] as HTMLElement).style.zIndex));
    finishDeckMotions();
  });
  it('paints the flat side pile before handing back the real deck even after a dropped frame', () => {
    setup();
    fakeCanvas();
    const deck = document.querySelector<HTMLElement>('[data-pile=deck]')!;
    void riffle(deck, 1, { view: 'side' });
    const top = layer()!.lastElementChild as HTMLElement;
    const pose = () => top.style.getPropertyValue('--riffle-pose');
    const flat = pose();
    frame(2035);
    expect(pose()).not.toBe(flat);
    frame(2210);
    expect(top.isConnected).toBe(true);
    expect(pose()).toBe(flat);
    frame(2227);
    expect(layer()).toBeNull();
  });
  it('K840: uses alternating halves for every side-view phase without drops', () => {
    setup();
    fakeCanvas();
    const frames = (drops?: readonly (0 | 1)[]) => {
      void riffle(document.querySelector<HTMLElement>('[data-pile=deck]')!, 1, { view: 'side', drops });
      const poses = [0, 200, 950, 1600, 2199].map(time => {
        frame(time);
        return layer()!.innerHTML;
      });
      finishDeckMotions();
      return poses;
    };
    expect(frames()).toEqual(frames(Array.from({ length: 20 }, (_, i) => i % 2 === 0 ? 0 : 1)));
  });
  it.each(['top', 'side'] as const)('K840: the %s cut stacks final indices in their supplied halves', view => {
    setup();
    const transforms: number[][] = [];
    fakeCanvas(transforms);
    const drops = [0, 0, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0] as const;
    void riffle(document.querySelector<HTMLElement>('[data-pile=deck]')!, 1, {
      view, drops, cards: drops.length, durations: [100, 1000, 100, 100],
    });
    transforms.length = 0;
    frame(view === 'top' ? 100 : 340); // Side view tilts in, then splits over the first 24% of the riffle.
    const cards = view === 'top'
      ? transforms.filter((_, i) => i % 10 === 0).map((matrix, index) => ({
          index, hand: Number(matrix[2]! > 0), height: -matrix[5]!,
        }))
      : [...layer()!.children].slice(1).map((card, index) => {
          const pose = (card as HTMLElement).style.getPropertyValue('--riffle-pose');
          const [, x, z] = /translate3d\(([^,]+)px, [^,]+, ([^)]+)px\)/.exec(pose)!;
          return { index, hand: Number(Number(x) > 0), height: Number(z) };
        });
    expect(cards.map(card => card.hand)).toEqual(drops);
    const stacks = [0, 1].map(hand => cards.filter(card => card.hand === hand).sort((a, b) => a.height - b.height));
    expect(stacks.map(stack => stack.map(card => card.index))).toEqual([[0, 1, 3, 6, 8, 11], [2, 4, 5, 7, 9, 10]]);
    for (const [hand, stack] of stacks.entries()) {
      // At the split the first strip rises by one pitch per level, plus the right half's bent inner edge.
      const pitch = view === 'side' ? rect.height / 132 * 1.2
        : rect.width * (0.092 / (drops.length - 1) + hand * 0.49 * 0.1 / drops.length * Math.cos(14 * Math.PI / 180));
      stack.forEach((card, level) => expect(card.height - stack[0]!.height).toBeCloseTo(level * pitch, 8));
    }
    finishDeckMotions();
  });
  it('K840: changing the cut keeps each top-view card on its seeded release beat', () => {
    setup();
    fakeCanvas();
    const deck = document.querySelector<HTMLElement>('[data-pile=deck]')!;
    const releases = (drops?: readonly (0 | 1)[]) => {
      const faces: HTMLCanvasElement[] = [];
      void riffle(deck, 1, { cards: 6, drops, topBack: (ctx, _w, _h, i) => { faces[i] = ctx.canvas; } });
      const flat = Array.from({ length: 24 }, (_, i) => {
        drawn.length = 0;
        frame(400 + i * 35);
        // A released card lies flat and draws as one quad.
        return faces.map(face => drawn.filter(([source]) => source === face).length === 1);
      });
      finishDeckMotions();
      return flat;
    };
    expect(releases([1, 1, 1, 1, 0, 1])).toEqual(releases());
  });
  it.each([{ render: riffleTop }, { render: riffleSide }])('K840: $render.name refuses invalid drops before hiding the pile', ({ render }) => {
    setup();
    fakeCanvas();
    const deck = document.querySelector<HTMLElement>('[data-pile=deck]')!;
    expect(() => render(deck, { drops: [0, 1], cards: 2.1 })).toThrow(/drops.*length.*cards/i);
    expect(() => render(deck, { drops: [0, 2, 1] as never })).toThrow(/drops.*0 or 1/i);
    for (const drops of [[], [0, 0], [1]] as const) expect(() => render(deck, { drops })).toThrow(/drops.*both halves/i);
    expect(layer()).toBeNull();
  });
  it('K840: refuses invalid drops before scheduling deal or verb animations', () => {
    setup();
    const options = { drops: [1, 1] as const, shuffled: ['deck'] };
    expect(() => dealFrom([{ id: 'a', dir: 'in', pile: 'deck', at: slot }], options)).toThrow(/drops.*both halves/i);
    expect(() => registerRiffle(createVerbs(), options)).toThrow(/drops.*both halves/i);
    expect(made).toHaveLength(0);
  });
  it('K840: refuses an invalid cut even when the riffle is skipped', () => {
    setup();
    const deck = document.querySelector<HTMLElement>('[data-pile=deck]')!;
    const options = { drops: [0] as const };
    expect(() => riffle(deck, 0, options)).toThrow(/drops.*both halves/i);
    expect(() => shuffleDecks([], 1, options)).toThrow(/drops.*both halves/i);
  });
  it('K840: dealFrom passes drops to shuffleDecks and keeps custom riffle timing', async () => {
    vi.useFakeTimers();
    try {
      setup();
      fakeCanvas();
      const deal = dealFrom([{ id: 'a', dir: 'in', pile: 'deck', at: slot }], {
        shuffled: ['deck'], drops: [1, 0, 1, 1], durations: [100, 200, 300, 400],
      });
      expect(deal.plan.dealAt - deal.plan.shuffleAt).toBe(1000);
      vi.advanceTimersByTime(deal.plan.shuffleAt);
      expect(drawn).toHaveLength(4);
      finishDeckMotions();
      await deal.done;
    } finally { vi.useRealTimers(); }
  });
});

describe('riffle verb', () => {
  const play = (opts?: RiffleVerbOpts, natural = false, speed: number | 'instant' = 0.5, actor = 'deck', extra: Record<string, unknown> = {}) => {
    const verbs = createVerbs();
    registerRiffle(verbs, opts);
    const player = createMotionPlayer({
      verbs, stages: { default: () => [0, 0, 10, 14] }, speed: () => speed, context: undefined,
      specs: { shuffle: { id: 'shuffle', steps: [{ t: 0, dur: 1000, actor, do: 'riffle', natural, ...extra }] } },
    });
    player.play('shuffle');
    vi.advanceTimersByTime(0);
    return player;
  };
  const deck = () => document.querySelector<HTMLElement>('[data-pile=deck]')!;
  const atRest = () => {
    expect(deck().style.visibility).toBe('');
    expect(document.querySelectorAll('[data-motion-standin], [data-riffle-motion]')).toHaveLength(0);
  };

  afterEach(() => { vi.useRealTimers(); });

  it('K396: riffles the pile for the scaled call duration and restores it at the step end', () => {
    vi.useFakeTimers();
    setup();
    fakeCanvas();
    play();
    expect(deck().style.visibility).toBe('hidden');
    frame(499);
    expect(layer()).not.toBeNull();
    frame(500);
    expect(layer()).toBeNull();
    play();
    vi.advanceTimersByTime(500);
    atRest();
  });

  it('uses natural timing with a custom pile resolver and restores the pile on skip', () => {
    vi.useFakeTimers();
    setup();
    const resolvePile = vi.fn(deck);
    fakeCanvas();
    const player = play({ resolvePile }, true, 1, 'draw');
    expect(resolvePile).toHaveBeenCalledWith('draw');
    frame(2199);
    expect(layer()).not.toBeNull();
    expect(deck().style.visibility).toBe('hidden');
    player.skipAll();
    atRest();
  });

  it('does nothing at instant speed', () => {
    vi.useFakeTimers();
    setup();
    const resolvePile = vi.fn(deck);
    play({ resolvePile }, true, 'instant');
    expect(resolvePile).not.toHaveBeenCalled();
    expect(made).toHaveLength(0);
    atRest();
  });
  it('K840: registerRiffle takes the card count from drops', () => {
    vi.useFakeTimers();
    setup();
    fakeCanvas();
    const player = play({ view: 'side', drops: [0, 1, 1] });
    expect(layer()!.children).toHaveLength(4); // Shadow plane and three card groups.
    player.skipAll();
    atRest();
  });

  it('K458: a step shake overrides the registration shake', () => {
    vi.useFakeTimers();
    setup();
    const player = play({ shake: { degrees: 4, pixels: 3 } }, false, 0.5, 'deck', { shake: { degrees: 8, pixels: 5 } });
    expect(made[0]?.frames[1]).toEqual({ transform: 'rotate(-8deg) translateX(-5px)', easing: 'ease-in-out' });
    player.skipAll();
    atRest();
  });

  it('can shake the visible stack with Imperium offsets', () => {
    vi.useFakeTimers();
    setup();
    const player = play({ shake: { degrees: 4, pixels: 3 } });
    expect(made).toEqual([{
      frames: [
        { transform: 'none' },
        { transform: 'rotate(-4deg) translateX(-3px)' },
        { transform: 'rotate(4deg) translateX(3px)' },
        { transform: 'rotate(-2deg)' },
        { transform: 'none' },
      ].map((frame) => ({ ...frame, easing: 'ease-in-out' })),
      opts: { duration: 500 },
    }]);
    player.skipAll();
    atRest();
  });
});
