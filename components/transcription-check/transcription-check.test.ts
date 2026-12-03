import { mkdirSync, mkdtempSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { jsonDiff, transcriptionCheck, type Transcript } from './index.ts';

const t = (id: string, who: 'A' | 'B', data: unknown, flags: string[] = []) => JSON.stringify({ id, source: { transcriber: who, from: 'photo', picture: `${id}.jpg`, session: 's1' }, flags, data });
function setup() {
  const root = mkdtempSync(join(tmpdir(), 'tc-'));
  for (const d of ['a', 'b', 'pictures']) mkdirSync(join(root, d));
  const put = (d: string, id: string, s: string) => writeFileSync(join(root, d, `${id}.json`), s);
  return { root, put };
}

function itemWithPicture(picture?: string) {
  const { root, put } = setup();
  for (const who of ['A', 'B'] as const) {
    const source = { transcriber: who, from: 'photo', picture: who === 'A' ? picture : 'board.png' };
    put(who.toLowerCase(), 'x', JSON.stringify({ id: 'x', source, flags: [], data: 1 }));
  }
  return root;
}

describe('transcription-check', () => {
  it('jsonDiff lists differing paths', () => {
    expect(jsonDiff({ a: [1, 2], b: 1 }, { a: [1, 3], c: 1 })).toEqual(['a[1]', 'b', 'c']);
  });
  it('diffs, resolves by NOTE, verifies, and undoes on edit', () => {
    const { root, put } = setup();
    const c = transcriptionCheck({ root, items: ['x', 'y'] });
    put('a', 'x', t('x', 'A', { n: 1 }));
    put('b', 'x', t('x', 'B', { n: 2 }));
    expect(c.diff().find((d) => d.id === 'x')?.status).toBe('differs');
    expect(c.diffMarkdown()).toContain('[OPEN] `n`');
    expect(c.openCount(c.diff())).toBe(1);
    expect(() => c.verify(['x'], '2026-11-16')).toThrow();
    put('a', 'x', t('x', 'A', { n: 1 }, ['NOTE: n checked']));
    expect(c.openCount(c.diff())).toBe(0);
    c.verify(['x'], '2026-11-16');
    expect(c.gate()).toEqual([{ id: 'y', message: 'transcription missing' }]);
    expect(c.progressMarkdown()).toContain('| x | - | yes | yes | differs | yes (2026-11-16) |');
    put('a', 'x', t('x', 'A', { n: 1 }, ['NOTE: n checked again']));
    expect(c.gate().map((g) => g.message)).toContain('changed since it was verified');
  });
  it('a NOTE resolves only the whole path', () => {
    const { root, put } = setup();
    const c = transcriptionCheck({ root, items: ['x'] });
    put('a', 'x', t('x', 'A', { n: 1 }, ['NOTE: n.first checked']));
    put('b', 'x', t('x', 'B', { n: 2 }));
    expect(c.openCount(c.diff())).toBe(1);
  });
  it('no-b, missing A and array length', () => {
    const { root, put } = setup();
    const c = transcriptionCheck({ root, items: ['x', 'z'] });
    put('a', 'x', t('x', 'A', { l: [1, 2] }));
    expect(c.diff().map((d) => d.status)).toEqual(['no-b', 'no-a']);
    expect(() => c.verify(['x'], 'd')).toThrow('B missing');
    put('b', 'x', t('x', 'B', { l: [1, 2, 3] }));
    expect(c.diff()[0]?.diffs).toEqual([{ path: 'l[2]', resolved: false }]);
  });
  it('picture and B changes undo the verification; check writes DIFF.md and fails while open', () => {
    const { root, put } = setup();
    const c = transcriptionCheck({ root, items: ['x'] });
    put('a', 'x', t('x', 'A', { n: 1 }));
    put('b', 'x', t('x', 'B', { n: 1 }));
    writeFileSync(join(root, 'pictures', 'x.jpg'), 'one');
    c.verify(['x'], 'd');
    expect(c.gate()).toEqual([]);
    writeFileSync(join(root, 'pictures', 'x.jpg'), 'two');
    expect(c.gate()).toHaveLength(1);
    writeFileSync(join(root, 'pictures', 'x.jpg'), 'one');
    put('b', 'x', t('x', 'B', { n: 2 }));
    expect(c.gate()).toHaveLength(1);
    process.exitCode = 0;
    expect(c.check()).toBe(1);
    expect(process.exitCode).toBe(1);
    process.exitCode = 0;
    expect(readFileSync(join(root, 'DIFF.md'), 'utf8')).toContain('Unresolved differences: 1');
  });
  it('uses a custom parse', () => {
    const { root, put } = setup();
    put('a', 'x', '{"name":"x","v":1}');
    const c = transcriptionCheck<number>({ root, items: ['x'], parse: (r) => { const o = r as { name: string; v: number }; return { id: o.name, source: { transcriber: 'A', from: 'p' }, flags: [], data: o.v }; } });
    expect(c.loadA().get('x')?.transcript.data).toBe(1);
  });
  it('uses the game schema', () => {
    const { root, put } = setup();
    put('a', 'x', '{"id":"x"}');
    expect(() => transcriptionCheck({ root, items: ['x'] }).loadA()).toThrow('not a Transcript');
  });
  it('detects edits to the shared picture named by A', () => {
    const root = itemWithPicture('faces/board.png');
    mkdirSync(join(root, 'scans', 'faces'), { recursive: true });
    const picture = join(root, 'scans', 'faces', 'board.png');
    writeFileSync(picture, Buffer.from([0, 255]));
    const c = transcriptionCheck({ root, items: ['x'], picture: 'source', pictureDir: 'scans' });
    c.verify(['x'], 'd');
    expect(c.gate()).toEqual([]);
    writeFileSync(picture, Buffer.from([0, 254]));
    expect(c.gate()).toEqual([{ id: 'x', message: 'changed since it was verified' }]);
  });
  it('binds the parsed pixel region even when the transcript bytes stay the same', () => {
    const root = itemWithPicture('board.png');
    writeFileSync(join(root, 'pictures', 'board.png'), 'face');
    let left = 0;
    const parse = (raw: unknown) => {
      const t = raw as Transcript;
      if (t.source.transcriber === 'A') t.source.region = [left, 0, 10, 20];
      return t;
    };
    const c = transcriptionCheck({ root, items: ['x'], picture: 'source', parse });
    c.verify(['x'], 'd');
    expect(c.gate()).toEqual([]);
    left = 1;
    expect(c.gate()).toEqual([{ id: 'x', message: 'changed since it was verified' }]);
  });
  it('reports a named picture that is missing even without requirePicture', () => {
    const root = itemWithPicture('board.png');
    const c = transcriptionCheck({ root, items: ['x'], picture: 'source' });
    expect(() => c.verify(['x'], 'd')).toThrow(/no source picture \(board\.png\)/);
    expect(c.gate()).toEqual([{ id: 'x', message: 'no source picture (board.png)' }]);
  });
  it('refuses a missing named picture even with an id-prefixed file', () => {
    const root = itemWithPicture('board.png');
    writeFileSync(join(root, 'pictures', 'x.jpg'), 'other');
    const c = transcriptionCheck({ root, items: ['x'], picture: 'source', requirePicture: true });
    expect.soft(() => c.verify(['x'], 'd')).toThrow('x: no source picture (board.png)');
    expect(c.gate()).toEqual([{ id: 'x', message: 'no source picture (board.png)' }]);
  });
  it.each([{}, { picture: 'source' }] as const)('requires the id prefix when A has no picture (options %j)', (options) => {
    const root = itemWithPicture();
    const file = join(root, 'pictures', 'x.png');
    const c = transcriptionCheck({ root, items: ['x'], ...options, requirePicture: true });
    writeFileSync(file, 'face');
    c.verify(['x'], 'd');
    expect(c.gate()).toEqual([]);
    unlinkSync(file);
    expect.soft(() => c.verify(['x'], 'd')).toThrow('x: no source picture (x.)');
    expect(c.gate()).toEqual([{ id: 'x', message: 'no source picture (x.)' }]);
  });
  it('shows the selected picture and its verification in progress', () => {
    const root = itemWithPicture('board.png');
    const file = join(root, 'pictures', 'board.png');
    const c = transcriptionCheck({ root, items: ['x'], picture: 'source' });
    expect(() => c.verify(['x'], 'd')).toThrow(/no source picture/);
    const strict = transcriptionCheck({ root, items: ['x'], picture: 'source', requirePicture: true });
    expect.soft(strict.progressMarkdown()).toContain('| x | - | yes | yes | clean | - |');
    writeFileSync(file, 'face');
    expect.soft(c.progressMarkdown()).toContain('| x | yes | yes | yes | clean | - |');
    c.verify(['x'], 'd');
    expect(c.progressMarkdown()).toContain('| x | yes | yes | yes | clean | yes (d) |');
  });
  it('reads and rewrites the legacy ledger byte for byte after a shared picture changes', () => {
    const root = itemWithPicture('board.png');
    const ledger = join(root, 'VERIFIED.json');
    const pinned = `[
  {
    "id": "x",
    "sha256": "a07e698f65010a5029f3504458d90515aedbd7a0e919b173a99e9583057860d5",
    "date": "d",
    "verifiedBy": "owner",
    "method": "physical-item"
  }
]
`;
    writeFileSync(ledger, pinned);
    writeFileSync(join(root, 'pictures', 'x.jpg'), Buffer.from([0, 128, 255]));
    const shared = join(root, 'pictures', 'board.png');
    writeFileSync(shared, 'one');
    const c = transcriptionCheck({ root, items: ['x'] });
    expect(c.gate()).toEqual([]);
    writeFileSync(shared, 'two');
    expect(c.gate()).toEqual([]);
    c.verify(['x'], 'd');
    expect(readFileSync(ledger, 'utf8')).toBe(pinned);
    expect(transcriptionCheck({ root, items: ['x'], picture: 'source' }).gate()).toEqual([{ id: 'x', message: 'changed since it was verified' }]);
  });
});
