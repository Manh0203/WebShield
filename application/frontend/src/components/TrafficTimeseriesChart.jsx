import { useState } from 'react';
import { formatChartBucket } from '../utils/formatters';

export default function TrafficTimeseriesChart({ theme, points }) {
  const [hoverIdx, setHoverIdx] = useState(null);

  if (!points || points.length === 0) {
    return (
      <div
        style={{ color: theme.inkMuted }}
        className="mt-4 h-56 flex items-center justify-center text-xs font-mono"
      >
        Chưa có dữ liệu lưu lượng trong khoảng thời gian đã chọn.
      </div>
    );
  }

  const width = 640;
  const height = 220;
  const padX = 36;
  const padY = 24;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;

  const maxAllowed = Math.max(...points.map((p) => p.allowed), 10);
  const blockedScaledMax = Math.max(...points.map((p) => p.suspicious + p.blocked), 10);

  const getCoord = (idx, val, maxVal) => {
    const x = padX + (idx / Math.max(points.length - 1, 1)) * plotW;
    const y = padY + plotH - (val / maxVal) * plotH;
    return { x, y };
  };

  const buildPath = (key, maxVal) =>
    points
      .map((p, i) => {
        const { x, y } = getCoord(i, p[key] || 0, maxVal);
        return `${i === 0 ? 'M' : 'L'} ${x} ${y}`;
      })
      .join(' ');

  return (
    <div className="mt-4 relative">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-56 overflow-visible">
        {[0, 0.25, 0.5, 0.75, 1].map((t, idx) => {
          const y = padY + plotH * t;
          return (
            <line
              key={idx}
              x1={padX}
              y1={y}
              x2={width - padX}
              y2={y}
              stroke={theme.gridLine}
              strokeDasharray="3 3"
              strokeWidth="1"
            />
          );
        })}

        <path
          d={buildPath('allowed', maxAllowed)}
          fill="none"
          stroke={theme.chartPrimary}
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <path
          d={buildPath('suspicious', blockedScaledMax)}
          fill="none"
          stroke={theme.chartWarn}
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path
          d={buildPath('blocked', blockedScaledMax)}
          fill="none"
          stroke={theme.chartDanger}
          strokeWidth="2"
          strokeLinecap="round"
        />

        {points.map((p, i) => {
          const cAllowed = getCoord(i, p.allowed, maxAllowed);
          const cBlocked = getCoord(i, p.blocked, blockedScaledMax);
          return (
            <g
              key={i}
              onMouseEnter={() => setHoverIdx(i)}
              onMouseLeave={() => setHoverIdx(null)}
              className="cursor-pointer"
            >
              <rect x={cAllowed.x - 24} y={padY} width="48" height={plotH} fill="transparent" />
              <circle
                cx={cAllowed.x}
                cy={cAllowed.y}
                r={hoverIdx === i ? 5 : 3.5}
                fill={theme.chartPrimary}
                stroke={theme.card}
                strokeWidth="1.5"
              />
              <circle
                cx={cBlocked.x}
                cy={cBlocked.y}
                r={hoverIdx === i ? 4.5 : 3}
                fill={theme.chartDanger}
                stroke={theme.card}
                strokeWidth="1.5"
              />
              <text
                x={cAllowed.x}
                y={height - 4}
                textAnchor="middle"
                fill={theme.inkSubtle}
                className="text-[10px] font-mono"
              >
                {formatChartBucket(p.time)}
              </text>
            </g>
          );
        })}
      </svg>

      {hoverIdx !== null && points[hoverIdx] && (
        <div
          style={{
            backgroundColor: theme.terminalBg,
            color: theme.terminalText,
            borderColor: theme.borderStrong,
          }}
          className="mt-2 px-3 py-2 rounded-xl border text-xs font-mono flex flex-wrap items-center justify-between gap-4"
        >
          <span>
            Mốc thời gian: <strong>{formatChartBucket(points[hoverIdx].time)}</strong>
          </span>
          <span style={{ color: theme.chartPrimary }}>Allowed: {points[hoverIdx].allowed}</span>
          <span style={{ color: theme.chartWarn }}>Suspicious: {points[hoverIdx].suspicious}</span>
          <span style={{ color: theme.chartDanger }}>Blocked: {points[hoverIdx].blocked}</span>
        </div>
      )}
    </div>
  );
}
