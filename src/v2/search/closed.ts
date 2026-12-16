/*
 * Closed mines in the search (v3). Pure: no React, no browser.
 *
 * A closed mine has no id, output or closure year in the data, only a name, owner, coalfield and map point. The
 * search lists it after every operating mine, tagged "Closed", so a person who types its name learns that it has
 * closed and that the tool has nothing to price there.
 */
import type { SearchableMine } from './rank';

/** The fields of a closed mine that the search reads (the map adapter's `ClosedMineV2` fits). */
export interface ClosedMineLike {
  name: string;
  company: string;
  field: string;
  x: number;
  y: number;
  state?: string;
}

/** A closed mine shaped for `rank`, with its map point. */
export interface ClosedSearchable extends SearchableMine {
  closed: true;
  x: number;
  y: number;
}

/** Ids follow the smog emitters' `closed-<index>`, so one closed mine has one id everywhere. */
export function closedId(index: number): string {
  return `closed-${index}`;
}

export function closedSearchables(closed: readonly ClosedMineLike[]): ClosedSearchable[] {
  return closed.map((c, i) => ({
    id: closedId(i),
    name: c.name,
    company: c.company,
    state: c.state ?? '',
    type: 'Closed',
    field: c.field,
    band: 'nodate',
    runoutYear: null,
    runoutLabel: 'Closed',
    closed: true,
    x: c.x,
    y: c.y,
  }));
}

/** "BCCL, Jharkhand, closed". */
export function closedDetailText(mine: Pick<ClosedSearchable, 'company' | 'state'>): string {
  return [mine.company, mine.state, 'closed'].filter(Boolean).join(', ');
}

/** What the home says when a closed mine is chosen. */
export function closedNoticeText(mine: Pick<ClosedSearchable, 'name' | 'company'>): string {
  return `${mine.name} (${mine.company}) has closed. This tool prices methane capture only at mines that are still producing coal, so it has no estimate for this one.`;
}
