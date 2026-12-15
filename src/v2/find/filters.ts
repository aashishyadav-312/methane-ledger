/*
 * "Find a mine" filters and their link (`#/find?show=pays&p=15&state=Jharkhand&type=UG`). Light: the home imports it
 * before the model loads.
 */
import settingsJson from '../../../data/settings.default.json';
import type { MineId, MineV2 } from '../contracts';

export const DILUTE_FALLBACK = 'The gas is too dilute for any technology in the model.';

/** The model's default credit price, US$ per tCO2e (`data/settings.default.json`). */
export const DEFAULT_PRICE_USD_PER_T: number = settingsJson.creditPriceUsdPerT.value;

export type ShowFilter = 'all' | 'works' | 'pays';
export type TypeFilter = MineV2['type'] | null;

export interface FindFilters {
  show: ShowFilter;
  /** The buyer's price, US$ per tCO2e. */
  priceUsdPerT: number;
  /** A state's name, or null for every state. */
  state: string | null;
  type: TypeFilter;
}

/** Query keys of `#/find`. `p` is the mine page's own price key, so the price carries into a mine. */
export const FIND_KEYS = { show: 'show', price: 'p', state: 'state', type: 'type' } as const;

/** Prices the field accepts, US$ per tCO2e (the mine panel's own range). */
export const FIND_PRICE_RANGE = { min: 0, max: 200 } as const;

const SHOWS: readonly ShowFilter[] = ['all', 'works', 'pays'];
const TYPES: readonly MineV2['type'][] = ['UG', 'OC', 'Mixed'];

export function decodeFilters(
  query: URLSearchParams,
  states: readonly string[],
  defaultPriceUsdPerT: number = DEFAULT_PRICE_USD_PER_T,
): FindFilters {
  const show = SHOWS.find((s) => s === query.get(FIND_KEYS.show)) ?? 'works';
  const p = Number(query.get(FIND_KEYS.price) ?? NaN);
  const price = Number.isFinite(p) && p >= FIND_PRICE_RANGE.min && p <= FIND_PRICE_RANGE.max ? p : defaultPriceUsdPerT;
  const stateText = query.get(FIND_KEYS.state);
  const state = states.find((s) => s.toLowerCase() === stateText?.toLowerCase()) ?? null;
  const type = TYPES.find((t) => t === query.get(FIND_KEYS.type)) ?? null;
  return { show, priceUsdPerT: price, state, type };
}

export function encodeFilters(f: FindFilters): URLSearchParams {
  const q = new URLSearchParams();
  q.set(FIND_KEYS.show, f.show);
  q.set(FIND_KEYS.price, String(f.priceUsdPerT));
  if (f.state) q.set(FIND_KEYS.state, f.state);
  if (f.type) q.set(FIND_KEYS.type, f.type);
  return q;
}

export function findHref(f: Partial<FindFilters> & { priceUsdPerT: number }): string {
  return `#/find?${encodeFilters({ show: 'works', state: null, type: null, ...f }).toString()}`;
}

/** The states with at least one mine, A to Z. */
export function statesOf(mines: readonly MineV2[]): string[] {
  return [...new Set(mines.map((m) => m.state))].sort((a, b) => a.localeCompare(b));
}


/** What the model can say about one mine. */
export type Capture =
  | { kind: 'works'; breakevenUsdPerT: number; source: 'record' | 'estimate' }
  /** Opencast: the gas escapes over a wide pit, with no stream to collect. */
  | { kind: 'opencast'; reason: string }
  /** Underground, but the gas is too dilute for any technology in the model. */
  | { kind: 'dilute'; reason: string }
  /** No recent coal output, so no gas estimate. */
  | { kind: 'no_output'; reason: string };

export type CaptureKind = Capture['kind'];

export interface CaptureIndex {
  byId: ReadonlyMap<MineId, Capture>;
  /** The price the index was built at; the break-even does not depend on it. */
  defaultPriceUsdPerT: number;
}

/** The short tag a search row or tooltip shows. */
export function captureLabel(c: Capture | undefined): string {
  if (!c) return 'Not modelled';
  switch (c.kind) {
    case 'works':
      return 'Capture works';
    case 'opencast':
      return 'Opencast, no gas stream to capture';
    case 'dilute':
      return 'Gas too dilute to capture';
    case 'no_output':
      return 'No recent output';
  }
}

export const paysAtPrice = (c: Capture | undefined, priceUsdPerT: number): boolean =>
  c?.kind === 'works' && c.breakevenUsdPerT <= priceUsdPerT;

/** The mines that pass the state and type filters (the "show" filter aside). */
export function inScope(mines: readonly MineV2[], f: Pick<FindFilters, 'state' | 'type'>): MineV2[] {
  return mines.filter((m) => (f.state === null || m.state === f.state) && (f.type === null || m.type === f.type));
}

export interface FindRow {
  mine: MineV2;
  capture: Capture;
  pays: boolean;
}

export interface FindResult {
  rows: FindRow[];
  /** Counts within the state and type filters, for the "show" options. */
  counts: Record<ShowFilter, number>;
}

const KIND_ORDER: Record<CaptureKind, number> = { works: 0, dilute: 1, no_output: 2, opencast: 3 };

/** The mines that pass every filter: cheapest break-even first, then the rest by why they cannot be captured, then name. */
export function findMines(mines: readonly MineV2[], index: CaptureIndex, f: FindFilters): FindResult {
  const scoped = inScope(mines, f).map((mine) => {
    const capture = index.byId.get(mine.id) ?? { kind: 'dilute' as const, reason: DILUTE_FALLBACK };
    return { mine, capture, pays: paysAtPrice(capture, f.priceUsdPerT) };
  });
  const counts: Record<ShowFilter, number> = {
    all: scoped.length,
    works: scoped.filter((r) => r.capture.kind === 'works').length,
    pays: scoped.filter((r) => r.pays).length,
  };
  const kept = scoped.filter((r) => (f.show === 'all' ? true : f.show === 'works' ? r.capture.kind === 'works' : r.pays));
  kept.sort((a, b) => {
    const ka = KIND_ORDER[a.capture.kind];
    const kb = KIND_ORDER[b.capture.kind];
    if (ka !== kb) return ka - kb;
    if (a.capture.kind === 'works' && b.capture.kind === 'works') {
      const d = a.capture.breakevenUsdPerT - b.capture.breakevenUsdPerT;
      if (d !== 0) return d;
    }
    return a.mine.name.localeCompare(b.mine.name);
  });
  return { rows: kept, counts };
}

/** How far a mine is from the buyer's price: negative is a margin, positive a shortfall, US$ per tCO2e. */
export function gapUsdPerT(c: Capture, priceUsdPerT: number): number | null {
  return c.kind === 'works' ? Math.max(0, c.breakevenUsdPerT) - priceUsdPerT : null;
}

/** A short summary of the list: "4 of the 58 underground mines where capture works pay at $15 a tonne." */
export function summarySentence(f: FindFilters, counts: Record<ShowFilter, number>, priceText: string): string {
  const kind = f.type ? `${TYPE_PHRASE[f.type]} ` : '';
  const where = f.state ? ` in ${f.state}` : '';
  const mines = (n: number) => `${kind}${n === 1 ? 'mine' : 'mines'}`;
  if (f.show === 'all') {
    return `${counts.all} operating ${mines(counts.all)}${where}. Capture works at ${counts.works} of them.`;
  }
  if (f.show === 'works') {
    return `Capture works at ${counts.works} of ${counts.all} operating ${mines(counts.all)}${where}. ${counts.pays} of them pay at ${priceText} a tonne.`;
  }
  if (counts.works === 0) return `No ${mines(2)}${where} can capture their methane.`;
  const verb = counts.pays === 1 ? 'pays' : 'pay';
  return `${counts.pays} of the ${counts.works} ${mines(counts.works)}${where} where capture works ${verb} at ${priceText} a tonne.`;
}

const TYPE_PHRASE: Record<MineV2['type'], string> = {
  UG: 'underground',
  OC: 'opencast',
  Mixed: 'mixed',
};
