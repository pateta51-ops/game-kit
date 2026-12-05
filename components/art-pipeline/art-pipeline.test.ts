import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { run as check } from '../tooling-scripts/art-check.ts';
import { run as cache } from './art-ci-cache.ts';
import { run as extract } from './art-extract.ts';
import { fetchAll, run as fetchArt, type FetchDeps } from './art-fetch.ts';
import { buildArtIndex, run as index } from './art-index.ts';
import { run as publish } from './art-publish.ts';
import { pdfjsRender, run as renderPdf } from './art-render-pdf.ts';
import { cellBox, codec, decodePng, encodePng, imageSize } from './lib.ts';

const solid = (w: number, h: number, rgba: number[]): Buffer => encodePng({ width: w, height: h, data: Buffer.from(Array.from({ length: w * h }, () => rgba).flat()) });
const io = () => {
  const lines: string[] = [];
  return { lines, out: (l: string) => lines.push(l), err: (l: string) => lines.push(l) };
};

let dir: string;
const w = (f: string, v: unknown): string => {
  const p = join(dir, f);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, typeof v === 'string' || v instanceof Uint8Array ? v : JSON.stringify(v));
  return p;
};
interface R { file?: string; sha256?: string; miss?: number; missing?: string[] }
const rd = (f: string) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as Record<string, R> & R;

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'art-pipeline-'));
  w('local/a.png', solid(4, 4, [255, 0, 0, 255]));
  w('local/b.png', solid(8, 8, [0, 0, 255, 255]));
  // a 4x2 sheet: left half green, right half yellow
  const sheet = Buffer.alloc(4 * 2 * 4);
  for (let i = 0; i < 8; i += 1) sheet.set(i % 4 < 2 ? [0, 255, 0, 255] : [255, 255, 0, 255], i * 4);
  w('local/sheet.png', encodePng({ width: 4, height: 2, data: sheet }));
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('K853 publish pixel cap', () => {
  const setup = (ext: string, source: Uint8Array, config: object = {}) => {
    w(`pixels/art/face.${ext}`, source);
    w('pixels/index.json', { defs: { face: `face.${ext}` } });
    return ['--config', w('pixels/pub.json', { index: 'index.json', root: 'art', stage: 'chosen', out: 'public', manifest: 'm.json', ext, ...config })];
  };
  const bytes = (file: string) => readFileSync(join(dir, 'pixels', file));
  const hash = (image: Uint8Array) => createHash('sha256').update(image).digest('hex');
  let sharp: string | undefined;
  try { sharp = createRequire(import.meta.url).resolve('sharp'); } catch { /* games install the optional codec */ }

  it.skipIf(!sharp).each([
    { ext: 'png', width: 140, height: 100, expected: [84, 60], config: { maxPixels: { width: 84, height: 84 } } },
    { ext: 'jpg', width: 100, height: 140, expected: [60, 84], config: { maxPixels: { width: 100, height: 140 }, faces: { face: { maxPixels: { width: 84, height: 84 } } } } },
  ])('fits an oversized $ext without changing its aspect ratio', async ({ ext, width, height, expected, config }) => {
    const png = solid(width, height, [90, 120, 140, 255]);
    const source = ext === 'png' ? png : await (await codec(sharp)).out(png, ext);
    expect(await publish(setup(ext, source, { ...config, sharp }), io())).toBe(0);
    expect(imageSize(bytes(`public/face.${ext}`))).toEqual(expected);
    expect(rd('pixels/m.json').face).toMatchObject({ width: expected[0], height: expected[1], sourceWidth: width, sourceHeight: height, sha256: hash(source) });
    expect(hash(bytes(`chosen/face.${ext}`))).toBe(hash(source));
  });

  it.skipIf(!sharp)('fits an oversized single-frame GIF without changing its aspect ratio', async () => {
    // Generated 100x60 still GIF without timing or loop extensions.
    const source = Buffer.from('R0lGODdhZAA8AIEAAP8AAAAAAAAAAAAAACwAAAAAZAA8AEAIfgABCBxIsKDBgwgTKlzIsKHDhxAjSpxIsaLFixgzatzIsaPHjyBDihxJsqTJkyhTqlzJsqXLlzBjypxJs6bNmzhz6tzJs6fPn0CDCh1KtKjRo0iTKl3KtKnTp1CjSp1KtarVq1izat3KtavXr2DDih1LtqzZs2jTql3Ltm3BgAA7', 'base64');
    const o = io();
    expect(await publish(setup('gif', source, { sharp, maxPixels: { width: 50, height: 50 } }), o), o.lines.join('\n')).toBe(0);
    const made = bytes('public/face.gif');
    expect(made.toString('ascii', 0, 6)).toMatch(/^GIF8[79]a$/);
    expect([made.readUInt16LE(6), made.readUInt16LE(8)]).toEqual([50, 30]);
    expect(bytes('chosen/face.gif')).toEqual(source);
  });

  it.skipIf(!sharp).each([
    { ext: 'jpg', maxPixels: { width: 120, height: 60 }, expected: [30, 60] },
    { ext: 'jpg', maxPixels: { width: 60, height: 60 }, expected: [30, 60] },
    { ext: 'png', maxPixels: { width: 60, height: 120 }, expected: [60, 120] },
  ])('publishes an EXIF-oriented JPEG upright as $ext with a $maxPixels box', async ({ ext, maxPixels, expected }) => {
    const cod = await codec(sharp);
    const pixels = Buffer.alloc(120 * 60 * 4);
    for (let i = 0; i < pixels.length; i += 4) pixels.set((i / 4) % 120 < 60 ? [255, 0, 0, 255] : [0, 0, 255, 255], i);
    const jpg = await cod.out(encodePng({ width: 120, height: 60, data: pixels }), 'jpg');
    const exif = Buffer.from('ffe100224578696600004d4d002a00000008000101120003000000010006000000000000', 'hex');
    const source = Buffer.concat([jpg.subarray(0, 2), exif, jpg.subarray(2)]);
    expect(await publish(setup('jpg', source, { ext, sharp, maxPixels }), io())).toBe(0);
    const made = bytes(`public/face.${ext}`);
    expect(imageSize(made)).toEqual(expected);
    const { data } = decodePng(Buffer.from(await cod.out(made, 'png')));
    expect(data[0]).toBeGreaterThan(data[2]!);
    const last = data.length - 4;
    expect(data[last + 2]).toBeGreaterThan(data[last]!);
    expect(rd('pixels/m.json').face).toMatchObject({ width: expected[0], height: expected[1], sourceWidth: 120, sourceHeight: 60 });
    expect(bytes('chosen/face.jpg')).toEqual(source);
  });

  it.skipIf(!sharp).each([
    {
      name: 'two-frame WebP', ext: 'webp', fit: { width: 100, height: 80 }, small: { width: 50, height: 50 }, page: 1,
      // Generated 100x80 WebP with red and blue frames, lasting 70 ms and 130 ms.
      data: 'UklGRoQAAABXRUJQVlA4WAoAAAACAAAAYwAATwAAQU5JTQYAAAAAAAAAAgBBTk1GKAAAAAAAAAAAAGMAAE8AAEYAAAJWUDhMDwAAAC9jwBMABxD9j/4HIqL/AQBBTk1GKAAAAAAAAAAAAGMAAE8AAIIAAABWUDhMDwAAAC9jwBMABxDR//4HIqL/AQA=',
    },
    {
      name: 'timed one-frame WebP', ext: 'webp', fit: { width: 100, height: 60 }, small: { width: 50, height: 50 }, page: 1,
      // Generated 100x60 WebP with one frame lasting 91 ms.
      data: 'UklGRlQAAABXRUJQVlA4WAoAAAACAAAAYwAAOwAAQU5JTQYAAAAAAAAAAABBTk1GKAAAAAAAAAAAAGMAADsAAFsAAAJWUDhMDwAAAC9jwA4ABxD9j/4HIqL/AQA=',
    },
    {
      name: 'mixed-size TIFF', ext: 'tiff', fit: { width: 125, height: 80 }, small: { width: 80, height: 40 }, page: 2,
      // Generated grayscale TIFF with 80x40 and 125x80 pages.
      data: 'SUkqACQAAAB4nO3BMQEAAADCoBzrX9QWXkABAAB8DDs+OJAACQAAAQMAAQAAAFAAAAABAQMAAQAAACgAAAACAQMAAQAAAAgAAAADAQMAAQAAAAgAAAAGAQMAAQAAAAEAAAARAQQAAQAAAAgAAAAWAQMAAQAAACgAAAAXAQQAAQAAABsAAAAcAQMAAQAAAAEAAADKAAAAAAAAAAAAAAAAAElJKgAqAAAAeJztwQENAAAAwqD+zR7LHG5AAQAAAAAAAAAAwL8BPPKGQwkAAAEDAAEAAAB9AAAAAQEDAAEAAABQAAAAAgEDAAEAAAAIAAAAAwEDAAEAAAAIAAAABgEDAAEAAAABAAAAEQEEAAEAAACoAAAAFgEDAAEAAABQAAAAFwEEAAEAAAAiAAAAHAEDAAEAAAABAAAAAAAAAAAAAAA=',
    },
  ])('copies $name only if every page fits and the format matches', async ({ name, ext, fit, small, page, data }) => {
    const source = Buffer.from(data, 'base64');
    const stage = `${name}-stage`, out = `${name}-out`, manifest = `${name}.json`;
    const args = (maxPixels: object, format = ext) => setup(ext, source, { sharp, maxPixels, ext: format, stage, out, manifest });
    const reject = async (config: string[], message: string) => {
      const o = io();
      expect(await publish(config, o)).toBe(2);
      expect(o.lines.join(' ')).toContain(message);
    };
    const tooLarge = `page ${page} (${fit.width}x${fit.height}) exceeds the box`;
    await reject(args(small), tooLarge);
    const targets = [stage, out, manifest];
    expect(targets.map(f => existsSync(join(dir, 'pixels', f)))).toEqual([false, false, false]);
    expect(await publish(args(fit), io())).toBe(0);
    expect(bytes(`${out}/face.${ext}`)).toEqual(source);
    if (ext === 'tiff') expect(rd(`pixels/${manifest}`).face).toMatchObject({ width: 80, height: 40, sourceWidth: 80, sourceHeight: 40 });
    const previousManifest = bytes(manifest);
    for (const [box, format, message] of [
      [small, ext, tooLarge],
      [fit, 'png', 'maxPixels requires a same-format copy for multi-image sources'],
    ] as const) {
      await reject(args(box, format), message);
      expect(bytes(`${out}/face.${ext}`)).toEqual(source);
      expect(bytes(`${stage}/face.${ext}`)).toEqual(source);
      expect(bytes(manifest)).toEqual(previousManifest);
    }
  });

  const sharpStub = () => w('pixels/sharp-stub.mjs', `
export default (src) => {
  const width = src.readUInt32BE(16), height = src.readUInt32BE(20);
  let resized = src;
  return {
    metadata: () => Promise.resolve({ width, height }),
    rotate() { return this; },
    resize(box) {
      if (box.width !== 101 || box.height !== 20) throw new Error('expected clamped resize bounds of 101x20');
      resized = Buffer.from('${solid(47, 20, [255, 0, 0, 255]).toString('base64')}', 'base64');
      return this;
    },
    toFormat() { return this; },
    toBuffer: () => Promise.resolve(resized),
  };
};`);

  it.each([2147483648, 4294967296, Number.MAX_SAFE_INTEGER])('clamps a width of %i before resizing', async (width) => {
    const source = solid(101, 43, [255, 0, 0, 255]);
    const o = io();
    expect(await publish(setup('png', source, { sharp: sharpStub(), maxPixels: { width, height: 20 } }), o), o.lines.join('\n')).toBe(0);
    expect(imageSize(bytes('public/face.png'))).toEqual([47, 20]);
  });

  it('copies a fitting APNG and rejects an oversized APNG even without a page count', async () => {
    // Generated 100x60 APNG with red and blue frames, lasting 91 ms and 173 ms.
    const source = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAGQAAAA8CAYAAACQPx/OAAAACGFjVEwAAAACAAAAAPONk3AAAAAaZmNUTAAAAAAAAABkAAAAPAAAAAAAAAAAAFsD6AAA9aCIwQAAAKNJREFUeJzt0aENADAQxLDbf+nvGA0wMI+U3XZ07HcAhqQZEmNIjCExhsQYEmNIjCExhsQYEmNIjCExhsQYEmNIjCExhsQYEmNIjCExhsQYEmNIjCExhsQYEmNIjCExhsQYEmNIjCExhsQYEmNIjCExhsQYEmNIjCExhsQYEmNIjCExhsQYEmNIjCExhsQYEmNIjCExhsQYEmNIjCExhsQYEvMAc5Sz0wa6zbsAAAAaZmNUTAAAAAEAAABkAAAAPAAAAAAAAAAAAK0D6AAAqafH6AAAAKVmZEFUAAAAAnic7dGhEcBAEMSw67/pD00HayAg7hnf3XuUzAMwJG0egCFp8wAMSZsHYEjaPABD0uYBGJI2D8CQtHkAhqTNAzAkbR6AIWnzAAxJmwdgSNo8AEPS5gEYkjYPwJC0eQCGpM0DMCRtHoAhafMADEmbB2BI2jwAQ9LmARiSNg/AkLR5AIakzQMwJG0egCFp8wAMSZsHYEjaPABD0uYB/H2/s7PTCP5ejgAAAABJRU5ErkJggg==', 'base64');
    const sharp = sharpStub();
    const args = (width: number, height: number) => setup('png', source, { sharp, maxPixels: { width, height } });
    expect(await publish(args(100, 60), io())).toBe(0);
    expect(bytes('public/face.png')).toEqual(source);
    const manifest = bytes('m.json');
    const conversion = io();
    expect(await publish(setup('png', source, { sharp, ext: 'jpg', maxPixels: { width: 100, height: 60 } }), conversion)).toBe(2);
    expect(conversion.lines.join(' ')).toContain('maxPixels requires a same-format copy for multi-image sources');
    const o = io();
    expect(await publish(args(50, 50), o)).toBe(2);
    expect(o.lines.join(' ')).toContain('page 1 (100x60) exceeds the box');
    expect(bytes('public/face.png')).toEqual(source);
    expect(bytes('chosen/face.png')).toEqual(source);
    expect(bytes('m.json')).toEqual(manifest);
  });

  const maxPixels = { width: 6, height: 6 };
  it.each([
    { maxPixels },
    { maxPixels: { width: 12, height: 8 }, faces: { face: { maxPixels } } },
  ])('applies the selected pixel box to same-format output without Sharp (%j)', async (config) => {
    const source = solid(12, 8, [1, 2, 3, 255]);
    const fake = {
      fit: (image: Uint8Array, box: object) => {
        expect(image).toEqual(source);
        expect(box).toEqual(maxPixels);
        return Promise.resolve({ size: [12, 8] as [number, number], resized: solid(6, 4, [1, 2, 3, 255]) });
      },
      out: (image: Uint8Array) => Promise.resolve(image),
    };
    expect(await publish(setup('png', source, config), io(), fake)).toBe(0);
    expect(imageSize(bytes('public/face.png'))).toEqual([6, 4]);
  });

  it('rejects a null face box even with a valid global box', async () => {
    const source = solid(6, 4, [1, 2, 3, 255]);
    const fake = {
      fit: () => Promise.resolve({ size: [6, 4] as [number, number] }),
      out: (image: Uint8Array) => Promise.resolve(image),
    };
    const o = io();
    expect(await publish(setup('png', source, { maxPixels, faces: { face: { maxPixels: null } } }), o, fake)).toBe(2);
    expect(o.lines.join(' ')).toContain('face: maxPixels width and height must be positive integers');
  });

  it('uses the resized pixels in the byte-cap search and records both sizes', async () => {
    const source = solid(12, 8, [1, 2, 3, 255]);
    const resized = solid(6, 4, [1, 2, 3, 255]);
    const calls: ([number, number] | null)[] = [];
    const fake = {
      fit: () => Promise.resolve({ size: [12, 8] as [number, number], resized }),
      out: (image: Uint8Array, _ext: string, _box?: unknown, quality = 100) => {
        calls.push(imageSize(image));
        return Promise.resolve(Buffer.concat([image, Buffer.alloc(quality)]));
      },
    };
    const cap = resized.length + 70;
    expect(await publish(setup('png', source, { ext: 'jpg', maxPixels: { width: 6, height: 6 }, quality: { min: 50 }, maxFileBytes: cap }), io(), fake)).toBe(0);
    expect(calls.length).toBeGreaterThan(2);
    expect(calls).toEqual(calls.map(() => [6, 4]));
    expect(bytes('public/face.jpg')).toHaveLength(cap);
    expect(rd('pixels/m.json').face).toMatchObject({ width: 6, height: 4, sourceWidth: 12, sourceHeight: 8 });
  });

  it.skipIf(!sharp)('copies a smaller face unchanged with a cap set', async () => {
    const source = solid(8, 6, [1, 2, 3, 255]);
    expect(await publish(setup('png', source, { sharp, maxPixels: { width: 16, height: 16 } }), io())).toBe(0);
    expect(hash(bytes('public/face.png'))).toBe(hash(source));
  });

  it('keeps the default output byte-identical by hash', async () => {
    const source = solid(140, 100, [90, 120, 140, 255]);
    expect(await publish(setup('png', source), io())).toBe(0);
    expect(hash(bytes('public/face.png'))).toBe(hash(source));
    expect(rd('pixels/m.json').face).toMatchObject({ outSha256: hash(source), width: 140, height: 100, sourceWidth: 140, sourceHeight: 100 });
  });
});

describe('art-pipeline on a fake game', () => {
  it('fetches from local folders and a file: URL into a cache with sha256, remembers misses', async () => {
    w('fetch.json', { cache: 'art', from: 'local', items: [{ id: 'c:1', source: 'web', url: 'a.png' }, { id: 'c:2', source: 'web', url: `file:///${join(dir, 'local/b.png').replace(/\\/g, '/')}` }, { id: 'c:9', source: 'web', url: 'none.png' }] });
    const o = io();
    expect(await fetchArt(['--config', join(dir, 'fetch.json')], o)).toBe(1);
    const recs = rd('art/web.json');
    expect(recs['c:1']?.file).toBe('web/c_1.png');
    expect(recs['c:1']?.sha256).toHaveLength(64);
    expect(recs['c:9']?.miss).toBe(404);
    expect(existsSync(join(dir, 'art/web/c_2.png'))).toBe(true);
  });

  it('fetch retries with backoff, times out per request, records a failed item and goes on, saves after each item', async () => {
    const calls: Record<string, number> = {};
    const png = solid(2, 2, [5, 5, 5, 255]);
    const deps: FetchDeps = {
      fetch: (url, init) => {
        calls[url] = (calls[url] ?? 0) + 1;
        expect(init.signal).toBeDefined();
        if (url.endsWith('/bad')) return Promise.reject(new Error('timed out'));
        if (url.endsWith('/flaky') && calls[url] === 1) return Promise.resolve({ ok: false, status: 503, headers: { get: () => null }, arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)) });
        return Promise.resolve({ ok: true, status: 200, headers: { get: () => 'image/png' }, arrayBuffer: () => Promise.resolve(png.buffer.slice(png.byteOffset, png.byteOffset + png.length) as ArrayBuffer) });
      },
      sleep: () => Promise.resolve(),
    };
    const cacheDir = join(dir, 'rcache');
    mkdirSync(cacheDir, { recursive: true });
    const items = ['bad', 'flaky', 'good'].map((n) => ({ id: n, source: 'net', url: `http://h/${n}` }));
    let saves = 0;
    const r = await fetchAll(cacheDir, dir, items, { userAgent: 'x', gapMs: 0, refresh: false, timeoutMs: 50, retries: 3, backoffMs: 1 }, deps, () => { saves += 1; });
    expect(calls['http://h/bad']).toBe(3);
    expect(calls['http://h/flaky']).toBe(2);
    expect(r.failed).toEqual([{ id: 'bad', error: 'timed out' }]);
    expect([r.fetched, saves, Object.keys(r.records['net'] ?? {})]).toEqual([2, 2, ['flaky', 'good']]);
  });

  it('fetch hashes a cached file again and fetches it anew when it is partial; the records file is written whole', async () => {
    w('fetch2.json', { cache: 'art2', from: 'local', items: [{ id: 'k', source: 'web', url: 'a.png' }] });
    const cfg = join(dir, 'fetch2.json');
    expect(await fetchArt(['--config', cfg], io())).toBe(0);
    const f = join(dir, 'art2/web/k.png');
    const good = readFileSync(f);
    writeFileSync(f, good.subarray(0, 10));
    const o = io();
    expect(await fetchArt(['--config', cfg], o)).toBe(0);
    expect(o.lines[0]).toContain('1 fetched');
    expect(readFileSync(f).equals(good)).toBe(true);
    expect(existsSync(join(dir, 'art2/web.json.tmp'))).toBe(false);
    const again = io();
    await fetchArt(['--config', cfg], again);
    expect(again.lines[0]).toContain('0 fetched');
  });

  it('reads the size of lossy, lossless and extended webp', () => {
    const riff = (kind: string, fill: (b: Buffer) => void): Buffer => {
      const b = Buffer.alloc(40);
      b.write('RIFF', 0, 'latin1');
      b.write('WEBP', 8, 'latin1');
      b.write(kind, 12, 'latin1');
      fill(b);
      return b;
    };
    expect(imageSize(riff('VP8 ', (b) => { b.writeUInt16LE(750, 26); b.writeUInt16LE(1050, 28); }))).toEqual([750, 1050]);
    expect(imageSize(riff('VP8L', (b) => { b[20] = 0x2f; b.writeUInt32LE(374 | (524 << 14), 21); }))).toEqual([375, 525]);
    expect(imageSize(riff('VP8X', (b) => { b.writeUIntLE(799, 24, 3); b.writeUIntLE(1199, 27, 3); }))).toEqual([800, 1200]);
  });

  it('extract cuts a sheet cell to a PNG and rejects a cell that does not fit', async () => {
    w('extract.json', { root: 'art', from: 'local', source: 'cells', items: [{ id: 'c:3', from: 'sheet.png', rect: [1, 2, 1] }, { id: 'c:4', from: 'sheet.png', rect: [5, 2, 1] }] });
    const o = io();
    expect(await extract(['--config', join(dir, 'extract.json')], o)).toBe(1);
    const r = decodePng(readFileSync(join(dir, 'art/cells/c_3.png')));
    expect([r.width, r.height, [...r.data.subarray(0, 4)]]).toEqual([2, 2, [255, 255, 0, 255]]);
    expect(cellBox(4, 2, [1, 2, 1])).toEqual({ x: 2, y: 0, w: 2, h: 2 });
    expect(rd('art/cells.json')['c:4']).toBeUndefined();
  });

  it('renders PDF faces through the renderer it is given and records the page', async () => {
    w('pdf.json', { root: 'art', source: 'pdf', faces: [{ id: 'c:5', pdf: 'x.pdf', page: 2 }] });
    const o = io();
    const seen: number[] = [];
    expect(await renderPdf(['--config', join(dir, 'pdf.json')], o, (_p, page) => { seen.push(page); return Promise.resolve(solid(3, 3, [9, 9, 9, 255])); })).toBe(0);
    expect(seen).toEqual([2]);
    expect(rd('art/pdf.json')['c:5']).toMatchObject({ file: 'pdf/c_5.png', page: 2 });
  });

  it.skipIf(!existsSync(join(process.cwd(), 'node_modules/pdfjs-dist')) || !existsSync(join(process.cwd(), 'node_modules/@napi-rs/canvas')))('renders a generated one-page PDF with pdf.js', async () => {
    const objs = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 72 72]/Contents 4 0 R>>', '<</Length 33>>\nstream\n1 0 0 rg 0 0 72 72 re f\nendstream'];
    let pdf = '%PDF-1.4\n';
    const offs = objs.map((o, i) => { const at = pdf.length; pdf += `${String(i + 1)} 0 obj\n${o}\nendobj\n`; return at; });
    const xref = pdf.length;
    pdf += `xref\n0 5\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size 5/Root 1 0 R>>\nstartxref\n${String(xref)}\n%%EOF`;
    const png = await pdfjsRender(join(process.cwd(), 'node_modules/pdfjs-dist'))(w('t.pdf', pdf), 1, { dpi: 72, format: 'png', quality: 90 });
    expect(imageSize(png)).toEqual([72, 72]);
  });

  it('indexes one image per card by order, override, never-list and degraded rule', () => {
    const rec = (file: string) => ({ file });
    const sizes: Record<string, [number, number]> = { 'a.png': [100, 100], 'b.png': [400, 400], 'c.png': [100, 100] };
    const order = [{ name: 'web', records: { x: rec('a.png'), y: rec('a.png'), z: rec('a.png') } }, { name: 'local', records: { x: rec('b.png'), q: rec('c.png'), z: rec('b.png') } }];
    const i = buildArtIndex(['x', 'y', 'q', 'z', 'm'], order, { degradedMaxSide: 200, overrides: { y: 'web' }, never: { web: ['z'] } }, (f) => sizes[f] ?? null);
    expect(i.sources['x']).toMatchObject({ source: 'local', degraded: { source: 'web' } });
    expect(i.defs).toMatchObject({ y: 'a.png', q: 'c.png', z: 'b.png' });
    expect(i.missing).toEqual(['m']);
    expect(i.counts).toMatchObject({ web: 1, local: 3, missing: 1 });
  });

  it('publishes to public with a manifest that art-check accepts, and art-check sees a changed source', async () => {
    w('index.json', { order: [], defs: {}, sources: {}, missing: [], counts: {} });
    w('idx.json', { root: 'art', ids: ['c:1', 'c:2', 'c:3', 'c:5', 'c:404'], order: [{ name: 'web', records: 'art/web.json' }, { name: 'cells', records: 'art/cells.json' }, { name: 'pdf', records: 'art/pdf.json' }], out: 'index.json' });
    const o = io();
    expect(index(['--config', join(dir, 'idx.json')], o)).toBe(0);
    expect(index(['--config', join(dir, 'idx.json'), '--strict'], o)).toBe(1);
    expect(rd('index.json').missing).toEqual(['c:404']);
    w('pub.json', { index: 'index.json', root: 'art', stage: 'chosen', out: 'public/art', manifest: 'public/art-manifest.json', ext: 'png' });
    expect(await publish(['--config', join(dir, 'pub.json')], o)).toBe(0);
    const m = rd('public/art-manifest.json');
    expect(Object.keys(m)).toEqual(['c_1', 'c_2', 'c_3', 'c_5']);
    const args = ['--manifest', join(dir, 'public/art-manifest.json'), '--sources', join(dir, 'chosen'), '--out', join(dir, 'public/art'), '--ext', 'png'];
    const c = io();
    expect(check(args, c)).toBe(0);
    writeFileSync(join(dir, 'chosen/c_1.png'), solid(2, 2, [1, 2, 3, 255]));
    expect(check(args, c)).toBe(1);
  });

  it('the CI cache key changes with an input, restore misses then hits after save', () => {
    w('in/data.txt', 'one');
    w('gen/file.txt', 'made');
    w('cache.json', { cache: 'ci', inputs: ['in'], paths: ['gen'] });
    const key = (): string => { const o = io(); cache(['key', '--config', join(dir, 'cache.json')], o); return o.lines[0]!; };
    const k1 = key();
    expect(key()).toBe(k1);
    expect(cache(['restore', '--config', join(dir, 'cache.json'), '--require'], io())).toBe(1);
    expect(cache(['save', '--config', join(dir, 'cache.json')], io())).toBe(0);
    rmSync(join(dir, 'gen'), { recursive: true });
    expect(cache(['restore', '--config', join(dir, 'cache.json'), '--require'], io())).toBe(0);
    expect(readFileSync(join(dir, 'gen/file.txt'), 'utf8')).toBe('made');
    w('in/data.txt', 'two');
    expect(key()).not.toBe(k1);
  });

  describe('K679 quality and enlarged', () => {
    // made-up codec: the size grows with the quality (a real one is the game's sharp)
    const fake = { out: (_s: Uint8Array, _e: string, _b?: unknown, q?: number) => Promise.resolve(Buffer.alloc(1000 + (q ?? 80) * 100)) };
    const setup = (cfg: object, source = solid(4, 4, [1, 2, 3, 255]), configPath = 'q/pub.json') => {
      w(join(dirname(configPath), 'art/a.png'), source);
      w(join(dirname(configPath), 'index.json'), { order: [], defs: { a: 'a.png' }, sources: {}, missing: [], counts: {} });
      const base = { index: 'index.json', root: 'art', stage: 'chosen', out: 'public', manifest: 'm.json', ext: 'jpg' };
      return w(configPath, { ...base, ...cfg });
    };
    const size = () => readFileSync(join(dir, 'q/public/a.jpg')).length;
    it('encodes at the highest quality that fits the cap, never below min', async () => {
      expect(await publish(['--config', setup({ quality: { min: 90 }, maxFileBytes: 10500 })], io(), fake)).toBe(0);
      expect(size()).toBe(10500);
      expect(await publish(['--config', setup({ quality: { min: 90 } })], io(), fake)).toBe(0);
      expect(size()).toBe(11000);
    });
    it('fails a face that cannot fit at min, naming the face, its size and the cap', async () => {
      const o = io();
      expect(await publish(['--config', setup({ quality: { min: 90 }, maxFileBytes: 9500 })], o, fake)).toBe(2);
      expect(o.lines.join(' ')).toContain('a: 10000 bytes at quality 90 is over the cap of 9500 bytes');
    });
    it('reads a per-face quality and cap', async () => {
      expect(await publish(['--config', setup({ faces: { a: { quality: { min: 95 }, maxFileBytes: 20000 } } })], io(), fake)).toBe(0);
      expect(size()).toBe(11000);
    });
    it('rejects max under min', async () => {
      const o = io();
      expect(await publish(['--config', setup({ quality: { min: 90, max: 80 } })], o, fake)).toBe(2);
      expect(o.lines.join(' ')).toContain('a: quality max 80 is under min 90');
    });
    it('a per-face quality wins over the global one, and max is the ceiling', async () => {
      expect(await publish(['--config', setup({ quality: { min: 50, max: 60 }, faces: { a: { quality: { min: 90, max: 92 } } } })], io(), fake)).toBe(0);
      expect(size()).toBe(1000 + 92 * 100);
      expect(await publish(['--config', setup({ quality: { min: 50, max: 70 } })], io(), fake)).toBe(0);
      expect(size()).toBe(1000 + 70 * 100);
    });
    it('without quality the output is the codec default', async () => {
      expect(await publish(['--config', setup({})], io(), fake)).toBe(0);
      expect(readFileSync(join(dir, 'q/public/a.jpg'))).toEqual(Buffer.alloc(1000 + 80 * 100));
    });
    it('README recipe runs', async () => {
      const md = readFileSync(join(__dirname, 'README.md'), 'utf8');
      const cfg = JSON.parse(/```json recipe-quality\r?\n([\s\S]*?)\r?\n```/.exec(md)![1]!) as Record<string, unknown>;
      const source = solid(1600, 20, [1, 2, 3, 255]);
      const fit = (image: Uint8Array, box: object) => {
        expect(imageSize(image)).toEqual([1600, 20]);
        expect(box).toEqual({ width: 1200, height: 1600 });
        return Promise.resolve({ size: [1600, 20] as [number, number], resized: solid(1200, 15, [1, 2, 3, 255]) });
      };
      const out = async (image: Uint8Array, ext: string, box?: unknown, q?: number) => Buffer.concat([image, await fake.out(image, ext, box, q)]);
      const configPath = /^\/\/ .*node kit\/art-pipeline\/art-publish\.ts --config (\S+)\r?$/m.exec(md)![1]!;
      expect(await publish(['--config', setup({ ...cfg, sharp: undefined }, source, join('q', configPath))], io(), { out, fit })).toBe(0);
      const made = readFileSync(join(dir, 'q', dirname(configPath), 'public/art/a.jpg'));
      expect(imageSize(made)).toEqual([1200, 15]);
      expect(made.length).toBeGreaterThanOrEqual(1000 + 90 * 100);
      expect(made.length).toBeLessThanOrEqual(200000);
      w('q/required-ids.json', ['a']);
      const checkArgs = /Then `node kit\/tooling-scripts\/art-check\.ts (--manifest [^`]+ --max-file-bytes \d+)`/.exec(md)![1]!.split(' ');
      for (const flag of ['--manifest', '--sources', '--out', '--need-ids']) {
        const at = checkArgs.indexOf(flag) + 1;
        checkArgs[at] = join(dir, 'q', checkArgs[at]!);
      }
      const o = io();
      expect(check(checkArgs, o), o.lines.join('\n')).toBe(0);
    });
    it('art-check fails an enlarged face and passes an unchanged one', () => {
      const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');
      const src = solid(2, 2, [1, 2, 3, 255]);
      w('e/src/a.png', src);
      w('e/out/a.png', 'xx');
      const m = (o: object) => w('e/m.json', { a: { source: 'a.png', sha256: sha(src), bytes: 2, ...o } });
      const args = (): string[] => ['--manifest', join(dir, 'e/m.json'), '--sources', join(dir, 'e/src'), '--out', join(dir, 'e/out'), '--ext', 'png'];
      m({ width: 2, height: 2, sourceWidth: 2, sourceHeight: 2 });
      expect(check(args(), io())).toBe(0);
      m({ width: 4, height: 3, sourceWidth: 2, sourceHeight: 2 });
      const o = io();
      expect(check(args(), o)).toBe(1);
      expect(o.lines.join(' ')).toContain('a: enlarged: the output is 4x3, the source 2x2');
      expect(check([...args(), '--allow-enlarged'], io())).toBe(0);
      m({});
      const s = io();
      expect(check(args(), s)).toBe(0);
      expect(s.lines.join(' ')).toContain('enlarged check: 1 faces skipped, no source size; republish to check them');
      const s2 = io();
      expect(check([...args(), '--allow-enlarged'], s2)).toBe(0);
      expect(s2.lines.join(' ')).not.toContain('skipped');
    });
  });
});
