/*
 * "Find a mine": which mines the model can help, and which of them pay at a buyer's price. Pure: no React.
 *
 * One model run per mine (the Compare page's `modelMines`, about 30 ms for every mine), so the list, the map and the
 * mine panel agree on every break-even. A mine the model cannot run says why, in plain words.
 */
import { pickMineInput } from '../../data/estimation';
import type { Overrides } from '../../state/session';
import type { MineId, MineV2 } from '../contracts';
import { compareBase, modelMines } from '../pages/compare/entries';
import { estimateOverridesFor } from '../pages/estimateOverrides';
import { DILUTE_FALLBACK, type Capture, type CaptureIndex } from './filters';


/** Every mine's capture status at the default market settings, with any uploaded values laid over them. */
export function buildCaptureIndex(mines: readonly MineV2[], overrides: Overrides): CaptureIndex {
  const base = compareBase(overrides);
  const set = modelMines(base, base.defaults, overrides, mines);
  const byId = new Map<MineId, Capture>();
  for (const r of set.rows) byId.set(r.id, { kind: 'works', breakevenUsdPerT: r.breakevenUsdPerT, source: r.source === 'record' ? 'record' : 'estimate' });
  for (const m of mines) {
    if (byId.has(m.id)) continue;
    const picked = pickMineInput(m.id, estimateOverridesFor(m.id, overrides), base.settings);
    if (picked?.status === 'no_output') byId.set(m.id, { kind: 'no_output', reason: picked.reason ?? 'No recent output.' });
    else if (m.type === 'OC') byId.set(m.id, { kind: 'opencast', reason: picked?.reason ?? DILUTE_FALLBACK });
    else byId.set(m.id, { kind: 'dilute', reason: picked?.reason ?? DILUTE_FALLBACK });
  }
  return { byId, defaultPriceUsdPerT: base.defaults.priceUsdPerT };
}

let cached: { mines: readonly MineV2[]; overrides: Overrides; index: CaptureIndex } | null = null;

/** The index for these mines and overrides, built once per pair. */
export function captureIndex(mines: readonly MineV2[], overrides: Overrides): CaptureIndex {
  if (cached && cached.mines === mines && cached.overrides === overrides) return cached.index;
  cached = { mines, overrides, index: buildCaptureIndex(mines, overrides) };
  return cached.index;
}

