import type {
  Constants,
  CostParams,
  MineInput,
  Result,
  Settings,
  StreamInput,
  StreamResult,
  TechLibrary,
  Warning,
  YearRow,
} from './types';
import { STREAM_KINDS } from './constants';
import { streamCashflow, type StreamCashflow } from './cashflow';
import {
  breakevenUsdPerT,
  irr,
  npv,
  paybackIndex,
  priceByYear,
  streamBreakevenUsdPerT,
  type ProjectComponents,
} from './finance';
import { buildupFlows } from './costs';
import { selectTech } from './technology';
import { designProject } from './design';
import { buildStreams } from './streams';
import { buildTimeline, type Timeline } from './timeline';

export interface ProjectFlows {
  components: ProjectComponents;
  cashflows: StreamCashflow[];
  /** The streams the flows are for: the input streams, or the cheapest project's (see `designProject`). */
  streams: StreamInput[];
  /** Set with `settings.projectDesign === 'cheapest'`: the break-even with every qualifying stream treated. */
  allStreamsBreakevenUsdPerT?: number | null;
}

/** Which streams the user pinned to a technology; the cheapest-project search keeps those as they are. */
export interface DesignContext {
  powerOfftake: boolean;
  fixedKinds: ReadonlySet<StreamInput['kind']>;
}

/** The design context of a mine: its power offtake and its technology overrides. */
export function designContext(mine: Pick<MineInput, 'powerOfftake' | 'techOverride'>): DesignContext {
  const fixed = Object.entries(mine.techOverride ?? {})
    .filter(([, t]) => t !== undefined)
    .map(([k]) => k as StreamInput['kind']);
  return { powerOfftake: mine.powerOfftake, fixedKinds: new Set(fixed) };
}

/**
 * The one place project flows are built; `evaluate`, `financing`, `waterfall`, `tornado` and `explain` all come here.
 * With `settings.projectDesign === 'cheapest'` the streams are first narrowed to the cheapest project
 * (`designProject`); `context` says which streams the user pinned (missing: none, with power offtake).
 * With `settings.costModel === 'buildup'` the cost build-up applies (needs `costs`); otherwise v1's all-in unit
 * costs: capex = (stream capex + monitoring) x (1 - grant).
 */
export function projectFlows(
  streams: StreamInput[],
  settings: Settings,
  tech: TechLibrary,
  constants: Constants,
  costs?: CostParams,
  context: DesignContext = { powerOfftake: true, fixedKinds: new Set() },
): ProjectFlows {
  if (settings.projectDesign !== 'cheapest') return flowsFor(streams, settings, tech, constants, costs);
  const design = designProject(
    streams,
    settings,
    tech,
    context.powerOfftake,
    context.fixedKinds,
    (candidate) => flowsFor(candidate, settings, tech, constants, costs).components,
  );
  return {
    ...flowsFor(design.streams, settings, tech, constants, costs),
    allStreamsBreakevenUsdPerT: design.allStreamsBreakevenUsdPerT,
  };
}

/** Project flows for exactly these streams. */
function flowsFor(
  streams: StreamInput[],
  settings: Settings,
  tech: TechLibrary,
  constants: Constants,
  costs?: CostParams,
): ProjectFlows {
  if (settings.costModel === 'buildup') {
    if (costs === undefined) {
      throw new Error('settings.costModel is "buildup" but no cost parameters were given (data/costs.json)');
    }
    return { ...buildupFlows(streams, settings, tech, constants, costs), streams };
  }
  const n = settings.creditingYears;
  const cashflows = streams.map((s) => streamCashflow(s, settings, tech, constants));
  const erTco2e = new Array<number>(n).fill(0);
  const energyRevUsd = new Array<number>(n).fill(0);
  const opexUsd = new Array<number>(n).fill(0);
  let capexUsd = tech.monitoring.capexUsd;
  for (const cf of cashflows) {
    capexUsd += cf.capexUsd;
    for (let i = 0; i < n; i++) {
      const row = cf.rows[i];
      erTco2e[i] += row.erTco2e;
      energyRevUsd[i] += row.energyRevUsd;
      opexUsd[i] += row.opexUsd;
    }
  }
  capexUsd *= 1 - settings.grantShare;
  const mrvUsd = Array.from(
    { length: n },
    (_, i) => settings.verificationCostUsdPerYr + (i === 0 ? settings.validationCostUsd : 0),
  );
  return { components: { capexUsd, erTco2e, energyRevUsd, opexUsd, mrvUsd }, cashflows, streams };
}

function dedupe(warnings: Warning[]): Warning[] {
  return [...new Set(warnings)];
}

/** Evaluate prepared streams. `evaluate` is the usual entry point; this one lets callers adjust streams first. */
export function evaluateStreams(
  inputStreams: StreamInput[],
  settings: Settings,
  tech: TechLibrary,
  constants: Constants,
  timeline: Timeline,
  costs?: CostParams,
  context?: DesignContext,
): Result {
  const n = settings.creditingYears;
  const flows = projectFlows(inputStreams, settings, tech, constants, costs, context);
  const { components: c, cashflows, streams } = flows;
  const price = priceByYear(settings.creditPriceUsdPerT, settings.priceEscalation, n);
  const netCreditUsdPerT = price.map((p) => p * (1 - settings.brokerShare) - settings.issuanceFeeUsdPerT);

  const cashUsd = [-c.capexUsd];
  const years: YearRow[] = [];
  let cumCashUsd = -c.capexUsd;
  for (let i = 0; i < n; i++) {
    const creditRevUsd = c.erTco2e[i] * netCreditUsdPerT[i];
    const cash = creditRevUsd + c.energyRevUsd[i] - c.opexUsd[i] - c.mrvUsd[i];
    cumCashUsd += cash;
    cashUsd.push(cash);
    const byStream = Object.fromEntries(STREAM_KINDS.map((k) => [k, { erTco2e: 0, ch4Mm3: 0 }])) as YearRow['byStream'];
    let ch4CapturedT = 0;
    streams.forEach((s, j) => {
      byStream[s.kind] = { erTco2e: cashflows[j].rows[i].erTco2e, ch4Mm3: s.ch4Mm3ByYear[i] };
      ch4CapturedT += cashflows[j].rows[i].ch4CapturedT;
    });
    years.push({
      year: timeline.calendarYears[i],
      erTco2e: c.erTco2e[i],
      ch4CapturedT,
      priceUsdPerT: price[i],
      creditRevUsd,
      energyRevUsd: c.energyRevUsd[i],
      opexUsd: c.opexUsd[i],
      mrvUsd: c.mrvUsd[i],
      cashUsd: cash,
      cumCashUsd,
      byStream,
    });
  }

  const streamResults: StreamResult[] = streams.map((s, j) => ({
    kind: s.kind,
    label: s.label,
    tech: s.tech,
    status: s.status,
    capexUsd: cashflows[j].capexUsd,
    erTotalTco2e: cashflows[j].rows.reduce((sum, y) => sum + y.erTco2e, 0),
    breakevenUsdPerT: streamBreakevenUsdPerT(cashflows[j], settings.discountRate),
    warnings: s.warnings,
  }));

  const payback = paybackIndex(cashUsd);
  const warnings = dedupe([
    ...(timeline.closureOutsideWindow ? (['closure_outside_window'] as Warning[]) : []),
    ...streams.flatMap((s) => s.warnings),
  ]);

  return {
    abatable: streams.some((s) => s.status === 'ok'),
    activeYears: timeline.activeYears,
    postYears: timeline.postYears,
    capexUsd: c.capexUsd,
    cashUsd,
    years,
    erTotalTco2e: c.erTco2e.reduce((a, b) => a + b, 0),
    erYear1Tco2e: c.erTco2e[0] ?? 0,
    breakevenUsdPerT: breakevenUsdPerT(c, settings),
    npvUsd: npv(cashUsd, settings.discountRate),
    irr: irr(cashUsd),
    paybackIndex: payback,
    paybackYear: payback === null ? null : settings.startYear - 1 + payback,
    streams: streamResults,
    warnings,
    ...(c.costs ? { costs: c.costs } : {}),
    ...(flows.allStreamsBreakevenUsdPerT !== undefined
      ? { allStreamsBreakevenUsdPerT: flows.allStreamsBreakevenUsdPerT }
      : {}),
  };
}

/**
 * Evaluate one mine: timeline, gas, technology, cash flows and finance (Appendix B1 to B5, Appendix G).
 * `costs` is required when `settings.costModel` is "buildup".
 */
export function evaluate(
  mine: MineInput,
  settings: Settings,
  tech: TechLibrary,
  constants: Constants,
  costs?: CostParams,
): Result {
  const timeline = buildTimeline(mine, settings);
  const streams = buildStreams(mine, settings, tech, timeline);
  return evaluateStreams(streams, settings, tech, constants, timeline, costs, designContext(mine));
}

/** Choices for drained gas the mine page offers: engines that make power, or a flare. */
export type DrainedChoice = 'power' | 'flare';

/** The input with no technology fixed for drained gas or gas after closure. */
function withoutDrainedChoice(mine: MineInput): MineInput {
  if (mine.techOverride === undefined) return mine;
  const { drained: _d, amm: _a, ...rest } = mine.techOverride;
  void _d;
  void _a;
  const next: MineInput = { ...mine };
  if (Object.keys(rest).length > 0) next.techOverride = rest;
  else delete next.techOverride;
  return next;
}

/**
 * The drained-gas choice the mine page starts on. With the cheapest project it is what that project gives drained
 * gas (or, when it leaves drained gas out, gas after closure); otherwise, or when the project treats neither, the
 * rule-table technology for the drained gas.
 */
export function defaultDrainedChoice(
  mine: MineInput,
  settings: Settings,
  tech: TechLibrary,
  constants: Constants,
  costs?: CostParams,
): DrainedChoice {
  if (settings.projectDesign === 'cheapest') {
    const r = evaluate(withoutDrainedChoice(mine), settings, tech, constants, costs);
    const pick = (kind: StreamInput['kind']) => r.streams.find((s) => s.kind === kind && s.status === 'ok')?.tech;
    const t = pick('drained') ?? pick('amm');
    if (t === 'power' || t === 'flare') return t;
  }
  const rule = selectTech('drained', mine.drainedConc, mine.powerOfftake, tech, mine.techOverride?.drained);
  return rule.tech === 'flare' ? 'flare' : 'power';
}

/**
 * The input for a drained-gas choice. With the cheapest project, the choice is fixed only when it differs from
 * `defaultChoice`, so the page's starting view is exactly the cheapest project; otherwise it is always fixed, for
 * drained gas and gas after closure alike.
 */
export function withDrainedChoice(
  mine: MineInput,
  settings: Pick<Settings, 'projectDesign'>,
  choice: DrainedChoice,
  defaultChoice: DrainedChoice,
): MineInput {
  if (settings.projectDesign === 'cheapest' && choice === defaultChoice) return withoutDrainedChoice(mine);
  return { ...mine, techOverride: { ...mine.techOverride, drained: choice, amm: choice } };
}
