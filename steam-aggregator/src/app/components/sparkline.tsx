/**
 * A tiny price trend line. Deliberately not a chart: no axes, no gridlines, no
 * tooltip — it exists to answer "has this been going up or down?" at a glance,
 * next to the numbers that give it scale ("typically 480 ₽, lowest 350 ₽").
 *
 * Inline SVG rather than a charting library: this is a polyline over a handful
 * of points, and it renders inside a server component with no client JS.
 */
export function Sparkline({
  points,
  className = '',
  width = 96,
  height = 24,
}: {
  points: number[];
  className?: string;
  width?: number;
  height?: number;
}) {
  if (points.length < 2) return null;

  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min;
  const pad = 2;
  const usableH = height - pad * 2;

  const coords = points.map((p, i) => {
    const x = (i / (points.length - 1)) * width;
    // A flat series has no span to scale by — draw it down the middle rather
    // than dividing by zero.
    const ratio = span === 0 ? 0.5 : (p - min) / span;
    const y = pad + (1 - ratio) * usableH;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  // Cheaper than it started = good, so colour by direction of travel.
  const falling = points[points.length - 1] <= points[0];

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      className={className}
      // Decorative: the surrounding text already states typical/lowest/current.
      aria-hidden="true"
      focusable="false"
    >
      <polyline
        points={coords.join(' ')}
        fill="none"
        stroke={falling ? 'rgb(34 197 94)' : 'rgb(148 163 184)'}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
