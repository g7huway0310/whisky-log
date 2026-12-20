import type { Lang, WhiskyFlavorScores, WhiskyRecord } from '@/types/whisky';

export interface WhiskyStyleTagDef {
  id: string;
  zh: string;
  en: string;
}

export const WHISKY_STYLE_TAGS: WhiskyStyleTagDef[] = [
  { id: 'Highball', zh: '適合 Highball', en: 'Highball' },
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

const HIGHBALL_REGEX = /highball|嗨棒|氣泡水|蘇打|soda/i;

export function isHighballWhisky(
  whisky: Pick<WhiskyRecord, 'style_tags' | 'serving_style'>
): boolean {
  if (
    Array.isArray(whisky.style_tags) &&
    whisky.style_tags.some((t) => t.toLowerCase() === 'highball' || t.includes('Highball'))
  ) {
    return true;
  }
  return Boolean(whisky.serving_style && HIGHBALL_REGEX.test(whisky.serving_style));
}

export interface HighballRecipe {
  styleTitle: string;
  ratio: string;
  garnish: string;
  tip: string;
}

export function getHighballRecipe(scores: WhiskyFlavorScores, lang: Lang): HighballRecipe {
  const peat = Number(scores?.peat ?? 2.5);
  const floral = Number(scores?.floral ?? 3);
  const sherry = Number(scores?.sherry ?? 3);
  const spice = Number(scores?.spice ?? 3);

  if (peat >= 3.5) {
    return lang === 'en'
      ? {
          styleTitle: 'Smoky Coastal Highball',
          ratio: '1 : 4 chilled soda',
          garnish: 'Cracked black pepper or lemon peel twist',
          tip: 'Chill the glass & whisky first; pour soda gently along the side to lift campfire smoke without losing bubbles.',
        }
      : {
          styleTitle: '煙燻海風 Highball',
          ratio: '1 : 4 強氣泡水',
          garnish: '現磨黑胡椒粒 或 黃檸檬皮油',
          tip: '杯身與酒液先冰鎮，沿杯壁緩慢注入冰氣泡水，輕提一次即可讓泥煤煙燻香氣立體綻放。',
        };
  }

  if (floral >= 3.6) {
    return lang === 'en'
      ? {
          styleTitle: 'Crisp Orchard Highball',
          ratio: '1 : 4 ultra-cold sparkling water',
          garnish: 'Fresh green lime zest or mint sprig',
          tip: 'Use large crystal ice cubes to keep dilution low and accentuate honeyed orchard & floral aromatics.',
        }
      : {
          styleTitle: '森系清爽 Highball',
          ratio: '1 : 4 冰鎮強氣泡水',
          garnish: '綠檸檬皮扭轉噴香 或 新鮮薄荷葉',
          tip: '使用大塊透明老冰降低融水速度，能把花果蜜香與清爽尾韻拉得更乾淨俐落。',
        };
  }

  if (sherry >= 3.6) {
    return lang === 'en'
      ? {
          styleTitle: 'Rich Amber Sherry Highball',
          ratio: '1 : 3 sparkling water',
          garnish: 'Expressed orange peel twist',
          tip: 'Slightly richer 1:3 ratio preserves dried-fruit depth and chocolate richness while adding crisp lift.',
        }
      : {
          styleTitle: '琥珀濃醇 Highball',
          ratio: '1 : 3 氣泡水',
          garnish: '甜橙皮油 Twist',
          tip: '稍微拉高酒感比例（1:3）能保留雪莉果乾與可可厚實層次，搭餐解膩超迷人。',
        };
  }

  if (spice >= 3.5) {
    return lang === 'en'
      ? {
          styleTitle: 'Spiced Ginger Highball',
          ratio: '1 : 3.5 dry soda or ginger ale',
          garnish: 'Fresh lime wedge',
          tip: 'Dry ginger ale or crisp soda amplifies baking spice and oak vanilla for an effortless refresher.',
        }
      : {
          styleTitle: '辛香活力 Highball',
          ratio: '1 : 3.5 氣泡水（或辛口薑汁汽水）',
          garnish: '新鮮萊姆角',
          tip: '穀物辛香與香草橡木遇上細緻氣泡特別開胃，非常適合當作微醺第一杯。',
        };
  }

  return lang === 'en'
    ? {
        styleTitle: 'Classic Golden Highball',
        ratio: '1 : 3.5 chilled soda',
        garnish: 'Lemon twist (optional)',
        tip: 'Fill tall glass to the brim with ice, stir whisky 13 times before topping with soda, then give one gentle vertical lift.',
      }
    : {
        styleTitle: '經典黃金比例 Highball',
        ratio: '1 : 3.5 冰鎮強氣泡水',
        garnish: '黃檸檬皮（可選）',
        tip: '滿杯冰塊先攪拌冰杯，倒入威士忌後沿杯壁注入氣泡水，垂直輕提冰塊一下即完成。',
      };
}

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
