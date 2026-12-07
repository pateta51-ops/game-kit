// Context fullness of the desktop app's open Claude Code sessions, read from the app's session files and each session's transcript.
import { closeSync, existsSync, openSync, readdirSync, readFileSync, readSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const WINDOW = 1_000_000;
const usageOf = (l) => {
  if (!l.includes('"usage"') || l.includes('"isSidechain":true')) return 0;
  let r; try { r = JSON.parse(l); } catch { return 0; }
  let u = r.message?.usage;
  if (!u || r.message.model === '<synthetic>') return 0;
  u = u.iterations?.filter((x) => x.type === 'message').at(-1) ?? u;
  return (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0);
};
// head: start of the transcript (for the first turn's size), tail: its end. Returns { tokens, est } or null.
export function fullness(head, tail) {
  const first = head.split('\n').map(usageOf).find((t) => t) || 0;
  const lines = tail.split('\n');
  let boundary = -1;
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i];
    const t = usageOf(l);
    if (t) return boundary < 0 ? { tokens: t, est: false } : { tokens: first + afterBytes(lines, boundary) / 4, est: true };
    if (boundary < 0 && l.includes('"compact_boundary"')) boundary = i;
  }
  return boundary < 0 ? null : { tokens: first + afterBytes(lines, boundary) / 4, est: true };
}
const afterBytes = (lines, b) => lines.slice(b).filter((l) => !l.includes('"custom-title"') && !l.includes('"agent-name"')).reduce((n, l) => n + l.length, 0);

const read = (fd, pos, len) => { const b = Buffer.alloc(len); return b.toString('utf8', 0, readSync(fd, b, 0, len, pos)); };
const cache = new Map();
function transcriptFullness(path) {
  const { size, mtimeMs } = statSync(path);
  const k = `${size}:${mtimeMs}`;
  if (cache.get(path)?.k === k) return cache.get(path).v;
  const fd = openSync(path, 'r');
  try {
    const n = Math.min(size, 4 << 20);
    const v = fullness(read(fd, 0, Math.min(size, 2 << 20)), read(fd, size - n, n));
    cache.set(path, { k, v });
    return v;
  } finally { closeSync(fd); }
}

const walk = (dir, out = [], depth = 0) => {
  let es; try { es = readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of es) {
    if (e.isDirectory() && depth < 5) walk(join(dir, e.name), out, depth + 1);
    else if (/^local_.*\.json$/.test(e.name)) out.push(join(dir, e.name));
  }
  return out;
};

export function sessions(appRoot = join(process.env.LOCALAPPDATA ?? '', 'Claude-Data'), projects = join(homedir(), '.claude', 'projects')) {
  let dirs; try { dirs = readdirSync(projects); } catch { dirs = []; }
  const out = [];
  for (const f of walk(appRoot)) {
    let s; try { s = JSON.parse(readFileSync(f, 'utf8')); } catch { continue; }
    if (s.isArchived || !s.cliSessionId) continue;
    const t = dirs.map((d) => join(projects, d, `${s.cliSessionId}.jsonl`)).find(existsSync);
    let fl; try { fl = t && transcriptFullness(t); } catch { fl = null; }
    out.push({ id: s.sessionId, title: s.title || '(untitled)', last: s.lastActivityAt || 0, pct: fl ? Math.round(fl.tokens / WINDOW * 100) : null, est: !!fl?.est });
  }
  return out.sort((a, b) => b.last - a.last);
}
