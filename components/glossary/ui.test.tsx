import { act, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode, useState, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useLookup, type GlossaryEntry } from './index.ts';
import { GlossaryLink, GlossaryOnce, GlossaryProvider, GlossaryText, HOLD_MS, LookupHost } from './ui.ts';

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
    expect(pop).not.toHaveAttribute('data-side');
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

  it.each([false, true])('K858 appends a focusable term link in the lookup (phone: %s)', (phone) => {
    render(app('stun', { phone, slideMs: 0, renderExtra: (entry: GlossaryEntry) => (
      entry.id === 'stun' ? <GlossaryLink id="energy">Related fuel</GlossaryLink> : null
    ) }));
    fireEvent.click(screen.getByTestId('glossary-link'));
    const lookup = screen.getByTestId('lookup');
    if (phone) expect(lookup).toHaveClass('kit-glo-sheet');
    else expect(lookup).toHaveClass('kit-glo-pop');
    const link = screen.getByRole('link', { name: 'Related fuel' });
    expect(screen.getByTestId('lookup-body').lastElementChild).toBe(link);
    expect(link.tabIndex).toBe(0);
    link.focus();
    expect(link).toHaveFocus();
    fireEvent.keyDown(link, { key: 'Enter' });
    expect(screen.getByTestId('lookup')).toBe(lookup);
    expect(screen.getByTestId('lookup-term')).toHaveTextContent('energy');
    expect(screen.queryByRole('link', { name: 'Related fuel' })).toBeNull();
    fireEvent.click(screen.getByTestId('lookup-back'));
    expect(screen.getByRole('link', { name: 'Related fuel' })).toBeInTheDocument();
  });

  it.each([false, true])('K858 null leaves the default lookup body byte-identical (phone: %s)', (phone) => {
    const renderExtra = vi.fn((_entry: GlossaryEntry) => null);
    const { rerender } = render(app('energy', { phone }));
    fireEvent.click(screen.getByTestId('glossary-link'));
    const expected = '<p class="kit-glo-summary" data-testid="lookup-summary">Fuel.</p>';
    expect(screen.getByTestId('lookup-body').innerHTML).toBe(expected);
    rerender(app('energy', { phone, renderExtra }));
    expect(renderExtra).toHaveBeenLastCalledWith(E[2]);
    expect(screen.getByTestId('lookup-body').innerHTML).toBe(expected);
  });

  it.each([
    {
      name: 'after placing the popover',
      anchor: new DOMRect(400, 300, 50, 20),
      avoid: { left: 455, top: 250, right: 700, bottom: 325 },
      size: { width: 200, height: 100 },
      rect: { left: 325, top: 332, right: 525, bottom: 432 },
    },
    {
      name: 'when the blocked right side shares the chosen left coordinate',
      anchor: new DOMRect(-40, 350, 40, 20),
      avoid: { left: 100, top: 250, right: 300, bottom: 350 },
      size: { width: 300, height: 200 },
      rect: { left: 12, top: 382, right: 312, bottom: 582 },
    },
  ])('K857 reports the final side and viewport rect $name', ({ anchor, avoid, size, rect }) => {
    const onPlaced = vi.fn();
    vi.stubGlobal('innerWidth', 1000);
    vi.stubGlobal('innerHeight', 800);
    const measure = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (!this.classList.contains('kit-glo-pop')) return anchor;
      return new DOMRect(parseFloat(this.style.left) || 0, parseFloat(this.style.top) || 0, size.width, size.height);
    });
    try {
      render(app('stun', { prefer: ['right', 'below'], avoid: () => [avoid], onPlaced }));
      fireEvent.click(screen.getByTestId('glossary-link'));
      const pop = screen.getByTestId('lookup');
      expect(pop).toHaveStyle({ left: `${String(rect.left)}px`, top: `${String(rect.top)}px` });
      expect(pop).toHaveAttribute('data-side', 'below');
      expect(onPlaced).toHaveBeenCalledExactlyOnceWith({ side: 'below', rect });
    } finally {
      measure.mockRestore();
      vi.unstubAllGlobals();
    }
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

const cards = [{ name: 'Sample', id: 'short' }, { name: 'Sample B', id: 'long' }];

it('K843 links the longest card name first and opens the card at the pressed link', () => {
  const onCard = vi.fn();
  const table = vi.fn();
  render(
    <GlossaryProvider entries={E} onCard={onCard}>
      <div onPointerDown={table} onClick={table} onKeyDown={table}><GlossaryText text="Sample B, Sample" cards={cards} /></div>
    </GlossaryProvider>,
  );
  const links = screen.getAllByRole('link');
  expect(links.map((link) => [link.textContent, link.dataset['cardLink'], link.tabIndex])).toEqual([
    ['Sample B', 'long', 0], ['Sample', 'short', 0],
  ]);
  const [long, short] = links;
  vi.spyOn(long!, 'getBoundingClientRect').mockReturnValue(new DOMRect(1, 2, 3, 4));
  vi.spyOn(short!, 'getBoundingClientRect').mockReturnValue(new DOMRect(5, 6, 7, 8));
  fireEvent.pointerDown(long!);
  fireEvent.click(long!);
  fireEvent.keyDown(short!, { key: 'Enter' });
  fireEvent.keyDown(short!, { key: ' ' });
  expect(table).not.toHaveBeenCalled();
  const anchor = { left: 5, top: 6, right: 12, bottom: 14 };
  expect(onCard.mock.calls.every((c) => c[2] instanceof HTMLElement && c[2].dataset['cardLink'] === c[0])).toBe(true);
  expect(onCard.mock.calls.map((c): unknown[] => c.slice(0, 2))).toEqual([['long', { left: 1, top: 2, right: 4, bottom: 6 }], ['short', anchor], ['short', anchor]]);
});

it('K843 cards win inside glossary terms, while once, mode, onTerm and icons still apply to the rest of the line', () => {
  const onCard = vi.fn();
  const providerCard = vi.fn();
  const onTerm = vi.fn();
  const entries = [...E, { id: 'range', term: 'Sample B range', summary: 'A range.' }];
  const { container } = render(
    <GlossaryProvider entries={entries} onCard={providerCard} renderIcon={(code) => <i>{code}</i>}>
      <GlossaryText text="stun Sample B range, Sample B, stunned {energy}" cards={cards} onCard={onCard} once mode="hold" onTerm={onTerm} />
    </GlossaryProvider>,
  );
  expect(container.textContent).toBe('stun Sample B range, Sample B, stunned energy');
  const cardLinks = screen.getAllByRole('link', { name: 'Sample B' });
  expect(cardLinks).toHaveLength(2);
  fireEvent.click(cardLinks[0]!);
  expect(onCard).toHaveBeenCalledTimes(1);
  expect(providerCard).not.toHaveBeenCalled();
  const terms = screen.getAllByTestId('glossary-link');
  expect(terms.map((link) => link.dataset['glossary'])).toEqual(['stun', 'energy']);
  expect(terms[1]!.querySelector('i')).toHaveTextContent('energy');
  fireEvent.contextMenu(terms[0]!);
  expect(onTerm).toHaveBeenCalledWith('stun', terms[0]);
});

it('K843 renders a named card as plain text without an opener even when its name is a glossary term', () => {
  const { container } = render(
    <GlossaryProvider entries={E}><GlossaryText text="stun" cards={[{ name: 'stun', id: 'a' }]} /></GlossaryProvider>,
  );
  expect(container.innerHTML).toBe('stun');
});

it('K843 pins the existing markup when cards are omitted', () => {
  const { container } = render(<GlossaryProvider entries={E}><GlossaryText text="A stun &amp; {energy}." /></GlossaryProvider>);
  expect(container.innerHTML).toBe('A <span class="kit-glo-link" role="link" tabindex="0" data-glossary="stun" data-testid="glossary-link" title="Stops an enemy.">stun</span> &amp; <span class="kit-glo-link" role="link" tabindex="0" data-glossary="energy" data-testid="glossary-link" title="Fuel."><span class="kit-glo-icon">energy</span></span>.');
});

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

it('K843 links whole words only, never inside icon markup, and same-name cards in order', () => {
  const twins = [{ name: 'Aid', id: 'a' }, { name: 'Guard', id: 'g1' }, { name: 'Guard', id: 'g2' }, { name: 'energy', id: 'e' }];
  render(
    <GlossaryProvider entries={E} onCard={() => {}}>
      <GlossaryText text="Raid, Aid. Guard blocks Guard {energy} [[energy]]" cards={twins} />
    </GlossaryProvider>,
  );
  expect([...document.querySelectorAll<HTMLElement>('[data-card-link]')].map((link) => [link.textContent, link.dataset['cardLink']])).toEqual([['Aid', 'a'], ['Guard', 'g1'], ['Guard', 'g2']]);
});
