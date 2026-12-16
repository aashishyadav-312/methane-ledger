/*
 * The state and company views (PLAN_V2_1 A3): which mines an area holds, how they sort, the counts by band, and the
 * map box to fit. Pure: no React, no browser.
 */
import type { MapBounds, MineV2 } from '../contracts';
import { MAP_AREA_MAX_WIDTH_SHARE, MAP_AREA_MIN_BOX } from '../motion/tokens';
import { COMPANY_NAMES, stateSlug, type AreaRef } from '../search/areas';

export type AreaSortKey = 'name' | 'company' | 'type' | 'runout' | 'closure';
export type SortDir = 'asc' | 'desc';
export interface AreaSort {
  key: AreaSortKey;
  dir: SortDir;
}

/** Closing soonest first: the view opens sorted by run-out year, soonest at the top. */
export const DEFAULT_SORT: AreaSort = { key: 'runout', dir: 'asc' };

/** The sort a click on a column head gives: the same column flips its direction, another starts ascending. */
export function nextSort(now: AreaSort, key: AreaSortKey): AreaSort {
  return now.key === key ? { key, dir: now.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' };
}

export interface AreaView {
  ref: AreaRef;
  /** "Maharashtra" or "Bharat Coking Coal". */
  title: string;
  /** "BCCL" for a company, "state" for a state: the small line under the title. */
  subtitle: string;
  mines: MineV2[];
}

/** The state or company a route names, or null when no mine belongs to it. */
export function resolveArea(
  ref: AreaRef,
  mines: readonly MineV2[],
): AreaView | null {
  if (ref.kind === 'state') {
    const list = mines.filter((m) => stateSlug(m.state) === ref.key);
    if (list.length === 0) return null;
    return { ref, title: list[0].state, subtitle: 'State', mines: list };
  }
  // The route upper-cases the key (`#/company/bccl` works), so "Tata Steel" arrives as "TATA STEEL".
  const list = mines.filter((m) => m.company.toUpperCase() === ref.key.toUpperCase());
  if (list.length === 0) return null;
  const code = list[0].company;
  const full = COMPANY_NAMES[code] ?? code;
  return { ref, title: full, subtitle: full === code ? 'Company' : code, mines: list };
}

const byName = (a: MineV2, b: MineV2) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id);

/** A mine's year for a year column; null when it has none. */
function yearOf(m: MineV2, key: 'runout' | 'closure'): number | null {
  return key === 'runout' ? m.runoutYear : (m.expectedClosureYear ?? null);
}

/**
 * The mines in a column's order. A year column puts mines with no year last, whichever way it runs; ties go by name,
 * always A to Z.
 */
export function sortMines(mines: readonly MineV2[], sort: AreaSort): MineV2[] {
  const sign = sort.dir === 'asc' ? 1 : -1;
  const copy = [...mines];
  return copy.sort((a, b) => {
    if (sort.key === 'runout' || sort.key === 'closure') {
      const ay = yearOf(a, sort.key);
      const by = yearOf(b, sort.key);
      if (ay !== by) {
        if (ay === null) return 1;
        if (by === null) return -1;
        return sign * (ay - by) || byName(a, b);
      }
      return byName(a, b);
    }
    const text = (m: MineV2) => (sort.key === 'name' ? m.name : sort.key === 'company' ? m.company : m.type);
    return sign * text(a).localeCompare(text(b)) || byName(a, b);
  });
}

export interface BandCount {
  band: MineV2['band'];
  count: number;
  /** "close by 2031": what follows the number. */
  label: string;
}

const BAND_ORDER: MineV2['band'][] = ['by2031', 'by2036', 'by2050', 'after2050', 'nodate'];

/** Counts by band, soonest band first; bands with no mine are left out. */
export function bandCounts(mines: readonly MineV2[]): BandCount[] {
  const labels: Record<MineV2['band'], string> = {
    by2031: 'close by 2031',
    by2036: 'by 2036',
    by2050: 'by 2050',
    after2050: 'after 2050',
    nodate: 'with no date',
  };
  return BAND_ORDER.map((band) => ({ band, count: mines.filter((m) => m.band === band).length, label: labels[band] })).filter(
    (b) => b.count > 0,
  );
}

/** The bounding box of every coordinate pair in an absolute `M`/`L`/`Z` path. */
export function pathBounds(d: string): MapBounds | null {
  const nums = d.match(/-?\d+(?:\.\d+)?/g);
  if (!nums || nums.length < 2) return null;
  const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (let i = 0; i + 1 < nums.length; i += 2) {
    const x = Number(nums[i]);
    const y = Number(nums[i + 1]);
    b.x0 = Math.min(b.x0, x);
    b.x1 = Math.max(b.x1, x);
    b.y0 = Math.min(b.y0, y);
    b.y1 = Math.max(b.y1, y);
  }
  return b;
}

export function pointsBounds(points: readonly { x: number; y: number }[]): MapBounds | null {
  if (points.length === 0) return null;
  return {
    x0: Math.min(...points.map((p) => p.x)),
    y0: Math.min(...points.map((p) => p.y)),
    x1: Math.max(...points.map((p) => p.x)),
    y1: Math.max(...points.map((p) => p.y)),
  };
}

/** Grows a box to at least `min` map units each way, about its centre. */
export function atLeast(b: MapBounds, min: number): MapBounds {
  const grow = (lo: number, hi: number): [number, number] =>
    hi - lo >= min ? [lo, hi] : [(lo + hi) / 2 - min / 2, (lo + hi) / 2 + min / 2];
  const [x0, x1] = grow(b.x0, b.x1);
  const [y0, y1] = grow(b.y0, b.y1);
  return { x0, y0, x1, y1 };
}

/**
 * The box the map fits for an area: the cluster of its mines, not the whole state, so the view is not mostly empty
 * land. A company whose mines span more than half of India's width is `null` (the map stays put).
 */
export function areaBounds(area: AreaView, viewBox: readonly [number, number, number, number]): MapBounds | null {
  const b = pointsBounds(area.mines);
  if (!b) return null;
  if (area.ref.kind === 'company' && b.x1 - b.x0 > viewBox[2] * MAP_AREA_MAX_WIDTH_SHARE) return null;
  return atLeast(b, MAP_AREA_MIN_BOX);
}

/** The state's own path, for its boundary line; null for a company or an unknown state. */
export function statePathD(area: AreaView, coalStates: readonly { name: string; d: string }[]): string | null {
  if (area.ref.kind !== 'state') return null;
  return coalStates.find((s) => stateSlug(s.name) === area.ref.key)?.d ?? null;
}
