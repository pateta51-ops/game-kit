import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { brandDist } from './brand.mjs';
import { holdBuild, restoreBuild, syncSource } from './sync.mjs';

let dir, repo, root, keep;
const git = (cwd, ...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'core.autocrlf=false', ...a], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const put = (base, p, t) => { mkdirSync(dirname(join(base, p)), { recursive: true }); writeFileSync(join(base, p), t); };
const read = (base, p) => (existsSync(join(base, p)) ? readFileSync(join(base, p), 'utf8') : null);
const commit = (m) => { git(repo, 'add', '-A'); git(repo, 'commit', '-qm', m); };
const update = (o = {}) => { git(root, 'fetch', '-q', 'origin', 'main'); syncSource({ root, repo, keep, note: () => {}, ...o }); };

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'serve-'));
  repo = join(dir, 'repo'); root = join(dir, 'served'); keep = join(dir, 'kept');
  mkdirSync(repo);
  git(repo, 'init', '-q', '-b', 'main');
  put(repo, '.gitignore', 'dist/\npublic/audio/\n/content/\n');
  put(repo, 'src/a.ts', 'one');
  commit('one');
  git(dir, 'clone', '-q', repo, root);
  git(root, 'config', 'core.autocrlf', 'false');
});

describe('update keeps the files of a game', () => {
  it('keeps files git does not know, in the served copy only', () => {
    put(root, 'public/audio/voice.webm', 'v'); put(root, 'content/pack.json', 'p'); put(root, 'notes.txt', 'n'); put(root, 'dist/index.html', 'd');
    put(repo, 'src/a.ts', 'two'); commit('two');
    update();
    expect([read(root, 'src/a.ts'), read(root, 'public/audio/voice.webm'), read(root, 'content/pack.json'), read(root, 'notes.txt'), read(root, 'dist/index.html')]).toEqual(['two', 'v', 'p', 'n', 'd']);
  });
  it('brings media that is only in the main folder without being told, not junk', () => {
    put(repo, 'public/audio/new/voice.webm', 'v'); put(repo, 'public/audio/draft.psd', 'x');
    update();
    expect([read(root, 'public/audio/new/voice.webm'), read(root, 'public/audio/draft.psd')]).toEqual(['v', null]);
  });
  it('sets aside edited files and untracked files in the way', () => {
    put(root, 'src/a.ts', 'edited'); put(root, 'src/b.ts', 'mine');
    put(repo, 'src/b.ts', 'theirs'); commit('b');
    update();
    expect([read(root, 'src/a.ts'), read(root, 'src/b.ts'), read(keep, 'src/a.ts'), read(keep, 'src/b.ts')]).toEqual(['one', 'theirs', 'edited', 'mine']);
  });
  it('keeps commits that are not on GitHub as a tag', () => {
    put(root, 'src/c.ts', 'c'); git(root, 'add', '-A'); git(root, 'commit', '-qm', 'local');
    update();
    expect(git(root, 'show', `${git(root, 'tag').trim()}:src/c.ts`)).toBe('c');
  });
  it('keeps files that leave git for .gitignore, drops deleted ones', () => {
    put(repo, 'art/x.png', 'x'); put(repo, 'src/old.ts', 'o'); commit('art'); update();
    put(repo, '.gitignore', 'dist/\n/art/\n'); git(repo, 'rm', '-q', '--cached', 'art/x.png'); rmSync(join(repo, 'src/old.ts')); commit('untrack');
    rmSync(join(repo, 'art'), { recursive: true });
    update();
    expect([read(root, 'art/x.png'), read(root, 'src/old.ts')]).toEqual(['x', null]);
  });
  it('copyIgnored never puts an older file over the new version', () => {
    put(repo, '.gitignore', 'dist/\n'); put(repo, 'content/card.jpg', 'new'); commit('card');
    git(root, 'fetch', '-q', 'origin', 'main');
    put(repo, 'content/card.jpg', 'old local'); put(repo, 'content/extra.jpg', 'e');
    syncSource({ root, repo, keep, copyIgnored: ['content', 'gone'], note: () => {} });
    expect([read(root, 'content/card.jpg'), read(root, 'content/extra.jpg')]).toEqual(['new', 'e']);
  });
});

describe('a failed build', () => {
  it('gets the last working build back', () => {
    const dist = join(dir, 'dist'), last = join(dir, 'last');
    put(dist, 'index.html', 'good'); put(dist, 'art/a.png', 'a');
    holdBuild(dist, last);
    rmSync(dist, { recursive: true }); put(dist, 'half.js', 'x');
    holdBuild(dist, last);
    expect(restoreBuild(dist, last)).toBe(true);
    expect([read(dist, 'index.html'), read(dist, 'art/a.png'), read(dist, 'half.js')]).toEqual(['good', 'a', null]);
    expect(restoreBuild(dist, last)).toBe(false);
  });
});

describe('shortcut icons', () => {
  const icons = () => { for (const f of ['32.png', '180.png', '192.png', '512.webp', '512-maskable.webp']) put(join(dir, 'icons'), f, f); return join(dir, 'icons'); };
  it('replaces the links, the manifest icons and the offline version, once', () => {
    const d = join(dir, 'dist');
    put(d, 'index.html', '<head><link rel="icon" href="old.png"><link rel="manifest" href="app/m.webmanifest"><link rel="apple-touch-icon" sizes="180x180" href="o.png"><link rel="stylesheet" href="a.css"></head>');
    put(d, 'app/m.webmanifest', '{"name":"X","start_url":"../","icons":[{"src":"old.png"}]}');
    put(d, 'sw.js', 'const PRECACHE = {"prefix":"x-","version":"abc","files":[]}');
    brandDist(d, icons(), 'X'); const once = read(d, 'index.html') + read(d, 'sw.js'); brandDist(d, icons(), 'X');
    const html = read(d, 'index.html');
    expect(html + read(d, 'sw.js')).toBe(once);
    expect(html).not.toMatch(/old\.png|o\.png/);
    expect(html).toContain('a.css');
    expect(html.match(/rel="?apple-touch-icon/g)).toHaveLength(1);
    const m = JSON.parse(read(d, 'app/m.webmanifest'));
    expect([m.start_url, m.icons.length, m.icons.every((i) => existsSync(join(d, i.src.split('?')[0])))]).toEqual(['../', 3, true]);
    expect(read(d, 'sw.js')).toMatch(/"version":"abc~[0-9a-f]{8}"/);
  });
  it('gives a game without a manifest one', () => {
    const d = join(dir, 'dist');
    put(d, 'index.html', '<head><meta name="theme-color" content="#123456" /></head>');
    brandDist(d, icons(), 'Lost Ruins');
    expect(read(d, 'index.html')).toContain('rel="manifest"');
    expect(JSON.parse(read(d, 'shelf.webmanifest'))).toMatchObject({ name: 'Lost Ruins', theme_color: '#123456', display: 'standalone' });
  });
});
