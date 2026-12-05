// A text the game shows, with every glossary term and icon code in it a link (lifted from warps
// src/ui/glossary/GlossaryText.tsx; the game's store, icon renderer and text rewrites are props). The entries come in
// through <GlossaryProvider>. Two ways a link answers:
//   'click'  a press opens the entry (text that is not itself a control);
//   'hold'   inside a control a press already answers: a press still does what the control does, and the entry opens on a
//            right-click or a long press, so a lookup never answers a decision by accident.
import { Fragment, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type HTMLAttributes, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { buildIndex, firstTermOccurrences, matchText, type GlossaryEntry, type Segment } from './match.ts';
import { EntryTermContext, GlossaryContext, useGlossary, type Ctx, type OnCard, type OnTerm, type RenderIcon } from './context.ts';
import { anchorOf, openEntry } from './lookupStore.ts';
import './glossary.css';

export type { OnTerm } from './context.ts';
export type LinkMode = 'click' | 'hold' | 'auto';
export const CONTROL = 'button, [role=button], label, [data-glossary-hold]';

export const HOLD_MS = 500;

export function GlossaryProvider({
  entries,
  icon,
  renderIcon,
  onCard,
  children,
}: {
  entries: readonly GlossaryEntry[];
  /** The game's icon markup (default `{code}` and `[[code]]`). */
  icon?: RegExp;
  renderIcon?: RenderIcon;
  onCard?: OnCard;
  children: ReactNode;
}) {
  const value = useMemo<Ctx>(
    () => ({ index: buildIndex(entries, icon === undefined ? {} : { icon }), ...(renderIcon === undefined ? {} : { renderIcon }), ...(onCard === undefined ? {} : { onCard }) }),
    [entries, icon, renderIcon, onCard],
  );
  return <GlossaryContext.Provider value={value}>{children}</GlossaryContext.Provider>;
}

function linkProps(open: (el: Element) => void): HTMLAttributes<HTMLSpanElement> {
  const press = (event: MouseEvent<HTMLSpanElement> | KeyboardEvent<HTMLSpanElement>): void => {
    event.preventDefault();
    event.stopPropagation();
    open(event.currentTarget);
  };
  return {
    role: 'link',
    tabIndex: 0,
    onClick: press,
    onPointerDown: (event) => event.stopPropagation(),
    onKeyDown: (event) => { if (event.key === 'Enter' || event.key === ' ') press(event); },
  };
}

export function GlossaryLink({ id, children, onTerm: customOnTerm, mode = 'auto' }: { id: string; children: ReactNode; onTerm?: OnTerm; mode?: LinkMode }) {
  const entryOnTerm = useContext(EntryTermContext);
  const onTerm = customOnTerm ?? entryOnTerm ?? openEntry;
  const timer = useRef<number | null>(null);
  const held = useRef(false);
  const [inCtl, setInCtl] = useState(false);
  const el = useRef<HTMLSpanElement | null>(null);
  const reset = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (mode === 'auto') setInCtl(el.current?.parentElement?.closest(CONTROL) != null);
  });
  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
      if (reset.current !== null) window.clearTimeout(reset.current);
    },
    [],
  );
  const summary = useGlossary().index.entries.get(id)?.summary;
  if (mode === 'hold' || (mode === 'auto' && inCtl)) {
    const cancel = (): void => {
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = null;
    };
    const drop = (): void => {
      if (reset.current !== null) window.clearTimeout(reset.current);
      reset.current = null;
      held.current = false;
    };
    return (
      <span
        ref={el}
        className="kit-glo-link kit-glo-link--hold"
        data-glossary={id}
        data-testid="glossary-link"
        title={summary}
        onContextMenu={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onTerm(id, event.currentTarget);
        }}
        onPointerDown={(event) => {
          drop();
          if (event.pointerType === 'mouse') return;
          const el = event.currentTarget;
          cancel();
          timer.current = window.setTimeout(() => {
            held.current = true;
            onTerm(id, el);
          }, HOLD_MS);
        }}
        onPointerUp={() => {
          cancel();
          if (held.current) reset.current = window.setTimeout(drop, 300);
        }}
        onPointerLeave={cancel}
        onPointerCancel={() => {
          cancel();
          drop();
        }}
        onClickCapture={(event) => {
          // the click that ends a long press opened the entry: it does not also press the control
          if (!held.current) return;
          held.current = false;
          event.preventDefault();
          event.stopPropagation();
        }}
      >
        {children}
      </span>
    );
  }
  return (
    <span
      ref={el}
      className="kit-glo-link"
      {...linkProps((el) => onTerm(id, el))}
      data-glossary={id}
      data-testid="glossary-link"
      title={summary}
    >
      {children}
    </span>
  );
}

type TextOptions = { onTerm?: OnTerm; mode?: LinkMode };

export interface CardName { name: string; id: string }

const WORD = /[\p{L}\p{N}]/u;

function cutCards(text: string, cards: readonly CardName[]): (string | CardName)[] {
  const names = cards.filter((card) => card.name !== '').sort((a, b) => b.name.length - a.name.length);
  const parts: (string | CardName)[] = [];
  const used = new Map<string, number>();
  let start = 0;
  let i = 0;
  while (i < text.length) {
    // whole words only, never inside {code} or [[code]]; same-name cards are taken in order (the last repeats)
    const card = WORD.test(text[i - 1] ?? '') || text[i - 1] === '{' || text[i - 1] === '[' ? undefined : names.find(({ name }) => text.startsWith(name, i) && !WORD.test(text[i + name.length] ?? ''));
    if (card === undefined) {
      i += 1;
      continue;
    }
    if (start < i) parts.push(text.slice(start, i));
    const same = names.filter(({ name }) => name === card.name);
    const n = used.get(card.name) ?? 0;
    used.set(card.name, n + 1);
    parts.push(same[Math.min(n, same.length - 1)]!);
    i += card.name.length;
    start = i;
  }
  if (start < text.length) parts.push(text.slice(start));
  return parts;
}

type CardOptions = { cards?: readonly CardName[]; onCard?: OnCard };

function renderCard(card: CardName, openCard: OnCard | undefined, key: number) {
  if (openCard === undefined) return <Fragment key={key}>{card.name}</Fragment>;
  return <span key={key} className="kit-glo-link" {...linkProps((el) => openCard(card.id, anchorOf(el), el))} data-card-link={card.id}>{card.name}</span>;
}

export function GlossaryText({ text, once, cards, onCard, ...options }: TextOptions & CardOptions & { text: string; once?: boolean }) {
  const { index, onCard: providerCard } = useGlossary();
  const openCard = onCard ?? providerCard;
  const parts = cards?.length ? cutCards(text, cards) : [text];
  const rendered = [];
  let seen: ReadonlySet<string> | undefined;
  for (const [i, part] of parts.entries()) {
    if (typeof part === 'string') {
      let segments = matchText(index, part);
      if (once === true) {
        const result = firstTermOccurrences(segments, seen);
        segments = result.segments;
        seen = result.seen;
      }
      rendered.push(<GlossarySegments key={i} {...options} segments={segments} />);
    } else {
      rendered.push(renderCard(part, openCard, i));
    }
  }
  return <>{rendered}</>;
}

export function GlossaryOnce({
  lines,
  renderLine = (content) => <div>{content}</div>,
  skip,
  cards,
  onCard,
  ...options
}: TextOptions & CardOptions & { lines: readonly string[]; renderLine?: (content: ReactNode, index: number) => ReactNode; skip?: readonly string[] }) {
  const { index, onCard: providerCard } = useGlossary();
  const openCard = onCard ?? providerCard;
  let seen: ReadonlySet<string> | undefined = skip === undefined ? undefined : new Set(skip);
  const rendered = [];
  for (const [i, line] of lines.entries()) {
    const parts = cards?.length ? cutCards(line, cards) : undefined;
    const content = [];
    for (const [j, part] of (parts ?? [line]).entries()) {
      if (typeof part !== 'string') {
        content.push(renderCard(part, openCard, j));
        continue;
      }
      const result = firstTermOccurrences(matchText(index, part), seen);
      seen = result.seen;
      content.push(<GlossarySegments key={parts === undefined ? undefined : j} {...options} segments={result.segments} />);
    }
    rendered.push(<Fragment key={i}>{renderLine(parts === undefined ? content[0] : content, i)}</Fragment>);
  }
  return rendered;
}

function GlossarySegments({ segments, onTerm, mode }: TextOptions & { segments: readonly Segment[] }) {
  const { index, renderIcon } = useGlossary();
  return (
    <>
      {segments.map((seg, i) => {
        if (seg.kind === 'text') return <Fragment key={i}>{seg.text}</Fragment>;
        const entry = seg.id === null ? undefined : index.entries.get(seg.id);
        const inner =
          seg.kind === 'term' ? seg.text : (renderIcon?.(seg.code, entry) ?? <span className="kit-glo-icon">{entry?.term ?? seg.code}</span>);
        if (seg.id === null) return <Fragment key={i}>{inner}</Fragment>;
        return (
          <GlossaryLink key={i} id={seg.id} {...(mode === undefined ? {} : { mode })} {...(onTerm === undefined ? {} : { onTerm })}>
            {inner}
          </GlossaryLink>
        );
      })}
    </>
  );
}
