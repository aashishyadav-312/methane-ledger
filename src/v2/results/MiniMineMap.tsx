import { useMemo } from 'react';
import { pathBounds } from '../area/model';
import type { MineV2 } from '../contracts';
import { loadMapV2 } from '../map';
import { MINI_MAP_DOT_PX, MINI_MAP_MARGIN_SHARE, MINI_MAP_PHONE_PX, MINI_MAP_PX, MINI_MAP_RING_PX } from '../motion/tokens';
import { stateSlug } from '../search/areas';

export interface MiniMineMapProps {
  mine: Pick<MineV2, 'name' | 'state' | 'x' | 'y'> & { district?: string | null };
  phone: boolean;
  /** The whole card is a link back to the map; it scrolls the page to the top. */
  onBack(): void;
}

/**
 * PLAN_V2_1 B3: the mine in its state, in the results' summary bar. The mine's state is filled at 12% ink with a
 * 1.5px ink outline, the other coal states are outlines only, and the mine is a 5px accent dot with a 2px ink ring.
 * The box is cropped to the state with an 8% margin. No zoom.
 */
export function MiniMineMap({ mine, phone, onBack }: MiniMineMapProps) {
  const sizePx = phone ? MINI_MAP_PHONE_PX : MINI_MAP_PX;
  const geom = useMemo(() => {
    const states = loadMapV2().coalStates;
    const own = states.find((s) => stateSlug(s.name) === stateSlug(mine.state));
    const b = (own ? pathBounds(own.d) : null) ?? { x0: mine.x - 20, x1: mine.x + 20, y0: mine.y - 20, y1: mine.y + 20 };
    const side = Math.max(b.x1 - b.x0, b.y1 - b.y0) * (1 + 2 * MINI_MAP_MARGIN_SHARE);
    const cx = (b.x0 + b.x1) / 2;
    const cy = (b.y0 + b.y1) / 2;
    return { own, others: states.filter((s) => s !== own), view: [cx - side / 2, cy - side / 2, side, side] as const };
  }, [mine.state, mine.x, mine.y]);
  const unit = geom.view[2] / sizePx; // map units per screen px
  const label = [mine.district, mine.state].filter(Boolean) as string[];

  return (
    <a
      className="v2r-mini"
      href="#/"
      aria-label={`Back to the map, ${label.join(', ')}`}
      data-testid="results-minimap"
      onClick={(e) => {
        e.preventDefault();
        onBack();
      }}
    >
      <svg
        className="v2r-mini-svg"
        width={sizePx}
        height={sizePx}
        viewBox={geom.view.join(' ')}
        aria-hidden="true"
      >
        {geom.others.map((s) => (
          <path key={s.name} className="v2r-mini-other" d={s.d} />
        ))}
        {geom.own ? <path className="v2r-mini-state" d={geom.own.d} /> : null}
        <circle className="v2r-mini-ring" cx={mine.x} cy={mine.y} r={((MINI_MAP_DOT_PX + MINI_MAP_RING_PX) / 2) * unit} />
        <circle className="v2r-mini-dot" cx={mine.x} cy={mine.y} r={(MINI_MAP_DOT_PX / 2) * unit} />
      </svg>
      <span className="v2r-mini-label">
        {label.map((line) => (
          <span key={line}>{line}</span>
        ))}
      </span>
    </a>
  );
}
