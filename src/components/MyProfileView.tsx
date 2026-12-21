'use client';

import dynamic from 'next/dynamic';
import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Camera, ChevronRight, Share2, UserRound, Wine } from 'lucide-react';
import { HexRadar } from '@/components/HexRadar';
import { AnnualWhiskyRecap } from '@/components/AnnualWhiskyRecap';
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
  const [showAnnualRecap, setShowAnnualRecap] = useState(false);
  const [profile, setProfile] = useState<CheersProfile>(() => ({ nickname: userEmail?.split('@')[0] || '', city: '', approxLat: null, approxLng: null }));
  const [editingProfile, setEditingProfile] = useState(false);
  const [draftNickname, setDraftNickname] = useState('');
  const [draftCity, setDraftCity] = useState('');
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
    setDraftNickname(nickname);
    setDraftCity(profile.city || '');
    setEditingProfile(true);
  };

  const saveProfileEdits = () => {
    const updated = { ...profile, nickname: draftNickname.trim() || nickname, city: draftCity.trim() };
    saveCheersProfile(updated);
    setProfile(updated);
    setEditingProfile(false);
  };

  const shareTaste = async () => {
    const message = lang === 'zh'
      ? `我的 WhiskyLog 風味檔案｜${whiskies.length} 支威士忌｜平均酒精度 ${stats.avgAbv}%｜最愛產區 ${stats.topRegion}`
      : `My WhiskyLog taste profile | ${whiskies.length} whiskies | Avg ABV ${stats.avgAbv}% | Favorite region ${stats.topRegion}`;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 1080;
      canvas.height = 1350;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Canvas unavailable');

      context.fillStyle = '#F5EFE6';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = '#4A2D1C';
      context.fillRect(0, 0, canvas.width, 18);
      context.textAlign = 'left';
      context.fillStyle = '#806047';
      context.font = '600 30px sans-serif';
      context.fillText('WHISKYLOG  /  TASTE JOURNAL', 88, 105);
      context.fillStyle = '#3A2418';
      context.font = '700 72px serif';
      context.fillText(lang === 'zh' ? '我的風味輪廓' : 'My Taste Profile', 88, 220);
      context.font = '500 38px sans-serif';
      context.fillStyle = '#806047';
      context.fillText(nickname.slice(0, 24), 88, 292);

      context.fillStyle = '#E8DCCE';
      context.fillRect(88, 360, 904, 190);
      context.fillStyle = '#806047';
      context.font = '500 24px sans-serif';
      context.fillText(lang === 'zh' ? '收藏酒款' : 'WHISKIES LOGGED', 128, 420);
      context.fillStyle = '#3A2418';
      context.font = '700 68px sans-serif';
      context.fillText(String(whiskies.length), 128, 500);
      context.fillStyle = '#806047';
      context.font = '500 24px sans-serif';
      context.fillText(lang === 'zh' ? '平均酒精度' : 'AVG ABV', 430, 420);
      context.fillStyle = '#3A2418';
      context.font = '700 48px sans-serif';
      context.fillText(stats.avgAbv === '—' ? '—' : `${stats.avgAbv}%`, 430, 500);
      context.fillStyle = '#806047';
      context.font = '500 24px sans-serif';
      context.fillText(lang === 'zh' ? '最常品飲產區' : 'TOP REGION', 710, 420);
      context.fillStyle = '#3A2418';
      context.font = '700 34px sans-serif';
      context.fillText(stats.topRegion.slice(0, 12), 710, 500);

      const axes = lang === 'zh'
        ? ['泥煤', '雪莉', '橡木', '花果', '辛香', '酒體']
        : ['PEAT', 'SHERRY', 'OAK', 'FLORAL', 'SPICE', 'BODY'];
      const values = [stats.scores.peat, stats.scores.sherry, stats.scores.oak, stats.scores.floral, stats.scores.spice, stats.scores.body];
      const cx = 540, cy = 900, radius = 245;
      context.strokeStyle = '#D4C4B2';
      context.lineWidth = 2;
      for (const level of [0.25, 0.5, 0.75, 1]) {
        context.beginPath();
        axes.forEach((_, index) => {
          const angle = index * Math.PI / 3 - Math.PI / 2;
          const x = cx + Math.cos(angle) * radius * level;
          const y = cy + Math.sin(angle) * radius * level;
          if (index === 0) context.moveTo(x, y); else context.lineTo(x, y);
        });
        context.closePath();
        context.stroke();
      }
      context.beginPath();
      const points = values.map((value, index) => {
        const angle = index * Math.PI / 3 - Math.PI / 2;
        return { x: cx + Math.cos(angle) * radius * value / 5, y: cy + Math.sin(angle) * radius * value / 5 };
      });
      points.forEach((point, index) => { if (index === 0) context.moveTo(point.x, point.y); else context.lineTo(point.x, point.y); });
      context.closePath();
      context.fillStyle = 'rgba(139, 93, 58, 0.20)';
      context.strokeStyle = '#765037';
      context.lineWidth = 5;
      context.fill();
      context.stroke();
      context.fillStyle = '#6D503A';
      context.font = '600 24px sans-serif';
      context.textAlign = 'center';
      axes.forEach((axis, index) => {
        const angle = index * Math.PI / 3 - Math.PI / 2;
        context.fillText(axis, cx + Math.cos(angle) * (radius + 55), cy + Math.sin(angle) * (radius + 55));
      });
      context.textAlign = 'left';
      context.fillStyle = '#806047';
      context.font = '500 22px sans-serif';
      context.fillText('Log. Learn. Love your whisky.', 88, 1260);
      context.textAlign = 'right';
      context.fillText(new Date().getFullYear().toString(), 992, 1260);

      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('Unable to render taste card');
      const file = new File([blob], 'whiskylog-taste-profile.png', { type: 'image/png' });
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ title: 'WhiskyLog · Taste Profile', text: message, files: [file] });
      } else {
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = 'whiskylog-taste-profile.png';
        anchor.click();
        URL.revokeObjectURL(url);
      }
    } catch {
      try { await navigator.clipboard.writeText(message); } catch { /* Clipboard unavailable */ }
    }
  };

  const tabs: Array<{ id: Section; label: string }> = [
    { id: 'flavor', label: lang === 'zh' ? '風味進度' : 'Taste' },
    { id: 'timeline', label: lang === 'zh' ? '品飲紀錄' : 'Activity' },
    { id: 'photos', label: lang === 'zh' ? '酒標相簿' : 'Photos' },
    { id: 'stats', label: lang === 'zh' ? '酒櫃統計' : 'Cabinet' },
  ];

  return (
    <>
    {showAnnualRecap ? (
      <AnnualWhiskyRecap whiskies={whiskies} onBack={() => setShowAnnualRecap(false)} onSelectWhisky={onSelectWhisky} />
    ) : <div className="space-y-5">
      <button type="button" onClick={() => setShowAnnualRecap(true)} className="flex w-full items-center justify-between rounded-full bg-[#EDE4D8] px-4 py-3 text-left text-xs font-semibold text-[#6E3D24]">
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
          <button key={tab.id} type="button" onClick={() => setSection(tab.id)} className={`relative min-h-11 px-1 text-[10px] font-semibold transition-colors sm:text-xs ${section === tab.id ? 'text-[#4A2D1C]' : 'text-ash'}`}>
            {tab.label}
            {section === tab.id && <span className="absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-[#4A2D1C]" />}
          </button>
        ))}
      </div>

      {section === 'flavor' && (
        <div className="space-y-5">
          <div className="grid grid-cols-3 gap-3">
            <div><p className="text-[9px] text-ash">{lang === 'zh' ? '平均酒精度' : 'Avg ABV'}</p><p className="mt-1 text-lg font-semibold tabular-nums text-ink">{stats.avgAbv}{stats.avgAbv !== '—' ? '%' : ''}</p></div>
            <div><p className="text-[9px] text-ash">{lang === 'zh' ? '平均年份' : 'Avg age'}</p><p className="mt-1 text-lg font-semibold tabular-nums text-ink">{stats.avgAge ? `${stats.avgAge}年` : '—'}</p></div>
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
            <button key={`${photo.whisky.id}-${index}`} type="button" onClick={() => onSelectWhisky(photo.whisky)} className="overflow-hidden rounded-xl bg-[#E9E1D6] text-left">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photo.src} alt={photo.whisky.bottle_name} loading="lazy" className="aspect-square w-full object-cover" />
              <span className="block truncate px-2 py-2 text-[10px] text-ink">{photo.whisky.bottle_name}</span>
            </button>
          )) : <div className="col-span-2 py-12 text-center text-xs text-ash"><Camera className="mx-auto mb-2 h-6 w-6" />{lang === 'zh' ? '尚未有酒標照片' : 'No label photos yet'}</div>}
        </div>
      )}

      {section === 'stats' && (
        <div className="space-y-5">
          <section><h3 className="mb-3 text-xs font-bold text-ink">{lang === 'zh' ? '常見產區' : 'Top regions'}</h3>{stats.regions.slice(0, 8).map(([name, count]) => <div key={name} className="mb-3"><div className="mb-1 flex justify-between text-[11px]"><span>{formatRegionLabel(name, lang)}</span><span className="tabular-nums text-ash">{count}</span></div><div className="h-1.5 overflow-hidden rounded-full bg-[#E6DDD2]"><div className="h-full rounded-full bg-[#765037]" style={{ width: `${(count / Math.max(1, whiskies.length)) * 100}%` }} /></div></div>)}</section>
          <section><h3 className="mb-3 text-xs font-bold text-ink">{lang === 'zh' ? '偏好用桶' : 'Cask preferences'}</h3>{stats.casks.slice(0, 8).map(([name, count]) => <div key={name} className="mb-2 flex items-center justify-between border-b border-[#E2D8CC] pb-2 text-xs"><span>{name}</span><strong className="tabular-nums">{count}</strong></div>)}</section>
        </div>
      )}
    </div>}
      {editingProfile && (
        <div className="fixed inset-0 z-[90] flex items-end justify-center bg-ink/35 p-3 backdrop-blur-sm sm:items-center" onClick={() => setEditingProfile(false)}>
          <section role="dialog" aria-modal="true" aria-label={lang === 'zh' ? '編輯個人檔案' : 'Edit profile'} onClick={(event) => event.stopPropagation()} className="w-full max-w-md space-y-4 rounded-[26px] bg-[#F8F4EE] p-5 pb-[max(20px,env(safe-area-inset-bottom))] shadow-2xl">
            <div><h3 className="font-serif text-lg font-bold text-ink">{lang === 'zh' ? '編輯個人檔案' : 'Edit profile'}</h3><p className="mt-1 text-[11px] text-ash">{lang === 'zh' ? '這些資訊會用於你的乾杯與分享名片。' : 'Used on your cheers and shared profile.'}</p></div>
            <label className="block space-y-1.5"><span className="text-[10px] font-semibold text-ash">{lang === 'zh' ? '公開暱稱' : 'Display name'}</span><input value={draftNickname} onChange={(event) => setDraftNickname(event.target.value)} maxLength={32} className="h-11 w-full rounded-xl bg-white px-3 text-sm text-ink outline-none ring-1 ring-[#D9CFC1] focus:ring-[#8A6245]" /></label>
            <label className="block space-y-1.5"><span className="text-[10px] font-semibold text-ash">{lang === 'zh' ? '所在城市（選填）' : 'City (optional)'}</span><input value={draftCity} onChange={(event) => setDraftCity(event.target.value)} maxLength={32} placeholder={lang === 'zh' ? '例如：台北' : 'e.g. Taipei'} className="h-11 w-full rounded-xl bg-white px-3 text-sm text-ink outline-none ring-1 ring-[#D9CFC1] focus:ring-[#8A6245]" /></label>
            <div className="grid grid-cols-2 gap-2"><button type="button" onClick={() => setEditingProfile(false)} className="h-11 rounded-full border border-[#B9A997] text-xs font-semibold text-ink">{lang === 'zh' ? '取消' : 'Cancel'}</button><button type="button" onClick={saveProfileEdits} className="h-11 rounded-full bg-[#4A2D1C] text-xs font-semibold text-[#F8EFE4]">{lang === 'zh' ? '儲存' : 'Save'}</button></div>
          </section>
        </div>
      )}
    </>
  );
}
