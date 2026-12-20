'use client';

import { useEffect, useMemo, useState } from 'react';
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
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { deleteWhiskyPhotos } from '@/lib/photoStorage';
import { UI_COPY } from '@/lib/i18n';
import { WHISKY_COUNTRIES } from '@/lib/whiskyRegions';
import { formatStyleTag } from '@/lib/whiskyTags';
import { DEMO_WHISKIES } from '@/lib/demoWhiskies';
import { BrandLogo } from '@/components/BrandLogo';
import { useLang } from '@/components/LangProvider';
import { TasteProfileCard } from '@/components/TasteProfileCard';
import { WhiskyCard } from '@/components/WhiskyCard';
import { WhiskyDetailModal } from '@/components/WhiskyDetailModal';
import { ScanModal } from '@/components/ScanModal';
import { TimelineView } from '@/components/TimelineView';
import { WhiskyAtlasMap } from '@/components/WhiskyAtlasMap';
import type { CountryCode, WhiskyRecord } from '@/types/whisky';

interface WhiskyLibraryAppProps {
  mode: 'cloud' | 'demo';
  userId: string;
  userEmail?: string;
  initialWhiskies: WhiskyRecord[];
}

type ActiveTab = 'library' | 'timeline' | 'atlas';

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
  const [favOnly, setFavOnly] = useState(false);
  const [countryFilter, setCountryFilter] = useState<CountryCode | 'ALL'>('ALL');
  const [styleTagFilter, setStyleTagFilter] = useState<string | null>(null);
  const [selectedWhisky, setSelectedWhisky] = useState<WhiskyRecord | null>(null);
  const [showScanModal, setShowScanModal] = useState(false);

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

  const persistDemo = (next: WhiskyRecord[]) => {
    if (mode !== 'demo') return;
    try {
      window.localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  };

  const resetDemo = () => {
    setWhiskies(DEMO_WHISKIES);
    persistDemo(DEMO_WHISKIES);
  };

  const filteredWhiskies = useMemo(() => {
    const q = search.trim().toLowerCase();
    return whiskies.filter((w) => {
      if (favOnly && !w.fav) return false;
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
  }, [whiskies, search, favOnly, countryFilter, styleTagFilter]);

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

  const handleToggleFav = async (target: WhiskyRecord) => {
    const nextFav = !target.fav;
    const nextList = whiskies.map((w) => (w.id === target.id ? { ...w, fav: nextFav } : w));
    setWhiskies(nextList);
    if (selectedWhisky?.id === target.id) {
      setSelectedWhisky({ ...target, fav: nextFav });
    }

    if (mode === 'demo') {
      persistDemo(nextList);
      return;
    }

    const supabase = createClient();
    await supabase.from('whiskies').update({ fav: nextFav }).eq('id', target.id);
  };

  const handleSaveNewWhisky = async (draft: Omit<WhiskyRecord, 'id' | 'created_at'>) => {
    if (mode === 'demo') {
      const created: WhiskyRecord = {
        ...draft,
        id: `demo-${Date.now()}`,
        created_at: new Date().toISOString(),
      };
      const nextList = [created, ...whiskies];
      setWhiskies(nextList);
      persistDemo(nextList);
      return;
    }

    const supabase = createClient();
    const { data, error } = await supabase
      .from('whiskies')
      .insert(draft)
      .select()
      .single();

    if (error) throw error;
    if (data) {
      setWhiskies((prev) => [data as WhiskyRecord, ...prev]);
    }
  };

  const handleUpdateWhisky = async (updated: WhiskyRecord) => {
    const nextList = whiskies.map((w) => (w.id === updated.id ? updated : w));
    setWhiskies(nextList);
    setSelectedWhisky(updated);

    if (mode === 'demo') {
      persistDemo(nextList);
      return;
    }

    const supabase = createClient();
    const { id, created_at: _createdAt, user_id: _userId, ...patch } = updated;
    void _createdAt;
    void _userId;
    await supabase.from('whiskies').update(patch).eq('id', id);
  };

  const handleDeleteWhisky = async (target: WhiskyRecord) => {
    const nextList = whiskies.filter((w) => w.id !== target.id);
    setWhiskies(nextList);
    setSelectedWhisky(null);

    if (mode === 'demo') {
      persistDemo(nextList);
      return;
    }

    const supabase = createClient();
    await supabase.from('whiskies').delete().eq('id', target.id);
    if (target.photo_paths?.length) {
      await deleteWhiskyPhotos(target.photo_paths);
    }
  };

  const handleSignOut = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    window.location.reload();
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

        {/* TAB 1: LIBRARY */}
        {activeTab === 'library' && (
          <>
            <TasteProfileCard whiskies={whiskies} />

            {/* Search & Filters */}
            <section className="space-y-2.5">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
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

                <button
                  type="button"
                  onClick={() => setFavOnly((v) => !v)}
                  className={`px-3.5 py-2.5 rounded-2xl border text-xs font-semibold inline-flex items-center gap-1.5 transition shrink-0 ${
                    favOnly
                      ? 'bg-copper text-white border-copper'
                      : 'bg-surface border-line text-ink hover:border-copper/50'
                  }`}
                >
                  <Heart className={`w-3.5 h-3.5 ${favOnly ? 'fill-current' : ''}`} />
                  {copy.favOnly}
                </button>
              </div>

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
                <div className="text-3xl">🥃</div>
                <p className="text-sm font-semibold text-ink">
                  {whiskies.length === 0
                    ? copy.emptyTitle
                    : lang === 'zh'
                      ? '沒有符合篩選條件的威士忌'
                      : 'No matching whiskies found'}
                </p>
                <p className="text-xs text-ash">
                  {whiskies.length === 0
                    ? copy.emptyHint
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
                    onClickStyleTag={(tag) => setStyleTagFilter(tag)}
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
      </main>

      {/* Bottom Floating Navigation Pill + Floating Camera FAB */}
      <div className="fixed bottom-5 inset-x-0 z-40 pointer-events-none px-4">
        <div className="max-w-md mx-auto flex items-center justify-center gap-3 pointer-events-auto">
          <nav
            aria-label="Primary navigation"
            className="flex items-center gap-1 p-1.5 rounded-full bg-surface/95 backdrop-blur-md border border-line shadow-[0_8px_30px_rgba(44,26,14,0.12)]"
          >
            <button
              type="button"
              onClick={() => setActiveTab('library')}
              className={`px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition ${
                activeTab === 'library'
                  ? 'bg-caskDeep text-[#F8EFE4]'
                  : 'text-ash hover:text-ink'
              }`}
            >
              <BookMarked className="w-3.5 h-3.5" />
              {copy.tabLibrary}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('timeline')}
              className={`px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition ${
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
              onClick={() => setActiveTab('atlas')}
              className={`px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition ${
                activeTab === 'atlas'
                  ? 'bg-caskDeep text-[#F8EFE4]'
                  : 'text-ash hover:text-ink'
              }`}
            >
              <Compass className="w-3.5 h-3.5" />
              {copy.tabAtlas}
            </button>
          </nav>

          {/* Floating Cask Amber Camera FAB */}
          <button
            type="button"
            onClick={() => setShowScanModal(true)}
            aria-label={copy.scanBottle}
            className="w-12 h-12 rounded-full bg-amberBrand hover:bg-[#7A3B10] text-white shadow-[0_8px_24px_rgba(139,69,19,0.38)] transition-transform active:scale-95 flex items-center justify-center shrink-0"
          >
            <Camera className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Modals */}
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
          existingWhiskies={whiskies}
          onClose={() => setShowScanModal(false)}
          onSaveWhisky={handleSaveNewWhisky}
        />
      )}
    </div>
  );
}
