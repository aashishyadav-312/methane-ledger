import { scaleLinear } from 'd3-scale';
import { usdM } from '../../../lib/format';
import { DataTable } from './frame';
import { lineProgress, useMorph } from '../motion';
import { usdPrice } from '../copy';

const HEIGHT_PX = 260;
const PAD_TOP_PX = 20;
const PAD_BOTTOM_PX = 34;
const PAD_LEFT_PX = 62;
const PAD_RIGHT_PX = 14;
const Y_TICKS = 4;
const X_TICKS = 4;
const POINT_PX = 3.5;
const LABEL_FONT_PX = 12;
const REF_LABEL_GAP_PX = 6;

export interface NpvPoint {
  priceUsdPerT: number;
  npvUsd: number;
}

export interface NpvChartProps {
  width: number;
  /** NPV at each credit price, in price order (PLAN_V2_1 B5: $0 to $40 at 9 prices). */
  points: NpvPoint[];
  /** Where NPV crosses zero. Null when it does not inside the range. */
  breakevenUsdPerT: number | null;
  /** The market prices to mark ($7, $11 and $15). */
  marks: { id: string; label: string; usdPerT: number }[];
  discountRate: number;
  elapsedMs: number;
}

/** "What each credit price is worth over the project life": NPV against credit price, zero marked. */
export function NpvChart({ width, points, breakevenUsdPerT, marks, elapsedMs }: NpvChartProps) {
  const values = useMorph(points.map((p) => p.npvUsd));
  const left = PAD_LEFT_PX;
  const right = Math.max(left + 1, width - PAD_RIGHT_PX);
  const top = PAD_TOP_PX;
  const bottom = HEIGHT_PX - PAD_BOTTOM_PX;
  const xMin = points[0]?.priceUsdPerT ?? 0;
  const xMax = points[points.length - 1]?.priceUsdPerT ?? 1;
  const x = scaleLinear().domain([xMin, xMax]).range([left, right]);
  const lo = Math.min(0, ...values);
  const hi = Math.max(0, ...values, 1);
  const y = scaleLinear().domain([lo, hi]).nice(Y_TICKS).range([bottom, top]);
  const drawn = lineProgress(elapsedMs);
  const d = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.priceUsdPerT).toFixed(1)} ${y(values[i]).toFixed(1)}`).join('');
  const caption = `Net present value against credit price, ${usdPrice(xMin)} to ${usdPrice(xMax)} a tonne`;
  const zeroY = y(0);

  return (
    <div className="v2r-figure">
      <svg className="v2r-svg" width={width} height={HEIGHT_PX} role="img" aria-label={caption} data-testid="npv-svg">
        {y.ticks(Y_TICKS).map((t) => (
          <g key={t}>
            <line className={t === 0 ? 'v2r-axis' : 'v2r-grid'} x1={left} x2={right} y1={y(t)} y2={y(t)} />
            <text className="v2r-tick" x={left - 10} y={y(t) + 4} textAnchor="end">
              {usdM(t)}
            </text>
          </g>
        ))}
        {x.ticks(X_TICKS).map((t) => (
          <text key={t} className="v2r-tick" x={x(t)} y={bottom + 22} textAnchor="middle">
            {usdPrice(t)}
          </text>
        ))}
        {marks.map((m) => (
          <g key={m.id} className="v2r-market" data-testid={`npv-mark-${m.usdPerT}`}>
            <line className="v2r-ref" x1={x(m.usdPerT)} x2={x(m.usdPerT)} y1={top} y2={bottom} />
            <text className="v2r-ref-label" x={x(m.usdPerT) + REF_LABEL_GAP_PX} y={top + LABEL_FONT_PX} textAnchor="start">
              {usdPrice(m.usdPerT)}
            </text>
          </g>
        ))}
        <path
          className="v2r-line v2r-line--power"
          d={d}
          pathLength={1}
          strokeDasharray="1 1"
          strokeDashoffset={1 - drawn}
        />
        <g opacity={drawn}>
          {points.map((p, i) => (
            <circle key={p.priceUsdPerT} className="v2r-npv-point" cx={x(p.priceUsdPerT)} cy={y(values[i])} r={POINT_PX} />
          ))}
          {breakevenUsdPerT !== null && breakevenUsdPerT >= xMin && breakevenUsdPerT <= xMax ? (
            <g data-testid="npv-zero">
              <circle className="v2r-ring" cx={x(breakevenUsdPerT)} cy={zeroY} r={7} />
              <text
                className="v2r-ring-label"
                x={x(breakevenUsdPerT)}
                y={Math.min(bottom - 4, zeroY + 24)}
                textAnchor={x(breakevenUsdPerT) > (left + right) / 2 ? 'end' : 'start'}
              >
                {`Break-even ${usdPrice(breakevenUsdPerT)}`}
              </text>
            </g>
          ) : null}
        </g>
      </svg>
      <DataTable
        caption={caption}
        head={['Credit price, US$ a tonne', 'Net present value']}
        rows={points.map((p) => ({ key: String(p.priceUsdPerT), cells: [usdPrice(p.priceUsdPerT), usdM(p.npvUsd)] }))}
      />
    </div>
  );
}

