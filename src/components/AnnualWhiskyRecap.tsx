'use client';

import { useMemo, useState } from 'react';
import { ArrowLeft, CalendarDays, Share2, Sparkles, Trophy } from 'lucide-react';
import { formatCountryLabel, formatRegionLabel } from '@/lib/whiskyRegions';
import { useLang } from '@/components/LangProvider';
import type { WhiskyFlavorScores, WhiskyRecord } from '@/types/whisky';

interface Props { whiskies: WhiskyRecord[]; onBack: () => void; onSelectWhisky: (whisky: WhiskyRecord) => void; }
const AXES: Array<{ key: keyof WhiskyFlavorScores; zh: string; en: string }> = [
  { key: 'peat', zh: '泥煤', en: 'Peat' }, { key: 'sherry', zh: '雪莉', en: 'Sherry' },
  { key: 'oak', zh: '橡木', en: 'Oak' }, { key: 'floral', zh: '花果', en: 'Floral' },
  { key: 'spice', zh: '辛香', en: 'Spice' }, { key: 'body', zh: '酒體', en: 'Body' },
];
function tastingDate(w: WhiskyRecord): Date | null {
  const d = new Date(w.drank_at || w.created_at);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function AnnualWhiskyRecap({ whiskies, onBack, onSelectWhisky }: Props) {
  const { lang } = useLang();
  const zh = lang === 'zh';
  const years = useMemo(() => [...new Set([...whiskies.map(tastingDate).filter((d): d is Date => !!d).map(d => d.getFullYear()), new Date().getFullYear()])].sort((a,b) => b-a), [whiskies]);
  const [year, setYear] = useState(years[0] || new Date().getFullYear());
  const data = useMemo(() => {
    const entries = whiskies.filter(w => tastingDate(w)?.getFullYear() === year);
    const countBy = (values: Array<string | null | undefined>) => {
      const map = new Map<string, number>();
      values.forEach(v => { const key = String(v || '').trim(); if (key) map.set(key, (map.get(key) || 0) + 1); });
      return [...map.entries()].sort((a,b) => b[1]-a[1]);
    };
    const rated = entries.filter(w => typeof w.rating === 'number' && Number.isFinite(w.rating));
    const representative = [...rated].sort((a,b) => Number(b.rating)-Number(a.rating))[0] || entries.find(w => w.fav) || entries[0] || null;
    const monthly = Array.from({ length: 12 }, (_, m) => entries.filter(w => tastingDate(w)?.getMonth() === m).length);
    const abvs = entries.map(w => w.abv).filter((v): v is number => typeof v === 'number' && v > 0 && Number.isFinite(v));
    const scores = {} as WhiskyFlavorScores;
    AXES.forEach(({key}) => {
      const values = entries.map(w => w.flavor_scores?.[key]).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
      scores[key] = values.length ? values.reduce((a,b) => a+b, 0) / values.length : 0;
    });
    return {
      entries, monthly, peak: Math.max(0, ...monthly), representative, scores,
      regions: countBy(entries.map(w => w.region)), casks: countBy(entries.map(w => w.cask_type)),
      countries: new Set(entries.map(w => w.country_code)).size,
      distilleries: new Set(entries.map(w => w.distillery).filter(Boolean)).size,
      favorites: entries.filter(w => w.fav).length, rated: rated.length,
      avgAbv: abvs.length ? abvs.reduce((a,b) => a+b, 0) / abvs.length : null,
    };
  }, [whiskies, year]);
  const months = zh ? ['1月','2月','3月','4月','5月','6月','7月','8月','9月','10月','11月','12月'] : ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const bottleTitle = (w: WhiskyRecord) => lang === 'en' && w.bottle_en ? w.bottle_en : w.bottle_name;
  const share = async () => {
    const message = zh
      ? year + ' 年 WhiskyLog 回顧｜品飲 ' + data.entries.length + ' 支｜探索 ' + data.countries + ' 個產國、' + data.distilleries + ' 間蒸餾廠｜最常品飲 ' + (data.regions[0] ? formatRegionLabel(data.regions[0][0], lang) : '—')
      : year + ' WhiskyLog Recap | ' + data.entries.length + ' drams | ' + data.countries + ' countries | Top region: ' + (data.regions[0] ? formatRegionLabel(data.regions[0][0], lang) : '—');
    try { if (navigator.share) await navigator.share({ title: 'WhiskyLog ' + year + ' Recap', text: message }); else await navigator.clipboard.writeText(message); } catch { /* Share sheet dismissed. */ }
  };

  return <div className="space-y-6 pb-4">
    <div className="flex items-center justify-between gap-3">
      <button type="button" onClick={onBack} className="inline-flex min-h-10 items-center gap-2 rounded-full border border-[#D9CFC1] px-3 text-xs font-semibold text-[#5C4432]"><ArrowLeft className="h-4 w-4" />{zh ? '返回我的' : 'Back to profile'}</button>
      <button type="button" onClick={() => void share()} className="inline-flex min-h-10 items-center gap-2 rounded-full bg-[#4A2D1C] px-4 text-xs font-semibold text-[#F8EFE4]"><Share2 className="h-3.5 w-3.5" />{zh ? '分享回顧' : 'Share recap'}</button>
    </div>
    <section className="relative overflow-hidden rounded-[28px] bg-[#3A2418] p-6 text-[#F8EFE4]">
      <div className="absolute -right-8 -top-10 h-44 w-44 rounded-full border border-white/10" />
      <div className="relative flex items-center gap-2 text-[10px] font-semibold tracking-[0.2em] text-[#D9BDA0]"><Sparkles className="h-3.5 w-3.5" /> WHISKYLOG / YEAR IN DRAMS</div>
      <h2 className="relative mt-5 font-serif text-4xl font-bold">{year}</h2>
      <p className="relative mt-1 text-sm text-[#E7D7C7]">{zh ? '把這一年喝過的風味，好好收藏。' : 'A year of drams, remembered.'}</p>
      <div className="relative mt-7 grid grid-cols-3 gap-3 border-t border-white/15 pt-5">
        <div><p className="text-[10px] text-[#D9BDA0]">{zh ? '品飲紀錄' : 'DRAMS'}</p><p className="mt-1 text-3xl font-semibold tabular-nums">{data.entries.length}</p></div>
        <div><p className="text-[10px] text-[#D9BDA0]">{zh ? '探索產國' : 'COUNTRIES'}</p><p className="mt-1 text-3xl font-semibold tabular-nums">{data.countries}</p></div>
        <div><p className="text-[10px] text-[#D9BDA0]">{zh ? '蒸餾廠' : 'DISTILLERIES'}</p><p className="mt-1 text-3xl font-semibold tabular-nums">{data.distilleries}</p></div>
      </div>
    </section>
    <div className="flex items-center justify-between gap-3"><div className="inline-flex items-center gap-2 text-xs font-semibold text-[#5C4432]"><CalendarDays className="h-4 w-4" />{zh ? '選擇回顧年度' : 'Select year'}</div><select aria-label={zh ? '回顧年度' : 'Recap year'} value={year} onChange={e => setYear(Number(e.target.value))} className="h-9 rounded-full border border-[#D9CFC1] bg-[#F8F4EE] px-3 text-xs font-semibold text-[#4A2D1C] outline-none">{years.map(y => <option key={y} value={y}>{y}</option>)}</select></div>
    {data.entries.length === 0 ? <div className="rounded-[24px] bg-[#EEE6DC] px-5 py-12 text-center"><CalendarDays className="mx-auto h-8 w-8 text-[#8A715C]" /><p className="mt-3 text-sm font-semibold text-[#4A2D1C]">{zh ? year + ' 年還沒有品飲紀錄' : 'No tasting logs in ' + year}</p><p className="mt-1 text-xs text-[#8A715C]">{zh ? '開始記錄每一杯，明年就會有專屬回顧。' : 'Log your drams to build next year’s recap.'}</p></div> : <>
      <section className="rounded-[24px] bg-[#F0E8DE] p-5">
        <div className="mb-5 flex items-center justify-between"><h3 className="font-serif text-lg font-bold text-[#3A2418]">{zh ? '你的品飲節奏' : 'Your tasting rhythm'}</h3><span className="text-[10px] text-[#8A715C]">{zh ? '每月紀錄' : 'DRAMS / MONTH'}</span></div>
        <div className="grid grid-cols-12 items-end gap-1.5">{data.monthly.map((count,i) => <div key={i} className="flex min-w-0 flex-col items-center gap-2"><span className="text-[9px] tabular-nums text-[#8A715C]">{count || ''}</span><div className="flex h-24 w-full items-end overflow-hidden rounded-full bg-[#E2D5C7]"><div className="w-full rounded-full bg-[#765037]" style={{height: count ? Math.max(8, count / Math.max(1,data.peak) * 100) + '%' : '0%'}} /></div><span className="text-[8px] text-[#8A715C]">{months[i]}</span></div>)}</div>
        {data.peak > 0 && <p className="mt-4 text-xs text-[#6B4B34]">{zh ? '最常舉杯的月份是 ' + months[data.monthly.indexOf(data.peak)] + '，共 ' + data.peak + ' 筆紀錄。' : 'Your busiest month was ' + months[data.monthly.indexOf(data.peak)] + ' with ' + data.peak + ' drams.'}</p>}
      </section>
      <section className="grid grid-cols-2 gap-3">
        {[[zh?'平均酒精度':'AVG ABV',data.avgAbv === null ? '—' : data.avgAbv.toFixed(1)+'%'],[zh?'收藏酒款':'FAVORITES',String(data.favorites)],[zh?'有評分紀錄':'RATED DRAMS',String(data.rated)],[zh?'探索產區':'REGIONS',String(data.regions.length)]].map(([label,value]) => <div key={label} className="rounded-[22px] bg-[#EEE6DC] p-4"><p className="text-[10px] text-[#8A715C]">{label}</p><p className="mt-2 text-2xl font-semibold tabular-nums text-[#3A2418]">{value}</p></div>)}
      </section>
      <section className="space-y-3 rounded-[24px] border border-[#E0D5C8] p-5"><h3 className="font-serif text-lg font-bold text-[#3A2418]">{zh ? '今年的風味輪廓' : 'Your flavor profile'}</h3>
        {AXES.map(({key,zh:labelZh,en}) => <div key={key}><div className="mb-1 flex justify-between text-[11px] text-[#6B4B34]"><span>{zh ? labelZh : en}</span><span className="tabular-nums">{data.scores[key] ? data.scores[key].toFixed(1) : '—'}</span></div><div className="h-1.5 overflow-hidden rounded-full bg-[#E9E0D6]"><div className="h-full rounded-full bg-[#765037]" style={{width: Math.max(0,Math.min(100,data.scores[key]*20))+'%'}} /></div></div>)}
        <p className="pt-1 text-[10px] text-[#9A8775]">{zh ? '僅使用有填寫風味分數的品飲紀錄計算。' : 'Calculated only from logs with recorded flavor scores.'}</p>
      </section>
      <section className="grid grid-cols-2 gap-3">
        <div className="rounded-[22px] bg-[#EEE6DC] p-4"><p className="text-[10px] text-[#8A715C]">{zh ? '最常品飲產區' : 'TOP REGION'}</p><p className="mt-2 truncate text-base font-bold text-[#3A2418]">{data.regions[0] ? formatRegionLabel(data.regions[0][0],lang) : '—'}</p><p className="mt-1 text-[10px] text-[#8A715C]">{data.regions[0]?.[1] || 0} {zh?'筆':'drams'}</p></div>
        <div className="rounded-[22px] bg-[#EEE6DC] p-4"><p className="text-[10px] text-[#8A715C]">{zh ? '最常使用酒桶' : 'TOP CASK'}</p><p className="mt-2 truncate text-base font-bold text-[#3A2418]">{data.casks[0]?.[0] || '—'}</p><p className="mt-1 text-[10px] text-[#8A715C]">{data.casks[0]?.[1] || 0} {zh?'筆':'drams'}</p></div>
      </section>
      {data.representative && <section><div className="mb-3 flex items-center gap-2"><Trophy className="h-4 w-4 text-[#8A6245]" /><h3 className="font-serif text-lg font-bold text-[#3A2418]">{zh ? '年度代表酒款' : 'Dram of the year'}</h3></div><button type="button" onClick={() => onSelectWhisky(data.representative!)} className="flex w-full items-center gap-4 rounded-[24px] bg-[#3A2418] p-4 text-left text-[#F8EFE4]">{data.representative.photos?.[0] ? <img src={data.representative.photos[0]} alt="" className="h-24 w-20 shrink-0 rounded-xl object-cover" /> : <div className="flex h-24 w-20 shrink-0 items-center justify-center rounded-xl bg-white/10 text-3xl">🥃</div>}<div className="min-w-0 flex-1"><p className="truncate font-serif text-base font-bold">{bottleTitle(data.representative)}</p><p className="mt-1 truncate text-[11px] text-[#D9BDA0]">{data.representative.distillery || formatCountryLabel(data.representative.country_code,lang)}</p><p className="mt-2 text-[10px] text-[#D9BDA0]">{typeof data.representative.rating === 'number' ? (zh?'你的評分':'Your rating')+' · '+data.representative.rating.toFixed(1)+' / 5' : zh?'依收藏紀錄選出':'Selected from favorites'}</p></div><span className="shrink-0 text-lg">↗</span></button></section>}
    </>}
    <p className="text-center text-[10px] tracking-[0.12em] text-[#A18E7C]">LOG. LEARN. LOVE YOUR WHISKY.</p>
  </div>;
}
