import type { CountryCode, Lang } from '@/types/whisky';

export interface CountryMeta {
  code: CountryCode;
  zh: string;
  en: string;
  flag: string;
  regions: Array<{ id: string; zh: string; en: string }>;
}

export const WHISKY_COUNTRIES: CountryMeta[] = [
  {
    code: 'SCOTLAND',
    zh: '蘇格蘭',
    en: 'Scotland',
    flag: '🏴󠁧󠁢󠁳󠁣󠁴󠁿',
    regions: [
      { id: 'Islay', zh: '艾雷島', en: 'Islay' },
      { id: 'Speyside', zh: '斯佩賽', en: 'Speyside' },
      { id: 'Highland', zh: '高地', en: 'Highland' },
      { id: 'Campbeltown', zh: '坎貝爾鎮', en: 'Campbeltown' },
      { id: 'Lowland', zh: '低地', en: 'Lowland' },
      { id: 'Islands', zh: '島嶼區', en: 'Islands' },
    ],
  },
  {
    code: 'JAPAN',
    zh: '日本',
    en: 'Japan',
    flag: '🇯🇵',
    regions: [
      { id: 'Honshu', zh: '本州', en: 'Honshu' },
      { id: 'Hokkaido', zh: '北海道', en: 'Hokkaido' },
      { id: 'Kyushu', zh: '九州', en: 'Kyushu' },
    ],
  },
  {
    code: 'TAIWAN',
    zh: '台灣',
    en: 'Taiwan',
    flag: '🇹🇼',
    regions: [
      { id: 'Yilan', zh: '宜蘭', en: 'Yilan' },
      { id: 'Nantou', zh: '南投', en: 'Nantou' },
      { id: 'Taichung', zh: '台中', en: 'Taichung' },
    ],
  },
  {
    code: 'USA',
    zh: '美國',
    en: 'USA',
    flag: '🇺🇸',
    regions: [
      { id: 'Kentucky', zh: '肯塔基', en: 'Kentucky' },
      { id: 'Tennessee', zh: '田納西', en: 'Tennessee' },
      { id: 'Pacific Northwest', zh: '太平洋西北', en: 'Pacific NW' },
    ],
  },
  {
    code: 'IRELAND',
    zh: '愛爾蘭',
    en: 'Ireland',
    flag: '🇮🇪',
    regions: [
      { id: 'Cork', zh: '科克', en: 'Cork' },
      { id: 'Dublin', zh: '都柏林', en: 'Dublin' },
      { id: 'Antrim', zh: '安特里姆', en: 'Antrim' },
    ],
  },
  {
    code: 'INDIA',
    zh: '印度',
    en: 'India',
    flag: '🇮🇳',
    regions: [
      { id: 'Bengaluru', zh: '班加羅爾', en: 'Bengaluru' },
      { id: 'Goa', zh: '果阿', en: 'Goa' },
    ],
  },
  {
    code: 'CANADA',
    zh: '加拿大',
    en: 'Canada',
    flag: '🇨🇦',
    regions: [
      { id: 'Ontario', zh: '安大略', en: 'Ontario' },
      { id: 'Alberta', zh: '亞伯達', en: 'Alberta' },
    ],
  },
  {
    code: 'OTHER',
    zh: '其他產國',
    en: 'World',
    flag: '🌍',
    regions: [
      { id: 'World', zh: '新世界產區', en: 'New World' },
    ],
  },
];

export const SCOTLAND_REGIONS = WHISKY_COUNTRIES[0].regions;

export function getCountryMeta(code: string | null | undefined): CountryMeta {
  const upper = String(code || '').trim().toUpperCase();
  return WHISKY_COUNTRIES.find((c) => c.code === upper) || WHISKY_COUNTRIES[WHISKY_COUNTRIES.length - 1];
}

export function normalizeCountryCode(input: string | null | undefined): CountryCode {
  const raw = String(input || '').trim().toUpperCase();
  if (raw.includes('SCOT') || raw === 'UK' || raw === 'GB' || raw.includes('蘇格蘭')) return 'SCOTLAND';
  if (raw.includes('JAPAN') || raw === 'JP' || raw.includes('日本')) return 'JAPAN';
  if (raw.includes('TAIWAN') || raw === 'TW' || raw.includes('台灣') || raw.includes('臺灣')) return 'TAIWAN';
  if (raw.includes('USA') || raw === 'US' || raw.includes('AMERICA') || raw.includes('美國')) return 'USA';
  if (raw.includes('IRELAND') || raw === 'IE' || raw.includes('愛爾蘭')) return 'IRELAND';
  if (raw.includes('INDIA') || raw === 'IN' || raw.includes('印度')) return 'INDIA';
  if (raw.includes('CANADA') || raw === 'CA' || raw.includes('加拿大')) return 'CANADA';
  return 'OTHER';
}

export function formatCountryLabel(code: CountryCode, lang: Lang): string {
  const meta = getCountryMeta(code);
  return lang === 'en' ? meta.en : meta.zh;
}

export function formatRegionLabel(region: string | null | undefined, lang: Lang): string {
  const raw = String(region || '').trim();
  if (!raw) return '';
  for (const country of WHISKY_COUNTRIES) {
    const found = country.regions.find(
      (r) => r.id.toLowerCase() === raw.toLowerCase() || r.zh === raw || r.en.toLowerCase() === raw.toLowerCase()
    );
    if (found) return lang === 'en' ? found.en : found.zh;
  }
  return raw;
}
