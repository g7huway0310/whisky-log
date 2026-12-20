# WhiskyLog — 產品與技術規格書 (SPEC)

> **專案名稱**：WhiskyLog  
> **副標題**：*Pour. Nose. Remember every dram.*  
> **定位**：極簡、相片優先、低手動輸入的個人威士忌品味圖書館、世界產國與蘇格蘭六大產區探索地圖，以及酒吧現場 AI 選酒與品飲記憶分享工具。

---

## 1. 視覺與設計系統 (Design System)

- **整體風格**：延續 SakeLog 的高留白編輯風與相片優先（Photo-first）單手體驗，轉化為溫潤橡木紙感與琥珀酒色：
  - Surface：`#FFFFFF`
  - Parchment Canvas：`#F8F6F2`
  - Tag Background：`#EFECE6`
  - Ink Charcoal：`#1C1917`
  - Ash Secondary：`#78716C`
  - Cask Amber（主操作／雷達／已探索產區）：`#8B4513`
  - Cask Deep（深橡木強調）：`#2C1A0E`
  - Sherry Copper（愛心收藏／聚焦產區／蒸餾廠 Pin）：`#B4432C`
  - Border Line：`#E8E3DA`
- **字體**：`Cormorant Garamond` / `Noto Serif TC`（酒名、蒸餾廠印章標題）+ `Inter` / `Noto Sans TC`（內文與 `tabular-nums` 數據）。
- **三頁式底部膠囊導覽列**：`[ 威士忌圖鑑 | 時間軸 | 產區地圖 ]` + 右側懸浮相機圓鈕（FAB）。

---

## 2. 核心功能

### 2.1 威士忌圖鑑（Library Feed）
- 即時全文搜尋（酒款中英名、蒸餾廠、裝瓶商 OB/IB、產國與產區、類別、用桶、桶號、工藝標籤、風味標籤、Nose/Palate/Finish、同行夥伴、地點、那晚的一句話）。
- 一鍵篩選「♡ 收藏」、互動式點擊工藝標籤（`#原酒` `#單桶` `#非冷凝過濾` `#泥煤` `#雪莉炸彈` `#獨立裝瓶`）與產國篩選。
- 每張酒卡呈現：酒名、蒸餾廠、產國／產區、年份（或 NAS）・ABV・用桶・PPM、6 軸風味雷達圖、風味標籤雲、實拍照片、Dram Moment 品飲記憶條與心得。

### 2.2 AI 雙模式掃描（Gemini Structured Output）
1. **模式 A：酒標辨識（單瓶或 Flight 多瓶 1–5 支，支援正標＋背標）** `/api/scan`
   - 自動萃取：`bottle_name`, `bottle_en`, `distillery`, `bottler (OB / IB)`, `country_code`, `region`, `whisky_type`, `age_statement`, `cask_type`, `cask_number`, `abv`, `ppm`, `style_tags`, `serving_style`, `food_pairing`, `flavor_scores (6軸)`, `flavor_tags (中/英)`, `nose_notes`, `palate_notes`, `finish_notes`, `distillery_story`。
   - 支援 Phase 2 `/api/enrich-whisky`（查 `whisky_catalog_cache` → 未命中以 Gemini + Google Search Grounding 補齊精確用桶、PPM、年份與來源）。
2. **模式 B：酒吧酒單秒掃推薦（Bar Menu Scan）** `/api/scan-menu`
   - 拍攝 Whisky Bar 酒單／黑板，結合使用者個人風味輪廓（收藏平均 6 軸＋偏好桶型＋泥煤偏好）與已喝清單，輸出 Top 推薦、匹配度 `match_score (1-100)`、已喝標記與中英雙語推薦理由。

### 2.3 六維威士忌風味輪廓（Personal Taste Profile）
- 六大維度（`1.0 – 5.0`）：
  1. `peat`：泥煤煙燻 / Peat & Smoke
  2. `sherry`：雪莉果乾 / Sherry & Dried Fruit
  3. `oak`：橡木香草 / Oak & Vanilla
  4. `floral`：花果蜜甜 / Floral & Orchard
  5. `spice`：辛香穀物 / Spice & Malt
  6. `body`：酒體厚度 / Body & Finish
- 自動統計平均酒精度（ABV）、平均年份、最常喝產區、Top 2 風味維度與高頻標籤。

### 2.4 世界產國＋蘇格蘭六大產區探索地圖（Whisky Atlas）
- 支援切換 **蘇格蘭六大產區互動地圖**（Islay、Campbeltown、Speyside、Highland、Lowland、Islands）與 **世界威士忌產國總覽**（Scotland、Japan、Taiwan、USA、Ireland、India、Canada、Other）。
- 點擊產區高亮聚焦並於下方展開「蒸餾廠分組清單」，點擊任一酒款直接開啟詳情。

### 2.5 Dram Moment 品飲記憶卡與 PNG 分享圖匯出
- 記錄 `dram_with`（同行夥伴）、`dram_place`（酒吧／地點）、`dram_quote`（那晚的一句話），支援透過 HTML5 Canvas 一鍵匯出高質感 PNG 威士忌品飲卡（支援 Web Share API 與下載備援）。

### 2.6 中英雙語切換（繁中 / English）
- 全站介面、6 軸雷達標籤、風味與工藝標籤、推薦理由與 PNG 分享卡皆支援一鍵切換繁體中文 / 英文。
