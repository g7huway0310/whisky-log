'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  MapPin,
  MessageCircle,
  Send,
  Sparkles,
  Trash2,
  LocateFixed,
  RefreshCw,
  Check,
  ShieldCheck,
  Lock,
  QrCode,
  Users,
  Globe,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import {
  blurCoord,
  computeBlurredDistanceKm,
  DEMO_INCOMING_CHEERS,
  DEMO_PUBLIC_FEED,
  formatDistanceLabel,
  formatRelativeTime,
  loadCheersProfile,
  saveCheersProfile,
  TOAST_PRESETS,
} from '@/lib/cheersUtils';
import { formatCountryLabel, formatRegionLabel, getCountryMeta } from '@/lib/whiskyRegions';
import { isHighballWhisky } from '@/lib/whiskyTags';
import { useLang } from '@/components/LangProvider';
import { HexRadar } from '@/components/HexRadar';
import type {
  CheersProfile,
  PublicWhiskyFeedItem,
  WhiskyCheer,
  WhiskyComment,
  WhiskyRecord,
} from '@/types/whisky';

const InviteBuddyModal = dynamic(
  () => import('@/components/InviteBuddyModal').then((m) => m.InviteBuddyModal),
  { ssr: false }
);

interface RemoteCheersViewProps {
  mode: 'cloud' | 'demo';
  userId: string;
  userEmail?: string;
  myWhiskies: WhiskyRecord[];
  onIncomingCheersCount?: (count: number) => void;
  inviteBanner?: string | null;
  onDismissInviteBanner?: () => void;
}

export function RemoteCheersView({
  mode,
  userId,
  userEmail,
  myWhiskies,
  onIncomingCheersCount,
  inviteBanner,
  onDismissInviteBanner,
}: RemoteCheersViewProps) {
  const { lang } = useLang();

  const [scope, setScope] = useState<'all' | 'friends'>('all');
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [profile, setProfile] = useState<CheersProfile>(() => loadCheersProfile(userEmail));
  const [editingProfile, setEditingProfile] = useState(false);
  const [locating, setLocating] = useState(false);

  const [feed, setFeed] = useState<PublicWhiskyFeedItem[]>([]);
  const [myClinkedIds, setMyClinkedIds] = useState<Set<string>>(new Set());
  const [cheersByWhisky, setCheersByWhisky] = useState<Record<string, WhiskyCheer[]>>({});
  const [incomingCheers, setIncomingCheers] = useState<WhiskyCheer[]>([]);
  const [loading, setLoading] = useState(true);

  // Toast selector + clink animation
  const [selectedToast, setSelectedToast] = useState<string>(TOAST_PRESETS[0].id);
  const [clinkingId, setClinkingId] = useState<string | null>(null);

  // Comments state per whisky_id
  const [openCommentsId, setOpenCommentsId] = useState<string | null>(null);
  const [commentsByWhisky, setCommentsByWhisky] = useState<Record<string, WhiskyComment[]>>({});
  const [loadingCommentsId, setLoadingCommentsId] = useState<string | null>(null);
  const [commentDraft, setCommentDraft] = useState('');
  const [postingComment, setPostingComment] = useState(false);

  const latestMyWhisky = myWhiskies[0] || null;

  const myWhiskyNameMap = useMemo(() => {
    const map = new Map<string, { name: string; distillery: string }>();
    for (const w of myWhiskies) {
      map.set(w.id, {
        name: lang === 'en' && w.bottle_en ? w.bottle_en : w.bottle_name,
        distillery: (w.distillery || '').toLowerCase(),
      });
    }
    return map;
  }, [myWhiskies, lang]);

  // Fast O(1) Sets for Same-Dram / Same-Distillery Resonance detection
  const myCabinetLookup = useMemo(() => {
    const bottleKeys = new Set<string>();
    const distilleryKeys = new Set<string>();
    const norm = (s?: string) => (s || '').toLowerCase().replace(/\s+/g, '').trim();
    for (const w of myWhiskies) {
      if (w.bottle_name) bottleKeys.add(norm(w.bottle_name));
      if (w.bottle_en) bottleKeys.add(norm(w.bottle_en));
      if (w.distillery && w.distillery !== 'Unknown Distillery') {
        distilleryKeys.add(norm(w.distillery));
      }
      if (w.distillery_en) distilleryKeys.add(norm(w.distillery_en));
    }
    return { bottleKeys, distilleryKeys, norm };
  }, [myWhiskies]);

  const loadFeed = useCallback(async () => {
    setLoading(true);
    try {
      if (mode === 'demo') {
        // Combine demo public feed + any user whiskies marked friends/public in demo mode
        const ownPublic: PublicWhiskyFeedItem[] = myWhiskies
          .filter((w) => w.is_public || w.visibility === 'public' || w.visibility === 'friends')
          .map((w) => ({
            id: w.id,
            user_id: w.user_id,
            bottle_name: w.bottle_name,
            bottle_en: w.bottle_en,
            distillery: w.distillery,
            distillery_en: w.distillery_en,
            bottler: w.bottler,
            country_code: w.country_code,
            region: w.region,
            whisky_type: w.whisky_type,
            age_statement: w.age_statement,
            cask_type: w.cask_type,
            abv: w.abv,
            ppm: w.ppm,
            style_tags: w.style_tags,
            flavor_scores: w.flavor_scores,
            flavor_tags: w.flavor_tags,
            flavor_tags_en: w.flavor_tags_en,
            photos: w.photos,
            drank_at: w.drank_at,
            created_at: w.created_at,
            visibility: w.visibility || (w.is_public ? 'public' : 'private'),
            is_buddy: false,
            allow_comments: w.allow_comments !== false,
            public_nickname: w.public_nickname || profile.nickname || '威士忌同好',
            public_city: w.public_city || profile.city || '台北',
            public_blurb: w.public_blurb || '',
            approx_lat: w.approx_lat ?? profile.approxLat,
            approx_lng: w.approx_lng ?? profile.approxLng,
            cheers_count: 0,
            comments_count: 0,
          }));
        const demoItems =
          scope === 'friends'
            ? DEMO_PUBLIC_FEED.slice(0, 1).map((d) => ({ ...d, is_buddy: true, visibility: 'friends' as const }))
            : DEMO_PUBLIC_FEED;
        setFeed([...ownPublic, ...demoItems]);
        setIncomingCheers(DEMO_INCOMING_CHEERS);
        onIncomingCheersCount?.(DEMO_INCOMING_CHEERS.length);
        return;
      }

      const supabase = createClient();
      const [feedRes, cheersRes] = await Promise.all([
        supabase.rpc('get_whisky_cheers_feed', { p_scope: scope, p_limit: 40 }),
        supabase
          .from('whisky_cheers')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(120),
      ]);

      const rows = (Array.isArray(feedRes.data) ? feedRes.data : []) as PublicWhiskyFeedItem[];
      setFeed(rows);

      const allCheers = (Array.isArray(cheersRes.data) ? cheersRes.data : []) as WhiskyCheer[];
      const clinked = new Set<string>();
      const grouped: Record<string, WhiskyCheer[]> = {};
      const incoming: WhiskyCheer[] = [];

      for (const ch of allCheers) {
        if (ch.from_user_id === userId) clinked.add(ch.whisky_id);
        if (!grouped[ch.whisky_id]) grouped[ch.whisky_id] = [];
        grouped[ch.whisky_id].push(ch);
        if (ch.recipient_user_id === userId && ch.from_user_id !== userId) {
          incoming.push(ch);
        }
      }

      setMyClinkedIds(clinked);
      setCheersByWhisky(grouped);
      setIncomingCheers(incoming);
      onIncomingCheersCount?.(incoming.length);
    } finally {
      setLoading(false);
    }
  }, [mode, myWhiskies, onIncomingCheersCount, profile.approxLat, profile.approxLng, profile.city, profile.nickname, scope, userId]);

  useEffect(() => {
    void loadFeed();
  }, [loadFeed]);

  const handleDetectApproxLocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const approxLat = blurCoord(pos.coords.latitude);
        const approxLng = blurCoord(pos.coords.longitude);
        let city = profile.city;
        if (approxLat !== null && approxLng !== null) {
          try {
            const res = await fetch(
              `/api/reverse-geocode?lat=${approxLat}&lng=${approxLng}&lang=${lang}`
            );
            if (res.ok) {
              const geo = await res.json();
              if (geo.location) city = String(geo.location).split(',')[0].trim();
            }
          } catch {
            // Keep existing city
          }
        }
        const next: CheersProfile = { ...profile, city, approxLat, approxLng };
        setProfile(next);
        saveCheersProfile(next);
        setLocating(false);
      },
      () => {
        setLocating(false);
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 600000 }
    );
  };

  const handleSaveProfile = () => {
    saveCheersProfile(profile);
    setEditingProfile(false);
  };

  const handleClink = async (item: PublicWhiskyFeedItem) => {
    const already = myClinkedIds.has(item.id);
    if (already) {
      // Un-clink
      setMyClinkedIds((prev) => {
        const next = new Set(prev);
        next.delete(item.id);
        return next;
      });
      setFeed((prev) =>
        prev.map((f) => (f.id === item.id ? { ...f, cheers_count: Math.max(0, Number(f.cheers_count) - 1) } : f))
      );
      setCheersByWhisky((prev) => ({
        ...prev,
        [item.id]: (prev[item.id] || []).filter((c) => c.from_user_id !== userId),
      }));

      if (mode === 'cloud') {
        const supabase = createClient();
        await supabase
          .from('whisky_cheers')
          .delete()
          .eq('whisky_id', item.id)
          .eq('from_user_id', userId);
      }
      return;
    }

    // Play clink animation + subtle haptic tap
    setClinkingId(item.id);
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(25);
      } catch {
        // Ignore unsupported vibration
      }
    }
    setTimeout(() => setClinkingId((cur) => (cur === item.id ? null : cur)), 700);

    const distanceKm = computeBlurredDistanceKm(
      profile.approxLat,
      profile.approxLng,
      item.approx_lat,
      item.approx_lng
    );

    const nickname = profile.nickname.trim() || (userEmail ? userEmail.split('@')[0] : '威士忌同好');
    const newCheerPayload = {
      whisky_id: item.id,
      recipient_user_id: item.user_id,
      from_user_id: userId,
      from_nickname: nickname,
      from_city: profile.city.trim(),
      from_bottle_name: latestMyWhisky
        ? lang === 'en' && latestMyWhisky.bottle_en
          ? latestMyWhisky.bottle_en
          : latestMyWhisky.bottle_name
        : '',
      from_distillery: latestMyWhisky?.distillery || '',
      toast_tag: selectedToast,
      distance_km: distanceKm,
    };

    const optimistic: WhiskyCheer = {
      ...newCheerPayload,
      id: `local-${Date.now()}`,
      created_at: new Date().toISOString(),
    };

    setMyClinkedIds((prev) => new Set(prev).add(item.id));
    setFeed((prev) =>
      prev.map((f) => (f.id === item.id ? { ...f, cheers_count: Number(f.cheers_count) + 1 } : f))
    );
    setCheersByWhisky((prev) => ({
      ...prev,
      [item.id]: [optimistic, ...(prev[item.id] || [])],
    }));

    if (mode === 'cloud') {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('whisky_cheers')
        .insert(newCheerPayload)
        .select()
        .single();
      if (!error && data) {
        setCheersByWhisky((prev) => ({
          ...prev,
          [item.id]: [data as WhiskyCheer, ...(prev[item.id] || []).filter((c) => c.id !== optimistic.id)],
        }));
      }
    }
  };

  const handleToggleComments = async (item: PublicWhiskyFeedItem) => {
    if (openCommentsId === item.id) {
      setOpenCommentsId(null);
      return;
    }
    setOpenCommentsId(item.id);
    setCommentDraft('');

    if (commentsByWhisky[item.id]) return;

    if (mode === 'demo') {
      setCommentsByWhisky((prev) => ({
        ...prev,
        [item.id]:
          item.id === 'demo-pub-1'
            ? [
                {
                  id: 'demo-cm-1',
                  whisky_id: item.id,
                  user_id: 'demo-user-c',
                  author_nickname: '小宇',
                  author_city: '台北',
                  content: '白州加冰氣泡水真的無敵清爽！敬今晚 🫧',
                  created_at: new Date(Date.now() - 40 * 60 * 1000).toISOString(),
                },
              ]
            : [],
      }));
      return;
    }

    setLoadingCommentsId(item.id);
    try {
      const supabase = createClient();
      const { data } = await supabase
        .from('whisky_comments')
        .select('*')
        .eq('whisky_id', item.id)
        .order('created_at', { ascending: true })
        .limit(50);
      setCommentsByWhisky((prev) => ({
        ...prev,
        [item.id]: (Array.isArray(data) ? data : []) as WhiskyComment[],
      }));
    } finally {
      setLoadingCommentsId(null);
    }
  };

  const handlePostComment = async (item: PublicWhiskyFeedItem) => {
    const clean = commentDraft.trim();
    if (!clean || clean.length > 200) return;
    setPostingComment(true);
    try {
      const nickname = profile.nickname.trim() || (userEmail ? userEmail.split('@')[0] : '威士忌同好');
      const payload = {
        whisky_id: item.id,
        user_id: userId,
        author_nickname: nickname,
        author_city: profile.city.trim(),
        content: clean,
      };

      if (mode === 'demo') {
        const created: WhiskyComment = {
          ...payload,
          id: `demo-cm-${Date.now()}`,
          created_at: new Date().toISOString(),
        };
        setCommentsByWhisky((prev) => ({
          ...prev,
          [item.id]: [...(prev[item.id] || []), created],
        }));
        setFeed((prev) =>
          prev.map((f) => (f.id === item.id ? { ...f, comments_count: Number(f.comments_count) + 1 } : f))
        );
        setCommentDraft('');
        return;
      }

      const supabase = createClient();
      const { data, error } = await supabase
        .from('whisky_comments')
        .insert(payload)
        .select()
        .single();
      if (!error && data) {
        setCommentsByWhisky((prev) => ({
          ...prev,
          [item.id]: [...(prev[item.id] || []), data as WhiskyComment],
        }));
        setFeed((prev) =>
          prev.map((f) => (f.id === item.id ? { ...f, comments_count: Number(f.comments_count) + 1 } : f))
        );
        setCommentDraft('');
      }
    } finally {
      setPostingComment(false);
    }
  };

  const handleDeleteComment = async (item: PublicWhiskyFeedItem, commentId: string) => {
    setCommentsByWhisky((prev) => ({
      ...prev,
      [item.id]: (prev[item.id] || []).filter((c) => c.id !== commentId),
    }));
    setFeed((prev) =>
      prev.map((f) =>
        f.id === item.id ? { ...f, comments_count: Math.max(0, Number(f.comments_count) - 1) } : f
      )
    );
    if (mode === 'cloud') {
      const supabase = createClient();
      await supabase.from('whisky_comments').delete().eq('id', commentId);
    }
  };

  return (
    <div className="space-y-5">
      {/* Buddy Connected Celebration Banner */}
      {inviteBanner && (
        <div className="rounded-2xl bg-amberBrand text-white px-4 py-3 text-xs font-semibold flex items-center justify-between gap-2 shadow-sm">
          <span>{inviteBanner}</span>
          {onDismissInviteBanner && (
            <button
              type="button"
              onClick={onDismissInviteBanner}
              className="text-white/80 hover:text-white px-1"
            >
              ✕
            </button>
          )}
        </div>
      )}

      {/* Header + Scope Switcher + QR Invite Card CTA */}
      <section className="bg-surface rounded-[24px] border border-line p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amberBrand">
              <Sparkles className="w-4 h-4" />
              {lang === 'zh' ? '遠端乾杯 · 深夜酒館' : 'Remote Cheers · Midnight Bar'}
            </div>
            <p className="text-xs text-ash mt-1 leading-relaxed">
              {lang === 'zh'
                ? '可自由選擇「👥 酒友圈」或「🌍 全站酒館」隔空乾杯，分享專屬 QR 邀請卡給喝酒夥伴吧。'
                : 'Clink glasses with close Whisky Buddies or across the whole bar — share your QR invite card anytime.'}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowInviteModal(true)}
              className="px-3.5 py-2 rounded-full bg-amberBrand hover:bg-[#7A3B10] text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm transition"
            >
              <QrCode className="w-3.5 h-3.5" />
              {lang === 'zh' ? '乾杯邀請卡' : 'Invite Card'}
            </button>
            <button
              type="button"
              onClick={() => void loadFeed()}
              className="p-2 rounded-full bg-canvas border border-line text-ash hover:text-amberBrand transition"
              aria-label="Refresh"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* All vs Friends Circle Scope Pills */}
        <div className="inline-flex p-1 rounded-full bg-tagBg">
          <button
            type="button"
            onClick={() => setScope('all')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition ${
              scope === 'all' ? 'bg-caskDeep text-[#F8EFE4] shadow-sm' : 'text-ash hover:text-ink'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            {lang === 'zh' ? '全部酒館' : 'All Bars'}
          </button>
          <button
            type="button"
            onClick={() => setScope('friends')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition ${
              scope === 'friends' ? 'bg-caskDeep text-[#F8EFE4] shadow-sm' : 'text-ash hover:text-ink'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            {lang === 'zh' ? '我的酒友圈' : 'My Buddies'}
          </button>
        </div>

        {/* My Cheers Identity Strip */}
        <div className="rounded-2xl bg-canvas border border-line p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-ink flex flex-wrap items-center gap-2">
              <span className="font-semibold">
                🥃 {profile.nickname || (lang === 'zh' ? '尚未設定乾杯暱稱' : 'Set nickname')}
              </span>
              {profile.city && (
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-surface border border-line text-ash inline-flex items-center gap-1">
                  <MapPin className="w-3 h-3 text-amberBrand" />
                  {profile.city}
                </span>
              )}
              {profile.approxLat !== null && (
                <span className="text-[10px] text-amberBrand">
                  {lang === 'zh' ? '已啟用模糊距離' : 'Blurred distance on'}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleDetectApproxLocation}
                disabled={locating}
                className="text-[11px] px-2.5 py-1 rounded-full bg-surface border border-line text-ink hover:border-amberBrand inline-flex items-center gap-1 transition"
              >
                <LocateFixed className={`w-3 h-3 text-amberBrand ${locating ? 'animate-pulse' : ''}`} />
                {locating
                  ? lang === 'zh'
                    ? '定位中…'
                    : 'Locating…'
                  : lang === 'zh'
                    ? '模糊定位'
                    : 'Blur GPS'}
              </button>
              <button
                type="button"
                onClick={() => setEditingProfile((v) => !v)}
                className="text-[11px] px-2.5 py-1 rounded-full bg-tagBg text-ink hover:bg-[#E4DCCE] transition"
              >
                {editingProfile
                  ? lang === 'zh'
                    ? '收起'
                    : 'Close'
                  : lang === 'zh'
                    ? '設定暱稱'
                    : 'Edit'}
              </button>
            </div>
          </div>

          {editingProfile && (
            <div className="pt-2 border-t border-line flex flex-col sm:flex-row gap-2">
              <input
                value={profile.nickname}
                onChange={(e) => setProfile((p) => ({ ...p, nickname: e.target.value }))}
                placeholder={lang === 'zh' ? '乾杯暱稱（如：李國瑋）' : 'Nickname'}
                className="flex-1 text-xs px-3 py-2 rounded-xl bg-surface border border-line text-ink"
              />
              <input
                value={profile.city}
                onChange={(e) => setProfile((p) => ({ ...p, city: e.target.value }))}
                placeholder={lang === 'zh' ? '城市（如：台北）' : 'City (e.g. Taipei)'}
                className="flex-1 text-xs px-3 py-2 rounded-xl bg-surface border border-line text-ink"
              />
              <button
                type="button"
                onClick={handleSaveProfile}
                className="px-3.5 py-2 rounded-xl bg-caskDeep text-[#F8EFE4] text-xs font-semibold inline-flex items-center justify-center gap-1"
              >
                <Check className="w-3.5 h-3.5" />
                {lang === 'zh' ? '儲存' : 'Save'}
              </button>
            </div>
          )}

          {/* Default Toast Selector */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1">
            <span className="text-[10px] text-ash shrink-0">
              {lang === 'zh' ? '祝酒詞：' : 'Toast:'}
            </span>
            {TOAST_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => setSelectedToast(preset.id)}
                className={`text-[11px] px-2.5 py-1 rounded-full whitespace-nowrap transition ${
                  selectedToast === preset.id
                    ? 'bg-amberBrand text-white font-semibold'
                    : 'bg-surface border border-line text-ash hover:text-ink'
                }`}
              >
                {lang === 'en' ? preset.en : preset.zh}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Incoming Remote Cheers Inbox */}
      {incomingCheers.length > 0 && (
        <section className="rounded-[24px] bg-caskDeep text-[#F8EFE4] p-5 space-y-3 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="text-xs font-bold text-[#E6C7A3] inline-flex items-center gap-1.5">
              🥃 {lang === 'zh' ? '收到的遠端乾杯' : 'Incoming Remote Cheers'}
            </div>
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-white/10 text-[#F5E6D3] tabular">
              {incomingCheers.length}
            </span>
          </div>

          <div className="space-y-2.5">
            {incomingCheers.slice(0, 5).map((ch) => {
              const target = myWhiskyNameMap.get(ch.whisky_id);
              const sameDistillery =
                Boolean(target?.distillery && ch.from_distillery) &&
                target!.distillery === ch.from_distillery.toLowerCase();
              const distText = formatDistanceLabel(ch.distance_km, ch.from_city, lang);

              return (
                <div
                  key={ch.id}
                  className="rounded-2xl bg-white/8 border border-white/10 px-3.5 py-3 text-xs space-y-1"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="font-semibold text-white">
                      {ch.from_nickname}{' '}
                      <span className="text-[#E6C7A3] font-normal">· {distText}</span>
                    </div>
                    <span className="text-[10px] text-[#D6C4B0]">
                      {formatRelativeTime(ch.created_at, lang)}
                    </span>
                  </div>
                  <p className="text-[#FAF4EC]/90 leading-relaxed">
                    {ch.from_bottle_name ? (
                      lang === 'en' ? (
                        <>
                          Raised <span className="text-[#F5D0A9] font-medium">{ch.from_bottle_name}</span> to
                          clink your{' '}
                          <span className="text-white font-medium">{target?.name || 'dram'}</span>!
                        </>
                      ) : (
                        <>
                          舉著 <span className="text-[#F5D0A9] font-medium">《{ch.from_bottle_name}》</span>
                          向你的 <span className="text-white font-medium">《{target?.name || '這一杯'}》</span>
                          遠端乾杯！
                        </>
                      )
                    ) : lang === 'en' ? (
                      <>
                        Clinked glasses with your{' '}
                        <span className="text-white font-medium">{target?.name || 'dram'}</span>!
                      </>
                    ) : (
                      <>
                        向你的 <span className="text-white font-medium">《{target?.name || '這一杯'}》</span>
                        遠端乾杯！
                      </>
                    )}
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-amberBrand/60 text-white">
                      {ch.toast_tag}
                    </span>
                    {sameDistillery && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#F59E0B]/25 text-[#FDE68A] font-semibold">
                        ✨ {lang === 'zh' ? '同酒廠共鳴' : 'Same Distillery!'}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Public Remote Cheers Feed */}
      {loading ? (
        <div className="rounded-[24px] bg-surface border border-line p-10 text-center text-xs text-ash animate-pulse">
          {lang === 'zh' ? '正在推開深夜酒館的大門…' : 'Opening the midnight bar…'}
        </div>
      ) : feed.length === 0 ? (
        <div className="rounded-[24px] bg-surface border border-line p-10 text-center space-y-2">
          <div className="text-3xl">🥃✨🥃</div>
          <p className="text-sm font-semibold text-ink">
            {lang === 'zh' ? '酒館吧檯還空著，成為今晚第一位舉杯的人吧！' : 'Be the first to raise a dram tonight!'}
          </p>
          <p className="text-xs text-ash max-w-sm mx-auto leading-relaxed">
            {lang === 'zh'
              ? '點進你酒櫃中的任一支威士忌（或在掃描新酒時），開啟「🥃 開放遠端乾杯」，即可讓遠方酒友向你碰杯。'
              : 'Open any bottle in your cabinet or scan a new dram, and toggle "Open to Remote Cheers".'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {feed.map((item) => {
            const country = getCountryMeta(item.country_code);
            const title = lang === 'en' && item.bottle_en ? item.bottle_en : item.bottle_name;
            const distanceKm = computeBlurredDistanceKm(
              profile.approxLat,
              profile.approxLng,
              item.approx_lat,
              item.approx_lng
            );
            const distLabel = formatDistanceLabel(distanceKm, item.public_city, lang);
            const isClinked = myClinkedIds.has(item.id);
            const isClinking = clinkingId === item.id;
            const itemCheers = cheersByWhisky[item.id] || [];
            const isOwner = item.user_id === userId;
            const commentsOpen = openCommentsId === item.id;
            const itemComments = commentsByWhisky[item.id] || [];
            const highballReady = isHighballWhisky(item);

            // Same-Bottle / Same-Distillery Resonance check against user's own cabinet
            const sameBottle =
              !isOwner &&
              (myCabinetLookup.bottleKeys.has(myCabinetLookup.norm(item.bottle_name)) ||
                (Boolean(item.bottle_en) &&
                  myCabinetLookup.bottleKeys.has(myCabinetLookup.norm(item.bottle_en))));
            const sameDistillery =
              !isOwner &&
              !sameBottle &&
              (myCabinetLookup.distilleryKeys.has(myCabinetLookup.norm(item.distillery)) ||
                (Boolean(item.distillery_en) &&
                  myCabinetLookup.distilleryKeys.has(myCabinetLookup.norm(item.distillery_en))));

            return (
              <article
                key={item.id}
                className="bg-surface rounded-[24px] border border-line p-5 space-y-4 shadow-[0_2px_12px_rgba(44,26,14,0.03)]"
              >
                {/* Uploader & Distance Header */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-caskDeep text-[#F5E6D3] font-serif font-bold text-sm flex items-center justify-center shrink-0">
                      {(item.public_nickname || 'W').slice(0, 1).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-bold text-ink truncate">
                          {item.public_nickname || (lang === 'zh' ? '威士忌同好' : 'Whisky Lover')}
                        </span>
                        {isOwner && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-tagBg text-ash">
                            {lang === 'zh' ? '我的這杯' : 'You'}
                          </span>
                        )}
                        {item.is_buddy && !isOwner && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-amberBrand/12 text-amberBrand font-semibold">
                            👥 {lang === 'zh' ? '酒友' : 'Buddy'}
                          </span>
                        )}
                        {item.visibility === 'friends' && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-caskDeep/10 text-caskDeep font-medium">
                            {lang === 'zh' ? '僅酒友可見' : 'Buddies only'}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-amberBrand font-medium inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span className="truncate">{distLabel}</span>
                      </div>
                    </div>
                  </div>
                  <span className="text-[11px] text-ash shrink-0">
                    {formatRelativeTime(item.created_at, lang)}
                  </span>
                </div>

                {/* Same-Bottle / Same-Distillery Resonance Strip */}
                {(sameBottle || sameDistillery) && (
                  <div className="rounded-xl bg-[#FFFBEB] border border-[#FDE68A] px-3 py-1.5 text-[11px] font-semibold text-[#92400E] inline-flex items-center gap-1.5">
                    ✨{' '}
                    {sameBottle
                      ? lang === 'zh'
                        ? '你也喝過同款酒！快向他隔空乾一杯 🥃'
                        : 'You logged this exact bottle! Send a clink 🥃'
                      : lang === 'zh'
                        ? `同酒廠共鳴（${item.distillery}）`
                        : `Same distillery resonance (${item.distillery})`}
                  </div>
                )}

                {/* Public Blurb */}
                {item.public_blurb && (
                  <p className="text-sm text-ink leading-relaxed bg-canvas rounded-2xl px-4 py-3 border border-line/70">
                    「{item.public_blurb}」
                  </p>
                )}

                {/* Photo */}
                {item.photos?.length > 0 && (
                  <div className="rounded-2xl overflow-hidden bg-canvas border border-line aspect-[16/10]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={item.photos[0]}
                      alt={title}
                      className="w-full h-full object-cover"
                      loading="lazy"
                      decoding="async"
                    />
                  </div>
                )}

                {/* Bottle Info + Mini Radar */}
                <div className="flex items-center gap-4">
                  <HexRadar scores={item.flavor_scores} size={118} compact />
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="text-[11px] text-ash">
                      {country.flag} {formatCountryLabel(item.country_code, lang)} ·{' '}
                      {formatRegionLabel(item.region, lang)} · {item.distillery}
                    </div>
                    <h3 className="font-serif text-base sm:text-lg font-bold text-ink leading-snug">
                      {title}
                    </h3>
                    <div className="flex flex-wrap gap-1.5">
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amberBrand/10 text-amberBrand tabular">
                        {item.age_statement != null ? `${item.age_statement} YO` : 'NAS'}
                      </span>
                      {item.abv != null && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-tagBg text-ink tabular">
                          {item.abv}% ABV
                        </span>
                      )}
                      {highballReady && (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#92400E]">
                          🫧 Highball
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Clink + Optional Comments Action Bar */}
                <div className="pt-3 border-t border-line flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => void handleClink(item)}
                    className={`relative px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-2 transition ${
                      isClinked
                        ? 'bg-amberBrand text-white shadow-sm'
                        : 'bg-caskDeep text-[#F8EFE4] hover:opacity-95'
                    }`}
                  >
                    {isClinking && (
                      <span className="absolute inset-0 rounded-full border-2 border-[#E6C7A3] animate-clink-ring pointer-events-none" />
                    )}
                    <span className="inline-flex items-center -space-x-1 text-sm">
                      <span className={isClinking ? 'animate-clink-left inline-block' : 'inline-block'}>
                        🥃
                      </span>
                      <span className={isClinking ? 'animate-clink-right inline-block' : 'inline-block'}>
                        🥃
                      </span>
                    </span>
                    <span>
                      {isClinked
                        ? lang === 'zh'
                          ? '已隔空乾杯'
                          : 'Clinked!'
                        : lang === 'zh'
                          ? '向他乾杯'
                          : 'Cheers!'}
                    </span>
                    <span className="tabular opacity-90">({Number(item.cheers_count || 0)})</span>
                  </button>

                  {item.allow_comments ? (
                    <button
                      type="button"
                      onClick={() => void handleToggleComments(item)}
                      className={`px-3.5 py-2 rounded-full text-xs font-medium inline-flex items-center gap-1.5 border transition ${
                        commentsOpen
                          ? 'bg-tagBg border-amberBrand/40 text-ink'
                          : 'bg-canvas border-line text-ash hover:text-ink'
                      }`}
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>
                        {lang === 'zh' ? '吧檯留言' : 'Notes'} ({Number(item.comments_count || 0)})
                      </span>
                    </button>
                  ) : (
                    <span className="text-[11px] text-ash inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-canvas border border-line/70">
                      <Lock className="w-3 h-3" />
                      {lang === 'zh' ? '僅開放無聲乾杯' : 'Silent cheers only'}
                    </span>
                  )}
                </div>

                {/* Recent clinkers summary */}
                {itemCheers.length > 0 && (
                  <div className="text-[11px] text-ash flex flex-wrap items-center gap-1.5">
                    <span>🥃</span>
                    <span>
                      {itemCheers
                        .slice(0, 3)
                        .map((c) => `${c.from_nickname}${c.distance_km && c.distance_km >= 5 ? ` (${c.distance_km}km)` : ''}`)
                        .join('、')}
                      {itemCheers.length > 3
                        ? lang === 'zh'
                          ? ` 等 ${itemCheers.length} 人乾了這杯`
                          : ` +${itemCheers.length - 3} more clinked`
                        : lang === 'zh'
                          ? ' 向這杯乾杯'
                          : ' clinked'}
                    </span>
                  </div>
                )}

                {/* Expandable Bar-Counter Comments (only when allow_comments is true) */}
                {commentsOpen && item.allow_comments && (
                  <div className="rounded-2xl bg-canvas border border-line p-3.5 space-y-3">
                    {loadingCommentsId === item.id ? (
                      <p className="text-xs text-ash">
                        {lang === 'zh' ? '載入留言中…' : 'Loading notes…'}
                      </p>
                    ) : itemComments.length === 0 ? (
                      <p className="text-xs text-ash">
                        {lang === 'zh'
                          ? '還沒有留言，留一句輕鬆的吧檯招呼吧（200 字內）。'
                          : 'No notes yet — leave a friendly bar-stool note (max 200 chars).'}
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {itemComments.map((cm) => {
                          const canDelete = cm.user_id === userId || isOwner;
                          return (
                            <div
                              key={cm.id}
                              className="rounded-xl bg-surface border border-line/70 px-3 py-2 text-xs flex items-start justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 text-[11px]">
                                  <span className="font-semibold text-ink">{cm.author_nickname}</span>
                                  {cm.author_city && (
                                    <span className="text-ash">· {cm.author_city}</span>
                                  )}
                                  <span className="text-ash/70">
                                    · {formatRelativeTime(cm.created_at, lang)}
                                  </span>
                                </div>
                                <p className="text-ink/90 mt-0.5 leading-relaxed break-words">
                                  {cm.content}
                                </p>
                              </div>
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteComment(item, cm.id)}
                                  className="text-ash hover:text-copper p-1 shrink-0"
                                  aria-label="Delete comment"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handlePostComment(item);
                      }}
                      className="flex gap-2"
                    >
                      <input
                        value={commentDraft}
                        onChange={(e) => setCommentDraft(e.target.value.slice(0, 200))}
                        placeholder={
                          lang === 'zh'
                            ? '寫一句輕鬆的吧檯留言（限 200 字）…'
                            : 'Say cheers or ask about this dram…'
                        }
                        className="flex-1 text-xs px-3 py-2 rounded-xl bg-surface border border-line text-ink focus:outline-none focus:border-amberBrand"
                      />
                      <button
                        type="submit"
                        disabled={postingComment || !commentDraft.trim()}
                        className="px-3 py-2 rounded-xl bg-amberBrand text-white text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                      >
                        <Send className="w-3.5 h-3.5" />
                      </button>
                    </form>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Privacy & Responsible Drinking Footer */}
      <footer className="text-center text-[11px] text-ash/80 py-2 flex flex-col items-center gap-1">
        <span className="inline-flex items-center gap-1">
          <ShieldCheck className="w-3.5 h-3.5 text-amberBrand" />
          {lang === 'zh'
            ? '定位皆經 ~11 km 模糊化處理，私密品飲筆記與共飲對象絕不公開'
            : 'Coordinates are blurred to ~11 km; private notes & companions stay private'}
        </span>
        <span>
          {lang === 'zh'
            ? '理性飲酒 · 未滿 18 歲請勿飲酒 · 酒後不開車'
            : 'Enjoy responsibly · Legal drinking age only'}
        </span>
      </footer>

      {showInviteModal && (
        <InviteBuddyModal
          mode={mode}
          userId={userId}
          profile={profile}
          latestWhisky={latestMyWhisky}
          totalDrams={myWhiskies.length}
          onClose={() => setShowInviteModal(false)}
          onBuddiesChanged={() => void loadFeed()}
        />
      )}
    </div>
  );
}
