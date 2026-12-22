import type { Metadata, Viewport } from 'next';
// Fonts are bundled with the site (no calls to Google Fonts).
import '@fontsource/bebas-neue/400.css';
import '@fontsource/barlow/400.css';
import '@fontsource/barlow/500.css';
import '@fontsource/barlow/600.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/alfa-slab-one/400.css';
import { SHOP } from '@/lib/shop-info';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL(SHOP.siteUrl),
  title: 'DNA Motor Works | Honest Auto Repair in Chicago',
  description:
    'Auto repair in Chicago since 2019: diagnostics, brakes, oil changes, engine, transmission, AC and more. Request a free quote online.',
  openGraph: {
    title: 'DNA Motor Works | Honest Auto Repair in Chicago',
    description: 'No-nonsense diagnostics. Honest pricing. Work that lasts. Request a free quote.',
    images: ['/og-image.jpg'],
    type: 'website',
  },
  icons: { icon: '/icon.png', apple: '/apple-icon.png' },
};

export const viewport: Viewport = { themeColor: '#101215', colorScheme: 'dark', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
