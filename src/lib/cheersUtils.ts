import type { CheersProfile, Lang, PublicWhiskyFeedItem, WhiskyCheer } from '@/types/whisky';

const PROFILE_STORAGE_KEY = 'whiskylog_cheers_profile_v1';

export const TOAST_PRESETS = [
  { id: '敬今晚 🥃', zh: '敬今晚 🥃', en: 'Cheers tonight 🥃' },
  { id: 'Slàinte!', zh: 'Slàinte!', en: 'Slàinte!' },
  { id: '這支我也想喝', zh: '這支我也想喝', en: 'Adding to wishlist' },
  { id: 'Highball 同好 🫧', zh: 'Highball 同好 🫧', en: 'Highball club 🫧' },
  { id: '泥煤靈魂 🔥', zh: '泥煤靈魂 🔥', en: 'Peat soul 🔥' },
] as const;

/** Round coordinate to ~11 km grid so exact home/bar location is never stored publicly */
export function blurCoord(val: number | null | undefined): number | null {
  if (typeof val !== 'number' || !Number.isFinite(val)) return null;
  return Math.round(val * 10) / 10;
}

/** Haversine distance in km, intentionally blurred for privacy */
export function computeBlurredDistanceKm(
  lat1: number | null | undefined,
  lng1: number | null | undefined,
  lat2: number | null | undefined,
  lng2: number | null | undefined
): number | null {
  if (
    typeof lat1 !== 'number' ||
    typeof lng1 !== 'number' ||
    typeof lat2 !== 'number' ||
    typeof lng2 !== 'number' ||
    !Number.isFinite(lat1) ||
    !Number.isFinite(lng1) ||
    !Number.isFinite(lat2) ||
    !Number.isFinite(lng2)
  ) {
    return null;
  }

  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const km = 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  if (km < 5) return 0; // Same neighborhood / city — never expose sub-5km distance
  if (km < 100) return Math.round(km / 5) * 5;
  return Math.round(km / 10) * 10;
}

export function formatDistanceLabel(
  distanceKm: number | null | undefined,
  city: string | null | undefined,
  lang: Lang
): string {
  const cleanCity = (city || '').trim();
  if (typeof distanceKm === 'number' && Number.isFinite(distanceKm)) {
    if (distanceKm < 5) {
      const base = lang === 'en' ? 'Nearby' : '就在同城附近';
      return cleanCity ? `${base} · ${cleanCity}` : base;
    }
    const formatted = distanceKm.toLocaleString('en-US');
    const base =
      lang === 'en' ? `~${formatted} km away` : `離你約 ${formatted} km 外`;
    return cleanCity ? `${base} · ${cleanCity}` : base;
  }
  if (cleanCity) return cleanCity;
  return lang === 'en' ? 'Somewhere at a bar' : '遠方的某個吧檯';
}

export function formatRelativeTime(iso: string, lang: Lang): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return lang === 'en' ? 'just now' : '剛剛';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return lang === 'en' ? `${mins}m ago` : `${mins} 分鐘前`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return lang === 'en' ? `${hrs}h ago` : `${hrs} 小時前`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return lang === 'en' ? `${days}d ago` : `${days} 天前`;
  return iso.slice(0, 10);
}

export function loadCheersProfile(fallbackEmail?: string): CheersProfile {
  const defaultNick = fallbackEmail ? fallbackEmail.split('@')[0] : '';
  if (typeof window === 'undefined') {
    return { nickname: defaultNick, city: '', approxLat: null, approxLng: null };
  }
  try {
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<CheersProfile>;
      return {
        nickname: String(parsed.nickname || defaultNick).trim(),
        city: String(parsed.city || '').trim(),
        approxLat: blurCoord(parsed.approxLat),
        approxLng: blurCoord(parsed.approxLng),
      };
    }
  } catch {
    // Ignore storage errors
  }
  return { nickname: defaultNick, city: '', approxLat: null, approxLng: null };
}

export function saveCheersProfile(profile: CheersProfile): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      PROFILE_STORAGE_KEY,
      JSON.stringify({
        nickname: profile.nickname.trim(),
        city: profile.city.trim(),
        approxLat: blurCoord(profile.approxLat),
        approxLng: blurCoord(profile.approxLng),
      })
    );
  } catch {
    // Ignore storage errors
  }
}

export const DEMO_PUBLIC_FEED: PublicWhiskyFeedItem[] = [
  {
    id: 'demo-pub-1',
    user_id: 'demo-user-a',
    bottle_name: '白州 12 年單一麥芽',
    bottle_en: 'Hakushu 12 Year Old',
    distillery: '白州蒸餾所',
    distillery_en: 'Hakushu',
    bottler: 'OB',
    country_code: 'JAPAN',
    region: 'Honshu',
    whisky_type: 'Single Malt',
    age_statement: 12,
    cask_type: 'American White Oak & Sherry Cask',
    abv: 43,
    ppm: 12,
    style_tags: ['Highball'],
    flavor_scores: { peat: 2.3, sherry: 2.2, oak: 3.4, floral: 4.5, spice: 2.8, body: 3.1 },
    flavor_tags: ['青蘋果', '森系薄荷', '輕煙燻', '柑橘皮'],
    flavor_tags_en: ['Green Apple', 'Forest Mint', 'Light Smoke', 'Citrus'],
    photos: [],
    drank_at: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
    created_at: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
    allow_comments: true,
    public_nickname: 'Kenji',
    public_city: '大阪',
    public_blurb: '加班回來冰了一杯白州森香 Highball，敬今晚還在努力的大家！',
    approx_lat: 34.7,
    approx_lng: 135.5,
    cheers_count: 4,
    comments_count: 1,
  },
  {
    id: 'demo-pub-2',
    user_id: 'demo-user-b',
    bottle_name: '拉弗格 10 年原酒 Batch 16',
    bottle_en: 'Laphroaig 10 Cask Strength Batch 16',
    distillery: '拉弗格',
    distillery_en: 'Laphroaig',
    bottler: 'OB',
    country_code: 'SCOTLAND',
    region: 'Islay',
    whisky_type: 'Single Malt',
    age_statement: 10,
    cask_type: 'Ex-Bourbon Barrel',
    abv: 58.5,
    ppm: 45,
    style_tags: ['Cask Strength', 'Peated', 'Non-Chill Filtered'],
    flavor_scores: { peat: 5.0, sherry: 1.8, oak: 3.9, floral: 2.1, spice: 4.1, body: 4.8 },
    flavor_tags: ['海藻碘酒', '營火焦油', '海鹽焦糖', '香草莢'],
    flavor_tags_en: ['Seaweed', 'Bonfire', 'Salted Caramel', 'Vanilla'],
    photos: [],
    drank_at: new Date(Date.now() - 5 * 3600 * 1000).toISOString(),
    created_at: new Date(Date.now() - 5 * 3600 * 1000).toISOString(),
    allow_comments: false,
    public_nickname: '阿傑',
    public_city: '高雄',
    public_blurb: '雨夜純飲一杯艾雷島原酒，安靜乾杯 🥃',
    approx_lat: 22.6,
    approx_lng: 120.3,
    cheers_count: 3,
    comments_count: 0,
  },
];

export const DEMO_INCOMING_CHEERS: WhiskyCheer[] = [
  {
    id: 'demo-cheer-1',
    whisky_id: 'demo-1',
    recipient_user_id: 'demo',
    from_user_id: 'demo-user-a',
    from_nickname: 'Kenji',
    from_city: '大阪',
    from_bottle_name: '白州 12 年',
    from_distillery: 'Hakushu',
    toast_tag: 'Slàinte!',
    distance_km: 1710,
    created_at: new Date(Date.now() - 45 * 60 * 1000).toISOString(),
  },
];
