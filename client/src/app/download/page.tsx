'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

interface FlagshipDistrict {
  zoneId: string;
  city: string;
  displayName: string;
  atmospherePreset: string;
  mapPath: string;
  pois: string[];
}

interface ClientManifest {
  engine: string;
  latestClientVersion: string;
  ageRating: string;
  apiBaseUrl: string;
  wsNativeUrl: string;
  supportedZonesCount: number;
  platforms: string[];
  android?: {
    packageName: string;
    minSdk: number;
    targetSdk: number;
    abi: string;
    graphicsApi: string;
    format: string;
    googlePlayUrl: string;
  };
  downloads?: {
    portalUrl: string;
    privacyPolicyUrl: string;
    accountDeletionUrl: string;
    termsUrl: string;
  };
  flagshipDistricts?: FlagshipDistrict[];
}

const WIN64_DOWNLOAD_URL =
  'https://d2fj75tq5nb4s1.cloudfront.net/builds/VidaLoca-UE58-Win64.zip';
const DISCORD_INVITE_URL =
  process.env.NEXT_PUBLIC_DISCORD_INVITE_URL ||
  'https://discord.gg/Fgd3esh3vy';

const CITY_PREVIEW_IMAGES: Record<string, string> = {
  madrid_centro: '/images/madrid-hero.jpg',
  puerto_banus: '/images/marbella-banus.jpg',
  barcelona_gotico: '/images/barcelona-chase.jpg',
  ibiza_daltvila: '/images/vidaloca-loading.png',
};

const DEFAULT_DISTRICTS: FlagshipDistrict[] = [
  {
    zoneId: 'madrid_centro',
    city: 'Madrid',
    displayName: 'Gran Vía Nocturnal Rain',
    atmospherePreset: 'nocturnal_rain',
    mapPath: '/Game/Maps/L_MadridCentro_GranVia',
    pois: ['pelea_clandestina', 'reparto', 'huir_calor', 'negocio_gris'],
  },
  {
    zoneId: 'puerto_banus',
    city: 'Marbella',
    displayName: 'Puerto Banús Golden Dusk',
    atmospherePreset: 'golden_dusk',
    mapPath: '/Game/Maps/L_Marbella_PuertoBanus',
    pois: ['sala_privada_vip', 'negocio_gris', 'huir_calor', 'networking'],
  },
  {
    zoneId: 'barcelona_gotico',
    city: 'Barcelona',
    displayName: 'Barrio Gótico & Las Ramblas',
    atmospherePreset: 'midnight_haze',
    mapPath: '/Game/Maps/L_Barcelona_GoticoRamblas',
    pois: ['carterista', 'pelea_clandestina', 'reparto', 'huir_calor'],
  },
  {
    zoneId: 'ibiza_daltvila',
    city: 'Ibiza',
    displayName: 'Marina Botafoch & Dalt Vila',
    atmospherePreset: 'balearic_neon',
    mapPath: '/Game/Maps/L_Ibiza_MarinaBotafoch',
    pois: [
      'sala_privada_vip',
      'contrabando_nocturno',
      'negocio_gris',
      'huir_calor',
    ],
  },
];

const CONFIGURED_API_BASE = (process.env.NEXT_PUBLIC_API_URL || '')
  .trim()
  .replace(/\/+$/, '')
  .replace(/\/api$/, '');
const FALLBACK_MANIFEST_URL =
  'https://vidaloca-api.nexusaiholding.com/api/client/manifest';

export default function DownloadPortalPage() {
  const [manifest, setManifest] = useState<ClientManifest | null>(null);
  const [status, setStatus] = useState<'loading' | 'online' | 'offline'>(
    'loading',
  );

  useEffect(() => {
    let active = true;
    const fetchManifestFrom = async (url: string) => {
      const res = await fetch(url);
      if (!res.ok) return null;
      const json = (await res.json()) as {
        success?: boolean;
        data?: ClientManifest;
      } & ClientManifest;
      return json.data ?? json;
    };

    const loadManifest = async () => {
      const candidates = CONFIGURED_API_BASE
        ? [`${CONFIGURED_API_BASE}/api/client/manifest`, FALLBACK_MANIFEST_URL]
        : ['/api/client/manifest', FALLBACK_MANIFEST_URL];

      for (const candidate of candidates) {
        try {
          const resolved = await fetchManifestFrom(candidate);
          if (resolved && typeof resolved.engine === 'string') {
            if (active) {
              setManifest(resolved);
              setStatus('online');
            }
            return;
          }
        } catch {
          // Try next manifest endpoint
        }
      }
      if (active) setStatus('offline');
    };
    void loadManifest();
    return () => {
      active = false;
    };
  }, []);

  const districts = manifest?.flagshipDistricts ?? DEFAULT_DISTRICTS;
  const packageName =
    manifest?.android?.packageName ?? 'com.nexusaiholding.vidaloca';

  return (
    <div className="min-h-screen bg-[#070709] text-zinc-100">
      <header className="sticky top-0 z-30 border-b border-zinc-800/70 bg-[#070709]/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-8">
          <div className="flex items-center gap-3">
            <Link href="/" className="flex items-center gap-3">
              <img
                src="/images/vidaloca-logo.png"
                alt="VidaLoca MMORPG"
                className="h-9 w-9 border border-amber-500/40 object-cover"
              />
              <span className="font-display text-2xl tracking-[0.22em] text-white">
                VIDALOCA
              </span>
            </Link>
            <span className="border border-rose-500/60 bg-rose-600/20 px-2 py-0.5 text-[10px] font-black uppercase tracking-widest text-rose-300">
              +18
            </span>
          </div>

          <nav className="hidden items-center gap-7 text-xs font-bold uppercase tracking-[0.18em] text-zinc-400 md:flex">
            <Link href="/" className="transition hover:text-white">
              Inicio
            </Link>
            <Link href="/#tienda" className="transition hover:text-amber-300">
              Tienda
            </Link>
            <Link href="/login" className="transition hover:text-white">
              Cuenta
            </Link>
            <a
              href={DISCORD_INVITE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#8ea1e1] transition hover:text-white"
            >
              Discord Oficial
            </a>
          </nav>

          <div className="flex items-center gap-3">
            <span
              className={`inline-flex items-center gap-2 border px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.18em] ${
                status === 'online'
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                  : status === 'offline'
                    ? 'border-rose-500/40 bg-rose-500/10 text-rose-300'
                    : 'border-amber-500/40 bg-amber-500/10 text-amber-300'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 ${
                  status === 'online'
                    ? 'bg-emerald-400'
                    : status === 'offline'
                      ? 'bg-rose-400'
                      : 'bg-amber-400'
                }`}
              />
              {status === 'online'
                ? 'SERVIDOR ONLINE'
                : status === 'offline'
                  ? 'ESTADO LOCAL'
                  : 'CONECTANDO'}
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-16 px-4 py-12 sm:px-8 sm:py-16">
        {/* Hero */}
        <section className="relative overflow-hidden border border-zinc-800 bg-[#0b0b0f]">
          <div className="h-0.5 w-full bg-gradient-to-r from-amber-500 via-amber-300 to-transparent" />
          <div className="grid gap-10 p-6 sm:p-10 lg:grid-cols-12 lg:items-center">
            <div className="space-y-5 lg:col-span-7">
              <div className="flex flex-wrap gap-2 text-[10px] font-bold uppercase tracking-[0.2em]">
                <span className="border border-amber-400/70 bg-amber-500/20 px-2.5 py-1 text-amber-200">
                  Alpha Técnica PC · Early Access
                </span>
                <span className="border border-rose-500/50 bg-rose-600/20 px-2.5 py-1 text-rose-300">
                  PEGI 18 · +18
                </span>
                <span className="border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-amber-300">
                  {manifest?.engine ?? 'Unreal Engine 5.8'}
                </span>
                <span className="border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-zinc-300">
                  v{manifest?.latestClientVersion ?? '0.3.0-beta.1'}
                </span>
                <span className="border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-emerald-300">
                  {manifest?.supportedZonesCount ?? 32} Distritos Activos
                </span>
              </div>

              <h1 className="font-display text-5xl uppercase leading-[0.9] tracking-wide text-white sm:text-7xl">
                Unreal Engine 5.8 · Cliente Nativo
              </h1>
              <p className="max-w-2xl text-sm leading-relaxed text-zinc-300 sm:text-base">
                Iluminación global Lumen, geometría Nanite, personajes
                MetaHuman, conducción realista Chaos Vehicles y mundo persistente
                en tiempo real sobre un servidor autoritativo único.
              </p>

              <div className="max-w-2xl border-l-2 border-amber-400 bg-amber-500/5 px-4 py-3 text-xs leading-relaxed text-zinc-200 sm:text-sm">
                <span className="font-bold text-amber-300">
                  Sin rodeos, esto es una alpha técnica jugable (4,82 GB en Win64):
                </span>{' '}
                login, combate, conducción y el backend del Casino ya están
                conectados. Ahora mismo estamos subiendo la actualización de
                arquitectura 3D, animaciones y VFX; avisamos de cada build nueva
                en{' '}
                <a
                  href={DISCORD_INVITE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-[#8ea1e1] underline underline-offset-2 transition hover:text-white"
                >
                  #anuncios en Discord
                </a>
                .
              </div>

              <div className="flex flex-wrap gap-3 pt-2">
                <a
                  href={WIN64_DOWNLOAD_URL}
                  className="bg-amber-500 px-6 py-3.5 text-xs font-black uppercase tracking-[0.2em] text-zinc-950 transition hover:bg-amber-400"
                >
                  Descargar Win64 Alpha (4,82 GB · ZIP)
                </a>
                <a
                  href={DISCORD_INVITE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="border border-[#5865F2]/70 bg-[#5865F2] px-6 py-3.5 text-xs font-black uppercase tracking-[0.2em] text-white transition hover:bg-[#4752c4]"
                >
                  Unirse al Discord Oficial
                </a>
                <Link
                  href="/login?mode=register"
                  className="border border-zinc-700 bg-zinc-950/90 px-6 py-3.5 text-xs font-bold uppercase tracking-[0.2em] text-zinc-200 transition hover:border-amber-400 hover:text-white"
                >
                  Crear Cuenta
                </Link>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="overflow-hidden border border-zinc-800">
                <img
                  src="/images/key-art-hero.png"
                  alt="VidaLoca MMORPG en Unreal Engine 5.8"
                  className="aspect-video w-full object-cover"
                />
              </div>
            </div>
          </div>
        </section>

        {/* Platform Release Cards */}
        <section id="plataformas" className="scroll-mt-24 space-y-6">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.26em] text-amber-400">
              Hoja de Ruta Multiplataforma
            </p>
            <h2 className="mt-1 font-display text-4xl uppercase tracking-wide text-white">
              Estado Real por Plataforma
            </h2>
          </div>

          <div className="grid gap-6 md:grid-cols-3">
            <div className="border border-sky-500/40 bg-[#0d0d12] p-6">
              <div className="mb-4 flex items-center justify-between gap-2">
                <div className="h-0.5 w-12 bg-sky-400" />
                <span className="border border-sky-400/50 bg-sky-500/15 px-2.5 py-0.5 text-[9px] font-black uppercase tracking-[0.2em] text-sky-300">
                  ALPHA TÉCNICA · WIN64
                </span>
              </div>
              <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-sky-400">
                Windows 64-bit · DirectX 12
              </p>
              <h3 className="mt-2 font-display text-3xl uppercase tracking-wide text-white">
                PC Master Build HD
              </h3>
              <ul className="mt-4 space-y-2 text-xs text-zinc-400">
                <li>
                  <strong className="text-zinc-200">Mínimo:</strong> GTX 1660 ·
                  16 GB RAM · 20 GB SSD
                </li>
                <li>
                  <strong className="text-zinc-200">Recomendado:</strong> RTX
                  3060 / RX 6700 XT · 1080p 60 FPS
                </li>
                <li>DirectX 12 SM6 con Lumen, Nanite y Chaos Vehicles</li>
                <li>Teclado/ratón y soporte nativo DualSense y Xbox</li>
              </ul>
              <a
                href={WIN64_DOWNLOAD_URL}
                className="mt-5 inline-block bg-sky-400 px-4 py-2.5 text-[10px] font-black uppercase tracking-[0.2em] text-zinc-950 transition hover:bg-sky-300"
              >
                Descargar ZIP (4,82 GB)
              </a>
            </div>

            <div className="border border-zinc-800 bg-[#0d0d12] p-6 opacity-85">
              <div className="mb-4 flex items-center justify-between gap-2">
                <div className="h-0.5 w-12 bg-amber-400" />
                <span className="border border-zinc-700 bg-zinc-900 px-2.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.2em] text-zinc-300">
                  PRÓXIMAMENTE
                </span>
              </div>
              <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-amber-400">
                macOS · Apple Silicon Metal
              </p>
              <h3 className="mt-2 font-display text-3xl uppercase tracking-wide text-white">
                Mac Metal Nativo
              </h3>
              <ul className="mt-4 space-y-2 text-xs text-zinc-400">
                <li>Pipeline Metal nativo planificado tras la beta Win64</li>
                <li>Objetivo: Apple Silicon M2 Pro o superior (16 GB RAM)</li>
                <li>Misma cuenta, progresión e inventario sincronizado</li>
                <li>Audio espacial de zona y mandos Bluetooth</li>
              </ul>
            </div>

            <div className="border border-zinc-800 bg-[#0d0d12] p-6 opacity-85">
              <div className="mb-4 flex items-center justify-between gap-2">
                <div className="h-0.5 w-12 bg-emerald-400" />
                <span className="border border-zinc-700 bg-zinc-900 px-2.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.2em] text-zinc-300">
                  Próximamente (en preparación)
                </span>
              </div>
              <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-400">
                Android · Vulkan Mobile
              </p>
              <h3 className="mt-2 font-display text-3xl uppercase tracking-wide text-white">
                Android · Próximamente
              </h3>
              <ul className="mt-4 space-y-2 text-xs text-zinc-400">
                <li>
                  En preparación: todavía no hay APK público ni enlace en Google
                  Play
                </li>
                <li>Paquete reservado: {packageName}</li>
                <li>Arquitectura ARM64-v8a con escalado dinámico</li>
                <li>Objetivo: Android 10+ (API 29) con mandos Bluetooth</li>
              </ul>
            </div>
          </div>
        </section>

        {/* Flagship Cities */}
        <section className="space-y-6">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.26em] text-amber-400">
              Escenarios HD
            </p>
            <h2 className="mt-1 font-display text-4xl uppercase tracking-wide text-white">
              Distritos Insignia en España
            </h2>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {districts.map((dist) => (
              <div
                key={dist.zoneId}
                className="overflow-hidden border border-zinc-800 bg-[#0d0d12]"
              >
                <img
                  src={
                    CITY_PREVIEW_IMAGES[dist.zoneId] ??
                    '/images/madrid-hero.jpg'
                  }
                  alt={dist.displayName}
                  className="aspect-video w-full object-cover"
                />
                <div className="space-y-1.5 p-5">
                  <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-amber-400">
                    {dist.city}
                  </p>
                  <h3 className="text-base font-bold text-white">
                    {dist.displayName}
                  </h3>
                  <p className="text-xs text-zinc-400">
                    {dist.pois.length} puntos estratégicos activos en el distrito.
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Legal Compliance Footer */}
        <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-zinc-800/80 pt-8 text-xs text-zinc-500">
          <span>
            Nexus AI Holding · VidaLoca MMORPG (+18) · {packageName}
          </span>
          <div className="flex flex-wrap gap-6">
            <a
              href={DISCORD_INVITE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#8ea1e1] transition hover:text-white"
            >
              Discord Oficial
            </a>
            <Link
              href="/privacy"
              className="transition hover:text-zinc-200"
            >
              Privacidad
            </Link>
            <Link
              href="/delete-account"
              className="text-rose-400 transition hover:underline"
            >
              Eliminar Cuenta y Datos
            </Link>
            <Link
              href="/terms"
              className="transition hover:text-zinc-200"
            >
              Términos (+18)
            </Link>
          </div>
        </footer>
      </main>
    </div>
  );
}
