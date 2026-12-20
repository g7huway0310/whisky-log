'use client';

import { useMemo } from 'react';
import { Calendar, MapPin, Users, Heart } from 'lucide-react';
import { UI_COPY } from '@/lib/i18n';
import { formatCountryLabel, formatRegionLabel, getCountryMeta } from '@/lib/whiskyRegions';
import { useLang } from '@/components/LangProvider';
import type { WhiskyRecord } from '@/types/whisky';

interface TimelineViewProps {
  whiskies: WhiskyRecord[];
  onSelect: (w: WhiskyRecord) => void;
}

export function TimelineView({ whiskies, onSelect }: TimelineViewProps) {
  const { lang } = useLang();
  const copy = UI_COPY[lang];

  const grouped = useMemo(() => {
    const sorted = [...whiskies].sort((a, b) => {
      const da = new Date(a.drank_at || a.created_at).getTime();
      const db = new Date(b.drank_at || b.created_at).getTime();
      return db - da;
    });

    const buckets = new Map<string, { label: string; items: WhiskyRecord[] }>();
    for (const w of sorted) {
      const d = new Date(w.drank_at || w.created_at);
      const valid = !Number.isNaN(d.getTime());
      const year = valid ? d.getFullYear() : 2026;
      const month = valid ? d.getMonth() + 1 : 1;
      const key = `${year}-${String(month).padStart(2, '0')}`;
      const label =
        lang === 'en'
          ? d.toLocaleDateString('en-US', { year: 'numeric', month: 'long' })
          : `${year} 年 ${month} 月`;

      if (!buckets.has(key)) buckets.set(key, { label, items: [] });
      buckets.get(key)!.items.push(w);
    }

    return Array.from(buckets.entries());
  }, [whiskies, lang]);

  if (!whiskies.length) {
    return (
      <div className="rounded-[24px] bg-surface border border-line p-10 text-center">
        <Calendar className="w-8 h-8 text-ash/50 mx-auto mb-3" />
        <p className="text-sm font-semibold text-ink">{copy.emptyTitle}</p>
        <p className="text-xs text-ash mt-1">{copy.emptyHint}</p>
      </div>
    );
  }

  return (
    <div className="space-y-7">
      {grouped.map(([monthKey, group]) => (
        <section key={monthKey} className="space-y-3">
          <div className="flex items-center gap-3">
            <h3 className="font-serif text-base font-bold text-ink">{group.label}</h3>
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-tagBg text-ash tabular">
              {group.items.length}
            </span>
            <div className="h-px flex-1 bg-line" />
          </div>

          <div className="relative pl-5 border-l-2 border-line space-y-3.5">
            {group.items.map((w) => {
              const country = getCountryMeta(w.country_code);
              const title = lang === 'en' && w.bottle_en ? w.bottle_en : w.bottle_name;
              const dayStr = (w.drank_at || w.created_at || '').slice(5, 10).replace('-', '/');

              return (
                <div
                  key={w.id}
                  onClick={() => onSelect(w)}
                  className="relative bg-surface rounded-2xl border border-line p-4 cursor-pointer hover:border-amberBrand/40 hover:shadow-sm transition flex items-start gap-3.5"
                >
                  {/* Timeline node dot */}
                  <span className="w-3 h-3 rounded-full bg-amberBrand border-2 border-canvas absolute -left-[27px] top-5" />

                  {/* Thumbnail */}
                  <div className="w-16 h-16 rounded-xl bg-canvas border border-line overflow-hidden shrink-0 flex items-center justify-center">
                    {w.photos?.[0] ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={w.photos[0]} alt={title} className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-2xl">🥃</span>
                    )}
                  </div>

                  {/* Body */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-amberBrand tabular">
                        {dayStr}
                      </span>
                      {w.fav && <Heart className="w-3.5 h-3.5 text-copper fill-current shrink-0" />}
                    </div>

                    <h4 className="font-serif font-bold text-ink text-sm sm:text-base truncate mt-0.5">
                      {title}
                    </h4>

                    <div className="text-[11px] text-ash mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span>
                        {country.flag} {formatCountryLabel(w.country_code, lang)} ·{' '}
                        {formatRegionLabel(w.region, lang)}
                      </span>
                      {w.age_statement != null && (
                        <span className="tabular font-medium text-ink">
                          {copy.yearsOld(w.age_statement)}
                        </span>
                      )}
                      {w.abv != null && <span className="tabular">{w.abv}%</span>}
                    </div>

                    {(w.dram_with || w.dram_place || w.drank_location) && (
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-ash">
                        {w.dram_with && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-tagBg text-ink">
                            <Users className="w-3 h-3 text-amberBrand" />
                            {w.dram_with}
                          </span>
                        )}
                        {(w.dram_place || w.drank_location) && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-canvas border border-line">
                            <MapPin className="w-3 h-3 text-amberBrand" />
                            {w.dram_place || w.drank_location}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
