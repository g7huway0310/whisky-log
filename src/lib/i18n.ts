import type { Lang, WhiskyFlavorScores } from '@/types/whisky';

export interface AxisDef {
  key: keyof WhiskyFlavorScores;
  zh: string;
  en: string;
  shortZh: string;
  shortEn: string;
}

export const WHISKY_AXES: AxisDef[] = [
  { key: 'peat', zh: '泥煤煙燻', en: 'Peat & Smoke', shortZh: '泥煤', shortEn: 'Peat' },
  { key: 'sherry', zh: '雪莉果乾', en: 'Sherry & Fruit', shortZh: '雪莉', shortEn: 'Sherry' },
  { key: 'oak', zh: '橡木香草', en: 'Oak & Vanilla', shortZh: '橡木', shortEn: 'Oak' },
  { key: 'floral', zh: '花果蜜甜', en: 'Floral & Honey', shortZh: '花果', shortEn: 'Floral' },
  { key: 'spice', zh: '辛香穀物', en: 'Spice & Malt', shortZh: '辛香', shortEn: 'Spice' },
  { key: 'body', zh: '酒體厚度', en: 'Body & Finish', shortZh: '酒體', shortEn: 'Body' },
];

export function getAxes(lang: Lang) {
  return WHISKY_AXES.map((a) => ({
    key: a.key,
    label: lang === 'en' ? a.en : a.zh,
    short: lang === 'en' ? a.shortEn : a.shortZh,
  }));
}

export const UI_COPY = {
  zh: {
    subtitle: '每一杯威士忌的風味圖鑑與探索足跡',
    tabLibrary: '威士忌圖鑑',
    tabTimeline: '時間軸',
    tabAtlas: '產區地圖',
    bottlesCount: (n: number) => `${n} 支收錄`,
    searchPlaceholder: '搜尋酒名、蒸餾廠、用桶、產區、夥伴或心得…',
    favOnly: '收藏',
    allCountries: '全部產國',
    emptyTitle: '你的威士忌圖書館還是空的',
    emptyHint: '點右下角相機拍下酒標或酒吧酒單，3 秒自動辨識建檔。',
    profileTitle: '個人威士忌風味輪廓',
    profileFromFav: '依收藏酒款統計',
    profileFromAll: '依全部品飲統計',
    avgAbv: '平均酒精度',
    avgAge: '平均年份',
    topRegion: '最愛產區',
    topCask: '偏好用桶',
    nas: '無年份 NAS',
    yearsOld: (age: number) => `${age} 年`,
    scanBottle: '瓶標辨識',
    scanMenu: '酒吧酒單推薦',
    manualAdd: '手動紀錄',
    save: '收入圖鑑',
    saving: '儲存中…',
    cancel: '取消',
    delete: '刪除紀錄',
    shareCard: '匯出分享卡',
    enrichWeb: '聯網補查規格',
    dramMoment: '那晚跟誰喝',
    nose: '聞香 Nose',
    palate: '口感 Palate',
    finish: '尾韻 Finish',
    demoBanner: '展示模式（尚未設定 Supabase 環境變數，變更將保存於本機瀏覽器）',
    signOut: '登出',
  },
  en: {
    subtitle: 'Pour. Nose. Remember every dram.',
    tabLibrary: 'Library',
    tabTimeline: 'Timeline',
    tabAtlas: 'Atlas',
    bottlesCount: (n: number) => `${n} drams`,
    searchPlaceholder: 'Search bottle, distillery, cask, region, friend or notes…',
    favOnly: 'Favorites',
    allCountries: 'All Countries',
    emptyTitle: 'Your whisky cabinet is empty',
    emptyHint: 'Tap the camera button to scan a bottle label or bar menu.',
    profileTitle: 'Personal Palate Profile',
    profileFromFav: 'Based on favorites',
    profileFromAll: 'Based on all drams',
    avgAbv: 'Avg ABV',
    avgAge: 'Avg Age',
    topRegion: 'Top Region',
    topCask: 'Fav Cask',
    nas: 'NAS',
    yearsOld: (age: number) => `${age} YO`,
    scanBottle: 'Bottle Scan',
    scanMenu: 'Bar Menu AI',
    manualAdd: 'Manual Log',
    save: 'Save Dram',
    saving: 'Saving…',
    cancel: 'Cancel',
    delete: 'Delete',
    shareCard: 'Share PNG Card',
    enrichWeb: 'Web Enrich Specs',
    dramMoment: 'Dram Moment',
    nose: 'Nose',
    palate: 'Palate',
    finish: 'Finish',
    demoBanner: 'Demo Mode (Supabase env not configured yet — edits persist in localStorage)',
    signOut: 'Sign out',
  },
} as const;
