import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { InfoTip } from '../../shell/InfoTip';
import { breakevenCell, freeTip, PAYS_WITHOUT_CREDITS } from '../../results/breakeven';
import { mineHref, routeHref } from '../../../app/router';
import { splitLines } from '../../../components/charts/SupplyCurve';
import { PriceControl, type PriceChip } from '../../../components/inputs/PriceControl';
import { getPrices } from '../../../data/load';
import type { PriceScenario } from '../../../data/schemas';
import { DASH, pct, tonnes, usdM, usdPerT } from '../../../lib/format';
import { PRICE_INPUT_USD_PER_T, PRICE_SLIDER_USD_PER_T } from '../../../pages/MinePage/controls';
import { usdPrice } from '../../../pages/MinePage/copy';
import { useElementWidth } from '../../../pages/MinePage/useElementWidth';
import { scenarioLines, viewContext } from '../../../pages/ComparePage/compare';
import '../../../pages/ComparePage/compare.css';
import { getOverrides, subscribe as subscribeOverrides } from '../../../state/session';
import {
  createQueryWriter,
  currentHashPath,
  currentQuery,
  decodeMineView,
  encodeMineView,
  type MineView,
} from '../../../state/url';
import { Card, Chip, VerdictPill } from '../../../ui';
import '../pages.css';
import {
  MAX_COMPARED,
  MIN_COMPARED,
  RANKED_PREVIEW,
  chartTopUsdPerT,
  compareBase,
  defaultSelection,
  headlineFor,
  headlineSentence,
  modelMines,
  parseSelection,
  paysAt,
  rankRows,
  subsidiaryCounts,
  supplyBarsV2,
  type CompareRow,
} from './entries';
import { SupplyCurveV2, oneLine } from './SupplyCurveV2';

const SELECTION_KEY = 'sel';
const SUBSIDIARY_KEY = 'sub';
const ALL = 'all';
const FALLBACK_CHART_WIDTH_PX = 720;

function priceChips(prices: PriceScenario[]): PriceChip[] {
  return prices
    .filter((s) => s.chip && s.priceUsdPerT !== null)
    .map((s) => {
      const p = s.priceUsdPerT!.value;
      return {
        id: s.id,
        text: `${s.shortLabel} ${usdPrice(p)}`,
        srText: s.badge?.kind === 'benchmark' ? `, ${s.badge.label.toLowerCase()}` : undefined,
        priceUsdPerT: p,
        description: [s.badge?.label, s.note].filter(Boolean).join('. ') + '.',
      };
    });
}

function badgeFor(prices: readonly PriceScenario[], id: string): string {
  return prices.find((p) => p.id === id)?.badge?.label ?? '';
}

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

interface QueryState {
  view: MineView;
  selection: string[] | null;
  subsidiary: string;
}

function queryFor(s: QueryState): URLSearchParams {
  const q = encodeMineView(s.view);
  if (s.selection !== null) q.set(SELECTION_KEY, s.selection.join(','));
  if (s.subsidiary !== ALL) q.set(SUBSIDIARY_KEY, s.subsidiary);
  return q;
}

/** The tag every estimated mine carries (DESIGN_V2 "Copy"), or the tag for a mine with a record. */
export function InputsTag({ source }: { source: CompareRow['source'] }) {
  if (source === 'estimate') return <span className="tag tag-estimated">Estimated inputs</span>;
  if (source === 'record') return <span className="tag tag-illustrative">Illustrative inputs</span>;
  return null;
}

export function CompareV2() {
  const overrides = useSyncExternalStore(subscribeOverrides, getOverrides, getOverrides);
  const base = useMemo(() => compareBase(overrides), [overrides]);
  const ctx = useMemo(() => viewContext(base), [base]);

  const [path] = useState(currentHashPath);
  const [view, setView] = useState<MineView>(() => decodeMineView(currentQuery(), ctx));
  const [subsidiary, setSubsidiary] = useState<string>(() => currentQuery().get(SUBSIDIARY_KEY) ?? ALL);
  const [showAll, setShowAll] = useState(false);
  const writer = useMemo(() => createQueryWriter(), []);

  const modelled = useMemo(() => modelMines(base, view, overrides), [base, view, overrides]);
  const subsidiaries = useMemo(() => subsidiaryCounts(modelled.rows), [modelled.rows]);
  const knownIds = useMemo(() => modelled.rows.map((r) => r.id), [modelled.rows]);
  const [selection, setSelection] = useState<string[] | null>(() =>
    parseSelection(currentQuery().get(SELECTION_KEY), knownIds),
  );

  // The user loads another link (paste, back or forward): read the page state again.
  useEffect(() => {
    const onHash = () => {
      if (currentHashPath() !== path) return;
      writer.cancel();
      const q = currentQuery();
      setView(decodeMineView(q, ctx));
      setSelection(parseSelection(q.get(SELECTION_KEY), knownIds));
      setSubsidiary(q.get(SUBSIDIARY_KEY) ?? ALL);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [ctx, knownIds, path, writer]);
  useEffect(() => () => writer.cancel(), [writer]);

  const commit = (next: Partial<QueryState>) => {
    const state: QueryState = { view, selection, subsidiary, ...next };
    setView(state.view);
    setSelection(state.selection);
    setSubsidiary(state.subsidiary);
    writer.write(path, queryFor(state));
  };

  const rows = useMemo(
    () => rankRows(subsidiary === ALL ? modelled.rows : modelled.rows.filter((r) => r.subsidiary === subsidiary)),
    [modelled.rows, subsidiary],
  );

  const bars = useMemo(() => supplyBarsV2(rows, view.priceUsdPerT), [rows, view.priceUsdPerT]);
  const summary = useMemo(
    () => headlineFor(rows, view.priceUsdPerT, view.creditingYears),
    [rows, view.priceUsdPerT, view.creditingYears],
  );
  const noun = `${subsidiary === ALL ? '' : `${subsidiary} `}mines where methane can be captured`;
  const sentence = headlineSentence(summary, usdPrice(view.priceUsdPerT), noun);

  const prices = getPrices();
  const chips = useMemo(() => priceChips(prices), [prices]);
  const allLines = useMemo(() => scenarioLines(prices, usdPrice), [prices]);
  const topUsdPerT = chartTopUsdPerT(view.priceUsdPerT);
  const { drawn, offScale } = useMemo(() => splitLines(allLines, [0, topUsdPerT]), [allLines, topUsdPerT]);
  const restBar = bars.find((b) => b.group !== undefined);
  const runOffTop = bars.filter((b) => b.group === undefined && b.breakevenUsdPerT > topUsdPerT).length;

  const shownIds = rows.map((r) => r.id);
  const shown = (selection ?? defaultSelection(rows)).filter((id) => shownIds.includes(id));
  const toggle = (id: string) => {
    const next = shown.includes(id) ? shown.filter((s) => s !== id) : [...shown, id].slice(0, MAX_COMPARED);
    commit({ selection: next });
  };

  const [chartRef, chartWidth] = useElementWidth(FALLBACK_CHART_WIDTH_PX);
  const focusRow = rows.find((r) => r.source === 'record');
  const customView =
    view.closureYear !== base.defaults.closureYear ||
    view.vamConc !== base.defaults.vamConc ||
    view.drainedMm3PerYr !== base.defaults.drainedMm3PerYr ||
    view.drainedUse !== base.defaults.drainedUse;
  const estimatedCount = rows.filter((r) => r.source === 'estimate').length;

  return (
    <div className="page-width compare-page">
      <div className="compare-title">
        <span className="eyebrow">Compare mines</span>
        <h1 className="t-h1 compare-h1">Which mines break even, and at what credit price?</h1>
        <p className="t-lede compare-headline" data-testid="headline" aria-live="polite">
          {sentence}
        </p>
        <p className="t-body compare-scope" data-testid="scope-note">
          Capturing methane only works at underground mines with enough gas. Of the {modelled.mineCount} operating
          mines on the map, {modelled.rows.length} qualify. The other{' '}
          {modelled.notAbatableCount + modelled.noOutputCount} are opencast, too low in methane, or not producing coal,
          so they are left out here.
        </p>
      </div>

      <div className="compare-layout">
        <aside className="compare-panel" aria-label="Credit price and filters">
          <PriceControl
            priceUsdPerT={view.priceUsdPerT}
            valueText={`${usdPrice(view.priceUsdPerT)} / t`}
            onChange={(p) => commit({ view: { ...view, priceUsdPerT: p } })}
            slider={PRICE_SLIDER_USD_PER_T}
            input={PRICE_INPUT_USD_PER_T}
            chips={chips}
            note="No public price exists yet for coal mine methane credits. The chips are benchmarks and our estimates. CCTS is India's Carbon Credit Trading Scheme."
          />
          <div className="field v2-filter" role="group" aria-label="Company">
            <span className="field-label">Company</span>
            <div className="v2-chip-row">
              <Chip pressed={subsidiary === ALL} onPressedChange={() => commit({ subsidiary: ALL })}>
                All
              </Chip>
              {subsidiaries.map((s) => (
                <Chip
                  key={s.subsidiary}
                  pressed={subsidiary === s.subsidiary}
                  onPressedChange={() => commit({ subsidiary: subsidiary === s.subsidiary ? ALL : s.subsidiary })}
                >
                  {`${s.subsidiary} (${s.count})`}
                </Chip>
              ))}
            </div>
          </div>
        </aside>

        <div className="compare-main">
          <Card as="section" className="compare-chart-card">
            <div className="compare-chart-head">
              <h2 className="compare-card-title">How much methane each price would cut</h2>
              <ul className="compare-key" aria-label="Bar colours">
                <li>
                  <span className="compare-swatch compare-swatch-pays" aria-hidden="true" />
                  Pays at your price
                </li>
                <li>
                  <span className="compare-swatch compare-swatch-short" aria-hidden="true" />
                  Needs a higher price
                </li>
              </ul>
            </div>
            <div ref={chartRef} className="compare-chart" data-testid="supply-curve">
              <SupplyCurveV2
                width={chartWidth}
                bars={bars}
                priceUsdPerT={view.priceUsdPerT}
                priceLabel={`Your price ${usdPrice(view.priceUsdPerT)}`}
                lines={allLines}
                topUsdPerT={topUsdPerT}
                formatPrice={(x) => usdPrice(Math.max(0, x))}
                formatCredits={tonnes}
                markedIds={shown}
                ariaLabel={`Supply curve: ${rows.length} ${noun} sorted by the credit price each needs to break even, against your price of ${usdPrice(view.priceUsdPerT)} a tonne.`}
              />
            </div>
            <p className="control-note">
              Each bar is a mine, cheapest first. Its height is the credit price the mine needs to break even, and its
              width is the emissions it would cut over {view.creditingYears} years, in tonnes of CO2e (carbon dioxide
              equivalent). Bars below the line for your price would pay. Hover a bar for details, or click it to open the
              mine.
              {restBar?.group
                ? ` The last bar groups the ${restBar.group.count} dearest mines, which each need ${usdPrice(restBar.breakevenUsdPerT)} to ${usdPrice(restBar.group.maxBreakevenUsdPerT)} a tonne.`
                : ''}
              {runOffTop > 0
                ? ` ${runOffTop} ${runOffTop === 1 ? 'bar runs' : 'bars run'} off the top of the chart; the list below gives every price.`
                : ''}
            </p>
            <ul className="compare-lines" aria-label="Price scenario lines">
              {drawn.map((l) => (
                <li key={l.id}>
                  <span>{l.label}</span>
                  <span className="compare-badge">{badgeFor(prices, l.id)}</span>
                </li>
              ))}
            </ul>
            {offScale.length > 0 ? (
              <p className="control-note">
                Above this chart: {offScale.map((l) => `${l.label}, ${lowerFirst(badgeFor(prices, l.id))}`).join('; ')}.
              </p>
            ) : null}
            {focusRow && customView ? (
              <p className="control-note" data-testid="focus-note">
                {focusRow.name} uses the settings in this link: last year of mining {focusRow.closureYear}, ventilation
                air at {pct(view.vamConc, 1)} methane.{' '}
                <a href={mineHref(focusRow.id, Object.fromEntries(encodeMineView(view)))}>Change them on the mine page</a>.
              </p>
            ) : null}
          </Card>

          <Card as="section" className="compare-rank-card">
            <h2 className="compare-card-title">Cheapest mines first</h2>
            <p className="control-note" data-testid="inputs-note">
              {estimatedCount > 0 ? (
                <>
                  {estimatedCount} of these {estimatedCount === 1 ? 'mine uses' : 'mines use'}{' '}
                  <span className="tag tag-estimated">Estimated inputs</span>: real coal output and closing year, with gas
                  estimated from the coalfield. <a href={routeHref('/method')}>How we estimate</a>. Results are most
                  accurate with a mine&rsquo;s own data.
                </>
              ) : (
                'Every mine here uses its own record.'
              )}
            </p>
            <div className="compare-table-wrap">
              <table className="compare-table">
                <caption className="sr-only">
                  Mines ranked by break-even credit price. Choose up to {MAX_COMPARED} to compare.
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Compare</th>
                    <th scope="col" className="num-col">
                      #
                    </th>
                    <th scope="col">Mine</th>
                    <th scope="col" className="num-col">
                      Break-even
                    </th>
                    <th scope="col" className="num-col">
                      Credits
                    </th>
                    <th scope="col">At your price</th>
                  </tr>
                </thead>
                <tbody>
                  {(showAll ? rows : rows.filter((r, i) => i < RANKED_PREVIEW || shown.includes(r.id))).map((r) => {
                    const i = rows.indexOf(r);
                    const checked = shown.includes(r.id);
                    return (
                      <tr key={r.id} data-testid={`rank-${r.id}`}>
                        <td>
                          <input
                            type="checkbox"
                            className="compare-check"
                            aria-label={`Compare ${oneLine(r.name)}`}
                            checked={checked}
                            disabled={!checked && shown.length >= MAX_COMPARED}
                            onChange={() => toggle(r.id)}
                          />
                        </td>
                        <td className="num num-col">{i + 1}</td>
                        <th scope="row">
                          {r.source === 'archetype' ? (
                            oneLine(r.name)
                          ) : (
                            <a href={mineHref(r.id, { p: view.priceUsdPerT })}>{oneLine(r.name)}</a>
                          )}
                          <span className="compare-kind">
                            {r.subsidiary}
                            {r.warnings.includes('closure_uncertain') ? ', closing year uncertain' : ''}{' '}
                            <InputsTag source={r.source} />
                          </span>
                        </th>
                        <td className="num num-col">
                          {breakevenCell(r.breakevenUsdPerT)}
                          {r.breakevenUsdPerT < 0 ? (
                            <span className="compare-free">
                              {' '}
                              {PAYS_WITHOUT_CREDITS}
                              <InfoTip label="Why is the break-even zero?">{freeTip(r.breakevenUsdPerT)}</InfoTip>
                            </span>
                          ) : null}
                        </td>
                        <td className="num num-col">{tonnes(r.erTotalTco2e)}</td>
                        <td>{verdictPill(r, view.priceUsdPerT)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {rows.length > RANKED_PREVIEW ? (
              <div className="data-actions">
                <button
                  type="button"
                  className="btn btn-link"
                  aria-expanded={showAll}
                  onClick={() => setShowAll(!showAll)}
                  data-testid="rank-toggle"
                >
                  {showAll ? `Show the top ${RANKED_PREVIEW} only` : `Show all ${rows.length} mines`}
                </button>
              </div>
            ) : null}
          </Card>

          <Card as="section" className="compare-side-card">
            <h2 className="compare-card-title">Compare up to {MAX_COMPARED} mines side by side</h2>
            <SideBySide rows={rows.filter((r) => shown.includes(r.id))} view={view} />
          </Card>

          <p className="mine-footnote">
            Results are a first, pre-feasibility screen and not investment advice. They are most accurate with real data
            from the mine. <a href="#/data">Use your own data</a>.
          </p>
        </div>
      </div>
    </div>
  );
}

function verdictPill(r: CompareRow, priceUsdPerT: number) {
  return paysAt(r, priceUsdPerT) ? (
    <VerdictPill verdict="ok">Covered at {usdPrice(priceUsdPerT)}</VerdictPill>
  ) : (
    <VerdictPill verdict="short">Short by {usdPerT(r.breakevenUsdPerT - priceUsdPerT)}</VerdictPill>
  );
}

function SideBySide({ rows, view }: { rows: CompareRow[]; view: MineView }) {
  if (rows.length < MIN_COMPARED) {
    return (
      <p className="t-body">
        Choose {MIN_COMPARED} or {MAX_COMPARED} mines in the ranked list to compare them here.
      </p>
    );
  }
  const streamRow = (kind: 'drained' | 'vam' | 'amm') => (r: CompareRow) => {
    const s = r.result.streams.find((x) => x.kind === kind);
    return s && s.status === 'ok' && s.breakevenUsdPerT !== null ? usdPerT(s.breakevenUsdPerT) : DASH;
  };
  const table: { label: string; cell: (r: CompareRow) => string }[] = [
    {
      label: 'Break-even credit price',
      cell: (r) => (r.breakevenUsdPerT < 0 ? `${breakevenCell(r.breakevenUsdPerT)}, ${PAYS_WITHOUT_CREDITS.toLowerCase()}` : usdPerT(r.breakevenUsdPerT)),
    },
    { label: `Credits over ${view.creditingYears} years`, cell: (r) => tonnes(r.erTotalTco2e) },
    { label: `Net present value at ${usdPrice(view.priceUsdPerT)}`, cell: (r) => usdM(r.npvUsd) },
    { label: 'Build cost', cell: (r) => usdM(r.capexUsd) },
    { label: 'Last year of mining', cell: (r) => String(r.closureYear) },
    { label: 'Drained gas break-even', cell: streamRow('drained') },
    { label: 'Ventilation air break-even', cell: streamRow('vam') },
    { label: 'After closure break-even', cell: streamRow('amm') },
  ];
  return (
    <div className="compare-table-wrap">
      <table className="compare-table compare-side" data-testid="side-by-side">
        <thead>
          <tr>
            <td />
            {rows.map((r) => (
              <th key={r.id} scope="col">
                {r.source === 'archetype' ? (
                  oneLine(r.name)
                ) : (
                  <a href={mineHref(r.id, { p: view.priceUsdPerT })}>{oneLine(r.name)}</a>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">Inputs</th>
            {rows.map((r) => (
              <td key={r.id}>
                <InputsTag source={r.source} />
              </td>
            ))}
          </tr>
          {table.map((t) => (
            <tr key={t.label}>
              <th scope="row">{t.label}</th>
              {rows.map((r) => (
                <td key={r.id} className="num">
                  {t.cell(r)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
