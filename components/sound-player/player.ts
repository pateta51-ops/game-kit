// Graph: source -> voice gain -> bus (sounds | voice | music) -> master -> limiter -> destination
//        scheduled music -> music bus -> duck -> master
//        immediate layers / ducked ambience -> its gain -> duck -> music bus
// A cue is never cut: it plays out, or its gain ramps to zero over MIN_FADE_MS or more before its source stops.

import { startSynthVoice, synthLength, type SynthVoice } from './synth.ts';

export type Tier = 'quiet' | 'normal' | 'loud';
export type Bus = 'sounds' | 'voice' | 'music';
export const MIN_FADE_MS = 150;
export type EndHow = 'ended' | 'faded' | 'dropped';

export interface CueDef {
  /** The variations, paths under `base`. None: the cue is silent. */
  files: readonly string[];
  /** Played when the cue has no file, or none that loads. */
  synth?: readonly SynthVoice[];
  tier: Tier;
  priority?: 1 | 2 | 3;
  gainDb?: number;
  bus?: Bus;
  /** How far the music drops while this cue plays (default: the table's `duck` for its tier or bus; 0: not at all). */
  duckDb?: number;
  /** How many of this cue at once (default: the table's `maxPerCue`). */
  max?: number;
  /** Information only: never a stop time. */
  lengthMs?: number;
}

export interface MusicDef {
  bpm: number;
  beatsPerBar?: number;
  fadeMs?: number;
  /** A state sounds at least this long before the next one starts. */
  holdMs?: number;
  stateHoldMs?: Record<string, number>;
  holdExempt?: string[];
  /** Layer name to file: loops of equal length. */
  layers: Readonly<Record<string, string>>;
  /** State name to the gain (0 to 1) of each layer it has. */
  states: Readonly<Record<string, Readonly<Record<string, number>>>>;
  /** State name to a file played once, on the music bus, when that state starts; it fades when the state is left. */
  once?: Readonly<Record<string, string>>;
  /** `once` states that are temporary: entering one from a `once` track still playing shelves that track and its position; going back to it resumes there, going anywhere else drops the shelf. Looping layers keep their own clock and need no shelf. */
  interludes?: readonly string[];
  /** State name to the ms of the fades (layers and `once` track) when entering that state; others use `fadeMs`. */
  stateFadeMs?: Readonly<Record<string, number>>;
  /** `once` state to the state entered when its track plays out (not when stopped early or shelved), or null for silence. */
  then?: Readonly<Record<string, string | null>>;
}

export interface SoundTable {
  cues: Readonly<Record<string, CueDef>>;
  tierDb?: Partial<Record<Tier, number>>;
  maxPerCue?: number;
  maxVoices?: number;
  voicePolicy?: 'tier' | 'priority';
  dedupeMs?: number;
  /** How far the music drops under a loud cue and under the voice bus (default 8 each); `ambience`: it drops too. */
  duck?: { loudDb?: number; voiceDb?: number; ambience?: boolean; timing?: 'immediate' | 'scheduled' };
  /** A cue asked for before its file is decoded still plays when that takes no longer than this (default 200). */
  lateMs?: number;
  music?: MusicDef;
  ambience?: Readonly<Record<string, string>>;
  /** Ambience loops get their last `ambienceSeamMs` crossfaded into the head, so any recording loops without a tick (off: as recorded). */
  ambienceSeamMs?: number;
}

/** A copy of `b` shorter by `ms`, its tail mixed (equal power) into its head: looped, the seam is continuous. */
export function seamLoop(ctx: AudioContext, b: AudioBuffer, ms: number): AudioBuffer {
  const x = Math.min(Math.round((ms * b.sampleRate) / 1000), b.length >> 1);
  if (!(x > 0) || typeof b.getChannelData !== 'function') return b;
  const n = b.length - x;
  const out = ctx.createBuffer(b.numberOfChannels, n, b.sampleRate);
  for (let c = 0; c < b.numberOfChannels; c += 1) {
    const s = b.getChannelData(c);
    const d = out.getChannelData(c);
    d.set(s.subarray(0, n));
    for (let i = 0; i < x; i += 1) d[i] = (s[i] ?? 0) * Math.sin((i / x) * Math.PI / 2) + (s[n + i] ?? 0) * Math.cos((i / x) * Math.PI / 2);
  }
  return out;
}

export interface Volumes {
  music: number;
  sounds: number;
  voice: number;
  muted: boolean;
}

type Listens = { addEventListener: (type: string, f: () => void) => void; removeEventListener: (type: string, f: () => void) => void };

/** Picks cues: a function of the name and definition, or `buses` (a cue with no bus is on `sounds`) and/or `cues` (names); both given: both must match. */
export type CueFilter = ((cue: string, def: CueDef) => boolean) | { buses?: readonly Bus[]; cues?: readonly string[] };

export interface SoundPlayerOptions {
  /** Format fallback (default `{ '.webm': '.m4a' }`; `{}`: off): a file with a key as extension loads its sibling with the value instead when the browser says it cannot play the key's format (`canPlayType`, so the file is not fetched) or when fetching or decoding it fails. One take, not two; a sibling that is missing only warns. */
  fallback?: Readonly<Record<string, string>>;
  table: SoundTable;
  /** Which cues are decoded in the background after the first tap (default: every cue not on the music bus). Others still load when first played. */
  autoPreload?: CueFilter;
  /** Prefix of every file (ends with `/`). */
  base?: string;
  volumes?: Partial<Volumes>;
  /** Called with the new volumes after every change: the game stores them. */
  onVolumes?: (v: Volumes) => void;
  /** Tests: no context is ever made, nothing plays. */
  silent?: boolean;
  context?: () => AudioContext;
  fetch?: (url: string) => Promise<Response>;
  random?: () => number;
  /** Where the first tap is heard (default `window`). */
  target?: Listens;
  document?: Listens & { hidden: boolean };
  /** A `once` music track played out (not stopped early): its state name, before any `then` chain. */
  onMusicEnd?: (state: string) => void;
}

export interface SoundPlayer {
  /** Called by the first tap or key; a game may call it from its own gesture handler. */
  unlock: () => Promise<void>;
  /** `onEnd(how)` is called exactly once: 'ended' (played out), 'faded' (stopped by a fade) or 'dropped' (never started, also before the first tap or when the file never loads). */
  play: (cue: string, o?: { times?: number; delayMs?: number; /** Semitones, 0 = as recorded; a file plays at that rate (shorter when higher), a synth cue's frequencies are scaled. */ pitch?: number; onEnd?: (how: EndHow) => void }) => void;
  /** False when the cue is not in the table or has no file that decoded; true when it can play or is not decoded yet. */
  canPlay: (cue: string) => boolean;
  /** Fades the playing cues (all, or one name) over `ms`, never less than MIN_FADE_MS. */
  stopCues: (ms?: number, cue?: string) => void;
  setState: (state: string | null) => void;
  setAmbience: (name: string | null, gain?: number) => void;
  setVolumes: (v: Partial<Volumes>) => void;
  volumes: () => Volumes;
  /** Ducks the music (by the table's voice depth, or `db`) until the returned function is called. */
  duck: (db?: number) => () => void;
  /** Plays a whole track (`take`: the index of the file to play, else one is picked at random): a cue on the music bus, loaded on its first play (never at the first tap), fading in over `fadeInMs` (default 0). It plays once (or loops with `loop`) and is never cut by the voice limit. Fade it out with `stopCues(ms, cue)`; `onEnd` as `play`. Crossfade: `stopCues(2000, a); playTrack(b, { fadeInMs: 2000 })`. */
  playTrack: (cue: string, o?: { fadeInMs?: number; loop?: boolean; take?: number; onEnd?: (how: EndHow) => void }) => void;
  /** Decodes these cues first (cues not on the music bus are all decoded after the first tap anyway; music-bus cues only when listed here or played). */
  preload: (cues: readonly string[]) => Promise<void>;
  /** Decodes every cue matching `filter` (default: all not on the music bus). */
  preloadAll: (filter?: CueFilter) => Promise<void>;
  /** Frees the decoded audio of every cue matching `filter` and returns how many were freed. Playing cues go on; a freed cue is decoded again when next played or preloaded. */
  release: (filter: CueFilter) => number;
  /** Cues playing now. */
  count: () => number;
  dispose: () => void;
}

export const SOUND_DEFAULTS = Object.freeze({
  tierDb: Object.freeze({ quiet: -12, normal: -6, loud: 0 }),
  maxPerCue: 3,
  maxVoices: 12,
  lateMs: 200,
  duck: Object.freeze({ loudDb: 8, voiceDb: 8, ambience: false, timing: 'immediate' }),
  music: Object.freeze({ fadeMs: 2000, holdMs: 0, beatsPerBar: 4 }),
});
const RANK: Record<Tier, number> = { quiet: 0, normal: 1, loud: 2 };
const BUSES = ['sounds', 'voice', 'music'] as const;
const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);
const lin = (db: number): number => 10 ** (db / 20);

type Pt = readonly [number, number];
interface Fader {
  node: GainNode;
  at: (time: number) => number;
  ramp: (target: number, start: number, ms: number) => void;
}
function fader(ctx: AudioContext, v: number, out: AudioNode): Fader {
  const node = ctx.createGain();
  node.gain.value = v;
  node.connect(out);
  let pts: Pt[] = [[0, v]];
  const at = (t: number): number => {
    let p = pts[0] ?? [0, v];
    if (t <= p[0]) return p[1];
    for (const q of pts) {
      if (q[0] >= t) return q[0] === p[0] ? q[1] : p[1] + ((q[1] - p[1]) * (t - p[0])) / (q[0] - p[0]);
      p = q;
    }
    return p[1];
  };
  return {
    node,
    at,
    ramp(target, start, ms) {
      const now = ctx.currentTime;
      const s = Math.max(start, now);
      const next: Pt[] = [[now, at(now)], ...pts.filter((p) => p[0] > now && p[0] < s), [s, at(s)], [s + ms / 1000, target]];
      node.gain.cancelScheduledValues(now);
      node.gain.setValueAtTime(at(now), now);
      for (const p of next.slice(1)) node.gain.linearRampToValueAtTime(p[1], p[0]);
      pts = next;
    },
  };
}

interface Voice {
  cue: string;
  rank: number;
  at?: number;
  music?: boolean;
  fade: Fader;
  srcs: AudioScheduledSourceNode[];
  left: number;
  unduck: (() => void) | null;
  onEnd?: ((how: EndHow) => void) | undefined;
}

export function createSoundPlayer(o: SoundPlayerOptions): SoundPlayer {
  const { table } = o;
  const base = o.base ?? '';
  const random = o.random ?? Math.random;
  const get = o.fetch ?? ((u: string) => fetch(u));
  const doc = o.document ?? (typeof document === 'undefined' ? undefined : document);
  const target = o.target ?? (typeof window === 'undefined' ? undefined : window);
  let vol: Volumes = { music: 1, sounds: 1, voice: 1, muted: false, ...o.volumes };
  let hidden = doc?.hidden ?? false;
  let wantState: string | null = null;
  let wantAmb: { name: string; gain: number } | null = null;
  const warned = new Set<string>();
  const warn = (what: string, err?: unknown): void => {
    if (warned.has(what)) return;
    warned.add(what);
    console.warn(`sound: ${what} is silent`, err ?? '');
  };

  const live = (ctx: AudioContext) => {
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -3;
    limiter.ratio.value = 20;
    limiter.knee.value = 0;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.1;
    limiter.connect(ctx.destination);
    const master = fader(ctx, vol.muted || hidden ? 0 : 1, limiter);
    const scheduledDuck = (table.duck?.timing ?? SOUND_DEFAULTS.duck.timing) === 'scheduled';
    const duckAmbience = table.duck?.ambience ?? SOUND_DEFAULTS.duck.ambience;
    const scheduledDucker = scheduledDuck ? fader(ctx, 1, master.node) : null;
    const buses = {
      sounds: fader(ctx, clamp01(vol.sounds), master.node),
      voice: fader(ctx, clamp01(vol.voice), master.node),
      music: fader(ctx, clamp01(vol.music), scheduledDucker?.node ?? master.node),
    };
    const ducker = scheduledDucker ?? fader(ctx, 1, buses.music.node);
    const duckedMusic = scheduledDuck ? buses.music.node : ducker.node;
    const unduckedAmbience = scheduledDuck && table.ambience && !duckAmbience
      ? fader(ctx, clamp01(vol.music), master.node) : null;
    const levels = (): void => {
      const now = ctx.currentTime;
      master.ramp(vol.muted || hidden ? 0 : 1, now, MIN_FADE_MS);
      for (const k of BUSES) buses[k].ramp(clamp01(vol[k]), now, MIN_FADE_MS);
      unduckedAmbience?.ramp(clamp01(vol.music), now, MIN_FADE_MS);
    };
    const ducks: { db: number; start: number; end: number }[] = [];
    let depth = 0;
    const reduck = (): void => {
      const now = ctx.currentTime;
      if (!scheduledDuck) {
        const d = Math.max(0, ...ducks.map((x) => x.db));
        if (d !== depth) ducker.ramp(lin(-d), now, d > depth ? MIN_FADE_MS : 500);
        depth = d;
        return;
      }
      const points = new Set([now]);
      for (const { start, end } of ducks) {
        if (start > now) points.add(start);
        if (end > now && Number.isFinite(end)) points.add(end);
      }
      let previous: number | undefined;
      for (const at of [...points].sort((a, b) => a - b)) {
        const d = Math.max(0, ...ducks.filter((x) => x.start <= at && at < x.end).map((x) => x.db));
        if (at === now || d !== previous) ducker.ramp(lin(-d), at, lin(-d) < ducker.at(at) ? 40 : 450);
        previous = d;
      }
    };
    const duck = (db = table.duck?.voiceDb ?? SOUND_DEFAULTS.duck.voiceDb, start = ctx.currentTime, end = Infinity): (() => void) => {
      if (!(db > 0)) return () => undefined;
      const e = { db, start, end };
      ducks.push(e);
      reduck();
      return () => {
        const i = ducks.indexOf(e);
        if (i < 0) return;
        ducks.splice(i, 1);
        if (!scheduledDuck || end > ctx.currentTime) reduck();
      };
    };
    const bed = duckAmbience ? duckedMusic : unduckedAmbience?.node ?? buses.music.node;

    const fb = o.fallback ?? { '.webm': '.m4a' };
    const MIME: Record<string, string> = { '.webm': 'audio/webm; codecs="opus"', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.opus': 'audio/ogg; codecs="opus"', '.mp3': 'audio/mpeg' };
    const playable = (ext: string): boolean => {
      const m = MIME[ext];
      if (m === undefined || typeof Audio === 'undefined') return true;
      try {
        return new Audio().canPlayType(m) !== '';
      } catch {
        return true;
      }
    };
    const one = async (file: string): Promise<AudioBuffer> => {
      const r = await get(base + file);
      if (!r.ok) throw new Error(`${String(r.status)} ${file}`);
      return await ctx.decodeAudioData(await r.arrayBuffer());
    };
    const decode = async (file: string, what: string): Promise<AudioBuffer | null> => {
      const dot = file.lastIndexOf('.');
      const ext = dot < 0 ? '' : file.slice(dot).toLowerCase();
      const alt = fb[ext] === undefined ? undefined : file.slice(0, dot) + fb[ext];
      let use = file;
      try {
        if (alt !== undefined && !playable(ext)) use = alt;
        try {
          return await one(use);
        } catch (err) {
          if (alt === undefined || use === alt) throw err;
          use = alt;
          return await one(alt);
        }
      } catch (err) {
        warn(`${what} (${use})`, err);
        return null;
      }
    };

    // ---- cues
    const buffers = new Map<string, AudioBuffer[]>();
    const loading = new Map<string, Promise<void>>();
    const load = (name: string): Promise<void> => {
      let p = loading.get(name);
      if (p === undefined) {
        p = Promise.all((table.cues[name]?.files ?? []).map((f) => decode(f, `cue ${name}`))).then((list) => {
          const ok = list.filter((b) => b !== null);
          if (ok.length === 0 && !table.cues[name]?.synth?.length) warn(`cue ${name}`, 'no file');
          if (loading.get(name) === p) buffers.set(name, ok);
        });
        loading.set(name, p);
      }
      return p;
    };
    const preload = async (first: readonly string[]): Promise<void> => {
      await Promise.all(first.map(load));
    };
    const matches = (f: CueFilter, k: string): boolean => {
      const d = table.cues[k];
      if (d === undefined) return false;
      if (typeof f === 'function') return f(k, d);
      return (f.buses === undefined || f.buses.includes(d.bus ?? 'sounds')) && (f.cues === undefined || f.cues.includes(k));
    };
    const preloadAll = async (f?: CueFilter): Promise<void> => {
      for (const k of Object.keys(table.cues)) if (f ? matches(f, k) : table.cues[k]?.bus !== 'music') await load(k);
    };
    const release = (f: CueFilter): number => {
      let n = 0;
      for (const k of Object.keys(table.cues)) if (matches(f, k) && (loading.delete(k) || buffers.has(k))) {
        buffers.delete(k);
        n++;
      }
      return n;
    };
    const asking = new Map<string, { onEnd?: ((how: EndHow) => void) | undefined }>();
    const playTrack = (name: string, opts: { fadeInMs?: number; loop?: boolean; take?: number; onEnd?: (how: EndHow) => void } = {}): void => {
      const def = table.cues[name];
      if (def === undefined) {
        warn(`cue ${name}`, 'not in the table');
        return opts.onEnd?.('dropped');
      }
      if (asking.has(name) || voices.some((v) => v.cue === name && v.music)) return opts.onEnd?.('dropped');
      const req = { onEnd: opts.onEnd };
      asking.set(name, req);
      void load(name).then(() => (buffers.has(name) ? undefined : load(name))).then(() => {
        if (asking.get(name) !== req) return;
        asking.delete(name);
        let began = false;
        try {
          const list = buffers.get(name) ?? [];
          const skip = list.length > 2 && lastPick.has(name);
          let n = Math.floor(random() * (list.length - (skip ? 1 : 0)));
          if (skip && n >= (lastPick.get(name) ?? Infinity)) n += 1;
          const tk = Number.isInteger(opts.take) && list[opts.take as number] ? (opts.take as number) : n;
          lastPick.set(name, tk);
          const buffer = list[tk];
          if (buffer === undefined || ctx.state !== 'running' || hidden) return;
          const level = lin((table.tierDb?.[def.tier] ?? SOUND_DEFAULTS.tierDb[def.tier]) + (def.gainDb ?? 0));
          const fin = Math.max(0, opts.fadeInMs ?? 0);
          const v: Voice = { cue: name, rank: RANK[def.tier], music: true, fade: fader(ctx, fin > 0 ? 0 : level, buses.music.node), srcs: [], left: 1, unduck: null, onEnd: opts.onEnd };
          const src = ctx.createBufferSource();
          src.buffer = buffer;
          if (opts.loop) src.loop = true;
          src.connect(v.fade.node);
          src.onended = () => {
            done(v, 'ended');
            v.fade.node.disconnect();
          };
          if (fin > 0) v.fade.ramp(level, ctx.currentTime, fin);
          src.start(ctx.currentTime);
          v.srcs.push(src);
          voices.push(v);
          began = true;
        } catch (err) {
          warn(`cue ${name}`, err);
        } finally {
          if (!began) opts.onEnd?.('dropped');
        }
      }, () => {
        if (asking.get(name) !== req) return;
        asking.delete(name);
        opts.onEnd?.('dropped');
      });
    };
    const voices: Voice[] = [];
    const lastAt = new Map<string, number>();
    const lastPick = new Map<string, number>();
    const done = (v: Voice, how: EndHow): void => {
      const i = voices.indexOf(v);
      if (i >= 0) voices.splice(i, 1);
      v.unduck?.();
      v.unduck = null;
      const e = v.onEnd;
      v.onEnd = undefined;
      e?.(how);
    };
    const stop = (v: Voice, ms = MIN_FADE_MS): void => {
      const now = ctx.currentTime;
      const f = Math.max(MIN_FADE_MS, ms);
      v.fade.ramp(0, now, f);
      for (const s of v.srcs) {
        try {
          s.stop(now + f / 1000 + 0.01);
        } catch {
          // already ended
        }
      }
      done(v, 'faded');
    };
    const canPlay = (name: string): boolean => table.cues[name] !== undefined && ((buffers.get(name)?.length ?? 1) > 0 || !!table.cues[name]?.synth?.length);
    const play = (name: string, opts: { times?: number; delayMs?: number; pitch?: number; onEnd?: (how: EndHow) => void } = {}): void => {
      const rate = Number.isFinite(opts.pitch) ? 2 ** ((opts.pitch as number) / 12) : 1;
      let began = false;
      let deferred = false;
      try {
        if (ctx.state !== 'running' || hidden) return;
        const def = table.cues[name];
        if (def === undefined) return warn(`cue ${name}`, 'not in the table');
        if (def.bus === 'music' && buffers.get(name) === undefined) return (deferred = true), playTrack(name, opts.onEnd ? { onEnd: opts.onEnd } : {});
        const list = def.files.length === 0 && def.synth?.length ? [] : buffers.get(name);
        if (list === undefined) {
          const asked = ctx.currentTime;
          const delay = opts.delayMs ?? 0;
          deferred = true;
          const giveUp = setTimeout(() => opts.onEnd?.('dropped'), delay + (table.lateMs ?? SOUND_DEFAULTS.lateMs) + 2000);
          return void load(name).then(() => {
            clearTimeout(giveUp);
            const ms = (ctx.currentTime - asked) * 1000;
            if (ms - delay <= (table.lateMs ?? SOUND_DEFAULTS.lateMs)) play(name, { ...opts, delayMs: Math.max(0, delay - ms) });
            else opts.onEnd?.('dropped');
          }, () => opts.onEnd?.('dropped'));
        }
        const synth = list.length === 0 ? (def.synth ?? []) : [];
        if (list.length === 0 && synth.length === 0) return;
        const when = ctx.currentTime + Math.max(0, opts.delayMs ?? 0) / 1000;
        const last = lastAt.get(name);
        if (last !== undefined && Math.abs(when - last) < (table.dedupeMs ?? 40) / 1000) return;
        const priority = table.voicePolicy === 'priority';
        const rank = priority ? 4 - (def.priority ?? 2) : RANK[def.tier];
        const same = voices.filter((v) => v.cue === name);
        const cap = def.max ?? table.maxPerCue ?? SOUND_DEFAULTS.maxPerCue;
        const room = voices.length - (same.length >= cap ? 1 : 0) < (table.maxVoices ?? SOUND_DEFAULTS.maxVoices);
        const victim = room ? undefined : voices
          .filter((v) => !v.music && (v.rank < rank || (v.rank === rank && (!priority || rank > 1))))
          .sort((x, y) => x.rank - y.rank || (priority ? (x.at ?? 0) - (y.at ?? 0) : 0))[0];
        if (!room && victim === undefined) return;
        if (same[0] !== undefined && same.length >= cap) stop(same[0]);
        if (victim !== undefined && voices.includes(victim)) stop(victim);
        lastAt.set(name, when);
        const bus = def.bus ?? 'sounds';
        const db = def.duckDb ?? (bus === 'voice' ? (table.duck?.voiceDb ?? SOUND_DEFAULTS.duck.voiceDb) : def.tier === 'loud' ? (table.duck?.loudDb ?? SOUND_DEFAULTS.duck.loudDb) : 0);
        const v: Voice = {
          cue: name,
          rank,
          at: when,
          music: bus === 'music',
          fade: fader(ctx, lin((table.tierDb?.[def.tier] ?? SOUND_DEFAULTS.tierDb[def.tier]) + (def.gainDb ?? 0)), buses[bus].node),
          srcs: [],
          left: 0,
          unduck: !scheduledDuck && db > 0 ? duck(db) : null,
          onEnd: opts.onEnd,
        };
        let t = when;
        const times = Math.max(1, Math.floor(opts.times ?? 1));
        for (let i = 0; i < times; i += 1)
          for (const s of synth) {
            const src = startSynthVoice(ctx, v.fade.node, s, when + i * synthLength(synth), rate);
            if (src === null) continue;
            src.onended = () => {
              if ((v.left -= 1) > 0) return;
              done(v, 'ended');
              v.fade.node.disconnect();
            };
            v.srcs.push(src);
            v.left += 1;
          }
        for (let i = 0; synth.length === 0 && i < times; i += 1) {
          const skip = list.length > 2 && lastPick.has(name);
          let n = Math.floor(random() * (list.length - (skip ? 1 : 0)));
          if (skip && n >= (lastPick.get(name) ?? Infinity)) n += 1;
          lastPick.set(name, n);
          const buffer = list[n];
          if (buffer === undefined) continue;
          const src = ctx.createBufferSource();
          src.buffer = buffer;
          if (rate !== 1) src.playbackRate.value = rate;
          src.connect(v.fade.node);
          src.onended = () => {
            if ((v.left -= 1) > 0) return;
            done(v, 'ended');
            v.fade.node.disconnect();
          };
          src.start(t);
          t += buffer.duration / rate;
          v.srcs.push(src);
          v.left += 1;
        }
        if (scheduledDuck && db > 0 && bus !== 'music' && v.left > 0) {
          const end = synth.length ? when + times * synthLength(synth) : t;
          v.unduck = duck(db, when, Math.max(end, when + 0.04));
        }
        voices.push(v);
        began = true;
        if (v.left === 0) done(v, 'dropped');
      } catch (err) {
        warn(`cue ${name}`, err);
      } finally {
        if (!began && !deferred) opts.onEnd?.('dropped');
      }
    };

    // ---- music: every layer loops from one start; a state is a set of gains
    const m = table.music;
    const bar = m ? ((m.beatsPerBar ?? SOUND_DEFAULTS.music.beatsPerBar) * 60) / m.bpm : 1;
    const fadeMs = m?.fadeMs ?? SOUND_DEFAULTS.music.fadeMs;
    let layers: Map<string, Fader> | null = null;
    let epoch = 0;
    let starting = false;
    let held: { at: number; name: string | null } | null = null;
    let pending: { at: number; name: string | null } | null = null;
    let asked: string | null | undefined;
    const tunes = new Map<string, AudioBuffer>();
    let once: { f: Fader; src: AudioBufferSourceNode; at: number; off: number; name: string } | null = null;
    let shelf: { name: string; pos: number } | null = null;
    const schedule = (): void => {
      if (!m || !layers || wantState === asked) return;
      asked = wantState;
      const now = ctx.currentTime;
      if (pending && pending.at <= now) held = pending;
      let at = now;
      if (held) at = epoch + Math.ceil((Math.max(now, held.at + (wantState !== null && m.holdExempt?.includes(wantState) ? 0 : ((held.name === null ? undefined : m.stateHoldMs?.[held.name]) ?? m.holdMs ?? SOUND_DEFAULTS.music.holdMs)) / 1000) - epoch) / bar - 1e-6) * bar;
      if (wantState !== null && m.states[wantState] === undefined && m.once?.[wantState] === undefined) warn(`music state ${wantState}`, 'not in the table');
      const gains = wantState === null ? {} : (m.states[wantState] ?? {});
      const fade = (wantState === null ? undefined : m.stateFadeMs?.[wantState]) ?? fadeMs;
      for (const [k, f] of layers) f.ramp(clamp01(gains[k] ?? 0), at, fade);
      if (held) pending = { at, name: wantState };
      else held = { at, name: wantState };
      if (once) {
        const len = tunes.get(once.name)?.duration ?? 0;
        if (wantState !== null && wantState !== once.name && m.interludes?.includes(wantState) && !m.interludes.includes(once.name) && once.at < at && at - once.at + once.off < len) shelf = { name: once.name, pos: at - once.at + once.off };
        if (once.at <= now) once.f.ramp(0, at, fade);
        once.src.stop(once.at <= now ? at + fade / 1000 + 0.01 : now);
        once = null;
      }
      if (shelf && shelf.name !== wantState && !(wantState !== null && m.interludes?.includes(wantState))) shelf = null;
      const tune = wantState === null ? undefined : tunes.get(wantState);
      if (tune) {
        const pos = shelf?.name === wantState ? shelf.pos : 0;
        if (pos > 0) shelf = null;
        const f = fader(ctx, 1, duckedMusic);
        const src = ctx.createBufferSource();
        src.buffer = tune;
        src.connect(f.node);
        const mine = { f, src, at, off: pos, name: wantState ?? '' };
        src.onended = () => {
          f.node.disconnect();
          if (once !== mine) return;
          once = null;
          o.onMusicEnd?.(mine.name);
          const next = m.then?.[mine.name];
          if (next === undefined) return;
          wantState = next;
          asked = undefined;
          setState();
        };
        src.start(at, pos);
        once = mine;
      }
    };
    const setState = (): void => {
      if (!m) return;
      if (layers) return schedule();
      if (starting || wantState === null) return;
      starting = true;
      const loops = Promise.all(Object.entries(m.layers).map(async ([k, f]) => [k, await decode(f, `layer ${k}`)] as const));
      const ones = Promise.all(Object.entries(m.once ?? {}).map(async ([k, f]) => [k, await decode(f, `music ${k}`)] as const));
      void Promise.all([loops, ones]).then(([got, one]) => {
        try {
          for (const [k, b] of one) if (b) tunes.set(k, b);
          epoch = ctx.currentTime + 0.05;
          layers = new Map();
          for (const [k, b] of got) {
            if (b === null) continue;
            const f = fader(ctx, 0, duckedMusic);
            const s = ctx.createBufferSource();
            s.buffer = b;
            s.loop = true;
            s.connect(f.node);
            s.start(epoch);
            layers.set(k, f);
          }
          schedule();
        } catch (err) {
          warn('music', err);
        }
      });
    };

    // ---- ambience: one loop, crossfaded, off the bar
    let amb: { name: string; f: Fader; src: AudioBufferSourceNode } | null = null;
    const setAmbience = (): void => {
      const w = wantAmb;
      const now = ctx.currentTime;
      if (amb && amb.name === w?.name) return amb.f.ramp(clamp01(w.gain), now, fadeMs);
      if (amb) {
        const old = amb;
        amb = null;
        old.f.ramp(0, now, fadeMs);
        old.src.onended = () => old.f.node.disconnect();
        old.src.stop(now + fadeMs / 1000 + 0.01);
      }
      if (!w) return;
      const file = table.ambience?.[w.name];
      if (file === undefined) return warn(`ambience ${w.name}`, 'not in the table');
      void decode(file, `ambience ${w.name}`).then((b) => {
        try {
          if (b === null || wantAmb?.name !== w.name || amb) return;
          const f = fader(ctx, 0, bed);
          const src = ctx.createBufferSource();
          src.buffer = table.ambienceSeamMs ? seamLoop(ctx, b, table.ambienceSeamMs) : b;
          src.loop = true;
          src.connect(f.node);
          src.start(ctx.currentTime);
          f.ramp(clamp01(wantAmb.gain), ctx.currentTime, fadeMs);
          amb = { name: w.name, f, src };
        } catch (err) {
          warn(`ambience ${w.name}`, err);
        }
      });
    };

    return {
      play,
      stopCues: (ms?: number, cue?: string) => {
        for (const [k, q] of [...asking]) if (cue === undefined || k === cue) {
          asking.delete(k);
          q.onEnd?.('faded');
        }
        for (const v of [...voices]) if (cue === undefined || v.cue === cue) stop(v, ms);
      },
      setState,
      setAmbience,
      levels,
      duck,
      preload,
      preloadAll,
      release,
      playTrack,
      count: () => voices.length,
      canPlay,
    };
  };

  let ctx: AudioContext | null = null;
  let a: ReturnType<typeof live> | null = null;
  let off = (): void => undefined;
  let first: readonly string[] = [];
  const unlock = async (): Promise<void> => {
    if (o.silent || a) return;
    try {
      ctx ??= (o.context ?? (() => new AudioContext()))();
      const c = ctx;
      await c.resume();
      if (a || c.state !== 'running') return;
      a = live(c);
      void a.preload(first).then(() => a?.preloadAll(o.autoPreload));
      a.setState();
      a.setAmbience();
    } catch (err) {
      warn('the audio context', err);
    }
  };
  // the listeners stay: a context suspended later (a phone lock, a call) resumes on the next tap
  const tap = (): void => {
    if (a && ctx) {
      if (ctx.state !== 'running') void ctx.resume().catch(() => undefined);
    } else void unlock();
  };
  const seen = (): void => {
    hidden = doc?.hidden ?? false;
    if (!hidden && ctx && ctx.state !== 'running') void ctx.resume().catch(() => undefined);
    a?.levels();
  };
  if (!o.silent) {
    const kinds = ['pointerdown', 'keydown', 'touchend'];
    for (const k of kinds) target?.addEventListener(k, tap);
    off = () => {
      for (const k of kinds) target?.removeEventListener(k, tap);
    };
    doc?.addEventListener('visibilitychange', seen);
  }

  return {
    unlock,
    play(cue, opts) {
      let fired = false;
      const onEnd = opts?.onEnd;
      const o2 = onEnd ? { ...opts, onEnd: (h: EndHow) => { if (!fired) { fired = true; onEnd(h); } } } : opts;
      if (a) a.play(cue, o2);
      else o2?.onEnd?.('dropped');
    },
    playTrack(cue, opts) {
      let fired = false;
      const onEnd = opts?.onEnd;
      const o2 = onEnd ? { ...opts, onEnd: (h: EndHow) => { if (!fired) { fired = true; onEnd(h); } } } : opts;
      if (a) a.playTrack(cue, o2);
      else o2?.onEnd?.('dropped');
    },
    canPlay: (cue) => a?.canPlay(cue) ?? table.cues[cue] !== undefined,
    stopCues: (ms, cue) => a?.stopCues(ms, cue),
    setState(state) {
      wantState = state;
      a?.setState();
    },
    setAmbience(name, gain = 1) {
      wantAmb = name === null ? null : { name, gain };
      a?.setAmbience();
    },
    setVolumes(v) {
      vol = { ...vol, ...v };
      o.onVolumes?.(vol);
      a?.levels();
    },
    volumes: () => vol,
    duck: (db) => a?.duck(db) ?? (() => undefined),
    preload(cues) {
      first = cues;
      return a?.preload(cues) ?? Promise.resolve();
    },
    preloadAll: (f) => a?.preloadAll(f) ?? Promise.resolve(),
    release: (f) => a?.release(f) ?? 0,
    count: () => a?.count() ?? 0,
    dispose() {
      off();
      doc?.removeEventListener('visibilitychange', seen);
      a?.stopCues();
      const c = ctx;
      if (c) setTimeout(() => void c.close().catch(() => undefined), MIN_FADE_MS + 50);
      a = null;
      ctx = null;
    },
  };
}
