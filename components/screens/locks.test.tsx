import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { defaultSetup, fitSetup, setupLocks, validateSetup, type SetupSpec } from './index.ts';
import { SetupForm } from './ui.ts';

const o = (...v: string[]) => v.map((value) => ({ value, label: value.toUpperCase() }));
const base: SetupSpec = {
  scenarios: o('plain', 'night', 'boss'),
  extra: [
    { key: 'side', label: 'Side', options: o('a', 'b') },
    { key: 'boss', label: 'Boss', options: o('none', 'kong', 'ghost', 'trex') },
    { key: 'bossSide', label: 'Boss side', options: o('standard', 'advanced') },
  ],
};
const spec: SetupSpec = {
  ...base,
  locks: (s) => [
    ...(s.scenario === 'night' ? [{ field: 'side', value: 'b', reason: 'Night is played on side B.' }] : []),
    ...(s.scenario === 'boss' ? [{ field: 'boss', among: ['kong', 'ghost'], reason: 'This scenario has a boss.' }] : []),
    ...(s.boss === 'kong' ? [{ field: 'bossSide', value: 'advanced', reason: 'Kong has only an advanced side.' }] : []),
  ],
};
const at = (scenario: string, more = {}) => ({ ...defaultSetup(spec), scenario, ...more });

describe('locks', () => {
  it('no locks: nothing changes', () => {
    const s = at('night');
    expect(setupLocks(base, s)).toEqual([]);
    expect(fitSetup(base, s)).toBe(s);
    expect(validateSetup(base, s)).toEqual([]);
  });
  it('a lock on seats or with an empty among is ignored', () => {
    const bad: SetupSpec = { ...base, seats: { min: 1, max: 2, kinds: o('human') }, locks: () => [{ field: 'seats', value: '2', reason: 'r' }, { field: 'side', among: [], reason: 'r' }] };
    const s = { ...defaultSetup(bad), side: 'a' };
    expect(fitSetup(bad, s)).toBe(s);
    expect(validateSetup(bad, s)).toEqual([]);
  });
  it('validateSetup reports a forced-field violation', () => {
    expect(validateSetup(spec, at('night', { side: 'a' }))).toEqual(['side']);
    expect(validateSetup(spec, at('night', { side: 'b' }))).toEqual([]);
    expect(validateSetup(spec, at('boss', { boss: 'trex' }))).toEqual(['boss']);
  });
  it('fitSetup fixes a field and narrows a list', () => {
    expect(fitSetup(spec, at('night', { side: 'a' })).side).toBe('b');
    expect(fitSetup(spec, at('boss', { boss: 'ghost' })).boss).toBe('ghost');
  });
  it('fitSetup follows a lock that depends on another lock and reaches a fixed point', () => {
    const f = fitSetup(spec, at('boss'));
    expect(f).toMatchObject({ boss: 'kong', bossSide: 'advanced' });
    expect(fitSetup(spec, f)).toBe(f);
    expect(validateSetup(spec, f)).toEqual([]);
  });
  it('fitSetup stops on locks that never settle', () => {
    const flip: SetupSpec = { ...base, locks: (s) => [{ field: 'side', value: s.side === 'a' ? 'b' : 'a', reason: 'x' }] };
    expect(['a', 'b']).toContain(fitSetup(flip, defaultSetup(flip)).side);
  });
});

describe('SetupForm with locks', () => {
  it('shows the reason of a fixed field and offers no other value', () => {
    const f = vi.fn();
    const { container } = render(<SetupForm spec={spec} onStart={f} initial={at('plain')} />);
    fireEvent.change(screen.getByLabelText('Scenario'), { target: { value: 'night' } });
    expect(container.querySelector('[data-lock=side]')?.textContent).toBe('Night is played on side B.');
    expect(container.querySelector('[data-field=side] select')).toBeNull();
    expect(container.querySelector('[data-field=side]')?.textContent).toContain('B');
    fireEvent.submit(container.querySelector('form')!);
    expect(f.mock.calls[0]?.[0]).toMatchObject({ side: 'b' });
  });
  it('offers only the narrowed options, and fits the next field', () => {
    const { container } = render(<SetupForm spec={spec} onStart={vi.fn()} initial={at('plain')} />);
    fireEvent.change(screen.getByLabelText('Scenario'), { target: { value: 'boss' } });
    const opts = [...container.querySelectorAll('[data-field=boss] option')].map((x) => (x as HTMLOptionElement).value);
    expect(opts).toEqual(['kong', 'ghost']);
    expect(container.querySelector('[data-lock=boss]')?.textContent).toBe('This scenario has a boss.');
    expect(container.querySelector('[data-lock=bossSide]')?.textContent).toBe('Kong has only an advanced side.');
  });
  it('controlled use fits every change', () => {
    const f = vi.fn();
    render(<SetupForm spec={spec} onStart={vi.fn()} value={at('plain')} onChange={f} />);
    fireEvent.change(screen.getByLabelText('Scenario'), { target: { value: 'night' } });
    expect(f.mock.calls[0]?.[0]).toMatchObject({ scenario: 'night', side: 'b' });
  });
  it('renderField still wins', () => {
    render(<SetupForm spec={spec} onStart={vi.fn()} initial={at('night')} renderField={(fl) => (fl.key === 'side' ? <i>mine</i> : undefined)} />);
    expect(screen.getByText('mine')).toBeTruthy();
  });
});
