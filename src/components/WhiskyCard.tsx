'use client';

import { memo } from 'react';
import { Heart, MapPin, Users, Wine } from 'lucide-react';
import { UI_COPY } from '@/lib/i18n';
import { formatCountryLabel, formatRegionLabel, getCountryMeta } from '@/lib/whiskyRegions';
import { formatStyleTag, formatWhiskyType, isHighballWhisky } from '@/lib/whiskyTags';
import { useLang } from '@/components/LangProvider';
import { HexRadar } from '@/components/HexRadar';
import type { WhiskyRecord } from '@/types/whisky';

interface WhiskyCardProps {
  whisky: WhiskyRecord;
  onSelect: (w: WhiskyRecord) => void;
  onToggleFav: (w: WhiskyRecord) => void;
  onClickStyleTag?: (tag: string) => void;
}

export const WhiskyCard = memo(function WhiskyCard({
  whisky,
  onSelect,
  onToggleFav,
  onClickStyleTag,
}: WhiskyCardProps) {
  const { lang } = useLang();
  const copy = UI_COPY[lang];
  const countryMeta = getCountryMeta(whisky.country_code);

  const primaryTitle = lang === 'en' && whisky.bottle_en ? whisky.bottle_en : whisky.bottle_name;
  const secondaryTitle = lang === 'en' ? whisky.bottle_name : whisky.bottle_en;
  const showSecondary = secondaryTitle && secondaryTitle.toLowerCase() !== primaryTitle.toLowerCase();

  const distilleryLabel = lang === 'en' && whisky.distillery_en ? whisky.distillery_en : whisky.distillery;
  const originLabel = [
    countryMeta.flag,
    formatCountryLabel(whisky.country_code, lang),
    formatRegionLabel(whisky.region, lang),
  ]
    .filter(Boolean)
    .join(' · ');

  const flavorTags =
    lang === 'en' && whisky.flavor_tags_en?.length ? whisky.flavor_tags_en : whisky.flavor_tags;
  const displayNote =
    lang === 'en' && whisky.tasting_notes_en ? whisky.tasting_notes_en : whisky.note;
  const dateLabel = (whisky.drank_at || whisky.created_at || '').slice(0, 10).replace(/-/g, '/');
  const highballReady = isHighballWhisky(whisky);

  return (
    <article
      onClick={() => onSelect(whisky)}
      className="whisky-card-item group bg-surface rounded-[24px] border border-line p-5 cursor-pointer hover:border-amberBrand/40 hover:shadow-[0_6px_24px_rgba(44,26,14,0.06)] transition-all"
    >
      {/* Header row */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-[11px] text-ash mb-1 flex-wrap">
            <span>{originLabel}</span>
            {whisky.bottler && whisky.bottler !== 'OB' && (
              <span className="px-1.5 py-0.5 rounded bg-caskDeep text-[#F5E6D3] text-[10px] font-semibold">
                IB · {whisky.bottler}
              </span>
            )}
            <span className="tabular opacity-75">{dateLabel}</span>
          </div>
          <h3 className="font-serif text-lg sm:text-xl font-bold text-ink leading-snug group-hover:text-amberBrand transition-colors">
            {primaryTitle}
          </h3>
          {showSecondary && (
            <p className="text-xs text-ash truncate mt-0.5">{secondaryTitle}</p>
          )}
          <p className="text-xs font-medium text-ink/80 mt-1">{distilleryLabel}</p>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleFav(whisky);
          }}
          aria-label={whisky.fav ? 'Remove favorite' : 'Add favorite'}
          className={`p-2 rounded-full border transition shrink-0 ${
            whisky.fav
              ? 'bg-copper/10 border-copper/30 text-copper'
              : 'bg-canvas border-line text-ash hover:text-copper'
          }`}
        >
          <Heart className={`w-4 h-4 ${whisky.fav ? 'fill-current' : ''}`} />
        </button>
      </div>

      {/* Spec strip */}
      <div className="flex flex-wrap items-center gap-1.5 mt-3">
        <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-tagBg text-ink">
          {formatWhiskyType(whisky.whisky_type, lang)}
        </span>
        <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-amberBrand/10 text-amberBrand tabular">
          {whisky.age_statement != null ? copy.yearsOld(whisky.age_statement) : copy.nas}
        </span>
        {whisky.abv != null && (
          <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-tagBg text-ink tabular">
            {whisky.abv}% ABV
          </span>
        )}
        {whisky.ppm != null && whisky.ppm > 0 && (
          <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#2C1A0E]/10 text-caskDeep tabular">
            {whisky.ppm} PPM
          </span>
        )}
        {whisky.cask_type && (
          <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-canvas border border-line text-ash max-w-[240px] truncate">
            {whisky.cask_type}
          </span>
        )}
        {highballReady && (
          <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A]">
            🫧 Highball
          </span>
        )}
      </div>

      {/* Style tags (clickable filter) */}
      {whisky.style_tags?.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mt-2.5">
          {whisky.style_tags.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onClickStyleTag?.(tag);
              }}
              className="text-[11px] px-2 py-0.5 rounded-md bg-[#F3EDE3] text-amberBrand hover:bg-amberBrand hover:text-white transition"
            >
              #{formatStyleTag(tag, lang)}
            </button>
          ))}
        </div>
      )}

      {/* Photo(s) */}
      {whisky.photos?.length > 0 && (
        <div
          className={`mt-4 grid gap-2 ${
            whisky.photos.length >= 2 ? 'grid-cols-2' : 'grid-cols-1'
          }`}
        >
          {whisky.photos.slice(0, 2).map((src, i) => (
            <div
              key={`${whisky.id}-photo-${i}`}
              className="relative rounded-2xl overflow-hidden bg-canvas border border-line aspect-[16/10]"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={src}
                alt={`${primaryTitle} photo ${i + 1}`}
                className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                loading="lazy"
                decoding="async"
              />
            </div>
          ))}
        </div>
      )}

      {/* Radar + Flavor Tags */}
      <div className="mt-4 pt-4 border-t border-line/80 flex items-center gap-4">
        <HexRadar scores={whisky.flavor_scores} size={136} compact />
        <div className="flex-1 min-w-0 space-y-2.5">
          {flavorTags?.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {flavorTags.slice(0, 5).map((tag) => (
                <span
                  key={tag}
                  className="text-[11px] px-2.5 py-0.5 rounded-full bg-canvas border border-line text-ink/85"
                >
                  {tag}
                </span>
              ))}
            </div>
          )}
          {displayNote && (
            <p className="text-xs text-ink/80 leading-relaxed line-clamp-3">
              「{displayNote}」
            </p>
          )}
        </div>
      </div>

      {/* Dram Moment footer */}
      {(whisky.dram_with || whisky.dram_place || whisky.dram_quote) && (
        <div className="mt-3.5 rounded-2xl bg-caskDeep text-[#F5E6D3] px-3.5 py-2.5 text-xs space-y-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[#E6C7A3] font-medium">
            {whisky.dram_with && (
              <span className="inline-flex items-center gap-1">
                <Users className="w-3.5 h-3.5" />
                {whisky.dram_with}
              </span>
            )}
            {whisky.dram_place && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5" />
                {whisky.dram_place}
              </span>
            )}
          </div>
          {whisky.dram_quote && (
            <p className="text-[#FAF4EC]/90 italic leading-snug">“{whisky.dram_quote}”</p>
          )}
        </div>
      )}

      {/* Subtle footer hint when no photo */}
      {!whisky.photos?.length && !whisky.dram_with && !whisky.dram_place && (
        <div className="mt-3 flex items-center justify-between text-[11px] text-ash/80">
          <span className="inline-flex items-center gap-1">
            <Wine className="w-3.5 h-3.5" />
            {whisky.serving_style || (lang === 'zh' ? '純飲 Neat' : 'Neat')}
          </span>
          <span>{lang === 'zh' ? '點擊查看完整品飲筆記 →' : 'View tasting sheet →'}</span>
        </div>
      )}
    </article>
  );
});
