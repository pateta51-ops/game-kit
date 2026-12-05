import { readFileSync } from 'node:fs';
import type { ComponentProps } from 'react';
import { fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HAND_MS, RISE_MS } from './fan.ts';
import { riseKeyframes } from './glide.ts';
import { CardHand } from './ui.tsx';

const five = ['a', 'b', 'c', 'd', 'e'];
const three = ['c', 'd', 'e'];
const face = (id: string) => id;
type Options = Pick<ComponentProps<typeof CardHand>, 'speed' | 'layout' | 'onTap'> & { refan?: boolean; width?: number };
const hand = (cards: string[], { width = 520, ...options }: Options = { refan: true }) =>
  <section style={{ width }}><CardHand view={{ cards }} face={face} {...options} /></section>;

const cancel = vi.fn();
const animate = vi.fn<(frames: Keyframe[], timing: KeyframeAnimationOptions) => unknown>(() => ({ cancel }));
const motion = (card: string, part = 'face') => {
  const index = animate.mock.contexts.findIndex((context) => context instanceof HTMLElement &&
    context.dataset['part'] === part && context.closest('[data-card]')?.getAttribute('data-card') === card);
  return animate.mock.calls[index];
};
const currentOffset = new Map<string, { translate: string; rotate: string }>();

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  Object.defineProperty(HTMLElement.prototype, 'animate', { configurable: true, value: animate });
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    return new DOMRect(50, 20, parseFloat(this.parentElement?.style.width ?? '') || 520, 140);
  });
  const computed = window.getComputedStyle.bind(window);
  vi.spyOn(window, 'getComputedStyle').mockImplementation((node) => {
    const style = computed(node);
    if (node instanceof HTMLElement && node.dataset['part'] === 'card') {
      style.left = `${String(210 + 64 * Number(node.style.getPropertyValue('--k')))}px`;
      style.width = '100px';
    }
    if (node instanceof HTMLElement && node.dataset['part'] === 'face') {
      Object.assign(style, currentOffset.get(node.parentElement?.dataset['card'] ?? ''));
    }
    return style;
  });
});

afterEach(() => {
  Reflect.deleteProperty(HTMLElement.prototype, 'animate');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  animate.mockClear();
  cancel.mockClear();
  currentOffset.clear();
});

describe('K873 card-hand refan', () => {
  it('glides the three surviving faces from their old x, drop and angle over HAND_MS', () => {
    const { rerender } = render(hand(five));
    expect(animate).not.toHaveBeenCalled();
    rerender(hand(three));
    expect(animate).toHaveBeenCalledTimes(3);
    for (const [index, card] of three.entries()) {
      const [frames, timing] = motion(card)!;
      const [start, end] = frames;
      const [x, y] = (start!.translate as string).split(' ').map(parseFloat);
      const angle = ((index - 1) * 1.5 * Math.PI) / 180;
      expect(x! * Math.cos(angle) - y! * Math.sin(angle)).toBeCloseTo(64);
      expect(x! * Math.sin(angle) + y! * Math.cos(angle)).toBeCloseTo([-0.69, 0.69, 2.05][index]!);
      expect(parseFloat(start!.rotate as string)).toBeCloseTo(1.5);
      expect(end).toMatchObject({ translate: '0px 0px', rotate: '0deg' });
      expect(timing).toMatchObject({ duration: HAND_MS, easing: 'ease-out' });
    }
  });

  it('leaves the hover lift and strip click live during a glide', () => {
    const onTap = vi.fn();
    const { container, rerender } = render(hand(five, { refan: true, onTap }));
    rerender(hand(three, { refan: true, onTap }));
    const glide = motion('c');
    expect(glide).toBeDefined();
    const [frames] = glide!;
    expect(frames.every((frame) => frame.transform === undefined)).toBe(true);
    const style = document.createElement('style');
    style.textContent = readFileSync(`${import.meta.dirname}/card-hand.css`, 'utf8');
    document.head.appendChild(style);
    try {
      const card = container.querySelector('[data-card="c"]')!;
      const lift = [...style.sheet!.cssRules].find((rule): rule is CSSStyleRule =>
        rule instanceof CSSStyleRule && rule.selectorText.includes('[data-part=\'card\']:hover,') &&
        rule.style.getPropertyValue('--rise').includes('--hand-lift'));
      expect(lift?.style.getPropertyValue('--grow')).toContain('--hand-grow');
      fireEvent.click(card.querySelector('button')!, { detail: 1 });
      expect(onTap).toHaveBeenCalledWith('c', { via: 'pointer', detail: 1 });
    } finally {
      style.remove();
    }
  });

  it('restarts a second removal from the face’s current offset', () => {
    const { rerender } = render(hand(five));
    rerender(hand(three));
    expect(motion('d')).toBeDefined();
    animate.mockClear();
    currentOffset.set('d', { translate: '32px 0px', rotate: '0.75deg' });
    rerender(hand(['d', 'e']));
    const [start] = motion('d')![0];
    expect(parseFloat(start!.translate as string)).toBeCloseTo(64, 1);
    expect(parseFloat(start!.rotate as string)).toBeCloseTo(1.5);
    expect(cancel).toHaveBeenCalledTimes(3);
  });

  it('glides the existing faces and keeps the new card’s rise when a card joins', () => {
    const { rerender } = render(hand(three));
    rerender(hand([...three, 'f']));
    expect(animate).toHaveBeenCalledTimes(4);
    for (const card of three) expect(motion(card)).toBeDefined();
    expect(motion('f', 'card')).toEqual([riseKeyframes(), { duration: RISE_MS, easing: 'ease-out' }]);
    expect(motion('f')).toBeUndefined();
  });

  it.each([0, 'instant', 'reduced'] as const)('lands immediately at speed %s', (speed) => {
    if (speed === 'reduced') vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const options = { refan: true, speed: speed === 'reduced' ? 1 : speed };
    const { rerender } = render(hand(five, options));
    rerender(hand(three, options));
    expect(animate).not.toHaveBeenCalled();
  });

  it('skips a width change during removal and keeps the phone grid unchanged', () => {
    const { rerender } = render(hand(five));
    rerender(hand(three, { refan: true, width: 450 }));
    expect(animate).not.toHaveBeenCalled();
    rerender(hand(three, { refan: true, layout: 'grid' }));
    rerender(hand(['d', 'e'], { refan: true, layout: 'grid' }));
    expect(animate).not.toHaveBeenCalled();
  });

  it('starts no glide on removal with refan omitted', () => {
    const { rerender } = render(hand(five, {}));
    rerender(hand(three, {}));
    expect(animate).not.toHaveBeenCalled();
  });
});
