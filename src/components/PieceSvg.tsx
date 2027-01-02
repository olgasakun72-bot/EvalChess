import {
  PIECE_FILL,
  PIECE_OUTLINE,
  getPieceGeometry,
  getPieceLabel,
} from '../lib/pieces';

interface PieceSvgProps {
  color: string;
  type: string;
  className?: string;
}

/**
 * Renders an inline SVG chess piece with an outer-edge-only outline
 * and zero internal lines (double-pass silhouette knockout).
 */
export default function PieceSvg({ color, type, className }: PieceSvgProps) {
  const geom = getPieceGeometry(color, type);
  if (!geom) return null;

  const fill = PIECE_FILL[color as 'w' | 'b'];
  const outline = PIECE_OUTLINE[color as 'w' | 'b'];
  const edgeWidth = color === 'w' ? 2.6 : 2.1;

  return (
    <svg
      className={className}
      viewBox="0 0 45 45"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label={getPieceLabel({ color, type } as any)}
    >
      {/* Pass 1: Outer edge outline behind the entire silhouette */}
      {geom.silhouetteLines.map((d, i) => (
        <path
          key={`osl${i}`}
          d={d}
          fill="none"
          stroke={outline}
          strokeWidth={2.4 + edgeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
      {geom.silhouetteDots.map(([cx, cy, r], i) => (
        <circle
          key={`osd${i}`}
          cx={cx}
          cy={cy}
          r={r + edgeWidth / 2}
          fill={outline}
          stroke="none"
        />
      ))}
      {geom.body.map((d, i) => (
        <path
          key={`ob${i}`}
          d={d}
          fill={outline}
          stroke={outline}
          strokeWidth={edgeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}

      {/* Pass 2: Pure solid interior fill covering all internal seams */}
      {geom.silhouetteLines.map((d, i) => (
        <path
          key={`fsl${i}`}
          d={d}
          fill="none"
          stroke={fill}
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
      {geom.silhouetteDots.map(([cx, cy, r], i) => (
        <circle key={`fsd${i}`} cx={cx} cy={cy} r={r} fill={fill} stroke="none" />
      ))}
      {geom.body.map((d, i) => (
        <path key={`fb${i}`} d={d} fill={fill} stroke="none" />
      ))}
    </svg>
  );
}
