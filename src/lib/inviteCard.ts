import QRCode from 'qrcode';
import { getAxes } from '@/lib/i18n';
import type { Lang, WhiskyRecord } from '@/types/whisky';

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export interface InviteCardParams {
  inviteUrl: string;
  inviteCode: string;
  nickname: string;
  city?: string;
  featuredWhisky?: WhiskyRecord | null;
  totalDrams: number;
  lang: Lang;
}

export async function exportCheersInviteCard(params: InviteCardParams): Promise<void> {
  const { inviteUrl, inviteCode, nickname, city, featuredWhisky, totalDrams, lang } = params;
  const width = 1080;
  const height = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Deep oak background gradient
  const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
  bgGrad.addColorStop(0, '#2C1A0E');
  bgGrad.addColorStop(0.55, '#1F120A');
  bgGrad.addColorStop(1, '#2C1A0E');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Subtle amber aura glow
  const glow = ctx.createRadialGradient(width / 2, 340, 40, width / 2, 340, 480);
  glow.addColorStop(0, 'rgba(199, 123, 48, 0.24)');
  glow.addColorStop(1, 'rgba(199, 123, 48, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // Inner parchment invitation card
  drawRoundedRect(ctx, 56, 56, width - 112, height - 112, 42);
  ctx.fillStyle = '#F8F6F2';
  ctx.fill();
  ctx.strokeStyle = '#D9B991';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Inner hairline border
  drawRoundedRect(ctx, 76, 76, width - 152, height - 152, 30);
  ctx.strokeStyle = 'rgba(139, 69, 19, 0.22)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Top Header
  ctx.textAlign = 'center';
  ctx.fillStyle = '#8B4513';
  ctx.font = '700 24px Georgia, serif';
  ctx.fillText('WHISKYLOG  ·  REMOTE CHEERS INVITATION', width / 2, 146);

  // Main Headline
  const displayNick = nickname.trim() || (lang === 'en' ? 'A Whisky Friend' : '威士忌同好');
  ctx.fillStyle = '#1C1917';
  ctx.font = '700 54px Georgia, serif';
  ctx.fillText(displayNick, width / 2, 238);

  ctx.fillStyle = '#78716C';
  ctx.font = '600 26px Inter, sans-serif';
  const subLine =
    lang === 'en'
      ? `${city ? `${city} · ` : ''}Invites you for a remote dram`
      : `${city ? `來自 ${city} · ` : ''}邀請你今晚一起隔空乾杯 🥃`;
  ctx.fillText(subLine, width / 2, 290);

  // Signature dram mini card (if user has logged whiskies)
  let qrTopY = 365;
  if (featuredWhisky) {
    drawRoundedRect(ctx, 118, 336, width - 236, 224, 26);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#E8E3DA';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#8B4513';
    ctx.font = '700 20px Inter, sans-serif';
    ctx.fillText(
      lang === 'en' ? 'LATEST DRAM IN CABINET' : '酒櫃裡最近的一杯',
      154,
      384
    );

    const dramName =
      lang === 'en' && featuredWhisky.bottle_en
        ? featuredWhisky.bottle_en
        : featuredWhisky.bottle_name;
    ctx.fillStyle = '#1C1917';
    ctx.font = '700 32px Georgia, serif';
    ctx.fillText(dramName.slice(0, 22), 154, 434);

    ctx.fillStyle = '#78716C';
    ctx.font = '500 22px Inter, sans-serif';
    const meta = [
      featuredWhisky.distillery,
      featuredWhisky.age_statement != null ? `${featuredWhisky.age_statement} YO` : 'NAS',
      featuredWhisky.abv != null ? `${featuredWhisky.abv}%` : null,
    ]
      .filter(Boolean)
      .join(' · ');
    ctx.fillText(meta.slice(0, 34), 154, 476);

    ctx.fillStyle = '#8B4513';
    ctx.font = '600 20px Inter, sans-serif';
    ctx.fillText(
      lang === 'en' ? `${totalDrams} drams collected` : `已收藏 ${totalDrams} 支威士忌`,
      154,
      526
    );

    // Mini 6-axis radar on right side of dram box
    const axes = getAxes(lang);
    const cx = 824;
    const cy = 448;
    const maxR = 68;
    for (const lv of [0.5, 1]) {
      ctx.beginPath();
      axes.forEach((_, i) => {
        const a = (Math.PI / 180) * (i * 60 - 90);
        const x = cx + maxR * lv * Math.cos(a);
        const y = cy + maxR * lv * Math.sin(a);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.closePath();
      ctx.strokeStyle = '#E5DDD0';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.beginPath();
    axes.forEach((axis, i) => {
      const val = Math.min(5, Math.max(1, Number(featuredWhisky.flavor_scores?.[axis.key] ?? 3)));
      const a = (Math.PI / 180) * (i * 60 - 90);
      const x = cx + maxR * (val / 5) * Math.cos(a);
      const y = cy + maxR * (val / 5) * Math.sin(a);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.fillStyle = 'rgba(139, 69, 19, 0.22)';
    ctx.fill();
    ctx.strokeStyle = '#8B4513';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    qrTopY = 602;
  } else {
    qrTopY = 400;
  }

  // Real scannable QR Code card
  const qrDataUrl = await QRCode.toDataURL(inviteUrl, {
    width: 420,
    margin: 2,
    color: {
      dark: '#2C1A0E',
      light: '#FFFFFF',
    },
    errorCorrectionLevel: 'M',
  });
  const qrImg = await loadImage(qrDataUrl);

  const qrBoxSize = 400;
  const qrX = (width - qrBoxSize) / 2;
  drawRoundedRect(ctx, qrX - 24, qrTopY - 24, qrBoxSize + 48, qrBoxSize + 48, 34);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#E3D8C8';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  if (qrImg) {
    ctx.drawImage(qrImg, qrX, qrTopY, qrBoxSize, qrBoxSize);
  }

  // Invite Code Pill
  const codeY = qrTopY + qrBoxSize + 72;
  drawRoundedRect(ctx, width / 2 - 190, codeY - 38, 380, 74, 37);
  ctx.fillStyle = '#2C1A0E';
  ctx.fill();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#F5D0A9';
  ctx.font = '700 34px "Courier New", monospace';
  ctx.fillText(inviteCode, width / 2, codeY + 11);

  // Footer instructions
  ctx.fillStyle = '#57534E';
  ctx.font = '600 24px Inter, sans-serif';
  ctx.fillText(
    lang === 'en'
      ? 'Scan QR code to join my WhiskyLog Buddy Circle'
      : '掃描 QR Code 登入，自動加入我的威士忌酒友圈',
    width / 2,
    codeY + 94
  );

  ctx.fillStyle = '#8B4513';
  ctx.font = 'italic 600 24px Georgia, serif';
  ctx.fillText('Slàinte Mhath!  ·  Pour · Nose · Remember', width / 2, height - 116);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) return;

  const filename = `whiskylog-invite-${inviteCode.toLowerCase()}.png`;
  const file = new File([blob], filename, { type: 'image/png' });

  if (typeof navigator !== 'undefined' && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({
        title: lang === 'en' ? `${displayNick}'s WhiskyLog Invite` : `${displayNick} 邀請你來 WhiskyLog 遠端乾杯 🥃`,
        text:
          lang === 'en'
            ? `Join my WhiskyLog buddy circle and let's clink glasses: ${inviteUrl}`
            : `來加入我的 WhiskyLog 威士忌酒友圈，今晚隔空乾一杯 🥃 ${inviteUrl}`,
        files: [file],
      });
      return;
    } catch {
      // Fall back to direct PNG download
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
