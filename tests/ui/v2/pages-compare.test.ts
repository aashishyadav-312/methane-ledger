import { describe, expect, it } from 'vitest';
import golden from '../../golden/estimation_v2.json';
import design from '../../golden/design_v3.json';
import { estimateById } from '../../../src/data/estimation';
import { evaluate } from '../../../src/model';
import {
  REST_BAR_ID,
  SEPARATE_BARS,
  compareBase,
  headlineFor,
  headlineSentence,
  modelMines,
  paysAt,
  subsidiaryCounts,
  supplyBarsV2,
} from '../../../src/v2/pages/compare/entries';
import { estimateKey } from '../../../src/v2/pages/estimateOverrides';
import type { Overrides } from '../../../src/state/session';

const NONE: Overrides = {};
const base = compareBase(NONE);
const view = (priceUsdPerT: number) => ({ ...base.defaults, priceUsdPerT });
const set = modelMines(base, view(15), NONE);
// The v2 reference treats every qualifying stream; its goldens (estimation_v2.json) are checked against this set.
const baseAll = { ...base, settings: { ...base.settings, projectDesign: 'all' as const } };
const setAll = modelMines(baseAll, view(15), NONE);

describe('modelMines', () => {
  it('models 62 mines: 61 estimated and Moonidih from its record', () => {
    console.info(`rows ${set.rows.length}, not abatable ${set.notAbatableCount}, no output ${set.noOutputCount}`);
    expect(set.mineCount).toBe(golden.summary.mines);
    expect(set.rows).toHaveLength(golden.summary.by_status.ok);
    expect(set.rows.filter((r) => r.source === 'record').map((r) => r.id)).toEqual(['bccl-moonidih']);
    expect(set.noOutputCount).toBe(golden.summary.by_status.no_output);
  });

  it('is sorted cheapest first: AMP Colliery, then Moonidih from its record (cheapest project, v3 goldens)', () => {
    const be = set.rows.map((r) => r.breakevenUsdPerT);
    expect(be).toEqual([...be].sort((a, b) => a - b));
    expect(set.rows[0].name).toBe('AMP Colliery');
    expect(set.rows[0].breakevenUsdPerT).toBeCloseTo(design.cases['bccl-amp-colliery'].breakeven, 2);
    expect(set.rows[1].id).toBe('bccl-moonidih');
    expect(set.rows[1].breakevenUsdPerT).toBeCloseTo(design.cases.moonidih_record_2034.breakeven, 2);
  });

  it('treating every stream reproduces the v2 order: Moonidih from its record, then AMP Colliery', () => {
    expect(setAll.rows[0].id).toBe('bccl-moonidih');
    expect(setAll.rows[1].name).toBe('AMP Colliery');
    expect(setAll.rows[1].breakevenUsdPerT).toBeCloseTo(Number(golden.summary.cheapest[0][1]), 2);
  });

  it('the cheapest project is never dearer than treating every stream', () => {
    const all = new Map(setAll.rows.map((r) => [r.id, r.breakevenUsdPerT]));
    for (const r of set.rows) expect(r.breakevenUsdPerT).toBeLessThanOrEqual(all.get(r.id)! + 1e-9);
  });

  it('uses the record for Moonidih, which is cheaper than its estimate', () => {
    const moonidih = set.rows.find((r) => r.id === 'bccl-moonidih')!;
    expect(moonidih.source).toBe('record');
    const estimate = estimateById('bccl-moonidih')!;
    const est = evaluate(estimate.input!, baseAll.settings, base.tech, base.constants, base.costs);
    expect(est.breakevenUsdPerT).toBeCloseTo(11.77, 2);
    expect(moonidih.breakevenUsdPerT).toBeLessThan(est.breakevenUsdPerT!);
  });

  it('matches the golden counts when Moonidih is taken from its estimate', () => {
    const rows = setAll.rows.map((r) => {
      if (r.id !== 'bccl-moonidih') return r.breakevenUsdPerT;
      const e = estimateById('bccl-moonidih')!;
      return evaluate(e.input!, baseAll.settings, base.tech, base.constants, base.costs).breakevenUsdPerT!;
    });
    expect(rows.filter((b) => b <= 15)).toHaveLength(golden.summary.pays_at_15);
    expect(rows.filter((b) => b <= 7)).toHaveLength(golden.summary.pays_at_7);
  });

  it('pays at 15 for 7 mines; at 7 for 4 (cheapest project)', () => {
    expect(set.rows.filter((r) => paysAt(r, 15))).toHaveLength(7);
    expect(set.rows.filter((r) => paysAt(r, 7)).map((r) => r.name)).toEqual([
      'AMP Colliery',
      'Moonidih',
      'Jhanjra Project Colliery',
      'NAKC',
    ]);
  });

  it('an uploaded degree and methane value replace the estimate for that mine', () => {
    const overrides: Overrides = { [estimateKey('bccl-amp-colliery', 'degree')]: 1 };
    const changed = modelMines(base, view(15), overrides);
    expect(changed.rows.find((r) => r.id === 'bccl-amp-colliery')?.breakevenUsdPerT).not.toBeCloseTo(
      set.rows[0].breakevenUsdPerT,
      2,
    );
  });
});

describe('headline and bars', () => {
  it('builds the computed sentence', () => {
    const h = headlineFor(set.rows, 15, 10);
    expect(h.paying).toBe(7);
    expect(headlineSentence(h, '$15', 'mines')).toMatch(/^At \$15 a tonne, 7 of 62 mines break even, cutting \d+\.\d{2} MtCO2e over 10 years\.$/);
    expect(headlineSentence(headlineFor(set.rows, -2, 10), '-$2.00', 'mines')).toBe(
      'At -$2.00 a tonne, none of the 62 mines break even.',
    );
  });

  it('labels the 10 cheapest bars and stacks them left to right', () => {
    const bars = supplyBarsV2(set.rows, 15);
    expect(bars.filter((b) => b.labelled && b.group === undefined)).toHaveLength(10);
    expect(bars[1].startTco2e).toBeCloseTo(bars[0].erTco2e, 6);
  });

  it('counts mines by subsidiary', () => {
    const counts = subsidiaryCounts(set.rows);
    expect(counts.reduce((s, c) => s + c.count, 0)).toBe(set.rows.length);
  });
});

describe('the grouped bar', () => {
  it('draws the cheapest mines one by one and groups the rest into one bar', () => {
    const bars = supplyBarsV2(set.rows, 15);
    expect(bars).toHaveLength(SEPARATE_BARS + 1);
    const rest = bars[bars.length - 1];
    expect(rest.id).toBe(REST_BAR_ID);
    expect(rest.opens).toBe(false);
    expect(rest.group?.count).toBe(set.rows.length - SEPARATE_BARS);
    expect(rest.breakevenUsdPerT).toBe(set.rows[SEPARATE_BARS].breakevenUsdPerT);
    expect(rest.group?.maxBreakevenUsdPerT).toBe(set.rows[set.rows.length - 1].breakevenUsdPerT);
    const total = set.rows.reduce((sum, r) => sum + r.erTotalTco2e, 0);
    expect(rest.startTco2e + rest.erTco2e).toBeCloseTo(total, 3);
  });

  it('never groups a mine that pays at the price', () => {
    const bars = supplyBarsV2(set.rows, 200);
    const paying = set.rows.filter((r) => paysAt(r, 200)).length;
    expect(bars.filter((b) => b.group === undefined)).toHaveLength(paying);
    expect(bars.every((b) => b.group === undefined || !b.pays)).toBe(true);
  });

  it('does not group when only a few mines are left', () => {
    const bars = supplyBarsV2(set.rows.slice(0, SEPARATE_BARS + 1), 15);
    expect(bars.some((b) => b.group !== undefined)).toBe(false);
  });
});
