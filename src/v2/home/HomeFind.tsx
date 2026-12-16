import { useMemo } from 'react';
import { usdPrice } from '../../pages/MinePage/units';
import { paysAtPrice, type CaptureIndex } from '../find';
import '../find/find.css';

export interface HomeFindProps {
  priceUsdPerT: number;
  /** Null until the model has run every mine; the links show without counts until then. */
  capture: CaptureIndex | null;
  worksHref: string;
  paysHref: string;
}

/** The home's way into "Find a mine", under the search: two short lists, with their counts once known. */
export function HomeFind({ priceUsdPerT, capture, worksHref, paysHref }: HomeFindProps) {
  const counts = useMemo(() => {
    if (!capture) return null;
    let works = 0;
    let pays = 0;
    for (const c of capture.byId.values()) {
      if (c.kind === 'works') works += 1;
      if (paysAtPrice(c, priceUsdPerT)) pays += 1;
    }
    return { works, pays };
  }, [capture, priceUsdPerT]);

  return (
    <nav className="v2-home-find" aria-label="Find mines" data-testid="v2-home-find">
      <a className="v2-home-find-link" href={worksHref}>
        Mines where capture works
        {counts ? <span className="num v2-find-count">{counts.works}</span> : null}
      </a>
      <a className="v2-home-find-link" href={paysHref}>
        Mines that pay at {usdPrice(priceUsdPerT)}
        {counts ? <span className="num v2-find-count">{counts.pays}</span> : null}
      </a>
    </nav>
  );
}
