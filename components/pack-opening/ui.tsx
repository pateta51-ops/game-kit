import { useCallback, useEffect, useReducer, useRef, useState, type CSSProperties, type ReactNode, type PointerEvent as RPointerEvent } from 'react';
import { createAmbience, particles, type Ambience } from '../effect-library/index.ts';
import { withReducedMotion, type Speed } from '../motion-frame/index.ts';
import { OPENING_TIMES, PACK_DEFAULTS, motesDraw, openingStart, openingStep, openingTimes, stillSpeed, tearComplete, tearProgress, tearRelease, type Pull } from './index.ts';
import './pack-opening.css';

export type PackArtSource = string | { render: ReactNode; mask: string };
const css = (o: Record<string, string | number | undefined>): CSSProperties => o;
const maskOf = (art: PackArtSource): string => (typeof art === 'string' ? art : art.mask);
const artNode = (art: PackArtSource, part: string, style?: CSSProperties): ReactNode =>
  typeof art === 'string' ? <img data-part={part} src={art} alt="" draggable={false} style={style} /> : <span data-part={part} style={style}>{art.render}</span>;

function useLater(): (fn: () => void, ms: number) => void {
  const ids = useRef(new Set<ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const s = ids.current;
    return () => { s.forEach((i) => { clearTimeout(i); }); s.clear(); };
  }, []);
  return useCallback((fn, ms) => {
    const id = setTimeout(() => { ids.current.delete(id); fn(); }, ms);
    ids.current.add(id);
  }, []);
}

export interface PackArtProps {
  art: PackArtSource;
  aura: [string, string];
  label: string;
  disabled?: boolean;
  paused?: boolean;
  speed?: Speed;
  onOpen: () => void;
}
/** The shelf pack: tilts with the pointer, sways at rest, a button. */
export function PackArt({ art, aura, label, disabled, paused, speed = 1, onOpen }: PackArtProps) {
  const sp = withReducedMotion(speed);
  const still = stillSpeed(sp);
  const root = useRef<HTMLButtonElement>(null);
  const tilt = useRef<HTMLSpanElement>(null);
  const ground = useRef<HTMLSpanElement>(null);
  const aim = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const el = root.current;
    const t = tilt.current;
    if (!el || !t) return;
    const layer = (n: string): HTMLElement | null => t.querySelector(`[data-layer=${n}]`);
    const [sheen, prism, glare] = [layer('sheen'), layer('prism'), layer('glare')];
    if (still || paused) { t.style.transform = ''; return; }
    const k = PACK_DEFAULTS.shelf;
    const cur = { rx: 0, ry: 0, lx: 50, ly: 50 };
    let seen = true;
    let id = 0;
    const frame = (now: number): void => {
      id = 0;
      if (!seen || document.hidden) return;
      const a = aim.current;
      const s = now / 1000;
      const [trx, try_] = a ? [(0.5 - a.y) * 2 * k.tiltX, (a.x - 0.5) * 2 * k.tiltY] : [Math.sin(s * k.swayFreqX) * k.swayX, Math.sin(s * k.swayFreqY) * k.swayY];
      cur.rx += (trx - cur.rx) * k.ease;
      cur.ry += (try_ - cur.ry) * k.ease;
      cur.lx += ((a ? a.x * 100 : 50) - cur.lx) * k.ease;
      cur.ly += ((a ? a.y * 100 : 50) - cur.ly) * k.ease;
      t.style.transform = `rotateX(${cur.rx.toFixed(3)}deg) rotateY(${cur.ry.toFixed(3)}deg)`;
      if (sheen) sheen.style.backgroundPosition = `${cur.lx.toFixed(2)}% 50%`;
      if (prism) prism.style.backgroundPosition = `${(100 - cur.lx).toFixed(2)}% 50%`;
      if (glare) glare.style.backgroundPosition = `${cur.lx.toFixed(2)}% ${cur.ly.toFixed(2)}%`;
      if (ground.current) ground.current.style.transform = `translateX(${(-cur.ry * 1.4 * 0.4).toFixed(2)}px)`;
      id = requestAnimationFrame(frame);
    };
    const start = (): void => { if (!id && seen && !document.hidden) id = requestAnimationFrame(frame); };
    const io = typeof IntersectionObserver === 'function' ? new IntersectionObserver((e) => { seen = e.some((x) => x.isIntersecting); start(); }) : undefined;
    io?.observe(el);
    document.addEventListener('visibilitychange', start);
    start();
    return () => { io?.disconnect(); document.removeEventListener('visibilitychange', start); cancelAnimationFrame(id); };
  }, [still, paused]);
  const move = (e: RPointerEvent): void => {
    const r = e.currentTarget.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) aim.current = { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
  };
  const mask = { maskImage: `url(${maskOf(art)})`, WebkitMaskImage: `url(${maskOf(art)})` };
  return (
    <button ref={root} type="button" data-part="pack-art" data-still={still ? '' : undefined} disabled={disabled} aria-label={label} onClick={onOpen}
      onPointerMove={move} onPointerLeave={() => { aim.current = null; }}>
      <span data-part="aura" style={{ background: `radial-gradient(circle at 35% 40%, ${aura[0]}, ${aura[1]})` }} />
      <span ref={ground} data-part="ground" />
      <span ref={tilt} data-part="tilt">
        {artNode(art, 'art')}
        {(['sheen', 'prism', 'glare'] as const).map((n) => <span key={n} data-part="layer" data-layer={n} style={mask} />)}
      </span>
    </button>
  );
}

export type CueName = 'touch' | 'tear' | 'rip' | 'burst' | 'deal' | 'charge' | 'breakthrough' | 'flip' | 'revealed';
export interface CueInfo { tier: number; progress?: number | undefined; point?: { x: number; y: number } | undefined }
export interface PackLabels { hint: string; auto: string; progress: string; pack: string; reveal: string; revealAll: string; loading: string; charging: string; revealed: string }
const LABELS: PackLabels = { hint: 'Drag to tear', auto: 'Auto tear', progress: 'Tear progress', pack: 'Pack', reveal: 'Reveal card', revealAll: 'Reveal all', loading: 'Loading', charging: 'Opening', revealed: 'Revealed' };
export interface PackOpeningProps {
  art: PackArtSource;
  /** the perforation as a fraction of the pack's height (default .125) */
  tearAt?: number;
  reward: Pull[];
  back: () => ReactNode;
  face: (item: string, tier: number) => ReactNode;
  /** the reward art is ready: charging waits for it (default true) */
  assetsReady?: boolean;
  speed?: Speed;
  onCue?: (name: CueName, info: CueInfo) => void;
  onTear?: () => void;
  onRevealed?: () => void;
  footer?: ReactNode;
  /** click-to-skip overlay for the top tier while it charges */
  splash?: (tier: number) => ReactNode;
  /** 'r,g,b' strings, one per tier, for the sparks (without: the particle kit's own warm sparks) */
  tierColours?: string[];
  /** the two colours of the ambient motes (without: no motes) */
  moteColours?: [string, string];
  labels?: Partial<PackLabels>;
}

type Step = 'back' | 'charge' | 'flip' | 'up';
interface CardsProps {
  reward: Pull[];
  back: () => ReactNode;
  face: (item: string, tier: number) => ReactNode;
  sp: Speed;
  cue: (name: CueName, extra?: Partial<CueInfo>, tier?: number) => void;
  spark: (n: number, tier: number, el: Element | null) => void;
  splash?: ((tier: number) => ReactNode) | undefined;
  onDone: () => void;
  labels: PackLabels;
}
function Cards({ reward, back, face, sp, cue, spark, splash, onDone, labels }: CardsProps) {
  const later = useLater();
  const [steps, setSteps] = useState<Step[]>(() => reward.map(() => 'back'));
  const ref = useRef(steps);
  const [splashAt, setSplashAt] = useState(-1);
  const els = useRef<(HTMLElement | null)[]>([]);
  const done = useRef(false);
  const set = (i: number, s: Step): void => { ref.current = ref.current.map((x, j) => (j === i ? s : x)); setSteps(ref.current); };
  useEffect(() => { cue('deal'); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const flip = (i: number): void => {
    if (ref.current[i] === 'flip' || ref.current[i] === 'up') return;
    const tier = reward[i]!.tier;
    const T = openingTimes(tier, sp).tier;
    set(i, 'flip');
    setSplashAt(-1);
    const r = els.current[i]?.getBoundingClientRect();
    cue('flip', r ? { point: { x: r.left + r.width / 2, y: r.top + r.height / 2 } } : undefined, tier);
    spark(T.sparks, tier, els.current[i] ?? null);
    later(() => { set(i, 'up'); }, T.flip);
  };
  const activate = (i: number, quick = false): void => {
    if (ref.current[i] !== 'back') return;
    const tier = reward[i]!.tier;
    const T = openingTimes(tier, sp).tier;
    if (quick || T.charge === 0) { flip(i); return; }
    set(i, 'charge');
    cue('charge', undefined, tier);
    if (T.splashAt > 0) later(() => { if (ref.current[i] === 'charge') { setSplashAt(i); cue('breakthrough', undefined, tier); } }, T.splashAt);
    later(() => { flip(i); }, T.charge);
  };
  useEffect(() => {
    if (steps.length > 0 && steps.every((s) => s === 'up') && !done.current) { done.current = true; onDone(); }
  }, [steps]); // eslint-disable-line react-hooks/exhaustive-deps
  const deal = openingTimes(0, sp);
  const revealAll = (): void => {
    const best = Math.max(...reward.map((r) => r.tier));
    const left = reward.map((_, i) => i).filter((i) => ref.current[i] === 'back').sort((a, b) => reward[a]!.tier - reward[b]!.tier);
    left.forEach((i, k) => { later(() => { activate(i, reward[i]!.tier < best); }, k * deal.revealStagger); });
  };
  return (
    <div data-part="cards">
      {reward.map((r, i) => {
        const T = openingTimes(r.tier, sp).tier;
        const raw = OPENING_TIMES.tiers[Math.min(r.tier, OPENING_TIMES.tiers.length - 1)]!;
        const step = steps[i]!;
        const lit = step === 'flip' || step === 'up';
        return (
          <div key={i} ref={(e) => { els.current[i] = e; }} data-part="card" data-step={step} data-tier={r.tier}
            style={css({ '--pk-deal': `${String(deal.deal)}ms`, '--pk-delay': `${String(i * deal.dealStagger)}ms`, '--pk-flip': `${String(T.flip)}ms`, '--pk-turn': `${String(raw.turns * 360)}deg`, '--pk-lift': `${String(raw.lift)}px`, '--pk-grow': 1 + raw.turns * 0.04, '--pk-period': `${String(Math.round(180 - r.tier * 35))}ms` })}>
            <div data-part="turn">
              <button type="button" data-part="back" aria-label={labels.reveal} inert={step !== 'back'} autoFocus={i === 0} onClick={() => { activate(i); }}>{back()}</button>
              <div data-part="front" inert={step !== 'up'} aria-hidden={step !== 'up'}>{face(r.item, r.tier)}</div>
            </div>
            {lit && T.flash > 0 && <span data-part="flash" data-tier={r.tier} style={css({ '--pk-flash': `${String(T.flash)}ms` })} />}
            {lit && T.flash > 0 && Array.from({ length: raw.rings }, (_, k) => <span key={k} data-part="ring" style={css({ animationDelay: `${String(k * 120)}ms` })} />)}
          </div>
        );
      })}
      {reward.length > 1 && steps.includes('back') && <button type="button" data-part="reveal-all" onClick={revealAll}>{labels.revealAll}</button>}
      {splash && splashAt >= 0 && <button type="button" data-part="splash" data-tier={reward[splashAt]!.tier} onClick={() => { flip(splashAt); }}>{splash(reward[splashAt]!.tier)}</button>}
    </div>
  );
}

interface SparkEv { seed: number; n: number; x?: number | undefined; y?: number | undefined; t0: number; tier: number }
/** The opening stage: sealed pack with a tear, charge, burst, then the card(s). Put it inside the game's own dialog. */
export function PackOpening(p: PackOpeningProps) {
  const { art, reward, speed = 1, tearAt = PACK_DEFAULTS.tear.line } = p;
  const labels = { ...LABELS, ...p.labels };
  const sp = withReducedMotion(speed);
  const still = stillSpeed(sp);
  const [st, dispatch] = useReducer(openingStep, undefined, () => openingStart(p.assetsReady ?? true));
  const later = useLater();
  const props = useRef(p);
  useEffect(() => { props.current = p; spRef.current = sp; });
  const spRef = useRef(sp);
  const root = useRef<HTMLDivElement>(null);
  const arena = useRef<HTMLDivElement>(null);
  const pack = useRef<HTMLButtonElement>(null);
  const tiltEl = useRef<HTMLDivElement>(null);
  const [progress, setProgress] = useState(0);
  const [dir, setDir] = useState(1);
  const torn = useRef(false);
  const ripping = useRef(false);
  const drag = useRef<{ id: number; x0: number; y0: number; tap: boolean; dir: number } | null>(null);
  const top = Math.max(0, ...reward.map((r) => r.tier));
  const cue = (name: CueName, extra?: Partial<CueInfo>, tier = top): void => { props.current.onCue?.(name, { tier, ...extra }); };
  const fx = useRef<{ amb: Ambience; ev: SparkEv[]; t: number } | null>(null);
  const motes = useRef<Ambience | null>(null);
  const [mc0, mc1] = p.moteColours ?? [];
  useEffect(() => {
    if (mc0 === undefined || mc1 === undefined || !root.current) return;
    const amb = createAmbience({ target: () => root.current, parent: root.current, speed: () => spRef.current, fps: PACK_DEFAULTS.motes.fps, draw: motesDraw({ colours: [mc0, mc1] }) });
    amb.el.style.zIndex = '0';
    motes.current = amb;
    return () => { amb.destroy(); motes.current = null; };
  }, [mc0, mc1]);
  useEffect(() => () => { fx.current?.amb.destroy(); fx.current = null; }, []);
  useEffect(() => { motes.current?.update(); fx.current?.amb.update(); }, [sp]);
  const spark = (n: number, tier: number, el: Element | null): void => {
    if (n <= 0 || !root.current || stillSpeed(spRef.current)) return;
    if (!fx.current) {
      const f = { ev: [] as SparkEv[], t: 0, amb: undefined as unknown as Ambience };
      f.amb = createAmbience({
        target: () => root.current, parent: root.current, speed: () => spRef.current, fps: 60,
        draw: (ctx, t, w, h) => {
          f.t = t;
          for (const e of f.ev) {
            const c = props.current.tierColours?.[Math.min(e.tier, (props.current.tierColours.length || 1) - 1)];
            particles.sparks(ctx, t, { seed: e.seed, n: e.n, x: e.x ?? w / 2, y: e.y ?? h / 2, t0: e.t0, life: 700, speed: 0.7, color: c ? `rgb(${c})` : undefined, max: PACK_DEFAULTS.sparks.max });
          }
        },
      });
      f.amb.el.style.zIndex = '3';
      fx.current = f;
    }
    const f = fx.current;
    const r = root.current.getBoundingClientRect();
    const b = el?.getBoundingClientRect();
    f.ev.push({ seed: f.ev.length + 1, n, x: b ? b.left + b.width / 2 - r.left : undefined, y: b ? b.top + b.height / 2 - r.top : undefined, t0: f.t, tier });
    f.amb.update();
  };

  useEffect(() => { dispatch({ type: 'ready', ready: p.assetsReady ?? true }); }, [p.assetsReady]);
  const prev = useRef('');
  useEffect(() => {
    if (prev.current === st.phase) return;
    prev.current = st.phase;
    const T = openingTimes(top, sp);
    if (st.phase === 'charging') later(() => { dispatch({ type: 'charged' }); }, T.charge);
    if (st.phase === 'burst') {
      cue('burst');
      spark(PACK_DEFAULTS.sparks.burst, top, pack.current);
      later(() => { dispatch({ type: 'burstEnd' }); }, T.burst);
    }
    if (st.phase === 'revealed') { props.current.onRevealed?.(); cue('revealed'); }
  }, [st.phase]); // eslint-disable-line react-hooks/exhaustive-deps

  const tearPoint = (pr: number): { x: number; y: number } | undefined => {
    const r = pack.current?.getBoundingClientRect();
    return r ? { x: r.left + r.width * (dir > 0 ? pr : 1 - pr), y: r.top + r.height * tearAt } : undefined;
  };
  const complete = (): void => {
    if (torn.current) return;
    torn.current = true;
    setProgress(1);
    cue('tear', { progress: 1, point: tearPoint(1) });
    cue('rip');
    props.current.onTear?.();
    dispatch({ type: 'tear', empty: reward.length === 0 });
  };
  const autoRip = (): void => {
    if (torn.current || ripping.current || st.phase !== 'sealed') return;
    ripping.current = true;
    setDir(1);
    const ms = openingTimes(top, sp).rip;
    if (ms === 0) { complete(); return; }
    const n = Math.max(1, Math.ceil(ms / 16));
    const stepTo = (i: number): void => {
      const k = i / n;
      const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
      setProgress(e);
      if (i >= n) { complete(); return; }
      if (e > PACK_DEFAULTS.tear.crackleFrom) cue('tear', { progress: e, point: tearPoint(e) });
      later(() => { stepTo(i + 1); }, 16);
    };
    stepTo(1);
  };
  const down = (e: RPointerEvent<HTMLDivElement>): void => {
    if (st.phase !== 'sealed' || torn.current || ripping.current || !e.isPrimary || e.button !== 0) return;
    const onPack = !!pack.current?.contains(e.target as Node);
    drag.current = { id: e.pointerId, x0: e.clientX, y0: e.clientY, tap: onPack, dir: 1 };
    e.currentTarget.setPointerCapture?.(e.pointerId);
    if (onPack) cue('touch', { point: { x: e.clientX, y: e.clientY } });
  };
  const move = (e: RPointerEvent<HTMLDivElement>): void => {
    const d = drag.current;
    const r = e.currentTarget.getBoundingClientRect();
    if (!d) {
      if (st.phase === 'sealed' && tiltEl.current && r.width > 0 && r.height > 0) {
        const x = (e.clientX - r.left) / r.width;
        const y = (e.clientY - r.top) / r.height;
        tiltEl.current.style.transform = `rotateX(${String((0.5 - y) * 2 * PACK_DEFAULTS.stage.tiltX)}deg) rotateY(${String((x - 0.5) * 2 * PACK_DEFAULTS.stage.tiltY)}deg)`;
      }
      return;
    }
    if (d.id !== e.pointerId || torn.current) return;
    const dx = e.clientX - d.x0;
    if (Math.abs(dx) > PACK_DEFAULTS.tear.lockDist) { d.dir = Math.sign(dx); setDir(d.dir); }
    if (Math.hypot(dx, e.clientY - d.y0) > PACK_DEFAULTS.tear.tapSlop) d.tap = false;
    const pr = tearProgress(dx, r.width);
    setProgress(pr);
    if (pr > PACK_DEFAULTS.tear.crackleFrom) cue('tear', { progress: pr, point: { x: e.clientX, y: e.clientY } });
    if (tearComplete(pr)) { drag.current = null; complete(); }
  };
  const up = (e: RPointerEvent<HTMLDivElement>): void => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    const pr = tearProgress(e.clientX - d.x0, e.currentTarget.getBoundingClientRect().width);
    const a = tearRelease(pr, d.tap);
    if (a === 'complete') complete();
    else if (a === 'rip') autoRip();
    else setProgress(0);
  };
  const cancel = (): void => { drag.current = null; if (!torn.current && !ripping.current) setProgress(0); };

  const phase = st.phase;
  const T = openingTimes(top, sp);
  const away = phase === 'burst';
  const strip = away
    ? { transform: `translate(${String(dir * 130)}%, -130%) rotate(${String(dir * 42)}deg)`, opacity: 0, transformOrigin: dir > 0 ? '0% 100%' : '100% 100%' }
    : { transform: `translateY(${String(-progress)}rem) rotate(${String(-dir * progress * 11)}deg)`, transformOrigin: dir > 0 ? '0% 100%' : '100% 100%' };
  const body = away ? { transform: 'translateY(5rem) scale(.88)', opacity: 0 } : undefined;
  const showCards = phase === 'cards' || (phase === 'revealed' && !st.empty);
  const status = phase === 'charging' ? (st.waited && !st.ready ? labels.loading : labels.charging) : phase === 'revealed' ? labels.revealed : '';
  return (
    <div ref={root} data-part="pack-stage" data-phase={phase} data-still={still ? '' : undefined}>
      <div data-part="content">
        {(phase === 'sealed' || phase === 'charging' || phase === 'burst') && (
          <div ref={arena} data-part="arena" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel}
            onPointerLeave={() => { if (tiltEl.current && !drag.current) tiltEl.current.style.transform = ''; }}>
            <div ref={tiltEl} data-part="stage-tilt" style={{ transition: 'transform 120ms ease-out' }}>
              <button ref={pack} type="button" data-part="pack" aria-label={labels.pack} autoFocus style={css({ '--pk-burst': `${String(T.burst)}ms` })}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); autoRip(); } }}>
                <span data-part="tilt">
                  <span data-part="body" style={body}>{artNode(art, 'piece', { clipPath: `inset(${String(tearAt * 100)}% 0 0 0)` })}</span>
                  <span data-part="slit" style={{ top: `${String(tearAt * 100)}%`, opacity: progress }} />
                  <span data-part="fan" style={{ top: `${String(tearAt * 100 - 30)}%`, opacity: progress, transform: `scale(${String(0.4 + progress * 0.6)})` }} />
                  <span data-part="strip" style={strip}>{artNode(art, 'piece', { clipPath: `inset(0 0 ${String((1 - tearAt) * 100)}% 0)` })}</span>
                  {phase === 'sealed' && progress === 0 && <span data-part="cut" style={{ top: `${String(tearAt * 100)}%` }} />}
                </span>
              </button>
            </div>
          </div>
        )}
        {phase === 'sealed' && (
          <div data-part="guide">
            <span>{labels.hint}</span>
            <div data-part="meter" role="progressbar" aria-label={labels.progress} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
              <span style={{ transform: `scaleX(${String(progress)})`, transformOrigin: dir > 0 ? '0 50%' : '100% 50%' }} />
            </div>
            <button type="button" data-part="auto" onClick={autoRip}>{labels.auto}</button>
          </div>
        )}
        {showCards && <Cards reward={reward} back={p.back} face={p.face} sp={sp} cue={cue} spark={spark} splash={p.splash} onDone={() => { dispatch({ type: 'done' }); }} labels={labels} />}
        {phase === 'revealed' && p.footer !== undefined && <div data-part="footer">{p.footer}</div>}
      </div>
      {phase === 'burst' && T.burst > 0 && <span data-part="flash" style={css({ '--pk-flash': `${String(T.burst)}ms` })} />}
      <div className="pk-sr" role="status">{status}</div>
    </div>
  );
}
