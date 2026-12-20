'use client';

import { useMemo, useState } from 'react';
import { Compass, MapPin, Users, Sparkles } from 'lucide-react';
import { UI_COPY } from '@/lib/i18n';
import {
  WHISKY_COUNTRIES,
  SCOTLAND_REGIONS,
  formatCountryLabel,
  formatRegionLabel,
} from '@/lib/whiskyRegions';
import { useLang } from '@/components/LangProvider';
import type { CountryCode, WhiskyRecord } from '@/types/whisky';

interface WhiskyAtlasMapProps {
  whiskies: WhiskyRecord[];
  onSelect: (w: WhiskyRecord) => void;
}

type AtlasMode = 'scotland' | 'world';

// Stylized editorial geometry for Scotland's 6 iconic whisky regions
const SCOTLAND_PATHS: Record<
  string,
  { d: string; labelX: number; labelY: number; descZh: string; descEn: string }
> = {
  Islands: {
    d: 'M72 48 L128 38 L142 78 L98 118 L64 96 Z',
    labelX: 98,
    labelY: 78,
    descZh: '海風鹽味、輕至中度煙燻（Skye、Orkney、Arran、Jura）',
    descEn: 'Maritime salt, heather smoke (Skye, Orkney, Arran, Jura)',
  },
  Highland: {
    d: 'M146 60 L248 54 L268 122 L212 184 L126 178 L112 126 Z',
    labelX: 184,
    labelY: 128,
    descZh: '幅員最廣，涵蓋蜂蜜花香、厚實雪莉到海風氣息',
    descEn: 'Diverse terrain from heather honey to coastal richness',
  },
  Speyside: {
    d: 'M242 96 L316 92 L322 152 L254 166 L232 132 Z',
    labelX: 278,
    labelY: 130,
    descZh: '蘇格蘭酒廠密度最高，以優雅果香與雪莉桶聞名',
    descEn: 'Heartland of single malts — orchard fruit & sherry elegance',
  },
  Islay: {
    d: 'M58 176 L108 172 L114 232 L68 242 L48 210 Z',
    labelX: 82,
    labelY: 208,
    descZh: '泥煤聖地！煙燻、消毒水、海藻與焦油的極致魅力',
    descEn: 'Peat pilgrimage — medicinal smoke, brine & bonfire embers',
  },
  Campbeltown: {
    d: 'M122 224 L164 218 L168 272 L128 282 L116 254 Z',
    labelX: 143,
    labelY: 252,
    descZh: '昔日威士忌之都，以油潤、海鹽、機油微甜與工藝感著稱',
    descEn: 'Historic whisky capital — oily, briny, dunnage & funky depth',
  },
  Lowland: {
    d: 'M178 214 L302 204 L310 278 L184 286 Z',
    labelX: 244,
    labelY: 248,
    descZh: '柔和青草、麥芽餅乾與三次蒸餾輕盈花香',
    descEn: 'Gentle, grassy, floral & triple-distilled delicacy',
  },
};

export function WhiskyAtlasMap({ whiskies, onSelect }: WhiskyAtlasMapProps) {
  const { lang } = useLang();
  const copy = UI_COPY[lang];
  const [mode, setMode] = useState<AtlasMode>('scotland');
  const [focusScotlandRegion, setFocusScotlandRegion] = useState<string>('Islay');
  const [focusCountry, setFocusCountry] = useState<CountryCode>('SCOTLAND');

  const scotlandCounts = useMemo(() => {
    const map = new Map<string, WhiskyRecord[]>();
    for (const r of SCOTLAND_REGIONS) map.set(r.id, []);
    for (const w of whiskies) {
      if (w.country_code === 'SCOTLAND') {
        const match = SCOTLAND_REGIONS.find(
          (r) =>
            r.id.toLowerCase() === (w.region || '').toLowerCase() ||
            r.zh === w.region ||
            r.en.toLowerCase() === (w.region || '').toLowerCase()
        );
        const key = match?.id || 'Highland';
        map.get(key)!.push(w);
      }
    }
    return map;
  }, [whiskies]);

  const countryCounts = useMemo(() => {
    const map = new Map<CountryCode, WhiskyRecord[]>();
    for (const c of WHISKY_COUNTRIES) map.set(c.code, []);
    for (const w of whiskies) {
      const list = map.get(w.country_code) || [];
      list.push(w);
      map.set(w.country_code, list);
    }
    return map;
  }, [whiskies]);

  const unlockedScotlandCount = useMemo(
    () => Array.from(scotlandCounts.values()).filter((arr) => arr.length > 0).length,
    [scotlandCounts]
  );

  const unlockedCountriesCount = useMemo(
    () => Array.from(countryCounts.values()).filter((arr) => arr.length > 0).length,
    [countryCounts]
  );

  const focusedList = useMemo(() => {
    if (mode === 'scotland') {
      return scotlandCounts.get(focusScotlandRegion) || [];
    }
    return countryCounts.get(focusCountry) || [];
  }, [mode, focusScotlandRegion, focusCountry, scotlandCounts, countryCounts]);

  // Group focused bottles by distillery
  const groupedByDistillery = useMemo(() => {
    const map = new Map<string, WhiskyRecord[]>();
    for (const w of focusedList) {
      const key = (lang === 'en' && w.distillery_en ? w.distillery_en : w.distillery) || 'Unknown';
      const arr = map.get(key) || [];
      arr.push(w);
      map.set(key, arr);
    }
    return Array.from(map.entries()).sort((a, b) => b[1].length - a[1].length);
  }, [focusedList, lang]);

  return (
    <div className="space-y-5">
      {/* Header + Mode switcher */}
      <section className="bg-surface rounded-[24px] border border-line p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amberBrand">
              <Compass className="w-4 h-4" />
              {lang === 'zh' ? '威士忌產區探索地圖' : 'Whisky Regions Atlas'}
            </div>
            <p className="text-xs text-ash mt-1">
              {mode === 'scotland'
                ? lang === 'zh'
                  ? `已點亮蘇格蘭 ${unlockedScotlandCount} / 6 大法定產區`
                  : `Unlocked ${unlockedScotlandCount} / 6 Scottish whisky regions`
                : lang === 'zh'
                  ? `已探索世界 ${unlockedCountriesCount} / ${WHISKY_COUNTRIES.length} 個威士忌產國`
                  : `Explored ${unlockedCountriesCount} / ${WHISKY_COUNTRIES.length} whisky nations`}
            </p>
          </div>

          <div className="inline-flex p-1 rounded-full bg-tagBg self-start">
            <button
              type="button"
              onClick={() => setMode('scotland')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition ${
                mode === 'scotland' ? 'bg-caskDeep text-[#F8EFE4] shadow-sm' : 'text-ash hover:text-ink'
              }`}
            >
              🏴󠁧󠁢󠁳󠁣󠁴󠁿 {lang === 'zh' ? '蘇格蘭六大產區' : 'Scotland 6 Regions'}
            </button>
            <button
              type="button"
              onClick={() => setMode('world')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition ${
                mode === 'world' ? 'bg-caskDeep text-[#F8EFE4] shadow-sm' : 'text-ash hover:text-ink'
              }`}
            >
              🌍 {lang === 'zh' ? '世界威士忌' : 'World Atlas'}
            </button>
          </div>
        </div>

        {mode === 'scotland' ? (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
            {/* Interactive Scotland SVG */}
            <div className="md:col-span-7 bg-canvas rounded-2xl border border-line p-4 flex items-center justify-center">
              <svg viewBox="0 0 365 320" className="w-full max-w-[380px] h-auto select-none">
                <text
                  x="18"
                  y="24"
                  className="fill-ash/70 font-serif italic"
                  style={{ fontSize: '11px' }}
                >
                  SCOTLAND WHISKY REGIONS
                </text>

                {SCOTLAND_REGIONS.map((region) => {
                  const geo = SCOTLAND_PATHS[region.id];
                  if (!geo) return null;
                  const count = scotlandCounts.get(region.id)?.length || 0;
                  const isFocused = focusScotlandRegion === region.id;
                  const isExplored = count > 0;

                  const fill = isFocused
                    ? '#B4432C'
                    : isExplored
                      ? '#8B4513'
                      : '#EAE4DA';
                  const textFill = isFocused || isExplored ? '#FFFFFF' : '#57534E';

                  return (
                    <g
                      key={region.id}
                      onClick={() => setFocusScotlandRegion(region.id)}
                      className="cursor-pointer transition-opacity hover:opacity-90"
                    >
                      <path
                        d={geo.d}
                        fill={fill}
                        fillOpacity={isFocused ? 0.95 : isExplored ? 0.8 : 0.95}
                        stroke="#F8F6F2"
                        strokeWidth="2.5"
                        strokeLinejoin="round"
                      />
                      <text
                        x={geo.labelX}
                        y={geo.labelY - 4}
                        textAnchor="middle"
                        fill={textFill}
                        className="font-semibold pointer-events-none"
                        style={{ fontSize: '11px' }}
                      >
                        {lang === 'en' ? region.en : region.zh}
                      </text>
                      <text
                        x={geo.labelX}
                        y={geo.labelY + 12}
                        textAnchor="middle"
                        fill={textFill}
                        fillOpacity={0.9}
                        className="tabular pointer-events-none"
                        style={{ fontSize: '10px' }}
                      >
                        {count > 0 ? `${count} 🥃` : '—'}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            {/* Region Selector Pills + Description */}
            <div className="md:col-span-5 space-y-2.5">
              {SCOTLAND_REGIONS.map((r) => {
                const count = scotlandCounts.get(r.id)?.length || 0;
                const active = focusScotlandRegion === r.id;
                const geo = SCOTLAND_PATHS[r.id];
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setFocusScotlandRegion(r.id)}
                    className={`w-full text-left px-3.5 py-2.5 rounded-2xl border transition flex items-start justify-between gap-2 ${
                      active
                        ? 'bg-copper/10 border-copper/40'
                        : count > 0
                          ? 'bg-amberBrand/5 border-amberBrand/25 hover:border-amberBrand/50'
                          : 'bg-canvas border-line hover:border-ash/40'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-bold text-ink">
                        {lang === 'en' ? r.en : `${r.zh} ${r.en}`}
                      </div>
                      <div className="text-[11px] text-ash mt-0.5 leading-snug">
                        {lang === 'en' ? geo?.descEn : geo?.descZh}
                      </div>
                    </div>
                    <span
                      className={`text-xs font-bold tabular px-2 py-0.5 rounded-full shrink-0 ${
                        active
                          ? 'bg-copper text-white'
                          : count > 0
                            ? 'bg-amberBrand text-white'
                            : 'bg-tagBg text-ash'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          /* World Whisky Grid */
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {WHISKY_COUNTRIES.map((c) => {
              const count = countryCounts.get(c.code)?.length || 0;
              const active = focusCountry === c.code;
              return (
                <button
                  key={c.code}
                  type="button"
                  onClick={() => setFocusCountry(c.code)}
                  className={`p-3.5 rounded-2xl border text-left transition ${
                    active
                      ? 'bg-caskDeep text-[#F8EFE4] border-caskDeep shadow-sm'
                      : count > 0
                        ? 'bg-amberBrand/8 border-amberBrand/30 hover:border-amberBrand'
                        : 'bg-canvas border-line hover:border-ash/40'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xl">{c.flag}</span>
                    <span
                      className={`text-xs font-bold tabular px-2 py-0.5 rounded-full ${
                        active
                          ? 'bg-white/15 text-[#F5E6D3]'
                          : count > 0
                            ? 'bg-amberBrand text-white'
                            : 'bg-tagBg text-ash'
                      }`}
                    >
                      {count}
                    </span>
                  </div>
                  <div className={`text-sm font-bold mt-2 ${active ? 'text-white' : 'text-ink'}`}>
                    {lang === 'en' ? c.en : c.zh}
                  </div>
                  <div className={`text-[10px] mt-0.5 truncate ${active ? 'text-[#E6C7A3]' : 'text-ash'}`}>
                    {c.regions.map((r) => (lang === 'en' ? r.en : r.zh)).join(' · ')}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Distillery-grouped List for Focused Region/Country */}
      <section className="bg-surface rounded-[24px] border border-line p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-serif text-base font-bold text-ink flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amberBrand" />
            {mode === 'scotland'
              ? formatRegionLabel(focusScotlandRegion, lang)
              : formatCountryLabel(focusCountry, lang)}
          </h3>
          <span className="text-xs text-ash tabular">
            {focusedList.length} {lang === 'en' ? 'drams' : '支酒款'} · {groupedByDistillery.length}{' '}
            {lang === 'en' ? 'distilleries' : '間蒸餾廠'}
          </span>
        </div>

        {groupedByDistillery.length === 0 ? (
          <div className="rounded-2xl bg-canvas border border-dashed border-line py-8 text-center text-xs text-ash">
            {lang === 'zh'
              ? '這個產區尚未解鎖！下次在酒吧挑一支這個產區的威士忌拍下酒標吧。'
              : 'Not explored yet — scan a dram from this region to unlock it on your atlas!'}
          </div>
        ) : (
          <div className="space-y-4">
            {groupedByDistillery.map(([distillery, bottles]) => (
              <div key={distillery} className="rounded-2xl bg-canvas border border-line p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-bold text-ink">{distillery}</div>
                  <span className="text-[11px] text-amberBrand font-semibold tabular">
                    {bottles.length} {lang === 'en' ? 'bottles' : '支'}
                  </span>
                </div>

                <div className="space-y-2">
                  {bottles.map((b) => (
                    <div
                      key={b.id}
                      onClick={() => onSelect(b)}
                      className="bg-surface rounded-xl border border-line/80 p-3 cursor-pointer hover:border-amberBrand/50 transition flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-serif font-bold text-ink truncate">
                          {lang === 'en' && b.bottle_en ? b.bottle_en : b.bottle_name}
                        </div>
                        <div className="text-[11px] text-ash mt-0.5 flex flex-wrap items-center gap-x-2">
                          <span className="tabular">
                            {b.age_statement != null ? copy.yearsOld(b.age_statement) : copy.nas}
                          </span>
                          {b.abv != null && <span className="tabular">{b.abv}%</span>}
                          {b.cask_type && <span className="truncate max-w-[180px]">{b.cask_type}</span>}
                        </div>
                        {(b.dram_with || b.dram_place) && (
                          <div className="mt-1 flex items-center gap-2 text-[10px] text-amberBrand">
                            {b.dram_with && (
                              <span className="inline-flex items-center gap-0.5">
                                <Users className="w-3 h-3" />
                                {b.dram_with}
                              </span>
                            )}
                            {b.dram_place && (
                              <span className="inline-flex items-center gap-0.5">
                                <MapPin className="w-3 h-3" />
                                {b.dram_place}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                      <span className="text-xs text-ash shrink-0">→</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
