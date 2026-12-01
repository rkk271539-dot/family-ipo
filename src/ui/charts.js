/**
 * Lightweight, high-DPI crisp SVG line/area charts with range labels.
 */

export function renderLineChartSVG(points, options = {}) {
  const {
    width = 360,
    height = 140,
    color = '#10b981',
    valueFormatter = (v) => String(v),
    label = '',
    emptyText = 'Not enough data yet',
  } = options;

  if (!points || points.length < 2) {
    return `<div class="chart-empty">${emptyText}</div>`;
  }

  const padL = 8;
  const padR = 8;
  const padT = 16;
  const padB = 20;
  const w = width - padL - padR;
  const h = height - padT - padB;

  const vals = points.map((p) => p.y);
  let minY = Math.min(...vals);
  let maxY = Math.max(...vals);
  if (minY === maxY) {
    minY = minY * 0.95 - 1;
    maxY = maxY * 1.05 + 1;
  }
  const spanY = maxY - minY;

  const coords = points.map((p, idx) => {
    const x = padL + (idx / (points.length - 1)) * w;
    const y = padT + h - ((p.y - minY) / spanY) * h;
    return { x, y, raw: p };
  });

  const linePath = coords
    .map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L${coords[coords.length - 1].x.toFixed(1)},${(padT + h).toFixed(1)} L${coords[0].x.toFixed(1)},${(padT + h).toFixed(1)} Z`;

  const first = points[0];
  const last = points[points.length - 1];
  const isUp = last.y >= first.y;
  const strokeColor = color === 'auto' ? (isUp ? '#10b981' : '#f43f5e') : color;
  const uid = `cg_${Math.random().toString(36).slice(2, 8)}`;

  return `
    <div class="chart-wrap">
      <div class="chart-meta">
        <span class="chart-label">${label}</span>
        <span class="chart-minmax">Min: ${valueFormatter(minY)} · Max: ${valueFormatter(maxY)}</span>
      </div>
      <svg viewBox="0 0 ${width} ${height}" class="chart-svg" preserveAspectRatio="none">
        <defs>
          <linearGradient id="${uid}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${strokeColor}" stop-opacity="0.32"/>
            <stop offset="100%" stop-color="${strokeColor}" stop-opacity="0.02"/>
          </linearGradient>
        </defs>
        <line x1="${padL}" y1="${padT}" x2="${width - padR}" y2="${padT}" stroke="rgba(148,163,184,0.12)" stroke-dasharray="3 3"/>
        <line x1="${padL}" y1="${padT + h / 2}" x2="${width - padR}" y2="${padT + h / 2}" stroke="rgba(148,163,184,0.12)" stroke-dasharray="3 3"/>
        <line x1="${padL}" y1="${padT + h}" x2="${width - padR}" y2="${padT + h}" stroke="rgba(148,163,184,0.18)"/>
        <path d="${areaPath}" fill="url(#${uid})"/>
        <path d="${linePath}" fill="none" stroke="${strokeColor}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        <circle cx="${coords[coords.length - 1].x.toFixed(1)}" cy="${coords[coords.length - 1].y.toFixed(1)}" r="3.2" fill="${strokeColor}"/>
        <text x="${padL}" y="${height - 4}" fill="#94a3b8" font-size="9">W${first.x}</text>
        <text x="${width - padR}" y="${height - 4}" fill="#94a3b8" font-size="9" text-anchor="end">W${last.x}</text>
      </svg>
    </div>
  `;
}
