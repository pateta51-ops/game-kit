import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PackArt, PackOpening, type CueName } from './ui.tsx';

const base = { art: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=', back: () => <i>back</i>, face: (item: string) => <b>{item}</b> };
const ms = (n: number) => { for (let t = 0; t < n; t += 10) act(() => { vi.advanceTimersByTime(Math.min(10, n - t)); }); };

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('PackOpening', () => {
  it('sealed shows a progressbar 0..100 and an auto-tear button; Enter auto-rips; onTear and onRevealed fire once', () => {
    const onTear = vi.fn(); const onRevealed = vi.fn(); const cues: CueName[] = [];
    render(<PackOpening {...base} reward={[{ item: 'a', tier: 0 }]} onTear={onTear} onRevealed={onRevealed} onCue={(n) => cues.push(n)} footer={<p>done</p>} />);
    const bar = screen.getByRole('progressbar');
    expect(bar).toHaveAttribute('aria-valuemin', '0');
    expect(bar).toHaveAttribute('aria-valuemax', '100');
    expect(bar).toHaveAttribute('aria-valuenow', '0');
    expect(screen.getByRole('button', { name: 'Auto tear' })).toBeTruthy();
    expect(screen.queryByText('done')).toBeNull();
    fireEvent.keyDown(screen.getByRole('button', { name: 'Pack' }), { key: 'Enter' });
    ms(700);
    expect(onTear).toHaveBeenCalledTimes(1);
    expect(document.querySelector('[data-phase=charging]')).toBeTruthy();
    ms(780);
    expect(document.querySelector('[data-phase=burst]')).toBeTruthy();
    ms(700);
    expect(document.querySelector('[data-phase=cards]')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Reveal card' }));
    ms(620 + 740 + 50);
    expect(onRevealed).toHaveBeenCalledTimes(1);
    expect(screen.getByText('done')).toBeTruthy();
    ms(5000);
    expect(onRevealed).toHaveBeenCalledTimes(1);
    expect(cues).toEqual(expect.arrayContaining(['rip', 'burst', 'deal', 'charge', 'flip', 'revealed']));
  });

  it('charging waits for assetsReady', () => {
    const { rerender } = render(<PackOpening {...base} reward={[{ item: 'a', tier: 0 }]} assetsReady={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Auto tear' }));
    ms(5000);
    expect(document.querySelector('[data-phase=charging]')).toBeTruthy();
    rerender(<PackOpening {...base} reward={[{ item: 'a', tier: 0 }]} assetsReady />);
    expect(document.querySelector('[data-phase=burst]')).toBeTruthy();
  });

  it('at speed instant the sequence reaches revealed after the tear and one click, with no splash', () => {
    const onRevealed = vi.fn();
    render(<PackOpening {...base} speed="instant" reward={[{ item: 'top', tier: 2 }]} splash={() => <b>SPLASH</b>} onRevealed={onRevealed} footer={<p>done</p>} />);
    fireEvent.click(screen.getByRole('button', { name: 'Auto tear' }));
    ms(100);
    fireEvent.click(screen.getByRole('button', { name: 'Reveal card' }));
    ms(100);
    expect(screen.queryByText('SPLASH')).toBeNull();
    expect(onRevealed).toHaveBeenCalledTimes(1);
    expect(screen.getByText('done')).toBeTruthy();
  });

  it('the top tier shows the splash during charge and a click on it flips', () => {
    const cues: CueName[] = [];
    render(<PackOpening {...base} onCue={(n) => cues.push(n)} reward={[{ item: 'top', tier: 2 }]} splash={() => <b>SPLASH</b>} />);
    fireEvent.click(screen.getByRole('button', { name: 'Auto tear' }));
    ms(700); ms(780); ms(700);
    fireEvent.click(screen.getByRole('button', { name: 'Reveal card' }));
    ms(600);
    expect(cues).toContain('breakthrough');
    fireEvent.click(screen.getByText('SPLASH'));
    expect(document.querySelector('[data-step=flip]')).toBeTruthy();
  });

  it('two cards plus reveal all reveal both, the top tier last', () => {
    const onRevealed = vi.fn(); const flips: number[] = [];
    render(<PackOpening {...base} reward={[{ item: 'top', tier: 2 }, { item: 'low', tier: 0 }]} onRevealed={onRevealed} onCue={(n, i) => { if (n === 'flip') flips.push(i.tier); }} footer={<p>done</p>} />);
    fireEvent.click(screen.getByRole('button', { name: 'Auto tear' }));
    ms(700); ms(780); ms(700);
    expect(screen.getAllByRole('button', { name: 'Reveal card' })).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Reveal all' }));
    ms(8000);
    expect(onRevealed).toHaveBeenCalledTimes(1);
    expect(flips).toEqual([0, 2]);
    expect(screen.getByText('top')).toBeTruthy();
    expect(screen.getByText('low')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Reveal all' })).toBeNull();
  });

  it('an empty reward goes from the tear straight to revealed with the footer', () => {
    const onRevealed = vi.fn();
    render(<PackOpening {...base} reward={[]} onRevealed={onRevealed} footer={<p>done</p>} />);
    fireEvent.click(screen.getByRole('button', { name: 'Auto tear' }));
    ms(700);
    expect(onRevealed).toHaveBeenCalledTimes(1);
    expect(screen.getByText('done')).toBeTruthy();
  });

  it('unmount clears every timer: no callback after unmount', () => {
    const onTear = vi.fn(); const onCue = vi.fn();
    const { unmount } = render(<PackOpening {...base} reward={[{ item: 'a', tier: 0 }]} onTear={onTear} onCue={onCue} />);
    fireEvent.click(screen.getByRole('button', { name: 'Auto tear' }));
    ms(300);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    ms(10000);
    expect(onTear).not.toHaveBeenCalled();
  });
});

describe('PackArt', () => {
  it('is a labelled button that calls onOpen and can be disabled', () => {
    const onOpen = vi.fn();
    const { rerender } = render(<PackArt art="x.png" aura={['red', 'blue']} label="Open it" onOpen={onOpen} speed={0} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open it' }));
    expect(onOpen).toHaveBeenCalledTimes(1);
    rerender(<PackArt art="x.png" aura={['red', 'blue']} label="Open it" onOpen={onOpen} disabled />);
    expect(screen.getByRole('button', { name: 'Open it' })).toBeDisabled();
  });
});
