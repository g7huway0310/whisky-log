import { createClient } from '@/lib/supabase/client';

type SupabaseBrowserClient = ReturnType<typeof createClient>;

type ErrorLike = {
  message?: unknown;
  error?: unknown;
  code?: unknown;
  status?: unknown;
  statusCode?: unknown;
  details?: unknown;
  hint?: unknown;
  stage?: unknown;
};

export class WhiskySaveError extends Error {
  readonly stage: string;
  readonly status?: number;
  readonly code?: string;
  readonly details?: string;
  readonly hint?: string;

  constructor(stage: string, message: string, status?: number, code?: string, details?: string, hint?: string) {
    super(message);
    this.name = 'WhiskySaveError';
    this.stage = stage;
    this.status = status;
    this.code = code;
    this.details = details;
    this.hint = hint;
  }
}

function asErrorLike(error: unknown): ErrorLike {
  return error && typeof error === 'object' ? (error as ErrorLike) : {};
}

function numericStatus(value: unknown): number | undefined {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

/** Refresh an expired/near-expiry browser session before Storage or database writes. */
export async function ensureWhiskySession(
  supabase: SupabaseBrowserClient,
  stage: string
): Promise<void> {
  const current = await supabase.auth.getSession();
  if (current.error) {
    throw new WhiskySaveError(stage, current.error.message, current.error.status, current.error.code);
  }

  const session = current.data.session;
  if (session && (!session.expires_at || session.expires_at * 1000 > Date.now() + 60_000)) {
    return;
  }

  const refreshed = await supabase.auth.refreshSession();
  if (refreshed.error || !refreshed.data.session) {
    throw new WhiskySaveError(
      stage,
      refreshed.error?.message || 'Supabase Session 不存在或已失效。',
      refreshed.error?.status ?? 401,
      refreshed.error?.code
    );
  }
}

/** Keep the original backend diagnostics visible instead of collapsing them to a generic save error. */
export function formatWhiskySaveError(error: unknown, stage: string): string {
  const value = asErrorLike(error);
  const code = typeof value.code === 'string' ? value.code : '';
  const status = numericStatus(value.status ?? value.statusCode) ?? (code === '42501' ? 403 : code === 'PGRST301' ? 401 : ['23505', '23503'].includes(code) ? 409 : ['23502', '22P02'].includes(code) ? 400 : undefined);
  const resolvedStage = typeof value.stage === 'string' ? value.stage : stage;
  const message =
    typeof value.message === 'string'
      ? value.message
      : typeof value.error === 'string'
        ? value.error
        : error instanceof Error
          ? error.message
          : String(error ?? 'Unknown error');
  const details = typeof value.details === 'string' ? value.details : '';
  const hint = typeof value.hint === 'string' ? value.hint : '';
  const authOrRlsFailure =
    status === 401 ||
    code === '42501' ||
    /row.level security|permission denied|jwt expired|invalid jwt|not authenticated/i.test(message);

  const prefix = authOrRlsFailure
    ? '登入已過期，請重新登入。若重新登入後仍失敗，請檢查 Supabase RLS 權限。'
    : '儲存失敗。';
  const diagnostics = [
    `階段：${resolvedStage}`,
    status ? `HTTP：${status}` : '',
    code ? `Code：${code}` : '',
    `訊息：${message}`,
    details ? `Details：${details}` : '',
    hint ? `Hint：${hint}` : '',
  ].filter(Boolean);

  return `${prefix}\n${diagnostics.join('\n')}`;
}
