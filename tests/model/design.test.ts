import { describe, expect, test } from 'vitest';
import { evaluate, type MineInput, type Result, type Settings } from '../../src/model';
import { closureCurve } from '../../src/model/closureCurve';
import { pickMineInput } from '../../src/data/estimation';
import { getConstants, getCosts, getDefaultSettings, getMineInput, getTech } from '../../src/data/load';
import { expectGolden } from './helpers';
import golden from '../golden/design_v3.json';

// The cheapest project (settings.projectDesign = 'cheapest'): reference/ref_v3.py, goldens tests/golden/design_v3.json.

interface Case {
  breakeven: number;
  all_streams_breakeven: number;
  capex: number;
  er_total: number;
  npv_at_15: number;
  streams: Record<'drained' | 'vam' | 'amm', string | null>;
}
const cases = golden.cases as unknown as Record<string, Case>;

const settings: Settings = getDefaultSettings();
const tech = getTech();
const constants = getConstants();
const costs = getCosts();
const run = (input: MineInput, patch: Partial<Settings> = {}): Result =>
  evaluate(input, { ...settings, ...patch }, tech, constants, costs);

function check(label: string, r: Result, g: Case) {
  expectGolden(r.breakevenUsdPerT, g.breakeven, 'usdPerT', `${label} break-even`);
  expectGolden(r.allStreamsBreakevenUsdPerT, g.all_streams_breakeven, 'usdPerT', `${label} all-streams break-even`);
  expectGolden(r.capexUsd, g.capex, 'usd', `${label} capex`);
  expectGolden(r.erTotalTco2e, g.er_total, 'tco2e', `${label} reductions`);
  expectGolden(r.npvUsd, g.npv_at_15, 'usd', `${label} NPV at $15`);
  for (const kind of ['drained', 'vam', 'amm'] as const) {
    const s = r.streams.find((x) => x.kind === kind);
    const used = s && s.status === 'ok' ? s.tech : null;
    expect(used, `${label} ${kind}`).toBe(g.streams[kind]);
  }
}

describe('the cheapest project matches the v3 reference', () => {
  test('the default settings ask for the cheapest project', () => {
    expect(settings.projectDesign).toBe('cheapest');
  });

  for (const year of [2034, 2030, 2027]) {
    test(`Moonidih record closing in ${year}`, () => {
      const input = getMineInput('bccl-moonidih', { closureYear: year })!;
      check(`Moonidih ${year}`, run(input), cases[`moonidih_record_${year}`]);
    });
  }

  for (const id of Object.keys(cases).filter((k) => !k.startsWith('moonidih_record'))) {
    test(`${id} estimate`, () => {
      const picked = pickMineInput(id)!;
      expect(picked.source).toBe('estimate');
      check(id, run(picked.input!), cases[id]);
    });
  }

  test('Moonidih closure curve with drained and after-closure gas pinned to power or a flare', () => {
    const input = getMineInput('bccl-moonidih')!;
    const curve = closureCurve(input, settings, tech, constants, costs);
    const g = golden.moonidih_record_curve as Record<'power' | 'flare', Record<string, number>>;
    curve.years.forEach((y, i) => {
      expectGolden(curve.power[i], g.power[String(y)], 'usdPerT', `power ${y}`);
      expectGolden(curve.flare[i], g.flare[String(y)], 'usdPerT', `flare ${y}`);
    });
  });
});

describe('the cheapest project, by rule', () => {
  const input = getMineInput('bccl-moonidih')!;

  test('is never dearer than treating every stream, and says what treating them all would cost', () => {
    for (const id of ['bccl-amp-colliery', 'ecl-jhanjra-project-colliery', 'ecl-tilaboni-colliery', 'ecl-bankola-colliery']) {
      const r = run(pickMineInput(id)!.input!);
      expect(r.breakevenUsdPerT!).toBeLessThanOrEqual(r.allStreamsBreakevenUsdPerT! + 1e-9);
    }
  });

  test('a left-out stream earns nothing and costs nothing', () => {
    const r = run(input);
    const vam = r.streams.find((s) => s.kind === 'vam')!;
    expect(vam.status).toBe('left_out');
    expect(vam.capexUsd).toBe(0);
    expect(vam.erTotalTco2e).toBe(0);
    expect(r.years.every((y) => y.byStream.vam.erTco2e === 0)).toBe(true);
    expect(r.warnings).not.toContain('needs_enrichment');
  });

  test('after closure the drained-gas engines are reused, so the after-closure stream buys almost nothing', () => {
    const cheapest = run(input);
    const all = run(input, { projectDesign: 'all' });
    const amm = (r: Result) => r.streams.find((s) => s.kind === 'amm')!.capexUsd;
    expect(amm(all)).toBeGreaterThan(1e6);
    expect(amm(cheapest)).toBe(0);
  });

  test('a technology the user picks is kept: the stream stays in with that technology', () => {
    const r = run({ ...input, techOverride: { vam: 'rto' } });
    expect(r.streams.find((s) => s.kind === 'vam')!.status).toBe('ok');
  });

  test('projectDesign "all" is the v2 reference model', () => {
    const r = run(input, { projectDesign: 'all' });
    expect(r.allStreamsBreakevenUsdPerT).toBeUndefined();
    expect(r.streams.every((s) => s.status !== 'left_out')).toBe(true);
  });
});
