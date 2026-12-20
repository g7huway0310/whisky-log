import type { Lang } from '@/types/whisky';

export interface WhiskyStyleTagDef {
  id: string;
  zh: string;
  en: string;
}

export const WHISKY_STYLE_TAGS: WhiskyStyleTagDef[] = [
  { id: 'Cask Strength', zh: '原酒', en: 'Cask Strength' },
  { id: 'Single Cask', zh: '單桶', en: 'Single Cask' },
  { id: 'Non-Chill Filtered', zh: '非冷凝過濾', en: 'NCF' },
  { id: 'Natural Colour', zh: '自然酒色', en: 'Natural Colour' },
  { id: 'Peated', zh: '泥煤', en: 'Peated' },
  { id: 'Sherry Bomb', zh: '雪莉炸彈', en: 'Sherry Bomb' },
  { id: 'Independent Bottler', zh: '獨立裝瓶 IB', en: 'IB' },
  { id: 'Mizunara Oak', zh: '水楢桶', en: 'Mizunara' },
  { id: 'Wine Cask', zh: '紅酒桶', en: 'Wine Cask' },
  { id: 'Port Finish', zh: '波特過桶', en: 'Port Finish' },
  { id: 'Floor Malting', zh: '地板發麥', en: 'Floor Malting' },
  { id: 'Small Batch', zh: '小批次', en: 'Small Batch' },
];

export const WHISKY_TYPES = [
  { id: 'Single Malt', zh: '單一麥芽', en: 'Single Malt' },
  { id: 'Blended Malt', zh: '調和麥芽', en: 'Blended Malt' },
  { id: 'Blended', zh: '調和威士忌', en: 'Blended' },
  { id: 'Bourbon', zh: '波本威士忌', en: 'Bourbon' },
  { id: 'Rye', zh: '裸麥威士忌', en: 'Rye' },
  { id: 'Single Grain', zh: '單一穀物', en: 'Single Grain' },
  { id: 'Single Pot Still', zh: '單一壺式', en: 'Single Pot Still' },
];

export function formatStyleTag(tag: string, lang: Lang): string {
  const clean = tag.replace(/^#/, '').trim();
  const found = WHISKY_STYLE_TAGS.find(
    (t) =>
      t.id.toLowerCase() === clean.toLowerCase() ||
      t.zh.toLowerCase() === clean.toLowerCase() ||
      t.en.toLowerCase() === clean.toLowerCase()
  );
  if (!found) return clean;
  return lang === 'en' ? found.en : found.zh;
}

export function normalizeStyleTags(rawTags: unknown): string[] {
  if (!Array.isArray(rawTags)) return [];
  const out = new Set<string>();
  for (const item of rawTags) {
    const clean = String(item || '').replace(/^#/, '').trim();
    if (!clean) continue;
    const found = WHISKY_STYLE_TAGS.find(
      (t) =>
        t.id.toLowerCase() === clean.toLowerCase() ||
        t.zh.toLowerCase() === clean.toLowerCase() ||
        t.en.toLowerCase() === clean.toLowerCase()
    );
    out.add(found ? found.id : clean);
  }
  return Array.from(out).slice(0, 8);
}

export function formatWhiskyType(type: string, lang: Lang): string {
  const found = WHISKY_TYPES.find((t) => t.id.toLowerCase() === String(type || '').trim().toLowerCase());
  if (!found) return type || (lang === 'en' ? 'Single Malt' : '單一麥芽');
  return lang === 'en' ? found.en : found.zh;
}
