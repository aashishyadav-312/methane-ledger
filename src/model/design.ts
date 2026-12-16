import type { Settings, StreamInput, Tech, TechLibrary } from './types';
import { breakevenUsdPerT, type ProjectComponents } from './finance';
import { meetsMinimum } from './technology';

/** How one stream can take part in a project. `null` leaves it out. */
type Option = Tech | null;

/**
 * The options a developer has for one stream:
 * - a stream that does not qualify (too dilute, no gas) stays as it is;
 * - a stream with a technology override, or whose destruction the law requires, stays in with its technology;
 * - ventilation air goes to an oxidiser or is left out;
 * - drained gas and gas after closure go to engines or a flare, where the gas is strong enough, or are left out.
 * The stream's own rule-table technology is always the first option, so ties keep the reference choice.
 */
function optionsFor(stream: StreamInput, powerOfftake: boolean, lib: TechLibrary, fixed: boolean): Option[] {
  if (stream.status !== 'ok' || stream.tech === null) return [stream.tech];
  if (fixed || stream.destructionMandated) return [stream.tech];
  if (stream.kind === 'vam') return [stream.tech, null];
  const other: Tech = stream.tech === 'power' ? 'flare' : 'power';
  const alternatives: Option[] = meetsMinimum(other, stream.concFraction, powerOfftake, lib) ? [other] : [];
  return [stream.tech, ...alternatives, null];
}

/** Every combination of options, one per stream, in order (the first is the rule-table project). */
function combinations(options: Option[][]): Option[][] {
  return options.reduce<Option[][]>((acc, opts) => acc.flatMap((combo) => opts.map((o) => [...combo, o])), [[]]);
}

/**
 * The streams of one project, with drained-gas equipment reused after closure: when drained gas and gas after closure
 * go to the same technology, the after-closure stream pays only for capacity above the drained-gas capacity. The two
 * never run in the same year (drained gas stops at closure, after-closure gas starts the year after).
 */
export function applyChoice(streams: StreamInput[], choice: Option[]): StreamInput[] {
  const chosen = streams.map((s, i): StreamInput => {
    const option = choice[i];
    if (s.status !== 'ok' || s.tech === null) return s;
    if (option === null) return { ...s, tech: null, status: 'left_out', warnings: [] };
    return { ...s, tech: option };
  });
  const drained = chosen.find((s) => s.kind === 'drained' && s.status === 'ok');
  return chosen.map((s) => {
    if (s.kind !== 'amm' || s.status !== 'ok' || !drained || drained.tech !== s.tech) return s;
    return { ...s, reusedCapacityMm3PerYr: Math.max(...drained.ch4Mm3ByYear) * drained.captureEff };
  });
}

export interface ProjectDesignResult {
  /** The streams of the cheapest project: left-out streams carry status `left_out`. */
  streams: StreamInput[];
  /** Break-even with every qualifying stream on its rule-table technology (with equipment reuse). */
  allStreamsBreakevenUsdPerT: number | null;
}

/**
 * The cheapest project at a mine (`settings.projectDesign === 'cheapest'`). A developer treats a stream only if it
 * lowers the break-even, and picks engines or a flare for drained gas by the same test. Every combination of
 * options (at most 3 x 2 x 3 = 18) is costed with `componentsOf`, and the one with the lowest break-even credit
 * price wins; on a tie the earlier one (more streams, rule-table technology) wins. Drained-gas equipment is
 * reused after closure in every combination.
 *
 * `fixedKinds`: streams the user pinned with a technology override; they always stay in with that technology.
 */
export function designProject(
  streams: StreamInput[],
  settings: Settings,
  lib: TechLibrary,
  powerOfftake: boolean,
  fixedKinds: ReadonlySet<StreamInput['kind']>,
  componentsOf: (streams: StreamInput[]) => ProjectComponents,
): ProjectDesignResult {
  const options = streams.map((s) => optionsFor(s, powerOfftake, lib, fixedKinds.has(s.kind)));
  const reference = applyChoice(
    streams,
    streams.map((s) => s.tech),
  );
  const allStreamsBreakevenUsdPerT = breakevenUsdPerT(componentsOf(reference), settings);

  let best: { streams: StreamInput[]; breakeven: number } | null =
    allStreamsBreakevenUsdPerT === null ? null : { streams: reference, breakeven: allStreamsBreakevenUsdPerT };
  for (const choice of combinations(options).slice(1)) {
    const candidate = applyChoice(streams, choice);
    if (!candidate.some((s) => s.status === 'ok')) continue;
    const breakeven = breakevenUsdPerT(componentsOf(candidate), settings);
    if (breakeven === null) continue;
    if (best === null || breakeven < best.breakeven - 1e-9) best = { streams: candidate, breakeven };
  }
  return { streams: best?.streams ?? reference, allStreamsBreakevenUsdPerT };
}
