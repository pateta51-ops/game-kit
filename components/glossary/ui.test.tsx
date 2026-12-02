import { act, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode, useState, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useLookup, type GlossaryEntry } from './index.ts';
import { GlossaryOnce, GlossaryProvider, GlossaryText, HOLD_MS, LookupHost } from './ui.ts';

const E: GlossaryEntry[] = [
  { id: 'stun', term: 'stun', kind: 'term', summary: 'Stops an enemy.', body: 'One.\n\nTwo.', rules: ['R-1', 'R-2'], see: ['enemy'] },
  { id: 'enemy', term: 'enemy', summary: 'A foe you can stun.' },
  { id: 'energy', term: 'energy', icon: 'energy', summary: 'Fuel.' },
];

const app = (text: string, host: Partial<Parameters<typeof LookupHost>[0]> = {}, extra?: ReactNode) => (
  <GlossaryProvider entries={E} renderIcon={(code, e) => <img alt={e?.term ?? code} data-code={code} />}>
    <p data-testid="text">
      <GlossaryText text={text} />
    </p>
    {extra}
    <LookupHost phone={false} kindTitle={(k) => `Kind ${k}`} ruleHref={(r) => `#rules/${r}`} glossaryHref={(id) => `#glossary/${id}`} {...host} />
  </GlossaryProvider>
);

afterEach(() => {
  act(() => {
    useLookup.getState().close();
  });
  vi.useRealTimers();
});

describe('GlossaryText and LookupHost', () => {
  it('links terms and icons; a press opens the popover, a link inside follows, Back returns, Escape closes', () => {
    render(app('Stun it for {energy}, [[nope]].'));
    expect(screen.getByTestId('text').textContent).toBe('Stun it for , .');
    expect(screen.getAllByTestId('glossary-link').map((l) => l.dataset['glossary'])).toEqual(['stun', 'energy']);
    expect(screen.getByAltText('energy')).toHaveAttribute('data-code', 'energy');
    fireEvent.click(screen.getAllByTestId('glossary-link')[0]!);
    const pop = screen.getByTestId('lookup');
    expect(pop).toHaveAttribute('role', 'dialog');
    expect(pop.getAttribute('aria-labelledby')).toBe(screen.getByTestId('lookup-term').id);
    expect(screen.getByTestId('lookup-term').textContent).toBe('stun');
    expect(screen.getByText('Kind term')).toBeInTheDocument();
    expect(screen.getByText('R-2')).toHaveAttribute('href', '#rules/R-2');
    expect(screen.getByTestId('lookup-glossary')).toHaveAttribute('href', '#glossary/stun');
    expect(screen.getByText('Two.')).toBeInTheDocument();
    const inside = screen.getAllByTestId('glossary-link').filter((l) => pop.contains(l) && l.dataset['glossary'] === 'enemy');
    fireEvent.click(inside[0]!);
    expect(screen.getByTestId('lookup-term').textContent).toBe('enemy');
    fireEvent.click(screen.getByTestId('lookup-back'));
    expect(screen.getByTestId('lookup-term').textContent).toBe('stun');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('lookup')).toBeNull();
  });

  it('hideRules leaves rule ids out; frame wraps the popover content with icon and name', () => {
    render(app('energy stun', { hideRules: true, frame: ({ icon, name, children, kind, entry }) => <div data-testid="frame" data-name={name} data-kind={String(kind)} data-entry={entry.term}>{icon}{children}</div> }));
    fireEvent.click(screen.getAllByTestId('glossary-link')[0]!);
    expect(screen.getByTestId('frame')).toHaveAttribute('data-name', 'energy');
    expect(screen.getByTestId('frame')).toHaveAttribute('data-entry', 'energy');
    expect(screen.getByTestId('frame').getAttribute('data-kind')).toBeTruthy();
    expect(screen.getByTestId('frame').querySelector('img')).toHaveAttribute('data-code', 'energy');
    expect(screen.getByTestId('lookup-close')).toBeInTheDocument();
    act(() => { useLookup.getState().close(); });
    fireEvent.click(screen.getAllByTestId('glossary-link')[1]!);
    expect(screen.getByTestId('lookup-summary').textContent).toBe('Stops an enemy.');
    expect(screen.queryByText('R-1')).toBeNull();
    expect(screen.queryByText(/Rules/)).toBeNull();
  });

  it('on the phone sheet hideRules holds and a frame is ignored', () => {
    render(app('stun', { phone: true, hideRules: true, frame: ({ children }) => <div data-testid="frame">{children}</div> }));
    fireEvent.click(screen.getByTestId('glossary-link'));
    expect(screen.getByTestId('lookup-body')).toBeInTheDocument();
    expect(screen.queryByTestId('frame')).toBeNull();
    expect(screen.queryByText('R-1')).toBeNull();
  });

  it('a press outside closes; words are the game\'s; rules are plain text without routes', () => {
    render(app('stun', { words: { back: 'B', close: 'Shut', glossary: 'G', rule: 'Rl', rules: 'Rls', seeAlso: 'Also' }, ruleHref: undefined, glossaryHref: undefined }));
    fireEvent.click(screen.getByTestId('glossary-link'));
    expect(screen.getByTestId('lookup-close').textContent).toBe('Shut');
    expect(screen.queryByTestId('lookup-glossary')).toBeNull();
    expect(screen.getByText('R-1').tagName).toBe('SPAN');
    expect(screen.getByText(/Rls/)).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('lookup-scrim'));
    expect(screen.queryByTestId('lookup')).toBeNull();
  });

  it('on a phone the lookup is phone-mode\'s sheet', () => {
    render(app('stun', { phone: true, slideMs: 0 }));
    fireEvent.click(screen.getByTestId('glossary-link'));
    expect(screen.getByTestId('lookup')).toHaveClass('kit-pm-sheet', 'kit-glo-sheet');
    expect(screen.getByTestId('lookup-term').textContent).toBe('stun');
    fireEvent.click(within('lookup-body', 'enemy'));
    expect(screen.getByTestId('lookup-term').textContent).toBe('enemy');
    fireEvent.click(screen.getByTestId('lookup-scrim'));
    expect(screen.queryByTestId('lookup')).toBeNull();
  });

  it('hold links inside a control: a click presses the control, right-click or a long press opens the entry', () => {
    vi.useFakeTimers();
    const pressed = vi.fn();
    render(
      <GlossaryProvider entries={E}>
        <button type="button" onClick={pressed}>
          <GlossaryText text="stun" mode="hold" />
        </button>
        <LookupHost phone={false} />
      </GlossaryProvider>,
    );
    const link = screen.getByTestId('glossary-link');
    fireEvent.click(link);
    expect(pressed).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('lookup')).toBeNull();
    fireEvent.contextMenu(link);
    expect(screen.getByTestId('lookup-term').textContent).toBe('stun');
    act(() => {
      useLookup.getState().close();
    });
    fireEvent.pointerDown(link, { pointerType: 'touch' });
    act(() => {
      vi.advanceTimersByTime(HOLD_MS);
    });
    fireEvent.click(link);
    expect(pressed).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('lookup-term').textContent).toBe('stun');
  });

  it('K389: a link inside a control is hold by default, outside it stays click', () => {
    const pressed = vi.fn();
    render(
      <GlossaryProvider entries={E}>
        <button type="button" onClick={pressed}><GlossaryText text="stun" /></button>
        <p><GlossaryText text="enemy" /></p>
        <LookupHost phone={false} />
      </GlossaryProvider>,
    );
    const [inBtn, outside] = screen.getAllByTestId('glossary-link');
    fireEvent.click(inBtn!);
    expect(pressed).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('lookup')).toBeNull();
    fireEvent.click(outside!);
    expect(screen.getByTestId('lookup-term').textContent).toBe('enemy');
  });

  it('K389: the lookup closes on hashchange, popstate and a changed closeOn', () => {
    const { rerender } = render(app('stun', { closeOn: 'a' }));
    for (const ev of ['hashchange', 'popstate']) {
      fireEvent.click(screen.getByTestId('glossary-link'));
      expect(screen.getByTestId('lookup')).toBeInTheDocument();
      act(() => { window.dispatchEvent(new Event(ev)); });
      expect(screen.queryByTestId('lookup')).toBeNull();
    }
    fireEvent.click(screen.getByTestId('glossary-link'));
    rerender(app('stun', { closeOn: 'b' }));
    expect(screen.queryByTestId('lookup')).toBeNull();
  });

  it('K389: hold inside a control under auto: long press opens and the click does not press; right-click opens; slide-off does not swallow the next click', () => {
    vi.useFakeTimers();
    const pressed = vi.fn();
    render(
      <GlossaryProvider entries={E}>
        <button type="button" onClick={pressed}><GlossaryText text="stun" /></button>
        <LookupHost phone={false} />
      </GlossaryProvider>,
    );
    const link = screen.getByTestId('glossary-link');
    expect(link).toHaveClass('kit-glo-link--hold');
    fireEvent.contextMenu(link);
    expect(screen.getByTestId('lookup-term').textContent).toBe('stun');
    act(() => { useLookup.getState().close(); });
    fireEvent.pointerDown(link, { pointerType: 'touch' });
    act(() => { vi.advanceTimersByTime(HOLD_MS); });
    expect(screen.getByTestId('lookup-term').textContent).toBe('stun');
    fireEvent.pointerUp(link, { pointerType: 'touch' });
    fireEvent.click(link);
    expect(pressed).toHaveBeenCalledTimes(0);
    act(() => { useLookup.getState().close(); });
    fireEvent.pointerDown(link, { pointerType: 'touch' });
    act(() => { vi.advanceTimersByTime(HOLD_MS); });
    fireEvent.pointerCancel(link, { pointerType: 'touch' });
    act(() => { useLookup.getState().close(); });
    fireEvent.click(link);
    expect(pressed).toHaveBeenCalledTimes(1);
  });

  it('K389: popstate and hashchange listeners are removed on unmount', () => {
    const off = vi.spyOn(window, 'removeEventListener');
    const { unmount } = render(app('stun'));
    unmount();
    expect(off.mock.calls.map((c) => c[0])).toEqual(expect.arrayContaining(['popstate', 'hashchange']));
    off.mockRestore();
  });

  it('without a provider nothing is linked', () => {
    render(<GlossaryText text="stun" />);
    expect(screen.queryByTestId('glossary-link')).toBeNull();
  });
});

function within(testId: string, glossary: string): HTMLElement {
  const box = screen.getByTestId(testId);
  return [...box.querySelectorAll<HTMLElement>('[data-glossary]')].find((l) => l.dataset['glossary'] === glossary)!;
}

it('keeps all default links but links only the first word form with once', () => {
  render(
    <GlossaryProvider entries={E}>
      <p data-testid="default"><GlossaryText text="Stun stunned stuns" /></p>
      <p data-testid="once"><GlossaryText once text="Stun stunned stuns" /></p>
    </GlossaryProvider>,
  );
  expect(screen.getByTestId('default').querySelectorAll('[data-glossary]')).toHaveLength(3);
  const once = screen.getByTestId('once');
  expect(once.querySelectorAll('[data-glossary]')).toHaveLength(1);
  expect(once.textContent).toBe('Stun stunned stuns');
});

function Line({ children }: { children: ReactNode }) {
  const [updated, setUpdated] = useState(false);
  return <div onClick={() => setUpdated(true)}>{children}{updated && ' updated'}</div>;
}

it('shares first occurrences across lines and stays stable in StrictMode and on re-render', () => {
  const block = (lines: string[]) => (
    <StrictMode>
      <GlossaryProvider entries={E}>
        <GlossaryOnce lines={lines} renderLine={(content) => <Line>{content}</Line>} />
      </GlossaryProvider>
    </StrictMode>
  );
  const { rerender } = render(block(['Stun', 'enemy', 'stunned']));
  const links = () => screen.getAllByTestId('glossary-link').map((link) => link.textContent);
  expect(links()).toEqual(['Stun', 'enemy']);
  fireEvent.click(screen.getByText('stunned'));
  expect(screen.getByText('stunned updated')).toBeInTheDocument();
  expect(links()).toEqual(['Stun', 'enemy']);
  rerender(block(['Stun', 'enemy', 'stunned']));
  expect(links()).toEqual(['Stun', 'enemy']);
  rerender(block(['energy', 'enemy', 'stunned']));
  expect(links()).toEqual(['energy', 'enemy', 'stunned']);
});

it('K822 EntryBody and LookupHost once link each entry only at its first occurrence in the summary and body', () => {
  const R: GlossaryEntry[] = [
    { id: 'stun', term: 'stun', summary: 'Stun an enemy; a stunned enemy waits.', body: 'Stun it again.\n\nThe enemy stays.' },
    { id: 'enemy', term: 'enemy', summary: 'A foe.' },
  ];
  const count = (once?: boolean) => {
    const { container, unmount } = render(
      <GlossaryProvider entries={R}>
        <p><GlossaryText text="stun" /></p>
        <LookupHost {...(once === undefined ? {} : { once })} />
      </GlossaryProvider>,
    );
    fireEvent.click(screen.getAllByTestId('glossary-link')[0]!);
    const n = [...container.ownerDocument.querySelectorAll('.kit-glo-summary [data-glossary], .kit-glo-para [data-glossary]')].map((l) => (l as HTMLElement).dataset['glossary']);
    act(() => { useLookup.getState().close(); });
    unmount();
    return n;
  };
  expect(count()).toEqual(['stun', 'enemy', 'stun', 'enemy', 'stun', 'enemy']);
  // K824: with once the entry's own term is not linked in its own lookup.
  expect(count(true)).toEqual(['enemy']);
});
