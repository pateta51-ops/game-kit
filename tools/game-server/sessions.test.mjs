import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fullness, sessions } from './sessions.mjs';

const turn = (input, read, side = false) => JSON.stringify({ type: 'assistant', isSidechain: side, message: { model: 'm', usage: { input_tokens: input, cache_read_input_tokens: read, cache_creation_input_tokens: 0 } } });
const boundary = JSON.stringify({ type: 'system', subtype: 'compact_boundary' });

describe('fullness', () => {
  it('takes the last main-chain turn, not a side chain', () => {
    const t = [turn(10, 1000), turn(5, 500000), turn(1, 900000, true)].join('\n');
    expect(fullness(t, t)).toEqual({ tokens: 500005, est: false });
  });
  it('estimates after a compaction with no turn since', () => {
    const summary = JSON.stringify({ type: 'user', message: { content: 'x'.repeat(4000) } });
    const t = [turn(0, 20000), turn(0, 800000), boundary, summary].join('\n');
    const f = fullness(t, t);
    expect(f.est).toBe(true);
    expect(f.tokens).toBeGreaterThan(20000);
    expect(f.tokens).toBeLessThan(30000);
  });
  it('is exact again after the first turn past a compaction', () => {
    const t = [turn(0, 800000), boundary, turn(0, 60000)].join('\n');
    expect(fullness(t, t)).toEqual({ tokens: 60000, est: false });
  });
  it('counts the last request of a turn that ran several (advisor), not their sum', () => {
    const req = (r, type = 'message') => ({ type, input_tokens: 2, cache_read_input_tokens: r, cache_creation_input_tokens: 0 });
    const l = JSON.stringify({ type: 'assistant', message: { model: 'm', usage: { input_tokens: 4, cache_read_input_tokens: 1570000, cache_creation_input_tokens: 0, iterations: [req(783000), req(784000, "advisor_message"), req(786000)] } } });
    expect(fullness(l, l)).toEqual({ tokens: 786002, est: false });
  });
  it('is null with no turn', () => expect(fullness('', '')).toBeNull());
});

describe('sessions', () => {
  it('lists open sessions with their fullness, newest first, and skips archived ones', () => {
    const d = mkdtempSync(join(tmpdir(), 'sess-'));
    const app = join(d, 'app', 'a', 'b'), proj = join(d, 'projects', 'p');
    mkdirSync(app, { recursive: true }); mkdirSync(proj, { recursive: true });
    writeFileSync(join(app, 'local_1.json'), JSON.stringify({ sessionId: 'local_1', cliSessionId: 'c1', title: 'One', lastActivityAt: 1 }));
    writeFileSync(join(app, 'local_2.json'), JSON.stringify({ sessionId: 'local_2', cliSessionId: 'c2', title: 'Two', lastActivityAt: 2 }));
    writeFileSync(join(app, 'local_3.json'), JSON.stringify({ sessionId: 'local_3', cliSessionId: 'c3', title: 'Old', isArchived: true }));
    writeFileSync(join(proj, 'c1.jsonl'), turn(0, 250000));
    expect(sessions(join(d, 'app'), join(d, 'projects'))).toEqual([
      { id: 'local_2', title: 'Two', last: 2, pct: null, est: false },
      { id: 'local_1', title: 'One', last: 1, pct: 25, est: false },
    ]);
  });
});
