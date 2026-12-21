'use client';

import { memo } from 'react';
import { Heart, MapPin, Users } from 'lucide-react';
import { UI_COPY } from '@/lib/i18n';
import { formatCountryLabel, formatRegionLabel, getCountryMeta } from '@/lib/whiskyRegions';
import { formatStyleTag, isHighballWhisky } from '@/lib/whiskyTags';
import { useLang } from '@/components/LangProvider';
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
  const country = getCountryMeta(whisky.country_code);
  const title = lang === 'en' && whisky.bottle_en ? whisky.bottle_en : whisky.bottle_name;
  const secondary = lang === 'en' ? whisky.bottle_name : whisky.bottle_en;
  const note = lang === 'en' && whisky.tasting_notes_en ? whisky.tasting_notes_en : whisky.note;
  const date = (whisky.drank_at || whisky.created_at || '').slice(0, 10).replace(/-/g, '/');
  const origin = [country.flag, formatCountryLabel(whisky.country_code, lang), formatRegionLabel(whisky.region, lang)].filter(Boolean).join(' · ');
  const photos = (whisky.photos || []).filter(Boolean).slice(0, 2);

  return (
    <article
      onClick={() => onSelect(whisky)}
      className="group cursor-pointer border-b border-[#D9CFC1] py-5 first:pt-2 last:border-0"
    >
      <div className="flex items-center justify-between gap-3 text-[11px] text-ash">
        <div className="min-w-0 truncate">{origin}<span className="mx-2 opacity-40">·</span>{date}</div>
        <button
          type="button"
          onClick={(event) => { event.stopPropagation(); onToggleFav(whisky); }}
          aria-label={whisky.fav ? 'Remove favorite' : 'Add favorite'}
          className={\`-mr-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors \${whisky.fav ? 'text-[#9B4A2D]' : 'text-ash hover:text-[#9B4A2D]'}\`}
        >
          <Heart className={\`h-[18px] w-[18px] \${whisky.fav ? 'fill-current' : ''}\`} />
        </button>
      </div>

      <div className="mt-1.5">
        <h3 className="font-serif text-[19px] font-bold leading-snug tracking-[-0.02em] text-ink sm:text-xl">{title}</h3>
        {secondary && secondary.toLowerCase() !== title.toLowerCase() && <p className="mt-0.5 truncate text-[11px] text-ash">{secondary}</p>}
        <p className="mt-1 text-xs text-ink/65">{whisky.distillery}{whisky.bottler && whisky.bottler !== 'OB' ? \` · IB \${whisky.bottler}\` : ''}</p>
      </div>

      {note && <p className="mt-2 line-clamp-2 text-[13px] leading-[1.65] text-ink/80">「{note}」</p>}

      <div className="mt-4 grid grid-cols-4 gap-2">
        <div className="min-w-0">
          <p className="text-[9px] tracking-wide text-ash">年份</p>
          <p className="mt-0.5 truncate text-[15px] font-semibold tabular-nums text-ink">{whisky.age_statement != null ? \`\${whisky.age_statement}年\` : 'NAS'}</p>
        </div>
        <div className="min-w-0">
          <p className="text-[9px] tracking-wide text-ash">酒精度</p>
          <p className="mt-0.5 truncate text-[15px] font-semibold tabular-nums text-ink">{whisky.abv != null ? \`\${whisky.abv}%\` : '—'}</p>
        </div>
        <div className="min-w-0">
          <p className="text-[9px] tracking-wide text-ash">用桶</p>
          <p className="mt-0.5 truncate text-[13px] font-semibold text-ink">{whisky.cask_type || '—'}</p>
        </div>
        <div className="min-w-0">
          <p className="text-[9px] tracking-wide text-ash">評分</p>
          <p className="mt-0.5 truncate text-[15px] font-semibold tabular-nums text-ink">{typeof whisky.rating === 'number' ? whisky.rating.toFixed(1) : '—'}</p>
        </div>
      </div>

      {photos.length > 0 && (
        <div className={\`mt-4 grid gap-2 \${photos.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}\`}>
          {photos.map((src, index) => (
            <div key={\`\${whisky.id}-photo-\${index}\`} className="aspect-[16/10] overflow-hidden rounded-xl bg-[#E9E1D6]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt={\`\${title} photo \${index + 1}\`} loading="lazy" decoding="async" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.02]" />
            </div>
          ))}
        </div>
      )}

      {(whisky.dram_with || whisky.dram_place || whisky.style_tags?.length > 0) && (
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[10px] text-ash">
          {whisky.dram_place && <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" />{whisky.dram_place}</span>}
          {whisky.dram_with && <span className="inline-flex items-center gap-1"><Users className="h-3 w-3" />{whisky.dram_with}</span>}
          {isHighballWhisky(whisky) && <span>🫧 Highball</span>}
          {(whisky.style_tags || []).slice(0, 3).map((tag) => (
            <button key={tag} type="button" onClick={(event) => { event.stopPropagation(); onClickStyleTag?.(tag); }} className="text-amberBrand">#{formatStyleTag(tag, lang)}</button>
          ))}
        </div>
      )}
    </article>
  );
});
