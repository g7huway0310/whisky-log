'use client';

import { memo, useMemo } from 'react';
import { Sparkles } from 'lucide-react';
import { getAxes, UI_COPY } from '@/lib/i18n';
import { formatRegionLabel } from '@/lib/whiskyRegions';
import { useLang } from '@/components/LangProvider';
import { HexRadar } from '@/components/HexRadar';
import type { WhiskyFlavorScores, WhiskyRecord } from '@/types/whisky';

interface TasteProfileCardProps {
  whiskies: WhiskyRecord[];
}

export const TasteProfileCard = memo(function TasteProfileCard({ whiskies }: TasteProfileCardProps) {
  const { lang } = useLang();
  const copy = UI_COPY[lang];
  const axes = getAxes(lang);

  const stats = useMemo(() => {
    if (!whiskies.length) return null;
    const favs = whiskies.filter((w) => w.fav);
    const pool = favs.length >= 2 ? favs : whiskies;

    const avgScores: WhiskyFlavorScores = {
      peat: 0,
      sherry: 0,
      oak: 0,
      floral: 0,
      spice: 0,
      body: 0,
    };

    for (const w of pool) {
      avgScores.peat += Number(w.flavor_scores?.peat ?? 3);
      avgScores.sherry += Number(w.flavor_scores?.sherry ?? 3);
      avgScores.oak += Number(w.flavor_scores?.oak ?? 3);
      avgScores.floral += Number(w.flavor_scores?.floral ?? 3);
      avgScores.spice += Number(w.flavor_scores?.spice ?? 3);
      avgScores.body += Number(w.flavor_scores?.body ?? 3);
    }

    (Object.keys(avgScores) as Array<keyof WhiskyFlavorScores>).forEach((k) => {
      avgScores[k] = Math.round((avgScores[k] / pool.length) * 10) / 10;
    });

    const sortedAxes = [...axes].sort((a, b) => avgScores[b.key] - avgScores[a.key]);

    const abvList = pool.map((w) => w.abv).filter((v): v is number => typeof v === 'number' && v > 0);
    const avgAbv = abvList.length
      ? (abvList.reduce((acc, v) => acc + v, 0) / abvList.length).toFixed(1)
      : null;

    const ageList = pool
      .map((w) => w.age_statement)
      .filter((v): v is number => typeof v === 'number' && v > 0);
    const avgAge = ageList.length
      ? Math.round(ageList.reduce((acc, v) => acc + v, 0) / ageList.length)
      : null;

    const regionCount = new Map<string, number>();
    const caskCount = new Map<string, number>();
    const tagCount = new Map<string, number>();

    for (const w of pool) {
      if (w.region) regionCount.set(w.region, (regionCount.get(w.region) || 0) + 1);
      const caskBucket = w.cask_type?.toLowerCase().includes('sherry') || w.cask_type?.includes('雪莉')
        ? lang === 'en' ? 'Sherry Cask' : '雪莉桶'
        : w.cask_type?.toLowerCase().includes('bourbon') || w.cask_type?.includes('波本')
          ? lang === 'en' ? 'Bourbon Cask' : '波本桶'
          : w.cask_type?.toLowerCase().includes('wine') || w.cask_type?.toLowerCase().includes('vinho') || w.cask_type?.includes('葡萄酒')
            ? lang === 'en' ? 'Wine Cask' : '葡萄酒桶'
            : w.cask_type?.toLowerCase().includes('mizunara') || w.cask_type?.includes('水楢')
              ? lang === 'en' ? 'Mizunara Oak' : '水楢桶'
              : w.cask_type
                ? w.cask_type.slice(0, 14)
                : '';
      if (caskBucket) caskCount.set(caskBucket, (caskCount.get(caskBucket) || 0) + 1);

      const tList = lang === 'en' && w.flavor_tags_en?.length ? w.flavor_tags_en : w.flavor_tags;
      for (const t of tList || []) {
        tagCount.set(t, (tagCount.get(t) || 0) + 1);
      }
    }

    const topRegionRaw = Array.from(regionCount.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
    const topCask = Array.from(caskCount.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || '—';
    const topTags = Array.from(tagCount.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([tag]) => tag);

    return {
      usingFavs: favs.length >= 2,
      count: pool.length,
      avgScores,
      topAxes: sortedAxes.slice(0, 2),
      avgAbv,
      avgAge,
      topRegion: topRegionRaw ? formatRegionLabel(topRegionRaw, lang) : '—',
      topCask,
      topTags,
    };
  }, [whiskies, axes, lang]);

  if (!stats) return null;

  return (
    <section className="bg-surface rounded-[24px] border border-line p-5 shadow-[0_2px_12px_rgba(44,26,14,0.03)]">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-amberBrand" />
          <h2 className="text-sm font-semibold text-ink">{copy.profileTitle}</h2>
        </div>
        <span className="text-[11px] text-ash bg-tagBg px-2.5 py-0.5 rounded-full">
          {stats.usingFavs ? copy.profileFromFav : copy.profileFromAll} ({stats.count})
        </span>
      </div>

      <div className="flex flex-col sm:flex-row items-center gap-5">
        <div className="shrink-0">
          <HexRadar scores={stats.avgScores} size={148} compact />
        </div>

        <div className="flex-1 w-full space-y-3">
          {/* Top 2 Signature Axes */}
          <div className="flex flex-wrap gap-1.5">
            {stats.topAxes.map((axis) => (
              <span
                key={axis.key}
                className="text-xs font-semibold px-2.5 py-1 rounded-full bg-amberBrand/10 text-amberBrand"
              >
                {axis.label} {stats.avgScores[axis.key].toFixed(1)}
              </span>
            ))}
          </div>

          {/* 4 Key Whisky Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div className="rounded-xl bg-canvas px-3 py-2 border border-line/70">
              <div className="text-[10px] text-ash">{copy.avgAbv}</div>
              <div className="text-sm font-semibold text-ink tabular mt-0.5">
                {stats.avgAbv ? `${stats.avgAbv}%` : '—'}
              </div>
            </div>
            <div className="rounded-xl bg-canvas px-3 py-2 border border-line/70">
              <div className="text-[10px] text-ash">{copy.avgAge}</div>
              <div className="text-sm font-semibold text-ink tabular mt-0.5">
                {stats.avgAge ? copy.yearsOld(stats.avgAge) : 'NAS'}
              </div>
            </div>
            <div className="rounded-xl bg-canvas px-3 py-2 border border-line/70">
              <div className="text-[10px] text-ash">{copy.topRegion}</div>
              <div className="text-sm font-semibold text-ink truncate mt-0.5">{stats.topRegion}</div>
            </div>
            <div className="rounded-xl bg-canvas px-3 py-2 border border-line/70">
              <div className="text-[10px] text-ash">{copy.topCask}</div>
              <div className="text-sm font-semibold text-ink truncate mt-0.5">{stats.topCask}</div>
            </div>
          </div>

          {/* Top Flavor Tags */}
          {stats.topTags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {stats.topTags.map((tag) => (
                <span key={tag} className="text-[11px] px-2 py-0.5 rounded-full bg-tagBg text-ash">
                  #{tag}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
});
