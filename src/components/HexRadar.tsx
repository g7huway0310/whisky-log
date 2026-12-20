'use client';

import { memo } from 'react';
import { getAxes } from '@/lib/i18n';
import { useLang } from '@/components/LangProvider';
import type { WhiskyFlavorScores } from '@/types/whisky';

interface HexRadarProps {
  scores: WhiskyFlavorScores;
  size?: number;
  compact?: boolean;
  showValues?: boolean;
}

export const HexRadar = memo(function HexRadar({
  scores,
  size = 156,
  compact = false,
  showValues = false,
}: HexRadarProps) {
  const { lang } = useLang();
  const axes = getAxes(lang);
  const cx = size / 2;
  const cy = size / 2;
  const maxR = size * (compact ? 0.31 : 0.33);
  const labelR = maxR + (compact ? 17 : 21);

  const pointAt = (idx: number, ratio: number) => {
    const angle = ((idx * 60 - 90) * Math.PI) / 180;
    return {
      x: cx + maxR * ratio * Math.cos(angle),
      y: cy + maxR * ratio * Math.sin(angle),
    };
  };

  const gridLevels = [0.25, 0.5, 0.75, 1];
  const dataPoints = axes.map((axis, idx) => {
    const raw = Number(scores?.[axis.key] ?? 3);
    const val = Math.min(5, Math.max(1, Number.isFinite(raw) ? raw : 3));
    return pointAt(idx, val / 5);
  });

  const polygonPoints = dataPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      className="shrink-0 overflow-visible select-none"
      role="img"
      aria-label={lang === 'zh' ? '威士忌六維風味雷達圖' : '6-axis whisky flavor radar'}
    >
      {/* Concentric hex grid */}
      {gridLevels.map((lv) => {
        const pts = axes
          .map((_, idx) => {
            const p = pointAt(idx, lv);
            return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
          })
          .join(' ');
        return (
          <polygon
            key={lv}
            points={pts}
            fill={lv === 1 ? 'rgba(239, 236, 230, 0.35)' : 'none'}
            stroke="#E3DCD0"
            strokeWidth={lv === 1 ? 1.1 : 0.75}
          />
        );
      })}

      {/* Spokes */}
      {axes.map((axis, idx) => {
        const end = pointAt(idx, 1);
        return (
          <line
            key={axis.key}
            x1={cx}
            y1={cy}
            x2={end.x}
            y2={end.y}
            stroke="#E8E1D5"
            strokeWidth="0.75"
          />
        );
      })}

      {/* Flavor polygon */}
      <polygon
        points={polygonPoints}
        fill="rgba(139, 69, 19, 0.16)"
        stroke="#8B4513"
        strokeWidth="1.9"
        strokeLinejoin="round"
      />

      {/* Vertex dots */}
      {dataPoints.map((p, idx) => (
        <circle
          key={axes[idx].key}
          cx={p.x}
          cy={p.y}
          r={compact ? 2.4 : 2.9}
          fill="#8B4513"
          stroke="#FFFFFF"
          strokeWidth="1"
        />
      ))}

      {/* Axis labels */}
      {axes.map((axis, idx) => {
        const angle = ((idx * 60 - 90) * Math.PI) / 180;
        const lx = cx + labelR * Math.cos(angle);
        const ly = cy + labelR * Math.sin(angle);
        const raw = Number(scores?.[axis.key] ?? 3);
        const val = Number.isFinite(raw) ? raw.toFixed(1) : '3.0';

        return (
          <text
            key={axis.key}
            x={lx}
            y={ly}
            textAnchor="middle"
            dominantBaseline="central"
            className="fill-ash font-medium"
            style={{ fontSize: compact ? '9.5px' : '10.5px' }}
          >
            {showValues ? `${axis.short} ${val}` : axis.short}
          </text>
        );
      })}
    </svg>
  );
});
