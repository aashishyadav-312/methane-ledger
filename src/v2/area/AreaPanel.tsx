import { useId, useMemo, useState, type ReactNode } from 'react';
import { mineHref } from '../../app/router';
import { BottomSheet } from '../panel/BottomSheet';
import type { SheetSnap } from '../panel/sheet';
import { COMPANY_NAMES } from '../search/areas';
import { InfoTip } from '../shell/InfoTip';
import {
  bandCounts,
  DEFAULT_SORT,
  nextSort,
  sortMines,
  type AreaSort,
  type AreaSortKey,
  type AreaView,
} from './model';
import './area.css';

export interface AreaPanelProps {
  area: AreaView;
  phone: boolean;
  /** Reduced motion or a frozen clock: the sheet jumps between snap points. */
  still: boolean;
  /** The stage's height in px, for the phone sheet's snap points. */
  stageHeight: number;
  /** Opened from a link on load: no slide. */
  instant: boolean;
  onClose(): void;
}

/** PLAN_V2_1 A1: the two year columns and what they mean. */
export const RUNOUT_TIP = "The year the mine's remaining coal runs out at its FY2025-26 output.";
export const EXPECTED_CLOSURE_TIP =
  "The year it runs out at Coal India's FY2026-27 target output. Faster mining closes it sooner.";

const TYPE_LONG = { UG: 'Underground', OC: 'Opencast', Mixed: 'Mixed' } as const;

/** A phone's list opens the sheet fully once it has been scrolled this far. */
const AUTO_EXPAND_SCROLL_PX = 12;

const SORT_WORDS: Record<AreaSortKey, string> = {
  name: 'by mine name',
  company: 'by company',
  type: 'by type',
  runout: 'by run-out year',
  closure: 'by expected closure',
};

/** A small up or down arrow; both faint when the column is not the sort. */
function SortArrow({ dir }: { dir: 'asc' | 'desc' | null }) {
  return (
    <svg className="v2-area-arrow" data-dir={dir ?? 'none'} aria-hidden="true" width="10" height="12" viewBox="0 0 10 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d={dir === 'desc' ? 'M5 10.5v-9M2 7.5l3 3 3-3' : 'M5 1.5v9M2 4.5l3-3 3 3'} />
    </svg>
  );
}

/** A column head: a button that sorts by the column, with an arrow showing the direction. */
function SortHead({
  sortKey,
  label,
  sort,
  onSort,
  className,
  children,
}: {
  sortKey: AreaSortKey;
  label: string;
  sort: AreaSort;
  onSort(next: AreaSort): void;
  className?: string;
  children?: ReactNode;
}) {
  const active = sort.key === sortKey;
  const cut = label.lastIndexOf(' ') + 1;
  const lead = label.slice(0, cut);
  const last = label.slice(cut);
  return (
    <th scope="col" className={className} aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className="v2-area-sorthead" data-active={active || undefined} onClick={() => onSort(nextSort(sort, sortKey))}>
        {lead}
        {/* The last word keeps its arrow, so the arrow never drops to a line of its own. */}
        <span className="v2-area-lastword">
          {last}
          <SortArrow dir={active ? sort.dir : null} />
        </span>
      </button>
      {children}
    </th>
  );
}

function CloseIcon() {
  return (
    <svg aria-hidden="true" width="14" height="14" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
      <path d="M3 3l6 6M9 3l-6 6" />
    </svg>
  );
}

/**
 * The state and company view (PLAN_V2_1 A3): the mines of one area as a table, soonest run-out first. A left panel on
 * a desktop, the bottom sheet on a phone. A row opens the mine; × or Esc goes back to all of India.
 */
export function AreaPanel({ area, phone, still, stageHeight, instant, onClose }: AreaPanelProps) {
  const headingId = `v2-area-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const [sort, setSort] = useState<AreaSort>(DEFAULT_SORT);
  const [snap, setSnap] = useState<SheetSnap>('half');
  const rows = useMemo(() => sortMines(area.mines, sort), [area.mines, sort]);
  const bands = useMemo(() => bandCounts(area.mines), [area.mines]);
  const count = area.mines.length;

  const content = (handle?: ReactNode) => (
    <div className={`v2-panel v2-area v2-panel--${phone ? 'sheet' : 'side'}`}>
      {handle}
      <div className="v2-panel-head v2-area-head">
        <div className="v2-panel-titles">
          <h1 id={headingId} className="v2-panel-title v2-area-title" tabIndex={-1}>
            {area.title}
          </h1>
          <p className="v2-panel-facts">
            {area.subtitle}, <span className="num">{count}</span> {count === 1 ? 'mine' : 'mines'}
            {phone && count > 1 ? <span className="v2-area-scrollhint">, scroll for all</span> : null}
          </p>
        </div>
        <button type="button" className="v2-panel-close v2-press" aria-label={`Close ${area.title}`} onClick={onClose}>
          <CloseIcon />
        </button>
      </div>
      <ul className="v2-area-bands" aria-label="Mines by closing year">
        {bands.map((b) => (
          <li key={b.band} className="v2-chip">
            <span className={`v2-dot v2-dot--${b.band}`} aria-hidden="true" />
            <span className="num">{b.count}</span>{' '}
            {b.label}
          </li>
        ))}
      </ul>
      <div
        className="v2-panel-body v2-area-body"
        data-testid="v2-area-scroll"
        // On a phone the first scroll through the list opens the sheet to its full height, so more rows are in view.
        onScroll={(e) => {
          if (phone && snap !== 'full' && e.currentTarget.scrollTop > AUTO_EXPAND_SCROLL_PX) setSnap('full');
        }}
      >
        <table className="v2-area-table" data-testid="v2-area-table">
          <caption className="sr-only">Mines in {area.title}, {SORT_WORDS[sort.key]}, {sort.dir === 'asc' ? 'ascending' : 'descending'}</caption>
          <thead>
            <tr>
              <SortHead sortKey="name" label="Mine" sort={sort} onSort={setSort} />
              <SortHead sortKey="company" label="Company" sort={sort} onSort={setSort} />
              <SortHead sortKey="type" label="Type" sort={sort} onSort={setSort} />
              <SortHead sortKey="runout" label="Run-out year" sort={sort} onSort={setSort} className="v2-area-year">
                <InfoTip label="What is the run-out year?">{RUNOUT_TIP}</InfoTip>
              </SortHead>
              <SortHead sortKey="closure" label="Expected closure" sort={sort} onSort={setSort} className="v2-area-year">
                <InfoTip label="What is the expected closure?">{EXPECTED_CLOSURE_TIP}</InfoTip>
              </SortHead>
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => (
              <tr
                key={m.id}
                data-mine={m.id}
                onClick={(e) => {
                  if ((e.target as HTMLElement).closest('a')) return;
                  window.location.hash = mineHref(m.id);
                }}
              >
                <th scope="row" className="v2-area-name">
                  <a href={mineHref(m.id)}>{m.name}</a>
                </th>
                <td title={COMPANY_NAMES[m.company]}>{m.company}</td>
                <td>
                  <abbr title={TYPE_LONG[m.type]}>{m.type}</abbr>
                </td>
                <td className="num">{m.runoutYear ?? m.runoutLabel}</td>
                <td className="num">{m.expectedClosureYear ?? 'No target'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );

  if (phone) {
    return (
      <div className="v2-sheet-clip">
        <BottomSheet
          stageHeight={stageHeight}
          open
          snap={snap}
          onSnap={setSnap}
          still={still}
          instant={instant}
          labelledBy={headingId}
          hint="Swipe up for the list"
        >
          {(handle) => content(handle)}
        </BottomSheet>
      </div>
    );
  }
  return (
    <aside className="v2-area-aside" aria-labelledby={headingId} data-testid="v2-area">
      {content()}
    </aside>
  );
}
