'use client';

import dynamic from 'next/dynamic';
import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Camera, ChevronRight, Share2, UserRound, Wine } from 'lucide-react';
import { HexRadar } from '@/components/HexRadar';
import { formatRegionLabel } from '@/lib/whiskyRegions';
import { loadCheersProfile, saveCheersProfile } from '@/lib/cheersUtils';
import { useLang } from '@/components/LangProvider';
import type { CheersProfile, WhiskyFlavorScores, WhiskyRecord } from '@/types/whisky';

const TimelineView = dynamic(
  () => import('@/components/TimelineView').then((m) => m.TimelineView),
  { ssr: false }
);

type Section = 'flavor' | 'timeline' | 'photos' | 'stats';

interface Props {
  whiskies: WhiskyRecord[];
  userEmail?: string;
  onSelectWhisky: (whisky: WhiskyRecord) => void;
}

const EMPTY_SCORES: WhiskyFlavorScores = { peat: 3, sherry: 3, oak: 3, floral: 3, spice: 3, body: 3 };

export function MyProfileView({ whiskies, userEmail, onSelectWhisky }: Props) {
  const { lang } = useLang();
  const [section, setSection] = useState<Section>('flavor');
  const [profile, setProfile] = useState<CheersProfile>(() => ({ nickname: userEmail?.split('@')[0] || '', city: '', approxLat: null, approxLng: null }));
  useEffect(() => { setProfile(loadCheersProfile(userEmail)); }, [userEmail]);
  const nickname = profile.nickname || userEmail?.split('@')[0] || (lang === 'zh' ? '威士忌愛好者' : 'Whisky lover');

  const stats = useMemo(() => {
    const scores: WhiskyFlavorScores = { ...EMPTY_SCORES };
    if (whiskies.length) {
      (Object.keys(scores) as Array<keyof WhiskyFlavorScores>).forEach((key) => {
        scores[key] = Math.round(whiskies.reduce((sum, whisky) => sum + Number(whisky.flavor_scores?.[key] ?? 3), 0) / whiskies.length * 10) / 10;
      });
    }
    const abv = whiskies.map((w) => w.abv).filter((n): n is number => typeof n === 'number' && n > 0);
    const ages = whiskies.map((w) => w.age_statement).filter((n): n is number => typeof n === 'number' && n > 0);
    const regions = new Map<string, number>();
    const casks = new Map<string, number>();
    whiskies.forEach((w) => {
      if (w.region) regions.set(w.region, (regions.get(w.region) || 0) + 1);
      if (w.cask_type) casks.set(w.cask_type, (casks.get(w.cask_type) || 0) + 1);
    });
    const topRegion = [...regions.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '—';
    const topCask = [...casks.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '—';
    return {
      scores,
      avgAbv: abv.length ? (abv.reduce((sum, n) => sum + n, 0) / abv.length).toFixed(1) : '—',
      avgAge: ages.length ? Math.round(ages.reduce((sum, n) => sum + n, 0) / ages.length) : null,
      topRegion: topRegion === '—' ? '—' : formatRegionLabel(topRegion, lang),
      topCask,
      topCaskCount: casks.get(topCask) || 0,
      regions: [...regions.entries()].sort((a, b) => b[1] - a[1]),
      casks: [...casks.entries()].sort((a, b) => b[1] - a[1]),
      photos: whiskies.flatMap((w) => (w.photos || []).map((src) => ({ src, whisky: w }))),
    };
  }, [whiskies, lang]);

  const editProfile = () => {
    const nextName = window.prompt(lang === 'zh' ? '設定公開暱稱' : 'Set your display name', nickname);
    if (nextName === null) return;
    const updated = { ...profile, nickname: nextName.trim() || nickname };
    saveCheersProfile(updated);
    setProfile(updated);
  };

  const shareTaste = async () => {
    const message = lang === 'zh'
      ? \`我的 WhiskyLog 風味檔案｜\${whiskies.length} 支威士忌｜平均酒精度 \${stats.avgAbv}%｜最愛產區 \${stats.topRegion}\`
      : \`My WhiskyLog taste profile | \${whiskies.length} whiskies | Avg ABV \${stats.avgAbv}% | Favorite region \${stats.topRegion}\`;
    try {
      if (navigator.share) await navigator.share({ title: 'WhiskyLog', text: message, url: window.location.origin });
      else await navigator.clipboard.writeText(message);
    } catch {
      // Share sheet dismissal is not an error.
    }
  };

  const tabs: Array<{ id: Section; label: string }> = [
    { id: 'flavor', label: lang === 'zh' ? '風味進度' : 'Taste' },
    { id: 'timeline', label: lang === 'zh' ? '品飲紀錄' : 'Activity' },
    { id: 'photos', label: lang === 'zh' ? '酒標相簿' : 'Photos' },
    { id: 'stats', label: lang === 'zh' ? '酒櫃統計' : 'Cabinet' },
  ];

  return (
    <div className="space-y-5">
      <button type="button" onClick={() => setSection('timeline')} className="flex w-full items-center justify-between rounded-full bg-[#EDE4D8] px-4 py-3 text-left text-xs font-semibold text-[#6E3D24]">
        <span className="inline-flex items-center gap-2"><CalendarDays className="h-4 w-4" />{lang === 'zh' ? '看看你的年度品飲大事紀' : 'Your annual tasting recap'}</span>
        <ChevronRight className="h-4 w-4" />
      </button>

      <section className="flex items-center gap-4 py-1">
        <div className="flex h-[68px] w-[68px] shrink-0 items-center justify-center rounded-[22px] bg-[#3A2418] text-[#F6EBDD]">
          <UserRound className="h-8 w-8" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-serif text-xl font-bold text-ink">{nickname}</h2>
          <p className="mt-1 text-xs text-ash">{whiskies.length} {lang === 'zh' ? '支威士忌' : 'whiskies logged'}</p>
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={editProfile} className="rounded-full border border-[#B9A997] px-3 py-1.5 text-[10px] font-semibold text-ink">{lang === 'zh' ? '編輯個人檔案' : 'Edit profile'}</button>
            <button type="button" onClick={() => void shareTaste()} className="inline-flex items-center gap-1 rounded-full border border-[#B9A997] px-3 py-1.5 text-[10px] font-semibold text-ink"><Share2 className="h-3 w-3" />{lang === 'zh' ? '分享風味卡' : 'Share taste'}</button>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-4 border-b border-[#D9CFC1]">
        {tabs.map((tab) => (
          <button key={tab.id} type="button" onClick={() => setSection(tab.id)} className={\`relative min-h-11 px-1 text-[10px] font-semibold transition-colors sm:text-xs \${section === tab.id ? 'text-[#4A2D1C]' : 'text-ash'}\`}>
            {tab.label}
            {section === tab.id && <span className="absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-[#4A2D1C]" />}
          </button>
        ))}
      </div>

      {section === 'flavor' && (
        <div className="space-y-5">
          <div className="grid grid-cols-3 gap-3">
            <div><p className="text-[9px] text-ash">{lang === 'zh' ? '平均酒精度' : 'Avg ABV'}</p><p className="mt-1 text-lg font-semibold tabular-nums text-ink">{stats.avgAbv}{stats.avgAbv !== '—' ? '%' : ''}</p></div>
            <div><p className="text-[9px] text-ash">{lang === 'zh' ? '平均年份' : 'Avg age'}</p><p className="mt-1 text-lg font-semibold tabular-nums text-ink">{stats.avgAge ? \`\${stats.avgAge}年\` : '—'}</p></div>
            <div className="min-w-0"><p className="text-[9px] text-ash">{lang === 'zh' ? '最愛產區' : 'Top region'}</p><p className="mt-1 truncate text-sm font-semibold text-ink">{stats.topRegion}</p></div>
          </div>
          <div className="flex justify-center py-2"><HexRadar scores={stats.scores} size={248} showValues /></div>
          <p className="text-center text-[11px] text-ash">{lang === 'zh' ? '根據全部品飲紀錄計算的六維風味輪廓' : 'Six-axis profile calculated from all tasting logs'}</p>
          <button type="button" onClick={() => setSection('stats')} className="w-full rounded-full border border-[#B9A997] py-3 text-xs font-semibold text-ink">{lang === 'zh' ? '查看更多風味分析' : 'Explore taste analytics'}</button>
          <div className="grid grid-cols-2 gap-3">
            <button type="button" onClick={() => setSection('timeline')} className="rounded-2xl bg-[#EEE6DC] p-4 text-left"><CalendarDays className="h-5 w-5 text-[#795239]" /><p className="mt-3 text-xs font-semibold text-ink">{lang === 'zh' ? '品飲紀錄' : 'Tasting activity'}</p><p className="mt-1 text-[10px] text-ash">{whiskies.length} {lang === 'zh' ? '筆紀錄' : 'entries'}</p></button>
            <button type="button" onClick={() => setSection('stats')} className="rounded-2xl bg-[#EEE6DC] p-4 text-left"><Wine className="h-5 w-5 text-[#795239]" /><p className="mt-3 text-xs font-semibold text-ink">{lang === 'zh' ? '偏好用桶統計' : 'Cask preferences'}</p><p className="mt-1 text-[10px] text-ash">{stats.topCask}</p></button>
          </div>
        </div>
      )}

      {section === 'timeline' && <TimelineView whiskies={whiskies} onSelect={onSelectWhisky} />}

      {section === 'photos' && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {stats.photos.length ? stats.photos.map((photo, index) => (
            <button key={\`\${photo.whisky.id}-\${index}\`} type="button" onClick={() => onSelectWhisky(photo.whisky)} className="overflow-hidden rounded-xl bg-[#E9E1D6] text-left">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photo.src} alt={photo.whisky.bottle_name} loading="lazy" className="aspect-square w-full object-cover" />
              <span className="block truncate px-2 py-2 text-[10px] text-ink">{photo.whisky.bottle_name}</span>
            </button>
          )) : <div className="col-span-2 py-12 text-center text-xs text-ash"><Camera className="mx-auto mb-2 h-6 w-6" />{lang === 'zh' ? '尚未有酒標照片' : 'No label photos yet'}</div>}
        </div>
      )}

      {section === 'stats' && (
        <div className="space-y-5">
          <section><h3 className="mb-3 text-xs font-bold text-ink">{lang === 'zh' ? '常見產區' : 'Top regions'}</h3>{stats.regions.slice(0, 8).map(([name, count]) => <div key={name} className="mb-3"><div className="mb-1 flex justify-between text-[11px]"><span>{formatRegionLabel(name, lang)}</span><span className="tabular-nums text-ash">{count}</span></div><div className="h-1.5 overflow-hidden rounded-full bg-[#E6DDD2]"><div className="h-full rounded-full bg-[#765037]" style={{ width: \`\${(count / Math.max(1, whiskies.length)) * 100}%\` }} /></div></div>)}</section>
          <section><h3 className="mb-3 text-xs font-bold text-ink">{lang === 'zh' ? '偏好用桶' : 'Cask preferences'}</h3>{stats.casks.slice(0, 8).map(([name, count]) => <div key={name} className="mb-2 flex items-center justify-between border-b border-[#E2D8CC] pb-2 text-xs"><span>{name}</span><strong className="tabular-nums">{count}</strong></div>)}</section>
        </div>
      )}
    </div>
  );
}
