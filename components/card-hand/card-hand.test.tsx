import { readFileSync } from 'node:fs';
import type { ComponentProps } from 'react';
import { fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { KernelOption } from '../engine-core/index.ts';
import { useBoardPick, type Answer } from '../prompt-host/ui.ts';
import { fanOf, msAt, noteLaunch, playKeyframes, shiftOf, spreadOf, stepOf, takeLaunch } from './index.ts';
import { CardHand } from './ui.tsx';

const opts = (...ids: string[]): KernelOption[] => ids.map((id) => ({ id, enabled: !id.startsWith('-') }));
const prompt = (options: KernelOption[]) => ({ id: 1, kind: 'k', options, min: 1, max: 1 });

function Hand({ cards, answer, speed = 'instant' }: { cards: (string | null)[]; answer: Answer; speed?: number | 'instant' }) {
  const pick = useBoardPick(prompt(opts('a', '-b')), answer, { confirm: false });
  return <CardHand view={{ cards }} face={(id) => <i>{id}</i>} pick={pick} speed={speed} />;
}

function Hand2({ answer, ...rest }: { answer: Answer } & Partial<ComponentProps<typeof CardHand>>) {
  const pick = useBoardPick(prompt(opts('a', '-b')), answer, { confirm: false });
  return <CardHand view={{ cards: ['a', '-b'] }} face={(id) => <i>{id}</i>} pick={pick} speed="instant" cardLabel={(id) => 'card ' + id} {...rest} />;
}

afterEach(() => { delete (HTMLElement.prototype as { animate?: unknown }).animate; });

describe('card-hand (K218)', () => {
  it('fan arithmetic: arc capped, symmetric, drop = radius (1 - cos)', () => {
    expect(fanOf(0, 1)).toEqual({ k: 0, angle: 0, drop: 0 });
    expect(fanOf(0, 3).angle).toBe(-1.5);
    expect(fanOf(0, 9).angle).toBeCloseTo(-6);
    expect(fanOf(0, 15).angle).toBeCloseTo(-7);
    expect(fanOf(2, 5).drop).toBe(0);
    expect(fanOf(4, 5).drop).toBeCloseTo(20 * (1 - Math.cos((3 * Math.PI) / 180)));
    expect(fanOf(0, 3, { step: 2 }).angle).toBe(-2);
  });
  it('width fit, neighbour spread and clamp', () => {
    expect(stepOf(3, 1000, 100, 60)).toBe(60);
    expect(stepOf(11, 500, 100, 60, 0)).toBe(40);
    expect(stepOf(1, 500, 100, 60)).toBe(60);
    expect([0, 1, 2, 3, 4, 5].map((i) => spreadOf(i, 2))).toEqual([-0.65, -1, 0, 1, 0.65, 0.4]);
    expect(spreadOf(0, null)).toBe(0);
    expect(shiftOf(1, 2, 40, 100, 400)).toBe(40);
    expect(shiftOf(1, 2, 150, 100, 400)).toBe(0 + 200 - 50 - 300);
  });
  it('speed: none at 0, instant or reduced motion', () => {
    expect(msAt(280, 2, false)).toBe(140);
    expect(msAt(280, 0, false)).toBe(0);
    expect(msAt(280, 'instant', false)).toBe(0);
    expect(msAt(280, 1, true)).toBe(0);
  });
  it('K854 disables neighbour slide through its own hand hook', () => {
    const { container } = render(<CardHand view={{ cards: ['a'] }} face={(id) => id} disableNeighbourSlide />);
    const hand = container.querySelector('[data-part="hand"]');
    expect(hand).toHaveAttribute('data-no-neighbour-slide', '');
    expect(hand).not.toHaveAttribute('data-suppress-lift');
  });
  it('K854 reflects the game flag for suppressing lift', () => {
    const props = { view: { cards: ['a'] }, face: (id: string) => id };
    const { container, rerender } = render(<CardHand {...props} suppressLift />);
    const hand = container.querySelector('[data-part="hand"]');
    expect(hand).toHaveAttribute('data-suppress-lift', '');
    expect(hand).not.toHaveAttribute('data-no-neighbour-slide');
    rerender(<CardHand {...props} suppressLift={false} />);
    expect(hand).not.toHaveAttribute('data-suppress-lift');
  });
  it('K854 preserves the default fan markup and style with omitted or false controls', () => {
    const props = { view: { cards: ['a'] }, face: (id: string) => id, speed: 'instant' as const };
    const { container, rerender } = render(<CardHand {...props} />);
    const html = '<div data-part="hand" data-count="1" style="--hand-ms: 0ms;"><ol data-part="fan" data-drop-block="" style="--n: 1;"><li data-part="card" data-key="a" data-card="a" style="--i: 0; --k: 0; --rot: 0.00deg; --drop: 0.0000;"><button data-kit="true" type="button" data-part="strip"></button><div data-part="face">a</div></li></ol></div>';
    expect(container.innerHTML).toBe(html);
    rerender(<CardHand {...props} disableNeighbourSlide={false} suppressLift={false} />);
    expect(container.innerHTML).toBe(html);
  });
  it('K854 enables the anchored outline while a card has focus and lift is suppressed', () => {
    const style = document.createElement('style');
    style.textContent = readFileSync(`${import.meta.dirname}/card-hand.css`, 'utf8');
    document.head.appendChild(style);
    try {
      const props = { view: { cards: ['a', 'b'] }, face: (id: string) => id };
      const { container, rerender } = render(<CardHand {...props} suppressLift />);
      const focused = container.querySelector('button')!;
      const fan = container.querySelector('[data-part="fan"]')!;
      const anchors = [...style.sheet!.cssRules].find((entry): entry is CSSSupportsRule =>
        entry instanceof CSSSupportsRule && entry.conditionText === '(anchor-name: --a)');
      const rule = [...anchors!.cssRules].find((entry): entry is CSSStyleRule =>
        entry instanceof CSSStyleRule && entry.selectorText.endsWith('::after'));
      expect(rule?.style.outline.toLowerCase()).toBe('2px solid highlight');
      const selector = rule!.selectorText.replace(/::after$/, '');
      expect(fan.matches(selector)).toBe(false);
      focused.focus();
      expect(focused).toHaveFocus();
      expect(fan.matches(selector)).toBe(true);
      rerender(<CardHand {...props} />);
      expect(focused).toHaveFocus();
      expect(fan.matches(selector)).toBe(false);
    } finally {
      style.remove();
    }
  });
  it('K872 gives marked card buttons a cursor in both hand layouts', () => {
    const style = document.createElement('style');
    style.textContent = readFileSync(`${import.meta.dirname}/card-hand.css`, 'utf8');
    document.head.appendChild(style);
    try {
      const rules = [...style.sheet!.cssRules].filter((rule): rule is CSSStyleRule => rule instanceof CSSStyleRule);
      const pointer = rules.find((rule) => rule.style.cursor === 'pointer');
      const arrow = rules.find((rule) => rule.style.cursor === 'default');
      expect(pointer, 'hand pointer rule').toBeDefined();
      expect(arrow, 'hand default cursor rule').toBeDefined();

      const props = { answer: vi.fn<Answer>(), view: { cards: ['a', '-b', 'c'] } };
      const { container, rerender } = render(<Hand2 {...props} />);
      for (const layout of ['fan', 'grid'] as const) {
        rerender(<Hand2 {...props} layout={layout} />);
        const [legal, barred, unmarked] = container.querySelectorAll(`[data-part="${layout}"] button[data-part="strip"]`);
        expect(legal!.matches(pointer!.selectorText)).toBe(true);
        expect(barred!.matches(pointer!.selectorText)).toBe(false);
        expect(barred!.matches(arrow!.selectorText)).toBe(true);
        expect(unmarked!.matches(`${pointer!.selectorText}, ${arrow!.selectorText}`)).toBe(false);
      }
    } finally {
      style.remove();
    }
  });
  it('marks from the prompt, a tap answers through pick.tap', () => {
    const answer = vi.fn<Answer>();
    const { container } = render(<Hand cards={['a', '-b']} answer={answer} />);
    const cards = container.querySelectorAll('[data-part="card"]');
    expect(cards[0]).toHaveAttribute('data-mark', 'legal');
    expect(cards[1]).toHaveAttribute('data-mark', 'barred');
    fireEvent.click(cards[1]!.querySelector('button')!);
    expect(answer).not.toHaveBeenCalled();
    fireEvent.click(cards[0]!.querySelector('button')!);
    expect(answer).toHaveBeenCalledWith(['a'], 1);
  });
  it('a back has no id in the DOM, no button, no mark', () => {
    const { container } = render(<Hand cards={[null, null, 'secret-x']} answer={vi.fn()} />);
    const html = container.innerHTML;
    expect(html.match(/data-card=/g)).toHaveLength(1);
    const { container: c2 } = render(<CardHand view={{ count: 3 }} face={() => 'x'} />);
    expect(c2.querySelectorAll('[data-part="card"]')).toHaveLength(3);
    expect(c2.querySelectorAll('button')).toHaveLength(0);
    expect(c2.querySelectorAll('[data-card]')).toHaveLength(0);
    expect(c2.querySelectorAll('[data-part="back"]')).toHaveLength(3);
  });
  it('a new card rises in when animated, not at speed 0 or the first draw', () => {
    const animate = vi.fn();
    (HTMLElement.prototype as { animate?: unknown }).animate = animate;
    const face = (id: string) => id;
    const r = render(<CardHand view={{ cards: ['a'] }} face={face} speed={1} />);
    expect(animate).not.toHaveBeenCalled();
    r.rerender(<CardHand view={{ cards: ['a', 'b'] }} face={face} speed={1} />);
    expect(animate).toHaveBeenCalledTimes(1);
    r.rerender(<CardHand view={{ cards: ['a', 'b', 'c'] }} face={face} speed={0} />);
    expect(animate).toHaveBeenCalledTimes(1);
  });
  it('the play glide: a tap notes the card, takeLaunch gives it once', () => {
    const { container } = render(<Hand cards={['a']} answer={vi.fn()} speed={1} />);
    fireEvent.click(container.querySelector('button')!);
    expect(takeLaunch('a')).not.toBeNull();
    expect(takeLaunch('a')).toBeNull();
    noteLaunch('z', { left: 0, top: 0, width: 10, height: 10 }, 0);
    expect(takeLaunch('z', 5000)).toBeNull();
    expect(playKeyframes({ left: 0, top: 0, width: 10, height: 10 }, { left: 100, top: 0, width: 20, height: 20 })).toHaveLength(3);
  });
  it('K253 stripProps: game props land on the strip, its onClick is composed, the kit aria-label wins', () => {
    const answer = vi.fn<Answer>(); const mine = vi.fn();
    const { container } = render(<Hand2 answer={answer} stripProps={(id) => ({ title: 't' + id, 'aria-pressed': true, 'data-testid': 'pick', className: 'x', 'aria-label': 'no', onClick: mine })} />);
    const b = container.querySelector('button')!;
    expect(b).toHaveAttribute('title', 'ta'); expect(b).toHaveAttribute('aria-pressed', 'true'); expect(b).toHaveAttribute('data-testid', 'pick'); expect(b).toHaveClass('x');
    expect(b).toHaveAttribute('aria-label', 'card a');
    fireEvent.click(b);
    expect(mine).toHaveBeenCalledTimes(1); expect(answer).toHaveBeenCalledWith(['a'], 1);
  });
  it('K253 onTap: via and detail, replaces pick.tap, a double-click is ignored', () => {
    const answer = vi.fn<Answer>(); const tap = vi.fn();
    const { container } = render(<Hand2 answer={answer} onTap={tap} />);
    const b = container.querySelector('button')!;
    fireEvent.click(b, { detail: 0 });
    fireEvent.click(b, { detail: 1 });
    fireEvent.click(b, { detail: 2 });
    expect(tap.mock.calls).toEqual([['a', { via: 'key', detail: 0 }], ['a', { via: 'pointer', detail: 1 }]]);
    expect(answer).not.toHaveBeenCalled();
  });
  it('K253 markOf: mark and reason on the card and the strip title; dim stays selectable', () => {
    const tap = vi.fn();
    const { container } = render(<Hand2 answer={vi.fn()} onTap={tap} markOf={(id) => (id === '-b' ? { mark: 'dim', why: 'Not enough gold' } : undefined)} />);
    const c = container.querySelectorAll('[data-part="card"]')[1]!;
    expect(c).toHaveAttribute('data-mark', 'dim'); expect(c).toHaveAttribute('data-why', 'Not enough gold');
    const b = c.querySelector('button')!;
    expect(b).toHaveAttribute('title', 'Not enough gold'); expect(b).not.toHaveAttribute('aria-disabled');
    fireEvent.click(b);
    expect(tap).toHaveBeenCalledWith('-b', { via: 'key', detail: 0 });
    expect(container.querySelector('[data-part="card"]')).toHaveAttribute('data-mark', 'legal');
  });
  it('K253 faceEvents: the hand carries the opt-in hook, off by default', () => {
    const a = render(<CardHand view={{ cards: ['a'] }} face={() => 'x'} faceEvents />);
    expect(a.container.querySelector('[data-part="hand"]')).toHaveAttribute('data-face-events');
    const b = render(<CardHand view={{ cards: ['a'] }} face={() => 'x'} />);
    expect(b.container.querySelector('[data-part="hand"]')).not.toHaveAttribute('data-face-events');
  });
  it('K253 phoneTap all: any card, named or not, opens the sheet and answers nothing', () => {
    const answer = vi.fn<Answer>(); const sheet = vi.fn();
    const { container } = render(<Hand2 answer={answer} phone phoneTap="all" onSheet={sheet} />);
    const bs = container.querySelectorAll('button');
    fireEvent.click(bs[1]!); fireEvent.click(bs[0]!);
    expect(sheet.mock.calls).toEqual([['-b'], ['a']]);
    expect(answer).not.toHaveBeenCalled();
    const off = render(<Hand2 answer={answer} onSheet={sheet} />);
    fireEvent.click(off.container.querySelector('button')!);
    expect(answer).toHaveBeenCalledWith(['a'], 1);
    const noPick = render(<CardHand view={{ cards: ['z'] }} face={() => 'x'} phone phoneTap="all" onSheet={sheet} />);
    fireEvent.click(noPick.container.querySelector('button')!);
    expect(sheet).toHaveBeenLastCalledWith('z');
  });
  it('K253 onPointerDown is composed with drag and without', () => {
    const mine = vi.fn(); const down = vi.fn();
    const drag = { dragging: null, sourceProps: () => ({ 'data-drag': 'a', onPointerDown: down }), onClickCapture: vi.fn() } as unknown as NonNullable<ComponentProps<typeof CardHand>['drag']>;
    const a = render(<Hand2 answer={vi.fn()} drag={drag} stripProps={() => ({ onPointerDown: mine })} />);
    fireEvent.pointerDown(a.container.querySelector('button')!);
    expect(mine).toHaveBeenCalledTimes(1); expect(down).toHaveBeenCalledTimes(1);
    const b = render(<Hand2 answer={vi.fn()} stripProps={() => ({ onPointerDown: mine })} />);
    fireEvent.pointerDown(b.container.querySelector('button')!);
    expect(mine).toHaveBeenCalledTimes(2);
  });
  it('K253 onTap on the phone path: a double click is ignored, a barred card still reaches onTap', () => {
    const tap = vi.fn(); const sheet = vi.fn();
    const { container } = render(<Hand2 answer={vi.fn()} onTap={tap} phone phoneTap="all" onSheet={sheet} />);
    const b = container.querySelector('button')!;
    fireEvent.click(b, { detail: 2 });
    expect(sheet).not.toHaveBeenCalled();
    fireEvent.click(b, { detail: 1 });
    expect(sheet).toHaveBeenCalledTimes(1);
    const r = render(<Hand2 answer={vi.fn()} onTap={tap} />);
    fireEvent.click(r.container.querySelectorAll('button')[1]!, { detail: 1 });
    expect(tap).toHaveBeenCalledWith('-b', { via: 'pointer', detail: 1 });
  });
  it('K253 faceEvents: a child in the face is reachable and the strip click still works; kit props beat game props', () => {
    const hover = vi.fn(); const answer = vi.fn<Answer>();
    const { container } = render(<Hand2 answer={answer} faceEvents face={() => <b onPointerEnter={hover}>f</b>} stripProps={() => ({ type: 'submit', 'data-part': 'x' } as never)} />);
    fireEvent.pointerEnter(container.querySelector('b')!);
    expect(hover).toHaveBeenCalled();
    const b = container.querySelector('button')!;
    expect(b).toHaveAttribute('type', 'button'); expect(b).toHaveAttribute('data-part', 'strip');
    fireEvent.click(b);
    expect(answer).toHaveBeenCalledWith(['a'], 1);
  });
});
