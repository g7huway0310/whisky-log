export interface GeminiResponseJson {
  error?: { message?: string; code?: number; status?: string };
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    thoughtsTokenCount?: number;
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
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
];

export const SMART_MODEL_POOL = [
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
];

export function extractFirstJsonObject(text: string): Record<string, unknown> | null {
  const cleaned = text.replace(/```json\\s*/gi, '').replace(/```/g, '').trim();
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

export interface FallbackCallOptions {
  perAttemptTimeoutMs?: number;
  signal?: AbortSignal;
}

function isFailoverable(status: number, message: string): boolean {
  const normalized = message.toLowerCase();
  return (
    status === 404 ||
    status === 408 ||
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    normalized.includes('high demand') ||
    normalized.includes('overloaded') ||
    normalized.includes('temporarily unavailable') ||
    normalized.includes('no longer available') ||
    normalized.includes('model is not found') ||
    normalized.includes('model not found') ||
    normalized.includes('quota')
  );
}

/**
 * Uses short, bounded attempts and immediately fails over for retired/unavailable
 * models, rate limits and transient upstream errors. The API key stays server-side.
 */
export async function callGeminiWithFallback(
  models: string[],
  apiKey: string,
  payload: Record<string, unknown>,
  options: FallbackCallOptions = {}
): Promise<{ ok: boolean; status: number; json: GeminiResponseJson; usedModel: string }> {
  const uniqueModels = Array.from(new Set(models.filter(Boolean)));
  const perAttemptTimeoutMs = options.perAttemptTimeoutMs ?? 8500;

  let lastRes: { ok: boolean; status: number; json: GeminiResponseJson; usedModel: string } = {
    ok: false,
    status: 503,
    json: { error: { message: 'Google AI 目前忙碌中，請稍後再試。' } },
    usedModel: uniqueModels[0] || FAST_MODEL_POOL[0],
  };

  for (const model of uniqueModels) {
    if (options.signal?.aborted) break;

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    let currentPayload = payload;

    for (let compatTry = 0; compatTry < 2; compatTry++) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), perAttemptTimeoutMs);
      const onOuterAbort = () => controller.abort();
      options.signal?.addEventListener('abort', onOuterAbort, { once: true });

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

        const errorMessage = String(json.error?.message || '');
        const normalizedError = errorMessage.toLowerCase();
        if (
          res.status === 400 &&
          compatTry === 0 &&
          (normalizedError.includes('thinking') || normalizedError.includes('unknown name'))
        ) {
          currentPayload = stripThinkingConfig(currentPayload);
          continue;
        }

        if (isFailoverable(res.status, errorMessage)) {
          console.warn(`[gemini] ${model} unavailable (${res.status}); trying the next model.`);
          break;
        }

        // Invalid request/schema/auth errors are not repaired by changing models.
        return lastRes;
      } catch (err) {
        const abortedByCaller = options.signal?.aborted;
        const timedOut = controller.signal.aborted && !abortedByCaller;
        lastRes = {
          ok: false,
          status: abortedByCaller ? 499 : timedOut ? 504 : 503,
          json: {
            error: {
              message: abortedByCaller
                ? 'AI 辨識已取消。'
                : timedOut
                  ? 'AI 回應逾時，正在切換備援模型。'
                  : '連線 Google AI 失敗，正在切換備援模型。',
            },
          },
          usedModel: model,
        };
        if (abortedByCaller) return lastRes;
        console.warn(`[gemini] ${model} ${timedOut ? 'timed out' : 'network error'}; trying the next model.`, err);
        break;
      } finally {
        clearTimeout(timeoutId);
        options.signal?.removeEventListener('abort', onOuterAbort);
      }
    }
  }

  return lastRes;
}
