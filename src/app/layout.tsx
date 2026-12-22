import type { Metadata, Viewport } from 'next';
import { Outfit, Manrope, JetBrains_Mono, Noto_Sans_Devanagari } from 'next/font/google';
import './globals.css';
import { AppProvider } from '@/context/AppContext';

const outfit = Outfit({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-outfit',
  display: 'swap',
});

const manrope = Manrope({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-manrope',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

const notoSansDevanagari = Noto_Sans_Devanagari({
  subsets: ['devanagari'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-noto-devanagari',
  display: 'swap',
});

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  themeColor: '#0f5238',
  viewportFit: 'cover',
};

const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
  (process.env.VERCEL_URL
    ? `https://${process.env.VERCEL_URL}`
    : 'https://mausam-vaani.vercel.app');

const siteTitle = 'Mausam Vaani — Multimodal Weather & Agri-Advisory Platform';
const siteDescription =
  'Hyperlocal bilingual (Hindi & English) weather forecasting, ICAR-grounded crop advisory, soil water balance, voice copilot, and NDMA CAP early-warning platform for Indian agriculture.';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: siteTitle,
    template: '%s | Mausam Vaani',
  },
  description: siteDescription,
  applicationName: 'Mausam Vaani',
  keywords: [
    'Mausam Vaani',
    'Indian agriculture',
    'weather advisory',
    'agromet',
    'NDMA CAP alerts',
    'soil water balance',
    'crop advisory',
    'Hindi weather app',
  ],
  icons: {
    icon: '/images/logo.png',
    apple: '/images/logo.png',
  },
  openGraph: {
    type: 'website',
    locale: 'en_IN',
    alternateLocale: ['hi_IN'],
    url: '/',
    siteName: 'Mausam Vaani',
    title: siteTitle,
    description: siteDescription,
    images: [
      {
        url: '/images/og-preview.jpg',
        width: 1200,
        height: 630,
        alt: siteTitle,
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: siteTitle,
    description: siteDescription,
    images: ['/images/og-preview.jpg'],
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${outfit.variable} ${manrope.variable} ${jetbrainsMono.variable} ${notoSansDevanagari.variable}`}>
      <body className="bg-background text-on-surface antialiased min-h-screen">
        <AppProvider>
          {children}
        </AppProvider>
      </body>
    </html>
  );
}
