import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { anchorAt, toStageRect, type Rect } from './anchor.ts';

export interface AnchoredPromptProps {
  /** The clicked card or piece. */
  readonly target: () => Element | null;
  /** Where the box may go (default: the window, or the stage). */
  readonly area?: () => Element | null;
  /** A CSS-scaled fitted stage the box is mounted inside: placing is done in its own units. */
  readonly stage?: () => Element | null;
  readonly gap?: number;
  /** The phone: no positioning, children render in place (put it in phone-mode's dock). */
  readonly docked?: boolean;
  /** Esc, or a click outside the box. */
  readonly onDismiss?: () => void;
  readonly className?: string;
  readonly children?: ReactNode;
}

const rectOf = (el: Element): Rect => {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
};

export function AnchoredPrompt(p: AnchoredPromptProps) {
  const box = useRef<HTMLDivElement>(null);
  const props = useRef(p);

  const place = (): void => {
    const el = box.current;
    const q = props.current;
    const t = q.target();
    if (el === null || q.docked === true || t === null) return;
    const st = q.stage?.() ?? null;
    const sr = st?.getBoundingClientRect();
    const kx = st && sr && st.clientWidth > 0 && sr.width > 0 ? sr.width / st.clientWidth : 1;
    const ky = st && sr && st.clientHeight > 0 && sr.height > 0 ? sr.height / st.clientHeight : 1;
    const loc = (r: Rect): Rect => (sr ? toStageRect(r, { x: sr.left, y: sr.top, w: sr.width, h: sr.height }, { x: kx, y: ky }) : r);
    const a = q.area?.();
    const area = a ? loc(rectOf(a)) : st ? { x: 0, y: 0, w: st.clientWidth, h: st.clientHeight } : { x: 0, y: 0, w: window.innerWidth, h: window.innerHeight };
    const at = anchorAt(loc(rectOf(t)), { w: el.offsetWidth, h: el.offsetHeight }, area, q.gap);
    el.style.left = `${String(at.x)}px`;
    el.style.top = `${String(at.y)}px`;
  };
  useLayoutEffect(() => {
    props.current = p;
    place();
  });
  useEffect(() => {
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place);
    if (box.current) ro?.observe(box.current);
    window.addEventListener('resize', place);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', place);
    };
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      props.current.onDismiss?.();
    };
    const down = (e: Event): void => {
      if (props.current.docked !== true && box.current && !box.current.contains(e.target as Node) && props.current.target()?.contains(e.target as Node) !== true) props.current.onDismiss?.();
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
