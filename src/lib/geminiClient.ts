export interface GeminiResponseJson {
  error?: { message?: string; code?: number; status?: string };
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    totalTokenCount?: number;
  };
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
    groundingMetadata?: {
      groundingChunks?: Array<{
        web?: { uri?: string; title?: string };
      }>;
    };
  }>;
}

export const FAST_MODEL_POOL = [
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
  'gemini-2.0-flash',
];

export const SMART_MODEL_POOL = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.0-flash',
];

export function extractFirstJsonObject(text: string): Record<string, unknown> | null {
  const cleaned = text.replace(/```json\s*/gi, '').replace(/```/g, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function stripThinkingConfig(payload: Record<string, unknown>): Record<string, unknown> {
  const gen = payload.generationConfig;
  if (!gen || typeof gen !== 'object') return payload;
  const copy = { ...(gen as Record<string, unknown>) };
  delete copy.thinkingConfig;
  return { ...payload, generationConfig: copy };
}

export async function callGeminiWithFallback(
  models: string[],
  apiKey: string,
  payload: Record<string, unknown>,
  options: { perAttemptTimeoutMs?: number } = {}
): Promise<{ ok: boolean; status: number; json: GeminiResponseJson; usedModel: string }> {
  const uniqueModels = Array.from(new Set(models.filter(Boolean)));
  const perAttemptTimeoutMs = options.perAttemptTimeoutMs ?? 12000;

  let lastRes: { ok: boolean; status: number; json: GeminiResponseJson; usedModel: string } = {
    ok: false,
    status: 503,
    json: { error: { message: 'AI 模型目前忙碌中，請稍後再試。' } },
    usedModel: uniqueModels[0] || FAST_MODEL_POOL[0],
  };

  for (const model of uniqueModels) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent`;

    let currentPayload = payload;

    for (let compatTry = 0; compatTry < 2; compatTry++) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), perAttemptTimeoutMs);

      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          signal: controller.signal,
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify(currentPayload),
        });
        const json = (await res.json().catch(() => ({}))) as GeminiResponseJson;
        lastRes = { ok: res.ok, status: res.status, json, usedModel: model };

        if (res.ok) return lastRes;

        const errMsg = String(json.error?.message || '').toLowerCase();
        if (
          res.status === 400 &&
          compatTry === 0 &&
          (errMsg.includes('thinking') || errMsg.includes('unknown name'))
        ) {
          currentPayload = stripThinkingConfig(currentPayload);
          continue;
        }
        break;
      } catch (err) {
        const isAbort = err instanceof Error && err.name === 'AbortError';
        lastRes = {
          ok: false,
          status: isAbort ? 504 : 503,
          json: { error: { message: isAbort ? 'Model attempt timed out' : 'Upstream fetch error' } },
          usedModel: model,
        };
        break;
      } finally {
        clearTimeout(timeoutId);
      }
    }
  }

  return lastRes;
}
