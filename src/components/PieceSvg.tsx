import {
  PIECE_FILL,
  PIECE_DETAIL,
  getPieceGeometry,
  getPieceLabel,
} from '../lib/pieces';

interface PieceSvgProps {
  color: string;
  type: string;
  className?: string;
}

/** Renders a borderless inline SVG chess piece with subtle interior details. */
export default function PieceSvg({ color, type, className }: PieceSvgProps) {
  const geom = getPieceGeometry(color, type);
  if (!geom) return null;

  const fill = PIECE_FILL[color as 'w' | 'b'];
  const detail = PIECE_DETAIL[color as 'w' | 'b'];

  return (
    <svg
      className={className}
      viewBox="0 0 45 45"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label={getPieceLabel({ color, type } as any)}
    >
      {geom.silhouetteLines.map((d, i) => (
        <path
          key={`sl${i}`}
          d={d}
          fill="none"
          stroke={fill}
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
      {geom.silhouetteDots.map(([cx, cy, r], i) => (
        <circle key={`sd${i}`} cx={cx} cy={cy} r={r} fill={fill} stroke="none" />
      ))}
      {geom.body.map((d, i) => (
        <path key={`b${i}`} d={d} fill={fill} stroke="none" />
      ))}
      {geom.detailLines.map((d, i) => (
        <path
          key={`dl${i}`}
          d={d}
          fill="none"
          stroke={detail}
          strokeWidth="1.35"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
      {geom.detailDots.map(([cx, cy, r], i) => (
        <circle key={`dd${i}`} cx={cx} cy={cy} r={r} fill={detail} stroke="none" />
      ))}
    </svg>
  );
}
