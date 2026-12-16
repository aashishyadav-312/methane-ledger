import { useId } from 'react';
import { mineHref } from '../../app/router';

/** Where the "dismissed" mark is kept, so the card shows once per browser. */
export const INTRO_STORAGE_KEY = 'methane-ledger:intro-dismissed';

/** The mine the card offers to try first: the one with measured data. */
export const INTRO_MINE_ID = 'bccl-moonidih';

export function introDismissed(): boolean {
  try {
    return window.localStorage.getItem(INTRO_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function rememberIntroDismissed(): void {
  try {
    window.localStorage.setItem(INTRO_STORAGE_KEY, '1');
  } catch {
    // Private mode: the card shows again next visit, which is harmless.
  }
}

const STEPS = [
  {
    title: 'Find a mine',
    body: 'Search by name, or show the mines where methane can be captured. Dot colour shows when the coal runs out.',
  },
  {
    title: 'Check its numbers',
    body: 'Mines start from industry-standard estimates. The mine’s own data gives the best answer.',
  },
  {
    title: 'Enter your buyer’s price',
    body: 'See the credit price that breaks even, and whether the project pays at your offer, before it starts.',
  },
] as const;

/**
 * The first-visit card (bottom left, where the legend sits): what the tool answers and how to use it in three steps.
 * Dismissed once, it gives the slot back to the legend; "How to use this" under the search opens it again.
 */
export function HomeIntro({ onClose }: { onClose(): void }) {
  const titleId = useId();
  return (
    <section className="v2-intro" aria-labelledby={titleId} data-testid="v2-intro">
      <div className="v2-intro-head">
        <h2 id={titleId} className="v2-intro-title">
          Three steps to an answer
        </h2>
        <button type="button" className="v2-intro-close v2-press" onClick={onClose}>
          Got it
        </button>
      </div>
      <ol className="v2-intro-steps">
        {STEPS.map((s, i) => (
          <li key={s.title}>
            <span className="num v2-intro-n" aria-hidden="true">
              {i + 1}
            </span>
            <span className="v2-intro-step">
              <strong>{s.title}</strong>
              <span>{s.body}</span>
            </span>
          </li>
        ))}
      </ol>
      <a className="v2-intro-try" href={mineHref(INTRO_MINE_ID)} onClick={onClose}>
        Try it on Moonidih, the mine with measured data
      </a>
    </section>
  );
}
