import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getAuthClaimsUser } from '@/lib/supabase/authClaims';
import { assertSameOrigin } from '@/lib/security';
import {
  callGeminiWithFallback,
  extractFirstJsonObject,
  SMART_MODEL_POOL,
} from '@/lib/geminiClient';
import type { BarMenuRecommendation, WhiskyFlavorScores } from '@/types/whisky';
import { logWhiskyGeminiUsage, reserveWhiskyAiAttempt } from '@/lib/whiskyAiUsage';

export const maxDuration = 60;

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']);
const MAX_BASE64_LENGTH = 8 * 1024 * 1024;

interface TasteProfilePayload {
  scores?: Partial<WhiskyFlavorScores>;
  topRegions?: string[];
  topCasks?: string[];
  loggedBottles?: string[];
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
      { error: 'GEMINI_API_KEY_MISSING', message: '尚未設定 GEMINI_API_KEY，無法分析酒吧酒單。' },
      { status: 503 }
    );
  }

  let body: {
    image?: { mimeType?: string; data?: string };
    tasteProfile?: TasteProfilePayload;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'INVALID_JSON' }, { status: 400 });
  }

  const mimeType = String(body.image?.mimeType || 'image/jpeg').toLowerCase();
  const data = String(body.image?.data || '');
  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    return NextResponse.json({ error: 'UNSUPPORTED_MIME_TYPE' }, { status: 400 });
  }
  if (!data || data.length > MAX_BASE64_LENGTH) {
    return NextResponse.json({ error: 'IMAGE_TOO_LARGE' }, { status: 413 });
  }

  const profile = body.tasteProfile || {};
  const loggedList = (profile.loggedBottles || []).slice(0, 60);

  const prompt = `You are a private whisky bar sommelier recommending drams from the photographed whisky bar menu.

User's personal whisky palate profile (1.0 - 5.0):
${JSON.stringify(profile.scores || { peat: 3, sherry: 3.5, oak: 3.5, floral: 3, spice: 3, body: 3.5 })}
Preferred regions: ${(profile.topRegions || []).join(', ') || 'Balanced'}
Preferred casks: ${(profile.topCasks || []).join(', ') || 'Sherry / Bourbon'}
Already logged bottles by user: ${loggedList.join(' | ') || 'None'}

Task:
1. Read the whisky bottles listed on the bar menu image.
2. Pick up to 6 best-matching whiskies for this user's palate, sorted by match_score descending (1 to 100).
3. Mark already_logged = true if a bottle matches one of the user's already logged bottles.
4. Keep price as shown on menu (or null if absent).
5. Write concise, persuasive reason_zh (Traditional Chinese) and reason_en (English) referencing cask, region, and the user's palate preference.`;

  const responseSchema = {
    type: 'OBJECT',
    properties: {
      recommendations: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            bottle_name: { type: 'STRING' },
            bottle_en: { type: 'STRING', nullable: true },
            distillery: { type: 'STRING', nullable: true },
            region: { type: 'STRING', nullable: true },
            price: { type: 'STRING', nullable: true },
            match_score: { type: 'NUMBER' },
            already_logged: { type: 'BOOLEAN' },
            reason_zh: { type: 'STRING' },
            reason_en: { type: 'STRING' },
          },
          required: ['bottle_name', 'match_score', 'reason_zh', 'reason_en'],
        },
      },
    },
    required: ['recommendations'],
  };

  const payload = {
    contents: [
      {
        role: 'user',
        parts: [{ inlineData: { mimeType, data } }, { text: prompt }],
      },
    ],
    generationConfig: {
      temperature: 0.3,
      responseMimeType: 'application/json',
      responseSchema,
      thinkingConfig: { thinkingLevel: 'minimal' },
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

  if (supabase && userId) await logWhiskyGeminiUsage(supabase, { userId, route: '/api/scan-menu', model: res.usedModel, response: res.json });

  if (!res.ok) {
    return NextResponse.json(
      { error: 'GEMINI_ERROR', message: res.json.error?.message || '酒單分析失敗，請稍後再試。' },
      { status: res.status >= 400 ? res.status : 502 }
    );
  }

  const rawText = res.json.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
  const parsed = extractFirstJsonObject(rawText);
  const rawRecs = Array.isArray(parsed?.recommendations)
    ? (parsed.recommendations as Record<string, unknown>[])
    : [];

  const recommendations: BarMenuRecommendation[] = rawRecs
    .slice(0, 6)
    .map((r) => ({
      bottle_name: String(r.bottle_name || '').trim() || 'Unknown Whisky',
      bottle_en: r.bottle_en ? String(r.bottle_en).trim() : null,
      distillery: r.distillery ? String(r.distillery).trim() : null,
      region: r.region ? String(r.region).trim() : null,
      price: r.price ? String(r.price).trim() : null,
      match_score: Math.min(100, Math.max(1, Math.round(Number(r.match_score) || 80))),
      already_logged: Boolean(r.already_logged),
      reason_zh: String(r.reason_zh || '').trim(),
      reason_en: String(r.reason_en || '').trim(),
    }))
    .sort((a, b) => b.match_score - a.match_score);

  return NextResponse.json({
    recommendations,
    model: res.usedModel,
  });
}
