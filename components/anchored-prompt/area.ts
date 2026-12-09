import { clipArea, type Rect } from './anchor.ts';

/** The client-px area the box is placed in: `area`, else the stage's inside, else the window; cut by `clipToWindow` as the component does (K888). */
export function promptArea(o: { readonly stage?: Element | null | undefined; readonly area?: Element | null | undefined; readonly clipToWindow?: boolean | number | undefined }): Rect {
  const st = o.stage ?? null, sr = st?.getBoundingClientRect();
  const kx = st && sr && st.clientWidth > 0 && sr.width > 0 ? sr.width / st.clientWidth : 1;
  const ky = st && sr && st.clientHeight > 0 && sr.height > 0 ? sr.height / st.clientHeight : 1;
  const ar: Rect = o.area ? ((r) => ({ x: r.left, y: r.top, w: r.width, h: r.height }))(o.area.getBoundingClientRect()) : st && sr ? { x: sr.left + st.clientLeft * kx, y: sr.top + st.clientTop * ky, w: st.clientWidth * kx, h: st.clientHeight * ky } : { x: 0, y: 0, w: window.innerWidth, h: window.innerHeight };
  if (!o.clipToWindow) return ar;
  const de = document.documentElement;
  return clipArea(ar, o.clipToWindow === true ? 1 : o.clipToWindow, { w: de.clientWidth, h: de.clientHeight });
}
