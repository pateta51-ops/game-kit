// Game server panel: update a game to origin/main and serve it over Tailscale. Node built-ins only.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, rmSync, existsSync, mkdirSync, openSync, closeSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { connect } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cmdlineMatches, descendantOf, lockIsHeld, originAllowed, portsMd, SERVE_ROOT, clonePath, distDir, killArgs, logPath, mappingPresent, nextSlot, addGameText, publicUrl, repoOf, repoForPorts,startCommand, tailscaleServeArgs, validatePorts } from './lib.mjs';
import { brandDist } from './brand.mjs';
import { restoreBuild } from './sync.mjs';

const PORTS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'ports.json');
const here = (f) => fileURLToPath(new URL(f, import.meta.url));
const STATE = `${SERVE_ROOT}/state.json`;
const TS = 'C:/Program Files/Tailscale/tailscale.exe';
mkdirSync(SERVE_ROOT, { recursive: true });

let cfg;
const loadCfg = () => {
  const c = JSON.parse(readFileSync(PORTS, 'utf8'));
  const errs = validatePorts(c);
  if (errs.length) throw new Error(errs.join('; '));
  cfg = c;
};
const rd = () => { try { return JSON.parse(readFileSync(STATE, 'utf8')); } catch { return {}; } };
const S = (id) => rd()[id];
const set = (id, patch) => { const st = rd(); st[id] = { ...st[id], ...patch }; writeFileSync(STATE, JSON.stringify(st, null, 1)); };
const game = (id) => { if (!Object.hasOwn(cfg.games, id)) throw new Error(`unknown game ${id}`); return { ...cfg.games[id], repo: repoOf(id, cfg.games[id].repo) }; };

const answers = (port) => new Promise((ok) => {
  const s = connect({ port, host: '127.0.0.1' }, () => { s.destroy(); ok(true); });
  s.on('error', () => ok(false));
  s.setTimeout(1500, () => { s.destroy(); ok(false); });
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const note = (id, t) => appendFileSync(logPath(id), `\n[${new Date().toISOString()}] ${t}\n`);

// Run a command with output appended to the game's log; shell only for commands that come from ports.json.
const run = (id, cmd, args, { cwd, shell = false, env } = {}) => new Promise((ok, bad) => {
  const fd = openSync(logPath(id), 'a');
  const p = spawn(cmd, args, { cwd, shell, windowsHide: true, stdio: ['ignore', fd, fd], env: { ...process.env, ...env } });
  p.on('error', (e) => { closeSync(fd); bad(e); });
  p.on('close', (code) => { closeSync(fd); if (code === 0) ok(); else bad(new Error(`${cmd} ${args[0] ?? ''} exited ${code}`)); });
});
const out = (cmd, args, cwd) => spawnSync(cmd, args, { cwd, encoding: 'utf8', windowsHide: true }).stdout?.trim() ?? '';

const killTree = (pid) => { if (pid) spawnSync('taskkill', killArgs(pid), { windowsHide: true }); };
const ps = (script) => spawnSync('powershell.exe', ['-NoProfile', '-Command', script], { encoding: 'utf8', windowsHide: true }).stdout?.trim() ?? '';
// Local addresses only: Tailscale listens on the same port number at the tailnet address and must never be killed.
const listenPid = (port) => Number(ps(`(Get-NetTCPConnection -LocalPort ${Number(port)} -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.LocalAddress -in '127.0.0.1','0.0.0.0','::','::1' } | Select-Object -First 1).OwningProcess`)) || 0;
const procs = () => { try { const j = JSON.parse(ps('Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId | ConvertTo-Json -Compress')); return Array.isArray(j) ? j : [j]; } catch { return []; } };
const cmdline = (pid) => ps(`(Get-CimInstance Win32_Process -Filter "ProcessId=${Number(pid)}").CommandLine`);
const lockFile = (id) => `${SERVE_ROOT}/${id}.lock`;
const pidAlive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const lockHeld = (id) => { try { return lockIsHeld(readFileSync(lockFile(id), 'utf8'), pidAlive); } catch { return false; } };
const takeLock = (id) => {
  if (lockHeld(id)) throw new Error('a job is already running for this game');
  rmSync(lockFile(id), { force: true });
  try { writeFileSync(lockFile(id), JSON.stringify({ pid: process.pid, time: Date.now() }), { flag: 'wx' }); } catch { throw new Error('a job is already running for this game'); }
};
const busy = { has: lockHeld };

const brand = (id, dist) => { try { brandDist(dist, here(`./icons/${id}`), cfg.games[id].name); } catch (e) { note(id, 'shortcut icon not set: ' + e.message); } };
const stamp = () => new Date().toISOString().slice(0, 19).replaceAll(':', '-');

async function update(id) {
  const g = game(id);
  takeLock(id);
  const root = clonePath(id);
  const dir = g.serve.cwd ? join(root, g.serve.cwd) : root;
  const dist = join(dir, distDir(g.serve)), page = join(dist, 'index.html'), last = `${SERVE_ROOT}/_last/${id}`;
  let held = false;
  try {
    note(id, 'update started');
    set(id, { status: 'updating', error: null });
    if (!existsSync(join(root, '.git'))) {
      const url = out('git', ['remote', 'get-url', 'origin'], g.repo);
      if (!url) throw new Error('this game is not on GitHub yet (no origin in ' + g.repo + ')');
      await run(id, 'git', ['clone', url, root]);
    }
    await run(id, 'git', ['fetch', 'origin', 'main'], { cwd: root });
    await run(id, process.execPath, [here('./sync.mjs'), JSON.stringify({ root, repo: g.repo, keep: `${SERVE_ROOT}/_kept/${id}/${stamp()}`, cwd: g.serve.cwd, copyIgnored: g.serve.copyIgnored, dist, last })]);
    held = true;
    const commit = out('git', ['log', '-1', '--format=%h|%cI|%s'], root);
    const lock = join(dir, 'package-lock.json');
    const hash = existsSync(lock) ? createHash('sha1').update(readFileSync(lock)).digest('hex') : '';
    set(id, { status: 'building' });
    if (hash !== S(id)?.lockHash || !existsSync(join(dir, 'node_modules'))) await install(id, dir, hash);
    await run(id, g.serve.build, [], { cwd: dir, shell: true, env: g.serve.env });
    if (!existsSync(page)) throw new Error('the build made no index.html');
    brand(id, dist);
    await start(id, g, dir);
    rmSync(last, { recursive: true, force: true });
    const [hashShort, date, ...subject] = commit.split('|');
    set(id, { status: 'serving', commit: hashShort, commitDate: date, subject: subject.join('|'), time: new Date().toISOString() });
    note(id, 'serving');
  } catch (e) {
    note(id, 'FAILED: ' + e.message);
    let back = false;
    try {
      if (!e.up && (held || !existsSync(page))) restoreBuild(dist, last);
      if (!e.up && existsSync(page)) { if (!(await answers(g.serve.local))) await start(id, g, dir); back = true; note(id, 'the last working version is still served'); }
    } catch (e2) { note(id, 'could not start the last version: ' + e2.message); }
    set(id, { status: back ? 'serving' : 'failed', error: (back ? 'Update failed, still on the last version: ' : '') + e.message });
    throw e;
  } finally { rmSync(lockFile(id), { force: true }); }
}

// The game is stopped first (its open files make npm ci fail half way) and its packages are set aside until the new ones are in.
async function install(id, dir, hash) {
  const nm = join(dir, 'node_modules'), old = `${SERVE_ROOT}/_last/${id}-modules`;
  stopServer(id);
  await rm(old, { recursive: true, force: true });
  if (existsSync(nm)) {
    mkdirSync(dirname(old), { recursive: true });
    for (let i = 0; ; i++) try { renameSync(nm, old); break; } catch (e) { if (i > 9) throw new Error('node_modules is in use: ' + e.message, { cause: e }); await sleep(500); }
  }
  try { await run(id, 'npm', ['ci'], { cwd: dir, shell: true }); } catch (e) {
    await rm(nm, { recursive: true, force: true });
    if (existsSync(old)) renameSync(old, nm);
    throw e;
  }
  set(id, { lockHash: hash });
  await rm(old, { recursive: true, force: true });
}

async function start(id, g, dir) {
  stopServer(id);
  const foreign = listenPid(g.serve.local);
  if (foreign) { note(id, `port ${g.serve.local} held by pid ${foreign}; killing`); killTree(foreign); for (let i = 0; i < 10 && (await answers(g.serve.local)); i++) await sleep(500); }
  const fd = openSync(logPath(id), 'a');
  const child = spawn(startCommand(g.serve), [], { cwd: dir, shell: true, detached: true, windowsHide: true, stdio: ['ignore', fd, fd], env: { ...process.env, ...g.serve.env } });
  child.unref();
  closeSync(fd);
  set(id, { pid: child.pid });
  let up = false;
  for (let i = 0; i < 60 && !up; i++) { await sleep(1000); up = await answers(g.serve.local); }
  if (!up) throw new Error(`server did not answer on port ${g.serve.local}`);
  const lp = listenPid(g.serve.local);
  if (!lp || !descendantOf(procs(), lp, child.pid)) throw Object.assign(new Error(`port ${g.serve.local} is not served by the new process (listener pid ${lp})`), { up: true });
  await ensureMapping(g.serve.https, g.serve.local);
}

function stopServer(id) {
  const pid = S(id)?.pid;
  if (pid && cmdlineMatches(cmdline(pid), startCommand(game(id).serve))) killTree(pid);
  set(id, { pid: null });
}
async function stop(id) {
  const port = game(id).serve.local;
  if (busy.has(id)) throw new Error('a job is running for this game');
  stopServer(id);
  killTree(listenPid(port));
  for (let i = 0; i < 8 && (await answers(port)); i++) await sleep(400);
  if (await answers(port)) throw new Error('this game could not be stopped: another account on this PC started it');
  set(id, { status: 'stopped', error: null });
  note(id, 'stopped');
}

async function ensureMapping(https, local) {
  const r = spawnSync(TS, ['serve', 'status', '--json'], { encoding: 'utf8', windowsHide: true });
  let st = {};
  try { st = JSON.parse(r.stdout || '{}'); } catch { /* none */ }
  if (mappingPresent(st, https, local)) return;
  const m = spawnSync(TS, tailscaleServeArgs(https, local), { encoding: 'utf8', windowsHide: true });
  if (m.status !== 0) throw new Error('tailscale serve failed: ' + (m.stderr || m.stdout));
}

const tail = (id, n = 25) => { try { return readFileSync(logPath(id), 'utf8').split('\n').slice(-n).join('\n'); } catch { return ''; } };
const mtime = (f) => { try { return Math.round(statSync(here(f)).mtimeMs); } catch { return 0; } };
async function status() {
  const st = rd();
  return Object.fromEntries(await Promise.all(Object.entries(cfg.games).map(async ([id, g]) => {
    const s = st[id] ?? {};
    const up = await answers(g.serve.local), job = busy.has(id);
    let is = s.status ?? 'stopped';
    if (is === 'serving' && !up) is = 'failed';
    if ((is === 'failed' && up && !job) || (is === 'stopped' && up)) is = 'serving';
    return [id, { id, name: g.name, url: publicUrl(g.serve.https), up, status: job && is === 'serving' ? 'updating' : is, commit: s.commit, commitDate: s.commitDate, subject: s.subject, time: s.time, error: s.error, cover: mtime(`./box-art/${id}.jpg`) }];
  })));
}

async function adopt() {
  for (const id of Object.keys(cfg.games)) {
    const s = S(id);
    if (!s) continue;
    if (s.status === 'updating' || s.status === 'building') set(id, { status: 'failed', error: 'panel restarted during the job' });
    else if (s.status === 'serving' && !(await answers(cfg.games[id].serve.local))) set(id, { status: 'stopped', pid: null });
  }
}

const TOOL_NAMES = { 'heavy-queue': 'Heavy queue' };
async function tools() {
  const out = [];
  for (const [id, https] of Object.entries(cfg.toolsHttps ?? {})) {
    const t = { id, name: TOOL_NAMES[id] ?? id, url: publicUrl(https), up: false };
    try { const r = await fetch(`http://127.0.0.1:${cfg.tools[id]}/status`, { signal: AbortSignal.timeout(1500) }); const j = await r.json(); Object.assign(t, { up: true, slots: j.slots, running: (j.running ?? []).map((x) => x.label), waiting: (j.waiting ?? []).length, unqueued: (j.unqueued ?? []).length, load1: j.load1 }); } catch { t.up = false; }
    try { const l = t.load1 ?? parseFloat(readFileSync('//wsl.localhost/Ubuntu/proc/loadavg', 'utf8')); t.load = Number.isFinite(l) ? Math.round(l / 16 * 100) : null; } catch { t.load = null; }
    out.push(t);
  }
  return out;
}

const send = (res, type, file, age) => { const b = readFileSync(here(file)); res.writeHead(200, { 'content-type': type, 'cache-control': age ? `max-age=${age}` : 'no-cache' }); res.end(b); };
const json = (res, code, o) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
function panel() {
  createServer(async (req, res) => {
    try {
      const u = new URL(req.url, 'http://x');
      if (req.method === 'GET' && u.pathname === '/') return send(res, 'text/html; charset=utf-8', './panel.html');
      if (req.method === 'GET' && u.pathname === '/icon.png') return send(res, 'image/png', './game-server.png', 86400);
      if (req.method === 'GET' && u.pathname === '/font.woff2') return send(res, 'font/woff2', './archivo.woff2', 604800);
      if (req.method === 'GET' && u.pathname === '/manifest.json') { res.writeHead(200, { 'content-type': 'application/manifest+json' }); return res.end(JSON.stringify({ name: 'Game server', short_name: 'Games', start_url: '/', display: 'standalone', background_color: '#1b1c2b', theme_color: '#1b1c2b', icons: [{ src: '/icon.png', sizes: '1024x1024', type: 'image/png', purpose: 'any' }] })); }
      if (req.method === 'GET' && u.pathname.startsWith('/box/')) {
        const id = u.pathname.slice(5);
        if (!Object.hasOwn(cfg.games, id) || !mtime(`./box-art/${id}.jpg`)) return json(res, 404, { error: 'not found' });
        return send(res, 'image/jpeg', `./box-art/${id}.jpg`, 604800);
      }
      if (req.method === 'GET' && u.pathname.startsWith('/api/log/')) { const id = u.pathname.slice(9); game(id); return json(res, 200, { log: tail(id, 60) }); }
      if (req.method === 'GET' && u.pathname === '/api/status') return json(res, 200, await status());
      if (req.method === 'GET' && u.pathname === '/api/tools') return json(res, 200, await tools());
      if (req.method === 'GET' && u.pathname === '/tool/heavy-queue/logo.svg') { res.writeHead(200, { 'content-type': 'image/svg+xml', 'cache-control': 'max-age=3600' }); return res.end(readFileSync(new URL('../heavy-queue/logo.svg', import.meta.url))); }
      if (req.method === 'POST') {
        if (!originAllowed(req.headers, cfg)) return json(res, 403, { error: 'forbidden origin' });
        const [, api, act, id] = u.pathname.split('/');
        if (api !== 'api') return json(res, 404, { error: 'not found' });
        if (act === 'reload') { loadCfg(); return json(res, 200, {}); }
        if (act === 'update') { game(id); update(id).catch(() => {}); return json(res, 200, {}); }
        if (act === 'stop') { await stop(id); return json(res, 200, {}); }
      }
      json(res, 404, { error: 'not found' });
    } catch (e) { json(res, 400, { error: e.message }); }
  }).listen(cfg.panel.local, '127.0.0.1', () => console.log(`panel on http://127.0.0.1:${cfg.panel.local}`));
}

loadCfg();
const [cmd, id] = process.argv.slice(2);
if (!cmd) { await adopt(); panel(); for (const [k, g] of Object.entries(cfg.games)) if (!busy.has(k)) brand(k, join(clonePath(k), g.serve.cwd ?? '', distDir(g.serve))); }
else if (cmd === 'status') console.log(Object.values(await status()).map((g) => `${g.id}\t${g.status}\t${g.commit ?? '-'}\t${g.url}`).join('\n'));
else if (cmd === 'ports-md') writeFileSync(join(dirname(PORTS), 'docs', 'PORTS.md'), portsMd(cfg));
else if (cmd === 'update') { await update(id); console.log('serving'); process.exit(0); }
else if (cmd === 'stop') { await stop(id); console.log('stopped'); }
else if (cmd === 'icon') { const g = game(id); brand(id, join(clonePath(id), g.serve.cwd ?? '', distDir(g.serve))); }
else if (cmd === 'add') {
  const [, , , , name, repo, subfolder = ''] = process.argv;
  if (!id || !name || !repo) { console.error('usage: server.mjs add <id> "<Name>" <repo path> [app subfolder | --pending]'); process.exit(2); }
  const pending = subfolder === '--pending';
  const cwd = pending ? '' : subfolder;
  if (!pending && !existsSync(join(repo, cwd, 'package.json'))) { console.error(`no package.json in ${join(repo, cwd)}`); process.exit(1); }
  const s = nextSlot(cfg);
  const g = { name, repo: repoForPorts(repo), block: s.block, serve: { local: s.local, https: s.https, ...(cwd ? { cwd } : {}), build: 'npm run build', start: 'npx vite preview --host 127.0.0.1 --port {port} --strictPort', copyIgnored: [], env: {} } };
  writeFileSync(PORTS, addGameText(readFileSync(PORTS, 'utf8'), id, g));
  loadCfg();
  writeFileSync(join(dirname(PORTS), 'docs', 'PORTS.md'), portsMd(cfg));
  console.log(`${id}: dev ${s.block}, preview ${s.block + 1}, e2e ${s.block + 2}; phone ${publicUrl(s.https)} (local ${s.local}).
Next: commit ports.json + docs/PORTS.md in game-kit, set the game's vite ports (server ${s.block}, preview ${s.block + 1}, preview.allowedHosts ['.ts.net']), then Reload game list in the panel. Cover and shortcut icon: python tools/game-server/art.py ${id} <cover image>.`);
  try { await fetch(`http://127.0.0.1:${cfg.panel.local}/api/reload`, { method: 'POST' }); } catch { /* panel not running */ }
}
else { console.error('usage: server.mjs [update <id> | stop <id> | icon <id> | status | ports-md | add <id> "<Name>" <repo> [app subfolder | --pending]]'); process.exit(2); }
