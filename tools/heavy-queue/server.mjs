// Machine-wide queue for heavy runs (K399): N slots, high before normal, FIFO within; leases end on release, missed heartbeats or a dead pid.
import http from 'node:http';
import { appendFileSync, existsSync, readFileSync, readdirSync, readlinkSync, statSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { availableParallelism, homedir, loadavg } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const PORTS = [new URL('./ports.json', import.meta.url), new URL('../../ports.json', import.meta.url)];
export const defaultPort = () => Number(process.env.HEAVY_PORT) || JSON.parse(readFileSync(PORTS.find((u) => existsSync(u)), 'utf8')).tools['heavy-queue'];
export const defaultLock = () => process.env.HEAVY_LOCK || '/tmp/heavy-queue.lock';
export const DEFAULT_BEAT = 5000;
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const dur = (ms) => ms == null ? '' : `${Math.round(ms / 1000)} s`;

const rd = (f) => { try { return readFileSync(f, 'latin1'); } catch { return null; } };
const stem = (p) => (p ?? '').split('/').pop().replace(/\.(c|m)?js$/, '');
// Only node/python running a test or build tool script, and headless chromium; editors, git, language servers and MCP servers never match.
export function isHeavy(args) {
  const exe = stem(args[0]);
  if (/^(chrome|chromium|chromium-browser|headless_shell|chrome-headless-shell)$/.test(exe)) return args.some((a) => a.startsWith('--headless'));
  const py = /^python[\d.]*$/.test(exe);
  if (!py && !/^node(js)?$/.test(exe)) return false;
  const s = py && args[1] === '-m' ? args[2] : args[1];
  const t = stem(s);
  if (/^(vitest|playwright|pytest|puppeteer)$/.test(t)) return true;
  if (/(^|\/)(vitest|playwright|puppeteer)\/(bin|cli|dist|lib)/.test(s ?? '')) return true;
  if (t === 'vite' || /(^|\/)vite\/bin\//.test(s ?? '')) return args.includes('build');
  if (t === 'tsc' || /(^|\/)typescript\/bin\/tsc/.test(s ?? '')) return args.includes('-b') || args.includes('--build');
  return false;
}
// Heavy processes on Linux: [{pid, cmd, cwd, held, runner}]; held = HEAVY_HELD=1 in its environment, runner = a Runner.Worker ancestor. Unreadable environ: skipped.
export function procScan(root = '/proc') {
  const out = [];
  for (const d of readdirSync(root)) {
    if (!/^\d+$/.test(d)) continue;
    const raw = rd(`${root}/${d}/cmdline`);
    if (!raw) continue;
    const args = raw.split('\0').filter(Boolean);
    if (!isHeavy(args)) continue;
    const env = rd(`${root}/${d}/environ`);
    if (env === null) continue;
    const held = env.split('\0').includes('HEAVY_HELD=1');
    let runner = false;
    for (let p = Number(d), n = 0; p > 1 && n < 40; n++) {
      const st = rd(`${root}/${p}/stat`);
      if (!st) break;
      p = Number(st.slice(st.lastIndexOf(')') + 2).split(' ')[1]);
      if ((rd(`${root}/${p}/cmdline`) ?? '').includes('Runner.Worker')) { runner = true; break; }
    }
    let cwd = '';
    try { cwd = readlinkSync(`${root}/${d}/cwd`); } catch { /* ignore */ }
    out.push({ pid: Number(d), cmd: args.join(' ').slice(0, 200), cwd, held, runner });
  }
  return out;
}
export const cachedGB = (file = '/proc/meminfo') => { const m = /^Cached:\s+(\d+) kB/m.exec(rd(file) ?? ''); return m ? Number(m[1]) / 1048576 : null; };
const sudoDrop = () => new Promise((res) => { const c = spawn('sudo', ['-n', 'sh', '-c', 'sync; echo 1 > /proc/sys/vm/drop_caches'], { stdio: 'ignore' }); c.on('error', () => res(false)); c.on('exit', (code) => res(code === 0)); });
const reniceProc = (pid) => { spawnSync('renice', ['-n', '19', '-p', String(pid)], { stdio: 'ignore' }); };

function flockUsers(path) {
  let file;
  try { file = statSync(path, { bigint: true }); } catch { return []; }
  const { dev, ino } = file;
  const major = ((dev >> 8n) & 0xfffn) | ((dev >> 32n) & ~0xfffn);
  const minor = (dev & 0xffn) | ((dev >> 12n) & ~0xffn);
  return [...(rd('/proc/locks') ?? '').matchAll(/^\d+: +((?:-> +)*)FLOCK +\S+ +\S+ +(-?\d+) +([a-f\d]+):([a-f\d]+):(\d+) /gm)]
    .filter(([, , , a, b, i]) => BigInt(`0x${a}`) === major && BigInt(`0x${b}`) === minor && BigInt(i) === ino)
    .map(([, wait, pid]) => ({ wait: !!wait, pid: Number(pid) }));
}

function queueLock(path, step, say) {
  let held, pending, releasing, fresh = false, lockError = null, closed = false;
  const unlock = () => {
    if (!held) return;
    releasing = held;
    held = undefined;
    releasing.child.stdin.end();
  };
  const cancel = () => {
    if (!pending) return;
    pending.child.kill();
    pending = undefined;
  };
  const take = (probe) => {
    // A single PID owns the lock and exits when the server closes its pipe.
    const child = spawn('flock', ['-F', ...(probe ? ['-n', '-E', '75'] : []), '--', path, 'sh', '-c', 'echo locked; exec cat >/dev/null'], { stdio: ['pipe', 'pipe', 'ignore'] });
    const request = pending = { child, probe };
    let settle;
    request.checked = new Promise((resolve) => { settle = resolve; });
    request.exited = new Promise((resolve) => child.once('close', resolve));
    child.stdin.on('error', () => {});
    child.stdout.once('data', () => {
      if (pending !== request) return;
      pending = undefined;
      held = request;
      fresh = true;
      step();
      settle();
    });
    child.on('error', (e) => { request.error = e; });
    child.on('close', (code) => {
      if (pending === request) {
        pending = undefined;
        if (probe && code === 75) take(false);
        else if (request.error || code !== null) {
          lockError = request.error?.message ?? `flock exited ${code}`;
          say(`heavy-queue: cannot lock ${path}: ${lockError}; running without the gate until restart`);
          unlock();
          step();
        }
      }
      if (held === request) { held = undefined; step(); }
      if (releasing === request) { releasing = undefined; step(); }
      settle();
    });
  };
  return {
    get error() { return lockError; },
    ready(running, waiting) {
      if (closed) return false;
      if (lockError) return true;
      if (!running && !waiting) { cancel(); unlock(); return false; }
      if (!held && !pending && !releasing) take(!running);
      if (!held) return false;
      if (!fresh && waiting) {
        const users = flockUsers(path);
        if (users.some((u) => u.wait && u.pid !== pending?.child.pid)) {
          if (!running) {
            // Join the kernel's wait list behind fallback before releasing our current lock.
            if (!pending) take(false);
            else if (users.some((u) => u.wait && u.pid === pending.child.pid)) unlock();
          }
          return false;
        }
        cancel();
      }
      fresh = false;
      return true;
    },
    async checked() {
      while (releasing && !pending) await releasing.exited;
      if (pending?.probe) await pending.checked;
    },
    fallback() {
      if (held || lockError) return null;
      const holder = flockUsers(path).find((u) => !u.wait && u.pid !== pending?.child.pid && u.pid !== releasing?.child.pid);
      return holder ? { pid: holder.pid > 0 ? holder.pid : null } : null;
    },
    close() { closed = true; cancel(); unlock(); },
  };
}

export function startServer({ scan = procScan, renice = reniceProc, sweepMs = process.env.HEAVY_SWEEP_MS === undefined ? 20000 : Number(process.env.HEAVY_SWEEP_MS), log = join(process.env.HEAVY_HOME || join(homedir(), '.local/share/heavy-queue'), 'bypass.log'), port = defaultPort(), lock = defaultLock(), slots = Number(process.env.HEAVY_SLOTS) || 1, cores = Number(process.env.HEAVY_CORES) || availableParallelism(), ttl = Number(process.env.HEAVY_TTL) || 30000, readCache = cachedGB, runDrop = sudoDrop, dropGb = process.env.HEAVY_DROP_CACHE_GB === undefined ? 6 : Number(process.env.HEAVY_DROP_CACHE_GB), dropEveryMs = process.env.HEAVY_DROP_EVERY_MS === undefined ? 600000 : Number(process.env.HEAVY_DROP_EVERY_MS), say = (m) => console.log(m), tick = 1000, age = Number(process.env.HEAVY_AGE_MS) || 600000, restartGraceMs = Number(process.env.HEAVY_RESTART_GRACE_MS ?? 2 * DEFAULT_BEAT) } = {}) {
  const resumeUntil = performance.now() + (Number.isFinite(restartGraceMs) ? restartGraceMs : 2 * DEFAULT_BEAT);
  const workers = Math.max(1, Math.floor(cores / slots));
  const hi = (x) => x.priority === 'high' || Date.now() - x.queuedAt >= age;
  const leases = new Map();
  const history = [];
  let seq = 0;
  let lastCheck = 0, lastDrop = null, dropBroken = false, dropping = false;
  const maybeDrop = async () => {
    if (!(dropGb > 0) || dropBroken || dropping || Date.now() - lastCheck < dropEveryMs) return;
    lastCheck = Date.now();
    const before = readCache();
    if (before == null || before <= dropGb) return;
    let ok = false;
    dropping = true;
    try { ok = await runDrop(); } catch { /* ignore */ }
    dropping = false;
    if (!ok) { dropBroken = true; say('heavy-queue: cache drop failed (needs passwordless sudo); not retrying'); return; }
    const after = readCache();
    lastDrop = { at: Date.now(), beforeGB: +before.toFixed(1), afterGB: after == null ? null : +after.toFixed(1) };
    say(`heavy-queue: dropped file cache ${lastDrop.beforeGB} GB -> ${lastDrop.afterGB} GB`);
  };
  const end = (l, exit, reason) => {
    if (l.startedAt) void maybeDrop();
    leases.delete(l.id);
    history.unshift({ id: l.id, label: l.label, priority: l.priority, queuedAt: l.queuedAt, startedAt: l.startedAt, endedAt: Date.now(), exit, reason });
    history.length = Math.min(history.length, 100);
  };
  const step = () => {
    const now = Date.now();
    for (const l of [...leases.values()]) {
      if (performance.now() - l.lastBeat > ttl) end(l, null, 'no heartbeat');
      else if (l.pid && !alive(l.pid)) end(l, null, 'pid gone');
    }
    const all = [...leases.values()];
    const running = all.filter((l) => l.startedAt);
    const waiting = all.filter((l) => !l.startedAt);
    const accepting = performance.now() >= resumeUntil;
    if (gate && !gate.ready(running.length, accepting ? waiting.length : 0)) return;
    if (!accepting) return;
    let free = slots - running.reduce((n, l) => n + l.need, 0);
    for (const l of waiting.sort((a, b) => (hi(a) ? 0 : 1) - (hi(b) ? 0 : 1) || a.seq - b.seq)) {
      if (l.need > free) break; // first in line waits for its slots (K474): a many-slot job is not starved
      free -= l.need;
      l.startedAt = now;
    }
  };
  const gate = process.platform === 'linux' ? queueLock(lock, step, say) : null;
  const unqueued = new Map();
  const sweep = () => {
    let found;
    try { found = scan(); } catch { return; }
    const seen = new Set();
    for (const p of found) {
      if (p.held || p.runner) continue;
      seen.add(p.pid);
      if (unqueued.has(p.pid)) continue;
      unqueued.set(p.pid, { pid: p.pid, cmd: p.cmd, cwd: p.cwd, firstSeen: Date.now() });
      try { renice(p.pid); } catch { /* ignore */ }
      try { appendFileSync(log, `${new Date().toISOString()} pid ${p.pid} cwd ${p.cwd} cmd ${p.cmd}
`); } catch { /* ignore */ }
    }
    for (const pid of [...unqueued.keys()]) if (!seen.has(pid)) unqueued.delete(pid);
  };
  const view = (l) => {
    const ahead = l.startedAt ? 0 : [...leases.values()].filter((x) => !x.startedAt && (hi(x) && !hi(l) || (hi(x) === hi(l) && x.seq < l.seq))).length;
    return { id: l.id, granted: !!l.startedAt, ahead, workers, ...(l.cancelled ? { cancelled: true } : {}) };
  };
  const status = () => {
    const now = Date.now();
    const ls = [...leases.values()].map((l) => ({ id: l.id, label: l.label, priority: l.priority, pid: l.pid, need: l.need, queuedAt: l.queuedAt, startedAt: l.startedAt, waitedMs: (l.startedAt ?? now) - l.queuedAt, runningMs: l.startedAt ? now - l.startedAt : null }));
    return { slots, cores, workers, load1: loadavg()[0], cacheGB: readCache(), lastDrop, fallback: gate?.fallback() ?? null, lockError: gate?.error ?? null, running: ls.filter((l) => l.startedAt), waiting: ls.filter((l) => !l.startedAt), history, unqueued: [...unqueued.values()] };
  };
  const page = () => {
    const s = status();
    const row = (cells) => `<tr>${cells.map((c) => `<td>${esc(c ?? '')}</td>`).join('')}</tr>`;
    const t = (h, rows) => `<table border=1 cellpadding=4><tr>${h.map((x) => `<th>${x}</th>`).join('')}</tr>${rows.join('')}</table>`;
    const when = (ms) => ms ? new Date(ms).toLocaleTimeString() : '';
    return `<!doctype html><meta charset=utf-8><meta http-equiv=refresh content=5><meta name=viewport content="width=device-width,initial-scale=1"><title>heavy-queue</title><link rel=icon href=/logo.svg><link rel=apple-touch-icon href=/icon.png><link rel=manifest href=/manifest.json><meta name=apple-mobile-web-app-title content="Heavy queue"><meta name=theme-color content="#111718"><body style="font-family:sans-serif">
<h2>Running (${s.fallback ? s.slots : s.running.reduce((n, l) => n + l.need, 0)}/${s.slots}) - ${s.workers} workers per job on ${s.cores} cores</h2>${s.fallback ? `<p>fallback: held${s.fallback.pid ? ` (PID ${s.fallback.pid})` : ''}</p>` : ''}${t(['Label', 'Priority', 'Started', 'Running', 'Waited'], s.running.map((l) => row([l.label, l.priority, when(l.startedAt), dur(l.runningMs), dur(l.waitedMs)])))}
${s.cacheGB == null ? '' : `<p>File cache ${s.cacheGB.toFixed(1)} GB${s.lastDrop ? `; last drop ${when(s.lastDrop.at)}: ${s.lastDrop.beforeGB} -> ${s.lastDrop.afterGB} GB` : ''}</p>`}
<h2>Waiting (${s.waiting.length})</h2>${t(['Label', 'Priority', 'Queued', 'Waiting'], s.waiting.map((l) => row([l.label, l.priority, when(l.queuedAt), dur(l.waitedMs)])))}
${s.unqueued.length ? `<h2 style="color:#c00">Unqueued (${s.unqueued.length})</h2>${t(['PID', 'Command', 'Folder', 'First seen'], s.unqueued.map((u) => row([u.pid, u.cmd, u.cwd, when(u.firstSeen)]))).replace('<table', '<table style="border-color:#c00;color:#c00"')}` : ''}
<h2>Recent</h2>${t(['Label', 'Priority', 'Ended', 'Waited', 'Ran', 'Exit'], s.history.map((h) => row([h.label, h.priority, when(h.endedAt), dur((h.startedAt ?? h.endedAt) - h.queuedAt), h.startedAt ? dur(h.endedAt - h.startedAt) : 'never ran', h.exit ?? h.reason])))}`;
  };
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const send = (code, o) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
      let b;
      try { b = body ? JSON.parse(body) : {}; } catch { return send(400, { error: 'bad json' }); }
      const path = req.url.split('?')[0];
      if (req.method === 'GET' && path === '/') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(page()); }
      if (req.method === 'GET' && path === '/status') return send(200, status());
      const asset = { '/icon.png': 'image/png', '/logo.svg': 'image/svg+xml' }[path];
      if (req.method === 'GET' && asset) { try { const f = readFileSync(new URL('.' + path, import.meta.url)); res.writeHead(200, { 'content-type': asset, 'cache-control': 'max-age=86400' }); return res.end(f); } catch { return send(404, { error: 'not found' }); } }
      if (req.method === 'GET' && path === '/manifest.json') return send(200, { name: 'Heavy queue', short_name: 'Heavy queue', start_url: '/', display: 'standalone', background_color: '#111718', theme_color: '#111718', icons: [{ src: '/icon.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }] });
      if (req.method !== 'POST') return send(404, { error: 'not found' });
      if (path === '/acquire') {
        const l = { id: `${Date.now().toString(36)}-${++seq}`, seq, label: String(b.label ?? 'heavy'), priority: b.priority === 'high' ? 'high' : 'normal', pid: Number(b.pid) || 0, run: !!b.run, need: b.slots === 'all' ? slots : Math.min(slots, Math.max(1, Math.floor(Number(b.slots)) || 1)), queuedAt: Date.now(), lastBeat: performance.now() };
        if (b.resume) l.startedAt = l.queuedAt;
        leases.set(l.id, l);
        step();
        if (gate && !b.resume) return void gate.checked().then(() => send(200, view(l)));
        return send(200, view(l));
      }
      const l = leases.get(b.id);
      if (!l) return history.some((h) => h.id === b.id) ? send(410, { error: 'lease ended' }) : send(404, { error: 'unknown lease' });
      if (path === '/beat') { l.lastBeat = performance.now(); step(); return send(200, view(l)); }
      if (path === '/cancel') {
        if (!l.startedAt) { end(l, null, 'cancelled'); step(); return send(200, { ok: true, was: 'waiting' }); }
        if (!l.run) return send(409, { error: 'not started by heavy run' });
        l.cancelled = true;
        return send(200, { ok: true, was: 'running' });
      }
      if (path === '/release') { end(l, b.exit ?? null, l.cancelled ? 'cancelled' : l.startedAt ? 'released' : 'cancelled'); step(); return send(200, { ok: true }); }
      send(404, { error: 'not found' });
    });
  });
  const timer = setInterval(step, tick);
  const sw = sweepMs > 0 ? setInterval(sweep, sweepMs) : null;
  server.on('close', () => { clearInterval(timer); if (sw) clearInterval(sw); gate?.close(); });
  server.listen(port, '127.0.0.1');
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const s = startServer();
  s.on('listening', () => console.log(`heavy-queue on http://127.0.0.1:${s.address().port}`));
}
