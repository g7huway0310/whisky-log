'use client';

import {
  BACKDROP_ENGLAND_PATH,
  BACKDROP_IRELAND_PATH,
  SCOTLAND_ISLANDS_TRANSFORM,
  SCOTLAND_ISLAND_PATHS,
  SCOTLAND_LAYER_TRANSFORM,
  SCOTLAND_MAINLAND_PATHS,
  SCOTLAND_SVG_VIEWBOX,
} from '@/lib/scotlandMapPaths';
import type { Lang } from '@/types/whisky';

export type ScotlandRegionId =
  | 'Highland'
  | 'Speyside'
  | 'Lowland'
  | 'Islay'
  | 'Campbeltown'
  | 'Islands';

interface ScotlandMapSvgProps {
  lang: Lang;
  focusedRegion: string;
  regionCounts: Record<string, number>;
  onSelectRegion: (regionId: ScotlandRegionId) => void;
}

interface RegionCallout {
  id: ScotlandRegionId;
  zh: string;
  en: string;
  /** Target point inside the actual geographic region */
  anchorX: number;
  anchorY: number;
  /** Callout pill position in 700x700 viewport */
  labelX: number;
  labelY: number;
  align: 'start' | 'middle' | 'end';
}

const REGION_CALLOUTS: RegionCallout[] = [
  {
    id: 'Islands',
    zh: '島嶼區',
    en: 'Islands',
    anchorX: 300,
    anchorY: 318, // Isle of Skye
    labelX: 196,
    labelY: 256,
    align: 'middle',
  },
  {
    id: 'Highland',
    zh: '高地',
    en: 'Highland',
    anchorX: 432,
    anchorY: 348,
    labelX: 432,
    labelY: 348,
    align: 'middle',
  },
  {
    id: 'Speyside',
    zh: '斯佩賽',
    en: 'Speyside',
    anchorX: 520,
    anchorY: 360,
    labelX: 626,
    labelY: 336,
    align: 'middle',
  },
  {
    id: 'Islay',
    zh: '艾雷島',
    en: 'Islay',
    anchorX: 275,
    anchorY: 534,
    labelX: 196,
    labelY: 486,
    align: 'middle',
  },
  {
    id: 'Campbeltown',
    zh: '坎貝爾鎮',
    en: 'Campbeltown',
    anchorX: 310,
    anchorY: 566,
    labelX: 214,
    labelY: 604,
    align: 'middle',
  },
  {
    id: 'Lowland',
    zh: '低地',
    en: 'Lowland',
    anchorX: 454,
    anchorY: 548,
    labelX: 454,
    labelY: 548,
    align: 'middle',
  },
];

// Subtle tint differentiation when unexplored so regions remain readable on the real coastline
const UNEXPLORED_FILL: Record<ScotlandRegionId, string> = {
  Highland: '#E5DDD0',
  Speyside: '#DFD2BC',
  Lowland: '#EAE3D7',
  Islay: '#DDD0BC',
  Campbeltown: '#E2D6C5',
  Islands: '#DFD8CC',
};

export function ScotlandMapSvg({
  lang,
  focusedRegion,
  regionCounts,
  onSelectRegion,
}: ScotlandMapSvgProps) {
  const getRegionFill = (id: ScotlandRegionId) => {
    const count = regionCounts[id] || 0;
    if (focusedRegion === id) return '#B4432C'; // Sherry Copper active focus
    if (count > 0) return '#8B4513'; // Cask Amber explored
    return UNEXPLORED_FILL[id];
  };

  const getRegionOpacity = (id: ScotlandRegionId) => {
    const count = regionCounts[id] || 0;
    if (focusedRegion === id) return 0.96;
    if (count > 0) return 0.84;
    return 1;
  };

  const getStrokeColor = (id: ScotlandRegionId) => {
    if (focusedRegion === id) return '#FFFFFF';
    if ((regionCounts[id] || 0) > 0) return '#F8F6F2';
    return '#C8BCAE';
  };

  const mainlandOrder: Array<'Highland' | 'Lowland' | 'Speyside' | 'Campbeltown' | 'Islay'> = [
    'Highland',
    'Lowland',
    'Speyside',
    'Campbeltown',
    'Islay',
  ];

  return (
    <div className="relative w-full rounded-2xl overflow-hidden border border-line bg-gradient-to-b from-[#F4EFE6] via-[#F7F3EC] to-[#EFE9DF]">
      {/* Subtle ocean lat/lon cartographic grid & sea texture */}
      <svg
        viewBox={SCOTLAND_SVG_VIEWBOX}
        className="w-full h-auto max-h-[520px] block select-none"
        role="img"
        aria-label={lang === 'zh' ? '蘇格蘭威士忌六大法定產區真實地圖' : 'Scotland 6 Whisky Regions Map'}
      >
        <defs>
          <radialGradient id="scotlandSeaGlow" cx="50%" cy="46%" r="58%">
            <stop offset="0%" stopColor="#FAF8F4" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#EDE6DA" stopOpacity="0.85" />
          </radialGradient>
          <filter id="regionShadow" x="-8%" y="-8%" width="116%" height="116%">
            <feDropShadow dx="0" dy="2" stdDeviation="2.5" floodColor="#2C1A0E" floodOpacity="0.12" />
          </filter>
        </defs>

        {/* Sea background */}
        <rect x="135" y="-10" width="570" height="705" fill="url(#scotlandSeaGlow)" />

        {/* Subtle editorial cartographic graticule lines */}
        <g stroke="#DDD5C7" strokeWidth="0.7" strokeDasharray="3 5" opacity="0.7">
          <line x1="135" y1="120" x2="705" y2="120" />
          <line x1="135" y1="280" x2="705" y2="280" />
          <line x1="135" y1="440" x2="705" y2="440" />
          <line x1="135" y1="600" x2="705" y2="600" />
          <line x1="260" y1="-10" x2="260" y2="695" />
          <line x1="420" y1="-10" x2="420" y2="695" />
          <line x1="580" y1="-10" x2="580" y2="695" />
        </g>

        {/* Cartographic title & compass */}
        <g opacity="0.72">
          <text
            x="160"
            y="32"
            className="fill-caskDeep font-serif italic"
            style={{ fontSize: '15px', letterSpacing: '0.14em' }}
          >
            SCOTLAND
          </text>
          <text
            x="160"
            y="50"
            className="fill-ash"
            style={{ fontSize: '10px', letterSpacing: '0.12em' }}
          >
            WHISKY REGIONS ATLAS
          </text>
          {/* Minimal Compass Rose */}
          <g transform="translate(182, 92)" stroke="#8B4513" strokeWidth="1" fill="none">
            <circle cx="0" cy="0" r="14" strokeOpacity="0.35" />
            <path d="M0 -18 L3 -3 L18 0 L3 3 L0 18 L-3 3 L-18 0 L-3 -3 Z" fill="#8B4513" fillOpacity="0.16" />
            <path d="M0 -18 L3 -3 L0 0 Z" fill="#8B4513" />
            <text
              x="0"
              y="-22"
              textAnchor="middle"
              stroke="none"
              className="fill-amberBrand font-serif font-bold"
              style={{ fontSize: '10px' }}
            >
              N
            </text>
          </g>
        </g>

        {/* Sea labels */}
        <text
          x="196"
          y="390"
          textAnchor="middle"
          className="fill-ash/45 font-serif italic"
          style={{ fontSize: '11px', letterSpacing: '0.18em' }}
        >
          ATLANTIC
        </text>
        <text
          x="646"
          y="468"
          textAnchor="middle"
          className="fill-ash/45 font-serif italic"
          style={{ fontSize: '11px', letterSpacing: '0.18em' }}
        >
          NORTH SEA
        </text>

        {/* Real geographic paths with original Wikimedia layer transform */}
        <g transform={SCOTLAND_LAYER_TRANSFORM}>
          {/* Muted Neighboring landmasses (Northern England & Northern Ireland) */}
          <path
            d={BACKDROP_ENGLAND_PATH}
            fill="#EAE5DC"
            stroke="#D6CEC1"
            strokeWidth="1"
            opacity="0.65"
          />
          <path
            d={BACKDROP_IRELAND_PATH}
            fill="#EAE5DC"
            stroke="#D6CEC1"
            strokeWidth="1"
            opacity="0.55"
          />

          {/* Scotland Mainland & Islay / Campbeltown interactive regions */}
          <g filter="url(#regionShadow)">
            {mainlandOrder.map((regionId) => {
              const isFocused = focusedRegion === regionId;
              return (
                <path
                  key={regionId}
                  d={SCOTLAND_MAINLAND_PATHS[regionId]}
                  fill={getRegionFill(regionId)}
                  fillOpacity={getRegionOpacity(regionId)}
                  stroke={getStrokeColor(regionId)}
                  strokeWidth={isFocused ? 2.2 : 1.15}
                  strokeLinejoin="round"
                  onClick={() => onSelectRegion(regionId)}
                  className="cursor-pointer transition-all duration-200 hover:brightness-95"
                >
                  <title>{regionId}</title>
                </path>
              );
            })}

            {/* Islands (33 real islands: Shetland, Orkney, Outer Hebrides, Skye, Mull, Jura, Arran...) */}
            <g
              transform={SCOTLAND_ISLANDS_TRANSFORM}
              onClick={() => onSelectRegion('Islands')}
              className="cursor-pointer transition-all duration-200 hover:brightness-95"
            >
              {SCOTLAND_ISLAND_PATHS.map((island, idx) => (
                <path
                  key={idx}
                  d={island.d}
                  transform={island.transform}
                  fill={getRegionFill('Islands')}
                  fillOpacity={getRegionOpacity('Islands')}
                  stroke={getStrokeColor('Islands')}
                  strokeWidth={focusedRegion === 'Islands' ? 1.15 : 0.65}
                  strokeLinejoin="round"
                />
              ))}
              <title>Islands</title>
            </g>
          </g>
        </g>

        {/* Leader lines + Interactive Callout Badges */}
        {REGION_CALLOUTS.map((c) => {
          const count = regionCounts[c.id] || 0;
          const isFocused = focusedRegion === c.id;
          const isExplored = count > 0;
          const hasLeader = c.anchorX !== c.labelX || c.anchorY !== c.labelY;
          const labelText = lang === 'en' ? c.en : c.zh;
          const badgeText = count > 0 ? `${labelText} · ${count}` : labelText;
          const pillW = Math.max(66, badgeText.length * (lang === 'en' ? 8.2 : 12.2) + 22);
          const pillH = 26;

          return (
            <g
              key={c.id}
              onClick={() => onSelectRegion(c.id)}
              className="cursor-pointer group"
            >
              {hasLeader && (
                <>
                  <line
                    x1={c.anchorX}
                    y1={c.anchorY}
                    x2={c.labelX}
                    y2={c.labelY}
                    stroke={isFocused ? '#B4432C' : isExplored ? '#8B4513' : '#9C8F7E'}
                    strokeWidth={isFocused ? 1.6 : 1.1}
                    strokeDasharray={isFocused ? undefined : '2.5 2.5'}
                  />
                  <circle
                    cx={c.anchorX}
                    cy={c.anchorY}
                    r={isFocused ? 4.2 : 3.2}
                    fill={isFocused ? '#B4432C' : isExplored ? '#8B4513' : '#78716C'}
                    stroke="#FFFFFF"
                    strokeWidth="1.4"
                  />
                </>
              )}

              {/* Pill Tag */}
              <rect
                x={c.labelX - pillW / 2}
                y={c.labelY - pillH / 2}
                width={pillW}
                height={pillH}
                rx={13}
                fill={isFocused ? '#2C1A0E' : isExplored ? '#8B4513' : '#FFFFFF'}
                fillOpacity={isFocused || isExplored ? 0.94 : 0.92}
                stroke={isFocused ? '#B4432C' : isExplored ? '#7A3B10' : '#D9CFC1'}
                strokeWidth={isFocused ? 1.6 : 1}
              />
              <text
                x={c.labelX}
                y={c.labelY + 0.5}
                textAnchor="middle"
                dominantBaseline="central"
                fill={isFocused || isExplored ? '#FAF5EE' : '#2C1A0E'}
                className="font-semibold pointer-events-none"
                style={{ fontSize: '11.5px' }}
              >
                {badgeText}
              </text>
            </g>
          );
        })}

        {/* Subtle island geography hints (Shetland & Orkney) */}
        <text
          x="656"
          y="78"
          textAnchor="end"
          className="fill-ash/65 pointer-events-none"
          style={{ fontSize: '9.5px' }}
        >
          Shetland
        </text>
        <text
          x="602"
          y="186"
          textAnchor="end"
          className="fill-ash/65 pointer-events-none"
          style={{ fontSize: '9.5px' }}
        >
          Orkney
        </text>
      </svg>

      {/* Subtle Map Legend & CC Attribution */}
      <div className="px-3.5 py-2 border-t border-line/70 bg-surface/75 flex flex-wrap items-center justify-between gap-2 text-[10px] text-ash">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-[#B4432C]" />
            {lang === 'zh' ? '目前檢視' : 'Selected'}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-[#8B4513]" />
            {lang === 'zh' ? '已點亮產區' : 'Explored'}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-[#E5DDD0] border border-[#C8BCAE]" />
            {lang === 'zh' ? '尚未探索' : 'Unexplored'}
          </span>
        </div>
        <span className="opacity-70">Map: Wikimedia CC BY-SA</span>
      </div>
    </div>
  );
}
