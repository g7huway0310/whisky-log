'use client';

import dynamic from 'next/dynamic';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Camera,
  Sparkles,
  FileText,
  PenLine,
  Upload,
  Loader2,
  Check,
  MapPin,
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  CalendarDays,
} from 'lucide-react';
import { UI_COPY } from '@/lib/i18n';
import { WHISKY_COUNTRIES, getCountryMeta } from '@/lib/whiskyRegions';
import { WHISKY_STYLE_TAGS, WHISKY_TYPES, formatStyleTag, formatWhiskyType } from '@/lib/whiskyTags';
import { compressWhiskyImage, type CompressedImage } from '@/lib/imageUtils';
import { extractPhotoExif } from '@/lib/exifUtils';
import { uploadWhiskyPhoto } from '@/lib/photoStorage';
import { formatWhiskySaveError } from '@/lib/whiskySaveErrors';
import { blurCoord, loadCheersProfile, saveCheersProfile } from '@/lib/cheersUtils';
import { useLang } from '@/components/LangProvider';
import { HexRadar } from '@/components/HexRadar';
import { FlavorEditor } from '@/components/FlavorEditor';
import GeminiRescuePanel, { parseGeminiJson } from '@/components/GeminiRescuePanel';
import type {
  BarMenuRecommendation,
  CountryCode,
  WhiskyFlavorScores,
  WhiskyRecord,
  WhiskyScanItem,
  WhiskyVisibility,
} from '@/types/whisky';

const WhiskyBatchScanWorkspace = dynamic(() => import('@/components/WhiskyBatchScanWorkspace'), { ssr: false });

interface ScanModalProps {
  userId: string;
  userEmail?: string;
  existingWhiskies: WhiskyRecord[];
  onClose: () => void;
  onSaveWhisky: (record: Omit<WhiskyRecord, 'id' | 'created_at'>, requestId?: string) => Promise<void>;
}

type ModalMode = 'bottle' | 'batch' | 'menu' | 'manual';

const DEFAULT_SCORES: WhiskyFlavorScores = {
  peat: 2.5,
  sherry: 3.5,
  oak: 3.5,
  floral: 3.0,
  spice: 3.0,
  body: 3.5,
};

function nullableNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function nullableInteger(value: unknown): number | null {
  const parsed = nullableNumber(value);
  return parsed === null ? null : Math.round(parsed);
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === 'string').map((entry) => entry.trim()).filter(Boolean)
    : [];
}

function sanitizeWhiskyScanItem(item: WhiskyScanItem): WhiskyScanItem {
  const rawScores = item.flavor_scores && typeof item.flavor_scores === 'object'
    ? item.flavor_scores as unknown as Record<string, unknown>
    : {};
  const score = (key: keyof WhiskyFlavorScores) => {
    const parsed = nullableNumber(rawScores[key]);
    return parsed === null ? DEFAULT_SCORES[key] : Math.min(5, Math.max(1, parsed));
  };
  const countryCodes: CountryCode[] = ['SCOTLAND', 'JAPAN', 'TAIWAN', 'USA', 'IRELAND', 'INDIA', 'CANADA', 'OTHER'];
  const raw = item as unknown as Record<string, unknown>;
  const text = (key: string, fallback = '') => typeof raw[key] === 'string' ? String(raw[key]).trim() : fallback;

  return {
    bottle_name: text('bottle_name', 'Unknown'),
    bottle_en: text('bottle_en', text('bottle_name', 'Unknown')),
    distillery: text('distillery', 'Unknown Distillery'),
    distillery_en: text('distillery_en') || undefined,
    bottler: text('bottler', 'Unknown'),
    distillery_city: text('distillery_city') || undefined,
    distillery_lat: nullableNumber(raw.distillery_lat),
    distillery_lng: nullableNumber(raw.distillery_lng),
    country_code: countryCodes.includes(raw.country_code as CountryCode) ? raw.country_code as CountryCode : 'OTHER',
    region: text('region', 'Unknown'),
    whisky_type: text('whisky_type', 'Unknown'),
    age_statement: nullableInteger(raw.age_statement),
    cask_type: text('cask_type', 'Unknown'),
    cask_number: text('cask_number') || undefined,
    abv: nullableNumber(raw.abv),
    ppm: nullableNumber(raw.ppm),
    style_tags: stringArray(raw.style_tags),
    serving_style: text('serving_style') || undefined,
    food_pairing: stringArray(raw.food_pairing),
    distillery_story: text('distillery_story') || undefined,
    flavor_scores: {
      peat: score('peat'),
      sherry: score('sherry'),
      oak: score('oak'),
      floral: score('floral'),
      spice: score('spice'),
      body: score('body'),
    },
    flavor_tags: stringArray(raw.flavor_tags),
    flavor_tags_en: stringArray(raw.flavor_tags_en),
    nose_notes: text('nose_notes') || undefined,
    palate_notes: text('palate_notes') || undefined,
    finish_notes: text('finish_notes') || undefined,
    tasting_notes: text('tasting_notes') || undefined,
    tasting_notes_en: text('tasting_notes_en') || undefined,
    group_index: nullableInteger(raw.group_index) ?? undefined,
    photo_indices: Array.isArray(raw.photo_indices)
      ? Array.from(new Set(raw.photo_indices.map(Number).filter((value) => Number.isInteger(value) && value > 0 && value <= 10)))
      : [],
    position_label: text('position_label') || undefined,
    needs_web_enrich: typeof raw.needs_web_enrich === 'boolean' ? raw.needs_web_enrich : undefined,
    web_enriched: typeof raw.web_enriched === 'boolean' ? raw.web_enriched : undefined,
    grounding_sources: stringArray(raw.grounding_sources),
  };
}


export function ScanModal({
  userId,
  userEmail,
  existingWhiskies,
  onClose,
  onSaveWhisky,
}: ScanModalProps) {
  const { lang } = useLang();
  const copy = UI_COPY[lang];

  const [mode, setMode] = useState<ModalMode>('bottle');
  const [error, setError] = useState('');
  const [showGeminiRescue, setShowGeminiRescue] = useState(false);

  // Shared photo / EXIF state
  const [frontImg, setFrontImg] = useState<CompressedImage | null>(null);
  const [backImg, setBackImg] = useState<CompressedImage | null>(null);
  const [additionalImgs, setAdditionalImgs] = useState<CompressedImage[]>([]);
  const [drankAt, setDrankAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [drankLocation, setDrankLocation] = useState('');
  const [drankCoords, setDrankCoords] = useState<{ lat: number | null; lng: number | null }>({
    lat: null,
    lng: null,
  });
  const [dateSource, setDateSource] = useState<'exif' | 'manual'>('manual');

  // Bottle Scan state
  const [scanning, setScanning] = useState(false);
  const [scanItems, setScanItems] = useState<WhiskyScanItem[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [saving, setSaving] = useState(false);
  const [savedScanIndexes, setSavedScanIndexes] = useState<number[]>([]);
  const [dailyQuota, setDailyQuota] = useState<{ limit: number; used: number; remaining: number } | null>(null);

  useEffect(() => {
    if (dailyQuota?.remaining === 0) setShowGeminiRescue(true);
  }, [dailyQuota?.remaining]);

  // Editable personal note + Dram Moment for scanned item
  const [scanNote, setScanNote] = useState('');
  const [scanHighball, setScanHighball] = useState(false);
  const [dramWith, setDramWith] = useState('');
  const [dramPlace, setDramPlace] = useState('');
  const [dramQuote, setDramQuote] = useState('');

  // Opt-in Remote Cheers sharing controls (default 'private')
  const initialCheersProfile = loadCheersProfile(userEmail);
  const [visibility, setVisibility] = useState<WhiskyVisibility>('private');
  const [allowComments, setAllowComments] = useState(true);
  const [publicNickname, setPublicNickname] = useState(initialCheersProfile.nickname);
  const [publicCity, setPublicCity] = useState(initialCheersProfile.city);
  const [publicBlurb, setPublicBlurb] = useState('');
  const isShared = visibility !== 'private';

  // Menu Scan state
  const [menuImg, setMenuImg] = useState<CompressedImage | null>(null);
  const [menuLoading, setMenuLoading] = useState(false);
  const [recommendations, setRecommendations] = useState<BarMenuRecommendation[]>([]);

  // Manual form state
  const [mBottleName, setMBottleName] = useState('');
  const [mBottleEn, setMBottleEn] = useState('');
  const [mDistillery, setMDistillery] = useState('');
  const [mBottler, setMBottler] = useState('OB');
  const [mCountry, setMCountry] = useState<CountryCode>('SCOTLAND');
  const [mRegion, setMRegion] = useState('Islay');
  const [mType, setMType] = useState('Single Malt');
  const [mAge, setMAge] = useState('');
  const [mAbv, setMAbv] = useState('');
  const [mPpm, setMPpm] = useState('');
  const [mCask, setMCask] = useState('');
  const [mStyleTags, setMStyleTags] = useState<string[]>([]);
  const [mScores, setMScores] = useState<WhiskyFlavorScores>(DEFAULT_SCORES);
  const [mFlavorTags, setMFlavorTags] = useState<string[]>(['雪莉果乾', '橡木香草']);
  const [mNose, setMNose] = useState('');
  const [mPalate, setMPalate] = useState('');
  const [mFinish, setMFinish] = useState('');
  const [mNote, setMNote] = useState('');

  const frontInputRef = useRef<HTMLInputElement>(null);
  const backInputRef = useRef<HTMLInputElement>(null);
  const menuInputRef = useRef<HTMLInputElement>(null);
  const refreshDailyQuota = async () => {
    try {
      const response = await fetch('/api/scan/quota', { cache: 'no-store', credentials: 'include' });
      if (!response.ok) return;
      const payload = await response.json();
      setDailyQuota(payload.daily || payload);
    } catch {
      // The server-side atomic quota reservation remains authoritative.
    }
  };

  useEffect(() => { void refreshDailyQuota(); }, []);

  const [rescueFiles, setRescueFiles] = useState<File[]>([]);
  useEffect(() => {
    setRescueFiles([
      ...(frontImg ? [new File([frontImg.blob], 'whiskylog-photo-1.jpg', { type: frontImg.mimeType })] : []),
      ...additionalImgs.map((img, index) => new File([img.blob], `whiskylog-photo-${index + 2}.jpg`, { type: img.mimeType })),
      ...(backImg ? [new File([backImg.blob], `whiskylog-photo-${additionalImgs.length + 2}.jpg`, { type: backImg.mimeType })] : []),
    ]);
  }, [frontImg, additionalImgs, backImg]);
  const rescuePrompt = useMemo(() => `你是一位嚴謹的威士忌酒標資料典藏專家。請自動判斷上傳照片中包含幾支不同的威士忌，逐支辨識並回傳結果。

【自動判斷單瓶或多瓶】
- 只有一支酒瓶，且照片包含正標及選填背標：將所有屬於同一瓶的照片合併判讀，只回傳一筆 item。背標只能補充正標資訊，絕不可當成另一支酒。
- 單張照片內若有多支不同酒瓶：依畫面由左至右、由前至後逐支辨識，每支酒各回傳一筆 item。
- 一次上傳多張照片：請判斷哪些照片是同一支酒的正／背標或不同角度，哪些照片是不同酒款；相同酒瓶的照片合併，不同酒瓶分開列出。無法可靠判斷配對時，不可把不同酒款的資訊混用。
- 最多辨識 5 支不同酒款。最外層格式必須為：{"items":[{...}]}。

【輸出規則】
- 最終只能輸出合法 JSON，不得輸出 Markdown 程式碼框、前言或解釋。
- JSON 欄位名稱必須使用指定的英文 snake_case；主要內容提供繁體中文，指定 *_en 欄位提供正式英文。
- 忠實辨識酒標原文與數字，不可猜測或杜撰。未知文字填 "Unknown"，未知數值填 null。
- 每筆 item 必須填 position_label（例如「照片 1 左側」、「照片 2 酒瓶」）及 photo_indices（從 1 開始，列出該筆酒款所使用的照片編號）。
- 若只有一支酒，回傳 1 筆 item；若有多支酒，依序回傳多筆 items。

【辨識欄位】
bottle_name、bottle_en、group_index（可選）、photo_indices、position_label、distillery、distillery_en、bottler、distillery_city、country_code、region、whisky_type、age_statement、cask_type、cask_number、abv、ppm、style_tags、serving_style、food_pairing、distillery_story、flavor_scores、flavor_tags、flavor_tags_en、nose_notes、palate_notes、finish_notes、tasting_notes、tasting_notes_en。

【資料品質與雙語要求】
- bottle_name、distillery、nose_notes、palate_notes、finish_notes、tasting_notes、distillery_story、serving_style、food_pairing、flavor_tags 使用繁體中文；bottle_en、distillery_en、flavor_tags_en、tasting_notes_en 使用自然準確的英文。
- 若無可靠中文品牌或酒廠譯名，保留英文原名，不要自行創造譯名。
- bottler 只有確認酒廠官方裝瓶才填 "OB"；獨立裝瓶填標籤上的裝瓶商名稱；無法確認填 "Unknown"。
- country_code 僅能是 SCOTLAND/JAPAN/TAIWAN/USA/IRELAND/INDIA/CANADA/OTHER。
- 蘇格蘭 region 僅能是 Islay/Speyside/Highland/Campbeltown/Lowland/Islands；無法確認填 "Unknown"。
- age_statement 為年份整數或 null；abv、ppm 為數字或 null；cask_type、cask_number 只填照片明確可見的資訊。
- style_tags 僅能使用標準英文標籤：[Highball, Cask Strength, Single Cask, Non-Chill Filtered, Natural Colour, Peated, Sherry Bomb, Independent Bottler, Mizunara Oak, Wine Cask, Port Finish, Floor Malting, Small Batch]，只選有根據的項目。
- flavor_scores 包含 peat、sherry、oak、floral、spice、body 六個數值，範圍 1.0–5.0，可有一位小數。`, []);


  const handlePhotoUpload = async (file: File, target: 'front' | 'back' | 'menu') => {
    setError('');
    try {
      const compressed = await compressWhiskyImage(file);
      if (target === 'menu') {
        setMenuImg(compressed);
        setRecommendations([]);
        return;
      }

      if (target === 'front') {
        setFrontImg(compressed);
        setAdditionalImgs([]);
        setScanItems([]);
        setSavedScanIndexes([]);
        const exif = await extractPhotoExif(file);
        if (exif.takenAtIso) {
          setDrankAt(exif.takenAtIso.slice(0, 10));
          setDateSource('exif');
        }
        if (exif.lat !== null && exif.lng !== null) {
          setDrankCoords({ lat: exif.lat, lng: exif.lng });
          try {
            const geoRes = await fetch(
              `/api/reverse-geocode?lat=${exif.lat}&lng=${exif.lng}&lang=${lang}`
            );
            if (geoRes.ok) {
              const geo = await geoRes.json();
              if (geo.location) setDrankLocation(geo.location);
            }
          } catch {
            // Non-blocking
          }
        }
      } else {
        setBackImg(compressed);
        setScanItems([]);
        setSavedScanIndexes([]);
      }
    } catch {
      setError(lang === 'zh' ? '圖片讀取失敗，請換一張照片重試。' : 'Failed to process image.');
    }
  };

  const handleMultiplePhotoUpload = async (files: FileList | null) => {
    if (!files?.length) return;
    setError('');
    try {
      const selected = Array.from(files).slice(0, 10);
      const compressed = await Promise.all(selected.map(file => compressWhiskyImage(file)));
      setFrontImg(compressed[0]);
      setAdditionalImgs(compressed.slice(1));
      setBackImg(null);
      setScanItems([]);
      setSavedScanIndexes([]);
      setActiveIdx(0);
      const exif = await extractPhotoExif(selected[0]);
      if (exif.takenAtIso) {
        setDrankAt(exif.takenAtIso.slice(0, 10));
        setDateSource('exif');
      }
      if (exif.lat !== null && exif.lng !== null) setDrankCoords({ lat: exif.lat, lng: exif.lng });
    } catch {
      setError('照片讀取失敗，請換一組照片重試。');
    }
  };

  const handleRunBottleScan = async () => {
    if (!frontImg) return;
    setError('');
    setScanning(true);
    setScanItems([]);
    try {
      const allPhotos = [frontImg, ...additionalImgs, ...(backImg ? [backImg] : [])];
      const images = allPhotos.map(photo => ({ mimeType: photo.mimeType, data: photo.base64 }));
      const res = await fetch('/api/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ images }),
      });
      const json = await res.json();
      if (!res.ok) {
        if (res.status === 429) await refreshDailyQuota();
        setError(json.message || json.error || 'AI 辨識失敗');
        return;
      }
      const items = (json.items || []) as WhiskyScanItem[];
      setScanItems(items);
      setSavedScanIndexes([]);
      setActiveIdx(0);
      setScanNote(items[0]?.tasting_notes || '');
      setScanHighball(
        Boolean(items[0]?.style_tags?.some((t) => t.toLowerCase() === 'highball'))
      );
      await refreshDailyQuota();
    } catch {
      setError(lang === 'zh' ? '網路連線異常，請稍後再試。' : 'Network error.');
    } finally {
      setScanning(false);
    }
  };

  const applySingleGeminiRescue = async (source: string) => {
    const parsed = parseGeminiJson(source);
    const rawItems = Array.isArray(parsed.items) ? parsed.items : [parsed];
    const items = rawItems.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object' && !Array.isArray(item)) as unknown as WhiskyScanItem[];
    if (!items.length || !items[0].bottle_name) throw new Error('Gemini JSON 沒有可用的威士忌辨識結果。');
    setScanItems(items.slice(0, 5));
    setSavedScanIndexes([]);
    setActiveIdx(0);
    setScanNote(items[0].tasting_notes || '');
    setScanHighball(Boolean(items[0].style_tags?.some((tag) => tag.toLowerCase() === 'highball')));
  };

  const handleSaveScannedItem = async () => {
    const item = scanItems[activeIdx];
    if (!item) return;
    setSaving(true);
    setError('');
    try {
      const cleanItem = sanitizeWhiskyScanItem(item);
      const uploadedPhotos: string[] = [];
      const uploadedPaths: string[] = [];
      const allPhotos = [frontImg, ...additionalImgs, ...(backImg ? [backImg] : [])].filter((photo): photo is CompressedImage => Boolean(photo));
      const photoIndexes = cleanItem.photo_indices?.length ? cleanItem.photo_indices : allPhotos.map((_, index) => index + 1);
      for (const photoIndex of photoIndexes) {
        const photo = allPhotos[photoIndex - 1];
        if (!photo) continue;
        const up = await uploadWhiskyPhoto(userId, photo, photoIndex === 1 ? 'front' : 'back');
        uploadedPhotos.push(up.url);
        if (up.path) uploadedPaths.push(up.path);
      }

      await onSaveWhisky({
        user_id: userId,
        bottle_name: cleanItem.bottle_name,
        bottle_en: cleanItem.bottle_en,
        distillery: cleanItem.distillery,
        distillery_en: cleanItem.distillery_en,
        bottler: cleanItem.bottler || 'OB',
        distillery_city: cleanItem.distillery_city,
        distillery_lat: cleanItem.distillery_lat ?? null,
        distillery_lng: cleanItem.distillery_lng ?? null,
        country_code: cleanItem.country_code,
        region: cleanItem.region,
        whisky_type: cleanItem.whisky_type,
        age_statement: cleanItem.age_statement,
        cask_type: cleanItem.cask_type,
        cask_number: cleanItem.cask_number,
        abv: cleanItem.abv,
        ppm: cleanItem.ppm ?? null,
        style_tags: scanHighball
          ? Array.from(new Set(['Highball', ...(cleanItem.style_tags || [])]))
          : (cleanItem.style_tags || []).filter((t) => t.toLowerCase() !== 'highball'),
        serving_style: cleanItem.serving_style,
        food_pairing: cleanItem.food_pairing || [],
        distillery_story: cleanItem.distillery_story,
        fav: false,
        flavor_scores: cleanItem.flavor_scores,
        flavor_tags: cleanItem.flavor_tags || [],
        flavor_tags_en: cleanItem.flavor_tags_en || [],
        nose_notes: cleanItem.nose_notes,
        palate_notes: cleanItem.palate_notes,
        finish_notes: cleanItem.finish_notes,
        note: scanNote.trim() || cleanItem.tasting_notes || '',
        tasting_notes_en: cleanItem.tasting_notes_en,
        dram_with: dramWith.trim() || undefined,
        dram_place: dramPlace.trim() || undefined,
        dram_quote: dramQuote.trim() || undefined,
        photos: uploadedPhotos,
        photo_paths: uploadedPaths,
        drank_at: new Date(`${drankAt}T12:00:00Z`).toISOString(),
        drank_location: drankLocation.trim() || undefined,
        drank_lat: drankCoords.lat,
        drank_lng: drankCoords.lng,
        date_source: dateSource,
        visibility,
        is_public: visibility === 'public',
        allow_comments: allowComments,
        public_nickname: isShared
          ? publicNickname.trim() || (userEmail ? userEmail.split('@')[0] : '威士忌同好')
          : '',
        public_city: isShared ? publicCity.trim() || drankLocation.split(',')[0]?.trim() || '' : '',
        public_blurb: isShared ? publicBlurb.trim() : '',
        approx_lat: isShared
          ? blurCoord(drankCoords.lat ?? initialCheersProfile.approxLat)
          : null,
        approx_lng: isShared
          ? blurCoord(drankCoords.lng ?? initialCheersProfile.approxLng)
          : null,
        ai_raw_data: cleanItem as unknown as Record<string, unknown>,
      });
      if (isShared) {
        saveCheersProfile({
          nickname: publicNickname.trim() || initialCheersProfile.nickname,
          city: publicCity.trim() || initialCheersProfile.city,
          approxLat: blurCoord(drankCoords.lat ?? initialCheersProfile.approxLat),
          approxLng: blurCoord(drankCoords.lng ?? initialCheersProfile.approxLng),
        });
      }
      const nextSaved = Array.from(new Set([...savedScanIndexes, activeIdx]));
      setSavedScanIndexes(nextSaved);
      const nextIndex = scanItems.findIndex((_, index) => !nextSaved.includes(index));
      if (nextIndex >= 0) {
        setActiveIdx(nextIndex);
        setScanNote(scanItems[nextIndex]?.tasting_notes || '');
        setScanHighball(Boolean(scanItems[nextIndex]?.style_tags?.some((tag) => tag.toLowerCase() === 'highball')));
        setError(`已儲存 ${nextSaved.length} / ${scanItems.length} 支，請繼續確認下一支。`);
      } else {
        onClose();
      }
    } catch (err) {
      setError(formatWhiskySaveError(err, '瓶標辨識紀錄儲存'));
    } finally {
      setSaving(false);
    }
  };

  const handleRunMenuScan = async () => {
    if (!menuImg) return;
    setError('');
    setMenuLoading(true);
    setRecommendations([]);
    try {
      const pool = existingWhiskies.filter((w) => w.fav);
      const source = pool.length >= 2 ? pool : existingWhiskies;
      const avg: WhiskyFlavorScores = { peat: 3, sherry: 3.5, oak: 3.5, floral: 3, spice: 3, body: 3.5 };
      if (source.length) {
        (Object.keys(avg) as Array<keyof WhiskyFlavorScores>).forEach((k) => {
          avg[k] =
            Math.round(
              (source.reduce((acc, w) => acc + Number(w.flavor_scores?.[k] ?? 3), 0) / source.length) *
                10
            ) / 10;
        });
      }

      const topRegions = Array.from(new Set(source.map((w) => w.region).filter(Boolean))).slice(0, 4);
      const topCasks = Array.from(new Set(source.map((w) => w.cask_type).filter(Boolean))).slice(0, 4);
      const loggedBottles = existingWhiskies.map((w) => w.bottle_en || w.bottle_name).slice(0, 60);

      const res = await fetch('/api/scan-menu', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          image: { mimeType: menuImg.mimeType, data: menuImg.base64 },
          tasteProfile: { scores: avg, topRegions, topCasks, loggedBottles },
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.message || json.error || '酒單分析失敗');
        return;
      }
      setRecommendations((json.recommendations || []) as BarMenuRecommendation[]);
    } catch {
      setError(lang === 'zh' ? '網路連線異常，請稍後再試。' : 'Network error.');
    } finally {
      setMenuLoading(false);
    }
  };

  const handleSaveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mBottleName.trim()) {
      setError(lang === 'zh' ? '請填寫酒名' : 'Bottle name is required');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const uploadedPhotos: string[] = [];
      const uploadedPaths: string[] = [];
      if (frontImg) {
        const up = await uploadWhiskyPhoto(userId, frontImg, 'manual');
        uploadedPhotos.push(up.url);
        if (up.path) uploadedPaths.push(up.path);
      }

      const ageVal = mAge.trim() ? Math.round(Number(mAge)) : null;
      const abvVal = mAbv.trim() ? Number(mAbv) : null;
      const ppmVal = mPpm.trim() ? Number(mPpm) : null;

      await onSaveWhisky({
        user_id: userId,
        bottle_name: mBottleName.trim(),
        bottle_en: mBottleEn.trim() || mBottleName.trim(),
        distillery: mDistillery.trim() || 'Unknown Distillery',
        bottler: mBottler.trim() || 'OB',
        country_code: mCountry,
        region: mRegion.trim() || 'Highland',
        whisky_type: mType,
        age_statement: ageVal !== null && Number.isFinite(ageVal) && ageVal > 0 ? ageVal : null,
        cask_type: mCask.trim(),
        abv: abvVal !== null && Number.isFinite(abvVal) ? abvVal : null,
        ppm: ppmVal !== null && Number.isFinite(ppmVal) ? ppmVal : null,
        style_tags: mStyleTags,
        food_pairing: [],
        fav: false,
        flavor_scores: mScores,
        flavor_tags: mFlavorTags,
        nose_notes: mNose.trim() || undefined,
        palate_notes: mPalate.trim() || undefined,
        finish_notes: mFinish.trim() || undefined,
        note: mNote.trim(),
        dram_with: dramWith.trim() || undefined,
        dram_place: dramPlace.trim() || undefined,
        dram_quote: dramQuote.trim() || undefined,
        photos: uploadedPhotos,
        photo_paths: uploadedPaths,
        drank_at: new Date(`${drankAt}T12:00:00Z`).toISOString(),
        drank_location: drankLocation.trim() || undefined,
        drank_lat: drankCoords.lat,
        drank_lng: drankCoords.lng,
        date_source: dateSource,
        visibility,
        is_public: visibility === 'public',
        allow_comments: allowComments,
        public_nickname: isShared
          ? publicNickname.trim() || (userEmail ? userEmail.split('@')[0] : '威士忌同好')
          : '',
        public_city: isShared ? publicCity.trim() || drankLocation.split(',')[0]?.trim() || '' : '',
        public_blurb: isShared ? publicBlurb.trim() : '',
        approx_lat: isShared
          ? blurCoord(drankCoords.lat ?? initialCheersProfile.approxLat)
          : null,
        approx_lng: isShared
          ? blurCoord(drankCoords.lng ?? initialCheersProfile.approxLng)
          : null,
      });
      if (isShared) {
        saveCheersProfile({
          nickname: publicNickname.trim() || initialCheersProfile.nickname,
          city: publicCity.trim() || initialCheersProfile.city,
          approxLat: blurCoord(drankCoords.lat ?? initialCheersProfile.approxLat),
          approxLng: blurCoord(drankCoords.lng ?? initialCheersProfile.approxLng),
        });
      }
      onClose();
    } catch (err) {
      setError(formatWhiskySaveError(err, '手動紀錄儲存'));
    } finally {
      setSaving(false);
    }
  };

  const activeScan = scanItems[activeIdx];
  const selectedCountryMeta = getCountryMeta(mCountry);

  return (
    <div
      className="fixed inset-0 z-50 bg-ink/45 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-2xl max-h-[92vh] bg-surface rounded-t-[28px] sm:rounded-[28px] border border-line shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shrink-0 space-y-3 px-4 pb-3 pt-4 sm:px-5">
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-lg font-bold text-ink">{lang === 'zh' ? '記錄一杯威士忌' : 'Log a Dram'}</h2>
            <button type="button" onClick={onClose} className="flex h-9 w-9 items-center justify-center rounded-full bg-[#EEE7DE] text-ash" aria-label="Close"><X className="h-4 w-4" /></button>
          </div>
          <div className="grid grid-cols-4 gap-1 rounded-full bg-[#EEE7DE] p-1">
            {([
              { id: 'bottle', label: lang === 'zh' ? '瓶標辨識' : 'Bottle', icon: Camera },
              { id: 'batch', label: lang === 'zh' ? '批次辨識' : 'Batch', icon: Upload },
              { id: 'menu', label: lang === 'zh' ? '酒單推薦' : 'Menu', icon: FileText },
              { id: 'manual', label: lang === 'zh' ? '手動紀錄' : 'Manual', icon: PenLine },
            ] as const).map((tab) => {
              const Icon = tab.icon;
              return <button key={tab.id} type="button" onClick={() => { setMode(tab.id); setError(''); }} className={`flex min-w-0 items-center justify-center gap-1 rounded-full px-1 py-2.5 text-[10px] font-semibold transition-colors sm:text-xs ${mode === tab.id ? 'bg-[#F9F5EF] text-[#4A2D1C] shadow-sm' : 'text-[#927F6D]'}`}><Icon className="h-3.5 w-3.5 shrink-0" /><span className="whitespace-nowrap">{tab.label}</span></button>;
            })}
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-4 py-4 pb-[max(24px,env(safe-area-inset-bottom))] space-y-4 sm:px-5">
          {error && (
            <div role="alert" className="flex items-start gap-2 rounded-2xl bg-[#F3E8DF] px-3.5 py-3 text-xs text-[#8E422D]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="min-w-0 flex-1 whitespace-pre-wrap break-words">{error}</div>
              {frontImg && <button type="button" onClick={() => void (scanItems.length ? handleSaveScannedItem() : handleRunBottleScan())} disabled={scanning || saving} className="shrink-0 text-[10px] font-semibold underline underline-offset-2 disabled:opacity-40">重試</button>}
              <button type="button" onClick={() => setError('')} className="shrink-0 text-[10px] font-semibold underline underline-offset-2">關閉</button>
            </div>
          )}
          {mode === 'batch' && <WhiskyBatchScanWorkspace userId={userId} lang={lang} onSaveWhisky={onSaveWhisky} onClose={onClose} onBack={() => setMode('bottle')} />}



          {/* MODE 1: BOTTLE SCAN */}
          {mode === 'bottle' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                {/* Front Label */}
                <div>
                  <input
                    ref={frontInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      void handleMultiplePhotoUpload(e.target.files);
                      e.currentTarget.value = '';
                    }}
                  />
                  <div className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-2xl border border-dashed border-[#CDBEAE] bg-[#F0E8DE]">
                    {frontImg ? (
                      <>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={frontImg.dataUrl} alt="Front label" className="h-full w-full object-cover" />
                        <button type="button" aria-label="移除正標照片" onClick={() => { setFrontImg(null); setAdditionalImgs([]); setScanItems([]); setSavedScanIndexes([]); }} className="absolute right-2 top-2 z-10 flex h-7 w-7 items-center justify-center rounded-full bg-black/65 text-lg text-white">×</button>
                      </>
                    ) : (
                      <button type="button" onClick={() => frontInputRef.current?.click()} className="flex h-full w-full flex-col items-center justify-center gap-1.5">
                        <Upload className="h-5 w-5 text-amberBrand" />
                        <span className="text-xs font-semibold text-ink">{lang === 'zh' ? '上傳酒標／多瓶照片（最多 10 張）' : 'Bottle Labels / Multiple Bottles'}</span>
                        <span className="text-[10px] text-ash">{lang === 'zh' ? '自動讀取 EXIF 日期與地點' : 'Auto EXIF date & GPS'}</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Back Label (Optional) */}
                <div>
                  <input
                    ref={backInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handlePhotoUpload(f, 'back');
                    }}
                  />
                  <div className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-2xl border border-dashed border-[#CDBEAE] bg-[#F0E8DE]">
                    {backImg ? (
                      <>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={backImg.dataUrl} alt="Back label" className="h-full w-full object-cover" />
                        <button type="button" aria-label="移除背標照片" onClick={() => { setBackImg(null); setScanItems([]); setSavedScanIndexes([]); }} className="absolute right-2 top-2 z-10 flex h-7 w-7 items-center justify-center rounded-full bg-black/65 text-lg text-white">×</button>
                      </>
                    ) : (
                      <button type="button" onClick={() => backInputRef.current?.click()} className="flex h-full w-full flex-col items-center justify-center gap-1.5">
                        <Camera className="h-5 w-5 text-ash" />
                        <span className="text-xs font-medium text-ink">{lang === 'zh' ? '補充背標照片（選填）' : 'Optional Back Label'}</span>
                        <span className="text-[10px] text-ash">{lang === 'zh' ? '補齊 ABV、桶號與酒廠資訊' : 'For cask #, ABV & details'}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {additionalImgs.length > 0 && (
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {additionalImgs.map((photo, index) => (
                    <div key={`extra-photo-${index}`} className="relative h-[76px] w-[76px] shrink-0 overflow-hidden rounded-xl bg-[#E9E1D6]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={photo.dataUrl} alt={`補充照片 ${index + 1}`} className="h-full w-full object-cover" />
                      <button type="button" aria-label={`移除補充照片 ${index + 1}`} onClick={() => { setAdditionalImgs((current) => current.filter((_, photoIndex) => photoIndex !== index)); setScanItems([]); setSavedScanIndexes([]); }} className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/65 text-base text-white">×</button>
                    </div>
                  ))}
                </div>
              )}

              {(dateSource === 'exif' || drankLocation) && (
                <div className="text-[11px] text-amberBrand bg-amberBrand/8 px-3 py-2 rounded-xl flex items-center gap-2">
                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {lang === 'zh' ? '已自動帶入照片資訊：' : 'Detected from photo: '}
                    {drankAt}
                    {drankLocation ? ` · ${drankLocation}` : ''}
                  </span>
                </div>
              )}

              <button
                type="button"
                onClick={handleRunBottleScan}
                disabled={!frontImg || scanning || dailyQuota?.remaining === 0}
                className="w-full py-3 rounded-2xl bg-caskDeep text-[#F8EFE4] font-semibold text-sm inline-flex items-center justify-center gap-2 hover:opacity-95 transition disabled:opacity-50"
              >
                {scanning ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {lang === 'zh' ? 'AI 正在解讀酒標與六維風味…' : 'Analyzing whisky label…'}
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 text-[#E6C7A3]" />
                    {lang === 'zh' ? '開始 AI 瓶標辨識' : 'Identify Whisky with AI'}
                  </>
                )}
              </button>
              {dailyQuota && <p className="text-center text-[10px] text-ash">今日剩餘 {dailyQuota.remaining}/{dailyQuota.limit} 次</p>}

              {frontImg && (
                <>
                {frontImg && <div className="flex items-center justify-between gap-2 text-[11px] text-ash"><span>已選取 {additionalImgs.length + 1 + (backImg ? 1 : 0)} 張照片；AI 將自動判斷正背標配對與不同酒款。</span><button type="button" onClick={() => { setFrontImg(null); setAdditionalImgs([]); setBackImg(null); setScanItems([]); setSavedScanIndexes([]); setActiveIdx(0); }} className="shrink-0 rounded-lg border border-line bg-white px-2 py-1 font-semibold text-ash">移除全部照片</button></div>}
                <div className="overflow-hidden rounded-xl border border-[#D7C7B6] bg-transparent">
                  <button type="button" onClick={() => setShowGeminiRescue((value) => !value)} aria-expanded={showGeminiRescue} className="flex w-full items-center justify-between px-3 py-3 text-left text-xs font-semibold text-[#6D503A]">
                    <span>Gemini 外部救援（不扣本站額度）</span><ChevronDown className={`h-4 w-4 transition-transform ${showGeminiRescue ? 'rotate-180' : ''}`} />
                  </button>
                  {showGeminiRescue && <div className="border-t border-[#D7C7B6] p-2"><GeminiRescuePanel files={rescueFiles} prompt={rescuePrompt} disabled={scanning || saving} onParsed={applySingleGeminiRescue} /></div>}
                </div>
                </>
              )}

              {/* AI Scan Result Preview */}
              {activeScan && (
                <div className="rounded-2xl bg-canvas border border-line p-4 space-y-4">
                  {/* Flight switcher if multiple bottles detected */}
                  {scanItems.length > 1 && (
                    <div className="flex flex-wrap gap-1.5 pb-2 border-b border-line">
                      {scanItems.map((it, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => {
                            setActiveIdx(idx);
                            setScanNote(it.tasting_notes || '');
                            setScanHighball(
                              Boolean(it.style_tags?.some((t) => t.toLowerCase() === 'highball'))
                            );
                          }}
                          className={`text-xs px-3 py-1 rounded-full font-semibold transition ${
                            idx === activeIdx
                              ? 'bg-amberBrand text-white'
                              : savedScanIndexes.includes(idx)
                                ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                                : 'bg-surface border border-line text-ash hover:text-ink'
                          }`}
                        >
                          {savedScanIndexes.includes(idx) ? '✓ ' : ''}{it.position_label ? `${it.position_label} · ` : `#${idx + 1} `}
                          {it.bottle_name.slice(0, 14)}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row items-center gap-4">
                    <HexRadar scores={activeScan.flavor_scores} size={146} compact />
                    <div className="flex-1 w-full space-y-1.5">
                      <div className="text-[11px] text-amberBrand font-semibold">
                        {activeScan.distillery} · {activeScan.region} ({activeScan.bottler})
                      </div>
                      <h3 className="font-serif text-lg font-bold text-ink">
                        {activeScan.bottle_name}
                      </h3>
                      <p className="text-xs text-ash">{activeScan.bottle_en}</p>
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-surface border border-line tabular">
                          {activeScan.age_statement != null
                            ? copy.yearsOld(activeScan.age_statement)
                            : copy.nas}
                        </span>
                        {activeScan.abv != null && (
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-surface border border-line tabular">
                            {activeScan.abv}% ABV
                          </span>
                        )}
                        {activeScan.ppm != null && (
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-surface border border-line tabular">
                            {activeScan.ppm} PPM
                          </span>
                        )}
                        {activeScan.cask_type && (
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-surface border border-line">
                            {activeScan.cask_type}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Quick personal note & Dram Moment */}
                  <div className="space-y-2.5 pt-2 border-t border-line">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-ash">
                        {lang === 'zh' ? '品飲筆記與調飲標記' : 'Notes & Serving Tag'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setScanHighball((v) => !v)}
                        className={`text-xs px-3 py-1 rounded-full font-semibold transition border ${
                          scanHighball
                            ? 'bg-[#FEF3C7] text-[#92400E] border-[#F59E0B]/40'
                            : 'bg-surface text-ash border-line hover:text-ink'
                        }`}
                      >
                        🫧 {lang === 'zh' ? (scanHighball ? '適合 Highball ✓' : '適合 Highball？') : scanHighball ? 'Highball ✓' : 'Highball?'}
                      </button>
                    </div>
                    <textarea
                      rows={2}
                      value={scanNote}
                      onChange={(e) => setScanNote(e.target.value)}
                      placeholder={lang === 'zh' ? '加上你的第一口感受…' : 'Add your personal tasting note…'}
                      className="w-full text-xs px-3 py-2 rounded-xl bg-surface border border-line text-ink"
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        value={dramWith}
                        onChange={(e) => setDramWith(e.target.value)}
                        placeholder={lang === 'zh' ? '那晚跟誰喝？' : 'Who did you drink with?'}
                        className="text-xs px-3 py-2 rounded-xl bg-surface border border-line text-ink"
                      />
                      <input
                        value={dramPlace}
                        onChange={(e) => setDramPlace(e.target.value)}
                        placeholder={lang === 'zh' ? '哪間酒吧 / 地點？' : 'Which bar / venue?'}
                        className="text-xs px-3 py-2 rounded-xl bg-surface border border-line text-ink"
                      />
                    </div>
                    <input
                      value={dramQuote}
                      onChange={(e) => setDramQuote(e.target.value)}
                      placeholder={lang === 'zh' ? '記下一句當晚的話…' : 'A quote from that evening…'}
                      className="w-full text-xs px-3 py-2 rounded-xl bg-surface border border-line text-ink"
                    />
                  </div>

                  {/* 3-Tier Remote Cheers Visibility Selector */}
                  <div className="rounded-2xl bg-amberBrand/6 border border-amberBrand/20 p-3.5 space-y-2.5">
                    <div>
                      <div className="text-xs font-semibold text-ink">
                        🥃 {lang === 'zh' ? '遠端乾杯分享權限' : 'Remote Cheers Visibility'}
                      </div>
                      <div className="text-[10px] text-ash mt-0.5">
                        {lang === 'zh'
                          ? '僅公開酒照、風味與模糊距離，私密筆記絕不公開'
                          : 'Shares photo, radar & blurred distance only'}
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5">
                      {([
                        { id: 'private', zh: '🔒 僅自己', en: '🔒 Private' },
                        { id: 'friends', zh: '👥 酒友圈', en: '👥 Buddies' },
                        { id: 'public', zh: '🌍 全站酒館', en: '🌍 Public' },
                      ] as const).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setVisibility(opt.id)}
                          className={`py-1.5 px-2 rounded-xl text-[11px] font-semibold transition border ${
                            visibility === opt.id
                              ? 'bg-amberBrand text-white border-amberBrand'
                              : 'bg-surface text-ash border-line hover:text-ink'
                          }`}
                        >
                          {lang === 'en' ? opt.en : opt.zh}
                        </button>
                      ))}
                    </div>

                    {isShared && (
                      <div className="space-y-2 pt-2 border-t border-amberBrand/15">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] text-ink font-medium">
                            💬 {lang === 'zh' ? '開放酒友留言（200 字內）' : 'Allow bar-stool notes'}
                          </span>
                          <button
                            type="button"
                            onClick={() => setAllowComments((v) => !v)}
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold transition ${
                              allowComments
                                ? 'bg-caskDeep text-[#F8EFE4]'
                                : 'bg-surface border border-line text-ash'
                            }`}
                          >
                            {allowComments
                              ? lang === 'zh'
                                ? '開放留言'
                                : 'On'
                              : lang === 'zh'
                                ? '僅無聲乾杯'
                                : 'Off'}
                          </button>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            value={publicNickname}
                            onChange={(e) => setPublicNickname(e.target.value)}
                            placeholder={lang === 'zh' ? '公開暱稱（如：李國瑋）' : 'Public nickname'}
                            className="text-xs px-3 py-1.5 rounded-xl bg-surface border border-line text-ink"
                          />
                          <input
                            value={publicCity}
                            onChange={(e) => setPublicCity(e.target.value)}
                            placeholder={lang === 'zh' ? '城市（如：台北）' : 'City'}
                            className="text-xs px-3 py-1.5 rounded-xl bg-surface border border-line text-ink"
                          />
                        </div>
                        <input
                          value={publicBlurb}
                          onChange={(e) => setPublicBlurb(e.target.value.slice(0, 140))}
                          placeholder={
                            lang === 'zh'
                              ? '對今晚酒友說一句話（選填，如：加班完來一杯乾杯！）'
                              : 'A quick toast to fellow drinkers (optional)…'
                          }
                          className="w-full text-xs px-3 py-1.5 rounded-xl bg-surface border border-line text-ink"
                        />
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleSaveScannedItem}
                    disabled={saving || savedScanIndexes.includes(activeIdx)}
                    className="w-full py-3 rounded-2xl bg-amberBrand text-white font-semibold text-sm inline-flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-60"
                  >
                    <Check className="w-4 h-4" />
                    {saving ? copy.saving : savedScanIndexes.includes(activeIdx) ? '此酒款已儲存' : scanItems.length > 1 ? `確認並儲存此酒款（${savedScanIndexes.length + 1}/${scanItems.length}）` : copy.save}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* MODE 2: BAR MENU AI RECOMMENDATION */}
          {mode === 'menu' && (
            <div className="space-y-4">
              <p className="text-xs text-ash leading-relaxed">
                {lang === 'zh'
                  ? '拍下威士忌酒吧酒單，AI 會根據你的個人六維風味偏好與已喝過清單，挑出最對味的 Top 推薦單杯。'
                  : 'Snap a whisky bar menu. AI cross-references your 6-axis palate profile and past logs to recommend your best pours.'}
              </p>

              <input
                ref={menuInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handlePhotoUpload(f, 'menu');
                }}
              />
              <button
                type="button"
                onClick={() => menuInputRef.current?.click()}
                className="w-full h-44 rounded-2xl border-2 border-dashed border-line hover:border-amberBrand bg-canvas overflow-hidden flex flex-col items-center justify-center gap-2 transition"
              >
                {menuImg ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={menuImg.dataUrl} alt="Bar menu" className="w-full h-full object-cover" />
                ) : (
                  <>
                    <FileText className="w-6 h-6 text-amberBrand" />
                    <span className="text-xs font-semibold text-ink">
                      {lang === 'zh' ? '拍攝或上傳酒吧酒單' : 'Upload Bar Whisky Menu'}
                    </span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleRunMenuScan}
                disabled={!menuImg || menuLoading}
                className="w-full py-3 rounded-2xl bg-caskDeep text-[#F8EFE4] font-semibold text-sm inline-flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {menuLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {lang === 'zh' ? 'AI 侍酒師正在比對你的味蕾…' : 'Matching menu to your palate…'}
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 text-[#E6C7A3]" />
                    {lang === 'zh' ? '幫我從酒單挑最對味的杯' : 'Recommend Best Drams'}
                  </>
                )}
              </button>

              {recommendations.length > 0 && (
                <div className="space-y-2.5 pt-2">
                  {recommendations.map((rec, i) => (
                    <div
                      key={`${rec.bottle_name}-${i}`}
                      className="rounded-2xl bg-canvas border border-line p-4 space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-serif font-bold text-ink text-sm sm:text-base">
                            {rec.bottle_name}
                          </div>
                          <div className="text-[11px] text-ash">
                            {[rec.distillery, rec.region, rec.price].filter(Boolean).join(' · ')}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {rec.already_logged && (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-tagBg text-ink inline-flex items-center gap-0.5">
                              <CheckCircle2 className="w-3 h-3 text-amberBrand" />
                              {lang === 'zh' ? '已喝過' : 'Logged'}
                            </span>
                          )}
                          <span className="text-xs font-bold tabular px-2.5 py-1 rounded-full bg-amberBrand text-white">
                            {rec.match_score}%
                          </span>
                        </div>
                      </div>
                      <p className="text-xs text-ink/85 leading-relaxed">
                        {lang === 'en' ? rec.reason_en : rec.reason_zh}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* MODE 3: MANUAL LOG */}
          {mode === 'manual' && (
            <form onSubmit={handleSaveManual} className="space-y-4">
              {/* Optional photo */}
              <div>
                <input
                  ref={frontInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handlePhotoUpload(f, 'front');
                  }}
                />
                <button
                  type="button"
                  onClick={() => frontInputRef.current?.click()}
                  className="w-full h-32 rounded-2xl border-2 border-dashed border-line hover:border-amberBrand bg-canvas overflow-hidden flex items-center justify-center gap-2 text-xs text-ash transition"
                >
                  {frontImg ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={frontImg.dataUrl} alt="Bottle" className="w-full h-full object-cover" />
                  ) : (
                    <>
                      <Camera className="w-4 h-4 text-amberBrand" />
                      <span>{lang === 'zh' ? '加上一張酒標或酒杯照片（選填）' : 'Add photo (optional)'}</span>
                    </>
                  )}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-ash block mb-1">
                    {lang === 'zh' ? '酒名（中文 / 主名稱）*' : 'Bottle Name *'}
                  </label>
                  <input
                    required
                    value={mBottleName}
                    onChange={(e) => setMBottleName(e.target.value)}
                    placeholder={lang === 'zh' ? '如：拉加維林 16 年' : 'e.g. Lagavulin 16 Year Old'}
                    className="w-full text-xs px-3 py-2.5 rounded-xl bg-canvas border border-line text-ink"
                  />
                </div>
                <div>
                  <label className="text-xs text-ash block mb-1">
                    {lang === 'zh' ? '英文酒名' : 'English Name'}
                  </label>
                  <input
                    value={mBottleEn}
                    onChange={(e) => setMBottleEn(e.target.value)}
                    placeholder="Lagavulin 16 Year Old"
                    className="w-full text-xs px-3 py-2.5 rounded-xl bg-canvas border border-line text-ink"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs text-ash block mb-1">
                    {lang === 'zh' ? '蒸餾廠' : 'Distillery'}
                  </label>
                  <input
                    value={mDistillery}
                    onChange={(e) => setMDistillery(e.target.value)}
                    placeholder="Lagavulin"
                    className="w-full text-xs px-3 py-2.5 rounded-xl bg-canvas border border-line text-ink"
                  />
                </div>
                <div>
                  <label className="text-xs text-ash block mb-1">
                    {lang === 'zh' ? '裝瓶商 (OB/IB)' : 'Bottler'}
                  </label>
                  <input
                    value={mBottler}
                    onChange={(e) => setMBottler(e.target.value)}
                    placeholder="OB / Signatory Vintage"
                    className="w-full text-xs px-3 py-2.5 rounded-xl bg-canvas border border-line text-ink"
                  />
                </div>
                <div>
                  <label className="text-xs text-ash block mb-1">
                    {lang === 'zh' ? '威士忌類型' : 'Type'}
                  </label>
                  <select
                    value={mType}
                    onChange={(e) => setMType(e.target.value)}
                    className="w-full text-xs px-3 py-2.5 rounded-xl bg-canvas border border-line text-ink"
                  >
                    {WHISKY_TYPES.map((t) => (
                      <option key={t.id} value={t.id}>
                        {formatWhiskyType(t.id, lang)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="text-xs text-ash block mb-1">
                    {lang === 'zh' ? '產國' : 'Country'}
                  </label>
                  <select
                    value={mCountry}
                    onChange={(e) => {
                      const code = e.target.value as CountryCode;
                      setMCountry(code);
                      const firstRegion = getCountryMeta(code).regions[0]?.id || '';
                      setMRegion(firstRegion);
                    }}
                    className="w-full text-xs px-3 py-2.5 rounded-xl bg-canvas border border-line text-ink"
                  >
                    {WHISKY_COUNTRIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.flag} {lang === 'en' ? c.en : c.zh}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-ash block mb-1">
                    {lang === 'zh' ? '產區' : 'Region'}
                  </label>
                  <select
                    value={mRegion}
                    onChange={(e) => setMRegion(e.target.value)}
                    className="w-full text-xs px-3 py-2.5 rounded-xl bg-canvas border border-line text-ink"
                  >
                    {selectedCountryMeta.regions.map((r) => (
                      <option key={r.id} value={r.id}>
                        {lang === 'en' ? r.en : r.zh}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-ash block mb-1">
                    {lang === 'zh' ? '年份（留空=NAS）' : 'Age (blank=NAS)'}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={80}
                    value={mAge}
                    onChange={(e) => setMAge(e.target.value)}
                    placeholder="16"
                    className="w-full text-xs px-3 py-2.5 rounded-xl bg-canvas border border-line text-ink tabular"
                  />
                </div>
                <div>
                  <label className="text-xs text-ash block mb-1">ABV (%)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={mAbv}
                    onChange={(e) => setMAbv(e.target.value)}
                    placeholder="46.0"
                    className="w-full text-xs px-3 py-2.5 rounded-xl bg-canvas border border-line text-ink tabular"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="text-xs text-ash block mb-1">
                    {lang === 'zh' ? '用桶熟成' : 'Cask Type'}
                  </label>
                  <input
                    value={mCask}
                    onChange={(e) => setMCask(e.target.value)}
                    placeholder="Oloroso Sherry & Ex-Bourbon Cask"
                    className="w-full text-xs px-3 py-2.5 rounded-xl bg-canvas border border-line text-ink"
                  />
                </div>
                <div>
                  <label className="text-xs text-ash block mb-1">PPM</label>
                  <input
                    type="number"
                    value={mPpm}
                    onChange={(e) => setMPpm(e.target.value)}
                    placeholder="35"
                    className="w-full text-xs px-3 py-2.5 rounded-xl bg-canvas border border-line text-ink tabular"
                  />
                </div>
              </div>

              {/* Style tags */}
              <div>
                <label className="text-xs text-ash block mb-1.5">
                  {lang === 'zh' ? '風格工藝標籤' : 'Style Tags'}
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {WHISKY_STYLE_TAGS.map((t) => {
                    const active = mStyleTags.includes(t.id);
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() =>
                          setMStyleTags((prev) =>
                            active ? prev.filter((x) => x !== t.id) : [...prev, t.id]
                          )
                        }
                        className={`text-[11px] px-2.5 py-1 rounded-full transition ${
                          active
                            ? 'bg-amberBrand text-white font-semibold'
                            : 'bg-tagBg text-ash hover:text-ink'
                        }`}
                      >
                        #{formatStyleTag(t.id, lang)}
                      </button>
                    );
                  })}
                </div>
              </div>

              <FlavorEditor
                scores={mScores}
                onChangeScores={setMScores}
                tags={mFlavorTags}
                onChangeTags={setMFlavorTags}
              />

              {/* Nose / Palate / Finish */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  value={mNose}
                  onChange={(e) => setMNose(e.target.value)}
                  placeholder={`${copy.nose}…`}
                  className="text-xs px-3 py-2 rounded-xl bg-canvas border border-line text-ink"
                />
                <input
                  value={mPalate}
                  onChange={(e) => setMPalate(e.target.value)}
                  placeholder={`${copy.palate}…`}
                  className="text-xs px-3 py-2 rounded-xl bg-canvas border border-line text-ink"
                />
                <input
                  value={mFinish}
                  onChange={(e) => setMFinish(e.target.value)}
                  placeholder={`${copy.finish}…`}
                  className="text-xs px-3 py-2 rounded-xl bg-canvas border border-line text-ink"
                />
              </div>

              <textarea
                rows={2}
                value={mNote}
                onChange={(e) => setMNote(e.target.value)}
                placeholder={lang === 'zh' ? '一句總結心得…' : 'Your overall tasting impression…'}
                className="w-full text-xs px-3 py-2.5 rounded-xl bg-canvas border border-line text-ink"
              />

              {/* Date + Dram Moment */}
              <div className="rounded-2xl bg-caskDeep/5 border border-line p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-ink">{copy.dramMoment}</span>
                  <label className="relative inline-flex items-center">
                    <CalendarDays className="pointer-events-none absolute left-2 h-3.5 w-3.5 text-ash" />
                    <input type="date" value={drankAt} onChange={(e) => { setDrankAt(e.target.value); setDateSource('manual'); }} className="w-[132px] rounded-full bg-[#EEE7DE] py-2 pl-7 pr-2 text-[10px] tabular-nums text-ink outline-none" />
                  </label>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    value={dramWith}
                    onChange={(e) => setDramWith(e.target.value)}
                    placeholder={lang === 'zh' ? '與誰共飲' : 'With whom'}
                    className="text-xs px-3 py-2 rounded-xl bg-surface border border-line text-ink"
                  />
                  <input
                    value={dramPlace}
                    onChange={(e) => setDramPlace(e.target.value)}
                    placeholder={lang === 'zh' ? '酒吧 / 地點' : 'Bar / Venue'}
                    className="text-xs px-3 py-2 rounded-xl bg-surface border border-line text-ink"
                  />
                </div>
                <input
                  value={dramQuote}
                  onChange={(e) => setDramQuote(e.target.value)}
                  placeholder={lang === 'zh' ? '當晚的一句話…' : 'Quote from that night…'}
                  className="w-full text-xs px-3 py-2 rounded-xl bg-surface border border-line text-ink"
                />
              </div>

              {/* 3-Tier Remote Cheers Visibility Selector (Manual) */}
              <div className="rounded-2xl bg-amberBrand/6 border border-amberBrand/20 p-3.5 space-y-2.5">
                <div>
                  <div className="text-xs font-semibold text-ink">
                    🥃 {lang === 'zh' ? '遠端乾杯分享權限' : 'Remote Cheers Visibility'}
                  </div>
                  <div className="text-[10px] text-ash mt-0.5">
                    {lang === 'zh'
                      ? '僅公開酒照、風味與模糊距離，私密筆記絕不公開'
                      : 'Shares photo, radar & blurred distance only'}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  {([
                    { id: 'private', zh: '🔒 僅自己', en: '🔒 Private' },
                    { id: 'friends', zh: '👥 酒友圈', en: '👥 Buddies' },
                    { id: 'public', zh: '🌍 全站酒館', en: '🌍 Public' },
                  ] as const).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setVisibility(opt.id)}
                      className={`py-1.5 px-2 rounded-xl text-[11px] font-semibold transition border ${
                        visibility === opt.id
                          ? 'bg-amberBrand text-white border-amberBrand'
                          : 'bg-surface text-ash border-line hover:text-ink'
                      }`}
                    >
                      {lang === 'en' ? opt.en : opt.zh}
                    </button>
                  ))}
                </div>

                {isShared && (
                  <div className="space-y-2 pt-2 border-t border-amberBrand/15">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] text-ink font-medium">
                        💬 {lang === 'zh' ? '開放酒友留言（200 字內）' : 'Allow bar-stool notes'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setAllowComments((v) => !v)}
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold transition ${
                          allowComments
                            ? 'bg-caskDeep text-[#F8EFE4]'
                            : 'bg-surface border border-line text-ash'
                        }`}
                      >
                        {allowComments
                          ? lang === 'zh'
                            ? '開放留言'
                            : 'On'
                          : lang === 'zh'
                            ? '僅無聲乾杯'
                            : 'Off'}
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        value={publicNickname}
                        onChange={(e) => setPublicNickname(e.target.value)}
                        placeholder={lang === 'zh' ? '公開暱稱（如：李國瑋）' : 'Public nickname'}
                        className="text-xs px-3 py-1.5 rounded-xl bg-surface border border-line text-ink"
                      />
                      <input
                        value={publicCity}
                        onChange={(e) => setPublicCity(e.target.value)}
                        placeholder={lang === 'zh' ? '城市（如：台北）' : 'City'}
                        className="text-xs px-3 py-1.5 rounded-xl bg-surface border border-line text-ink"
                      />
                    </div>
                    <input
                      value={publicBlurb}
                      onChange={(e) => setPublicBlurb(e.target.value.slice(0, 140))}
                      placeholder={
                        lang === 'zh'
                          ? '對今晚酒友說一句話（選填）'
                          : 'A quick toast to fellow drinkers (optional)…'
                      }
                      className="w-full text-xs px-3 py-1.5 rounded-xl bg-surface border border-line text-ink"
                    />
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full py-3 rounded-2xl bg-amberBrand text-white font-semibold text-sm inline-flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-60"
              >
                <Check className="w-4 h-4" />
                {saving ? copy.saving : copy.save}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
