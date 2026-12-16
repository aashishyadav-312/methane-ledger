import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { MineId } from '../contracts';
import { type AreaGroup, type AreaRef } from './areas';
import { closedDetailText, type ClosedSearchable } from './closed';
import { matchRange, rank, type RankedMine, type SearchableMine } from './rank';
import './search.css';

export interface MineSearchProps<M extends SearchableMine = SearchableMine> {
  /** Every mine the box can find. The home passes the v2 mines through the map adapter. */
  mines: readonly M[];
  /** Called with the chosen mine's id (Enter on the active row, or a click). */
  onSelect(id: MineId): void;
  /** Called with a state or subsidiary when its group row is chosen. Without it no group rows are shown. */
  onSelectArea?(area: AreaRef): void;
  placeholder?: string;
  /** Closed mines (v3): listed after every operating mine, tagged "Closed". Without them none are shown. */
  closed?: readonly ClosedSearchable[];
  /** Called with the chosen closed mine. */
  onSelectClosed?(mine: ClosedSearchable): void;
  /** One more line for a mine's row, for example whether its methane can be captured. */
  note?: (id: MineId) => string | null;
  /** Focus the box on mount. */
  autoFocus?: boolean;
  className?: string;
}

const TYPE_WORDS: Record<string, string> = { UG: 'underground', OC: 'opencast', Mixed: 'mixed' };

/** "runs out 2034", "runs out after 2225" (a year beyond the model's horizon), or "no date". */
export function runoutText(mine: Pick<SearchableMine, 'runoutYear' | 'runoutLabel' | 'band'>): string {
  if (mine.runoutYear !== null) return `runs out ${mine.runoutYear}`;
  return mine.band === 'nodate' ? 'no date' : `runs out ${mine.runoutLabel.toLowerCase()}`;
}

/** "BCCL, Jharkhand, underground". */
export function detailText(mine: SearchableMine): string {
  return [mine.company, mine.state, TYPE_WORDS[mine.type] ?? mine.type.toLowerCase()].join(', ');
}

/** One option of the list: a group row (state or subsidiary), an operating mine, or a closed mine. */
type Option<M extends SearchableMine> =
  | { kind: 'group'; group: AreaGroup }
  | { kind: 'mine'; ranked: RankedMine<M> }
  | { kind: 'closed'; ranked: RankedMine<ClosedSearchable> };

const NO_CLOSED: readonly ClosedSearchable[] = [];

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

function HighlightedName({ name, query }: { name: string; query: string }) {
  const range = matchRange(name, query);
  if (!range) return <>{name}</>;
  const [start, end] = range;
  return (
    <>
      {name.slice(0, start)}
      <span className="v2-search-hit">{name.slice(start, end)}</span>
      {name.slice(end)}
    </>
  );
}

/**
 * The mine search box: an ARIA 1.2 combobox with a listbox of the top matches. "/" focuses it from anywhere on
 * the page; Esc clears it and closes the list.
 */
export function MineSearch<M extends SearchableMine = SearchableMine>({
  mines,
  onSelect,
  onSelectArea,
  placeholder = 'Search a mine, company or state',
  autoFocus = false,
  className,
  closed = NO_CLOSED,
  onSelectClosed,
  note,
}: MineSearchProps<M>) {
  const uid = useId();
  const inputId = `${uid}-input`;
  const listId = `${uid}-list`;
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [focused, setFocused] = useState(false);

  const ranked = useMemo(() => rank(query, mines), [query, mines]);
  // Closed mines match by name only: a state or company query is about the mines the tool can model.
  const rankedClosed = useMemo(
    () => (closed.length === 0 ? [] : rank(query, closed).results.filter((r) => r.matchedField === 'name')),
    [query, closed],
  );
  const { total } = ranked;
  // Group rows come first, so they are the first options (PLAN_V2_1 A2).
  const options = useMemo<Option<M>[]>(
    () => [
      ...(onSelectArea ? ranked.groups.map((group): Option<M> => ({ kind: 'group', group })) : []),
      ...ranked.results.map((r): Option<M> => ({ kind: 'mine', ranked: r })),
      ...rankedClosed.map((r): Option<M> => ({ kind: 'closed', ranked: r })),
    ],
    [ranked, rankedClosed, onSelectArea],
  );
  const groupQuery = onSelectArea !== undefined && ranked.groups.length > 0;
  const hasQuery = query.trim() !== '';
  const listOpen = open && hasQuery;
  const activeIndex = Math.min(active, Math.max(options.length - 1, 0));
  const listRef = useRef<HTMLUListElement>(null);

  // Keep the active row in view when the arrow keys move through a long list.
  useEffect(() => {
    if (!listOpen) return;
    const row = listRef.current?.children[activeIndex];
    if (row instanceof HTMLElement && typeof row.scrollIntoView === 'function') row.scrollIntoView({ block: 'nearest' });
  }, [listOpen, activeIndex]);

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus();
  }, [autoFocus]);

  // "/" focuses the box, unless the person is already typing somewhere.
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTypingTarget(event.target)) return;
      event.preventDefault();
      inputRef.current?.focus();
      inputRef.current?.select();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const choose = useCallback(
    (option: Option<M>) => {
      setOpen(false);
      if (option.kind === 'mine') {
        setQuery(option.ranked.mine.name);
        onSelect(option.ranked.mine.id);
      } else if (option.kind === 'closed') {
        setQuery(option.ranked.mine.name);
        onSelectClosed?.(option.ranked.mine);
      } else {
        setQuery(option.group.name);
        onSelectArea?.(option.group.area);
      }
    },
    [onSelect, onSelectArea, onSelectClosed],
  );

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        if (!hasQuery) return;
        event.preventDefault();
        if (!listOpen) {
          setOpen(true);
          return;
        }
        if (options.length === 0) return;
        const step = event.key === 'ArrowDown' ? 1 : -1;
        setActive((activeIndex + step + options.length) % options.length);
        return;
      }
      case 'Enter': {
        if (!listOpen || options.length === 0) return;
        event.preventDefault();
        choose(options[activeIndex]);
        return;
      }
      case 'Escape': {
        // First Esc clears the text; the list closes with it. With nothing typed it just closes the list.
        if (hasQuery || open) {
          event.preventDefault();
          setQuery('');
          setOpen(false);
          setActive(0);
        }
        return;
      }
    }
  };

  const closedText = rankedClosed.length > 0 ? ` + ${rankedClosed.length} closed` : '';
  const countText = hasQuery ? (groupQuery ? `${total} mines` : `${total} ${total === 1 ? 'match' : 'matches'}`) + closedText : '';
  const activeId = listOpen && options.length > 0 ? `${listId}-${activeIndex}` : undefined;

  return (
    <div className={['v2-search', className].filter(Boolean).join(' ')}>
      <div className="v2-search-field" data-open={listOpen || undefined} data-focused={focused || undefined}>
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <circle cx="8.5" cy="8.5" r="6" />
          <path d="M13 13l4.5 4.5" />
        </svg>
        <label htmlFor={inputId} className="sr-only">
          Search mines
        </label>
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          role="combobox"
          aria-expanded={listOpen && options.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={activeId}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="go"
          placeholder={placeholder}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          onFocus={() => {
            setFocused(true);
            setOpen(true);
          }}
          onBlur={() => {
            setFocused(false);
            setOpen(false);
          }}
        />
        {hasQuery ? (
          <span className="v2-search-count num" aria-hidden="true">
            {countText}
          </span>
        ) : (
          <kbd className="v2-search-key" aria-hidden="true">
            /
          </kbd>
        )}
      </div>

      <div className="sr-only" role="status">
        {hasQuery
          ? (total === 0 ? 'No operating mines match' : groupQuery ? `${total} mines` : `${total} of ${mines.length} mines match`) +
            (rankedClosed.length > 0 ? `, and ${rankedClosed.length} closed` : '')
          : ''}
      </div>

      {listOpen ? (
        <div className="v2-search-panel">
          <ul
            ref={listRef}
            id={listId}
            role="listbox"
            aria-label="Matching mines"
            className="v2-search-list"
            hidden={options.length === 0}
          >
            {options.map((option, index) => {
              const rowProps = {
                id: `${listId}-${index}`,
                role: 'option' as const,
                'aria-selected': index === activeIndex,
                // A press must not blur the input, or the list would close before the click lands.
                onMouseDown: (event: { preventDefault(): void }) => event.preventDefault(),
                onMouseEnter: () => setActive(index),
                onClick: () => choose(option),
              };
              if (option.kind === 'group') {
                const { group } = option;
                return (
                  <li key={`group-${group.area.kind}-${group.area.key}`} {...rowProps} className="v2-search-row v2-search-group">
                    <span className="v2-search-groupmark" aria-hidden="true" />
                    <span className="v2-search-text">
                      <span className="v2-search-name">
                        <strong>{group.name}</strong>, {group.kind}, {group.count} {group.count === 1 ? 'mine' : 'mines'}
                      </span>
                    </span>
                  </li>
                );
              }
              if (option.kind === 'closed') {
                const c = option.ranked.mine;
                return (
                  <li key={c.id} {...rowProps} className="v2-search-row v2-search-row--closed" data-closed="true">
                    <span className="v2-dot v2-dot--closed" aria-hidden="true" />
                    <span className="v2-search-text">
                      <span className="v2-search-name">
                        <HighlightedName name={c.name} query={query} />
                      </span>
                      <span className="v2-search-detail">{closedDetailText(c)}</span>
                    </span>
                    <span className="v2-search-runout v2-search-closedtag">Closed</span>
                  </li>
                );
              }
              const { mine } = option.ranked;
              return (
                <li key={mine.id} {...rowProps} className="v2-search-row">
                  <span className={`v2-dot v2-dot--${mine.band}`} aria-hidden="true" />
                  <span className="v2-search-text">
                    <span className="v2-search-name">
                      <HighlightedName name={mine.name} query={query} />
                    </span>
                    <span className="v2-search-detail">{detailText(mine)}</span>
                    {note?.(mine.id) ? <span className="v2-search-note">{note(mine.id)}</span> : null}
                  </span>
                  <span className="v2-search-runout num">{runoutText(mine)}</span>
                </li>
              );
            })}
          </ul>
          {options.length === 0 ? (
            <p className="v2-search-empty">No mine matches &apos;{query.trim()}&apos;. Try a company or state.</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
