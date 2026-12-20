'use client';

import { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  X,
  Copy,
  Check,
  Share2,
  UserPlus,
  Users,
  Trash2,
  Loader2,
  QrCode,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useLang } from '@/components/LangProvider';
import type { CheersProfile, WhiskyBuddy, WhiskyRecord } from '@/types/whisky';

interface InviteBuddyModalProps {
  mode: 'cloud' | 'demo';
  userId: string;
  profile: CheersProfile;
  latestWhisky: WhiskyRecord | null;
  totalDrams: number;
  onClose: () => void;
  onBuddiesChanged?: () => void;
}

export function InviteBuddyModal({
  mode,
  userId,
  profile,
  latestWhisky,
  totalDrams,
  onClose,
  onBuddiesChanged,
}: InviteBuddyModalProps) {
  const { lang } = useLang();

  const [inviteCode, setInviteCode] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [loadingCode, setLoadingCode] = useState(true);
  const [copied, setCopied] = useState(false);
  const [exporting, setExporting] = useState(false);

  const [buddies, setBuddies] = useState<WhiskyBuddy[]>([]);
  const [redeemInput, setRedeemInput] = useState('');
  const [redeeming, setRedeeming] = useState(false);
  const [redeemMsg, setRedeemMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const origin =
    typeof window !== 'undefined'
      ? window.location.origin
      : 'https://whisky-log-puce.vercel.app';
  const inviteUrl = inviteCode ? `${origin}/?invite=${encodeURIComponent(inviteCode)}` : origin;

  const loadInviteAndBuddies = useCallback(async () => {
    setLoadingCode(true);
    try {
      if (mode === 'demo') {
        const demoCode = 'WLOG-DEMO';
        setInviteCode(demoCode);
        setBuddies([
          {
            buddy_user_id: 'demo-user-a',
            nickname: 'Kenji',
            city: '大阪',
            connected_at: new Date().toISOString(),
          },
        ]);
        const url = `${origin}/?invite=${demoCode}`;
        const qr = await QRCode.toDataURL(url, {
          width: 240,
          margin: 2,
          color: { dark: '#2C1A0E', light: '#FFFFFF' },
        });
        setQrDataUrl(qr);
        return;
      }

      const supabase = createClient();
      const [codeRes, buddiesRes] = await Promise.all([
        supabase.rpc('get_or_create_my_invite_code', {
          p_nickname: profile.nickname || '',
          p_city: profile.city || '',
        }),
        supabase.rpc('get_my_whisky_buddies'),
      ]);

      const codeRow = Array.isArray(codeRes.data) ? codeRes.data[0] : null;
      const code = String(codeRow?.code || '');
      if (code) {
        setInviteCode(code);
        const url = `${origin}/?invite=${encodeURIComponent(code)}`;
        const qr = await QRCode.toDataURL(url, {
          width: 240,
          margin: 2,
          color: { dark: '#2C1A0E', light: '#FFFFFF' },
        });
        setQrDataUrl(qr);
      }

      setBuddies((Array.isArray(buddiesRes.data) ? buddiesRes.data : []) as WhiskyBuddy[]);
    } finally {
      setLoadingCode(false);
    }
  }, [mode, origin, profile.city, profile.nickname]);

  useEffect(() => {
    void loadInviteAndBuddies();
  }, [loadInviteAndBuddies]);

  const handleCopyLink = async () => {
    if (!inviteCode) return;
    const shareText =
      lang === 'en'
        ? `Join my WhiskyLog buddy circle for a remote dram 🥃 ${inviteUrl}`
        : `來加入我的 WhiskyLog 威士忌酒友圈，今晚一起隔空乾杯 🥃 ${inviteUrl}`;
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // Fallback
    }
  };

  const handleExportCard = async () => {
    if (!inviteCode) return;
    setExporting(true);
    try {
      const { exportCheersInviteCard } = await import('@/lib/inviteCard');
      await exportCheersInviteCard({
        inviteUrl,
        inviteCode,
        nickname: profile.nickname || (lang === 'zh' ? '威士忌同好' : 'Whisky Friend'),
        city: profile.city,
        featuredWhisky: latestWhisky,
        totalDrams,
        lang,
      });
    } finally {
      setExporting(false);
    }
  };

  const handleRedeemCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = redeemInput.trim().toUpperCase();
    if (!clean) return;
    setRedeeming(true);
    setRedeemMsg(null);
    try {
      if (mode === 'demo') {
        setRedeemMsg({
          ok: true,
          text: lang === 'zh' ? '展示模式：已模擬加入酒友圈 🥂' : 'Demo mode: connected!',
        });
        setRedeemInput('');
        return;
      }

      const supabase = createClient();
      const { data } = await supabase.rpc('redeem_buddy_invite', { p_code: clean });
      const res = (data || {}) as { status?: string; nickname?: string };

      if (res.status === 'connected') {
        setRedeemMsg({
          ok: true,
          text:
            lang === 'zh'
              ? `🥂 已與「${res.nickname || '威士忌酒友'}」成為互認酒友！`
              : `🥂 Connected with ${res.nickname || 'Whisky Buddy'}!`,
        });
        setRedeemInput('');
        await loadInviteAndBuddies();
        onBuddiesChanged?.();
      } else if (res.status === 'self') {
        setRedeemMsg({
          ok: false,
          text: lang === 'zh' ? '這是你自己的邀請碼喔！傳給朋友掃描吧 😄' : 'That is your own invite code!',
        });
      } else {
        setRedeemMsg({
          ok: false,
          text: lang === 'zh' ? '找不到這個邀請碼，請確認大小寫與拼字。' : 'Invite code not found.',
        });
      }
    } finally {
      setRedeeming(false);
    }
  };

  const handleRemoveBuddy = async (buddyId: string) => {
    setBuddies((prev) => prev.filter((b) => b.buddy_user_id !== buddyId));
    if (mode === 'cloud') {
      const supabase = createClient();
      const [a, b] = userId < buddyId ? [userId, buddyId] : [buddyId, userId];
      await supabase.from('whisky_buddies').delete().eq('user_a', a).eq('user_b', b);
      onBuddiesChanged?.();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-ink/45 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[92vh] bg-surface rounded-t-[28px] sm:rounded-[28px] border border-line shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-line flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <QrCode className="w-4 h-4 text-amberBrand" />
            <h2 className="font-serif text-lg font-bold text-ink">
              {lang === 'zh' ? '我的乾杯邀請卡 & 酒友圈' : 'Cheers Invite Card & Buddies'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full bg-canvas border border-line text-ash hover:text-ink"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
          {/* Live Scannable QR Card Preview */}
          <div className="rounded-[24px] bg-caskDeep text-[#F8EFE4] p-5 text-center space-y-3.5">
            <div>
              <div className="text-[10px] tracking-[0.18em] text-[#D9B991] uppercase font-semibold">
                WHISKYLOG · BUDDY INVITATION
              </div>
              <div className="font-serif text-xl font-bold text-white mt-1">
                {profile.nickname || (lang === 'zh' ? '威士忌同好' : 'Whisky Friend')}
              </div>
              <p className="text-[11px] text-[#E6C7A3] mt-0.5">
                {lang === 'zh'
                  ? '朋友掃描 QR Code 或點連結登入，自動加入你的酒友圈 🥃'
                  : 'Friends scan or tap your link to auto-connect as Whisky Buddies'}
              </p>
            </div>

            <div className="inline-flex items-center justify-center p-3 rounded-2xl bg-white shadow-md">
              {loadingCode || !qrDataUrl ? (
                <div className="w-44 h-44 flex items-center justify-center text-ash">
                  <Loader2 className="w-6 h-6 animate-spin" />
                </div>
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={qrDataUrl}
                  alt={`QR code for ${inviteCode}`}
                  className="w-44 h-44 block"
                />
              )}
            </div>

            {inviteCode && (
              <div className="text-sm font-mono font-bold tracking-widest text-[#F5D0A9]">
                {inviteCode}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={handleCopyLink}
                disabled={!inviteCode}
                className="py-2.5 px-3 rounded-xl bg-white/12 hover:bg-white/18 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-[#86EFAC]" /> : <Copy className="w-3.5 h-3.5" />}
                {copied
                  ? lang === 'zh'
                    ? '已複製連結 ✓'
                    : 'Copied ✓'
                  : lang === 'zh'
                    ? '複製邀請連結'
                    : 'Copy Invite Link'}
              </button>

              <button
                type="button"
                onClick={handleExportCard}
                disabled={!inviteCode || exporting}
                className="py-2.5 px-3 rounded-xl bg-amberBrand hover:bg-[#9C4E16] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition disabled:opacity-60"
              >
                {exporting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Share2 className="w-3.5 h-3.5" />
                )}
                {lang === 'zh' ? '分享邀請卡 PNG' : 'Share Invite PNG'}
              </button>
            </div>
          </div>

          {/* Redeem a friend's invite code */}
          <form onSubmit={handleRedeemCode} className="rounded-2xl bg-canvas border border-line p-4 space-y-2.5">
            <div className="text-xs font-semibold text-ink inline-flex items-center gap-1.5">
              <UserPlus className="w-3.5 h-3.5 text-amberBrand" />
              {lang === 'zh' ? '輸入朋友的邀請碼加入酒友圈' : 'Enter a Friend’s Invite Code'}
            </div>
            <div className="flex gap-2">
              <input
                value={redeemInput}
                onChange={(e) => setRedeemInput(e.target.value.toUpperCase())}
                placeholder="WLOG-XXXX"
                className="flex-1 text-xs font-mono uppercase px-3 py-2 rounded-xl bg-surface border border-line text-ink focus:outline-none focus:border-amberBrand"
              />
              <button
                type="submit"
                disabled={redeeming || !redeemInput.trim()}
                className="px-4 py-2 rounded-xl bg-caskDeep text-[#F8EFE4] text-xs font-semibold disabled:opacity-50"
              >
                {redeeming ? '…' : lang === 'zh' ? '綁定酒友' : 'Connect'}
              </button>
            </div>
            {redeemMsg && (
              <p
                className={`text-xs px-3 py-1.5 rounded-xl ${
                  redeemMsg.ok
                    ? 'bg-amberBrand/10 text-amberBrand font-medium'
                    : 'bg-copper/10 text-copper'
                }`}
              >
                {redeemMsg.text}
              </p>
            )}
          </form>

          {/* My Connected Buddies List */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-ink inline-flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-amberBrand" />
                {lang === 'zh' ? '我的威士忌酒友圈' : 'My Whisky Buddies'}
              </span>
              <span className="text-[11px] text-ash tabular">{buddies.length}</span>
            </div>

            {buddies.length === 0 ? (
              <div className="rounded-2xl bg-canvas border border-dashed border-line py-6 text-center text-xs text-ash">
                {lang === 'zh'
                  ? '還沒有綁定酒友，把上方的邀請卡或連結傳給喝酒夥伴吧 🥃'
                  : 'No buddies yet — share your QR invite card above!'}
              </div>
            ) : (
              <div className="space-y-2">
                {buddies.map((b) => (
                  <div
                    key={b.buddy_user_id}
                    className="rounded-xl bg-canvas border border-line px-3.5 py-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-full bg-amberBrand/15 text-amberBrand font-serif font-bold text-xs flex items-center justify-center shrink-0">
                        {b.nickname.slice(0, 1).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-ink truncate">{b.nickname}</div>
                        {b.city && <div className="text-[10px] text-ash">{b.city}</div>}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleRemoveBuddy(b.buddy_user_id)}
                      className="p-1.5 text-ash hover:text-copper transition"
                      aria-label="Remove buddy"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
