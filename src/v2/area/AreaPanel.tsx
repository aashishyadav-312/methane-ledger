import { useId, useMemo, useState, type ReactNode } from 'react';
import { mineHref } from '../../app/router';
import { BottomSheet } from '../panel/BottomSheet';
import type { SheetSnap } from '../panel/sheet';
import { COMPANY_NAMES } from '../search/areas';
import { InfoTip } from '../shell/InfoTip';
import { bandCounts, sortMines, type AreaSort, type AreaView } from './model';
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
  const [sort, setSort] = useState<AreaSort>('soonest');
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
      <div className="v2-area-sort">
        <div className="segmented" role="group" aria-label="Sort the mines">
          <button type="button" aria-pressed={sort === 'soonest'} onClick={() => setSort('soonest')}>
            Closing soonest
          </button>
          <button type="button" aria-pressed={sort === 'name'} onClick={() => setSort('name')}>
            A to Z
          </button>
        </div>
      </div>
      <div className="v2-panel-body v2-area-body">
        <table className="v2-area-table" data-testid="v2-area-table">
          <caption className="sr-only">Mines in {area.title}, {sort === 'soonest' ? 'closing soonest first' : 'A to Z'}</caption>
          <thead>
            <tr>
              <th scope="col">Mine</th>
              <th scope="col">Company</th>
              <th scope="col">Type</th>
              <th scope="col" className="v2-area-year">
                <span>Run-out year</span>
                <InfoTip label="What is the run-out year?">{RUNOUT_TIP}</InfoTip>
              </th>
              <th scope="col" className="v2-area-year">
                <span>Expected closure</span>
                <InfoTip label="What is the expected closure?">{EXPECTED_CLOSURE_TIP}</InfoTip>
              </th>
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
