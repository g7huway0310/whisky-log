import { createClient } from '@/lib/supabase/server';
import { getAuthClaimsUser } from '@/lib/supabase/authClaims';
import { WHISKY_SELECT_COLUMNS } from '@/lib/whiskyFields';
import { DEMO_WHISKIES } from '@/lib/demoWhiskies';
import { AuthView } from '@/components/AuthView';
import { WhiskyLibraryApp } from '@/components/WhiskyLibraryApp';
import type { WhiskyRecord } from '@/types/whisky';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const hasSupabaseEnv = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );

  // Instant Interactive Demo Mode when Supabase env vars aren't configured yet
  if (!hasSupabaseEnv) {
    return (
      <WhiskyLibraryApp
        mode="demo"
        userId="demo"
        initialWhiskies={DEMO_WHISKIES}
      />
    );
  }

  const supabase = await createClient();
  const user = await getAuthClaimsUser(supabase);

  if (!user) {
    return <AuthView />;
  }

  const { data } = await supabase
    .from('whiskies')
    .select(WHISKY_SELECT_COLUMNS)
    .order('drank_at', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(200);

  const initialWhiskies = Array.isArray(data) ? (data as unknown as WhiskyRecord[]) : [];

  return (
    <WhiskyLibraryApp
      mode="cloud"
      userId={user.id}
      userEmail={user.email}
      initialWhiskies={initialWhiskies}
    />
  );
}
