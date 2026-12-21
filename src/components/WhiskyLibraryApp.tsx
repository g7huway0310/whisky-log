'use client';

import dynamic from 'next/dynamic';
import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import {
  Search,
  Heart,
  X,
  RotateCcw,
  Sparkles,
  Settings,
  Plus,
  Home,
  UserRound,
  MapPinned,
  Wine,
  Languages,
  LogOut,
  QrCode,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { deleteWhiskyPhotos } from '@/lib/photoStorage';
import { ensureWhiskySession, WhiskySaveError } from '@/lib/whiskySaveErrors';
import { formatDistanceLabel, loadCheersProfile } from '@/lib/cheersUtils';
import { UI_COPY } from '@/lib/i18n';
import { WHISKY_COUNTRIES } from '@/lib/whiskyRegions';
import { formatStyleTag, isHighballWhisky } from '@/lib/whiskyTags';
import { DEMO_WHISKIES } from '@/lib/demoWhiskies';
import { BrandLogo } from '@/components/BrandLogo';
import { useLang } from '@/components/LangProvider';
import { WhiskyCard } from '@/components/WhiskyCard';
import type { CountryCode, WhiskyCheer, WhiskyRecord } from '@/types/whisky';

const MyProfileView = dynamic(
  () => import('@/components/MyProfileView').then((m) => m.MyProfileView),
  { ssr: false }
);

const WhiskyAtlasMap = dynamic(
  () => import('@/components/WhiskyAtlasMap').then((m) => m.WhiskyAtlasMap),
  {
    loading: () => (
      <div className="rounded-[24px] bg-surface border border-line p-10 text-center text-xs text-ash animate-pulse">
        Loading Scotland & World Whisky Atlas…
      </div>
    ),
  }
);

const WhiskyDetailModal = dynamic(
  () => import('@/components/WhiskyDetailModal').then((m) => m.WhiskyDetailModal),
  { ssr: false }
);

const ScanModal = dynamic(
  () => import('@/components/ScanModal').then((m) => m.ScanModal),
  { ssr: false }
);

const RemoteCheersView = dynamic(
  () => import('@/components/RemoteCheersView').then((m) => m.RemoteCheersView),
  {
    loading: () => (
      <div className="rounded-[24px] bg-surface border border-line p-10 text-center text-xs text-ash animate-pulse">
        Opening Remote Cheers…
      </div>
    ),
  }
);

const InviteBuddyModal = dynamic(
  () => import('@/components/InviteBuddyModal').then((m) => m.InviteBuddyModal),
  { ssr: false }
);

const PENDING_INVITE_KEY = 'whiskylog_pending_invite_v1';

interface WhiskyLibraryAppProps {
  mode: 'cloud' | 'demo';
  userId: string;
  userEmail?: string;
  initialWhiskies: WhiskyRecord[];
}

type ActiveTab = 'library' | 'atlas' | 'cheers' | 'profile';

const DEMO_STORAGE_KEY = 'whiskylog_demo_records_v1';

export function WhiskyLibraryApp({
  mode,
  userId,
  userEmail,
  initialWhiskies,
}: WhiskyLibraryAppProps) {
  const { lang, toggleLang } = useLang();
  const copy = UI_COPY[lang];

  const [whiskies, setWhiskies] = useState<WhiskyRecord[]>(initialWhiskies);
  const [activeTab, setActiveTab] = useState<ActiveTab>('library');
  const [showSettings, setShowSettings] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [summaryPage, setSummaryPage] = useState(0);
  const [summaryTouchStart, setSummaryTouchStart] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [favOnly, setFavOnly] = useState(false);
  const [highballOnly, setHighballOnly] = useState(false);
  const [countryFilter, setCountryFilter] = useState<CountryCode | 'ALL'>('ALL');
  const [styleTagFilter, setStyleTagFilter] = useState<string | null>(null);
  const [selectedWhisky, setSelectedWhisky] = useState<WhiskyRecord | null>(null);
  const [showScanModal, setShowScanModal] = useState(false);
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [inviteBanner, setInviteBanner] = useState<string | null>(null);
  const [latestIncomingCheer, setLatestIncomingCheer] = useState<WhiskyCheer | null>(null);
  const [incomingCheersCount, setIncomingCheersCount] = useState(0);

  // Auto-redeem ?invite=WLOG-XXXX from URL or pending login invite
  useEffect(() => {
    let code = '';
    try {
      const url = new URL(window.location.href);
      const fromUrl = url.searchParams.get('invite')?.trim().toUpperCase() || '';
      if (fromUrl) {
        code = fromUrl;
        url.searchParams.delete('invite');
        window.history.replaceState({}, '', url.pathname + url.search + url.hash);
      } else {
        code = (window.localStorage.getItem(PENDING_INVITE_KEY) || '').trim().toUpperCase();
      }
      if (code) {
        window.localStorage.removeItem(PENDING_INVITE_KEY);
      }
    } catch {
      return;
    }

    if (!code) return;

    if (mode === 'demo') {
      setInviteBanner(`🥂 展示模式：已接受邀請碼 ${code}！`);
      setActiveTab('cheers');
      return;
    }

    const supabase = createClient();
    void supabase
      .rpc('redeem_buddy_invite', { p_code: code })
      .then(({ data }) => {
        const res = (data || {}) as { status?: string; nickname?: string; city?: string };
        if (res.status === 'connected') {
          setInviteBanner(
            `🥂 已與「${res.nickname || '威士忌酒友'}」${res.city ? `（${res.city}）` : ''}成為互認酒友！現在可以互看酒友圈酒款並隔空乾杯 🥃`
          );
          setActiveTab('cheers');
        }
      });
  }, [mode]);

  // Non-blocking background check for recent incoming remote cheers
  useEffect(() => {
    if (mode !== 'cloud') return;
    let active = true;
    const supabase = createClient();
    void supabase
      .from('whisky_cheers')
      .select('*')
      .eq('recipient_user_id', userId)
      .neq('from_user_id', userId)
      .order('created_at', { ascending: false })
      .limit(10)
      .then(({ data }) => {
        if (!active || !Array.isArray(data)) return;
        setIncomingCheersCount(data.length);
        if (data[0]) setLatestIncomingCheer(data[0] as WhiskyCheer);
      });
    return () => {
      active = false;
    };
  }, [mode, userId]);

  // Hydrate persisted demo edits from localStorage when in demo mode
  useEffect(() => {
    if (mode !== 'demo') return;
    try {
      const raw = window.localStorage.getItem(DEMO_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as WhiskyRecord[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          setWhiskies(parsed);
        }
      }
    } catch {
      // Ignore invalid localStorage
    }
  }, [mode]);

  const persistDemo = useCallback(
    (next: WhiskyRecord[]) => {
      if (mode !== 'demo') return;
      try {
        window.localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore quota errors
      }
    },
    [mode]
  );

  const resetDemo = useCallback(() => {
    setWhiskies(DEMO_WHISKIES);
    persistDemo(DEMO_WHISKIES);
  }, [persistDemo]);

  const highballCount = useMemo(
    () => whiskies.reduce((acc, w) => acc + (isHighballWhisky(w) ? 1 : 0), 0),
    [whiskies]
  );

  const filteredWhiskies = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return whiskies.filter((w) => {
      if (favOnly && !w.fav) return false;
      if (highballOnly && !isHighballWhisky(w)) return false;
      if (countryFilter !== 'ALL' && w.country_code !== countryFilter) return false;
      if (styleTagFilter && !(w.style_tags || []).includes(styleTagFilter)) return false;
      if (!q) return true;
      const hay = [
        w.bottle_name,
        w.bottle_en,
        w.distillery,
        w.distillery_en,
        w.bottler,
        w.region,
        w.cask_type,
        w.note,
        w.tasting_notes_en,
        w.dram_with,
        w.dram_place,
        ...(w.flavor_tags || []),
        ...(w.flavor_tags_en || []),
        ...(w.style_tags || []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [whiskies, deferredSearch, favOnly, highballOnly, countryFilter, styleTagFilter]);

  const availableCountries = useMemo(() => {
    const counts = new Map<CountryCode, number>();
    for (const w of whiskies) {
      counts.set(w.country_code, (counts.get(w.country_code) || 0) + 1);
    }
    return WHISKY_COUNTRIES.filter((c) => (counts.get(c.code) || 0) > 0).map((c) => ({
      ...c,
      count: counts.get(c.code) || 0,
    }));
  }, [whiskies]);

  const handleToggleFav = useCallback(
    async (target: WhiskyRecord) => {
      const nextFav = !target.fav;
      setWhiskies((prev) => {
        const nextList = prev.map((w) => (w.id === target.id ? { ...w, fav: nextFav } : w));
        persistDemo(nextList);
        return nextList;
      });
      setSelectedWhisky((prev) => (prev?.id === target.id ? { ...prev, fav: nextFav } : prev));

      if (mode === 'demo') return;

      const supabase = createClient();
      await supabase.from('whiskies').update({ fav: nextFav }).eq('id', target.id);
    },
    [mode, persistDemo]
  );

  const handleSaveNewWhisky = useCallback(
    async (draft: Omit<WhiskyRecord, 'id' | 'created_at'>, requestId?: string) => {
      if (mode === 'demo') {
        const created: WhiskyRecord = {
          ...draft,
          id: `demo-${Date.now()}`,
          created_at: new Date().toISOString(),
        };
        setWhiskies((prev) => {
          const nextList = [created, ...prev];
          persistDemo(nextList);
          return nextList;
        });
        return;
      }

      const supabase = createClient();
      await ensureWhiskySession(supabase, '資料庫寫入前 Session 檢查');
      // Batch entries keep this UUID in IndexedDB. Reusing it makes retries safe even
      // when Postgres committed successfully but the browser timed out before receiving
      // the response. The primary key on whiskies.id is the atomic idempotency guard.
      const recordId = requestId || crypto.randomUUID();
      const { data: existing, error: lookupError } = await supabase
        .from('whiskies')
        .select()
        .eq('id', recordId)
        .eq('user_id', userId)
        .maybeSingle();

      if (lookupError) {
        throw new WhiskySaveError('Supabase whiskies 冪等性查詢', lookupError.message, undefined, lookupError.code, lookupError.details || undefined, lookupError.hint || undefined);
      }
      if (existing) {
        setWhiskies((prev) => prev.some((item) => item.id === recordId) ? prev : [existing as WhiskyRecord, ...prev]);
        return;
      }

      const { data, error } = await supabase
        .from('whiskies')
        .insert({ ...draft, id: recordId })
        .select()
        .single();

      if (error) {
        // A concurrent retry may have won the insert race, or the previous request
        // may have committed while its response was lost. Confirm by the stable ID.
        if (error.code === '23505') {
          const { data: committed, error: confirmError } = await supabase
            .from('whiskies')
            .select()
            .eq('id', recordId)
            .eq('user_id', userId)
            .maybeSingle();
          if (!confirmError && committed) {
            setWhiskies((prev) => prev.some((item) => item.id === recordId) ? prev : [committed as WhiskyRecord, ...prev]);
            return;
          }
        }
        throw new WhiskySaveError(
          'Supabase whiskies 資料庫 INSERT',
          error.message,
          error.code === 'PGRST301' ? 401 : error.code === '42501' ? 403 : ['23505', '23503'].includes(error.code) ? 409 : ['23502', '22P02'].includes(error.code) ? 400 : undefined,
          error.code,
          error.details || undefined,
          error.hint || undefined
        );
      }
      if (!data) {
        throw new WhiskySaveError('Supabase whiskies 資料庫 INSERT', '資料庫未回傳新增紀錄。');
      }
      setWhiskies((prev) => prev.some((item) => item.id === recordId) ? prev : [data as WhiskyRecord, ...prev]);
    },
    [mode, persistDemo, userId]
  );

  const handleUpdateWhisky = useCallback(
    async (updated: WhiskyRecord) => {
      setWhiskies((prev) => {
        const nextList = prev.map((w) => (w.id === updated.id ? updated : w));
        persistDemo(nextList);
        return nextList;
      });
      setSelectedWhisky(updated);

      if (mode === 'demo') return;

      const supabase = createClient();
      const { id, created_at: _createdAt, user_id: _userId, ...patch } = updated;
      void _createdAt;
      void _userId;
      await supabase.from('whiskies').update(patch).eq('id', id);
    },
    [mode, persistDemo]
  );

  const handleDeleteWhisky = useCallback(
    async (target: WhiskyRecord) => {
      setWhiskies((prev) => {
        const nextList = prev.filter((w) => w.id !== target.id);
        persistDemo(nextList);
        return nextList;
      });
      setSelectedWhisky(null);

      if (mode === 'demo') return;

      const supabase = createClient();
      await supabase.from('whiskies').delete().eq('id', target.id);
      if (target.photo_paths?.length) {
        await deleteWhiskyPhotos(target.photo_paths);
      }
    },
    [mode, persistDemo]
  );

  const handleSignOut = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    window.location.reload();
  };

  const handleClickStyleTag = useCallback((tag: string) => {
    if (tag.toLowerCase() === 'highball') {
      setHighballOnly(true);
      setStyleTagFilter(null);
      return;
    }
    setStyleTagFilter(tag);
  }, []);

  // Preload dynamic chunks on hover/focus for instant perceived transitions
  const preloadAtlas = () => {
    void import('@/components/WhiskyAtlasMap');
  };
  const preloadScan = () => {
    void import('@/components/ScanModal');
  };
  const preloadCheers = () => {
    void import('@/components/RemoteCheersView');
  };

  return (
    <div className="min-h-screen bg-canvas pb-[calc(112px+env(safe-area-inset-bottom))]">
      <header className="sticky top-0 z-30 bg-canvas/90 backdrop-blur-xl">
        <div className="mx-auto flex h-[58px] max-w-3xl items-center justify-between px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <BrandLogo size="md" />
            <span className="hidden text-[10px] text-ash sm:inline">{copy.bottlesCount(whiskies.length)}</span>
          </div>
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => setShowSearch((value) => !value)} aria-label="搜尋" className="flex h-9 w-9 items-center justify-center rounded-full text-ink/75 transition hover:bg-[#EDE5DB]"><Search className="h-[18px] w-[18px]" /></button>
            <button type="button" onClick={() => setShowSettings(true)} aria-label="設定" className="flex h-9 w-9 items-center justify-center rounded-full text-ink/75 transition hover:bg-[#EDE5DB]"><Settings className="h-[18px] w-[18px]" /></button>
          </div>
        </div>
        {showSearch && <div className="mx-auto max-w-3xl px-4 pb-3 sm:px-6"><div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ash" /><input autoFocus value={search} onChange={(event) => setSearch(event.target.value)} placeholder={lang === 'zh' ? '搜尋酒名、酒廠、產區或風味…' : 'Search bottle, distillery, region or flavor…'} className="h-10 w-full rounded-full bg-[#EEE7DE] pl-10 pr-10 text-sm text-ink outline-none placeholder:text-ash/80 focus:ring-1 focus:ring-[#8A6245]" /><button type="button" onClick={() => { setSearch(''); setShowSearch(false); }} className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-ash"><X className="h-4 w-4" /></button></div></div>}
      </header>

      {/* Main Column */}
      <main className="max-w-3xl mx-auto px-4 sm:px-6 pt-5 space-y-5">
        {mode === 'demo' && (
          <div className="rounded-2xl bg-amberBrand/10 border border-amberBrand/25 px-4 py-2.5 text-xs text-caskDeep flex items-center justify-between gap-2">
            <span>🥃 {copy.demoBanner}</span>
          </div>
        )}

        {/* Incoming Remote Cheers Toast Banner */}
        {activeTab === 'library' && latestIncomingCheer && (
          <button
            type="button"
            onClick={() => setActiveTab('cheers')}
            className="w-full text-left rounded-2xl bg-caskDeep text-[#F8EFE4] px-4 py-3 text-xs flex items-center justify-between gap-3 hover:opacity-95 transition shadow-sm"
          >
            <span className="truncate">
              🥃 <strong className="text-[#F5D0A9]">{latestIncomingCheer.from_nickname}</strong>{' '}
              {formatDistanceLabel(latestIncomingCheer.distance_km, latestIncomingCheer.from_city, lang)}{' '}
              {lang === 'zh' ? '向你遠端乾杯了！' : 'clinked glasses with you!'}
            </span>
            <span className="text-[11px] text-[#E6C7A3] font-semibold shrink-0">
              {lang === 'zh' ? '查看 →' : 'View →'}
            </span>
          </button>
        )}

        {/* TAB 1: LIBRARY */}
        {activeTab === 'library' && (
          <>
            <section onTouchStart={(event) => setSummaryTouchStart(event.touches[0]?.clientX ?? null)} onTouchEnd={(event) => { if (summaryTouchStart !== null) { const delta = event.changedTouches[0].clientX - summaryTouchStart; if (delta < -28) setSummaryPage(1); if (delta > 28) setSummaryPage(0); } setSummaryTouchStart(null); }} className="relative overflow-hidden rounded-[22px] bg-[#EDE4D8] px-4 py-3.5">
              <div className="min-h-[62px]">
                {summaryPage === 0 ? (
                  <div className="flex items-center gap-4">
                    <div className="relative flex h-[58px] w-[58px] shrink-0 items-center justify-center rounded-full border-[5px] border-[#D3C2AF]">
                      <svg viewBox="0 0 58 58" className="absolute inset-[-5px] h-[58px] w-[58px] -rotate-90"><circle cx="29" cy="29" r="24" fill="none" stroke="#68442D" strokeWidth="5" strokeDasharray={`${Math.min(1, whiskies.filter((w) => (w.drank_at || '').slice(0, 7) === new Date().toISOString().slice(0, 7)).length / 10) * 151} 151`} strokeLinecap="round" /></svg>
                      <span className="text-xs font-bold tabular-nums text-[#4A2D1C]">{Math.min(10, whiskies.filter((w) => (w.drank_at || '').slice(0, 7) === new Date().toISOString().slice(0, 7)).length)}/10</span>
                    </div>
                    <div><p className="text-[10px] text-[#806A58]">{lang === 'zh' ? '本月品飲目標' : 'Monthly tasting goal'}</p><p className="mt-0.5 text-sm font-bold text-[#432B1C]">{whiskies.filter((w) => (w.drank_at || '').slice(0, 7) === new Date().toISOString().slice(0, 7)).length} / 10 {lang === 'zh' ? '杯' : 'drams'}</p></div>
                  </div>
                ) : (
                  <div className="flex h-[62px] flex-col justify-center">
                    <p className="text-[10px] text-[#806A58]">{lang === 'zh' ? '你的代表風味' : 'Your signature notes'}</p>
                    <p className="mt-1 text-sm font-bold text-[#432B1C]">橡木香草 <span className="font-medium text-[#806A58]">{(whiskies.length ? whiskies.reduce((sum, whisky) => sum + Number(whisky.flavor_scores?.oak ?? 3), 0) / whiskies.length : 3).toFixed(1)}</span><span className="mx-2 text-[#B9A997]">·</span>花果蜜甜 <span className="font-medium text-[#806A58]">{(whiskies.length ? whiskies.reduce((sum, whisky) => sum + Number(whisky.flavor_scores?.floral ?? 3), 0) / whiskies.length : 3).toFixed(1)}</span></p>
                  </div>
                )}
              </div>
              <div className="mt-2 flex items-center justify-center gap-1.5"><button type="button" onClick={() => setSummaryPage(0)} aria-label="摘要一" className={`h-1.5 rounded-full transition-all ${summaryPage === 0 ? 'w-4 bg-[#68442D]' : 'w-1.5 bg-[#B9A997]'}`} /><button type="button" onClick={() => setSummaryPage(1)} aria-label="摘要二" className={`h-1.5 rounded-full transition-all ${summaryPage === 1 ? 'w-4 bg-[#68442D]' : 'w-1.5 bg-[#B9A997]'}`} /></div>
            </section>

            <section className="-mx-4 overflow-x-auto px-4 no-scrollbar sm:mx-0 sm:px-0">
              <div className="flex w-max items-center gap-2">
                <button type="button" onClick={() => { setFavOnly(false); setHighballOnly(false); setCountryFilter('ALL'); }} className={`rounded-full px-3.5 py-2 text-[11px] font-semibold ${!favOnly && !highballOnly && countryFilter === 'ALL' ? 'bg-[#4A2D1C] text-[#F8EFE4]' : 'bg-[#EDE5DB] text-[#705C4A]'}`}>{lang === 'zh' ? '全部' : 'All'}</button>
                <button type="button" onClick={() => setFavOnly((value) => !value)} className={`rounded-full px-3.5 py-2 text-[11px] font-semibold ${favOnly ? 'bg-[#4A2D1C] text-[#F8EFE4]' : 'bg-[#EDE5DB] text-[#705C4A]'}`}><Heart className="mr-1 inline h-3 w-3" />{lang === 'zh' ? '收藏' : 'Favorites'}</button>
                <button type="button" onClick={() => setHighballOnly((value) => !value)} className={`rounded-full px-3.5 py-2 text-[11px] font-semibold ${highballOnly ? 'bg-[#4A2D1C] text-[#F8EFE4]' : 'bg-[#EDE5DB] text-[#705C4A]'}`}>Highball ({highballCount})</button>
                <button type="button" onClick={() => setCountryFilter('SCOTLAND')} className={`rounded-full px-3.5 py-2 text-[11px] font-semibold ${countryFilter === 'SCOTLAND' ? 'bg-[#4A2D1C] text-[#F8EFE4]' : 'bg-[#EDE5DB] text-[#705C4A]'}`}>蘇格蘭 ({whiskies.filter((whisky) => whisky.country_code === 'SCOTLAND').length})</button>
                <select value={countryFilter} onChange={(event) => setCountryFilter(event.target.value as CountryCode | 'ALL')} aria-label="依產國篩選" className="h-8 rounded-full bg-[#EDE5DB] px-3 text-[11px] font-semibold text-[#705C4A] outline-none"><option value="ALL">{lang === 'zh' ? '產國 ▾' : 'Country ▾'}</option>{availableCountries.map((country) => <option key={country.code} value={country.code}>{country.flag} {lang === 'en' ? country.en : country.zh} ({country.count})</option>)}</select>
              </div>
            </section>
            {styleTagFilter && <button type="button" onClick={() => setStyleTagFilter(null)} className="text-[11px] text-[#8A6245]">#{formatStyleTag(styleTagFilter, lang)}　清除篩選 ×</button>}
            {/* Whisky Feed */}
            {filteredWhiskies.length === 0 ? (
              <div className="rounded-[24px] bg-surface border border-line p-10 text-center space-y-2">
                <div className="text-3xl">{highballOnly ? '🫧' : '🥃'}</div>
                <p className="text-sm font-semibold text-ink">
                  {whiskies.length === 0
                    ? copy.emptyTitle
                    : highballOnly
                      ? lang === 'zh'
                        ? '還沒有標記為「適合 Highball」的威士忌'
                        : 'No Highball-tagged whiskies yet'
                      : lang === 'zh'
                        ? '沒有符合篩選條件的威士忌'
                        : 'No matching whiskies found'}
                </p>
                <p className="text-xs text-ash">
                  {whiskies.length === 0
                    ? copy.emptyHint
                    : highballOnly
                      ? lang === 'zh'
                        ? '點進任一酒款詳情頁按一下「🫧 標記 Highball」，或掃描白州、角瓶、泰斯卡等酒款即可自動收錄！'
                        : 'Open any bottle and tap "Tag Highball", or scan a bottle to auto-detect.'
                      : lang === 'zh'
                        ? '試著清除搜尋關鍵字或切換產國篩選。'
                        : 'Try clearing your search or region filters.'}
                </p>
              </div>
            ) : (
              <div className="space-y-0">
                {filteredWhiskies.map((whisky) => (
                  <WhiskyCard
                    key={whisky.id}
                    whisky={whisky}
                    onSelect={setSelectedWhisky}
                    onToggleFav={handleToggleFav}
                    onClickStyleTag={handleClickStyleTag}
                  />
                ))}
              </div>
            )}
          </>
        )}

        {activeTab === 'profile' && <MyProfileView whiskies={whiskies} userEmail={userEmail} onSelectWhisky={setSelectedWhisky} />}

        {/* TAB 3: ATLAS MAP */}
        {activeTab === 'atlas' && (
          <WhiskyAtlasMap whiskies={whiskies} onSelect={setSelectedWhisky} />
        )}

        {/* TAB 4: REMOTE CHEERS */}
        {activeTab === 'cheers' && (
          <RemoteCheersView
            mode={mode}
            userId={userId}
            userEmail={userEmail}
            myWhiskies={whiskies}
            onIncomingCheersCount={setIncomingCheersCount}
            inviteBanner={inviteBanner}
            onDismissInviteBanner={() => setInviteBanner(null)}
          />
        )}
      </main>

      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(12px,env(safe-area-inset-bottom))]">
        <nav aria-label="主要導覽" className="pointer-events-auto mx-auto grid h-[66px] max-w-[430px] grid-cols-5 items-center rounded-full border border-white/70 bg-[#F8F4EE]/90 px-2 shadow-[0_8px_30px_rgba(55,35,22,0.16)] backdrop-blur-2xl">
          <button type="button" onClick={() => setActiveTab('library')} className={`flex flex-col items-center justify-center gap-1 text-[9px] font-semibold ${activeTab === 'library' ? 'text-[#4A2D1C]' : 'text-[#988675]'}`}><Home className="h-[18px] w-[18px]" /><span>{lang === 'zh' ? '首頁' : 'Home'}</span></button>
          <button type="button" onMouseEnter={preloadAtlas} onFocus={preloadAtlas} onClick={() => setActiveTab('atlas')} className={`flex flex-col items-center justify-center gap-1 text-[9px] font-semibold ${activeTab === 'atlas' ? 'text-[#4A2D1C]' : 'text-[#988675]'}`}><MapPinned className="h-[18px] w-[18px]" /><span>{lang === 'zh' ? '地圖' : 'Map'}</span></button>
          <button type="button" onMouseEnter={preloadScan} onFocus={preloadScan} onClick={() => setShowScanModal(true)} aria-label="新增品飲紀錄" className="mx-auto flex h-[48px] w-[48px] -translate-y-2 items-center justify-center rounded-full bg-[#4A2D1C] text-[#F8EFE4] shadow-[0_5px_16px_rgba(74,45,28,0.3)] transition-transform active:scale-95"><Plus className="h-6 w-6" /></button>
          <button type="button" onMouseEnter={preloadCheers} onFocus={preloadCheers} onClick={() => setActiveTab('cheers')} className={`relative flex flex-col items-center justify-center gap-1 text-[9px] font-semibold ${activeTab === 'cheers' ? 'text-[#4A2D1C]' : 'text-[#988675]'}`}><Sparkles className="h-[18px] w-[18px]" /><span>{lang === 'zh' ? '乾杯' : 'Cheers'}</span>{incomingCheersCount > 0 && activeTab !== 'cheers' && <span className="absolute right-5 top-0 h-1.5 w-1.5 rounded-full bg-[#C35D3D]" />}</button>
          <button type="button" onClick={() => setActiveTab('profile')} className={`flex flex-col items-center justify-center gap-1 text-[9px] font-semibold ${activeTab === 'profile' ? 'text-[#4A2D1C]' : 'text-[#988675]'}`}><UserRound className="h-[18px] w-[18px]" /><span>{lang === 'zh' ? '我的' : 'You'}</span></button>
        </nav>
      </div>

      {/* Modals (dynamically loaded on demand) */}
      {selectedWhisky && (
        <WhiskyDetailModal
          whisky={selectedWhisky}
          onClose={() => setSelectedWhisky(null)}
          onUpdate={handleUpdateWhisky}
          onDelete={handleDeleteWhisky}
          onToggleFav={handleToggleFav}
        />
      )}

      {showScanModal && (
        <ScanModal
          userId={userId}
          userEmail={userEmail}
          existingWhiskies={whiskies}
          onClose={() => setShowScanModal(false)}
          onSaveWhisky={handleSaveNewWhisky}
        />
      )}

      {showSettings && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center bg-ink/35 p-3 backdrop-blur-sm sm:items-center" onClick={() => setShowSettings(false)}>
          <section role="dialog" aria-modal="true" aria-label="設定" onClick={(event) => event.stopPropagation()} className="w-full max-w-md space-y-1 rounded-[26px] bg-[#F8F4EE] p-5 pb-[max(20px,env(safe-area-inset-bottom))] shadow-2xl">
            <div className="mb-3 flex items-center justify-between"><h2 className="font-serif text-lg font-bold text-ink">{lang === 'zh' ? '設定' : 'Settings'}</h2><button type="button" onClick={() => setShowSettings(false)} className="flex h-9 w-9 items-center justify-center rounded-full bg-[#EDE5DB] text-ash"><X className="h-4 w-4" /></button></div>
            <button type="button" onClick={() => { toggleLang(); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm text-ink hover:bg-[#EEE6DC]"><Languages className="h-4 w-4 text-[#806047]" />{lang === 'zh' ? '語言切換　English' : 'Language　繁體中文'}</button>
            <button type="button" onClick={() => { setShowSettings(false); setShowInviteModal(true); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm text-ink hover:bg-[#EEE6DC]"><QrCode className="h-4 w-4 text-[#806047]" />{lang === 'zh' ? '乾杯邀請卡' : 'Invite card'}</button>
            {mode === 'demo' && <button type="button" onClick={() => { resetDemo(); setShowSettings(false); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm text-ink hover:bg-[#EEE6DC]"><RotateCcw className="h-4 w-4 text-[#806047]" />{lang === 'zh' ? '重設展示資料' : 'Reset demo data'}</button>}
            {mode === 'cloud' && <button type="button" onClick={handleSignOut} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm text-[#9B4A2D] hover:bg-[#F0E4D9]"><LogOut className="h-4 w-4" />{copy.signOut}</button>}
            {userEmail?.trim().toLowerCase() === 'g7huway0310@gmail.com' && <a href="/admin/usage" className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm text-ink hover:bg-[#EEE6DC]"><Wine className="h-4 w-4 text-[#806047]" />AI 使用量管理</a>}
          </section>
        </div>
      )}

      {showInviteModal && (
        <InviteBuddyModal
          mode={mode}
          userId={userId}
          profile={loadCheersProfile(userEmail)}
          latestWhisky={whiskies[0] || null}
          totalDrams={whiskies.length}
          onClose={() => setShowInviteModal(false)}
        />
      )}
    </div>
  );
}
