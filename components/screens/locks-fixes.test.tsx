import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { defaultSetup, fitSetup, setupLocks, validateSetup, type SetupSpec } from './index.ts';
import { SetupForm } from './ui.ts';

const o = (...v: string[]) => v.map((value) => ({ value, label: value.toUpperCase() }));
const base: SetupSpec = {
  scenarios: o('plain', 'night'),
  extra: [{ key: 'side', label: 'Side', options: o('a', 'b') }],
  locks: (s) => (s.scenario === 'night' ? [{ field: 'side', value: 'b', reason: 'Night is played on side B.' }] : []),
};

describe('K808 lock fixes', () => {
  it('a lock on a select-many field is ignored with a warning', () => {
    const w = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const many: SetupSpec = { ...base, many: [{ key: 'mods', label: 'Mods', options: o('x', 'y') }], locks: () => [{ field: 'mods', among: ['x', 'y'], reason: 'r' }] };
    const s = { ...defaultSetup(many), mods: ['x', 'y'] };
    expect(setupLocks(many, s)).toEqual([]);
    expect(fitSetup(many, s)).toBe(s);
    expect(validateSetup(many, s)).toEqual([]);
    expect(w).toHaveBeenCalled();
    expect(String(w.mock.calls[0]?.[0])).toContain('mods');
    w.mockRestore();
  });
  it('a value lock wins over an among lock that excludes it', () => {
    const w = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const c: SetupSpec = { ...base, extra: [{ key: 's', label: 'S', options: o('p', 'q') }], locks: () => [{ field: 's', value: 'p', reason: 'v' }, { field: 's', among: ['q'], reason: 'a' }] };
    const s = { ...defaultSetup(c), s: 'q' };
    expect(fitSetup(c, s).s).toBe('p');
    expect(validateSetup(c, { ...s, s: 'p' })).toEqual([]);
    expect(w.mock.calls.some((x) => String(x[0]).includes('"s"'))).toBe(true);
    const f = vi.fn();
    const { container } = render(<SetupForm spec={c} onStart={f} initial={{ ...s, s: 'p' }} />);
    fireEvent.submit(container.querySelector('form')!);
    expect(f).toHaveBeenCalled();
    w.mockRestore();
  });
  it('a controlled value that breaks a lock is fitted through onChange', () => {
    const f = vi.fn();
    const { container } = render(<SetupForm spec={base} onStart={vi.fn()} value={{ ...defaultSetup(base), scenario: 'night', side: 'a' }} onChange={f} />);
    expect(f).toHaveBeenCalledTimes(1);
    expect(f.mock.calls[0]?.[0]).toMatchObject({ side: 'b' });
    expect(container.querySelector('[data-field=side]')?.textContent).toContain('B');
  });
  it('renderField on a fixed field gets only the fixed option', () => {
    const seen: string[][] = [];
    render(<SetupForm spec={base} onStart={vi.fn()} initial={{ ...defaultSetup(base), scenario: 'night' }} renderField={(fl) => { if (fl.key === 'side') seen.push(fl.options.map((x) => x.value)); return undefined; }} />);
    expect(seen[0]).toEqual(['b']);
  });
});
