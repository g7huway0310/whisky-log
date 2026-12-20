# WhiskyLog

*Pour. Nose. Remember every dram.*

個人威士忌品飲圖書館、世界產國與蘇格蘭六大產區探索地圖、AI 酒標與酒吧酒單推薦工具。

## 技術棧

- **Framework**: Next.js 15 (App Router) + React 19 + TypeScript
- **Styling**: Tailwind CSS
- **Database & Auth**: Supabase (PostgreSQL + RLS + Supabase Storage)
- **AI**: Google Gemini API (Structured Output + Google Search Grounding)
- **Photo & Location**: Client-side Canvas compression + `exifr` EXIF shooting time/GPS + Reverse Geocoding

## 快速開始

### 1. 本機體驗（內建互動展示模式）
尚未設定 Supabase 時也會自動進入互動展示模式（預載 6 款經典威士忌，可直接操作搜尋、篩選、6 軸雷達編輯、蘇格蘭產區地圖、時間軸與 PNG 分享卡匯出）：

```bash
npm install
npm run dev
```

開啟 http://localhost:3000 。

### 2. 連接 Supabase 與 Gemini（正式雲端模式）
1. 在 [Supabase](https://supabase.com/) 建立新專案，到 **SQL Editor** 貼上執行 `supabase/schema.sql`。
2. 複製環境變數範本並填入憑證：
   ```bash
   cp .env.example .env.local
   ```
   填入：
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `GEMINI_API_KEY`
3. 啟動開發伺服器或推送到 GitHub 後連接 Vercel 部署。

## Scripts

- `npm run dev` — 啟動本機開發伺服器
- `npm run build` — 正式環境建置
- `npm run typecheck` — TypeScript 型別檢查
- `npm run lint` — ESLint 檢查
