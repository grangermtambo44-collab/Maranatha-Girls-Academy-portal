import React from 'react';

export function SvgDonut({
  parts,
  size = 150,
}: {
  parts: Array<{ label: string; value: number; color: string }>;
  size?: number;
}) {
  const r = size / 2 - 12;
  const c = size / 2;
  const circ = 2 * Math.PI * r;
  const total = parts.reduce((a, p) => a + p.value, 0) || 1;
  let off = 0;

  return (
    <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size}>
      {parts.map((p, idx) => {
        const len = (p.value / total) * circ;
        const dashOffset = -off;
        off += len;
        return (
          <circle
            key={idx}
            cx={c}
            cy={c}
            r={r}
            fill="none"
            stroke={p.color}
            strokeWidth={18}
            strokeDasharray={`${len} ${circ - len}`}
            strokeDashoffset={dashOffset}
            transform={`rotate(-90 ${c} ${c})`}
            strokeLinecap="butt"
          />
        );
      })}
      <text x={c} y={c - 2} textAnchor="middle" fontSize="22" fontWeight="800" fill="currentColor">
        {parts[0] ? `${Math.round((parts[0].value / total) * 100)}%` : '0%'}
      </text>
      <text x={c} y={c + 16} textAnchor="middle" fontSize="10" fill="#7b8aa0">
        {parts[0] ? parts[0].label : ''}
      </text>
    </svg>
  );
}

export function SvgBars({
  items,
  max = 100,
  left = 118,
}: {
  items: Array<{ label: string; value: number; text?: string | number; color?: string }>;
  max?: number;
  left?: number;
}) {
  const w = 640;
  const rowH = 26;
  const right = 44;
  const h = Math.max(items.length * rowH + 16, 60);

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full block" style={{ height: h }}>
      {items.map((it, i) => {
        const y = i * rowH + 8;
        const bw = Math.max(2, (Number(it.value) / (max || 1)) * (w - left - right));
        const color = it.color || '#2F6FDB';
        return (
          <g key={`${it.label}-${i}`}>
            <text x={0} y={y + 10} fontSize="10.5" fill="#7b8aa0">
              {String(it.label).slice(0, 18)}
            </text>
            <rect
              x={left}
              y={y + 1}
              width={w - left - right}
              height={10}
              rx={5}
              fill="rgba(120,140,170,0.14)"
            />
            <rect x={left} y={y + 1} width={bw} height={10} rx={5} fill={color} />
            <text x={w - 2} y={y + 10} textAnchor="end" fontSize="10.5" fontWeight="700" fill="currentColor">
              {it.text != null ? it.text : Math.round(it.value)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function SvgLine({
  labels,
  series,
  height = 210,
  max,
}: {
  labels: string[];
  series: Array<{ label: string; values: Array<number | null>; color: string }>;
  height?: number;
  max?: number;
}) {
  const w = 640;
  const padL = 34;
  const padR = 12;
  const padT = 14;
  const padB = 26;
  const all = series.reduce<number[]>((a, s) => a.concat(s.values.filter((v): v is number => v != null)), []);
  const maxV = max != null ? max : Math.max(100, ...(all.length ? all : [100]));
  const innerW = w - padL - padR;
  const innerH = height - padT - padB;
  const x = (i: number) => padL + (labels.length <= 1 ? innerW / 2 : (i / (labels.length - 1)) * innerW);
  const y = (v: number) => padT + innerH - (v / (maxV || 1)) * innerH;

  return (
    <svg viewBox={`0 0 ${w} ${height}`} className="w-full block" style={{ height }}>
      {[0, 0.25, 0.5, 0.75, 1].map((f) => {
        const g = Math.round(maxV * f);
        return (
          <g key={f}>
            <line
              x1={padL}
              y1={y(g)}
              x2={w - padR}
              y2={y(g)}
              stroke="rgba(120,140,170,0.18)"
              strokeWidth={1}
            />
            <text x={padL - 6} y={y(g) + 3} textAnchor="end" fontSize="9" fill="#7b8aa0">
              {g}
            </text>
          </g>
        );
      })}
      {labels.map((l, i) => (
        <text key={`${l}-${i}`} x={x(i)} y={height - 8} textAnchor="middle" fontSize="9.5" fill="#7b8aa0">
          {l}
        </text>
      ))}
      {series.map((s, si) => {
        const pts: Array<{ x: number; y: number }> = [];
        s.values.forEach((v, i) => {
          if (v != null) pts.push({ x: x(i), y: y(v) });
        });
        const d = pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
        return (
          <g key={si}>
            {d && (
              <path
                d={d}
                fill="none"
                stroke={s.color}
                strokeWidth={2.4}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            )}
            {pts.map((p, pi) => (
              <circle key={pi} cx={p.x} cy={p.y} r={3.4} fill="#ffffff" stroke={s.color} strokeWidth={2.2} />
            ))}
          </g>
        );
      })}
    </svg>
  );
}
