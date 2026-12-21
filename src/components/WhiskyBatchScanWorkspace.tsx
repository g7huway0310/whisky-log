'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Loader2, Plus, Trash2, Upload, Sparkles } from 'lucide-react';
import { compressWhiskyImage, type CompressedImage } from '@/lib/imageUtils';
import { getCachedWhiskyScan, hashWhiskyBottle, setCachedWhiskyScan } from '@/lib/whiskyScanCache';
import { blobToDataUrl, loadWhiskyBatchDraft, saveWhiskyBatchDraft, type WhiskyBatchDraftEntry } from '@/lib/whiskyBatchDraft';
import { extractPhotoExif } from '@/lib/exifUtils';
import { deleteWhiskyPhotos, uploadWhiskyPhoto } from '@/lib/photoStorage';
import { normalizeCountryCode } from '@/lib/whiskyRegions';
import { normalizeStyleTags } from '@/lib/whiskyTags';
import type { Lang, WhiskyFlavorScores, WhiskyRecord, WhiskyScanItem } from '@/types/whisky';
import GeminiRescuePanel, { parseGeminiJson } from './GeminiRescuePanel';

type BottleStatus = 'ready' | 'scanning' | 'success' | 'failed' | 'saved';
type BottleEntry = {
  id: string;
  front: CompressedImage;
  frontName: string;
  back?: CompressedImage;
  backName?: string;
  drankAt: string;
  dateSource: 'exif' | 'manual';
  drankLat: number | null;
  drankLng: number | null;
  status: BottleStatus;
  selected: boolean;
  result?: WhiskyScanItem;
  error?: string;
  uploadedPhotos?: string[];
  uploadedPaths?: string[];
};

type SaveWhisky = (record: Omit<WhiskyRecord, 'id' | 'created_at'>, requestId?: string) => Promise<void>;

const DEFAULT_SCORES: WhiskyFlavorScores = { peat: 2.5, sherry: 3, oak: 3, floral: 3, spice: 3, body: 3 };

function normalizeRescueItem(raw: Record<string, unknown>): WhiskyScanItem {
  const scores = raw.flavor_scores && typeof raw.flavor_scores === 'object'
    ? raw.flavor_scores as Record<string, unknown>
    : {};
  const score = (key: keyof WhiskyFlavorScores, fallback: number) => {
    const n = Number(scores[key]);
    return Number.isFinite(n) ? Math.round(Math.min(5, Math.max(1, n)) * 10) / 10 : fallback;
  };
  const list = (value: unknown) => Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string').map(v => v.trim()).filter(Boolean) : [];
  const age = raw.age_statement == null || raw.age_statement === '' ? null : Number(raw.age_statement);
  const abv = raw.abv == null || raw.abv === '' ? null : Number(raw.abv);
  const ppm = raw.ppm == null || raw.ppm === '' ? null : Number(raw.ppm);
  return {
    bottle_name: String(raw.bottle_name || raw.bottle_en || '未命名威士忌').trim(),
    bottle_en: String(raw.bottle_en || raw.bottle_name || '').trim(),
    group_index: Number.isInteger(raw.group_index) ? Number(raw.group_index) : undefined,
    photo_indices: Array.isArray(raw.photo_indices) ? raw.photo_indices.map(Number).filter(Number.isInteger) : undefined,
    position_label: typeof raw.position_label === 'string' ? raw.position_label : undefined,
    distillery: String(raw.distillery || '').trim(),
    distillery_en: typeof raw.distillery_en === 'string' ? raw.distillery_en : undefined,
    bottler: String(raw.bottler || 'Unknown').trim(),
    distillery_city: typeof raw.distillery_city === 'string' ? raw.distillery_city : undefined,
    distillery_lat: raw.distillery_lat == null ? null : Number(raw.distillery_lat),
    distillery_lng: raw.distillery_lng == null ? null : Number(raw.distillery_lng),
    country_code: normalizeCountryCode(String(raw.country_code || 'OTHER')),
    region: String(raw.region || 'Unknown').trim(),
    whisky_type: String(raw.whisky_type || 'Unknown').trim(),
    age_statement: age !== null && Number.isFinite(age) && age > 0 && age <= 90 ? Math.round(age) : null,
    cask_type: String(raw.cask_type || '').trim(),
    cask_number: typeof raw.cask_number === 'string' ? raw.cask_number : undefined,
    abv: abv !== null && Number.isFinite(abv) && abv >= 20 && abv <= 85 ? Math.round(abv * 10) / 10 : null,
    ppm: ppm !== null && Number.isFinite(ppm) && ppm >= 0 && ppm <= 400 ? Math.round(ppm * 10) / 10 : null,
    style_tags: normalizeStyleTags(list(raw.style_tags)),
    serving_style: typeof raw.serving_style === 'string' ? raw.serving_style : undefined,
    food_pairing: list(raw.food_pairing),
    distillery_story: typeof raw.distillery_story === 'string' ? raw.distillery_story : undefined,
    flavor_scores: {
      peat: score('peat', DEFAULT_SCORES.peat),
      sherry: score('sherry', DEFAULT_SCORES.sherry),
      oak: score('oak', DEFAULT_SCORES.oak),
      floral: score('floral', DEFAULT_SCORES.floral),
      spice: score('spice', DEFAULT_SCORES.spice),
      body: score('body', DEFAULT_SCORES.body),
    },
    flavor_tags: list(raw.flavor_tags),
    flavor_tags_en: list(raw.flavor_tags_en),
    nose_notes: typeof raw.nose_notes === 'string' ? raw.nose_notes : undefined,
    palate_notes: typeof raw.palate_notes === 'string' ? raw.palate_notes : undefined,
    finish_notes: typeof raw.finish_notes === 'string' ? raw.finish_notes : undefined,
    tasting_notes: typeof raw.tasting_notes === 'string' ? raw.tasting_notes : undefined,
    tasting_notes_en: typeof raw.tasting_notes_en === 'string' ? raw.tasting_notes_en : undefined,
  };
}

interface Props {
  userId: string;
  lang: Lang;
  onSaveWhisky: SaveWhisky;
  onClose: () => void;
  onBack: () => void;
}

export default function WhiskyBatchScanWorkspace({ userId, lang, onSaveWhisky, onClose, onBack }: Props) {
  const isZh = lang === 'zh';
  const [entries, setEntries] = useState<BottleEntry[]>([]);
  const [draftReady, setDraftReady] = useState(false);
  const [restoringDraft, setRestoringDraft] = useState(false);
  const [loadingPhotos, setLoadingPhotos] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [quota, setQuota] = useState<{ limit: number; used: number; remaining: number; resetAt: string } | null>(null);
  const [showGeminiRescue, setShowGeminiRescue] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const frontInput = useRef<HTMLInputElement>(null);
  const backInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (quota?.remaining === 0) setShowGeminiRescue(true);
  }, [quota?.remaining]);

  useEffect(() => {
    let active = true;
    setRestoringDraft(true);
    void loadWhiskyBatchDraft(userId).then(async draft => {
      if (!active || !draft.length) return;
      const restored = await Promise.all(draft.filter(entry => entry.status !== 'saved').map(async entry => {
        const frontDataUrl = await blobToDataUrl(entry.frontBlob);
        const front: CompressedImage = { blob: entry.frontBlob, dataUrl: frontDataUrl, base64: frontDataUrl.split(',')[1] || '', mimeType: entry.frontBlob.type || 'image/jpeg', storageExt: entry.frontBlob.type === 'image/webp' ? 'webp' : 'jpg', width: 0, height: 0 };
        let back: CompressedImage | undefined;
        if (entry.backBlob) {
          const backDataUrl = await blobToDataUrl(entry.backBlob);
          back = { blob: entry.backBlob, dataUrl: backDataUrl, base64: backDataUrl.split(',')[1] || '', mimeType: entry.backBlob.type || 'image/jpeg', storageExt: entry.backBlob.type === 'image/webp' ? 'webp' : 'jpg', width: 0, height: 0 };
        }
        return { id: entry.id, front, frontName: entry.frontName, back, backName: entry.backName, drankAt: entry.drankAt, dateSource: entry.dateSource, drankLat: entry.drankLat, drankLng: entry.drankLng, status: entry.status, selected: entry.selected, result: entry.result, error: entry.error, uploadedPhotos: entry.uploadedPhotos, uploadedPaths: entry.uploadedPaths } as BottleEntry;
      }));
      if (!active) return;
      setEntries(restored);
      if (restored.length) setNotice('已從本機草稿恢復 ' + restored.length + ' 支未入庫酒款；照片與辨識結果均已保留。');
    }).catch(() => { if (active) setNotice('本機草稿暫時無法讀取，仍可正常新增照片與辨識。'); }).finally(() => {
      if (active) { setDraftReady(true); setRestoringDraft(false); }
    });
    return () => { active = false; };
  }, [userId]);

  useEffect(() => {
    if (!draftReady) return;
    const draft: WhiskyBatchDraftEntry[] = entries.filter(entry => entry.status !== 'saved').map(entry => ({
      id: entry.id, frontBlob: entry.front.blob, frontName: entry.frontName, backBlob: entry.back?.blob, backName: entry.backName,
      drankAt: entry.drankAt, dateSource: entry.dateSource, drankLat: entry.drankLat, drankLng: entry.drankLng,
      status: entry.status === 'scanning' ? 'ready' : entry.status, selected: entry.selected, result: entry.result, error: entry.error, uploadedPhotos: entry.uploadedPhotos, uploadedPaths: entry.uploadedPaths,
    }));
    void saveWhiskyBatchDraft(userId, draft).catch(() => setNotice('本機草稿儲存失敗；請先不要關閉此工作台，以免未入庫資料遺失。'));
  }, [entries, userId, draftReady]);
  const pendingEntries = useMemo(() => entries.filter(entry => entry.status !== 'saved'), [entries]);
  const [photoFiles, setPhotoFiles] = useState<File[]>([]);
  useEffect(() => {
    setPhotoFiles(pendingEntries.flatMap((entry, index) => [
      new File([entry.front.blob], `whiskylog-bottle-${index + 1}-front.jpg`, { type: entry.front.mimeType }),
      ...(entry.back ? [new File([entry.back.blob], `whiskylog-bottle-${index + 1}-back.jpg`, { type: entry.back.mimeType })] : []),
    ]));
  }, [pendingEntries]);

  const prompt = useMemo(() => {
    let photoIndex = 1;
    const mapping = pendingEntries.map((entry, index) => {
      const front = photoIndex++;
      const back = entry.back ? photoIndex++ : null;
      return `酒款組別 ${index}（group_index=${index}）：正標為照片 ${front}${back ? `，背標為照片 ${back}` : ''}。photo_indices 請使用從 1 開始的照片編號。`;
    });
    return `你是一位嚴謹的威士忌酒標資料典藏專家。請依照每組照片的對應關係，辨識每一支不同的威士忌。

【最重要的輸出規則】
1. 最終只能輸出一個合法 JSON 物件，不得輸出 Markdown 程式碼框、前言、解釋或結語。最外層格式必須是：{"items":[{...}]}。
2. 所有 JSON 欄位名稱必須使用下方指定的英文 snake_case，不可翻譯欄位名稱。
3. 酒款名稱、酒廠名稱、品飲筆記、風味標籤等文字內容必須提供繁體中文與英文雙語欄位；英文欄位不得只用中文音譯代替。
4. 只記錄照片或可靠可確認的事實。不可猜測、補完或杜撰；文字未知填 "Unknown"，數值未知填 null。
5. 請仔細辨識標籤上的原文拼字、年份、酒精濃度、桶號及批次資訊。看不清楚就填未知，不要推測。

【照片與酒款配對】
${mapping.join('\n')}
- 每個 group_index 只代表一支實體酒瓶，必須從 0 開始並與上方一致。
- 同一支酒的背標只用來補充正標資訊，絕不可將背標當成另一支酒。
- 不可跨組混用酒標文字、酒精濃度、桶號或其他資訊。
- 每組只回傳一筆 item，並填入該酒款實際使用的 photo_indices（從 1 開始）。

【辨識規則】
- 忠實讀取酒款名稱、蒸餾廠、裝瓶商、國家、產區、威士忌類型、年份、桶型／桶號、ABV、PPM。
- bottler 只有在能確認為酒廠官方裝瓶時才填 "OB"；獨立裝瓶請填標籤上的裝瓶商名稱；無法確認填 "Unknown"。
- 不可因為蘇格蘭酒就自行推定 Highland、Single Malt 或年份。
- country_code 僅能使用 SCOTLAND、JAPAN、TAIWAN、USA、IRELAND、INDIA、CANADA、OTHER。
- 蘇格蘭 region 僅能使用 Islay、Speyside、Highland、Campbeltown、Lowland、Islands；無法確認填 "Unknown"。其他國家請填可確認的正式產區名稱，否則填 "Unknown"。
- age_statement 必須是年份整數；無年份或無法確認填 null。abv、ppm 必須是數字；無法從標籤確認填 null。
- cask_type、cask_number 僅填標籤明確資訊；不可用常見酒款資料猜桶型。
- flavor_scores 六個面向各為 1.0 至 5.0，允許一位小數；若照片無法判斷，可依可確認的酒款風格保守評估，不可假裝是標籤上的客觀數據。

【雙語內容要求】
- bottle_name：繁體中文酒款名稱；bottle_en：正式英文酒款名稱。
- distillery：繁體中文酒廠名稱；distillery_en：正式英文酒廠名稱。
- nose_notes、palate_notes、finish_notes、tasting_notes、distillery_story、serving_style、food_pairing、flavor_tags：繁體中文。
- tasting_notes_en、flavor_tags_en：自然且準確的英文。
- 若無法確認正式中文譯名，可使用常見譯名；沒有可靠譯名時，保留英文原名，不要創造中文品牌名。
- style_tags 使用標準英文標籤：[Highball, Cask Strength, Single Cask, Non-Chill Filtered, Natural Colour, Peated, Sherry Bomb, Independent Bottler, Mizunara Oak, Wine Cask, Port Finish, Floor Malting, Small Batch]。只選有根據的標籤，不要為了填滿而亂加。
- flavor_scores 欄位固定為 peat（泥煤煙燻）、sherry（雪莉果乾）、oak（橡木香草）、floral（花果香氣）、spice（辛香料）、body（酒體厚度），數值 1.0–5.0。

【JSON 欄位】
bottle_name, bottle_en, group_index, photo_indices, position_label, distillery, distillery_en, bottler, distillery_city, country_code, region, whisky_type, age_statement, cask_type, cask_number, abv, ppm, style_tags, serving_style, food_pairing, distillery_story, flavor_scores, flavor_tags, flavor_tags_en, nose_notes, palate_notes, finish_notes, tasting_notes, tasting_notes_en。`;
  }, [pendingEntries]);

  const refreshQuota = async () => {
    try {
      const response = await fetch('/api/scan/quota', { cache: 'no-store', credentials: 'include' });
      if (!response.ok) return;
      const data = await response.json();
      setQuota(data.daily || data);
    } catch {
      // Quota display is informational; server-side reservation remains authoritative.
    }
  };

  useEffect(() => { void refreshQuota(); }, []);

  const addFrontPhotos = async (files: FileList | null) => {
    if (!files?.length) return;
    const remaining = 5 - entries.length;
    if (remaining <= 0) { setError('每批最多選擇 5 支威士忌。'); return; }
    const selected = Array.from(files).slice(0, remaining);
    setLoadingPhotos(true);
    setError('');
    try {
      const prepared = await Promise.all(selected.map(async (file) => {
        const [front, exif] = await Promise.all([compressWhiskyImage(file, { maxDim: 1280, quality: 0.72 }), extractPhotoExif(file)]);
        return {
          id: crypto.randomUUID(), front, frontName: file.name,
          drankAt: exif.takenAtIso || new Date().toISOString(),
          dateSource: (exif.takenAtIso ? 'exif' : 'manual') as BottleEntry['dateSource'],
          drankLat: exif.lat, drankLng: exif.lng,
          status: 'ready' as const, selected: true,
        };
      }));
      setEntries(current => [...current, ...prepared]);
      setNotice(`已加入 ${prepared.length} 支酒的正標照片。`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '照片處理失敗，請重新選取。');
    } finally {
      setLoadingPhotos(false);
      if (frontInput.current) frontInput.current.value = '';
    }
  };

  const addBackPhotos = async (files: FileList | null) => {
    if (!files?.length) return;
    if (!entries.length) { setError('請先加入正標照片。'); return; }
    if (files.length > entries.length) { setError('背標照片數量不可多於正標，請依正標順序選取。'); return; }
    setLoadingPhotos(true);
    setError('');
    try {
      const prepared = await Promise.all(Array.from(files).map(async (file) => ({
        image: await compressWhiskyImage(file, { maxDim: 1280, quality: 0.72 }),
        name: file.name,
      })));
      setEntries(current => current.map((entry, index) => index < prepared.length
        ? { ...entry, back: prepared[index].image, backName: prepared[index].name, status: entry.status === 'success' ? 'ready' : entry.status, result: undefined, error: undefined }
        : entry));
      setNotice('背標已依照正標選取順序配對：第 1 張背標對應第 1 支酒。');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '背標處理失敗。');
    } finally {
      setLoadingPhotos(false);
      if (backInput.current) backInput.current.value = '';
    }
  };

  const removeEntry = (id: string) => setEntries(current => current.filter(entry => entry.id !== id));
  const removeBack = (id: string) => setEntries(current => current.map(entry => entry.id === id
    ? { ...entry, back: undefined, backName: undefined, status: entry.status === 'success' ? 'ready' : entry.status, result: undefined, error: undefined }
    : entry));

  const runScan = async () => {
    if (!entries.length || scanning || loadingPhotos) return;
    const targets = entries.filter(entry => entry.status !== 'saved');
    if (!targets.length) return;
    setScanning(true);
    setError('');
    setNotice('');
    setEntries(current => current.map(entry => entry.status === 'saved' ? entry : ({ ...entry, status: 'scanning', error: undefined })));
    try {
      // Hash each bottle's front/back pair. Cache failures are non-fatal and fall back to Gemini.
      const fingerprints = await Promise.all(targets.map(entry => hashWhiskyBottle(entry.front.blob, entry.back?.blob)));
      const resolved = new Map<number, WhiskyScanItem>();
      const misses: Array<{ entry: BottleEntry; targetIndex: number }> = [];
      for (let i = 0; i < targets.length; i += 1) {
        const cached = await getCachedWhiskyScan(fingerprints[i]).catch(() => null);
        if (cached) resolved.set(i, cached);
        else misses.push({ entry: targets[i], targetIndex: i });
      }

      if (misses.length) {
        const images: Array<{ mimeType: string; data: string }> = [];
        const batchGroups: Array<{ groupIndex: number; frontIndex: number; backIndex?: number | null }> = [];
        misses.forEach(({ entry }) => {
          const frontIndex = images.length;
          images.push({ mimeType: entry.front.mimeType, data: entry.front.base64 });
          let backIndex: number | null = null;
          if (entry.back) {
            backIndex = images.length;
            images.push({ mimeType: entry.back.mimeType, data: entry.back.base64 });
          }
          batchGroups.push({ groupIndex: batchGroups.length, frontIndex, backIndex });
        });
        const totalEncodedBytes = images.reduce((sum, image) => sum + image.data.length, 0);
        if (totalEncodedBytes > 3_800_000) throw new Error('這批照片壓縮後仍超過 WhiskyLog 單次請求安全容量（約 4.5MB）。請減少照片數量或分成兩批辨識；也可使用外部 Gemini 救援。');
        const response = await fetch('/api/scan', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ images, batchGroups }),
        });
        const data = await response.json();
        if (response.status === 429) {
          await refreshQuota();
          throw new Error(data.message || '已達今日 AI 辨識上限。可使用下方 Gemini 外部救援。');
        }
        if (!response.ok) throw new Error(data.message || data.error || 'AI 批次辨識失敗。');
        const rawItems = Array.isArray(data.items) ? data.items as Record<string, unknown>[] : [];
        const returned = new Map<number, WhiskyScanItem>();
        rawItems.forEach(raw => {
          const item = normalizeRescueItem(raw);
          if (typeof item.group_index === 'number' && item.group_index >= 0 && item.group_index < misses.length) returned.set(item.group_index, item);
        });
        if (returned.size !== misses.length) {
          throw new Error('AI 回傳的瓶身配對不完整，為避免酒款資料錯置，沒有套用任何結果。請使用外部 Gemini 救援或重新辨識。');
        }
        for (let i = 0; i < misses.length; i += 1) {
          const item = returned.get(i)!;
          const targetIndex = misses[i].targetIndex;
          resolved.set(targetIndex, item);
          await setCachedWhiskyScan(fingerprints[targetIndex], item).catch(() => undefined);
        }
        await refreshQuota();
      }

      if (resolved.size !== targets.length) throw new Error('部分酒款尚未取得辨識結果，請重新辨識未完成項目。');
      setEntries(current => {
        let targetIndex = 0;
        return current.map(entry => {
          if (entry.status === 'saved') return entry;
          const result = resolved.get(targetIndex++);
          return { ...entry, status: 'success', result, error: undefined };
        });
      });
      const cacheCount = targets.length - misses.length;
      setNotice(cacheCount
        ? `完成 ${targets.length} 支威士忌辨識（沿用 ${cacheCount} 筆本機快取，新增 API 請求只處理 ${misses.length} 支）。請逐支確認後再入庫。`
        : `完成 ${targets.length} 支威士忌辨識（本次只計 1 次 API 請求）。請逐支確認後再入庫。`);
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'AI 批次辨識失敗。';
      setEntries(current => current.map(entry => entry.status === 'scanning' ? { ...entry, status: 'failed', error: message } : entry));
      setError(message);
      await refreshQuota();
    } finally {
      setScanning(false);
    }
  };

  const applyRescue = async (source: string) => {
    const parsed = parseGeminiJson(source);
    const rawItems = Array.isArray(parsed.items) ? parsed.items as Record<string, unknown>[] : [parsed];
    const mapped = new Map<number, WhiskyScanItem>();
    rawItems.forEach(raw => {
      const item = normalizeRescueItem(raw);
      if (typeof item.group_index === 'number') mapped.set(item.group_index, item);
    });
    if (mapped.size !== pendingEntries.length) throw new Error('Gemini JSON 必須包含每支待辨識酒款的 group_index（從 0 開始），且每組都要有辨識結果。');
    setEntries(current => {
      let targetIndex = 0;
      return current.map(entry => entry.status === 'saved' ? entry : ({ ...entry, status: 'success', result: mapped.get(targetIndex++), error: undefined }));
    });
    setError('');
    setNotice('外部 Gemini 批次結果已填入。這個流程不會消耗 WhiskyLog API 額度；請逐支確認後再入庫。');
  };

  const saveSelected = async () => {
    const targets = entries.filter(entry => entry.selected && entry.status === 'success' && entry.result);
    if (!targets.length || saving) return;
    setSaving(true);
    setError('');
    let saved = 0;
    const failures: string[] = [];
    try {
      for (const entry of targets) {
        const item = entry.result!;
        let uploadedPhotos = [...(entry.uploadedPhotos || [])];
        let uploadedPaths = [...(entry.uploadedPaths || [])];
        try {
          // Reuse already-uploaded files after a database save failure. This prevents
          // every retry from generating another pair of Storage objects.
          if (!uploadedPhotos.length) {
            const frontUpload = await uploadWhiskyPhoto(userId, entry.front, 'front');
            uploadedPhotos.push(frontUpload.url);
            if (frontUpload.path) uploadedPaths.push(frontUpload.path);
            if (entry.back) {
              const backUpload = await uploadWhiskyPhoto(userId, entry.back, 'back');
              uploadedPhotos.push(backUpload.url);
              if (backUpload.path) uploadedPaths.push(backUpload.path);
            }
            setEntries(current => current.map(candidate => candidate.id === entry.id
              ? { ...candidate, uploadedPhotos, uploadedPaths }
              : candidate));
          }

          await onSaveWhisky({
            user_id: userId,
            bottle_name: item.bottle_name,
            bottle_en: item.bottle_en,
            distillery: item.distillery || 'Unknown Distillery',
            distillery_en: item.distillery_en,
            bottler: item.bottler || 'Unknown',
            distillery_city: item.distillery_city,
            distillery_lat: item.distillery_lat ?? null,
            distillery_lng: item.distillery_lng ?? null,
            country_code: item.country_code,
            region: item.region || 'Unknown',
            whisky_type: item.whisky_type || 'Unknown',
            age_statement: item.age_statement,
            cask_type: item.cask_type || '',
            cask_number: item.cask_number,
            abv: item.abv,
            ppm: item.ppm ?? null,
            style_tags: item.style_tags || [],
            serving_style: item.serving_style,
            food_pairing: item.food_pairing || [],
            distillery_story: item.distillery_story,
            fav: false,
            flavor_scores: item.flavor_scores || DEFAULT_SCORES,
            flavor_tags: item.flavor_tags || [],
            flavor_tags_en: item.flavor_tags_en || [],
            nose_notes: item.nose_notes,
            palate_notes: item.palate_notes,
            finish_notes: item.finish_notes,
            note: item.tasting_notes || '',
            tasting_notes_en: item.tasting_notes_en,
            photos: uploadedPhotos,
            photo_paths: uploadedPaths,
            drank_at: entry.drankAt,
            drank_location: undefined,
            drank_lat: entry.drankLat,
            drank_lng: entry.drankLng,
            date_source: entry.dateSource,
            visibility: 'private',
            is_public: false,
            allow_comments: true,
            public_nickname: '',
            public_city: '',
            public_blurb: '',
            approx_lat: null,
            approx_lng: null,
            ai_raw_data: item as unknown as Record<string, unknown>,
          }, entry.id);
          setEntries(current => current.map(candidate => candidate.id === entry.id
            ? { ...candidate, status: 'saved', uploadedPhotos: undefined, uploadedPaths: undefined, error: undefined }
            : candidate));
          saved += 1;
        } catch (reason) {
          const message = reason instanceof Error ? reason.message : '儲存失敗';
          // If Storage upload itself failed, remove only the partial uploads from this
          // attempt. If the database call failed, retain uploaded paths for safe retry.
          const uploadWasIncomplete = uploadedPhotos.length < (entry.back ? 2 : 1);
          if (uploadWasIncomplete && uploadedPaths.length) {
            try {
              await deleteWhiskyPhotos(uploadedPaths);
              uploadedPhotos = [];
              uploadedPaths = [];
            } catch {
              failures.push(`${entry.frontName}：${message}（部分照片清理失敗，請檢查 Storage）`);
            }
          }
          setEntries(current => current.map(candidate => candidate.id === entry.id
            ? { ...candidate, status: 'success', uploadedPhotos, uploadedPaths, error: message }
            : candidate));
          failures.push(`${entry.frontName}：${message}`);
        }
      }
      if (saved === targets.length) {
        setNotice(`已成功將 ${saved} 支威士忌收入圖鑑。`);
        window.setTimeout(onClose, 650);
      } else if (saved > 0) {
        setNotice(`本次成功入庫 ${saved}/${targets.length} 支；失敗項目已保留辨識結果與已上傳照片，可安全重試。`);
      }
      if (failures.length) setError(failures.join('；'));
    } finally {
      setSaving(false);
    }
  };

  const eligibleCount = entries.filter(entry => entry.status === 'success' && entry.result && entry.selected).length;
  const rescuePrompt = prompt;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="font-serif text-base font-bold text-ink">{isZh ? '批次瓶標辨識工作台' : 'Batch Bottle Scan'}</h3>
          <p className="mt-1 text-[10px] text-ash">{isZh ? '最多 5 支酒、10 張正背標；每批內建辨識只發送 1 次 Gemini API 請求。' : 'Up to 5 bottles / 10 front and back photos per batch; one Gemini API request per batch.'}</p>
        </div>
        {quota && <div className="shrink-0 rounded-xl border border-line bg-white px-3 py-2 text-right">
          <div className="text-[10px] text-ash">今日額度</div>
          <div className="text-sm font-bold tabular-nums text-ink">{quota.remaining}/{quota.limit}</div>
        </div>}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <input ref={frontInput} type="file" accept="image/*" multiple className="hidden" onChange={event => void addFrontPhotos(event.target.files)} />
        <input ref={backInput} type="file" accept="image/*" multiple className="hidden" onChange={event => void addBackPhotos(event.target.files)} />
        <button type="button" onClick={() => frontInput.current?.click()} disabled={loadingPhotos || !draftReady || entries.length >= 5} className="min-h-11 rounded-xl border border-dashed border-amberBrand/50 bg-amberBrand/5 px-2 text-xs font-semibold text-amberBrand disabled:opacity-40">
          <Upload className="mr-1 inline h-4 w-4" />選擇正標照片（最多 5 張）
        </button>
        <button type="button" onClick={() => backInput.current?.click()} disabled={loadingPhotos || !draftReady || entries.length === 0 || entries.every(entry => entry.back)} className="min-h-11 rounded-xl border border-dashed border-line bg-white px-2 text-xs font-semibold text-ink disabled:opacity-40">
          <Plus className="mr-1 inline h-4 w-4" />依序加入背標照片
        </button>
      </div>

      {(restoringDraft || !draftReady) && <div className="flex items-center gap-2 text-xs text-ash"><Loader2 className="h-4 w-4 animate-spin" />正在恢復本機批次草稿…</div>}

      {loadingPhotos && <div className="flex items-center gap-2 text-xs text-ash"><Loader2 className="h-4 w-4 animate-spin" />正在壓縮及讀取照片…</div>}

      {entries.length > 0 && <div className="space-y-2">
        {entries.map((entry, index) => (
          <article key={entry.id} className="rounded-2xl border border-line bg-white p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-caskDeep text-[10px] font-bold text-white">{index + 1}</span>
                <span className="truncate text-xs font-semibold text-ink">{entry.result?.bottle_name || entry.frontName}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className={`text-[10px] font-semibold ${entry.status === 'saved' ? 'text-emerald-700' : entry.status === 'failed' ? 'text-red-600' : 'text-ash'}`}>{entry.status === 'saved' ? '已入庫' : entry.status === 'success' ? '辨識完成' : entry.status === 'failed' ? '辨識失敗' : entry.status === 'scanning' ? '辨識中' : '待辨識'}</span>
                <button type="button" onClick={() => removeEntry(entry.id)} disabled={entry.status === 'saved' || scanning || saving} aria-label="移除此酒款" className="rounded-full p-1 text-ash hover:text-red-600 disabled:opacity-30"><Trash2 className="h-4 w-4" /></button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div><img src={entry.front.dataUrl} alt="Front label" className="aspect-[4/3] w-full rounded-xl bg-canvas object-cover" /><p className="mt-1 truncate text-[9px] text-ash">正標 · {entry.frontName}</p></div>
              <div className="relative">
                {entry.back ? <><img src={entry.back.dataUrl} alt="Back label" className="aspect-[4/3] w-full rounded-xl bg-canvas object-cover" /><p className="mt-1 truncate text-[9px] text-ash">背標 · {entry.backName}</p><button type="button" onClick={() => removeBack(entry.id)} disabled={scanning || entry.status === 'saved'} className="absolute right-1 top-1 rounded-full bg-white/90 p-1 text-ash disabled:opacity-30"><Trash2 className="h-3 w-3" /></button></>
                  : <div className="flex aspect-[4/3] items-center justify-center rounded-xl border border-dashed border-line bg-canvas text-[10px] text-ash">未提供背標</div>}
              </div>
            </div>
            {entry.result && <div className="rounded-xl bg-canvas p-3 space-y-1">
              <div className="text-sm font-bold text-ink">{entry.result.bottle_name}</div>
              <div className="text-[11px] text-ash">{entry.result.distillery} · {entry.result.region} · {entry.result.bottler}</div>
              <div className="flex flex-wrap gap-1 text-[10px] text-ash">
                {entry.result.age_statement != null && <span className="rounded-full bg-white px-2 py-1">{entry.result.age_statement} 年</span>}
                {entry.result.abv != null && <span className="rounded-full bg-white px-2 py-1">{entry.result.abv}% ABV</span>}
                {entry.result.cask_type && <span className="rounded-full bg-white px-2 py-1">{entry.result.cask_type}</span>}
              </div>
              {entry.result.flavor_tags?.length > 0 && <p className="text-[10px] text-ash">{entry.result.flavor_tags.join(' · ')}</p>}
            </div>}
            {entry.error && <p className="text-[10px] text-red-600">{entry.error}</p>}
            {entry.status === 'success' && <label className="flex items-center gap-2 text-[11px] font-semibold text-ink"><input type="checkbox" checked={entry.selected} onChange={event => setEntries(current => current.map(candidate => candidate.id === entry.id ? { ...candidate, selected: event.target.checked } : candidate))} />選入本次批次入庫</label>}
          </article>
        ))}
      </div>}

      {entries.length > 0 && <button type="button" onClick={() => void runScan()} disabled={scanning || loadingPhotos || saving || !draftReady || pendingEntries.length === 0} className="w-full min-h-12 rounded-xl bg-caskDeep text-sm font-bold text-[#F8EFE4] disabled:opacity-40">
        {scanning ? <><Loader2 className="mr-2 inline h-4 w-4 animate-spin" />AI 正在辨識整批酒標…</> : <><Sparkles className="mr-2 inline h-4 w-4" />開始批次 AI 辨識（1 次請求）</>}
      </button>}

      {entries.some(entry => entry.status === 'success') && <button type="button" onClick={() => void saveSelected()} disabled={!eligibleCount || saving || scanning} className="w-full min-h-12 rounded-xl bg-amberBrand text-sm font-bold text-white disabled:opacity-40">
        {saving ? <><Loader2 className="mr-2 inline h-4 w-4 animate-spin" />逐支儲存中…</> : <><Check className="mr-2 inline h-4 w-4" />將選取的 {eligibleCount} 支酒收入圖鑑</>}
      </button>}

      {notice && <p role="status" className="rounded-xl bg-emerald-50 px-3 py-2 text-[11px] text-emerald-800">{notice}</p>}
      {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-[11px] text-red-700">{error}</p>}

      {pendingEntries.length > 0 && (
        <section className="overflow-hidden rounded-xl border border-[#D7C7B6]">
          <button type="button" onClick={() => setShowGeminiRescue(value => !value)} aria-expanded={showGeminiRescue} className="flex w-full items-center justify-between px-3 py-3 text-left text-xs font-semibold text-[#6D503A]">
            <span>Gemini 外部救援（不扣本站額度）</span><ChevronDown className={`h-4 w-4 transition-transform ${showGeminiRescue ? 'rotate-180' : ''}`} />
          </button>
          {showGeminiRescue && <div className="border-t border-[#D7C7B6] p-2"><GeminiRescuePanel files={photoFiles} prompt={rescuePrompt} disabled={scanning || saving || loadingPhotos} onParsed={applyRescue} /></div>}
        </section>
      )}

      <button type="button" onClick={onBack} disabled={scanning || saving} className="w-full min-h-10 rounded-xl border border-line bg-white text-xs font-semibold text-ash disabled:opacity-40">返回單瓶紀錄</button>
    </div>
  );
}
