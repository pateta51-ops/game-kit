import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { anchorAt, coveredBy, toStageRect, type Rect, type Side } from './anchor.ts';

export interface AnchoredPromptProps {
  /** The clicked card or piece; a list when the prompt belongs to several zones (placed clear of each). */
  readonly target: () => Element | readonly (Element | null)[] | null;
  /** Where the box may go (default: the window, or the stage). */
  readonly area?: () => Element | null;
  /** Cut the area to the visible window (inset in client px, `true` = 1), so the box slides along the window edge when its stage is taller than the window (K882). */
  readonly clipToWindow?: boolean | number;
  /** A CSS-scaled fitted stage the box is mounted inside: placing is done in its own units. */
  readonly stage?: () => Element | null;
  readonly gap?: number;
  /** Preferred side order; the first that fits clear of every target (K811). */
  readonly sides?: readonly Side[];
  /** Elements the box keeps clear of when a side allows it, e.g. the other valid targets (K811). */
  readonly keepClear?: () => readonly Element[];
  /** Called after a placement whose set of covered keepClear elements differs from the last, `[]` included: no side kept clear (K818). */
  readonly onCovers?: (covered: readonly Element[]) => void;
  /** Re-place on every animation frame while mounted: the target moves with no scroll or resize, e.g. a CSS-transform pan (K811). */
  readonly track?: boolean;
  /** Filled with a function that re-places now (K811). */
  readonly replaceRef?: { current: (() => void) | null };
  /** The phone: no positioning, children render in place (put it in phone-mode's dock). */
  readonly docked?: boolean;
  /** Esc, or a click outside the box. */
  readonly onDismiss?: () => void;
  readonly className?: string;
  readonly children?: ReactNode;
}

const listOf = (t: Element | readonly (Element | null)[] | null): Element[] => (t === null ? [] : t instanceof Element ? [t] : t.filter((e): e is Element => e !== null));
const rectOf = (el: Element): Rect => {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
};

export function AnchoredPrompt(p: AnchoredPromptProps) {
  const box = useRef<HTMLDivElement>(null);
  const props = useRef(p);

  const lastCovers = useRef<readonly Element[]>([]);
  const clearCovers = (): void => { if (lastCovers.current.length > 0) { lastCovers.current = []; props.current.onCovers?.([]); } };
  const place = (): void => {
    const el = box.current;
    const q = props.current;
    const t = listOf(q.target());
    if (el === null || q.docked === true || t.length === 0) { clearCovers(); return; }
    const st = q.stage?.() ?? null;
    const sr = st?.getBoundingClientRect();
    const kx = st && sr && st.clientWidth > 0 && sr.width > 0 ? sr.width / st.clientWidth : 1;
    const ky = st && sr && st.clientHeight > 0 && sr.height > 0 ? sr.height / st.clientHeight : 1;
    const op = el.offsetParent;
    const o = op ? op.getBoundingClientRect() : sr;
    const org = o ? { x: o.left + (op ?? st!).clientLeft, y: o.top + (op ?? st!).clientTop, w: o.width, h: o.height } : null;
    const loc = (r: Rect): Rect => (org ? toStageRect(r, org, { x: kx, y: ky }) : r);
    const a = q.area?.();
    let ar: Rect = a ? rectOf(a) : st && sr ? { x: sr.left + st.clientLeft * kx, y: sr.top + st.clientTop * ky, w: st.clientWidth * kx, h: st.clientHeight * ky } : { x: 0, y: 0, w: window.innerWidth, h: window.innerHeight };
    if (q.clipToWindow) {
      const i = q.clipToWindow === true ? 1 : q.clipToWindow, de = document.documentElement;
      const x1 = Math.max(ar.x, i), y1 = Math.max(ar.y, i), x2 = Math.min(ar.x + ar.w, de.clientWidth - i), y2 = Math.min(ar.y + ar.h, de.clientHeight - i);
      if (x2 > x1 && y2 > y1) ar = { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
    }
    const area = a || (st && sr) ? loc(ar) : ar;
    const size = { w: el.offsetWidth, h: el.offsetHeight };
    const kel = q.keepClear?.() ?? [];
    const kc = q.keepClear ? kel.map(rectOf).map(loc) : undefined;
    const at = anchorAt(t.map((e) => loc(rectOf(e))), size, area, q.gap, { sides: q.sides, keepClear: kc });
    el.style.left = `${String(at.x)}px`;
    el.style.top = `${String(at.y)}px`;
    if (q.onCovers) {
      const c = coveredBy(at, size, kc ?? []).map((i) => kel[i]!), l = lastCovers.current;
      if (c.length !== l.length || c.some((e, i) => e !== l[i])) { lastCovers.current = c; q.onCovers(c); }
    }
  };
  const ro = useRef<ResizeObserver | null>(null);
  const seen = useRef(new Set<Element>());
  useLayoutEffect(() => {
    props.current = p;
    place();
    const now = [...listOf(p.target()), ...listOf(p.stage?.() ?? null)];
    for (const e of [...seen.current]) if (!now.includes(e)) { seen.current.delete(e); ro.current?.unobserve(e); }
    for (const e of now) if (!seen.current.has(e)) { seen.current.add(e); ro.current?.observe(e); }
  });
  useEffect(() => clearCovers, []);
  useEffect(() => {
    ro.current = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place);
    if (box.current) ro.current?.observe(box.current);
    for (const e of seen.current) ro.current?.observe(e);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      ro.current?.disconnect();
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, []);
  useEffect(() => {
    const r = props.current.replaceRef;
    if (r) r.current = place;
    return () => { if (r) r.current = null; };
  }, [p.replaceRef]);
  useEffect(() => {
    if (p.track !== true) return;
    let id = 0;
    const tick = (): void => { place(); id = requestAnimationFrame(tick); };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [p.track]);
  useEffect(() => {
    const key = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      props.current.onDismiss?.();
    };
    const down = (e: Event): void => {
      if (props.current.docked !== true && box.current && !box.current.contains(e.target as Node) && !listOf(props.current.target()).some((x) => x.contains(e.target as Node))) props.current.onDismiss?.();
    };
    document.addEventListener('keydown', key);
    document.addEventListener('pointerdown', down);
    return () => {
      document.removeEventListener('keydown', key);
      document.removeEventListener('pointerdown', down);
    };
  }, []);
  const style = p.docked === true ? undefined : ({ position: p.stage ? 'absolute' : 'fixed', left: 0, top: 0 } as const);
  return <div ref={box} data-part="anchored-prompt" data-docked={p.docked === true ? '' : undefined} className={p.className} style={style}>{p.children}</div>;
}
