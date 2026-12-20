export type Lang = 'zh' | 'en';

export type CountryCode =
  | 'SCOTLAND'
  | 'JAPAN'
  | 'TAIWAN'
  | 'USA'
  | 'IRELAND'
  | 'INDIA'
  | 'CANADA'
  | 'OTHER';

export interface WhiskyFlavorScores {
  peat: number;   // 1.0 - 5.0 泥煤煙燻 / Peat & Smoke
  sherry: number; // 1.0 - 5.0 雪莉果乾 / Sherry & Dried Fruit
  oak: number;    // 1.0 - 5.0 橡木香草 / Oak & Vanilla
  floral: number; // 1.0 - 5.0 花果蜜甜 / Floral & Orchard
  spice: number;  // 1.0 - 5.0 辛香穀物 / Spice & Malt
  body: number;   // 1.0 - 5.0 酒體厚度 / Body & Finish
}

export interface WhiskyRecord {
  id: string;
  user_id: string;
  bottle_name: string;
  bottle_en: string;
  distillery: string;
  distillery_en?: string;
  bottler: string; // 'OB' or IB bottler name e.g. 'Signatory Vintage'
  distillery_city?: string;
  distillery_lat?: number | null;
  distillery_lng?: number | null;
  country_code: CountryCode;
  region: string; // e.g. 'Islay', 'Speyside', 'Highland', 'Yilan', 'Kentucky'
  whisky_type: string; // 'Single Malt', 'Blended Malt', 'Blended', 'Bourbon', 'Rye', 'Single Grain', 'Single Pot Still'
  age_statement: number | null; // null = NAS
  cask_type: string;
  cask_number?: string;
  abv: number | null;
  ppm?: number | null;
  style_tags: string[];
  serving_style?: string;
  food_pairing: string[];
  distillery_story?: string;
  fav: boolean;
  rating?: number | null; // 1 - 5
  flavor_scores: WhiskyFlavorScores;
  flavor_tags: string[];
  flavor_tags_en?: string[];
  nose_notes?: string;
  palate_notes?: string;
  finish_notes?: string;
  note: string;
  tasting_notes_en?: string;
  dram_with?: string;
  dram_place?: string;
  dram_quote?: string;
  dram_photo_url?: string;
  dram_photo_path?: string;
  photos: string[];
  photo_paths: string[];
  drank_at: string;
  drank_location?: string;
  drank_lat?: number | null;
  drank_lng?: number | null;
  date_source?: 'exif' | 'manual';
  ai_raw_data?: Record<string, unknown> | null;
  created_at: string;
  updated_at?: string;
}

export interface WhiskyScanItem {
  bottle_name: string;
  bottle_en: string;
  position_label?: string;
  distillery: string;
  distillery_en?: string;
  bottler: string;
  distillery_city?: string;
  distillery_lat?: number | null;
  distillery_lng?: number | null;
  country_code: CountryCode;
  region: string;
  whisky_type: string;
  age_statement: number | null;
  cask_type: string;
  cask_number?: string;
  abv: number | null;
  ppm?: number | null;
  style_tags: string[];
  serving_style?: string;
  food_pairing: string[];
  distillery_story?: string;
  flavor_scores: WhiskyFlavorScores;
  flavor_tags: string[];
  flavor_tags_en: string[];
  nose_notes?: string;
  palate_notes?: string;
  finish_notes?: string;
  tasting_notes?: string;
  tasting_notes_en?: string;
  needs_web_enrich?: boolean;
  web_enriched?: boolean;
  grounding_sources?: string[];
}

export interface BarMenuRecommendation {
  bottle_name: string;
  bottle_en?: string | null;
  distillery?: string | null;
  region?: string | null;
  price?: string | null;
  match_score: number;
  already_logged?: boolean;
  reason_zh: string;
  reason_en: string;
}
