import type { createClient } from '@/lib/supabase/server';
import type { GeminiResponseJson } from '@/lib/geminiClient';

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

export const DEFAULT_DAILY_WHISKY_AI_LIMIT = 30;
export const WHISKYLOG_ADMIN_EMAIL = 'g7huway0310@gmail.com';

export function isWhiskyLogAdmin(email?: string | null): boolean {
  const expected = (process.env.WHISKYLOG_ADMIN_EMAIL || WHISKYLOG_ADMIN_EMAIL).trim().toLowerCase();
  return String(email || '').trim().toLowerCase() === expected;
}

export function getDailyWhiskyAiLimit(): number {
  const configured = Number(process.env.WHISKYLOG_DAILY_AI_LIMIT);
  return Math.max(1, Math.min(30, Number.isFinite(configured) && configured > 0 ? Math.floor(configured) : DEFAULT_DAILY_WHISKY_AI_LIMIT));
}

export async function reserveWhiskyAiAttempt(
  supabase: SupabaseServerClient
): Promise<{ allowed: boolean; limit: number; used: number; error?: boolean }> {
  const limit = getDailyWhiskyAiLimit();
  const { data, error } = await supabase.rpc('reserve_whisky_ai_daily_attempt', { p_limit: limit });
  const reservation = (Array.isArray(data) ? data[0] : data) as { allowed?: boolean; used?: number } | null;
  if (error || !reservation) {
    console.error('[whisky-ai-usage] Daily quota reservation failed:', error?.message || 'empty reservation');
    return { allowed: false, limit, used: 0, error: true };
  }
  return {
    allowed: reservation.allowed === true,
    limit,
    used: Math.max(0, Number(reservation.used) || 0),
  };
}

export async function getWhiskyAiUsageSummary(supabase: SupabaseServerClient, userId: string) {
  const limit = getDailyWhiskyAiLimit();
  const today = new Date().toISOString().slice(0, 10);
  const [daily, logs] = await Promise.all([
    supabase.from('whisky_ai_daily_usage').select('used_count, usage_date').eq('user_id', userId).eq('usage_date', today).maybeSingle(),
    supabase.from('whisky_ai_usage_logs')
      .select('route, model, prompt_tokens, candidates_tokens, total_tokens, created_at')
      .eq('user_id', userId)
      .gte('created_at', new Date(Date.now() - 30 * 86400000).toISOString())
      .order('created_at', { ascending: false })
      .limit(5000),
  ]);
  if (daily.error || logs.error) throw new Error('無法讀取 AI 使用紀錄。');
  const rows = logs.data || [];
  const monthStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1));
  const monthRows = rows.filter((row) => new Date(row.created_at) >= monthStart);
  const sum = (key: 'prompt_tokens' | 'candidates_tokens' | 'total_tokens') =>
    monthRows.reduce((total, row) => total + Number(row[key] || 0), 0);
  const used = Math.max(Number(daily.data?.used_count || 0), 0);
  return {
    daily: { limit, used, remaining: Math.max(0, limit - used), resetAt: new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate() + 1)).toISOString() },
    summary: {
      monthRequests: monthRows.length,
      monthPromptTokens: sum('prompt_tokens'),
      monthOutputTokens: sum('candidates_tokens'),
      monthTotalTokens: sum('total_tokens'),
      last30DaysRequests: rows.length,
    },
    logs: rows,
  };
}

export async function logWhiskyGeminiUsage(
  supabase: SupabaseServerClient,
  input: { userId: string; route: string; model: string; response: GeminiResponseJson }
): Promise<void> {
  const usage = input.response.usageMetadata;
  const { error } = await supabase.from('whisky_ai_usage_logs').insert({
    user_id: input.userId,
    route: input.route,
    model: input.model,
    prompt_tokens: Math.max(0, Number(usage?.promptTokenCount) || 0),
    candidates_tokens: Math.max(0, Number(usage?.candidatesTokenCount) || 0),
    total_tokens: Math.max(0, Number(usage?.totalTokenCount) || 0),
  });
  if (error) console.error('[whisky-ai-usage] Failed to persist usage:', error.message);
}
