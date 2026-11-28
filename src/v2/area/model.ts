/*
 * The state and company views (PLAN_V2_1 A3): which mines an area holds, how they sort, the counts by band, and the
 * map box to fit. Pure: no React, no browser.
 */
import type { MapBounds, MineV2 } from '../contracts';
import { MAP_AREA_MAX_WIDTH_SHARE } from '../motion/tokens';
import { COMPANY_NAMES, stateSlug, type AreaRef } from '../search/areas';

export type AreaSort = 'soonest' | 'name';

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
  const list = mines.filter((m) => m.company === ref.key);
  if (list.length === 0) return null;
  return { ref, title: COMPANY_NAMES[ref.key] ?? ref.key, subtitle: ref.key, mines: list };
}

/** Soonest run-out first, mines with no year last, then by name. */
export function sortMines(mines: readonly MineV2[], sort: AreaSort): MineV2[] {
  const copy = [...mines];
  if (sort === 'name') return copy.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  return copy.sort((a, b) => {
    const ay = a.runoutYear ?? Number.POSITIVE_INFINITY;
    const by = b.runoutYear ?? Number.POSITIVE_INFINITY;
    if (ay !== by) return ay < by ? -1 : 1;
    return a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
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

/**
 * The box the map fits for an area. A state uses its coal-state path (falling back to its mines); a company uses its
 * mines, and is `null` (the map stays put) when they span more than half of India's width.
 */
export function areaBounds(
  area: AreaView,
  coalStates: readonly { name: string; d: string }[],
  viewBox: readonly [number, number, number, number],
): MapBounds | null {
  if (area.ref.kind === 'state') {
    const path = coalStates.find((s) => stateSlug(s.name) === area.ref.key);
    return (path ? pathBounds(path.d) : null) ?? pointsBounds(area.mines);
  }
  const b = pointsBounds(area.mines);
  if (!b) return null;
  return b.x1 - b.x0 > viewBox[2] * MAP_AREA_MAX_WIDTH_SHARE ? null : b;
}
