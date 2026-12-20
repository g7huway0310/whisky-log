import { getAxes } from '@/lib/i18n';
import { formatCountryLabel, formatRegionLabel } from '@/lib/whiskyRegions';
import { formatWhiskyType } from '@/lib/whiskyTags';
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

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const chars = Array.from(text);
  const lines: string[] = [];
  let current = '';
  for (const ch of chars) {
    const test = current + ch;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = ch;
      if (lines.length >= maxLines) break;
    } else {
      current = test;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines;
}

async function loadImage(src: string): Promise<HTMLImageElement | null> {
  if (!src) return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export async function exportWhiskyShareCard(whisky: WhiskyRecord, lang: Lang): Promise<void> {
  const width = 1080;
  const height = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Background paper
  ctx.fillStyle = '#F8F6F2';
  ctx.fillRect(0, 0, width, height);

  // Inner card
  drawRoundedRect(ctx, 48, 48, width - 96, height - 96, 40);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#E8E3DA';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Brand header
  ctx.fillStyle = '#8B4513';
  ctx.font = '700 26px Georgia, serif';
  ctx.fillText('WHISKYLOG', 96, 126);

  ctx.fillStyle = '#78716C';
  ctx.font = '600 20px Inter, sans-serif';
  const dateStr = (whisky.drank_at || whisky.created_at || '').slice(0, 10).replace(/-/g, '/');
  ctx.textAlign = 'right';
  ctx.fillText(dateStr, width - 96, 126);
  ctx.textAlign = 'left';

  // Title
  const title = lang === 'en' && whisky.bottle_en ? whisky.bottle_en : whisky.bottle_name;
  ctx.fillStyle = '#1C1917';
  ctx.font = '700 44px Georgia, serif';
  const titleLines = wrapText(ctx, title, width - 192, 2);
  titleLines.forEach((line, i) => {
    ctx.fillText(line, 96, 196 + i * 54);
  });

  const metaY = 196 + titleLines.length * 54 + 12;
  const originText = [
    lang === 'en' ? whisky.distillery_en || whisky.distillery : whisky.distillery,
    formatCountryLabel(whisky.country_code, lang),
    formatRegionLabel(whisky.region, lang),
  ]
    .filter(Boolean)
    .join(' · ');

  ctx.fillStyle = '#78716C';
  ctx.font = '600 24px Inter, sans-serif';
  ctx.fillText(originText, 96, metaY);

  // Spec pills
  const specs = [
    formatWhiskyType(whisky.whisky_type, lang),
    whisky.age_statement != null ? (lang === 'en' ? `${whisky.age_statement} YO` : `${whisky.age_statement} 年`) : 'NAS',
    whisky.abv != null ? `${whisky.abv}% ABV` : null,
    whisky.ppm != null ? `${whisky.ppm} PPM` : null,
    whisky.cask_type || null,
  ].filter(Boolean) as string[];

  ctx.font = '600 20px Inter, sans-serif';
  let pillX = 96;
  let pillY = metaY + 34;
  for (const spec of specs.slice(0, 4)) {
    const textW = ctx.measureText(spec).width;
    const pillW = Math.min(textW + 32, width - 192);
    if (pillX + pillW > width - 96) {
      pillX = 96;
      pillY += 48;
    }
    drawRoundedRect(ctx, pillX, pillY, pillW, 38, 19);
    ctx.fillStyle = '#EFECE6';
    ctx.fill();
    ctx.fillStyle = '#2C1A0E';
    ctx.fillText(spec.slice(0, 32), pillX + 16, pillY + 26);
    pillX += pillW + 12;
  }

  // Middle row: Photo (left) + Hex Radar (right)
  const midY = pillY + 72;
  const photoBoxW = 410;
  const photoBoxH = 380;

  drawRoundedRect(ctx, 96, midY, photoBoxW, photoBoxH, 28);
  ctx.save();
  ctx.clip();
  ctx.fillStyle = '#F3EFE9';
  ctx.fillRect(96, midY, photoBoxW, photoBoxH);

  const photo = whisky.photos?.[0] ? await loadImage(whisky.photos[0]) : null;
  if (photo) {
    const ratio = Math.max(photoBoxW / photo.width, photoBoxH / photo.height);
    const dw = photo.width * ratio;
    const dh = photo.height * ratio;
    ctx.drawImage(photo, 96 + (photoBoxW - dw) / 2, midY + (photoBoxH - dh) / 2, dw, dh);
  } else {
    ctx.fillStyle = '#8B4513';
    ctx.font = '700 84px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('🥃', 96 + photoBoxW / 2, midY + photoBoxH / 2 + 24);
    ctx.textAlign = 'left';
  }
  ctx.restore();

  // Radar on right
  const axes = getAxes(lang);
  const cx = 750;
  const cy = midY + 190;
  const maxR = 128;

  for (const lv of [0.25, 0.5, 0.75, 1]) {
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
    ctx.lineWidth = lv === 1 ? 2 : 1.2;
    ctx.stroke();
  }

  ctx.beginPath();
  axes.forEach((axis, i) => {
    const val = Math.min(5, Math.max(1, Number(whisky.flavor_scores?.[axis.key] ?? 3)));
    const a = (Math.PI / 180) * (i * 60 - 90);
    const x = cx + maxR * (val / 5) * Math.cos(a);
    const y = cy + maxR * (val / 5) * Math.sin(a);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.fillStyle = 'rgba(139, 69, 19, 0.16)';
  ctx.fill();
  ctx.strokeStyle = '#8B4513';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = '#57534E';
  ctx.font = '700 20px Inter, sans-serif';
  ctx.textAlign = 'center';
  axes.forEach((axis, i) => {
    const a = (Math.PI / 180) * (i * 60 - 90);
    const lx = cx + (maxR + 34) * Math.cos(a);
    const ly = cy + (maxR + 30) * Math.sin(a) + 6;
    ctx.fillText(axis.short, lx, ly);
  });
  ctx.textAlign = 'left';

  // Flavor tags
  const tags = lang === 'en' && whisky.flavor_tags_en?.length ? whisky.flavor_tags_en : whisky.flavor_tags;
  let tagY = midY + photoBoxH + 54;
  let tagX = 96;
  ctx.font = '600 22px Inter, sans-serif';
  for (const tag of (tags || []).slice(0, 6)) {
    const label = `#${tag}`;
    const w = ctx.measureText(label).width + 28;
    if (tagX + w > width - 96) {
      tagX = 96;
      tagY += 46;
    }
    drawRoundedRect(ctx, tagX, tagY - 26, w, 38, 19);
    ctx.fillStyle = '#F5EFE6';
    ctx.fill();
    ctx.fillStyle = '#8B4513';
    ctx.fillText(label, tagX + 14, tagY);
    tagX += w + 10;
  }

  // Tasting note
  const noteText = (lang === 'en' && whisky.tasting_notes_en ? whisky.tasting_notes_en : whisky.note) || '';
  if (noteText) {
    ctx.fillStyle = '#292524';
    ctx.font = '500 25px Inter, sans-serif';
    const noteLines = wrapText(ctx, `「${noteText}」`, width - 192, 3);
    noteLines.forEach((line, idx) => {
      ctx.fillText(line, 96, tagY + 64 + idx * 38);
    });
  }

  // Dram Moment footer card
  if (whisky.dram_with || whisky.dram_place || whisky.dram_quote) {
    const boxY = height - 250;
    drawRoundedRect(ctx, 96, boxY, width - 192, 148, 24);
    ctx.fillStyle = '#2C1A0E';
    ctx.fill();

    ctx.fillStyle = '#E6C7A3';
    ctx.font = '700 22px Inter, sans-serif';
    const dramHeader = [
      whisky.dram_with ? (lang === 'en' ? `🥃 With ${whisky.dram_with}` : `🥃 與 ${whisky.dram_with} 共飲`) : '🥃 Dram Moment',
      whisky.dram_place ? `@ ${whisky.dram_place}` : '',
    ]
      .filter(Boolean)
      .join('  ');
    ctx.fillText(dramHeader, 128, boxY + 54);

    if (whisky.dram_quote) {
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '500 23px Georgia, serif';
      const quoteLines = wrapText(ctx, whisky.dram_quote, width - 256, 2);
      quoteLines.forEach((line, i) => {
        ctx.fillText(line, 128, boxY + 96 + i * 32);
      });
    }
  }

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) return;

  const filename = `whiskylog-${(whisky.bottle_en || whisky.bottle_name).toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32) || 'dram'}.png`;
  const file = new File([blob], filename, { type: 'image/png' });

  if (typeof navigator !== 'undefined' && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({
        title: title,
        text: `${title} — WhiskyLog`,
        files: [file],
      });
      return;
    } catch {
      // User dismissed or share unavailable -> fallback to download
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
