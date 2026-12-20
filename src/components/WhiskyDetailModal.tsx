'use client';

import { useState } from 'react';
import {
  X,
  Heart,
  Share2,
  Trash2,
  Sparkles,
  Check,
  Edit3,
  MapPin,
  Users,
  Utensils,
  Globe,
  Loader2,
  BookOpen,
} from 'lucide-react';
import { UI_COPY } from '@/lib/i18n';
import { formatCountryLabel, formatRegionLabel, getCountryMeta } from '@/lib/whiskyRegions';
import {
  formatStyleTag,
  formatWhiskyType,
  getHighballRecipe,
  isHighballWhisky,
} from '@/lib/whiskyTags';
import { blurCoord, loadCheersProfile, saveCheersProfile } from '@/lib/cheersUtils';
import { useLang } from '@/components/LangProvider';
import { HexRadar } from '@/components/HexRadar';
import { FlavorEditor } from '@/components/FlavorEditor';
import type { WhiskyFlavorScores, WhiskyRecord, WhiskyVisibility } from '@/types/whisky';

interface WhiskyDetailModalProps {
  whisky: WhiskyRecord;
  onClose: () => void;
  onUpdate: (updated: WhiskyRecord) => Promise<void>;
  onDelete: (w: WhiskyRecord) => Promise<void>;
  onToggleFav: (w: WhiskyRecord) => void;
}

export function WhiskyDetailModal({
  whisky,
  onClose,
  onUpdate,
  onDelete,
  onToggleFav,
}: WhiskyDetailModalProps) {
  const { lang } = useLang();
  const copy = UI_COPY[lang];
  const countryMeta = getCountryMeta(whisky.country_code);

  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [enriching, setEnriching] = useState(false);
  const [enrichMsg, setEnrichMsg] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Editable draft fields
  const [scores, setScores] = useState<WhiskyFlavorScores>(whisky.flavor_scores);
  const [flavorTags, setFlavorTags] = useState<string[]>(whisky.flavor_tags || []);
  const [note, setNote] = useState(whisky.note || '');
  const [noseNotes, setNoseNotes] = useState(whisky.nose_notes || '');
  const [palateNotes, setPalateNotes] = useState(whisky.palate_notes || '');
  const [finishNotes, setFinishNotes] = useState(whisky.finish_notes || '');
  const [dramWith, setDramWith] = useState(whisky.dram_with || '');
  const [dramPlace, setDramPlace] = useState(whisky.dram_place || '');
  const [dramQuote, setDramQuote] = useState(whisky.dram_quote || '');
  const [caskType, setCaskType] = useState(whisky.cask_type || '');
  const [abvStr, setAbvStr] = useState(whisky.abv != null ? String(whisky.abv) : '');
  const [ppmStr, setPpmStr] = useState(whisky.ppm != null ? String(whisky.ppm) : '');

  // Remote Cheers 3-tier visibility state for this bottle
  const [showCheersSettings, setShowCheersSettings] = useState(false);
  const storedProfile = loadCheersProfile();
  const initialVis: WhiskyVisibility =
    whisky.visibility || (whisky.is_public ? 'public' : 'private');
  const [visibility, setVisibility] = useState<WhiskyVisibility>(initialVis);
  const [allowComments, setAllowComments] = useState(whisky.allow_comments !== false);
  const [publicNickname, setPublicNickname] = useState(
    whisky.public_nickname || storedProfile.nickname || ''
  );
  const [publicCity, setPublicCity] = useState(whisky.public_city || storedProfile.city || '');
  const [publicBlurb, setPublicBlurb] = useState(whisky.public_blurb || '');
  const [savingCheers, setSavingCheers] = useState(false);

  const isShared = visibility !== 'private';

  const handleSaveCheersSettings = async (
    nextVis: WhiskyVisibility,
    nextAllowComments: boolean
  ) => {
    setSavingCheers(true);
    try {
      const shared = nextVis !== 'private';
      const nick = publicNickname.trim() || '威士忌同好';
      const city = publicCity.trim();
      const approxLat = shared
        ? blurCoord(whisky.approx_lat ?? whisky.drank_lat ?? storedProfile.approxLat)
        : null;
      const approxLng = shared
        ? blurCoord(whisky.approx_lng ?? whisky.drank_lng ?? storedProfile.approxLng)
        : null;

      await onUpdate({
        ...whisky,
        visibility: nextVis,
        is_public: nextVis === 'public',
        allow_comments: nextAllowComments,
        public_nickname: shared ? nick : whisky.public_nickname || '',
        public_city: shared ? city : whisky.public_city || '',
        public_blurb: shared ? publicBlurb.trim() : whisky.public_blurb || '',
        approx_lat: approxLat,
        approx_lng: approxLng,
        updated_at: new Date().toISOString(),
      });
      setVisibility(nextVis);
      setAllowComments(nextAllowComments);
      if (shared) {
        saveCheersProfile({ nickname: nick, city, approxLat, approxLng });
      }
    } finally {
      setSavingCheers(false);
    }
  };

  const primaryTitle = lang === 'en' && whisky.bottle_en ? whisky.bottle_en : whisky.bottle_name;
  const secondaryTitle = lang === 'en' ? whisky.bottle_name : whisky.bottle_en;
  const displayTags =
    lang === 'en' && whisky.flavor_tags_en?.length ? whisky.flavor_tags_en : whisky.flavor_tags;

  const handleSaveEdits = async () => {
    setSaving(true);
    try {
      const abvParsed = abvStr.trim() ? Number(abvStr) : null;
      const ppmParsed = ppmStr.trim() ? Number(ppmStr) : null;
      await onUpdate({
        ...whisky,
        flavor_scores: scores,
        flavor_tags: flavorTags,
        note: note.trim(),
        nose_notes: noseNotes.trim() || undefined,
        palate_notes: palateNotes.trim() || undefined,
        finish_notes: finishNotes.trim() || undefined,
        dram_with: dramWith.trim() || undefined,
        dram_place: dramPlace.trim() || undefined,
        dram_quote: dramQuote.trim() || undefined,
        cask_type: caskType.trim(),
        abv: abvParsed !== null && Number.isFinite(abvParsed) ? abvParsed : whisky.abv,
        ppm: ppmParsed !== null && Number.isFinite(ppmParsed) ? ppmParsed : whisky.ppm,
        updated_at: new Date().toISOString(),
      });
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  const handleShare = async () => {
    setSharing(true);
    try {
      const { exportWhiskyShareCard } = await import('@/lib/shareCard');
      await exportWhiskyShareCard(whisky, lang);
    } finally {
      setSharing(false);
    }
  };

  const highballReady = isHighballWhisky(whisky);
  const highballRecipe = highballReady ? getHighballRecipe(whisky.flavor_scores, lang) : null;

  const handleToggleHighball = async () => {
    const currentTags = whisky.style_tags || [];
    const hasTag = currentTags.some((t) => t.toLowerCase() === 'highball');
    const nextTags = hasTag
      ? currentTags.filter((t) => t.toLowerCase() !== 'highball')
      : ['Highball', ...currentTags];
    await onUpdate({
      ...whisky,
      style_tags: nextTags,
      updated_at: new Date().toISOString(),
    });
  };

  const handleEnrichWeb = async () => {
    setEnriching(true);
    setEnrichMsg('');
    try {
      const res = await fetch('/api/enrich-whisky', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bottle_name: whisky.bottle_name,
          bottle_en: whisky.bottle_en,
          distillery: whisky.distillery,
          region: whisky.region,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setEnrichMsg(json.message || json.error || '聯網補查失敗');
        return;
      }
      const e = json.enriched || {};
      const merged: WhiskyRecord = {
        ...whisky,
        bottler: e.bottler || whisky.bottler,
        country_code: e.country_code || whisky.country_code,
        region: e.region || whisky.region,
        whisky_type: e.whisky_type || whisky.whisky_type,
        age_statement: e.age_statement ?? whisky.age_statement,
        cask_type: e.cask_type || whisky.cask_type,
        abv: e.abv ?? whisky.abv,
        ppm: e.ppm ?? whisky.ppm,
        style_tags: e.style_tags?.length ? e.style_tags : whisky.style_tags,
        serving_style: e.serving_style || whisky.serving_style,
        food_pairing: e.food_pairing?.length ? e.food_pairing : whisky.food_pairing,
        distillery_story: e.distillery_story || whisky.distillery_story,
        nose_notes: e.nose_notes || whisky.nose_notes,
        palate_notes: e.palate_notes || whisky.palate_notes,
        finish_notes: e.finish_notes || whisky.finish_notes,
        updated_at: new Date().toISOString(),
      };
      await onUpdate(merged);
      setCaskType(merged.cask_type || '');
      setAbvStr(merged.abv != null ? String(merged.abv) : '');
      setPpmStr(merged.ppm != null ? String(merged.ppm) : '');
      setNoseNotes(merged.nose_notes || '');
      setPalateNotes(merged.palate_notes || '');
      setFinishNotes(merged.finish_notes || '');
      setEnrichMsg(
        lang === 'zh'
          ? json.cached
            ? '已從酒款快取補齊規格 ✓'
            : '已透過 Google Search 補齊官方規格 ✓'
          : 'Official specs enriched ✓'
      );
    } catch {
      setEnrichMsg(lang === 'zh' ? '網路異常，補查失敗' : 'Network error during enrichment');
    } finally {
      setEnriching(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-ink/45 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-2xl max-h-[92vh] bg-surface rounded-t-[28px] sm:rounded-[28px] border border-line shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Sticky Header */}
        <div className="px-5 py-4 border-b border-line flex items-center justify-between gap-3 shrink-0 bg-surface">
          <div className="min-w-0">
            <div className="text-[11px] text-ash truncate">
              {countryMeta.flag} {formatCountryLabel(whisky.country_code, lang)} ·{' '}
              {formatRegionLabel(whisky.region, lang)} · {whisky.distillery}
            </div>
            <h2 className="font-serif text-lg sm:text-xl font-bold text-ink truncate">
              {primaryTitle}
            </h2>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onToggleFav(whisky)}
              className={`p-2 rounded-full border transition ${
                whisky.fav
                  ? 'bg-copper/10 border-copper/30 text-copper'
                  : 'bg-canvas border-line text-ash hover:text-copper'
              }`}
              aria-label="Favorite"
            >
              <Heart className={`w-4 h-4 ${whisky.fav ? 'fill-current' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => setEditing((v) => !v)}
              className={`p-2 rounded-full border transition ${
                editing
                  ? 'bg-amberBrand text-white border-amberBrand'
                  : 'bg-canvas border-line text-ash hover:text-ink'
              }`}
              aria-label="Edit"
            >
              <Edit3 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-full bg-canvas border border-line text-ash hover:text-ink"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
          {/* Photos */}
          {whisky.photos?.length > 0 && (
            <div className={`grid gap-2.5 ${whisky.photos.length >= 2 ? 'grid-cols-2' : 'grid-cols-1'}`}>
              {whisky.photos.map((src, i) => (
                <div
                  key={i}
                  className="rounded-2xl overflow-hidden bg-canvas border border-line max-h-72"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={src}
                    alt={`${primaryTitle} ${i + 1}`}
                    className="w-full h-full object-cover"
                  />
                </div>
              ))}
            </div>
          )}

          {/* Secondary title + Quick Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            {secondaryTitle && secondaryTitle !== primaryTitle ? (
              <p className="text-xs text-ash">{secondaryTitle}</p>
            ) : (
              <span />
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowCheersSettings((v) => !v)}
                className={`text-xs px-3 py-1.5 rounded-full font-medium inline-flex items-center gap-1 transition border ${
                  isShared
                    ? 'bg-amberBrand text-white border-amberBrand'
                    : 'bg-canvas text-ash border-line hover:text-ink'
                }`}
              >
                🥃{' '}
                {visibility === 'public'
                  ? lang === 'zh'
                    ? '全站乾杯中 ✓'
                    : 'Public Cheers ✓'
                  : visibility === 'friends'
                    ? lang === 'zh'
                      ? '酒友圈乾杯中 ✓'
                      : 'Buddies Only ✓'
                    : lang === 'zh'
                      ? '開放遠端乾杯'
                      : 'Remote Cheers'}
              </button>
              <button
                type="button"
                onClick={handleToggleHighball}
                className={`text-xs px-3 py-1.5 rounded-full font-medium inline-flex items-center gap-1 transition border ${
                  highballReady
                    ? 'bg-[#FEF3C7] text-[#92400E] border-[#F59E0B]/40'
                    : 'bg-canvas text-ash border-line hover:text-ink'
                }`}
              >
                🫧 {lang === 'zh' ? (highballReady ? '適合 Highball ✓' : '標記 Highball') : highballReady ? 'Highball ✓' : 'Tag Highball'}
              </button>
              <button
                type="button"
                onClick={handleEnrichWeb}
                disabled={enriching}
                className="text-xs px-3 py-1.5 rounded-full bg-tagBg hover:bg-[#E5DEC9] text-ink font-medium inline-flex items-center gap-1.5 transition disabled:opacity-60"
              >
                {enriching ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Globe className="w-3.5 h-3.5 text-amberBrand" />
                )}
                {copy.enrichWeb}
              </button>
              <button
                type="button"
                onClick={handleShare}
                disabled={sharing}
                className="text-xs px-3 py-1.5 rounded-full bg-caskDeep text-[#F8EFE4] font-medium inline-flex items-center gap-1.5 hover:opacity-95 transition disabled:opacity-60"
              >
                {sharing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Share2 className="w-3.5 h-3.5 text-[#E6C7A3]" />
                )}
                {copy.shareCard}
              </button>
            </div>
          </div>

          {enrichMsg && (
            <div className="text-xs px-3.5 py-2 rounded-xl bg-amberBrand/10 text-amberBrand font-medium">
              {enrichMsg}
            </div>
          )}

          {/* Remote Cheers 3-Tier Visibility & Comments Panel */}
          {showCheersSettings && (
            <div className="rounded-2xl bg-amberBrand/6 border border-amberBrand/25 p-4 space-y-3">
              <div>
                <div className="text-xs font-bold text-ink">
                  🥃 {lang === 'zh' ? '遠端乾杯權限與留言設定' : 'Remote Cheers Visibility & Notes'}
                </div>
                <p className="text-[11px] text-ash mt-0.5">
                  {lang === 'zh'
                    ? '只會公開酒照、風味與模糊距離；私人筆記、共飲夥伴與精準座標絕不公開。'
                    : 'Only shares bottle photo, flavor radar & blurred distance. Private notes never leave your cabinet.'}
                </p>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {([
                  { id: 'private', zh: '🔒 僅自己', en: '🔒 Private' },
                  { id: 'friends', zh: '👥 僅酒友圈', en: '👥 Buddies' },
                  { id: 'public', zh: '🌍 全站酒館', en: '🌍 Public' },
                ] as const).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={savingCheers}
                    onClick={() => void handleSaveCheersSettings(opt.id, allowComments)}
                    className={`py-2 px-2 rounded-xl text-xs font-semibold transition border ${
                      visibility === opt.id
                        ? 'bg-amberBrand text-white border-amberBrand'
                        : 'bg-surface text-ash border-line hover:text-ink'
                    }`}
                  >
                    {lang === 'en' ? opt.en : opt.zh}
                  </button>
                ))}
              </div>

              <div className="space-y-2.5 pt-2 border-t border-amberBrand/15">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-ink">
                    💬 {lang === 'zh' ? '允許酒友在此杯留言（200 字內）' : 'Allow bar-stool notes'}
                  </span>
                  <button
                    type="button"
                    disabled={savingCheers}
                    onClick={() => {
                      const next = !allowComments;
                      setAllowComments(next);
                      if (isShared) void handleSaveCheersSettings(visibility, next);
                    }}
                    className={`px-3 py-1 rounded-full text-[11px] font-semibold transition ${
                      allowComments
                        ? 'bg-caskDeep text-[#F8EFE4]'
                        : 'bg-surface border border-line text-ash'
                    }`}
                  >
                    {allowComments
                      ? lang === 'zh'
                        ? '開放留言'
                        : 'Allowed'
                      : lang === 'zh'
                        ? '僅無聲乾杯'
                        : 'Silent Only'}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    value={publicNickname}
                    onChange={(e) => setPublicNickname(e.target.value)}
                    placeholder={lang === 'zh' ? '公開暱稱（如：李國瑋）' : 'Nickname'}
                    className="text-xs px-3 py-2 rounded-xl bg-surface border border-line text-ink"
                  />
                  <input
                    value={publicCity}
                    onChange={(e) => setPublicCity(e.target.value)}
                    placeholder={lang === 'zh' ? '所在城市（如：台北）' : 'City'}
                    className="text-xs px-3 py-2 rounded-xl bg-surface border border-line text-ink"
                  />
                </div>
                <input
                  value={publicBlurb}
                  onChange={(e) => setPublicBlurb(e.target.value.slice(0, 140))}
                  placeholder={lang === 'zh' ? '想對今晚舉杯的酒友說一句話（選填）…' : 'A toast for fellow drinkers…'}
                  className="w-full text-xs px-3 py-2 rounded-xl bg-surface border border-line text-ink"
                />

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={savingCheers}
                    onClick={() =>
                      void handleSaveCheersSettings(
                        visibility === 'private' ? 'friends' : visibility,
                        allowComments
                      )
                    }
                    className="px-3.5 py-1.5 rounded-xl bg-caskDeep text-[#F8EFE4] text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                  >
                    <Check className="w-3.5 h-3.5" />
                    {savingCheers
                      ? copy.saving
                      : lang === 'zh'
                        ? '儲存分享設定'
                        : 'Save Settings'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Key Specs Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-2xl bg-canvas border border-line p-3">
              <div className="text-[10px] text-ash">{lang === 'zh' ? '類型 / 裝瓶' : 'Type / Bottler'}</div>
              <div className="text-xs font-semibold text-ink mt-1">
                {formatWhiskyType(whisky.whisky_type, lang)}
              </div>
              <div className="text-[11px] text-amberBrand mt-0.5">{whisky.bottler || 'OB'}</div>
            </div>
            <div className="rounded-2xl bg-canvas border border-line p-3">
              <div className="text-[10px] text-ash">{lang === 'zh' ? '年份 / 酒精度' : 'Age / ABV'}</div>
              <div className="text-xs font-semibold text-ink mt-1 tabular">
                {whisky.age_statement != null ? copy.yearsOld(whisky.age_statement) : copy.nas}
              </div>
              <div className="text-[11px] text-ash mt-0.5 tabular">
                {whisky.abv != null ? `${whisky.abv}% ABV` : '—'}
              </div>
            </div>
            <div className="rounded-2xl bg-canvas border border-line p-3">
              <div className="text-[10px] text-ash">{lang === 'zh' ? '用桶 / 桶號' : 'Cask'}</div>
              <div className="text-xs font-semibold text-ink mt-1 line-clamp-2">
                {whisky.cask_type || '—'}
              </div>
              {whisky.cask_number && (
                <div className="text-[10px] text-ash mt-0.5">{whisky.cask_number}</div>
              )}
            </div>
            <div className="rounded-2xl bg-canvas border border-line p-3">
              <div className="text-[10px] text-ash">{lang === 'zh' ? '泥煤 PPM / 喝法' : 'PPM / Serve'}</div>
              <div className="text-xs font-semibold text-ink mt-1 tabular">
                {whisky.ppm != null ? `${whisky.ppm} PPM` : lang === 'zh' ? '無泥煤 / 未標示' : 'Unpeated / N/A'}
              </div>
              <div className="text-[10px] text-ash mt-0.5 line-clamp-1">
                {whisky.serving_style || 'Neat'}
              </div>
            </div>
          </div>

          {/* Style Tags */}
          {whisky.style_tags?.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {whisky.style_tags.map((tag) => (
                <span
                  key={tag}
                  className="text-xs px-2.5 py-1 rounded-full bg-[#F3EDE3] text-amberBrand font-medium"
                >
                  #{formatStyleTag(tag, lang)}
                </span>
              ))}
            </div>
          )}

          {/* Sommelier Highball Serving Card */}
          {highballRecipe && (
            <div className="rounded-2xl bg-gradient-to-br from-[#FFFBEB] to-[#FEF3C7]/70 border border-[#FDE68A] p-4 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-[#92400E]">
                  🫧 {highballRecipe.styleTitle}
                </div>
                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-white/80 text-[#92400E] border border-[#FDE68A]">
                  {highballRecipe.ratio}
                </span>
              </div>
              <div className="text-[11px] text-[#78350F] font-medium">
                {lang === 'zh' ? '推薦點綴：' : 'Garnish: '}
                {highballRecipe.garnish}
              </div>
              <p className="text-xs text-[#92400E]/90 leading-relaxed">{highballRecipe.tip}</p>
            </div>
          )}

          {/* Edit Mode OR Read Mode */}
          {editing ? (
            <div className="space-y-4">
              <FlavorEditor
                scores={scores}
                onChangeScores={setScores}
                tags={flavorTags}
                onChangeTags={setFlavorTags}
              />

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs text-ash block mb-1">
                    {lang === 'zh' ? '用桶資訊' : 'Cask Type'}
                  </label>
                  <input
                    value={caskType}
                    onChange={(e) => setCaskType(e.target.value)}
                    className="w-full text-xs px-3 py-2 rounded-xl bg-canvas border border-line text-ink"
                  />
                </div>
                <div>
                  <label className="text-xs text-ash block mb-1">ABV (%)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={abvStr}
                    onChange={(e) => setAbvStr(e.target.value)}
                    className="w-full text-xs px-3 py-2 rounded-xl bg-canvas border border-line text-ink tabular"
                  />
                </div>
                <div>
                  <label className="text-xs text-ash block mb-1">PPM</label>
                  <input
                    type="number"
                    step="1"
                    value={ppmStr}
                    onChange={(e) => setPpmStr(e.target.value)}
                    className="w-full text-xs px-3 py-2 rounded-xl bg-canvas border border-line text-ink tabular"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs text-ash block mb-1">{copy.nose}</label>
                  <textarea
                    rows={2}
                    value={noseNotes}
                    onChange={(e) => setNoseNotes(e.target.value)}
                    className="w-full text-xs px-3 py-2 rounded-xl bg-canvas border border-line text-ink"
                  />
                </div>
                <div>
                  <label className="text-xs text-ash block mb-1">{copy.palate}</label>
                  <textarea
                    rows={2}
                    value={palateNotes}
                    onChange={(e) => setPalateNotes(e.target.value)}
                    className="w-full text-xs px-3 py-2 rounded-xl bg-canvas border border-line text-ink"
                  />
                </div>
                <div>
                  <label className="text-xs text-ash block mb-1">{copy.finish}</label>
                  <textarea
                    rows={2}
                    value={finishNotes}
                    onChange={(e) => setFinishNotes(e.target.value)}
                    className="w-full text-xs px-3 py-2 rounded-xl bg-canvas border border-line text-ink"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs text-ash block mb-1">
                  {lang === 'zh' ? '個人品飲筆記' : 'Personal Tasting Note'}
                </label>
                <textarea
                  rows={3}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="w-full text-xs px-3 py-2.5 rounded-xl bg-canvas border border-line text-ink"
                />
              </div>

              <div className="rounded-2xl bg-caskDeep/5 border border-line p-4 space-y-3">
                <div className="text-xs font-semibold text-ink">{copy.dramMoment}</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    value={dramWith}
                    onChange={(e) => setDramWith(e.target.value)}
                    placeholder={lang === 'zh' ? '與誰共飲（如：大學死黨）' : 'With whom'}
                    className="text-xs px-3 py-2 rounded-xl bg-surface border border-line text-ink"
                  />
                  <input
                    value={dramPlace}
                    onChange={(e) => setDramPlace(e.target.value)}
                    placeholder={lang === 'zh' ? '酒吧 / 地點（如：小後苑）' : 'Bar / Venue'}
                    className="text-xs px-3 py-2 rounded-xl bg-surface border border-line text-ink"
                  />
                </div>
                <input
                  value={dramQuote}
                  onChange={(e) => setDramQuote(e.target.value)}
                  placeholder={lang === 'zh' ? '一句當晚的回憶金句…' : 'A memorable line from that night…'}
                  className="w-full text-xs px-3 py-2 rounded-xl bg-surface border border-line text-ink"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="px-4 py-2 rounded-xl bg-tagBg text-xs font-medium text-ink"
                >
                  {copy.cancel}
                </button>
                <button
                  type="button"
                  onClick={handleSaveEdits}
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-amberBrand text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  <Check className="w-3.5 h-3.5" />
                  {saving ? copy.saving : lang === 'zh' ? '儲存修改' : 'Save Changes'}
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Radar + Descriptors */}
              <div className="rounded-2xl bg-canvas border border-line p-4 flex flex-col sm:flex-row items-center gap-5">
                <HexRadar scores={whisky.flavor_scores} size={172} showValues />
                <div className="flex-1 w-full space-y-3">
                  {displayTags?.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {displayTags.map((tag) => (
                        <span
                          key={tag}
                          className="text-xs px-2.5 py-1 rounded-full bg-surface border border-line text-amberBrand font-medium"
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )}
                  {(whisky.note || whisky.tasting_notes_en) && (
                    <p className="text-sm text-ink leading-relaxed">
                      「{lang === 'en' && whisky.tasting_notes_en ? whisky.tasting_notes_en : whisky.note}」
                    </p>
                  )}
                </div>
              </div>

              {/* Nose / Palate / Finish */}
              {(whisky.nose_notes || whisky.palate_notes || whisky.finish_notes) && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {whisky.nose_notes && (
                    <div className="rounded-2xl bg-canvas border border-line p-3.5">
                      <div className="text-[11px] font-semibold text-amberBrand mb-1">{copy.nose}</div>
                      <p className="text-xs text-ink/85 leading-relaxed">{whisky.nose_notes}</p>
                    </div>
                  )}
                  {whisky.palate_notes && (
                    <div className="rounded-2xl bg-canvas border border-line p-3.5">
                      <div className="text-[11px] font-semibold text-amberBrand mb-1">{copy.palate}</div>
                      <p className="text-xs text-ink/85 leading-relaxed">{whisky.palate_notes}</p>
                    </div>
                  )}
                  {whisky.finish_notes && (
                    <div className="rounded-2xl bg-canvas border border-line p-3.5">
                      <div className="text-[11px] font-semibold text-amberBrand mb-1">{copy.finish}</div>
                      <p className="text-xs text-ink/85 leading-relaxed">{whisky.finish_notes}</p>
                    </div>
                  )}
                </div>
              )}

              {/* Distillery Story & Pairing */}
              {(whisky.distillery_story || whisky.food_pairing?.length > 0) && (
                <div className="rounded-2xl bg-canvas border border-line p-4 space-y-3">
                  {whisky.distillery_story && (
                    <div>
                      <div className="text-xs font-semibold text-ink inline-flex items-center gap-1.5 mb-1">
                        <BookOpen className="w-3.5 h-3.5 text-amberBrand" />
                        {lang === 'zh' ? '蒸餾廠故事' : 'Distillery Story'}
                      </div>
                      <p className="text-xs text-ash leading-relaxed">{whisky.distillery_story}</p>
                    </div>
                  )}
                  {whisky.food_pairing?.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-line/70">
                      <span className="text-[11px] text-ash inline-flex items-center gap-1 mr-1">
                        <Utensils className="w-3 h-3" />
                        {lang === 'zh' ? '搭餐建議：' : 'Pairing:'}
                      </span>
                      {whisky.food_pairing.map((food) => (
                        <span
                          key={food}
                          className="text-[11px] px-2 py-0.5 rounded-full bg-surface border border-line text-ink"
                        >
                          {food}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Dram Moment */}
              {(whisky.dram_with || whisky.dram_place || whisky.dram_quote) && (
                <div className="rounded-2xl bg-caskDeep text-[#F8EFE4] p-4 space-y-1.5">
                  <div className="text-[11px] uppercase tracking-wider text-[#D4AD82] font-semibold inline-flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    {copy.dramMoment}
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-[#F5E6D3]">
                    {whisky.dram_with && (
                      <span className="inline-flex items-center gap-1">
                        <Users className="w-3.5 h-3.5 text-[#E6C7A3]" />
                        {whisky.dram_with}
                      </span>
                    )}
                    {whisky.dram_place && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-[#E6C7A3]" />
                        {whisky.dram_place}
                      </span>
                    )}
                  </div>
                  {whisky.dram_quote && (
                    <p className="text-sm font-serif italic text-white pt-1">
                      “{whisky.dram_quote}”
                    </p>
                  )}
                </div>
              )}
            </>
          )}

          {/* Danger Zone: Delete */}
          <div className="pt-3 border-t border-line flex items-center justify-between">
            <span className="text-[11px] text-ash tabular">
              {lang === 'zh' ? '品飲日期：' : 'Tasted: '}
              {(whisky.drank_at || whisky.created_at || '').slice(0, 10)}
              {whisky.drank_location ? ` · ${whisky.drank_location}` : ''}
            </span>

            {confirmDelete ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="text-xs px-3 py-1.5 rounded-lg bg-tagBg text-ink"
                >
                  {copy.cancel}
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(whisky)}
                  className="text-xs px-3 py-1.5 rounded-lg bg-copper text-white font-semibold"
                >
                  {lang === 'zh' ? '確認刪除' : 'Confirm Delete'}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="text-xs text-ash hover:text-copper inline-flex items-center gap-1 transition"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {copy.delete}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
