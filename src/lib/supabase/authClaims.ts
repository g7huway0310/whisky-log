import type { SupabaseClient } from '@supabase/supabase-js';

export interface AuthClaimsUser {
  id: string;
  email: string;
}

export async function getAuthClaimsUser(supabase: SupabaseClient): Promise<AuthClaimsUser | null> {
  try {
    const authAny = supabase.auth as unknown as {
      getClaims?: () => Promise<{ data?: { claims?: { sub?: unknown; email?: unknown } } }>;
      getUser: () => Promise<{ data?: { user?: { id?: string; email?: string | null } | null } }>;
    };

    if (typeof authAny.getClaims === 'function') {
      const { data } = await authAny.getClaims();
      const sub = data?.claims?.sub;
      if (typeof sub === 'string' && sub) {
        return {
          id: sub,
          email: typeof data?.claims?.email === 'string' ? data.claims.email : '',
        };
      }
    }

    const { data } = await authAny.getUser();
    if (data?.user?.id) {
      return {
        id: data.user.id,
        email: data.user.email || '',
      };
    }
    return null;
  } catch {
    return null;
  }
}
