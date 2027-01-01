import type { CSSProperties } from 'react';
import {
  PIECE_FILL,
  PIECE_STROKE,
  getPieceGeometry,
  getPieceLabel,
} from '../lib/pieces';

interface PieceSvgProps {
  color: string;
  type: string;
  className?: string;
  style?: CSSProperties;
}

/** Renders a chess piece as a crisp inline SVG on both light and dark squares. */
export default function PieceSvg({ color, type, className, style }: PieceSvgProps) {
  const geom = getPieceGeometry(color, type);
  if (!geom) return null;

  const fill = PIECE_FILL[color as 'w' | 'b'];
  const stroke = PIECE_STROKE[color as 'w' | 'b'];

  return (
    <svg
      className={className}
      viewBox="0 0 45 45"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label={getPieceLabel({ color, type } as any)}
      style={style}
    >
      {geom.body.map((d, i) => (
        <path
          key={`b${i}`}
          d={d}
          fill={fill}
          stroke={stroke}
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
      {geom.dots.map(([cx, cy, r], i) => (
        <circle key={`d${i}`} cx={cx} cy={cy} r={r} fill={stroke} stroke="none" />
      ))}
      {geom.lines.map((d, i) => (
        <path
          key={`l${i}`}
          d={d}
          fill="none"
          stroke={stroke}
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </svg>
  );
}
