import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getAuthClaimsUser } from '@/lib/supabase/authClaims';
import { getWhiskyAiUsageSummary } from '@/lib/whiskyAiUsage';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const supabase = await createClient();
    const user = await getAuthClaimsUser(supabase);
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    return NextResponse.json(await getWhiskyAiUsageSummary(supabase, user.id), {
      headers: { 'Cache-Control': 'no-store, max-age=0' },
    });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : '無法讀取 AI 額度。' }, { status: 503 });
  }
}
