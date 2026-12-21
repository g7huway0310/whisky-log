import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getAuthClaimsUser } from '@/lib/supabase/authClaims';
import { assertSameOrigin } from '@/lib/security';
import {
  callGeminiWithFallback,
  extractFirstJsonObject,
  FAST_MODEL_POOL,
} from '@/lib/geminiClient';
import { normalizeCountryCode } from '@/lib/whiskyRegions';
import { normalizeStyleTags } from '@/lib/whiskyTags';
import type { WhiskyFlavorScores, WhiskyScanItem } from '@/types/whisky';
import { logWhiskyGeminiUsage, reserveWhiskyAiAttempt } from '@/lib/whiskyAiUsage';

export const maxDuration = 60;

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']);
const MAX_BASE64_LENGTH = 2 * 1024 * 1024; // Per-photo cap; total remains below Vercel's default 4.5MB body limit

function clampScore(v: unknown, fallback = 3.0): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.min(5, Math.max(1, n)) * 10) / 10;
}

function parseNullableNumber(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function normalizeScanItem(raw: Record<string, unknown>): WhiskyScanItem {
  const rawScores = (raw.flavor_scores && typeof raw.flavor_scores === 'object'
    ? raw.flavor_scores
    : {}) as Record<string, unknown>;

  const flavor_scores: WhiskyFlavorScores = {
    peat: clampScore(rawScores.peat, 2.0),
    sherry: clampScore(rawScores.sherry, 3.0),
    oak: clampScore(rawScores.oak, 3.5),
    floral: clampScore(rawScores.floral, 3.0),
    spice: clampScore(rawScores.spice, 3.0),
    body: clampScore(rawScores.body, 3.5),
  };

  const ageRaw = parseNullableNumber(raw.age_statement);
  const abvRaw = parseNullableNumber(raw.abv);
  const ppmRaw = parseNullableNumber(raw.ppm);
  const latRaw = parseNullableNumber(raw.distillery_lat);
  const lngRaw = parseNullableNumber(raw.distillery_lng);

  const bottleName = String(raw.bottle_name || raw.bottle_en || '未命名威士忌').trim();
  const bottleEn = String(raw.bottle_en || bottleName).trim();
  const caskType = String(raw.cask_type || '').trim();
  const distilleryStory = String(raw.distillery_story || '').trim();

  return {
    bottle_name: bottleName,
    bottle_en: bottleEn,
    position_label: raw.position_label ? String(raw.position_label).trim() : undefined,
    distillery: String(raw.distillery || '').trim() || 'Unknown Distillery',
    distillery_en: raw.distillery_en ? String(raw.distillery_en).trim() : undefined,
    bottler: String(raw.bottler || 'Unknown').trim() || 'Unknown',
    distillery_city: raw.distillery_city ? String(raw.distillery_city).trim() : undefined,
    distillery_lat: latRaw,
    distillery_lng: lngRaw,
    country_code: normalizeCountryCode(String(raw.country_code || '')),
    region: String(raw.region || '').trim() || 'Unknown',
    whisky_type: String(raw.whisky_type || 'Unknown').trim() || 'Unknown',
    age_statement: ageRaw !== null && ageRaw > 0 && ageRaw <= 90 ? Math.round(ageRaw) : null,
    cask_type: caskType,
    cask_number: raw.cask_number ? String(raw.cask_number).trim() : undefined,
    abv: abvRaw !== null && abvRaw >= 20 && abvRaw <= 85 ? Math.round(abvRaw * 10) / 10 : null,
    ppm: ppmRaw !== null && ppmRaw >= 0 && ppmRaw <= 400 ? Math.round(ppmRaw * 10) / 10 : null,
    style_tags: normalizeStyleTags(raw.style_tags),
    serving_style: raw.serving_style ? String(raw.serving_style).trim() : undefined,
    food_pairing: Array.isArray(raw.food_pairing)
      ? raw.food_pairing.map((s) => String(s).trim()).filter(Boolean).slice(0, 6)
      : [],
    distillery_story: distilleryStory || undefined,
    flavor_scores,
    flavor_tags: Array.isArray(raw.flavor_tags)
      ? raw.flavor_tags.map((s) => String(s).trim()).filter(Boolean).slice(0, 6)
      : [],
    flavor_tags_en: Array.isArray(raw.flavor_tags_en)
      ? raw.flavor_tags_en.map((s) => String(s).trim()).filter(Boolean).slice(0, 6)
      : [],
    nose_notes: raw.nose_notes ? String(raw.nose_notes).trim() : undefined,
    palate_notes: raw.palate_notes ? String(raw.palate_notes).trim() : undefined,
    finish_notes: raw.finish_notes ? String(raw.finish_notes).trim() : undefined,
    tasting_notes: raw.tasting_notes ? String(raw.tasting_notes).trim() : undefined,
    tasting_notes_en: raw.tasting_notes_en ? String(raw.tasting_notes_en).trim() : undefined,
    needs_web_enrich: !caskType || abvRaw === null || !distilleryStory,
    group_index: Number.isInteger(raw.group_index) ? Number(raw.group_index) : undefined,
    photo_indices: Array.isArray(raw.photo_indices) ? raw.photo_indices.map(Number).filter(Number.isInteger) : undefined,
  };
}

export async function POST(request: Request) {
  const originError = assertSameOrigin(request);
  if (originError) return originError;

  const hasSupabaseEnv = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
  let userId: string | null = null;
  let supabase: Awaited<ReturnType<typeof createClient>> | null = null;

  if (hasSupabaseEnv) {
    supabase = await createClient();
    const user = await getAuthClaimsUser(supabase);
    if (!user) {
      return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
    }
    userId = user.id;
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      { error: 'GEMINI_API_KEY_MISSING', message: '尚未設定 GEMINI_API_KEY，無法執行 AI 瓶標辨識。' },
      { status: 503 }
    );
  }

  let body: { images?: Array<{ mimeType?: string; data?: string }>; batchGroups?: Array<{ groupIndex: number; frontIndex: number; backIndex?: number | null }> };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'INVALID_JSON' }, { status: 400 });
  }

  const rawImages = Array.isArray(body.images) ? body.images : [];
  if (rawImages.length > 10) return NextResponse.json({ error: 'BATCH_IMAGE_LIMIT', message: '每批最多 10 張照片（最多 5 支酒，每支正標＋背標）。' }, { status: 413 });
  if (Array.isArray(body.batchGroups) && body.batchGroups.length > 5) return NextResponse.json({ error: 'BATCH_GROUP_LIMIT' }, { status: 400 });
  const batchGroups = Array.isArray(body.batchGroups) ? body.batchGroups : null;
  if (!rawImages.length) {
    return NextResponse.json({ error: 'NO_IMAGES' }, { status: 400 });
  }

  const parts: Array<Record<string, unknown>> = [];
  let totalBase64Length = 0;
  for (const img of rawImages) {
    const mimeType = String(img?.mimeType || 'image/jpeg').toLowerCase();
    const data = String(img?.data || '');
    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      return NextResponse.json({ error: 'UNSUPPORTED_MIME_TYPE' }, { status: 400 });
    }
    totalBase64Length += data.length;
    if (!data || data.length > MAX_BASE64_LENGTH || totalBase64Length > 3_800_000) {
      return NextResponse.json({ error: 'IMAGE_TOO_LARGE' }, { status: 413 });
    }
    parts.push({ text: `PHOTO ${parts.filter((part) => 'inlineData' in part).length + 1}` });
    parts.push({ inlineData: { mimeType, data } });
  }

  if (batchGroups) {
    const usedPhotoIndexes = new Set<number>();
    let valid = batchGroups.length > 0;
    batchGroups.forEach((group, index) => {
      const frontValid = Number.isInteger(group.frontIndex) && group.frontIndex >= 0 && group.frontIndex < rawImages.length;
      const backValid = group.backIndex == null || (Number.isInteger(group.backIndex) && group.backIndex >= 0 && group.backIndex < rawImages.length && group.backIndex !== group.frontIndex);
      if (group.groupIndex !== index || !frontValid || !backValid) valid = false;
      if (frontValid) usedPhotoIndexes.add(group.frontIndex);
      if (group.backIndex != null && backValid) usedPhotoIndexes.add(group.backIndex);
    });
    // Every uploaded photo must belong to exactly one declared bottle group.
    if (!valid || usedPhotoIndexes.size !== rawImages.length) {
      return NextResponse.json({ error: 'INVALID_BATCH_GROUPS' }, { status: 400 });
    }
  }

  if (supabase && userId) {
    const reservation = await reserveWhiskyAiAttempt(supabase);
    if (reservation.error) {
      return NextResponse.json({ error: 'DAILY_QUOTA_UNAVAILABLE', message: '本站內建 AI 額度服務暫時無法連線，為避免超額使用，本次不會呼叫本站 AI。你仍可直接使用下方「Gemini 外部救援」繼續辨識，不消耗 WhiskyLog 每日 API 額度。' }, { status: 503 });
    }
    if (!reservation.allowed) {
      return NextResponse.json({
        error: 'DAILY_AI_LIMIT_REACHED',
        message: `已達今日內建 AI 辨識上限（${reservation.limit} 次）。可改用「Gemini 外部救援（0 WhiskyLog API 額度）」繼續辨識，或於明日 UTC 00:00 後再試。`,
        code: 'DAILY_AI_LIMIT_REACHED',
        limit: reservation.limit,
        used: reservation.used,
        remaining: 0,
        fallback: 'gemini-rescue',
      }, { status: 429 });
    }
  }

  const batchInstruction = batchGroups
    ? `\n\n【批次照片配對（重要）】本次共有 ${batchGroups.length} 組不同威士忌酒款。每一組代表一支酒瓶。每組只能回傳一筆辨識結果，group_index 必須使用從 0 開始的組別編號。不可合併不同酒瓶，也不可將同一瓶酒的背標當成另一支酒。\n${batchGroups.map((group) => `第 ${group.groupIndex + 1} 組：正標為照片 ${group.frontIndex + 1}${group.backIndex == null ? '' : `，背標為照片 ${group.backIndex + 1}`}。這支酒只能使用上述照片辨識。`).join('\n')}\n每筆結果的 photo_indices 必須填入該酒款實際使用的照片編號（從 1 開始）。`
    : '';

  const prompt = `你是一位嚴謹、專業的威士忌酒標資料典藏專家與威士忌品飲顧問。

【任務】
請自動判斷使用者上傳照片中包含幾支不同威士忌。若只有一支酒且照片包含正標與背標，請合併資訊只回傳一筆；若單張照片有多支酒，或一次上傳多張不同酒款照片，請逐支辨識並回傳多筆 items。多張照片可能是同一瓶酒的不同角度／正背標，也可能是不同酒款，請依照片內容判斷配對，不可將同一瓶重複建立，也不可跨酒瓶混用資訊。每筆結果都要填 position_label 與 photo_indices（照片編號從 1 開始）。最多辨識 5 支不同酒款。
${batchInstruction}

【最重要的輸出格式】
1. 最終只能回傳符合指定 JSON Schema 的有效 JSON，不得輸出 Markdown 程式碼框、前言、解釋或結語。
2. 所有 JSON 欄位名稱必須維持英文 snake_case，不可翻譯或更名。
3. 主要文字內容必須提供繁體中文；指定的 *_en 欄位必須提供自然、正確的英文。不可只提供單一語言。
4. 僅能填入照片可辨識或有可靠根據的資料，不可臆測或杜撰。未知數值填 null；未知文字填空字串或 "Unknown"。

【辨識規則】
1. 最多辨識 5 支不同酒款。單張照片有多支酒時依由左至右排序；多張照片若屬於同一支酒則合併，若屬不同酒款則分開回傳。每筆 item 的 photo_indices 必須列出該酒款使用的所有照片編號，position_label 說明酒瓶在照片中的位置或照片識別方式。
2. 背標只能補充對應酒瓶的 ABV、裝瓶商／進口商文字、桶號／批次、容量、年份及法規資訊。不同酒瓶之間絕不可混用文字或數據。
3. 忠實抄錄酒標事實。沒有照片或可靠資料支持時，不可自行補上年份、ABV、桶型／桶號、裝瓶商、蒸餾廠、國家或產區。未知數值填 null；未知文字填空字串或 "Unknown"。
4. bottle_name、distillery、tasting_notes、nose_notes、palate_notes、finish_notes、distillery_story、flavor_tags、food_pairing 必須使用準確自然的繁體中文。風味標籤提供 4–6 個具體詞彙，例如「煙燻泥煤」、「烏梅雪莉」、「海鹽太妃糖」；餐酒搭配提供 2–3 項。
5. bottle_en、distillery_en、flavor_tags_en、tasting_notes_en 必須提供正式或自然準確的英文。品牌及酒廠英文名稱優先忠實保留酒標拼字，不可只用中文音譯。
6. country_code 只能是以下其中一個：SCOTLAND、JAPAN、TAIWAN、USA、IRELAND、INDIA、CANADA、OTHER。
7. 若 country_code 為 SCOTLAND，region 只能是 Islay、Speyside、Highland、Campbeltown、Lowland、Islands；無法確認時填 "Unknown"。不可只因為是蘇格蘭威士忌就猜測產區。
8. bottler：只有能確認為酒廠官方裝瓶時才填 "OB"；獨立裝瓶請填酒標上的裝瓶商名稱；無法確認時填 "Unknown"。
9. age_statement 必須是年份整數（例如 16）；NAS 或無法驗證時填 null。ABV 與 PPM 只有在照片明確可見或有可靠依據時才填數字，否則填 null。
10. style_tags 僅能從以下標準英文標籤中選擇符合事實的項目：["Highball", "Cask Strength", "Single Cask", "Non-Chill Filtered", "Natural Colour", "Peated", "Sherry Bomb", "Independent Bottler", "Mizunara Oak", "Wine Cask", "Port Finish", "Floor Malting", "Small Batch"]。只有有根據時才能加入。若此酒款風味適合 Highball（例如清爽日系單一麥芽、煙燻海岸風格、平衡調和威士忌或清爽波本／裸麥），可加入 "Highball"。
11. flavor_scores 六個面向皆以 1.0–5.0 評分，保留一位小數，代表風味輪廓的合理評估，不得假裝是酒標上的客觀數據：
   - peat：泥煤煙燻
   - sherry：雪莉果乾
   - oak：橡木香草
   - floral：花果蜜甜
   - spice：辛香穀物
   - body：酒體厚度

【語言與資料品質】
- 繁體中文是主要顯示語言，英文欄位供國際酒款識別、搜尋及分享使用。
- 正式品牌、酒廠、裝瓶商名稱應保留原文；只有存在可靠常見譯名時才使用中文譯名。
- 不可為了填滿欄位而猜測。寧可回傳 "Unknown" 或 null，也不要產生看似完整但錯誤的酒款資料。`;

  parts.push({ text: prompt });

  const responseSchema = {
    type: 'OBJECT',
    properties: {
      items: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            bottle_name: { type: 'STRING' },
            bottle_en: { type: 'STRING' },
            position_label: { type: 'STRING', nullable: true },
            group_index: { type: 'INTEGER', nullable: true },
            photo_indices: { type: 'ARRAY', items: { type: 'INTEGER' } },
            distillery: { type: 'STRING' },
            distillery_en: { type: 'STRING', nullable: true },
            bottler: { type: 'STRING' },
            distillery_city: { type: 'STRING', nullable: true },
            distillery_lat: { type: 'NUMBER', nullable: true },
            distillery_lng: { type: 'NUMBER', nullable: true },
            country_code: { type: 'STRING' },
            region: { type: 'STRING' },
            whisky_type: { type: 'STRING' },
            age_statement: { type: 'NUMBER', nullable: true },
            cask_type: { type: 'STRING' },
            cask_number: { type: 'STRING', nullable: true },
            abv: { type: 'NUMBER', nullable: true },
            ppm: { type: 'NUMBER', nullable: true },
            style_tags: { type: 'ARRAY', items: { type: 'STRING' } },
            serving_style: { type: 'STRING', nullable: true },
            food_pairing: { type: 'ARRAY', items: { type: 'STRING' } },
            distillery_story: { type: 'STRING', nullable: true },
            flavor_scores: {
              type: 'OBJECT',
              properties: {
                peat: { type: 'NUMBER' },
                sherry: { type: 'NUMBER' },
                oak: { type: 'NUMBER' },
                floral: { type: 'NUMBER' },
                spice: { type: 'NUMBER' },
                body: { type: 'NUMBER' },
              },
              required: ['peat', 'sherry', 'oak', 'floral', 'spice', 'body'],
            },
            flavor_tags: { type: 'ARRAY', items: { type: 'STRING' } },
            flavor_tags_en: { type: 'ARRAY', items: { type: 'STRING' } },
            nose_notes: { type: 'STRING', nullable: true },
            palate_notes: { type: 'STRING', nullable: true },
            finish_notes: { type: 'STRING', nullable: true },
            tasting_notes: { type: 'STRING', nullable: true },
            tasting_notes_en: { type: 'STRING', nullable: true },
          },
          required: batchGroups
              ? ['bottle_name', 'bottle_en', 'distillery', 'country_code', 'region', 'flavor_scores', 'group_index', 'photo_indices']
              : ['bottle_name', 'bottle_en', 'distillery', 'country_code', 'region', 'flavor_scores', 'position_label', 'photo_indices'],
        },
      },
    },
    required: ['items'],
  };

  const payload = {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      temperature: 0.2,
      responseMimeType: 'application/json',
      responseSchema,
      thinkingConfig: { thinkingLevel: 'minimal' },
    },
  };

  const res = await callGeminiWithFallback(FAST_MODEL_POOL, apiKey, payload, {
    perAttemptTimeoutMs: 8500,
  });

  if (supabase && userId) {
    const usage = res.json.usageMetadata;
    const { error: usageError } = await supabase.from('whisky_ai_usage_logs').insert({
      user_id: userId, route: '/api/scan', model: res.usedModel,
      prompt_tokens: usage?.promptTokenCount ?? 0,
      candidates_tokens: usage?.candidatesTokenCount ?? 0,
      total_tokens: usage?.totalTokenCount ?? 0,
    });
    if (usageError) console.error('[api/scan] Failed to persist AI usage:', usageError.message);
  }

  if (!res.ok) {
    return NextResponse.json(
      { error: 'GEMINI_ERROR', message: res.json.error?.message || 'AI 辨識失敗，請稍後再試。' },
      { status: res.status >= 400 ? res.status : 502 }
    );
  }

  const rawText = res.json.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
  const parsed = extractFirstJsonObject(rawText);
  const rawItems = Array.isArray(parsed?.items) ? (parsed.items as Record<string, unknown>[]) : [];

  if (!rawItems.length) {
    return NextResponse.json(
      { error: 'UNRECOGNIZED_BOTTLE', message: '未能辨識出威士忌酒標，請調整光線或距離後重試。' },
      { status: 422 }
    );
  }

  const items = rawItems.slice(0, 5).map(normalizeScanItem);

  if (supabase && userId) await logWhiskyGeminiUsage(supabase, { userId, route: '/api/scan', model: res.usedModel, response: res.json });

  return NextResponse.json({
    items,
    model: res.usedModel,
  });
}
