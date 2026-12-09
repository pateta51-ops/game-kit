import { EventEmitter } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { crashGuard, eachFreshPage, watchErrors, type WatchPage } from './index.ts';

interface Fake {
  on(ev: 'crash', fn: () => void): unknown;
  close: ReturnType<typeof vi.fn<() => Promise<unknown>>>;
  crash(): void;
}
const fake = (closeImpl: () => Promise<unknown> = () => Promise.resolve()): Fake => {
  const e = new EventEmitter();
  const close = vi.fn(closeImpl);
  return { on: (ev, fn) => e.on(ev, fn), close, crash: () => e.emit('crash') };
};
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('e2e-helpers crash guard', () => {
  it('records a crash with the flow name, closes the page, swallows the close error, check throws', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const g = crashGuard();
    const p = g.page(fake(() => Promise.reject(new Error('gone'))));
    g.flow('flow-a');
    const q = g.page(fake());
    p.crash();
    expect(g.crashed).toBe(true);
    expect(g.crashes).toEqual(['setup']);
    expect(p.close).toHaveBeenCalled();
    expect(err).toHaveBeenCalledWith('renderer crashed in setup');
    q.crash();
    expect(() => g.check()).toThrow('renderer crashed in setup, flow-a');
  });
  it('check passes without a crash', () => {
    const g = crashGuard();
    g.page(fake());
    expect(g.crashed).toBe(false);
    g.check();
  });
  it('closeBounded throws after the timeout with the flow name and clears its timer', async () => {
    vi.useFakeTimers();
    const g = crashGuard();
    g.flow('slow');
    const p = fake(() => new Promise<void>(() => undefined));
    const r = expect(g.closeBounded(p, 500)).rejects.toThrow('page close hung in slow after 500 ms');
    await vi.advanceTimersByTimeAsync(500);
    await r;
    expect(vi.getTimerCount()).toBe(0);
    const ok = fake();
    await g.closeBounded(ok);
    expect(vi.getTimerCount()).toBe(0);
  });
  it('two guards stay independent', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const a = crashGuard();
    const b = crashGuard();
    a.flow('x');
    a.page(fake()).crash();
    expect(a.crashed).toBe(true);
    expect(b.crashed).toBe(false);
    b.check();
  });
  it('eachFreshPage opens one page per flow, closes each, collects failures, throws AggregateError', async () => {
    const pages: Fake[] = [];
    const open = () => {
      const p = fake();
      pages.push(p);
      return Promise.resolve(p);
    };
    const ran: string[] = [];
    const e = await eachFreshPage(open, ['a', 'b', 'c'], (flow) => {
      ran.push(flow);
      return flow === 'b' ? Promise.reject(new Error('bad')) : Promise.resolve();
    }).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(AggregateError);
    expect((e as AggregateError).errors.map((x: Error) => x.message)).toEqual(['b: bad']);
    expect(ran).toEqual(['a', 'b', 'c']);
    expect(pages).toHaveLength(3);
    pages.forEach((p) => expect(p.close).toHaveBeenCalledTimes(1));
  });
  it('eachFreshPage returns the guard when all pass', async () => {
    const g = await eachFreshPage(() => Promise.resolve(fake()), ['a'], () => Promise.resolve());
    expect(g.crashed).toBe(false);
  });
  it('eachFreshPage stops after a crash and throws', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const ran: string[] = [];
    const e = await eachFreshPage(() => Promise.resolve(fake()), ['a', 'b', 'c'], (flow, p) => {
      ran.push(flow);
      if (flow === 'b') p.crash();
      return Promise.resolve();
    }).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(AggregateError);
    expect((e as AggregateError).errors.map((x: Error) => x.message)).toEqual(['renderer crashed in b']);
    expect(ran).toEqual(['a', 'b']);
  });
  it('eachFreshPage keeps earlier failures when a close hangs, and stops', async () => {
    vi.useFakeTimers();
    const ran: string[] = [];
    const r = eachFreshPage(() => Promise.resolve(fake(() => new Promise(() => undefined))), ['a', 'b'], (flow) => {
      ran.push(flow);
      return Promise.reject(new Error('bad'));
    }, { closeMs: 100 }).catch((x: unknown) => x);
    await vi.advanceTimersByTimeAsync(100);
    const e = await r;
    expect(e).toBeInstanceOf(AggregateError);
    expect((e as AggregateError).errors.map((x: Error) => x.message)).toEqual(['a: bad', 'page close hung in a after 100 ms']);
    expect(ran).toEqual(['a']);
  });
  it('eachFreshPage keeps earlier failures when newPage throws, and stops', async () => {
    let n = 0;
    const ran: string[] = [];
    const e = await eachFreshPage(() => (++n === 2 ? Promise.reject(new Error('no page')) : Promise.resolve(fake())), ['a', 'b', 'c'], (flow) => {
      ran.push(flow);
      return Promise.reject(new Error('bad'));
    }).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(AggregateError);
    expect((e as AggregateError).errors.map((x: Error) => x.message)).toEqual(['a: bad', 'b: no page']);
    expect(ran).toEqual(['a']);
  });
  it('eachFreshPage uses opts.guard', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const guard = crashGuard();
    await eachFreshPage(() => Promise.resolve(fake()), ['a'], (_f, p) => {
      p.crash();
      return Promise.resolve();
    }, { guard }).catch(() => undefined);
    expect(guard.crashes).toEqual(['a']);
  });
  it('watchErrors is unchanged', () => {
    const on: Record<string, (x: unknown) => void> = {};
    const w = watchErrors({ on: (ev: string, fn: (x: unknown) => void) => void (on[ev] = fn) } as unknown as WatchPage);
    on['pageerror']?.(new Error('boom'));
    expect(w.errors).toEqual(['uncaught: boom']);
    expect(() => w.check()).toThrow('page errors:\nuncaught: boom');
  });
});
