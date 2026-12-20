'use client';

import { useEffect, useState } from 'react';
import { Mail, Sparkles, CheckCircle2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { BrandLogo } from '@/components/BrandLogo';
import { useLang } from '@/components/LangProvider';

const PENDING_INVITE_KEY = 'whiskylog_pending_invite_v1';

export function AuthView() {
  const { lang, toggleLang } = useLang();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [inviteCode, setInviteCode] = useState('');

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const fromUrl = params.get('invite')?.trim().toUpperCase();
      if (fromUrl) {
        window.localStorage.setItem(PENDING_INVITE_KEY, fromUrl);
        setInviteCode(fromUrl);
      } else {
        const saved = window.localStorage.getItem(PENDING_INVITE_KEY);
        if (saved) setInviteCode(saved);
      }
    } catch {
      // Ignore storage access errors
    }
  }, []);

  const handleGoogleLogin = async () => {
    setError('');
    setLoading(true);
    try {
      const supabase = createClient();
      const { error: authErr } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
        },
      });
      if (authErr) throw authErr;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google 登入失敗');
      setLoading(false);
    }
  };

  const handleMagicLink = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = email.trim();
    if (!trimmed) return;
    setError('');
    setLoading(true);
    try {
      const supabase = createClient();
      const { error: authErr } = await supabase.auth.signInWithOtp({
        email: trimmed,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback`,
        },
      });
      if (authErr) throw authErr;
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : '發送登入信失敗');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen bg-canvas flex flex-col items-center justify-center px-5 py-12">
      <div className="w-full max-w-md bg-surface rounded-[28px] border border-line shadow-sm p-8">
        <div className="flex items-start justify-between mb-6">
          <BrandLogo size="lg" showTagline />
          <button
            type="button"
            onClick={toggleLang}
            className="text-xs font-medium px-2.5 py-1 rounded-full bg-tagBg text-ash hover:text-ink transition"
          >
            {lang === 'zh' ? 'EN' : '繁中'}
          </button>
        </div>

        <p className="text-sm text-ash leading-relaxed mb-5">
          {lang === 'zh'
            ? '拍下酒標或酒吧酒單，AI 3 秒拆解年份、用桶、PPM 與六維風味輪廓，收藏每一杯值得記住的威士忌與那晚共飲的人。'
            : 'Snap a bottle label or whisky bar menu. AI extracts age, cask, ABV, PPM, and a 6-axis flavor radar — preserving every dram and the company you shared it with.'}
        </p>

        {inviteCode && (
          <div className="mb-5 rounded-2xl bg-[#FFFBEB] border border-[#FDE68A] px-4 py-3 text-xs text-[#92400E] space-y-0.5">
            <div className="font-bold">
              🥂 {lang === 'zh' ? '你收到了一張威士忌酒友乾杯邀請函！' : 'You received a WhiskyLog Buddy Invite!'}
            </div>
            <p className="text-[11px] opacity-90">
              {lang === 'zh'
                ? `登入後會自動使用邀請碼 ${inviteCode} 加入對方的酒友圈，馬上隔空乾一杯 🥃`
                : `Sign in to auto-connect using invite code ${inviteCode} 🥃`}
            </p>
          </div>
        )}

        <button
          type="button"
          onClick={handleGoogleLogin}
          disabled={loading}
          className="w-full py-3 px-4 rounded-2xl bg-caskDeep text-[#F8EFE4] font-medium text-sm hover:opacity-95 transition flex items-center justify-center gap-2.5 disabled:opacity-60"
        >
          <Sparkles className="w-4 h-4 text-[#E6C7A3]" />
          {lang === 'zh' ? '使用 Google 帳號繼續' : 'Continue with Google'}
        </button>

        <div className="flex items-center gap-3 my-5">
          <div className="h-px flex-1 bg-line" />
          <span className="text-[11px] text-ash uppercase tracking-wider">
            {lang === 'zh' ? '或 Email 免密碼登入' : 'or Email Magic Link'}
          </span>
          <div className="h-px flex-1 bg-line" />
        </div>

        {sent ? (
          <div className="rounded-2xl bg-[#F4F0E8] border border-line p-4 text-sm text-ink flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-amberBrand shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold">
                {lang === 'zh' ? '登入連結已寄出' : 'Magic link sent'}
              </div>
              <p className="text-xs text-ash mt-1">
                {lang === 'zh'
                  ? `請前往 ${email} 信箱點擊登入連結即可進入你的威士忌圖鑑。`
                  : `Check ${email} and click the sign-in link to open your cabinet.`}
              </p>
            </div>
          </div>
        ) : (
          <form onSubmit={handleMagicLink} className="space-y-3">
            <div className="relative">
              <Mail className="w-4 h-4 text-ash absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full pl-10 pr-4 py-3 rounded-2xl bg-canvas border border-line text-sm text-ink placeholder:text-ash/70 focus:outline-none focus:border-amberBrand"
              />
            </div>
            <button
              type="submit"
              disabled={loading || !email.trim()}
              className="w-full py-3 rounded-2xl bg-tagBg hover:bg-[#E7E0D5] text-ink font-medium text-sm transition disabled:opacity-50"
            >
              {lang === 'zh' ? '寄送登入連結' : 'Send Magic Link'}
            </button>
          </form>
        )}

        {error && (
          <p className="mt-4 text-xs text-copper bg-copper/10 rounded-xl px-3 py-2">{error}</p>
        )}

        <div className="mt-7 pt-5 border-t border-line grid grid-cols-3 gap-2 text-center">
          <div>
            <div className="text-xs font-semibold text-ink">6 維雷達</div>
            <div className="text-[11px] text-ash mt-0.5">泥煤・雪莉・橡木</div>
          </div>
          <div>
            <div className="text-xs font-semibold text-ink">產區足跡</div>
            <div className="text-[11px] text-ash mt-0.5">蘇格蘭六大產區</div>
          </div>
          <div>
            <div className="text-xs font-semibold text-ink">酒單 AI</div>
            <div className="text-[11px] text-ash mt-0.5">酒吧精準挑杯</div>
          </div>
        </div>
      </div>
    </main>
  );
}
