import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'WhiskyLog — Personal Whisky Tasting Journal',
    short_name: 'WhiskyLog',
    description: 'AI-powered whisky bottle scanner, 6-axis flavor radar & distillery atlas.',
    start_url: '/',
    display: 'standalone',
    background_color: '#F8F6F2',
    theme_color: '#2C1A0E',
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
      },
    ],
  };
}
