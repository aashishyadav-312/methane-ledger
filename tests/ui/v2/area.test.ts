import { describe, expect, it } from 'vitest';
import minesV2 from '../../../src/generated/v2/mines_v2.json';
import districts from '../../../src/generated/v2/districts_v2.json';
import { parseHash } from '../../../src/app/router';
import { areaBounds, atLeast, bandCounts, DEFAULT_SORT, nextSort, resolveArea, sortMines } from '../../../src/v2/area/model';
import { closureYTarget, quantile } from '../../../src/v2/results/charts/ClosureChart';
import { breakevenView } from '../../../src/v2/results/breakeven';
import type { MineV2 } from '../../../src/v2/contracts';

const mines = minesV2.mines as unknown as MineV2[];

describe('areas', () => {
  it('parses the state and company routes', () => {
    expect(parseHash('#/state/maharashtra').route).toEqual({ name: 'state', slug: 'maharashtra' });
    expect(parseHash('#/company/bccl').route).toEqual({ name: 'company', code: 'BCCL' });
  });

  it('resolves a state and a company, and nothing for an unknown one', () => {
    expect(resolveArea({ kind: 'state', key: 'maharashtra' }, mines)!.mines).toHaveLength(49);
    expect(resolveArea({ kind: 'company', key: 'BCCL' }, mines)!.mines).toHaveLength(31);
    expect(resolveArea({ kind: 'state', key: 'atlantis' }, mines)).toBeNull();
  });

  it('sorts by a column, years with no value last, and flips on a second click', () => {
    const area = resolveArea({ kind: 'state', key: 'maharashtra' }, mines)!;
    const soonest = sortMines(area.mines, DEFAULT_SORT).map((m) => m.runoutYear ?? Infinity);
    expect(soonest).toEqual([...soonest].sort((a, b) => a - b));
    const desc = sortMines(area.mines, nextSort(DEFAULT_SORT, 'runout'));
    const finite = desc.filter((m) => m.runoutYear !== null).map((m) => m.runoutYear!);
    expect(finite).toEqual([...finite].sort((a, b) => b - a));
    expect(desc.at(-1)!.runoutYear === null || desc.every((m) => m.runoutYear !== null)).toBe(true);
    const names = sortMines(area.mines, { key: 'name', dir: 'asc' }).map((m) => m.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    expect(nextSort({ key: 'name', dir: 'asc' }, 'company')).toEqual({ key: 'company', dir: 'asc' });
  });

  it('counts mines by band', () => {
    const area = resolveArea({ kind: 'state', key: 'maharashtra' }, mines)!;
    const counts = bandCounts(area.mines);
    expect(counts.reduce((s, b) => s + b.count, 0)).toBe(49);
    expect(counts[0]).toMatchObject({ band: 'by2031', label: 'close by 2031' });
  });

  it('fits the cluster of mines with a minimum size, and leaves a spread-out company alone', () => {
    const state = resolveArea({ kind: 'state', key: 'maharashtra' }, mines)!;
    const b = areaBounds(state, [0, 0, 906, 1016])!;
    expect(b.x1 - b.x0).toBeGreaterThanOrEqual(36);
    expect(atLeast({ x0: 10, y0: 10, x1: 11, y1: 12 }, 36)).toEqual({ x0: -7.5, y0: -7, x1: 28.5, y1: 29 });
    const wide = resolveArea({ kind: 'company', key: 'ECL' }, mines)!;
    const eclWidth = Math.max(...wide.mines.map((m) => m.x)) - Math.min(...wide.mines.map((m) => m.x));
    expect(areaBounds(wide, [0, 0, eclWidth / 0.6, 1016])).toBeNull();
  });

  it('has district boundaries for every coal state', () => {
    for (const s of resolveStates()) expect(districts.states[s as keyof typeof districts.states]?.length, s).toBeGreaterThan(5);
  });
});

function resolveStates(): string[] {
  return [...new Set(mines.map((m) => m.state))];
}

describe('closure chart axis (PLAN_V2_1 B7)', () => {
  it('tops out at $30 at least, 1.25 times the break-even, or the 25th percentile, up to $200', () => {
    expect(closureYTarget([5, 6, 7], 3)).toBe(30);
    expect(closureYTarget([5, 6, 7], 40)).toBe(50);
    expect(closureYTarget([60, 70, 80, 90], 3)).toBe(67.5);
    expect(closureYTarget([500, 600, 700], 400)).toBe(200);
    expect(quantile([1, 2, 3, 4, 5], 0.25)).toBe(2);
  });
});

describe('break-even display (PLAN_V2_1 B4)', () => {
  const ok = { abatable: true, streams: [], warnings: [] };
  it('shows a negative break-even as $0.00 with a label and the margin', () => {
    expect(breakevenView(-0.91, ok)).toMatchObject({
      kind: 'free',
      text: '$0.00',
      label: 'Pays without credits',
      tip: 'The break-even is below zero: power sales cover all costs with $0.91 a tonne to spare, so any credit price is extra margin. A project that pays without credits may not qualify for them: a standard can rule the credits not additional.',
    });
  });
  it('shows a plain value, and says why there is none', () => {
    expect(breakevenView(3.37, ok)).toMatchObject({ kind: 'value', text: '$3.37' });
    expect(breakevenView(null, ok)).toMatchObject({ kind: 'none', text: 'No break-even' });
    expect(breakevenView(null, { ...ok, abatable: false }).kind).toBe('none');
  });
});

describe('company areas for owners that are not Coal India (v3)', () => {
  it('resolves "Tata Steel" from the upper-cased route key', () => {
    const route = parseHash('#/company/Tata%20Steel').route as { name: 'company'; code: string };
    const area = resolveArea({ kind: 'company', key: route.code }, mines)!;
    expect(area.title).toBe('Tata Steel');
    expect(area.subtitle).toBe('Company');
    expect(area.mines.every((m) => m.company === 'Tata Steel')).toBe(true);
    expect(resolveArea({ kind: 'company', key: 'SCCL' }, mines)!.title).toBe('Singareni Collieries');
  });
});
