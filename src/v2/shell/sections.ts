import type { Route } from '../../app/router';

/** The sections the nav can mark as current. About is a menu, so its pages are marked on the About button. */
export type NavSection = 'map' | 'data' | 'compare' | 'method' | 'assumptions' | 'sources';

export interface AboutItem {
  key: Extract<NavSection, 'compare' | 'data' | 'method' | 'assumptions' | 'sources'>;
  label: string;
  /** The one-line description shown under the label in the About menu. */
  description: string;
  href: string;
}

/** Copy follows DESIGN_V2 "Copy": sentence case, no numbers that the app computes. */
export const ABOUT_ITEMS: readonly AboutItem[] = [
  { key: 'compare', label: 'Compare mines', description: 'Rank mines by the credit price they need', href: '#/compare' },
  { key: 'data', label: 'Use your own data', description: 'Replace our estimates with real mine figures', href: '#/data' },
  { key: 'method', label: 'Method', description: 'How the break-even price is worked out', href: '#/method' },
  {
    key: 'assumptions',
    label: 'Assumptions',
    description: 'Every number the model uses, and where it comes from',
    href: '#/assumptions',
  },
  { key: 'sources', label: 'Sources and citation', description: 'Data sources, how to cite, and who to contact', href: '#/sources' },
];

/** The v1 site: v2 is the site root, and v1 is kept under `/v1/`. */
export const V1_SITE_HREF = '/methane-ledger/v1/';

export const V1_SITE_LABEL = 'Version 1 site';

export const INSTITUTE_LINE = 'Nicholas Institute, Duke University';

const SECTION_FOR_ROUTE: Partial<Record<Route['name'], NavSection>> = {
  map: 'map',
  find: 'map',
  mine: 'map',
  state: 'map',
  company: 'map',
  data: 'data',
  compare: 'compare',
  method: 'method',
  assumptions: 'assumptions',
  sources: 'sources',
};

/** The nav section a route belongs to, or `undefined` for pages outside the nav (the gallery, not found). */
export function sectionForRoute(route: Route): NavSection | undefined {
  return SECTION_FOR_ROUTE[route.name];
}

export function isAboutSection(section: NavSection | undefined): boolean {
  return ABOUT_ITEMS.some((item) => item.key === section);
}
