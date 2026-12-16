/*
 * How a break-even shows (PLAN_V2_1 B4). A break-even below zero means the project pays without any credits, so it
 * never prints as a bare negative number. A missing one says why. Pure: no React.
 */
import { usdPerT } from '../../lib/format';
import type { Result, Warning } from '../../model/types';
import { notAbatableReason } from '../../pages/MinePage/copy';

export type BreakevenView =
  | { kind: 'value'; usdPerT: number; text: string }
  /** Below zero: shown as $0.00 with a label and a tip. */
  | { kind: 'free'; text: string; label: string; tip: string }
  | { kind: 'none'; text: string; label: string; tip: string };

export const PAYS_WITHOUT_CREDITS = 'Pays without credits';
export const NO_BREAKEVEN = 'No break-even';

const WARNING_TEXT: Record<Warning, string> = {
  unsafe_range: 'Part of the gas is in the range where it can burn unexpectedly, so the model does not price it.',
  needs_enrichment: 'Part of the gas is too dilute to destroy with the technologies in the model.',
  closure_outside_window: 'The last year of mining falls outside the crediting period.',
};

/** Why the model has no break-even, in words: the not-abatable reason, else its warnings, else the search range. */
export function noBreakevenReason(result: Pick<Result, 'abatable' | 'streams' | 'warnings'>): string {
  if (!result.abatable) return notAbatableReason(result.streams);
  const warned = result.warnings.map((w) => WARNING_TEXT[w]).filter(Boolean);
  if (warned.length > 0) return warned.join(' ');
  return 'No credit price inside the range the model searches covers the costs.';
}

/** The tip for a break-even below zero, with the margin computed. */
export function freeTip(breakevenUsdPerT: number): string {
  return `The break-even is below zero: power sales cover all costs with ${usdPerT(-breakevenUsdPerT)} a tonne to spare, so any credit price is extra margin. A project that pays without credits may not qualify for them: a standard can rule the credits not additional.`;
}

export function breakevenView(
  breakevenUsdPerT: number | null,
  result: Pick<Result, 'abatable' | 'streams' | 'warnings'>,
): BreakevenView {
  if (breakevenUsdPerT === null || !result.abatable) {
    return { kind: 'none', text: NO_BREAKEVEN, label: NO_BREAKEVEN, tip: noBreakevenReason(result) };
  }
  if (breakevenUsdPerT < 0) {
    return { kind: 'free', text: usdPerT(0), label: PAYS_WITHOUT_CREDITS, tip: freeTip(breakevenUsdPerT) };
  }
  return { kind: 'value', usdPerT: breakevenUsdPerT, text: usdPerT(breakevenUsdPerT) };
}

/** A plain break-even for a table cell: `$0.00` when below zero. */
export function breakevenCell(breakevenUsdPerT: number): string {
  return usdPerT(Math.max(0, breakevenUsdPerT));
}
