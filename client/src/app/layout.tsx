import type { Metadata, Viewport } from 'next';
import { Bebas_Neue, Inter } from 'next/font/google';
import PwaRegistrar from '@/components/PwaRegistrar';
import './globals.css';

const bebasNeue = Bebas_Neue({
  weight: '400',
  subsets: ['latin'],
  variable: '--font-display',
  display: 'swap',
});

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
});

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL || 'https://vidaloca.nexusaiholding.com';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: 'VidaLoca MMORPG (+18) — Mundo Abierto en España · Unreal Engine 5.5',
  description:
    'VidaLoca MMORPG (+18): mundo abierto persistente ambientado en Madrid, Marbella, Barcelona y Valencia sobre Unreal Engine 5.5 para Windows, macOS y Android.',
  keywords: [
    'VidaLoca MMORPG',
    'mundo abierto españa',
    'MMORPG Unreal Engine 5.5',
    'videojuego mundo abierto +18',
    'roleplay españa',
    'Madrid Gran Via videojuego',
    'Marbella Puerto Banus juego',
    'cliente nativo Unreal Engine 5',
  ],
  alternates: {
    canonical: '/',
    languages: {
      'es-ES': '/',
      es: '/',
      en: '/',
      'x-default': '/',
    },
  },
  manifest: '/manifest.json',
  icons: {
    icon: [
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: '/icons/icon-192.png',
  },
  openGraph: {
    title: 'VidaLoca MMORPG (+18) — España es tuya · Unreal Engine 5.5',
    description:
      'Mundo abierto persistente en España (+18): Madrid, Marbella, Barcelona y Valencia con iluminación Lumen, física realista de conducción, facciones y economía viva.',
    url: SITE_URL,
    siteName: 'VidaLoca MMORPG (+18)',
    locale: 'es_ES',
    alternateLocale: ['en_US'],
    type: 'website',
    images: [
      {
        url: '/images/key-art-hero.png',
        width: 1920,
        height: 1080,
        alt: 'VidaLoca MMORPG (+18) — Key Art Oficial',
      },
      {
        url: '/images/madrid-hero.jpg',
        width: 1200,
        height: 630,
        alt: 'VidaLoca MMORPG (+18) — Madrid Gran Vía',
      },
      {
        url: '/images/marbella-banus.jpg',
        width: 1200,
        height: 630,
        alt: 'VidaLoca MMORPG (+18) — Marbella Puerto Banús',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'VidaLoca MMORPG (+18) — Mundo Abierto en España',
    description:
      'Mundo abierto en Madrid, Marbella, Barcelona y Valencia sobre Unreal Engine 5.5 para Windows, macOS y Android.',
    images: ['/images/key-art-hero.png', '/images/madrid-hero.jpg'],
  },
};

const STRUCTURED_DATA = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'VideoGame',
      '@id': `${SITE_URL}/#videogame`,
      name: 'VidaLoca MMORPG (+18)',
      alternateName: ['VidaLoca', 'VidaLoca RP'],
      description:
        'MMORPG de mundo abierto (+18) ambientado en ciudades españolas sobre Unreal Engine 5.5, con servidor autoritativo persistente, facciones, economía viva y soporte nativo de mandos.',
      url: SITE_URL,
      image: `${SITE_URL}/images/key-art-hero.png`,
      genre: ['MMORPG', 'Open World', 'Action', 'Roleplay', 'Racing'],
      gamePlatform: ['Windows', 'macOS', 'Android', 'Web Preview'],
      applicationCategory: 'Game',
      operatingSystem: 'Windows 10/11, macOS Apple Silicon, Android 10+',
      contentRating: 'PEGI 18 / +18',
      inLanguage: ['es', 'en'],
      playMode: ['MultiPlayer', 'CoOp'],
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'EUR',
        availability: 'https://schema.org/InStock',
        url: `${SITE_URL}/download`,
      },
    },
    {
      '@type': 'SoftwareApplication',
      '@id': `${SITE_URL}/#software`,
      name: 'VidaLoca MMORPG — Cliente Nativo UE 5.5',
      operatingSystem: 'Windows 64-bit (DX12), macOS (Metal), Android (Vulkan)',
      applicationCategory: 'GameApplication',
      url: SITE_URL,
      downloadUrl: `${SITE_URL}/download`,
      featureList: [
        'Unreal Engine 5.5 con iluminación global Lumen y geometría Nanite',
        'Física vehicular Chaos Vehicles con soporte nativo de DualSense y Xbox',
        'Facciones urbanas, economía persistente y equilibrio Zero Pay-to-Win',
        'Protección Anti-RDM, Modo Pasivo y Zonas Seguras en cada distrito',
      ],
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'EUR',
      },
    },
    {
      '@type': 'OfferCatalog',
      '@id': `${SITE_URL}/#catalog`,
      name: 'Tienda Oficial VidaLoca MMORPG (PayPal)',
      url: `${SITE_URL}/#tienda`,
      itemListElement: [
        {
          '@type': 'Offer',
          name: 'Pack 150 VidaCoins',
          price: '2.99',
          priceCurrency: 'EUR',
        },
        {
          '@type': 'Offer',
          name: 'Pack 400 VidaCoins',
          price: '6.99',
          priceCurrency: 'EUR',
        },
        {
          '@type': 'Offer',
          name: 'Club VIP VidaLoca (30 días)',
          price: '6.99',
          priceCurrency: 'EUR',
        },
        {
          '@type': 'Offer',
          name: 'Battle Pass Premium (Temporada Activa)',
          price: '4.99',
          priceCurrency: 'EUR',
        },
      ],
    },
  ],
};

export const viewport: Viewport = {
  themeColor: '#070709',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="es" className={`${bebasNeue.variable} ${inter.variable}`}>
      <body className="bg-[#070709] font-sans text-zinc-100 antialiased">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(STRUCTURED_DATA) }}
        />
        <PwaRegistrar />
        {children}
      </body>
    </html>
  );
}
