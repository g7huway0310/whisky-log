'use client';

import dynamic from 'next/dynamic';
import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Compass,
  Clock,
  BookMarked,
  Search,
  Heart,
  LogOut,
  X,
  RotateCcw,
  Sparkles,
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
import { TasteProfileCard } from '@/components/TasteProfileCard';
import { WhiskyCard } from '@/components/WhiskyCard';
import type { CountryCode, WhiskyCheer, WhiskyRecord } from '@/types/whisky';

// Dynamic code-splitting: keep Scotland SVG paths, exifr, Canvas share card & modals out of initial `/` JS bundle
const TimelineView = dynamic(
  () => import('@/components/TimelineView').then((m) => m.TimelineView),
  {
    loading: () => (
      <div className="rounded-[24px] bg-surface border border-line p-10 text-center text-xs text-ash animate-pulse">
        Loading timeline…
      </div>
    ),
  }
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

type ActiveTab = 'library' | 'timeline' | 'atlas' | 'cheers';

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
    [mode, persistDemo]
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
  const preloadTimeline = () => {
    void import('@/components/TimelineView');
  };
  const preloadScan = () => {
    void import('@/components/ScanModal');
  };
  const preloadCheers = () => {
    void import('@/components/RemoteCheersView');
  };

  return (
    <div className="min-h-screen bg-canvas pb-28">
      {/* Top Minimal Editorial Header */}
      <header className="sticky top-0 z-30 bg-canvas/90 backdrop-blur-md border-b border-line/80">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <BrandLogo size="md" />
            <span className="hidden sm:inline-block text-xs text-ash bg-tagBg px-2.5 py-1 rounded-full tabular">
              {copy.bottlesCount(whiskies.length)}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowInviteModal(true)}
              title={lang === 'zh' ? '我的乾杯邀請卡' : 'My Invite Card'}
              className="text-xs font-semibold px-3 py-1.5 rounded-full bg-amberBrand/10 border border-amberBrand/30 text-amberBrand hover:bg-amberBrand hover:text-white inline-flex items-center gap-1 transition"
            >
              <QrCode className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{lang === 'zh' ? '邀請卡' : 'Invite'}</span>
            </button>

            <button
              type="button"
              onClick={toggleLang}
              className="text-xs font-semibold px-3 py-1.5 rounded-full bg-surface border border-line text-ink hover:border-amberBrand transition"
            >
              {lang === 'zh' ? 'EN' : '繁中'}
            </button>

            {mode === 'demo' ? (
              <button
                type="button"
                onClick={resetDemo}
                title={lang === 'zh' ? '重設範例酒單' : 'Reset demo cabinet'}
                className="p-2 rounded-full bg-surface border border-line text-ash hover:text-amberBrand transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSignOut}
                title={userEmail || copy.signOut}
                className="text-xs px-3 py-1.5 rounded-full bg-surface border border-line text-ash hover:text-copper inline-flex items-center gap-1 transition"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{copy.signOut}</span>
              </button>
            )}
          </div>
        </div>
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
            <TasteProfileCard whiskies={whiskies} />

            {/* Search & Quick Filters */}
            <section className="space-y-2.5">
              <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-4 h-4 text-ash absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={copy.searchPlaceholder}
                    className="w-full pl-10 pr-8 py-2.5 rounded-2xl bg-surface border border-line text-sm text-ink placeholder:text-ash/70 focus:outline-none focus:border-amberBrand"
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-ash hover:text-ink"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setHighballOnly((v) => !v)}
                    className={`px-3.5 py-2.5 rounded-2xl border text-xs font-semibold inline-flex items-center gap-1 transition ${
                      highballOnly
                        ? 'bg-[#D97706] text-white border-[#D97706] shadow-sm'
                        : 'bg-surface border-line text-ink hover:border-[#D97706]/60'
                    }`}
                  >
                    🫧 Highball
                    {highballCount > 0 && (
                      <span
                        className={`tabular text-[10px] px-1.5 py-0.5 rounded-full ${
                          highballOnly ? 'bg-white/20 text-white' : 'bg-[#FEF3C7] text-[#92400E]'
                        }`}
                      >
                        {highballCount}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setFavOnly((v) => !v)}
                    className={`px-3.5 py-2.5 rounded-2xl border text-xs font-semibold inline-flex items-center gap-1.5 transition ${
                      favOnly
                        ? 'bg-copper text-white border-copper'
                        : 'bg-surface border-line text-ink hover:border-copper/50'
                    }`}
                  >
                    <Heart className={`w-3.5 h-3.5 ${favOnly ? 'fill-current' : ''}`} />
                    {copy.favOnly}
                  </button>
                </div>
              </div>

              {/* Highball Collection Banner when active */}
              {highballOnly && (
                <div className="rounded-2xl bg-gradient-to-r from-[#FFFBEB] to-[#FEF3C7]/70 border border-[#FDE68A] px-4 py-3 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-[#92400E]">
                      🫧 {lang === 'zh' ? '適合 Highball 威士忌精選' : 'Highball-Friendly Selection'}
                    </div>
                    <p className="text-[11px] text-[#92400E]/85 mt-0.5">
                      {lang === 'zh'
                        ? '點進任一酒款可查看依六維雷達推薦的黃金氣泡比例與點綴建議。'
                        : 'Open any dram for a radar-tailored Highball ratio & garnish recipe.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setHighballOnly(false)}
                    className="text-xs text-[#92400E] hover:text-[#78350F] p-1"
                    aria-label="Clear Highball filter"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Country Pills */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                <button
                  type="button"
                  onClick={() => setCountryFilter('ALL')}
                  className={`text-xs px-3 py-1.5 rounded-full font-medium whitespace-nowrap transition ${
                    countryFilter === 'ALL'
                      ? 'bg-caskDeep text-[#F8EFE4]'
                      : 'bg-surface border border-line text-ash hover:text-ink'
                  }`}
                >
                  {copy.allCountries} ({whiskies.length})
                </button>
                {availableCountries.map((c) => (
                  <button
                    key={c.code}
                    type="button"
                    onClick={() => setCountryFilter(c.code)}
                    className={`text-xs px-3 py-1.5 rounded-full font-medium whitespace-nowrap transition ${
                      countryFilter === c.code
                        ? 'bg-caskDeep text-[#F8EFE4]'
                        : 'bg-surface border border-line text-ash hover:text-ink'
                    }`}
                  >
                    {c.flag} {lang === 'en' ? c.en : c.zh} ({c.count})
                  </button>
                ))}
              </div>

              {/* Active Style Tag Filter Chip */}
              {styleTagFilter && (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-ash">
                    {lang === 'zh' ? '風格篩選：' : 'Filtered by style:'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setStyleTagFilter(null)}
                    className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full bg-amberBrand text-white font-semibold"
                  >
                    #{formatStyleTag(styleTagFilter, lang)}
                    <X className="w-3 h-3" />
                  </button>
                </div>
              )}
            </section>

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
              <div className="space-y-4">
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

        {/* TAB 2: TIMELINE */}
        {activeTab === 'timeline' && (
          <TimelineView whiskies={whiskies} onSelect={setSelectedWhisky} />
        )}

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

      {/* Bottom Floating Navigation Pill + Floating Camera FAB */}
      <div className="fixed bottom-5 inset-x-0 z-40 pointer-events-none px-4">
        <div className="max-w-lg mx-auto flex items-center justify-center gap-2.5 pointer-events-auto">
          <nav
            aria-label="Primary navigation"
            className="flex items-center gap-0.5 sm:gap-1 p-1.5 rounded-full bg-surface/95 backdrop-blur-md border border-line shadow-[0_8px_30px_rgba(44,26,14,0.12)]"
          >
            <button
              type="button"
              onClick={() => setActiveTab('library')}
              className={`px-3 sm:px-3.5 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition ${
                activeTab === 'library'
                  ? 'bg-caskDeep text-[#F8EFE4]'
                  : 'text-ash hover:text-ink'
              }`}
            >
              <BookMarked className="w-3.5 h-3.5" />
              <span>{lang === 'zh' ? '圖鑑' : 'Library'}</span>
            </button>
            <button
              type="button"
              onMouseEnter={preloadTimeline}
              onFocus={preloadTimeline}
              onClick={() => setActiveTab('timeline')}
              className={`px-3 sm:px-3.5 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition ${
                activeTab === 'timeline'
                  ? 'bg-caskDeep text-[#F8EFE4]'
                  : 'text-ash hover:text-ink'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              {copy.tabTimeline}
            </button>
            <button
              type="button"
              onMouseEnter={preloadAtlas}
              onFocus={preloadAtlas}
              onClick={() => setActiveTab('atlas')}
              className={`px-3 sm:px-3.5 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition ${
                activeTab === 'atlas'
                  ? 'bg-caskDeep text-[#F8EFE4]'
                  : 'text-ash hover:text-ink'
              }`}
            >
              <Compass className="w-3.5 h-3.5" />
              {lang === 'zh' ? '地圖' : 'Atlas'}
            </button>
            <button
              type="button"
              onMouseEnter={preloadCheers}
              onFocus={preloadCheers}
              onClick={() => setActiveTab('cheers')}
              className={`relative px-3 sm:px-3.5 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition ${
                activeTab === 'cheers'
                  ? 'bg-caskDeep text-[#F8EFE4]'
                  : 'text-ash hover:text-ink'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              {lang === 'zh' ? '乾杯' : 'Cheers'}
              {incomingCheersCount > 0 && activeTab !== 'cheers' && (
                <span className="w-2 h-2 rounded-full bg-copper absolute top-1.5 right-1.5" />
              )}
            </button>
          </nav>

          {/* Floating Cask Amber Camera FAB */}
          <button
            type="button"
            onMouseEnter={preloadScan}
            onFocus={preloadScan}
            onClick={() => setShowScanModal(true)}
            aria-label={copy.scanBottle}
            className="w-12 h-12 rounded-full bg-amberBrand hover:bg-[#7A3B10] text-white shadow-[0_8px_24px_rgba(139,69,19,0.38)] transition-transform active:scale-95 flex items-center justify-center shrink-0"
          >
            <Camera className="w-5 h-5" />
          </button>
        </div>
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
