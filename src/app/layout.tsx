import type { Metadata, Viewport } from 'next';
import { Cormorant_Garamond, Inter, Noto_Serif_TC } from 'next/font/google';
import { LangProvider } from '@/components/LangProvider';
import './globals.css';

const cormorant = Cormorant_Garamond({
  subsets: ['latin'],
  weight: ['600', '700'],
  variable: '--font-cormorant',
  display: 'swap',
});

const notoSerifTc = Noto_Serif_TC({
  subsets: ['latin'],
  weight: ['500', '700'],
  variable: '--font-noto-serif-tc',
  display: 'swap',
});

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-inter',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'WhiskyLog — 個人威士忌風味圖鑑與品飲日誌',
  description:
    '以照片為先、AI 驅動的個人威士忌圖鑑。拍下酒標或酒吧酒單，自動解析年份、用桶、PPM 與六維風味雷達，記錄蘇格蘭六大產區與世界威士忌探索足跡。',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'WhiskyLog',
  },
};

export const viewport: Viewport = {
  themeColor: '#2C1A0E',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="zh-Hant"
      className={`${cormorant.variable} ${notoSerifTc.variable} ${inter.variable}`}
    >
      <body className="font-sans bg-canvas text-ink min-h-screen selection:bg-amberBrand/20 selection:text-caskDeep">
        <LangProvider>{children}</LangProvider>
      </body>
    </html>
  );
}
