import { useMemo, type ReactNode } from 'react';
import { DASH, pct, tonnes, usdM, usdPerT } from '../../lib/format';
import { evaluate } from '../../model/evaluate';
import type { Settings } from '../../model/types';
import { HEADLINE_CAP_USD_PER_T } from '../../pages/MinePage/controls';
import { headlineText, resultSentence, verdict } from '../../pages/MinePage/copy';
import { useElementWidth } from '../../pages/MinePage/useElementWidth';
import type { ResultsProps } from '../contracts';
import { PHONE_QUERY, useMediaQuery } from '../shell/useMediaQuery';
import { InfoTip } from '../shell/InfoTip';
import { breakevenView } from './breakeven';
import { ClosureChart, type MarketLine } from './charts/ClosureChart';
import { creditsLegendStreams, CreditsChart, STREAM_COLOUR } from './charts/CreditsChart';
import { ChartCard, Legend } from './charts/frame';
import { NpvChart } from './charts/NpvChart';
import { PriceRulerV2, rulerTicks } from './charts/PriceRulerV2';
import { StructuresChart } from './charts/StructuresChart';
import { TornadoChart } from './charts/TornadoChart';
import { WaterfallChart } from './charts/WaterfallChart';
import {
  CLOSURE_TITLE,
  closureLede,
  ECONOMICS_TITLE,
  footnote,
  gwpLabel,
  GWP_TIP,
  inputChips,
  NOT_ABATABLE_PILL,
  notAbatableText,
  NPV_TITLE,
  NPV_UNIT,
  SOURCE_TAG,
  STREAM_NAMES,
  usdPrice,
  waterfallNote,
  whoPaysNote,
} from './copy';
import {
  defaultResultsData,
  financeModel,
  priceFreeModel,
  scenarioPrice,
  settingsAtPrice,
  type ResultsData,
} from './model';
import { MiniMineMap } from './MiniMineMap';
import { countProgress, useMorph, useRevealClock } from './motion';
import './results.css';

/** PLAN_V2_1 B5: the NPV chart's credit prices, $0 to $40 in 9 steps. */
export const NPV_PRICES_USD_PER_T: readonly number[] = [0, 5, 10, 15, 20, 25, 30, 35, 40];
/** PLAN_V2_1 B5: the market prices marked on the NPV chart ($7, $11 and $15), by scenario id in data/prices.json. */
export const NPV_MARK_IDS = ['vcm_low', 'ccts_floor', 'ccp_premium'] as const;

/** The closure chart's market reference lines (Step 7: "$7 and $11"), by price scenario id in data/prices.json. */
export const CLOSURE_MARKET_IDS = ['vcm_low', 'ccts_floor'] as const;

const FALLBACK_WIDTH_PX = 560;
const USD_UNITS = { perT: usdPerT, price: usdPrice, amount: usdM };

export interface ResultsV2Props extends ResultsProps {
  /**
   * The settings `result` was evaluated with (the panel's grant, discount rate and so on). The charts that the
   * dashboard computes itself (structures, waterfall, tornado, closure curve) use them, at `priceUsdPerT`. Defaults to
   * the default settings, which is what the panel uses until an assumption is changed.
   */
  settings?: Settings;
  /** Model data; defaults to the data files. */
  data?: ResultsData;
  /** The summary bar's mini map is a link back to the map. Defaults to scrolling to the top of the page. */
  onBackToMap?: () => void;
}

/** One chart card with its own reveal clock and measured width. */
function RevealCard({
  id,
  title,
  unit,
  lede,
  footer,
  className,
  children,
}: {
  id: string;
  title: string;
  unit?: string;
  lede?: string;
  footer?: ReactNode;
  className?: string;
  children: (widthPx: number, elapsedMs: number) => ReactNode;
}) {
  const [revealRef, elapsed] = useRevealClock<HTMLElement>();
  const [widthRef, width] = useElementWidth(FALLBACK_WIDTH_PX);
  return (
    <ChartCard id={id} title={title} unit={unit} lede={lede} footer={footer} revealRef={revealRef} className={className}>
      <div ref={widthRef} className="v2r-measure">
        {children(width, elapsed)}
      </div>
    </ChartCard>
  );
}

function Row({ label, value, testId, tip }: { label: string; value: ReactNode; testId: string; tip?: ReactNode }) {
  return (
    <div className="v2r-econ-row" data-testid={testId}>
      <dt>{label}</dt>
      <dd>
        {value}
        {tip}
      </dd>
    </div>
  );
}

/**
 * The results dashboard (PLAN_V2 Step 7, V2-Results; PLAN_V2_1 B3 to B7): a compact sticky summary bar with a mini
 * map, the headline and price ruler, then two columns of cards: project economics and the closure-year chart, NPV by
 * credit price and credits each year, what the break-even is made of and who could pay, and what moves it most.
 */
export function ResultsV2({
  mine,
  input,
  result,
  source,
  priceUsdPerT,
  onEditInputs,
  settings,
  data,
  onBackToMap,
}: ResultsV2Props) {
  const phone = useMediaQuery(PHONE_QUERY);
  const modelData = useMemo(() => data ?? defaultResultsData(), [data]);
  const runSettings = useMemo(
    () => (settings ? { ...settings, creditPriceUsdPerT: priceUsdPerT } : settingsAtPrice(priceUsdPerT)),
    [settings, priceUsdPerT],
  );
  // The waterfall, tornado and closure curve do not depend on the price: keep them while only the price moves.
  const priceFreeKey = JSON.stringify({ ...runSettings, creditPriceUsdPerT: 0 });
  const priceFree = useMemo(
    () => priceFreeModel(input, JSON.parse(priceFreeKey) as Settings, modelData),
    [input, priceFreeKey, modelData],
  );
  const finance = useMemo(() => financeModel(input, runSettings, modelData), [input, runSettings, modelData]);
  // NPV at nine credit prices: the price-free key says everything else is unchanged.
  const npvPoints = useMemo(() => {
    const base = JSON.parse(priceFreeKey) as Settings;
    return NPV_PRICES_USD_PER_T.map((p) => ({
      priceUsdPerT: p,
      npvUsd: evaluate(input, { ...base, creditPriceUsdPerT: p }, modelData.tech, modelData.constants, modelData.costs).npvUsd,
    }));
  }, [input, priceFreeKey, modelData]);
  const npvMarks = useMemo(
    () =>
      NPV_MARK_IDS.flatMap((id) => {
        const p = scenarioPrice(modelData.prices, id);
        return p ? [{ id, label: p.label, usdPerT: p.usdPerT }] : [];
      }),
    [modelData.prices],
  );
  const ticks = useMemo(() => rulerTicks(modelData.prices), [modelData.prices]);
  const markets = useMemo<MarketLine[]>(
    () =>
      CLOSURE_MARKET_IDS.flatMap((id) => {
        const p = scenarioPrice(modelData.prices, id);
        return p ? [{ id, label: p.label, usdPerT: p.usdPerT }] : [];
      }),
    [modelData.prices],
  );

  const be = result.abatable ? result.breakevenUsdPerT : null;
  const beView = breakevenView(be, result);
  const v = verdict(result.abatable, be, priceUsdPerT, USD_UNITS);
  const sentence = result.abatable ? resultSentence(result, priceUsdPerT, runSettings.creditingYears, USD_UNITS) : notAbatableText(result.streams);

  const [headRef, headElapsed] = useRevealClock<HTMLElement>();
  const count = countProgress(headElapsed);
  const [beShown, npvShown, irrShown, capexShown, erShown] = useMorph([
    be ?? Number.NaN,
    result.npvUsd,
    result.irr ?? Number.NaN,
    result.capexUsd,
    result.erTotalTco2e,
  ]);
  const headline =
    beView.kind !== 'value'
      ? beView.text
      : be !== null && be > HEADLINE_CAP_USD_PER_T
        ? headlineText(be, USD_UNITS)
        : usdPerT(beShown * count);
  const [rulerRef, rulerWidth] = useElementWidth(FALLBACK_WIDTH_PX);

  const streams = creditsLegendStreams(result);
  const w = priceFree.waterfall;
  const year1 = result.years[0];
  const runningUsd = year1 ? year1.opexUsd + year1.mrvUsd : 0;
  const n = result.years.length;
  const back = () => (onBackToMap ? onBackToMap() : window.scrollTo({ top: 0 }));

  return (
    <section className="v2r" aria-label={`Results for ${mine.name}`} data-testid="results-v2">
      <div className="v2r-bar" data-testid="results-summary">
        <div className="v2r-bar-id">
          <a className="v2r-wordmark" href="#/">
            Methane Ledger
          </a>
          <span className="v2r-bar-rule" aria-hidden="true" />
          <span className="v2r-bar-name">{mine.name}</span>
        </div>
        <ul className="v2r-chips" aria-label="Inputs">
          {inputChips(input, result, priceUsdPerT).map((c) => (
            <li key={c} className="v2r-chip">
              {c}
            </li>
          ))}
          <li className="tag tag-illustrative v2r-source">{SOURCE_TAG[source]}</li>
          <li className="v2r-chip-edit">
            <button type="button" className="v2r-edit" onClick={onEditInputs}>
              Edit inputs
            </button>
          </li>
        </ul>
        <MiniMineMap mine={mine} phone={phone} onBack={back} />
      </div>

      <div className="v2r-body">
        <section ref={headRef} className="v2r-head" aria-labelledby="v2r-be-label">
          <h2 id="v2r-be-label" className="v2r-be-label">
            Break-even credit price
          </h2>
          <div className="v2r-be-row">
            <span className={`v2r-be-value${beView.kind === 'none' ? ' v2r-be-value--text' : ''}`} data-testid="results-breakeven">
              {headline}
            </span>
            {beView.kind === 'value' ? <span className="v2r-be-unit">per tonne of CO2e</span> : null}
            {beView.kind === 'value' ? (
              <span className={`pill ${v.kind === 'none' ? 'v2r-pill-none' : `pill-${v.kind}`}`} data-testid="results-verdict">
                {v.kind === 'none' ? NOT_ABATABLE_PILL : v.text}
              </span>
            ) : (
              <span className="v2r-be-free">
                <span className={`pill ${beView.kind === 'free' ? 'pill-ok' : 'v2r-pill-none'}`} data-testid="results-verdict">
                  {beView.kind === 'none' && !result.abatable ? NOT_ABATABLE_PILL : beView.label}
                </span>
                <InfoTip label={beView.kind === 'free' ? 'Why is the break-even zero?' : 'Why is there no break-even?'}>
                  {beView.tip}
                </InfoTip>
              </span>
            )}
          </div>
          <p className="v2r-sentence" data-testid="results-sentence">
            {sentence}
          </p>
        </section>

        {result.abatable ? (
          <>
            <div ref={rulerRef} className="v2r-measure">
              <PriceRulerV2 width={rulerWidth} breakevenUsdPerT={be} priceUsdPerT={priceUsdPerT} ticks={ticks} />
            </div>

            <div className="v2r-grid">
              <section className="v2r-card v2r-econ" aria-labelledby="v2r-econ-title" data-testid="results-economics">
                <h2 id="v2r-econ-title" className="v2r-chart-title">
                  {ECONOMICS_TITLE}
                </h2>
                <dl className="v2r-econ-list">
                  <Row label={`Net present value at ${usdPrice(priceUsdPerT)}`} testId="econ-npv" value={usdM(npvShown * count)} />
                  <Row label="Return" testId="econ-irr" value={Number.isNaN(irrShown) ? DASH : pct(irrShown * count, 1)} />
                  <Row label="Pays back by" testId="econ-payback" value={result.paybackYear === null ? DASH : String(result.paybackYear)} />
                  <Row label="Build cost" testId="econ-capex" value={usdM(capexShown * count)} />
                  <Row label="Running cost a year" testId="econ-running" value={usdM(runningUsd)} />
                  <Row label="Credit revenue, year 1" testId="econ-credit-rev" value={usdM(year1?.creditRevUsd ?? 0)} />
                  <Row label="Power revenue, year 1" testId="econ-power-rev" value={usdM(year1?.energyRevUsd ?? 0)} />
                  <Row
                    label={`Credits over ${n} years, including after mining ends`}
                    testId="econ-credits"
                    value={tonnes(erShown * count)}
                  />
                  <Row label="Discount rate" testId="econ-discount" value={pct(runSettings.discountRate, 0)} />
                  <Row label="Crediting period" testId="econ-period" value={`${runSettings.creditingYears} years`} />
                  <Row
                    label="Global warming potential"
                    testId="econ-gwp"
                    value={gwpLabel(runSettings.gwp)}
                    tip={<InfoTip label="What is the global warming potential?">{GWP_TIP}</InfoTip>}
                  />
                </dl>
              </section>

              <RevealCard id="chart-closure" title={CLOSURE_TITLE} lede={closureLede(mine.name, priceFree.curve)} className="v2r-card--closure">
                {(width, elapsed) => (
                  <ClosureChart
                    width={width}
                    curve={priceFree.curve}
                    mineName={mine.name}
                    closureYear={input.closureYear}
                    breakevenUsdPerT={be}
                    markets={markets}
                    elapsedMs={elapsed}
                  />
                )}
              </RevealCard>

              <RevealCard id="chart-npv" title={NPV_TITLE} unit={NPV_UNIT}>
                {(width, elapsed) => (
                  <NpvChart
                    width={width}
                    points={npvPoints}
                    breakevenUsdPerT={be}
                    marks={npvMarks}
                    discountRate={runSettings.discountRate}
                    elapsedMs={elapsed}
                  />
                )}
              </RevealCard>

              <RevealCard
                id="chart-credits"
                title="Credits each year"
                unit="tonnes of CO2e"
                footer={
                  <Legend
                    label="Gas streams"
                    items={streams.map((k) => ({ key: k, label: STREAM_NAMES[k], colour: STREAM_COLOUR[k] }))}
                  />
                }
              >
                {(width, elapsed) => <CreditsChart width={width} result={result} elapsedMs={elapsed} />}
              </RevealCard>

              {w ? (
                <RevealCard
                  id="chart-waterfall"
                  title="What the break-even is made of"
                  unit="$ per tonne of credits"
                  footer={<p className="v2r-note">{waterfallNote(w.capexUsdPerT, w.energyUsdPerT)}</p>}
                >
                  {(width, elapsed) => <WaterfallChart width={width} waterfall={w} elapsedMs={elapsed} />}
                </RevealCard>
              ) : null}

              <RevealCard
                id="chart-structures"
                title="Who could pay for it"
                unit="break-even for each way of paying"
                footer={<p className="v2r-note">{whoPaysNote(finance)}</p>}
              >
                {(width, elapsed) => (
                  <StructuresChart width={width} finance={finance} priceUsdPerT={priceUsdPerT} elapsedMs={elapsed} />
                )}
              </RevealCard>

              {priceFree.tornado.baseUsdPerT !== null ? (
                <RevealCard
                  id="chart-tornado"
                  title="What moves the break-even most"
                  unit="one input at a time"
                  className="v2r-card--full"
                  footer={
                    <Legend
                      label="Chart key"
                      items={[
                        { key: 'low', label: 'Low value', colour: 'var(--stream-amm)' },
                        { key: 'high', label: 'High value', colour: 'var(--stream-drained)' },
                      ]}
                    />
                  }
                >
                  {(width, elapsed) => <TornadoChart width={width} tornado={priceFree.tornado} elapsedMs={elapsed} />}
                </RevealCard>
              ) : null}
            </div>
          </>
        ) : null}

        <p className="v2r-footnote" data-testid="results-footnote">
          {footnote(source)}
        </p>
      </div>
    </section>
  );
}
