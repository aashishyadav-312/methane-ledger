import type { Settings } from '../src/model';

/**
 * The settings reference/ref_v2.py runs with, where they differ from the v3 defaults: every qualifying stream is
 * treated, and power is worth 80 USD a MWh. Tests that check against tests/golden/estimation_v2.json lay these over
 * the defaults. The v3 defaults (cheapest project, 60 USD a MWh) are checked against tests/golden/design_v3.json.
 */
export const V2_REFERENCE = { projectDesign: 'all', powerPriceUsdPerMwh: 80 } as const satisfies Partial<Settings>;
