// heavy run [--priority high|normal] [--label t] -- cmd...  |  hold --pid p [--priority] [--label]  |  release <id> [exit]  |  status   (K399)
import { spawn, spawnSync } from 'node:child_process';
import { availableParallelism, constants, loadavg } from 'node:os';
import { basename } from 'node:path';
import { DEFAULT_BEAT, defaultLock, defaultPort } from './server.mjs';

const URL_ = process.env.HEAVY_URL || `http://127.0.0.1:${defaultPort()}`;
const POLL = Number(process.env.HEAVY_POLL) || 1000;
const BEAT = Number(process.env.HEAVY_BEAT) || DEFAULT_BEAT;
const GIVEUP = Number(process.env.HEAVY_GIVEUP) || 60000;
const LOCK = defaultLock();
const SIGS = ['SIGINT', 'SIGTERM', 'SIGHUP'];
const say = (m) => process.stderr.write(`[heavy] ${m}\n`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const post = async (path, body) => { const r = await fetch(URL_ + path, { method: 'POST', body: JSON.stringify(body), signal: AbortSignal.timeout(5000) }); return { code: r.status, ...(await r.json()) }; };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const CANCELLED = 143, GRACE = Number(process.env.HEAVY_GRACE) || 3000;
const sigCode = (code, sig) => code ?? 128 + (constants.signals[sig] ?? 1);
const listen = (on) => { for (const [s, h] of Object.entries(on)) process.on(s, h); return () => { for (const [s, h] of Object.entries(on)) process.off(s, h); }; };

const loadLine = (s, la = loadavg(), cores = s.cores ?? availableParallelism()) => `load ${la.map((x) => x.toFixed(2)).join(' ')} | cores ${cores} | slots ${s.fallback ? s.slots : s.running.length}/${s.slots} | queued ${s.waiting.length} | unqueued ${s.unqueued.length}${s.cacheGB == null ? '' : ` | cache ${s.cacheGB.toFixed(1)} GB`}${s.fallback ? ` | fallback: held${s.fallback.pid ? ` (PID ${s.fallback.pid})` : ''}` : ''}`;
function flags(a) {
  const f = { priority: 'normal' };
  let i = 0;
  for (; i < a.length && a[i] !== '--'; i++) if (a[i].startsWith('--')) f[a[i].slice(2)] = a[++i];
  f.cmd = a.slice(i + 1);
  return f;
}

// The command runs in its own process group (not on Windows); a guard kills the group if heavy itself is killed.
function exec(cmd, extra = {}, lease = {}) {
  const group = process.platform !== 'win32';
  return new Promise((resolve) => {
    const c = spawn(cmd[0], cmd.slice(1), { stdio: 'inherit', detached: group, env: { ...process.env, HEAVY_HELD: '1', ...extra } });
    const kill = (s) => { try { if (group) process.kill(-c.pid, s); else c.kill(s); } catch { /* gone */ } };
    lease.kill = kill;
    const off = listen(Object.fromEntries(SIGS.map((s) => [s, () => kill(s)])));
    if (group && c.pid) spawn(process.execPath, [process.argv[1], '_guard', String(process.pid), String(c.pid)], { detached: true, stdio: 'ignore' }).unref();
    c.on('error', (e) => { off(); say(`could not start ${cmd[0]}: ${e.message}`); resolve(127); });
    c.on('exit', async (code, sig) => {
      if (lease.cancelled && group) { const t0 = Date.now(); let k = false; while (Date.now() - t0 < GRACE * 3) { try { process.kill(-c.pid, 0); } catch { break; } if (!k && Date.now() - t0 > GRACE) { kill('SIGKILL'); k = true; } await sleep(50); } }
      off(); resolve(sigCode(code, sig));
    });
  });
}

// Waits until granted; null when the server never answered or stopped answering for GIVEUP ms.
async function acquire(f, pid, resume = false) {
  let r;
  try { r = await post('/acquire', { label: f.label, priority: f.priority, pid, resume, slots: f.slots, run: f.run }); } catch { return null; }
  let told = false, failSince = 0;
  const off = listen(Object.fromEntries(SIGS.map((s) => [s, () => { post('/release', { id: r.id }).catch(() => {}).finally(() => process.exit(sigCode(null, s))); }])));
  while (!r.granted) {
    if (!told) { say(`waiting for a slot (${r.ahead} ahead): ${f.label}`); told = true; }
    await sleep(POLL);
    try { r = { ...r, ...(await post('/beat', { id: r.id })) }; failSince = 0; } catch {
      failSince ||= Date.now();
      if (Date.now() - failSince > GIVEUP) { off(); say('queue stopped answering'); return null; }
      continue;
    }
    if (r.code === 410) { off(); say(`cancelled: ${f.label}`); process.exit(CANCELLED); }
    if (r.code === 404) { off(); say('lease lost (queue restarted): queueing again'); return acquire(f, pid); }
  }
  off();
  f.workers = r.workers;
  return r.id;
}

// No server: hold the lock file with flock (through WSL on Windows) while the command runs; neither: run directly.
async function fallback(cmd) {
  const fl = process.platform === 'win32' ? ['wsl', '-e', 'flock'] : ['flock'];
  say(`queue unreachable: waiting for ${LOCK}`);
  const h = spawn(fl[0], [...fl.slice(1), LOCK, 'sh', '-c', 'echo locked; cat >/dev/null'], { stdio: ['pipe', 'pipe', 'ignore'] });
  const got = await new Promise((r) => { h.on('error', () => r(false)); h.on('exit', () => r(false)); h.stdout.on('data', () => r(true)); });
  if (!got) say('queue unreachable and no flock: running without a slot');
  else say(`queue unreachable: holding ${LOCK}`);
  const code = await exec(cmd);
  if (got) h.stdin.end();
  return code;
}

// Heartbeats a granted lease; a 404 (queue restarted) takes a running lease again at once.
function beat(f, pid, lease) {
  let busy = false;
  const t = setInterval(async () => {
    if (busy) return;
    busy = true;
    const r = await post('/beat', { id: lease.id }).catch(() => ({}));
    if (r.code === 410) lease.gone = true;
    if (r.cancelled && !lease.cancelled && lease.kill) { lease.cancelled = true; lease.kill('SIGTERM'); setTimeout(() => lease.kill('SIGKILL'), GRACE).unref(); }
    if (r.code === 404) lease.id = (await post('/acquire', { label: f.label, priority: f.priority, pid, resume: true, slots: f.slots, run: f.run }).catch(() => ({}))).id ?? lease.id;
    busy = false;
  }, BEAT);
  return () => clearInterval(t);
}

// --mem <GiB>: the command runs in a memory-capped systemd scope with no swap, so the kernel kills the job and not the VM (K474). Never uncapped: null when no cap can be set.
export function capCmd(gib, cmd, bin = process.env.HEAVY_SYSTEMD_RUN || 'systemd-run') {
  const cap = ['--user', '--scope', '-q', '-p', `MemoryMax=${gib}G`, '-p', 'MemorySwapMax=0'];
  // The probe reads the scope's own memory.max and memory.swap.max: the cap must be in force, not just accepted.
  const sh = 'cg=$(sed -n "s/^0:://p" /proc/self/cgroup); r=${HEAVY_CGROUP_ROOT:-/sys/fs/cgroup}; cat "$r$cg/memory.max" "$r$cg/memory.swap.max" 2>/dev/null';
  const ok = spawnSync(bin, [...cap, '--', 'sh', '-c', sh], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const [max, swap] = (ok.stdout ?? '').trim().split('\n');
  const good = ok.status === 0 && Math.abs(Number(max) - gib * 2 ** 30) <= 2 ** 20 && (swap === undefined || swap === '0');
  return good ? [bin, ...cap, '--', ...cmd] : null;
}

async function run(f) {
  if (!f.cmd.length) { say('usage: heavy run [--priority high|normal] [--label <text>] [--slots <n|all>] [--mem <GiB>] -- <cmd...>'); return 2; }
  if (f.mem !== undefined) {
    if (!(Number(f.mem) > 0)) { say(`--mem needs a number of GiB, got ${f.mem}`); return 2; }
    const tries = Number(process.env.HEAVY_CAP_RETRIES ?? 6) || 1, wait = Number(process.env.HEAVY_CAP_WAIT_MS ?? 10000);
    let capped = capCmd(Number(f.mem), f.cmd);
    for (let i = 1; !capped && i < tries; i++) { say(`memory cap not ready, retrying in ${wait / 1000} s (${i}/${tries})`); await new Promise((r) => setTimeout(r, wait)); capped = capCmd(Number(f.mem), f.cmd); }
    if (!capped) { say(`cannot set a ${f.mem} GiB memory cap (systemd-run --user --scope failed, or its cgroup does not show the cap): not running uncapped`); return 4; }
    f.cmd = capped;
  }
  if (f.slots !== undefined && f.slots !== 'all' && !(Number(f.slots) >= 1)) { say(`--slots needs a number or all, got ${f.slots}`); return 2; }
  if (process.env.HEAVY_HELD === '1') return exec(f.cmd);
  f.label ??= `${basename(process.cwd())}: ${f.cmd.join(' ')}`.slice(0, 120);
  const pid = process.platform === 'linux' ? process.pid : 0;
  f.run = true;
  const id = await acquire(f, pid);
  if (!id) return fallback(f.cmd);
  const lease = { id };
  const stop = beat(f, pid, lease);
  const code = await exec(f.cmd, { HEAVY_LEASE: id, ...(f.workers ? { HEAVY_WORKERS: String(f.workers) } : {}) }, lease);
  stop();
  await post('/release', { id: lease.id, exit: code }).catch(() => {});
  if (lease.cancelled) { say(`cancelled: ${f.label}`); return CANCELLED; }
  return code;
}

async function main([cmd, ...a]) {
  if (cmd === 'run') return run(flags(a));
  if (cmd === 'hold') {
    const f = flags(a);
    const id = await acquire(f, Number(f.pid));
    if (!id) { say('queue unreachable: not holding a slot'); return 3; }
    spawn(process.execPath, [process.argv[1], '_watch', id, f.pid, f.label ?? '', f.priority], { detached: true, stdio: 'ignore' }).unref();
    console.log(id);
    return 0;
  }
  if (cmd === '_watch') {
    const pid = Number(a[1]), lease = { id: a[0] };
    const stop = beat({ label: a[2], priority: a[3] }, pid, lease);
    while (alive(pid) && !lease.gone) await sleep(Math.min(BEAT, 1000));
    stop();
    await post('/release', { id: lease.id }).catch(() => {});
    return 0;
  }
  if (cmd === '_guard') {
    const [parent, pgid] = a.map(Number);
    while (alive(parent)) { await sleep(1000); try { process.kill(-pgid, 0); } catch { return 0; } }
    try { process.kill(-pgid, 'SIGTERM'); } catch { /* gone */ }
    return 0;
  }
  if (cmd === 'workers') { try { console.log((await (await fetch(URL_ + '/status')).json()).workers ?? ''); return 0; } catch { return 3; } }
  if (cmd === 'load') { try { console.log(loadLine(await (await fetch(URL_ + '/status')).json())); return 0; } catch { say(`no queue at ${URL_}`); return 3; } }
  if (cmd === 'cancel') {
    const f = flags(a), q = f.label ?? a[0];
    if (!q) { say('usage: heavy cancel <id> | heavy cancel --label <text>'); return 2; }
    let ids;
    try {
      const s = await (await fetch(URL_ + '/status')).json();
      ids = [...s.running, ...s.waiting].filter((l) => f.label === undefined ? l.id === q : l.label === q || l.label.startsWith(q + ' ')).map((l) => [l.id, l.label]);
    } catch { say(`no queue at ${URL_}`); return 3; }
    if (!ids.length) { say(`no waiting or running job matches ${q}`); return 1; }
    let bad = 0;
    for (const [id, label] of ids) {
      const r = await post('/cancel', { id }).catch(() => ({ code: 0 }));
      if (r.code === 200) console.log(`cancelled ${r.was} job ${id}: ${label}`);
      else { bad = 1; say(r.code === 409 ? `${id}: ${label} was not started by heavy run (a runner job): cannot cancel it from here` : `${id}: could not cancel`); }
    }
    return bad;
  }
  if (cmd === 'release') { await post('/release', { id: a[0], exit: a[1] === undefined ? null : Number(a[1]) }).catch(() => {}); return 0; }
  if (cmd === 'status') { try { console.log(JSON.stringify(await (await fetch(URL_ + '/status')).json(), null, 2)); return 0; } catch { say(`no queue at ${URL_}`); return 3; } }
  say('usage: heavy run [--priority high|normal] [--label <text>] [--slots <n|all>] [--mem <GiB>] -- <cmd...> | heavy status | heavy cancel <id>|--label <text> | heavy load | heavy hold --pid <pid> [--priority] [--label] | heavy release <id> [exit]');
  return cmd === '--help' || cmd === '-h' ? 0 : 2;
}

process.exitCode = await main(process.argv.slice(2));
