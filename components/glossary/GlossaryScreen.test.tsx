import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { EntryBody, GlossaryLink, GlossaryProvider, GlossaryScreen, useLookup } from './ui.ts';
import type { GlossaryEntry } from './index.ts';

const entries: GlossaryEntry[] = [
  { id: 'marker', term: 'Marker', kind: 'piece', icon: 'mark', summary: 'A wooden counter.' },
  { id: 'reserve', term: 'Reserve', kind: 'place', aliases: ['Supply'], searchAliases: ['Stockpile'], summary: 'Stores each Marker.', body: 'Set the Sample Tile beside it.\n\nKeep it visible.', rules: ['EX-1'] },
  { id: 'tray', term: 'Tray', kind: 'place', summary: 'Holds a set.' },
  { id: 'round', term: 'Round', summary: 'A cycle.' },
];
const kinds = [{ id: 'place', title: 'Places' }, { id: 'piece', title: 'Pieces' }];
const cards = [{ name: 'Sample Tile', id: 'sample' }];
const toggle = (name: string) => screen.getByRole('button', { name });

const page = (props: Partial<Parameters<typeof GlossaryScreen>[0]> = {}) => (
  <GlossaryProvider entries={entries} renderIcon={(code) => <span data-code={code}>●</span>}>
    <GlossaryScreen kinds={kinds} speed={0} {...props} />
  </GlossaryProvider>
);

it('K845 groups entries by the supplied kind order and keeps entry order within groups', () => {
  render(page());
  expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual(['Places', 'Pieces', 'Other']);
  expect(within(screen.getByRole('region', { name: 'Places' })).getAllByRole('button').map((button) => button.textContent)).toEqual(['Reserve', 'Tray']);
  expect(toggle('Marker').querySelector('[data-code="mark"]')).toBeInTheDocument();
  expect(toggle('Tray')).toHaveAttribute('aria-expanded', 'false');
});

it('K845 puts Other after unlisted named kinds', () => {
  render(
    <GlossaryProvider entries={[
      ...entries,
      { id: 'phase', term: 'Phase', kind: 'phase', summary: '' },
      { id: 'token', term: 'Token', kind: 'icon', summary: '' },
    ]}>
      <GlossaryScreen kinds={kinds} />
    </GlossaryProvider>,
  );
  expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual(['Places', 'Pieces', 'phase', 'icon', 'Other']);
});

it('K845 search narrows by term, aliases and definition words, reports no results, and clears', () => {
  render(page());
  const search = screen.getByRole('searchbox', { name: 'Search the glossary' });
  for (const query of [' RES ', 'supply', 'Stockpile', 'tile stores']) {
    fireEvent.change(search, { target: { value: query } });
    expect(screen.getAllByRole('button')).toEqual([toggle('Reserve')]);
    expect(screen.getByRole('status')).toHaveTextContent('1 of 4');
  }
  fireEvent.change(search, { target: { value: 'absent' } });
  expect(screen.queryByRole('button')).toBeNull();
  expect(screen.getByRole('status')).toHaveTextContent('No matching terms');
  fireEvent.change(search, { target: { value: '' } });
  expect(screen.getAllByRole('button')).toHaveLength(4);
});

it('K845 opens in place, follows glossary links, and goes back to the previous entry and search', () => {
  render(page());
  const search = screen.getByRole('searchbox');
  fireEvent.change(search, { target: { value: 'reserve' } });
  fireEvent.click(toggle('Reserve'));
  expect(toggle('Reserve')).toHaveAttribute('aria-expanded', 'true');
  expect(screen.queryByText('EX-1')).toBeNull();
  fireEvent.click(screen.getByRole('link', { name: 'Marker' }));
  expect(search).toHaveValue('');
  expect(toggle('Marker')).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByText('A wooden counter.')).toBeVisible();
  expect(useLookup.getState().trail).toEqual([]);
  fireEvent.click(toggle('Back'));
  expect(search).toHaveValue('reserve');
  expect(toggle('Reserve')).toHaveAttribute('aria-expanded', 'true');
  fireEvent.click(toggle('Reserve'));
  expect(screen.queryByRole('link', { name: 'Marker' })).toBeNull();
});

it('K845 opens and focuses the requested entry when the route changes', () => {
  const { rerender } = render(page({ initial: 'reserve' }));
  expect(toggle('Reserve')).toHaveAttribute('aria-expanded', 'true');
  expect(toggle('Reserve')).toHaveFocus();
  rerender(page({ initial: 'marker' }));
  expect(toggle('Marker')).toHaveAttribute('aria-expanded', 'true');
  expect(toggle('Marker')).toHaveFocus();
  rerender(page({ initial: 'unknown' }));
  expect(screen.queryAllByRole('button', { expanded: true })).toHaveLength(0);
});

it('K845 puts focus on the destination of a keyboard link and restores focus on Escape', () => {
  render(page({ initial: 'reserve' }));
  const marker = screen.getByRole('link', { name: 'Marker' });
  marker.focus();
  fireEvent.keyDown(marker, { key: 'Enter' });
  expect(toggle('Marker')).toHaveFocus();
  fireEvent.keyDown(toggle('Marker'), { key: 'Escape' });
  expect(toggle('Reserve')).toHaveFocus();
  fireEvent.keyDown(toggle('Reserve'), { key: 'Escape' });
  expect(toggle('Reserve')).toHaveFocus();
  expect(toggle('Reserve')).toHaveAttribute('aria-expanded', 'false');
});

it.each(['Tray', 'search'])('K845 goes back on Escape from %s', (target) => {
  render(page());
  const search = screen.getByRole('searchbox');
  fireEvent.change(search, { target: { value: 'Supply' } });
  fireEvent.click(toggle('Reserve'));
  fireEvent.click(screen.getByRole('link', { name: 'Marker' }));
  const control = target === 'search' ? search : toggle(target);
  control.focus();
  fireEvent.keyDown(control, { key: 'Escape' });
  expect(search).toHaveValue('Supply');
  expect(toggle('Reserve')).toHaveAttribute('aria-expanded', 'true');
  expect(toggle('Reserve')).toHaveFocus();
});

it('K845 sends card links to the card opener and keeps glossary links with once enabled', () => {
  const onCard = vi.fn();
  render(page({ initial: 'reserve', cards, onCard, once: true }));
  const link = screen.getByRole('link', { name: 'Sample Tile' });
  fireEvent.click(link);
  expect(onCard).toHaveBeenCalledWith('sample', { left: 0, right: 0, top: 0, bottom: 0 }, link);
  expect(screen.getByRole('link', { name: 'Marker' })).toBeVisible();
  expect(toggle('Reserve')).toHaveAttribute('aria-expanded', 'true');
});

it('K845 pins the EntryBody markup with the card option omitted', () => {
  const { container } = render(
    <GlossaryProvider entries={entries}><EntryBody id="reserve" hideRules /></GlossaryProvider>,
  );
  expect(container.innerHTML).toBe('<p class="kit-glo-summary" data-testid="lookup-summary">Stores each <span class="kit-glo-link" role="link" tabindex="0" data-glossary="marker" data-testid="glossary-link" title="A wooden counter.">Marker</span>.</p><p class="kit-glo-para">Set the Sample Tile beside it.</p><p class="kit-glo-para">Keep it visible.</p>');
});

it('K858 appends a term link that follows within the standalone glossary and supports Back', () => {
  render(page({ renderExtra: (entry: GlossaryEntry) => (
    entry.id === 'reserve' ? <GlossaryLink id="marker">Related marker</GlossaryLink> : null
  ) }));
  const search = screen.getByRole('searchbox');
  fireEvent.change(search, { target: { value: 'reserve' } });
  fireEvent.click(toggle('Reserve'));
  const link = screen.getByRole('link', { name: 'Related marker' });
  const row = toggle('Reserve').closest('li');
  expect(row?.querySelector('.kit-glo-screen-body')?.lastElementChild).toBe(link);
  expect(link.previousElementSibling).toHaveTextContent('Keep it visible.');
  fireEvent.keyDown(link, { key: 'Enter' });
  expect(search).toHaveValue('');
  expect(toggle('Marker')).toHaveAttribute('aria-expanded', 'true');
  expect(toggle('Reserve')).toHaveAttribute('aria-expanded', 'false');
  expect(useLookup.getState().trail).toEqual([]);
  fireEvent.click(toggle('Back'));
  expect(search).toHaveValue('reserve');
  expect(toggle('Reserve')).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByRole('link', { name: 'Related marker' })).toBeVisible();
});
