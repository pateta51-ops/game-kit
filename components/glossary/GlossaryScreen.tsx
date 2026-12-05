import { useId, useLayoutEffect, useRef, useState } from 'react';
import { useGlossary, type OnCard } from './context.ts';
import { EntryBody, type RenderExtra } from './LookupHost.tsx';
import type { CardName } from './GlossaryText.tsx';
import type { GlossaryEntry } from './match.ts';

interface GlossaryScreenProps {
  kinds: readonly { id: string; title: string }[];
  initial?: string | undefined;
  className?: string;
  speed?: number;
  once?: boolean;
  cards?: readonly CardName[];
  onCard?: OnCard;
  renderExtra?: RenderExtra | undefined;
  words?: Partial<typeof WORDS>;
}

const WORDS = {
  search: 'Search the glossary',
  hint: 'Search terms, aliases, and definitions.',
  other: 'Other',
  none: 'No matching terms.',
  count: (shown: number, total: number) => `${String(shown)} of ${String(total)} entries`,
  back: 'Back',
};

export function GlossaryScreen(props: GlossaryScreenProps) {
  return <EntryList key={props.initial} {...props} />;
}

type Visit = { id: string | undefined; query: string };

function EntryList({ kinds, initial, className, speed = 0, once, cards, onCard, renderExtra, words }: GlossaryScreenProps) {
  const { index, renderIcon } = useGlossary();
  const [{ visit, trail }, setPage] = useState<{ visit: Visit; trail: Visit[] }>({ visit: { id: initial, query: '' }, trail: [] });
  const uid = useId();
  const active = useRef<HTMLButtonElement>(null);
  const { search, hint, other, none, count, back } = { ...WORDS, ...words };

  useLayoutEffect(() => {
    const el = active.current;
    if (!el) return;
    const smooth = speed > 0 && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.focus({ preventScroll: true });
    el.scrollIntoView?.({ block: 'start', behavior: smooth ? 'smooth' : 'instant' });
  }, [visit.id, speed]);

  const terms = visit.query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const groups = new Map<string | undefined, { title: string; entries: GlossaryEntry[] }>(
    kinds.map(({ id, title }) => [id, { title, entries: [] }]),
  );
  let shown = 0;
  for (const entry of index.entries.values()) {
    if (terms.length > 0) {
      const text = [entry.term, ...(entry.aliases ?? []), ...(entry.searchAliases ?? []), entry.summary, entry.body].join(' ').toLowerCase();
      if (!terms.every((term) => text.includes(term))) continue;
    }
    const group = groups.get(entry.kind) ?? { title: entry.kind ?? other, entries: [] };
    group.entries.push(entry);
    groups.set(entry.kind, group);
    shown += 1;
  }
  const otherGroup = groups.get(undefined);
  if (otherGroup) {
    groups.delete(undefined);
    groups.set(undefined, otherGroup);
  }
  const toggle = (id: string): void => {
    setPage({ visit: { id: visit.id === id ? undefined : id, query: visit.query }, trail: [] });
  };
  const follow = (id: string): void => {
    if (id !== visit.id && index.entries.has(id)) {
      setPage({ visit: { id, query: '' }, trail: [...trail, visit] });
    }
  };
  const goBack = (): void => {
    const previous = trail.at(-1);
    if (previous) setPage({ visit: previous, trail: trail.slice(0, -1) });
    else if (visit.id !== undefined) {
      active.current?.focus();
      toggle(visit.id);
    }
  };

  return (
    <div className={className ? `kit-glo-screen ${className}` : 'kit-glo-screen'} onKeyDown={(event) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (trail.length === 0 && !active.current?.parentElement?.contains(event.target as Node)) return;
      event.preventDefault();
      goBack();
    }}>
      <div className="kit-glo-screen-search">
        <label htmlFor={`${uid}-search`}>{search}</label>
        <input
          type="search"
          id={`${uid}-search`}
          aria-describedby={`${uid}-hint`}
          value={visit.query}
          onChange={(event) => { setPage({ visit: { ...visit, query: event.currentTarget.value }, trail }); }}
        />
        <p id={`${uid}-hint`}>{hint}</p>
        <p role="status">{shown === 0 ? none : count(shown, index.entries.size)}</p>
      </div>
      {[...groups].map(([kind, { title, entries }], i) => entries.length > 0 && (
        <section key={kind === undefined ? 'other' : `kind-${kind}`} aria-labelledby={`${uid}-kind-${String(i)}`} className="kit-glo-screen-group">
          <h2 id={`${uid}-kind-${String(i)}`}>{title}</h2>
          <ul className="kit-glo-screen-list">
            {entries.map((entry) => {
              const { id, term, icon } = entry;
              const expanded = visit.id === id;
              const bodyId = `${uid}-entry-${id}`;
              return (
                <li key={id} className="kit-glo-screen-entry">
                  <button
                    ref={expanded ? active : undefined}
                    type="button"
                    className="kit-glo-screen-toggle"
                    aria-expanded={expanded}
                    aria-controls={bodyId}
                    onClick={() => { toggle(id); }}
                  >
                    {icon !== undefined && renderIcon && <span aria-hidden="true" className="kit-glo-screen-icon">{renderIcon(icon, entry)}</span>}
                    {term}
                  </button>
                  <div id={bodyId} className="kit-glo-screen-body" hidden={!expanded}>
                    {expanded && (
                      <>
                        {trail.length > 0 && <button type="button" className="kit-glo-screen-back" onClick={goBack}>{back}</button>}
                        <EntryBody
                          id={id}
                          onTerm={follow}
                          hideRules
                          renderExtra={renderExtra}
                          {...(once === undefined ? {} : { once })}
                          {...(cards === undefined ? {} : { cards })}
                          {...(onCard === undefined ? {} : { onCard })}
                        />
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
