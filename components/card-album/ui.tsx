/* eslint-disable react-hooks/set-state-in-effect, react-hooks/exhaustive-deps -- the page is derived state the effects keep in range; deps are ref-held on purpose */
// K918: the card album, a binder of card pockets drawn as a book. Written new from a behaviour description.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { prefersReducedMotion, withReducedMotion, type Speed } from '../motion-frame/index.ts';
import './card-album.css';
import { ALBUM_DEFAULTS, clampSpread, pageOf, perSpread, spreadCount, spreadOfIndex, stackEdges, swipeTurn, turnEnd, turnStep, type TurnDir, type TurnState } from './index.ts';

export interface AlbumLabels {
  readonly prev: string;
  readonly next: string;
  /** Page number text; `{n}` is replaced by the number. */
  readonly page: string;
  readonly open: string;
}

export interface CardAlbumProps<T> {
  readonly items: readonly T[];
  /** A filled pocket's face (owned, or a silhouette: the game decides). */
  readonly slot: (item: T) => ReactNode;
  readonly labels: AlbumLabels;
  readonly perPage?: number;
  /** CSS length: two pages show from this width up (watched live). */
  readonly twoPageMin?: string;
  /** Spread index (zero-based); with `onPage` the page is controlled. */
  readonly page?: number;
  readonly onPage?: (spread: number) => void;
  readonly onSelect?: (item: T) => void;
  readonly selected?: T | null;
  readonly empty?: () => ReactNode;
  /** The player's motion setting (duration factor or `'instant'`); reduced motion is applied here. */
  readonly speed?: Speed;
  /** Sound hook: a turn starts. */
  readonly onTurn?: (dir: TurnDir) => void;
  readonly cover?: ReactNode;
  readonly closed?: boolean;
  readonly onOpen?: () => void;
}

const isText = (el: EventTarget | null) => el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

function useTwoPage(min: string): boolean {
  const q = `(min-width: ${min})`;
  const [two, setTwo] = useState(() => typeof matchMedia !== 'function' || matchMedia(q).matches);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const m = matchMedia(q);
    const on = () => { setTwo(m.matches); };
    on();
    m.addEventListener('change', on);
    return () => { m.removeEventListener('change', on); };
  }, [q]);
  return two;
}

export function CardAlbum<T>(p: CardAlbumProps<T>) {
  const perPage = p.perPage ?? ALBUM_DEFAULTS.perPage;
  const two = useTwoPage(p.twoPageMin ?? ALBUM_DEFAULTS.twoPageMin);
  const count = spreadCount(p.items.length, perPage, two);
  const sps = perSpread(perPage, two);
  const factor = withReducedMotion(p.speed ?? 1);
  const instant = factor === 'instant' || factor <= 0;
  const [ts, setTs] = useState<TurnState>({ kind: 'idle', page: 0 });
  const [opening, setOpening] = useState(false);
  const tsRef = useRef(ts);
  const touch = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const coverTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const live = useRef({ ...p, count });
  useLayoutEffect(() => { live.current = { ...p, count }; });
  const now = () => { const f = withReducedMotion(live.current.speed ?? 1, prefersReducedMotion()); return f === 'instant' || f <= 0 ? 0 : f; };
  const closed = p.closed === true && p.cover != null;

  const put = (s: TurnState) => { tsRef.current = s; setTs(s); };
  const base = (): TurnState => {
    const s = tsRef.current, l = live.current;
    return s.kind === 'turning' ? s : { kind: 'idle', page: clampSpread(l.page ?? s.page, l.count) };
  };
  const jump = (to: number) => {
    clearTimeout(timer.current);
    put({ kind: 'idle', page: to });
    live.current.onPage?.(to);
  };
  const turn = useCallback((dir: TurnDir) => {
    const l = live.current, f = now(), s = base(), n = turnStep(s, dir, l.count, f === 0);
    if (n === s) return;
    clearTimeout(timer.current);
    put(n);
    l.onPage?.(n.page);
    l.onTurn?.(dir);
    if (n.kind === 'turning') timer.current = setTimeout(() => { put(turnEnd(tsRef.current)); }, ALBUM_DEFAULTS.turnMs * f);
  }, []);

  const turning = ts.kind === 'turning' ? ts : null;
  const cur = turning ? turning.to : clampSpread(p.page ?? ts.page, count);

  useLayoutEffect(() => {
    const raw = tsRef.current.kind === 'turning' ? tsRef.current.page : (live.current.page ?? tsRef.current.page);
    if (raw !== clampSpread(raw, count)) jump(clampSpread(raw, count));
  }, [count]);
  const seen = useRef(p.selected);
  useLayoutEffect(() => {
    if (seen.current === p.selected) return;
    seen.current = p.selected;
    const i = p.selected == null ? -1 : p.items.indexOf(p.selected);
    if (i >= 0 && spreadOfIndex(i, perPage, two) !== base().page) jump(spreadOfIndex(i, perPage, two));
  }, [p.selected]);
  useEffect(() => () => { clearTimeout(timer.current); clearTimeout(coverTimer.current); }, []);
  const canKeys = !closed && count > 1;
  useEffect(() => {
    if (!canKeys) return;
    const on = (e: globalThis.KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || isText(e.target)) return;
      if (e.key === 'ArrowRight') turn('next');
      else if (e.key === 'ArrowLeft') turn('prev');
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', on);
    return () => { window.removeEventListener('keydown', on); };
  }, [canKeys, turn]);

  const open = () => {
    const f = now();
    if (opening) return;
    if (f === 0) { live.current.onOpen?.(); return; }
    setOpening(true);
    coverTimer.current = setTimeout(() => { setOpening(false); live.current.onOpen?.(); }, ALBUM_DEFAULTS.coverMs * f);
  };
  const onCoverKey = (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } };

  const vars = { '--album-cols': Math.ceil(Math.sqrt(perPage)), '--album-turn-ms': `${String(ALBUM_DEFAULTS.turnMs * (instant ? 0 : factor))}ms`, '--album-cover-ms': `${String(ALBUM_DEFAULTS.coverMs * (instant ? 0 : factor))}ms`, '--album-cover-angle': `${String(ALBUM_DEFAULTS.coverAngle)}deg`,
    '--album-edge-left': `${String(stackEdges(cur, count).left)}px`, '--album-edge-right': `${String(stackEdges(cur, count).right)}px` } as CSSProperties;

  if (closed) return (
    <section data-part="album" data-closed data-instant={instant || undefined} style={vars}>
      <div data-part="cover" data-opening={opening || undefined} role="button" tabIndex={0} aria-label={p.labels.open} aria-disabled={opening || undefined} onClick={open} onKeyDown={onCoverKey}>
        <div data-part="cover-front">{p.cover}</div>
      </div>
    </section>
  );

  const page = (s: number, side: 0 | 1, ghost: boolean) => {
    const from = s * sps + side * perPage;
    const cells = Array.from({ length: perPage }, (_, k) => k + from);
    return (
      <div data-part="page" data-side={side ? 'right' : 'left'} key={`${String(s)}-${String(side)}`}>
        <div data-part="page-head"><span data-part="page-number">{p.labels.page.replace('{n}', String(pageOf(s, two, side === 1)))}</span></div>
        <div data-part="grid">
          {cells.map((i) => {
            const item = i < p.items.length ? p.items[i] : undefined;
            if (item === undefined) return <div data-part="pocket" data-empty aria-hidden="true" key={i}>{p.empty?.()}</div>;
            if (ghost) return <div data-part="pocket" data-ghost key={i}>{p.slot(item)}</div>;
            return <button type="button" data-part="pocket" data-kit aria-pressed={p.selected === item} onClick={() => { p.onSelect?.(item); }} key={i}>{p.slot(item)}</button>;
          })}
        </div>
      </div>
    );
  };

  let body: ReactNode, leaf: ReactNode = null;
  if (!turning) body = <>{page(cur, 0, false)}{two && page(cur, 1, false)}</>;
  else {
    const { dir, from, to } = turning, next = dir === 'next';
    body = two ? <>{page(next ? from : to, 0, true)}{page(next ? to : from, 1, true)}</> : page(to, 0, true);
    leaf = (
      <div data-part="leaf" data-dir={dir} data-side={next ? 'right' : 'left'} data-single={two ? undefined : true} aria-hidden="true">
        <div data-part="leaf-front">{page(from, next && two ? 1 : 0, true)}</div>
        {two && <div data-part="leaf-back">{page(to, next ? 0 : 1, true)}</div>}
        <div data-part="leaf-shade" />
      </div>
    );
  }
  const bar = count > 1;
  return (
    <section data-part="album" data-two={two || undefined} data-turning={turning?.dir} data-instant={instant || undefined} style={vars}
      onTouchStart={(e) => { touch.current = e.changedTouches[0]?.clientX ?? 0; }}
      onTouchEnd={(e) => { const d = swipeTurn((e.changedTouches[0]?.clientX ?? 0) - touch.current); if (d) turn(d); }}>
      <div data-part="viewport">
        <div data-part="spread">
          <i data-part="edge" data-side="left" aria-hidden="true" /><i data-part="edge" data-side="right" aria-hidden="true" />
          <div data-part="pages">{body}</div>
          {two && <div data-part="spine" aria-hidden="true"><b /><b /><b /></div>}
          {leaf}
          {cur > 0 && <button type="button" data-part="dog-ear" data-side="left" data-kit aria-label={p.labels.prev} onClick={() => { turn('prev'); }} />}
          {cur < count - 1 && <button type="button" data-part="dog-ear" data-side="right" data-kit aria-label={p.labels.next} onClick={() => { turn('next'); }} />}
        </div>
      </div>
      {bar && (
        <nav data-part="bar">
          <button type="button" data-part="prev" data-kit disabled={cur <= 0} onClick={() => { turn('prev'); }}>{p.labels.prev}</button>
          <span data-part="indicator">{`${String(cur + 1)} / ${String(count)}`}</span>
          <button type="button" data-part="next" data-kit disabled={cur >= count - 1} onClick={() => { turn('next'); }}>{p.labels.next}</button>
        </nav>
      )}
    </section>
  );
}
