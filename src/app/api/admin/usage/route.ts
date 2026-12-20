import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getAuthClaimsUser } from '@/lib/supabase/authClaims';
import { getWhiskyAiUsageSummary, isWhiskyLogAdmin } from '@/lib/whiskyAiUsage';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const supabase = await createClient();
    const user = await getAuthClaimsUser(supabase);
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (!isWhiskyLogAdmin(user.email)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    const usage = await getWhiskyAiUsageSummary(supabase, user.id);
    return NextResponse.json({ ...usage, adminEmail: user.email }, {
      headers: { 'Cache-Control': 'no-store, max-age=0' },
    });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : '無法讀取 AI 使用紀錄。' }, { status: 503 });
  }
}
