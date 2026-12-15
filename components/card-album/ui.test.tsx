import { useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CardAlbum, type CardAlbumProps } from './ui.tsx';

const labels = { prev: 'Back', next: 'Forward', page: 'p{n}', open: 'Open book' };
const ids = (n: number) => Array.from({ length: n }, (_, i) => `c${String(i)}`);
const face = (s: string) => <i data-face={s}>{s}</i>;
const faces = (root: Element, s: string) => root.querySelectorAll(`[data-face="${s}"]`);
const q = (c: HTMLElement, part: string) => c.querySelector(`[data-part="${part}"]`);

function stubMedia(wide: boolean, reduced = false) {
  window.matchMedia = ((query: string) => ({ matches: query.includes('reduced') ? reduced : wide, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof matchMedia;
}
const album = (props: Partial<CardAlbumProps<string>> = {}) =>
  <CardAlbum items={ids(20)} slot={face} labels={labels} speed={1} {...props} />;

beforeEach(() => { vi.useFakeTimers(); stubMedia(true); });
afterEach(() => { vi.useRealTimers(); delete (window as { matchMedia?: unknown }).matchMedia; });

describe('card-album (K918)', () => {
  it('first spread: prev disabled, no left dog-ear; last: next disabled, no right dog-ear; one spread has no bar', () => {
    const { container, rerender } = render(album({ items: ids(20) }));
    expect(container.querySelector('[data-part="prev"]')).toBeDisabled();
    expect(container.querySelector('[data-part="dog-ear"][data-side="left"]')).toBeNull();
    expect(container.querySelector('[data-part="dog-ear"][data-side="right"]')).not.toBeNull();
    expect(q(container, 'indicator')).toHaveTextContent('1 / 3');
    rerender(album({ page: 2 }));
    expect(q(container, 'next')).toBeDisabled();
    expect(container.querySelector('[data-part="dog-ear"][data-side="right"]')).toBeNull();
    rerender(album({ items: ids(8), page: 0 }));
    expect(q(container, 'bar')).toBeNull();
  });
  it('two pages hold eight pockets with numbers 1 and 2; one page below the width holds four', () => {
    const { container, unmount } = render(album());
    expect([...container.querySelectorAll('[data-part="page-number"]')].map((e) => e.textContent)).toEqual(['p1', 'p2']);
    expect(container.querySelectorAll('[data-part="pocket"]')).toHaveLength(8);
    unmount();
    stubMedia(false);
    const r = render(album({ items: ids(6) }));
    expect(r.container.querySelectorAll('[data-part="pocket"]')).toHaveLength(4);
    expect(r.container.querySelectorAll('[data-part="pocket"][data-empty]')).toHaveLength(0);
    expect(r.container.querySelector('[data-part="spine"]')).toBeNull();
  });
  it('empty pockets are decorative and not focusable; filled ones are pressed-state buttons that select', () => {
    const onSelect = vi.fn();
    const { container } = render(album({ items: ids(3), selected: 'c1', onSelect, empty: () => <u>none</u> }));
    expect(container.querySelectorAll('button[data-part="pocket"]')).toHaveLength(3);
    const empty = container.querySelector('[data-part="pocket"][data-empty]')!;
    expect(empty.tagName).toBe('DIV');
    expect(empty).toHaveAttribute('aria-hidden', 'true');
    expect(empty).not.toHaveAttribute('tabindex');
    const b = container.querySelectorAll('button[data-part="pocket"]');
    expect(b[1]).toHaveAttribute('aria-pressed', 'true');
    expect(b[0]).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(b[2]!);
    expect(onSelect).toHaveBeenCalledWith('c2');
  });
  it('ArrowRight turns, ArrowLeft goes back, and ArrowRight inside an input does not', () => {
    const onPage = vi.fn();
    const { container } = render(<><input />{album({ onPage })}</>);
    fireEvent.keyDown(container.querySelector('input')!, { key: 'ArrowRight' });
    expect(onPage).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(onPage).toHaveBeenLastCalledWith(1);
    act(() => { vi.advanceTimersByTime(520); });
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(onPage).toHaveBeenLastCalledWith(0);
  });
  it('a swipe over 48px turns; a shorter one does not', () => {
    const onPage = vi.fn();
    const { container } = render(album({ onPage }));
    const root = container.firstElementChild!;
    fireEvent.touchStart(root, { changedTouches: [{ clientX: 200 }] });
    fireEvent.touchEnd(root, { changedTouches: [{ clientX: 160 }] });
    expect(onPage).not.toHaveBeenCalled();
    fireEvent.touchStart(root, { changedTouches: [{ clientX: 200 }] });
    fireEvent.touchEnd(root, { changedTouches: [{ clientX: 100 }] });
    expect(onPage).toHaveBeenCalledWith(1);
  });
  it('a next turn: the leaf front holds the old right page, its back the new left page; the leaf is gone after the turn time', () => {
    const onTurn = vi.fn();
    const { container } = render(album({ onTurn }));
    fireEvent.click(q(container, 'next')!);
    expect(onTurn).toHaveBeenCalledWith('next');
    const leaf = q(container, 'leaf')!;
    expect(leaf).toHaveAttribute('data-dir', 'next');
    const front = q(container, 'leaf-front')!, back = q(container, 'leaf-back')!;
    expect(faces(front, 'c4')).toHaveLength(1);
    expect(faces(front, 'c7')).toHaveLength(1);
    expect(faces(back, 'c8')).toHaveLength(1);
    expect(faces(back, 'c11')).toHaveLength(1);
    expect(q(container, 'indicator')).toHaveTextContent('2 / 3');
    act(() => { vi.advanceTimersByTime(519); });
    expect(q(container, 'leaf')).not.toBeNull();
    act(() => { vi.advanceTimersByTime(1); });
    expect(q(container, 'leaf')).toBeNull();
    expect(container.querySelectorAll('button[data-part="pocket"]')).toHaveLength(8);
    expect(faces(container, 'c8')).toHaveLength(1);
  });
  it('a previous turn mirrors it: the leaf front holds the old left page, its back the new right page', () => {
    const { container } = render(album({ page: 1 }));
    fireEvent.click(q(container, 'prev')!);
    expect(faces(q(container, 'leaf-front')!, 'c8')).toHaveLength(1);
    expect(faces(q(container, 'leaf-back')!, 'c7')).toHaveLength(1);
  });
  it('one page wide: the leaf front holds the old page for next and for previous', () => {
    stubMedia(false);
    const { container } = render(album());
    fireEvent.click(q(container, 'next')!);
    expect(faces(q(container, 'leaf-front')!, 'c0')).toHaveLength(1);
    expect(faces(q(container, 'leaf-front')!, 'c4')).toHaveLength(0);
    act(() => { vi.advanceTimersByTime(520); });
    fireEvent.click(q(container, 'prev')!);
    expect(faces(q(container, 'leaf-front')!, 'c4')).toHaveLength(1);
    expect(faces(q(container, 'leaf-front')!, 'c0')).toHaveLength(0);
  });
  it('controlled page set at once from onPage: the new left page shows only on the leaf back until the turn ends', () => {
    const Wrap = () => { const [page, setPage] = useState(0); return <CardAlbum items={ids(20)} slot={face} labels={labels} speed={1} page={page} onPage={setPage} />; };
    const { container } = render(<Wrap />);
    fireEvent.click(q(container, 'next')!);
    const leaf = q(container, 'leaf')!;
    expect(faces(container, 'c8')).toHaveLength(1);
    expect(leaf.contains(faces(container, 'c8')[0]!)).toBe(true);
    expect(q(container, 'leaf-back')!.contains(faces(container, 'c8')[0]!)).toBe(true);
    expect(faces(container, 'c4')).toHaveLength(1);
    expect(q(container, 'leaf-front')!.contains(faces(container, 'c4')[0]!)).toBe(true);
    act(() => { vi.advanceTimersByTime(520); });
    expect(q(container, 'leaf')).toBeNull();
    expect(faces(container, 'c8')).toHaveLength(1);
    expect(faces(container, 'c0')).toHaveLength(0);
  });
  it('a second turn during a turn snaps the first and starts from the page it landed on', () => {
    const onPage = vi.fn();
    const { container } = render(album({ onPage }));
    fireEvent.click(q(container, 'next')!);
    fireEvent.click(q(container, 'next')!);
    expect(onPage.mock.calls).toEqual([[1], [2]]);
    expect(q(container, 'leaf')).toHaveAttribute('data-dir', 'next');
    expect(faces(q(container, 'leaf-front')!, 'c12')).toHaveLength(1);
    act(() => { vi.advanceTimersByTime(520); });
    expect(q(container, 'leaf')).toBeNull();
    expect(q(container, 'indicator')).toHaveTextContent('3 / 3');
  });
  it('shrinking items clamps the page to the last spread and tells onPage', () => {
    const onPage = vi.fn();
    const { container, rerender } = render(album({ page: 2, onPage }));
    rerender(album({ items: ids(10), page: 2, onPage }));
    expect(q(container, 'indicator')).toHaveTextContent('2 / 2');
    expect(onPage).toHaveBeenLastCalledWith(1);
  });
  it('a selected item set from outside jumps to its spread with no leaf', () => {
    const { container, rerender } = render(album());
    rerender(album({ selected: 'c17' }));
    expect(q(container, 'leaf')).toBeNull();
    expect(q(container, 'indicator')).toHaveTextContent('3 / 3');
    expect(container.querySelector('[aria-pressed="true"]')).toHaveTextContent('c17');
  });
  it('speed instant: no leaf ever, onPage fires at once; reduced motion does the same', () => {
    const onPage = vi.fn();
    const { container, unmount } = render(album({ speed: 'instant', onPage }));
    fireEvent.click(q(container, 'next')!);
    expect(onPage).toHaveBeenCalledWith(1);
    expect(q(container, 'leaf')).toBeNull();
    expect(q(container, 'indicator')).toHaveTextContent('2 / 3');
    unmount();
    stubMedia(true, true);
    const r = render(album({ onPage }));
    fireEvent.click(q(r.container, 'next')!);
    expect(q(r.container, 'leaf')).toBeNull();
  });
  it('the cover ignores a second open during the opening; Enter and Space open; instant opens at once', () => {
    const onOpen = vi.fn();
    const { container, unmount } = render(album({ cover: <b>Cover</b>, closed: true, onOpen }));
    const cover = screen.getByRole('button', { name: 'Open book' });
    fireEvent.keyDown(cover, { key: 'Enter' });
    expect(q(container, 'cover')).toHaveAttribute('data-opening');
    fireEvent.keyDown(cover, { key: ' ' });
    fireEvent.click(cover);
    act(() => { vi.advanceTimersByTime(520); });
    expect(onOpen).toHaveBeenCalledTimes(1);
    unmount();
    const i = render(album({ cover: <b>Cover</b>, closed: true, onOpen, speed: 'instant' }));
    fireEvent.click(screen.getByRole('button', { name: 'Open book' }));
    expect(onOpen).toHaveBeenCalledTimes(2);
    expect(q(i.container, 'cover')).not.toHaveAttribute('data-opening');
  });
  it('arrows are ignored while the cover is closed', () => {
    const onPage = vi.fn();
    render(album({ cover: <b>c</b>, closed: true, onPage }));
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(onPage).not.toHaveBeenCalled();
  });
  it('unmount clears every timer', () => {
    const onOpen = vi.fn(), onPage = vi.fn();
    const a = render(album({ onPage }));
    fireEvent.click(q(a.container, 'next')!);
    a.unmount();
    const b = render(album({ cover: <b>c</b>, closed: true, onOpen }));
    fireEvent.click(screen.getByRole('button', { name: 'Open book' }));
    b.unmount();
    expect(vi.getTimerCount()).toBe(0);
    act(() => { vi.advanceTimersByTime(2000); });
    expect(onOpen).not.toHaveBeenCalled();
  });
});
