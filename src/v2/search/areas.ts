/*
 * Areas the search can open besides one mine: a state or a Coal India subsidiary (PLAN_V2_1 A2 and A3).
 * Pure: no React, no browser.
 */

/** Coal India subsidiaries by their short name. */
export const COMPANY_NAMES: Readonly<Record<string, string>> = {
  BCCL: 'Bharat Coking Coal',
  CCL: 'Central Coalfields',
  ECL: 'Eastern Coalfields',
  MCL: 'Mahanadi Coalfields',
  NCL: 'Northern Coalfields',
  SECL: 'South Eastern Coalfields',
  WCL: 'Western Coalfields',
  NEC: 'North Eastern Coalfields',
};

export type AreaRef = { kind: 'state'; key: string } | { kind: 'company'; key: string };

/** "Madhya Pradesh" becomes `madhya-pradesh`: the state's part of `#/state/:slug`. */
export function stateSlug(state: string): string {
  return state
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/** The route path of an area: `/state/maharashtra` or `/company/BCCL`. */
export function areaPath(area: AreaRef): string {
  return `/${area.kind}/${area.key}`;
}

/** The fields of a mine that areas read. */
export interface AreaMine {
  company: string;
  state: string;
}

/** One group row of the search list. */
export interface AreaGroup {
  area: AreaRef;
  /** "Maharashtra" or "BCCL". */
  name: string;
  /** "state" or "Bharat Coking Coal". */
  kind: string;
  count: number;
}

/** "Maharashtra, state, 44 mines" or "BCCL, Bharat Coking Coal, 31 mines". */
export function groupLabel(group: AreaGroup): string {
  return `${group.name}, ${group.kind}, ${group.count} ${group.count === 1 ? 'mine' : 'mines'}`;
}

/** Every state with mines, as `{slug, name}`, in name order. */
export function statesOf(mines: readonly AreaMine[]): { slug: string; name: string }[] {
  const names = [...new Set(mines.map((m) => m.state))].sort((a, b) => a.localeCompare(b));
  return names.map((name) => ({ slug: stateSlug(name), name }));
}
