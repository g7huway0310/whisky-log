import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        surface: '#FFFFFF',
        canvas: '#F8F6F2',
        tagBg: '#EFECE6',
        ink: '#1C1917',
        ash: '#78716C',
        amberBrand: '#8B4513',
        caskDeep: '#2C1A0E',
        copper: '#B4432C',
        line: '#E8E3DA',
      },
      fontFamily: {
        serif: ['var(--font-cormorant)', 'var(--font-noto-serif-tc)', 'Georgia', 'serif'],
        sans: [
          'var(--font-inter)',
          '-apple-system',
          'BlinkMacSystemFont',
          '"PingFang TC"',
          '"Noto Sans TC"',
          'system-ui',
          'sans-serif',
        ],
      },
    },
  },
  plugins: [],
};

export default config;
