/*
 * Areas the search can open besides one mine: a state or a company (PLAN_V2_1 A2 and A3): a Coal India subsidiary,
 * or since v3 another owner such as Singareni or Tata Steel.
 * Pure: no React, no browser.
 */

/** Companies by the short name the data uses: Coal India's subsidiaries first, then the other owners (v3). */
export const COMPANY_NAMES: Readonly<Record<string, string>> = {
  BCCL: 'Bharat Coking Coal',
  CCL: 'Central Coalfields',
  ECL: 'Eastern Coalfields',
  MCL: 'Mahanadi Coalfields',
  NCL: 'Northern Coalfields',
  SECL: 'South Eastern Coalfields',
  WCL: 'Western Coalfields',
  NEC: 'North Eastern Coalfields',
  SCCL: 'Singareni Collieries',
  SAIL: 'Steel Authority of India',
  NTPC: 'NTPC',
  'Tata Steel': 'Tata Steel',
  'NLC India': 'NLC India',
  WBPDCL: 'West Bengal Power Development Corporation',
  DVC: 'Damodar Valley Corporation',
  JSMDC: 'Jharkhand State Mineral Development Corporation',
  CSPGCL: 'Chhattisgarh State Power Generation',
  TGGENCO: 'Telangana State Power Generation',
  RRVUNL: 'Rajasthan Rajya Vidyut Utpadan Nigam',
  OPGC: 'Odisha Power Generation Corporation',
  DPL: 'Durgapur Projects',
  CESC: 'CESC',
  BALCO: 'Bharat Aluminium',
  JPVL: 'Jaiprakash Power Ventures',
  RCCPL: 'RCCPL (Birla Corporation)',
  APMDC: 'Andhra Pradesh Mineral Development Corporation',
  KPCL: 'Karnataka Power Corporation',
  PSPCL: 'Punjab State Power Corporation',
  THDC: 'THDC India',
  JSPL: 'Jindal Steel and Power',
  NALCO: 'National Aluminium',
};

/** True for a Coal India subsidiary's short name. */
export function isCoalIndiaCompany(code: string): boolean {
  return ['BCCL', 'CCL', 'ECL', 'MCL', 'NCL', 'SECL', 'WCL', 'NEC'].includes(code);
}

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
