import { useId, useMemo, useState, type ReactNode } from 'react';
import pricesJson from '../../../data/prices.json';
import { mineHref } from '../../app/router';
import { usdPerT } from '../../lib/format';
import { usdPrice } from '../../pages/MinePage/units';
import type { MineV2 } from '../contracts';
import { BottomSheet } from '../panel/BottomSheet';
import { NumberField } from '../panel/NumberField';
import type { SheetSnap } from '../panel/sheet';
import { InfoTip } from '../shell/InfoTip';
import {
  captureLabel,
  coverPhrase,
  encodeFilters,
  FIND_PRICE_RANGE,
  findMines,
  gapUsdPerT,
  PAYS_WITHOUT_CREDITS,
  statesOf,
  summarySentence,
  type CaptureIndex,
  type FindFilters,
  type FindRow,
  type ShowFilter,
  type TypeFilter,
} from './filters';
import { rememberList } from './returnTo';
import '../area/area.css';
import './find.css';

export interface FindPanelProps {
  mines: readonly MineV2[];
  index: CaptureIndex;
  filters: FindFilters;
  onFilters(next: FindFilters): void;
  phone: boolean;
  still: boolean;
  stageHeight: number;
  instant: boolean;
  onClose(): void;
}

/** Benchmark prices a buyer might quote: the price chips of `data/prices.json`. */
const QUICK_PRICES = (pricesJson as { shortLabel: string; chip: boolean; priceUsdPerT: { value: number } | null }[])
  .filter((s) => s.chip && s.priceUsdPerT !== null)
  .map((s) => ({ label: s.shortLabel, priceUsdPerT: s.priceUsdPerT!.value }));

/** A phone's list opens the sheet fully once it has been scrolled this far. */
const AUTO_EXPAND_SCROLL_PX = 12;

const TYPE_OPTIONS: { value: TypeFilter; label: string }[] = [
  { value: null, label: 'All types' },
  { value: 'UG', label: 'Underground' },
  { value: 'Mixed', label: 'Mixed' },
  { value: 'OC', label: 'Opencast' },
];

export const BREAKEVEN_TIP =
  'The lowest carbon credit price, in US dollars a tonne of CO2e, at which capturing the methane covers its costs over the crediting period. Below it the project loses money; above it, it earns.';
export const WORKS_TIP =
  'Methane can be captured at an underground mine whose gas is strong enough to burn in a flare or an engine, or to destroy in an oxidiser. Opencast mines, and mines whose gas is too dilute, have no methane stream to capture.';

function CloseIcon() {
  return (
    <svg aria-hidden="true" width="14" height="14" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
      <path d="M3 3l6 6M9 3l-6 6" />
    </svg>
  );
}

/** The break-even and verdict cells of one row. */
function Verdict({ row, priceUsdPerT }: { row: FindRow; priceUsdPerT: number }) {
  const c = row.capture;
  if (c.kind !== 'works') {
    return (
      <>
        <td className="v2-find-be v2-find-none">None</td>
        <td className="v2-find-why">{captureLabel(c)}</td>
      </>
    );
  }
  const gap = gapUsdPerT(c, priceUsdPerT) ?? 0;
  return (
    <>
      <td className="num v2-find-be">
        {usdPerT(Math.max(0, c.breakevenUsdPerT))}
        {c.breakevenUsdPerT < 0 ? <span className="v2-find-meta">{PAYS_WITHOUT_CREDITS}</span> : null}
      </td>
      <td>
        {row.pays ? (
          <>
            <span className="v2-find-pill v2-find-pill--ok">Covered</span>
            {gap < 0 ? <span className="v2-find-gap">{usdPerT(-gap)} to spare</span> : null}
          </>
        ) : (
          <>
            <span className="v2-find-pill v2-find-pill--short">Not covered</span>
            <span className="v2-find-gap">{usdPerT(gap)} short</span>
          </>
        )}
      </td>
    </>
  );
}

/**
 * "Find a mine" (`#/find`): pick a buyer's price and see which mines can capture their methane and which of them
 * break even at that price. The map dims every mine the filters leave out. A row opens the mine at the same price.
 */
export function FindPanel({ mines, index, filters, onFilters, phone, still, stageHeight, instant, onClose }: FindPanelProps) {
  const headingId = `v2-find-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const stateId = useId();
  const typeId = useId();
  const showName = useId();
  // On a phone the sheet opens full: the list is the answer. Dragging it down shows the map.
  const [snap, setSnap] = useState<SheetSnap>('full');
  const states = useMemo(() => statesOf(mines), [mines]);
  const { rows, counts } = useMemo(() => findMines(mines, index, filters), [mines, index, filters]);
  const price = filters.priceUsdPerT;
  const priceText = usdPrice(price);
  const set = (patch: Partial<FindFilters>) => onFilters({ ...filters, ...patch });
  const summary = summarySentence(filters, counts, priceText);
  const summaryCut = summary.lastIndexOf(' ') + 1;

  const shows: { value: ShowFilter; label: string; count: number }[] = [
    { value: 'pays', label: `Mines where ${coverPhrase(priceText)}`, count: counts.pays },
    { value: 'works', label: 'Mines where methane can be captured', count: counts.works },
    { value: 'all', label: 'All operating mines', count: counts.all },
  ];

  const open = (id: string) => {
    rememberList(`#/find?${encodeFilters(filters).toString()}`, id);
    window.location.assign(mineHref(id, { p: price }));
  };

  const content = (handle?: ReactNode) => (
    <div className={`v2-panel v2-area v2-find v2-panel--${phone ? 'sheet' : 'side'}`}>
      {handle}
      <div className="v2-panel-head v2-area-head">
        <div className="v2-panel-titles">
          <h1 id={headingId} className="v2-panel-title v2-area-title" tabIndex={-1}>
            Find a mine
          </h1>
          <p className="v2-panel-facts">Enter the price a buyer offers for credits and see which mines break even.</p>
        </div>
        <button type="button" className="v2-panel-close v2-press" aria-label="Close the mine finder" onClick={onClose}>
          <CloseIcon />
        </button>
      </div>

      <div className="v2-find-controls">
        <div className="v2-find-price">
          <NumberField
            label="Your buyer's credit price"
            unit="US$ a tonne CO2e"
            value={price}
            min={FIND_PRICE_RANGE.min}
            max={FIND_PRICE_RANGE.max}
            decimals={2}
            onCommit={(p) => set({ priceUsdPerT: p })}
          />
          <div className="v2-panel-pricechips" role="group" aria-label="Benchmark prices">
            {QUICK_PRICES.map((q) => (
              <button
                key={q.label}
                type="button"
                className="v2-pchip"
                title={q.label}
                aria-label={`${q.label}, ${usdPrice(q.priceUsdPerT)}`}
                aria-pressed={q.priceUsdPerT === price}
                onClick={() => set({ priceUsdPerT: q.priceUsdPerT })}
              >
                {usdPrice(q.priceUsdPerT)}
              </button>
            ))}
          </div>
        </div>

        <fieldset className="v2-find-show">
          <legend className="v2-find-legend">Show</legend>
          {shows.map((s) => (
            <label key={s.value} className="v2-find-option" data-checked={filters.show === s.value || undefined}>
              <input
                type="radio"
                name={showName}
                value={s.value}
                checked={filters.show === s.value}
                onChange={() => set({ show: s.value })}
              />
              <span className="v2-find-option-label">{s.label}</span>
              <span className="num v2-find-count">{s.count}</span>
            </label>
          ))}
        </fieldset>

        <div className="v2-find-selects">
          <label className="v2-find-select" htmlFor={stateId}>
            <span className="sr-only">State</span>
            <select id={stateId} value={filters.state ?? ''} onChange={(e) => set({ state: e.target.value || null })}>
              <option value="">All states</option>
              {states.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <label className="v2-find-select" htmlFor={typeId}>
            <span className="sr-only">Mine type</span>
            <select
              id={typeId}
              value={filters.type ?? ''}
              onChange={(e) => set({ type: (e.target.value || null) as TypeFilter })}
            >
              {TYPE_OPTIONS.map((t) => (
                <option key={t.label} value={t.value ?? ''}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <p className="v2-find-summary" aria-live="polite" data-testid="v2-find-summary">
          {summary.slice(0, summaryCut)}
          {/* The last word keeps the info mark, so the mark never drops to a line of its own. */}
          <span className="v2-find-lastword">
            {summary.slice(summaryCut)}
            <InfoTip label="When can methane be captured?">{WORKS_TIP}</InfoTip>
          </span>
        </p>
      </div>

      <div
        className="v2-panel-body v2-area-body"
        data-testid="v2-find-scroll"
        onScroll={(e) => {
          if (phone && snap !== 'full' && e.currentTarget.scrollTop > AUTO_EXPAND_SCROLL_PX) setSnap('full');
        }}
      >
        {rows.length === 0 ? (
          <p className="v2-find-empty">
            {filters.show === 'pays' && counts.works > 0
              ? `At ${priceText} a tonne, credits do not cover the cost at any mine here. Raise the price, or show the mines where methane can be captured to see how far short each one is.`
              : 'No mine matches these filters.'}
          </p>
        ) : (
          <table className="v2-area-table v2-find-table" data-testid="v2-find-table">
            <caption className="sr-only">Mines that match, cheapest break-even first</caption>
            <thead>
              <tr>
                <th scope="col">Mine</th>
                <th scope="col" className="v2-find-be">
                  Break-even
                  <InfoTip label="What is the break-even?">{BREAKEVEN_TIP}</InfoTip>
                </th>
                <th scope="col">At {priceText} a tonne</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr
                  key={row.mine.id}
                  data-mine={row.mine.id}
                  onClick={(e) => {
                    if ((e.target as HTMLElement).closest('a')) return;
                    open(row.mine.id);
                  }}
                >
                  <th scope="row" className="v2-area-name">
                    <a
                      href={mineHref(row.mine.id, { p: price })}
                      onClick={(e) => {
                        e.preventDefault();
                        open(row.mine.id);
                      }}
                    >
                      {row.mine.name}
                    </a>
                    <span className="v2-find-meta">
                      {row.mine.company}, {row.mine.state}
                    </span>
                  </th>
                  <Verdict row={row} priceUsdPerT={price} />
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="v2-find-foot">
          Break-evens use each mine&apos;s default inputs: measured data for Moonidih, industry-standard estimates from
          output and gassiness for the rest. Open a mine to put in your own numbers; real data from the mine gives the
          best answer.
        </p>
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
    <aside className="v2-area-aside v2-find-aside" aria-labelledby={headingId} data-testid="v2-find">
      {content()}
    </aside>
  );
}
