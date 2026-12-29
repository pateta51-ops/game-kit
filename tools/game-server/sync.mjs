// Brings a served copy to origin/main and never loses a file of the game. Runs as its own process, output in the game's log.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, linkSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, utimesSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const git = (cwd, args, input, ok = [0]) => {
  const r = spawnSync('git', args, { cwd, input, maxBuffer: 2 ** 29, windowsHide: true });
  if (!ok.includes(r.status)) throw new Error(`git ${args[0]} failed: ${r.stderr}`);
  return r.stdout.toString();
};
const list = (...a) => git(...a).split('\0').filter(Boolean);
const same = (a, b) => existsSync(a) && existsSync(b) && statSync(a).size === statSync(b).size && readFileSync(a).equals(readFileSync(b));
const copy = (from, to) => { const s = statSync(from); mkdirSync(dirname(to), { recursive: true }); copyFileSync(from, to); utimesSync(to, s.atime, s.mtime); };
const files = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name).slice(dir.length + 1));
const isFile = (p) => existsSync(p) && statSync(p).isFile();

/** root: the served copy, FETCH_HEAD fetched; repo: the owner's main folder; keep: where files the update would overwrite go. */
export function syncSource({ root, repo, keep, cwd = '', copyIgnored = [], note = console.log }) {
  const old = git(root, ['rev-parse', 'HEAD']).trim();
  const next = new Set(list(root, ['ls-tree', '-r', '--name-only', '-z', 'FETCH_HEAD']));
  const inWay = list(root, ['ls-files', '-o', '-z', '-x', 'node_modules', '-x', 'dist']).filter((p) => next.has(p));
  const kept = [...list(root, ['diff', '--name-only', '--no-renames', '-z', 'HEAD']), ...inWay].filter((p) => isFile(join(root, p)) && !same(join(root, p), join(repo, p)));
  for (const p of kept) copy(join(root, p), join(keep, p));
  if (kept.length) note(`kept ${kept.length} files that differ from the new version in ${keep}`);
  if (Number(git(root, ['rev-list', '--count', 'FETCH_HEAD..HEAD']))) {
    git(root, ['tag', '-f', `kept-${old.slice(0, 8)}`, old]);
    note(`kept commits that are not on GitHub as tag kept-${old.slice(0, 8)}`);
  }
  const dropped = list(root, ['diff', '--name-only', '--no-renames', '--diff-filter=D', '-z', 'HEAD', 'FETCH_HEAD']);
  git(root, ['reset', '--hard', 'FETCH_HEAD']);
  const local = dropped.length ? list(root, ['check-ignore', '-z', '--stdin'], dropped.join('\0'), [0, 1]) : [];
  if (local.length) {
    git(root, ['restore', `--source=${old}`, '--worktree', '--pathspec-from-file=-', '--pathspec-file-nul'], local.map((p) => `:(literal)${p}`).join('\0'));
    note(`kept ${local.length} files that left git but stay part of the game`);
  }
  const want = new Set(list(repo, ['ls-files', '-o', '-i', '--exclude-standard', '-z', '--', join(cwd, 'public').replaceAll('\\', '/')]).filter((p) => !/\.(psd|log|tmp)$/i.test(p)));
  for (const p of copyIgnored) {
    const from = join(repo, p);
    if (!existsSync(from)) note(`copyIgnored missing in main clone: ${p}`);
    else if (isFile(from)) want.add(p);
    else for (const f of files(from)) want.add(`${p}/${f.replaceAll('\\', '/')}`);
  }
  let n = 0;
  for (const p of want) {
    const a = join(repo, p), b = join(root, p);
    if (next.has(p) || !isFile(a)) continue;
    const s = statSync(a), t = existsSync(b) && statSync(b);
    if (t && t.size === s.size && Math.abs(t.mtimeMs - s.mtimeMs) < 2000) continue;
    copy(a, b);
    n++;
  }
  note(`${want.size} files that are not on GitHub belong to this game, ${n} copied from ${repo}`);
}

/** Sets the working build aside (hard links, no extra space). A leftover of a job that died is kept when the build it left has no page. */
export function holdBuild(dist, last) {
  if (!existsSync(join(dist, 'index.html'))) return;
  rmSync(last, { recursive: true, force: true });
  for (const f of files(dist)) {
    mkdirSync(dirname(join(last, f)), { recursive: true });
    try { linkSync(join(dist, f), join(last, f)); } catch { copy(join(dist, f), join(last, f)); }
  }
}
export function restoreBuild(dist, last) {
  if (!existsSync(join(last, 'index.html'))) return false;
  rmSync(dist, { recursive: true, force: true });
  mkdirSync(dirname(dist), { recursive: true });
  renameSync(last, dist);
  return true;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const o = JSON.parse(process.argv[2]);
  syncSource(o);
  holdBuild(o.dist, o.last);
}
