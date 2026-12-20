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
    ? `\n\nBATCH PHOTO MAPPING (IMPORTANT): There are ${batchGroups.length} separate whisky bottles. Each group below is one bottle. Return exactly one item per clearly identifiable group, and set group_index to the zero-based group number. Do not merge separate groups. Do not treat a back label as another bottle.\n${batchGroups.map((group) => `Group ${group.groupIndex}: front label is PHOTO ${group.frontIndex + 1}${group.backIndex == null ? '' : `, back label is PHOTO ${group.backIndex + 1}`}. Use only these photos for this bottle.`).join('\n')}\nFor every item set photo_indices to the 1-based photo numbers used for that bottle.`
    : '';

  const prompt = `You are a master whisky sommelier and spirits archivist.
Analyze the uploaded whisky photos. When this is not a mapped batch, image 1 is the primary/front label or flight photo; image 2, when present, is the back label or supplemental detail of the SAME bottle(s), not another bottle.
${batchInstruction}\nReturn ONLY valid JSON matching the schema.

Rules:
1. Detect up to 5 clearly visible foreground bottles in the primary image only. Sort multiple bottles left-to-right and fill position_label. Never create a duplicate item merely because the same bottle appears in the back-label image.
2. Use the back-label image only to supplement the corresponding bottle's ABV, bottling/importer text, cask/batch number, volume, age and legal details. Do not mix text between different bottles.
3. Transcribe label facts faithfully. Do NOT invent age, ABV, cask type/number, bottler, distillery, country or region when unsupported. Use null for unknown numeric values and an empty string or "Unknown" for unknown text.
4. Provide accurate Traditional Chinese (繁體中文) bottle_name, distillery, tasting_notes, nose_notes, palate_notes, finish_notes, distillery_story, flavor_tags (4-6 vivid whisky terms like "煙燻泥煤", "烏梅雪莉", "海鹽太妃糖"), and food_pairing (2-3 pairings).
5. Also provide authentic English bottle_en, distillery_en, flavor_tags_en, and tasting_notes_en.
6. country_code MUST be one of: SCOTLAND, JAPAN, TAIWAN, USA, IRELAND, INDIA, CANADA, OTHER.
7. For Scotland, region MUST be one of: Islay, Speyside, Highland, Campbeltown, Lowland, Islands; use "Unknown" if not determinable.
8. bottler: use "OB" only when official bottling is supported; use the printed Independent Bottler name when applicable; otherwise use "Unknown".
9. age_statement: integer years (e.g. 16), or null if NAS or not verifiable. ABV and PPM must be numeric only when explicitly visible or reliably known; otherwise null.
10. style_tags: pick matching canonical English tags from ["Highball", "Cask Strength", "Single Cask", "Non-Chill Filtered", "Natural Colour", "Peated", "Sherry Bomb", "Independent Bottler", "Mizunara Oak", "Wine Cask", "Port Finish", "Floor Malting", "Small Batch"]. Include "Highball" whenever this whisky shines as a Highball (e.g. crisp Japanese malts, smoky coastal malts, balanced blends, or refreshing bourbon/rye).
11. flavor_scores: rate 1.0 to 5.0 (one decimal place) across all 6 axes:
   - peat (煙燻泥煤)
   - sherry (雪莉果乾)
   - oak (橡木香草)
   - floral (花果蜜甜)
   - spice (辛香穀物)
   - body (酒體厚度)`;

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
              : ['bottle_name', 'bottle_en', 'distillery', 'country_code', 'region', 'flavor_scores'],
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
