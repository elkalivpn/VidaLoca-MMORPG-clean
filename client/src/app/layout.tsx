import type { Metadata, Viewport } from 'next';
import PwaRegistrar from '@/components/PwaRegistrar';
import './globals.css';

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL || 'https://vidaloca.nexusaiholding.com';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: 'VidaLoca MMORPG (+18) — Mundo Abierto 3D en España a 60 FPS',
  description:
    'VidaLoca MMORPG (+18): juego mundo abierto 3D en navegador sin descargas (60 FPS). Alternativa a GTA Online y OneState RP en Madrid, Marbella, Barcelona y Valencia con mandos PS5/Xbox/Switch, Modo Pasivo Anti-RDM y Chat E2EE.',
  keywords: [
    'VidaLoca MMORPG',
    'juego mundo abierto 3D navegador',
    'alternativa GTA Online OneState RP',
    'open world RP browser game',
    '60 FPS Web 3D MMORPG',
    'PS5 Xbox Switch controller browser game',
    'juego online españa +18',
    'MMORPG adultos navegador',
    'drift 3D españa',
    'GTA RP sin descargas PWA',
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
    title: 'VidaLoca MMORPG (+18) — España es tuya · 60 FPS Sin Descargas',
    description:
      'Open world RP browser game en España (+18): 60 FPS Web 3D & PWA, soporte nativo para mandos PS5/Xbox/Switch, Escudo Anti-RDM, Chat E2EE, conducción con drift, 78 misiones, Mercado P2P y Club VIP.',
    url: SITE_URL,
    siteName: 'VidaLoca MMORPG (+18)',
    locale: 'es_ES',
    alternateLocale: ['en_US'],
    type: 'website',
    images: [
      {
        url: '/images/vidaloca-logo.png',
        width: 1200,
        height: 630,
        alt: 'VidaLoca MMORPG (+18) — Logotipo Oficial',
      },
      {
        url: '/images/vidaloca-loading.png',
        width: 1200,
        height: 630,
        alt: 'VidaLoca MMORPG (+18) — Asfalto Nocturno y Moto',
      },
      {
        url: '/images/madrid-hero.jpg',
        width: 1200,
        height: 630,
        alt: 'VidaLoca MMORPG (+18) — Mundo Abierto 3D en España',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'VidaLoca MMORPG (+18) — Mundo Abierto 3D a 60 FPS en Navegador',
    description:
      'Alternativa a GTA Online y OneState RP sin descargas: juega gratis en 1 clic a 60 FPS con mando PS5, Xbox o Switch, Zero Pay-to-Win y Chat E2EE.',
    images: ['/images/vidaloca-logo.png', '/images/madrid-hero.jpg'],
  },
};

const STRUCTURED_DATA = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'VideoGame',
      '@id': `${SITE_URL}/#videogame`,
      name: 'VidaLoca MMORPG (+18)',
      alternateName: ['VidaLoca RP', 'VidaLoca Open World 3D'],
      description:
        'MMORPG de mundo abierto 3D (+18) ambientado en España, jugable gratis en navegador y PWA a 60 FPS sin descargas pesadas, con soporte nativo para mandos PS5, Xbox y Switch, Modo Pasivo Anti-RDM y chat cifrado E2EE.',
      url: SITE_URL,
      image: `${SITE_URL}/images/madrid-hero.jpg`,
      genre: ['MMORPG', 'Open World', 'Action', 'Roleplay', 'Racing'],
      gamePlatform: [
        'Web Browser',
        'Progressive Web App (PWA)',
        'Windows',
        'macOS',
        'Linux',
        'Android',
        'iOS',
      ],
      applicationCategory: 'Game',
      operatingSystem: 'Web, Windows, macOS, Linux, Android, iOS',
      contentRating: 'PEGI 18 / +18',
      inLanguage: ['es', 'en'],
      playMode: ['MultiPlayer', 'CoOp', 'SinglePlayer'],
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'EUR',
        availability: 'https://schema.org/InStock',
        url: `${SITE_URL}/play`,
      },
    },
    {
      '@type': 'SoftwareApplication',
      '@id': `${SITE_URL}/#software`,
      name: 'VidaLoca MMORPG Web 3D & PWA',
      operatingSystem: 'Windows, macOS, Linux, Android, iOS, Web Browser',
      applicationCategory: 'GameApplication',
      url: SITE_URL,
      downloadUrl: `${SITE_URL}/download`,
      featureList: [
        '60 FPS Web 3D engine with instant 1-click guest play',
        'Native PS5 DualSense, Xbox and Nintendo Switch controller support',
        'Zero Pay-to-Win balance with Anti-RDM Passive Mode and Safe Zones',
        'End-to-End Encrypted (E2EE) browser chat using ECDH P-256 and AES-256-GCM',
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
      name: 'Tienda Oficial VidaLoca MMORPG (PayPal Checkout)',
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
    {
      '@type': 'FAQPage',
      '@id': `${SITE_URL}/#faq`,
      mainEntity: [
        {
          '@type': 'Question',
          name: '¿Cómo jugar gratis a VidaLoca MMORPG sin descargar gigas?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Pulsa "Jugar Gratis Ya (Invitado)" en el portal superior para entrar al mundo abierto 3D de España en el navegador a 60 FPS en segundos, o instala la App PWA en 1 clic.',
          },
        },
        {
          '@type': 'Question',
          name: '¿Es compatible con mandos de PS5, Xbox y Nintendo Switch?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Sí. VidaLoca soporta de forma nativa mandos PS5 DualSense, Xbox Wireless/USB y Nintendo Switch Pro por USB o Bluetooth tanto en PC como en móviles Android e iOS.',
          },
        },
        {
          '@type': 'Question',
          name: '¿VidaLoca MMORPG es Pay-to-Win o permite RDM abusivo?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'No. Mantiene política Zero Pay-to-Win en combate y cuenta con Escudo Anti-RDM, Modo Pasivo activable y Zonas Seguras protegidas en cada ciudad.',
          },
        },
        {
          '@type': 'Question',
          name: '¿Cómo funciona el Chat Cifrado E2EE en el navegador?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Los mensajes privados utilizan criptografía de extremo a extremo (ECDH P-256 + AES-256-GCM) ejecutada directamente en tu navegador para proteger tu privacidad.',
          },
        },
      ],
    },
  ],
};

export const viewport: Viewport = {
  themeColor: '#f59e0b',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="es">
      <body>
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
