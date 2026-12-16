/*
 * Where closing a mine goes back to. A mine opened from the "Find a mine" list goes back to that list, with its
 * filters; any other mine goes back to all of India. Kept in memory only: a reload starts at the map.
 */
let listHref: string | null = null;
let fromMine: string | null = null;

/** The list remembers itself just before it opens a mine. */
export function rememberList(href: string, mineId: string): void {
  listHref = href;
  fromMine = mineId;
}

/** The link to go back to when `mineId` closes, or null for all of India. */
export function returnHrefFor(mineId: string | null): string | null {
  return mineId !== null && mineId === fromMine ? listHref : null;
}

export function forgetList(): void {
  listHref = null;
  fromMine = null;
}
