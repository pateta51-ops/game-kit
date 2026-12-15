import { describe, expect, it } from 'vitest';
import { ALBUM_DEFAULTS, clampSpread, filterByText, pageOf, spreadCount, spreadOfIndex, stackEdges, swipeTurn, turnEnd, turnStep, type TurnState } from './index.ts';

describe('card-album paging (K918)', () => {
  it('spreadCount is at least 1, also for no items; 8 per spread wide, 4 narrow', () => {
    expect(spreadCount(0, 4, true)).toBe(1);
    expect(spreadCount(8, 4, true)).toBe(1);
    expect(spreadCount(9, 4, true)).toBe(2);
    expect(spreadCount(4, 4, false)).toBe(1);
    expect(spreadCount(5, 4, false)).toBe(2);
  });
  it('page numbers: 2n+1 and 2n+2 in two-page mode, n+1 in one-page mode', () => {
    expect([pageOf(0, true), pageOf(0, true, true), pageOf(3, true), pageOf(3, true, true)]).toEqual([1, 2, 7, 8]);
    expect([pageOf(0, false), pageOf(5, false)]).toEqual([1, 6]);
  });
  it('clampSpread after a width change or fewer items', () => {
    expect(clampSpread(-2, 3)).toBe(0);
    expect(clampSpread(9, 3)).toBe(2);
    expect(clampSpread(5, spreadCount(9, 4, true))).toBe(1);
    expect(clampSpread(1, spreadCount(9, 4, false))).toBe(1);
    expect(clampSpread(4, 0)).toBe(0);
  });
  it('spreadOfIndex finds the spread holding an item', () => {
    expect([0, 7, 8, 15, 16].map((i) => spreadOfIndex(i, 4, true))).toEqual([0, 0, 1, 1, 2]);
    expect([0, 3, 4].map((i) => spreadOfIndex(i, 4, false))).toEqual([0, 0, 1]);
  });
  it('stack edges: 3px plus 3px per page behind, capped at 14', () => {
    expect(stackEdges(0, 10)).toEqual({ left: 3, right: 14 });
    expect(stackEdges(2, 10)).toEqual({ left: 9, right: 14 });
    expect(stackEdges(9, 10)).toEqual({ left: 14, right: 3 });
    expect(stackEdges(0, 1)).toEqual({ left: 3, right: 3 });
    expect(ALBUM_DEFAULTS.edgeMax).toBe(14);
  });
  it('swipe: past 48px turns, up to it nothing', () => {
    expect(swipeTurn(-49)).toBe('next');
    expect(swipeTurn(49)).toBe('prev');
    expect(swipeTurn(-48)).toBeNull();
    expect(swipeTurn(48)).toBeNull();
    expect(swipeTurn(0)).toBeNull();
    expect(swipeTurn(-30, 20)).toBe('next');
  });
  it('filterByText: case-insensitive substring, order kept, predicate narrows', () => {
    const items = ['Beta', 'alpha', 'ALPHABET', 'gamma'];
    expect(filterByText(items, 'ALPHA', (s) => s)).toEqual(['alpha', 'ALPHABET']);
    expect(filterByText(items, '', (s) => s)).toEqual(items);
    expect(filterByText(items, 'a', (s) => s, (s) => s.length > 5)).toEqual(['ALPHABET']);
  });
  it('turn reducer: idle -> turning -> idle; out of range does nothing; instant has no turning', () => {
    const idle: TurnState = { kind: 'idle', page: 0 };
    expect(turnStep(idle, 'prev', 3)).toBe(idle);
    const t = turnStep(idle, 'next', 3);
    expect(t).toEqual({ kind: 'turning', dir: 'next', from: 0, to: 1, page: 1 });
    expect(turnEnd(t)).toEqual({ kind: 'idle', page: 1 });
    expect(turnStep({ kind: 'idle', page: 2 }, 'next', 3)).toEqual({ kind: 'idle', page: 2 });
    expect(turnStep(idle, 'next', 3, true)).toEqual({ kind: 'idle', page: 1 });
  });
  it('a second turn while turning snaps the first to its end and starts from the page it landed on', () => {
    const t = turnStep({ kind: 'idle', page: 0 }, 'next', 4);
    expect(turnStep(t, 'next', 4)).toEqual({ kind: 'turning', dir: 'next', from: 1, to: 2, page: 2 });
    expect(turnStep(t, 'prev', 4)).toEqual({ kind: 'turning', dir: 'prev', from: 1, to: 0, page: 0 });
    expect(turnStep(turnStep(t, 'next', 2), 'next', 2)).toBe(t);
  });
});
