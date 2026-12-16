// Step 7: the results dashboard. Every number on it traces to `evaluate`, `financing`, `waterfall`, `tornado` and
// `closureCurve`; these tests check the bindings at the defaults. jsdom has no IntersectionObserver, so the charts
// render fully drawn (the same path as reduced motion).
import { act, cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getConstants, getCosts, getTech } from '../../../src/data/load';
import { pct, tonnes, usdM, usdPerT } from '../../../src/lib/format';
import { evaluate } from '../../../src/model/evaluate';
import type { MineInput } from '../../../src/model/types';
import { getMineV2 } from '../../../src/v2/map/data';
import { waterfallRows } from '../../../src/v2/results/charts/WaterfallChart';
import { closureLede, crossoverLabel, flareZoneLabel, waterfallNote, whoPaysNote } from '../../../src/v2/results/copy';
import {
  parseResultsTestHash,
  resultsModel,
  ResultsTestRoute,
  ResultsV2,
  settingsAtPrice,
} from '../../../src/v2/results';
import golden from '../../golden/estimation_v2.json';
import design from '../../golden/design_v3.json';
import { V2_REFERENCE } from '../../v2reference';
import { MOONIDIH_WB2034 } from '../../../src/model/fixtures';

const MOONIDIH = 'bccl-moonidih';
// The bindings run on the v2 reference project (every qualifying stream), so the numbers match the v2 goldens. The
// v3 default, the cheapest project, is checked in tests/model/design.test.ts and in the last test below.
const settings = { ...settingsAtPrice(15), ...V2_REFERENCE };
// Moonidih on its v1 record (20 Mm3 of drained gas), as the v2 reference runs it.
const input: MineInput = { ...MOONIDIH_WB2034, id: MOONIDIH, name: 'Moonidih' };
const result = evaluate(input, settings, getTech(), getConstants(), getCosts());
const model = resultsModel(input, settings);

function renderMoonidih(patch: Partial<MineInput> = {}) {
  const i = { ...input, ...patch };
  const r = evaluate(i, settings, getTech(), getConstants(), getCosts());
  return render(
    <ResultsV2
      mine={getMineV2(MOONIDIH)!}
      input={i}
      result={r}
      source="record"
      priceUsdPerT={15}
      settings={settings}
      onEditInputs={() => {}}
    />,
  );
}

beforeEach(() => {
  window.location.hash = '#/';
});
afterEach(() => cleanup());

describe('bindings at the defaults (Moonidih record)', () => {
  it('headline, verdict and sentence come from evaluate', () => {
    renderMoonidih();
    expect(screen.getByTestId('results-breakeven').textContent).toBe(usdPerT(result.breakevenUsdPerT!));
    expect(screen.getByTestId('results-breakeven').textContent).toBe('$3.37');
    expect(screen.getByTestId('results-verdict').textContent).toBe('Covered at $15');
    expect(screen.getByTestId('results-sentence').textContent).toContain(usdM(result.npvUsd));
    expect(screen.getByTestId('results-sentence').textContent).toContain(String(result.paybackYear));
  });

  it('the economics card is NPV, return, payback, build cost, running cost, revenues, credits and the settings used', () => {
    renderMoonidih();
    const card = within(screen.getByTestId('results-economics'));
    const y1 = result.years[0];
    expect(card.getByTestId('econ-npv').textContent).toContain(usdM(result.npvUsd));
    expect(card.getByTestId('econ-irr').textContent).toContain(pct(result.irr, 1));
    expect(card.getByTestId('econ-payback').textContent).toContain(String(result.paybackYear));
    expect(card.getByTestId('econ-capex').textContent).toContain(usdM(result.capexUsd));
    expect(card.getByTestId('econ-running').textContent).toContain(usdM(y1.opexUsd + y1.mrvUsd));
    expect(card.getByTestId('econ-credit-rev').textContent).toContain(usdM(y1.creditRevUsd));
    expect(card.getByTestId('econ-power-rev').textContent).toContain(usdM(y1.energyRevUsd));
    expect(card.getByTestId('econ-credits').textContent).toBe(
      `Credits over ${result.years.length} years, including after mining ends${tonnes(result.erTotalTco2e)}`,
    );
    expect(card.getByTestId('econ-discount').textContent).toContain(pct(settings.discountRate, 0));
    expect(card.getByTestId('econ-period').textContent).toContain(`${settings.creditingYears} years`);
    expect(card.getByTestId('econ-gwp').textContent).toContain('28 (100-year, AR5)');
  });

  it('the NPV chart has nine prices from $0 to $40, marks $7, $11 and $15, and crosses zero at the break-even', () => {
    renderMoonidih();
    const card = screen.getByTestId('chart-npv');
    expect(card.querySelectorAll('.sr-only tbody tr')).toHaveLength(9);
    for (const p of [7, 11, 15]) expect(within(card).getByTestId(`npv-mark-${p}`)).toBeTruthy();
    expect(within(card).getByTestId('npv-zero').textContent).toBe('Break-even $3.37');
  });

  it('who could pay shows A to E from financing, and E is the 30% grant', () => {
    renderMoonidih();
    const value = (k: string) => screen.getByTestId(`structure-${k}-value`).textContent;
    expect(['A', 'B', 'C', 'D', 'E'].map(value)).toEqual(['$3.37', '$8.21', '$3.65', '$0.00', '$0.00']);
    for (const k of ['A', 'B', 'C', 'D'] as const) {
      expect(value(k)).toBe(usdPerT(model.finance[k].breakevenUsdPerT!));
    }
    // PLAN_V2_1 B4: E is below zero (−$0.91), so it shows $0.00, says why, and carries a tip with the margin.
    expect(model.finance.E.breakevenUsdPerT).toBeCloseTo(-0.91, 2);
    expect(screen.getByTestId('structure-E-free').textContent).toContain('Pays without credits');
    expect(within(screen.getByTestId('structure-E-free')).getByRole('tooltip', { hidden: true }).textContent).toBe(
      'The break-even is below zero: power sales cover all costs with $0.91 a tonne to spare, so any credit price is extra margin. A project that pays without credits may not qualify for them: a standard can rule the credits not additional.',
    );
    expect(screen.getByTestId('structure-E').textContent).toContain('A 30% grant');
    expect(screen.getByTestId('structure-D').textContent).toContain('A price floor of $10');
  });

  it('the closure chart labels the crossover from closureCurve (2031) and rings the mine', () => {
    renderMoonidih();
    expect(model.curve.crossoverYear).toBe(golden.closure_curve.moonidih_record.crossover_year);
    expect(screen.getByTestId('closure-crossover').textContent).toBe(crossoverLabel(2031));
    expect(screen.getByTestId('closure-flare-zone').getAttribute('aria-label')).toBe('Closing by 2030: a flare is cheaper');
    expect(screen.getByTestId('closure-mine-point').textContent).toBe('Moonidih, 2034: $3.37');
    expect(screen.getByTestId('closure-offscale').textContent).toBe('Values above $30 are clipped; see the table.');
    expect(screen.getByText(/Voluntary average \$7/)).toBeTruthy();
    expect(screen.getByText(/CCTS floor \(our estimate\) \$11/)).toBeTruthy();
  });

  it('the closure chart keeps clear of a missing crossover', () => {
    const curve = { ...model.curve, crossoverYear: null };
    expect(flareZoneLabel(curve)).toBe('To 2036: a flare is cheaper');
    expect(closureLede('X', curve)).toContain('A flare costs less than gas engines for every closing year to 2036.');
    expect(flareZoneLabel({ ...model.curve, crossoverYear: 2027 })).toBeNull();
  });

  it('the waterfall parts sum to the break-even, build cost first and power sold last', () => {
    const rows = waterfallRows(model.waterfall!);
    expect(rows[0].key).toBe('capex');
    expect(rows[rows.length - 1].key).toBe('energy');
    const sum = rows.reduce((s, r) => s + r.valueUsdPerT, 0);
    expect(sum).toBeCloseTo(result.breakevenUsdPerT!, 6);
    renderMoonidih();
    expect(screen.getByTestId('waterfall-total').textContent).toContain('$3.37');
    expect(waterfallNote(model.waterfall!.capexUsdPerT, model.waterfall!.energyUsdPerT)).toBe(
      'Power sold, $15.53 a tonne, pays for the whole build cost of $13.21 and some of the running costs.',
    );
    expect(waterfallNote(10, -2.5)).toBe('Power sold, $2.50 a tonne, cancels 25% of the build cost of $10.00.');
  });

  it('the tornado shows the six widest inputs, in order', () => {
    renderMoonidih();
    const keys = screen.getAllByTestId('tornado-row').map((el) => el.getAttribute('data-key'));
    expect(keys).toEqual(model.tornado.top6);
  });

  it('every chart has an aria-label and a hidden data table', () => {
    renderMoonidih();
    for (const id of ['chart-closure', 'chart-npv', 'chart-credits', 'chart-waterfall', 'chart-structures', 'chart-tornado']) {
      const card = screen.getByTestId(id);
      expect(card.querySelector('svg[role="img"]')?.getAttribute('aria-label')).toBeTruthy();
      expect(card.querySelector('.sr-only table caption')?.textContent).toBeTruthy();
    }
    expect(screen.getByTestId('chart-credits').querySelectorAll('.sr-only tbody tr')).toHaveLength(result.years.length);
  });

  it('copy follows the rules: no em dashes or arrows, and the who-pays line is built from numbers', () => {
    renderMoonidih();
    const text = screen.getByTestId('results-v2').textContent ?? '';
    expect(text).not.toMatch(/[—→]/);
    expect(whoPaysNote(model.finance)).toBe(
      'A developer needs $8.21 to earn its 15% return; a $10 floor covers the project on its own.',
    );
    expect(screen.getByText('Illustrative inputs')).toBeTruthy();
  });
});

describe('a mine with nothing to destroy', () => {
  it('shows the reason and no charts', () => {
    renderMoonidih({ drainedMm3PerYr: 0, vamConc: 0.0005, amm: undefined });
    expect(screen.getByTestId('results-verdict').textContent).toBe('Not abatable with these technologies');
    expect(screen.queryByTestId('chart-closure')).toBeNull();
    expect(screen.getByTestId('results-sentence').textContent).toMatch(/too dilute|no gas/);
  });
});

describe('the test route', () => {
  it('parses #/__results?m=...', () => {
    expect(parseResultsTestHash('#/__results?m=bccl-moonidih')).toEqual({
      mineId: MOONIDIH,
      priceUsdPerT: null,
      discountRate: null,
      showMini: true,
    });
    expect(parseResultsTestHash('#/__results?m=x&p=7&mini=0')).toEqual({ mineId: 'x', priceUsdPerT: 7, discountRate: null, showMini: false });
    expect(parseResultsTestHash('#/__results?m=x&pd=all&pp=100')).toEqual({
      mineId: 'x',
      priceUsdPerT: null,
      discountRate: null,
      showMini: true,
      projectDesign: 'all',
      powerPriceUsdPerMwh: 100,
    });
    expect(parseResultsTestHash('#/mine/bccl-moonidih')).toBeNull();
  });

  it('renders the AMP Colliery estimate at the defaults: 0.04 Mt underground, so it needs a high price', () => {
    act(() => {
      window.location.hash = '#/__results?m=bccl-amp-colliery';
    });
    render(<ResultsTestRoute />);
    const amp = design.cases['bccl-amp-colliery'].breakeven;
    expect(amp).toBeGreaterThan(15);
    expect(screen.getByTestId('results-breakeven').textContent).toBe(usdPerT(amp));
    expect(screen.getByTestId('results-verdict').textContent).toBe(`Short by ${usdPerT(amp - 15)} a tonne`);
    expect(screen.getByText('Estimated inputs')).toBeTruthy();
    expect(screen.queryByTestId('closure-crossover')).toBeNull();
    expect(screen.getByTestId('closure-mine-point').textContent).toBe(`AMP Colliery, mining past 2036: ${usdPerT(amp)}`);
  });
});
