import { after, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getAuthClaimsUser } from '@/lib/supabase/authClaims';
import { assertSameOrigin } from '@/lib/security';
import {
  callGeminiWithFallback,
  extractFirstJsonObject,
  SMART_MODEL_POOL,
} from '@/lib/geminiClient';
import { normalizeCountryCode } from '@/lib/whiskyRegions';
import { normalizeStyleTags } from '@/lib/whiskyTags';
import { logWhiskyGeminiUsage, reserveWhiskyAiAttempt } from '@/lib/whiskyAiUsage';

export const maxDuration = 60;

function makeCacheKey(distillery: string, bottleName: string): string {
  return `${distillery}::${bottleName}`
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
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

  let body: {
    bottle_name?: string;
    bottle_en?: string;
    distillery?: string;
    region?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'INVALID_JSON' }, { status: 400 });
  }

  const bottleName = String(body.bottle_en || body.bottle_name || '').trim();
  const distillery = String(body.distillery || '').trim();
  if (!bottleName) {
    return NextResponse.json({ error: 'MISSING_BOTTLE_NAME' }, { status: 400 });
  }

  const cacheKey = makeCacheKey(distillery, bottleName);

  // 1. Check shared catalog cache if Supabase is configured
  if (supabase && userId) {
    const { data: cached } = await supabase
      .from('whisky_catalog_cache')
      .select('specs, grounding_sources')
      .eq('cache_key', cacheKey)
      .maybeSingle();

    if (cached?.specs && typeof cached.specs === 'object') {
      return NextResponse.json({
        enriched: cached.specs,
        grounding_sources: Array.isArray(cached.grounding_sources) ? cached.grounding_sources : [],
        cached: true,
      });
    }
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      { error: 'GEMINI_API_KEY_MISSING', message: '尚未設定 GEMINI_API_KEY，無法聯網補查規格。' },
      { status: 503 }
    );
  }

  const prompt = `請查詢官方蒸餾廠網站及可信賴的威士忌資料庫（例如 Whiskybase、蒸餾廠官方網站、Master of Malt），補充以下威士忌的規格資料。

酒款英文名稱：${bottleName}
蒸餾廠：${distillery || 'Unknown'}
產區提示：${body.region || 'Unknown'}

【查證原則】
1. 優先採用蒸餾廠官方資料，其次才使用可信賴的專業威士忌資料庫。
2. 不可只根據酒款名稱推測年份、桶型、ABV、PPM 或裝瓶商。
3. 找不到可靠來源或來源互相矛盾時，數值填 null，文字填 "Unknown"。
4. JSON 欄位名稱及標準代碼維持英文；說明性文字使用繁體中文。
5. 最終只能回傳有效 JSON 物件，不得輸出 Markdown 程式碼框或額外說明。

【回傳 JSON 欄位與格式】
{
  "bottler": "OB 或獨立裝瓶商正式名稱；無法確認填 Unknown",
  "country_code": "SCOTLAND|JAPAN|TAIWAN|USA|IRELAND|INDIA|CANADA|OTHER",
  "region": "正式產區名稱",
  "whisky_type": "Single Malt|Blended Malt|Blended|Bourbon|Rye|Single Grain|Single Pot Still",
  "age_statement": 整數年份或 null,
  "cask_type": "具體熟成桶型（繁體中文，必要時附英文原文）",
  "abv": 數字或 null,
  "ppm": 數字或 null,
  "style_tags": ["Cask Strength", "Non-Chill Filtered" 等標準英文標籤],
  "serving_style": "繁體中文建議飲用方式",
  "food_pairing": ["繁體中文餐食搭配 2–3 項"],
  "distillery_story": "繁體中文酒廠／酒款故事，約 2 句",
  "nose_notes": "繁體中文香氣描述",
  "palate_notes": "繁體中文口感描述",
  "finish_notes": "繁體中文尾韻描述"
}`;

  const payload = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    tools: [{ google_search: {} }],
    generationConfig: {
      temperature: 0.2,
    },
  };

  if (supabase && userId) {
    const reservation = await reserveWhiskyAiAttempt(supabase);
    if (reservation.error) {
      return NextResponse.json({ error: 'DAILY_QUOTA_UNAVAILABLE', message: '本站內建 AI 額度服務暫時無法連線，為避免超額使用，本次不會呼叫本站 AI。你仍可直接使用下方「Gemini 外部救援」繼續辨識，不消耗 WhiskyLog 每日 API 額度。' }, { status: 503 });
    }
    if (!reservation.allowed) {
      return NextResponse.json({
        error: 'DAILY_AI_LIMIT_REACHED',
        message: `已達今日內建 AI 使用上限（${reservation.limit} 次）。可改用外部 Gemini 救援，或於明日 UTC 00:00 後再試。`,
        code: 'DAILY_AI_LIMIT_REACHED',
        fallback: 'gemini-rescue',
      }, { status: 429 });
    }
  }

  const res = await callGeminiWithFallback(SMART_MODEL_POOL, apiKey, payload, {
    perAttemptTimeoutMs: 8500,
  });

  if (supabase && userId) await logWhiskyGeminiUsage(supabase, { userId, route: '/api/enrich-whisky', model: res.usedModel, response: res.json });

  if (!res.ok) {
    return NextResponse.json(
      { error: 'GEMINI_ERROR', message: res.json.error?.message || '聯網補查失敗，請稍後再試。' },
      { status: res.status >= 400 ? res.status : 502 }
    );
  }

  const rawText = res.json.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
  const parsed = extractFirstJsonObject(rawText);
  if (!parsed) {
    return NextResponse.json({ error: 'PARSE_ERROR', message: '未能解析聯網規格結果。' }, { status: 422 });
  }

  const groundingChunks = res.json.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  const groundingSources = Array.from(
    new Set(
      groundingChunks
        .map((c) => c.web?.uri)
        .filter((u): u is string => typeof u === 'string' && u.startsWith('http'))
    )
  ).slice(0, 5);

  const enriched = {
    bottler: parsed.bottler ? String(parsed.bottler).trim() : undefined,
    country_code: parsed.country_code ? normalizeCountryCode(String(parsed.country_code)) : undefined,
    region: parsed.region ? String(parsed.region).trim() : undefined,
    whisky_type: parsed.whisky_type ? String(parsed.whisky_type).trim() : undefined,
    age_statement:
      parsed.age_statement !== null && parsed.age_statement !== undefined && Number.isFinite(Number(parsed.age_statement))
        ? Math.round(Number(parsed.age_statement))
        : null,
    cask_type: parsed.cask_type ? String(parsed.cask_type).trim() : undefined,
    abv:
      parsed.abv !== null && parsed.abv !== undefined && Number.isFinite(Number(parsed.abv))
        ? Math.round(Number(parsed.abv) * 10) / 10
        : null,
    ppm:
      parsed.ppm !== null && parsed.ppm !== undefined && Number.isFinite(Number(parsed.ppm))
        ? Math.round(Number(parsed.ppm) * 10) / 10
        : null,
    style_tags: Array.isArray(parsed.style_tags) ? normalizeStyleTags(parsed.style_tags) : undefined,
    serving_style: parsed.serving_style ? String(parsed.serving_style).trim() : undefined,
    food_pairing: Array.isArray(parsed.food_pairing)
      ? parsed.food_pairing.map((s) => String(s).trim()).filter(Boolean).slice(0, 5)
      : undefined,
    distillery_story: parsed.distillery_story ? String(parsed.distillery_story).trim() : undefined,
    nose_notes: parsed.nose_notes ? String(parsed.nose_notes).trim() : undefined,
    palate_notes: parsed.palate_notes ? String(parsed.palate_notes).trim() : undefined,
    finish_notes: parsed.finish_notes ? String(parsed.finish_notes).trim() : undefined,
  };

  if (supabase && userId) {
    const db = supabase;
    after(async () => {
      await db.from('whisky_catalog_cache').upsert(
        {
          cache_key: cacheKey,
          bottle_name: bottleName,
          distillery: distillery || 'Unknown',
          specs: enriched,
          grounding_sources: groundingSources,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'cache_key' }
      );
    });
  }

  return NextResponse.json({
    enriched,
    grounding_sources: groundingSources,
    cached: false,
  });
}
