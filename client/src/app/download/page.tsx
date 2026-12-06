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

const CITY_PREVIEW_IMAGES: Record<string, string> = {
  madrid_centro: '/images/madrid-hero.jpg',
  puerto_banus: '/images/marbella-banus.jpg',
  barcelona_gotico: '/images/barcelona-chase.jpg',
  ibiza_daltvila: '/images/valencia-fleet.jpg',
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
  'https://vidaloca-mmorpg-clean-production.up.railway.app/api/client/manifest';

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
  const playUrl =
    manifest?.android?.googlePlayUrl ??
    'https://play.google.com/store/apps/details?id=com.nexusaiholding.vidaloca';

  return (
    <main className="min-h-screen bg-zinc-950 px-4 py-10 text-zinc-100 sm:px-6">
      <div className="mx-auto max-w-6xl space-y-10">
        {/* Top Bar */}
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800 pb-6">
          <div className="flex items-center gap-3">
            <img
              src="/images/vidaloca-logo.png"
              alt="VidaLoca MMORPG"
              className="h-11 w-11 rounded-xl border border-amber-500/40 object-cover"
            />
            <div>
              <p className="text-lg font-black tracking-wide text-white">
                VIDALOCA MMORPG (+18)
              </p>
              <p className="text-xs font-semibold uppercase tracking-widest text-rose-400">
                Cliente Nativo Unreal Engine 5.5 · Google Play &amp; Desktop
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-bold ${
                status === 'online'
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : status === 'offline'
                    ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                    : 'border-amber-500/40 bg-amber-500/15 text-amber-300'
              }`}
            >
              <span>
                {status === 'online'
                  ? 'API & /ws-native ONLINE'
                  : status === 'offline'
                    ? 'Manifest Cache Local'
                    : 'Verificando Backend...'}
              </span>
            </span>
            <Link
              href="/"
              className="rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2 font-bold text-zinc-200 transition hover:border-amber-400 hover:text-amber-300"
            >
              ← Portal Principal
            </Link>
          </div>
        </header>

        {/* Hero */}
        <section className="overflow-hidden rounded-3xl border border-zinc-800 bg-zinc-900/75 shadow-2xl">
          <div className="h-1.5 w-full bg-gradient-to-r from-rose-600 via-amber-500 to-emerald-500" />
          <div className="grid gap-8 p-6 sm:p-10 lg:grid-cols-12 lg:items-center">
            <div className="space-y-4 lg:col-span-7">
              <div className="flex flex-wrap gap-2 text-[11px] font-black uppercase tracking-wider">
                <span className="rounded bg-rose-600 px-2 py-0.5 text-white">
                  +18 PEGI / ESRB Mature
                </span>
                <span className="rounded border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-amber-300">
                  {manifest?.engine ?? 'Unreal Engine 5.5'}
                </span>
                <span className="rounded border border-sky-500/40 bg-sky-500/15 px-2.5 py-0.5 text-sky-300">
                  v{manifest?.latestClientVersion ?? '0.3.0-beta.1'}
                </span>
                <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-emerald-300">
                  {manifest?.supportedZonesCount ?? 32} Zonas en Vivo
                </span>
              </div>

              <h1 className="text-3xl font-black tracking-tight text-white sm:text-5xl">
                Fotorrealismo Urbano Español en{' '}
                <span className="bg-gradient-to-r from-rose-400 via-amber-300 to-amber-500 bg-clip-text text-transparent">
                  Unreal Engine 5.5
                </span>
              </h1>
              <p className="text-sm leading-relaxed text-zinc-300 sm:text-base">
                Iluminación global con Lumen, geometría Nanite, personajes
                MetaHuman, física de vehículos Chaos Vehicles y economía
                persistente conectada al mismo servidor autoritativo en
                Railway (PostgreSQL + Redis + WebSocket nativo <code>/ws-native</code>).
              </p>

              <div className="flex flex-wrap gap-3 pt-2">
                <a
                  href={playUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-xl bg-gradient-to-r from-emerald-400 to-emerald-500 px-5 py-3 text-xs font-black uppercase tracking-wider text-zinc-950 shadow-lg shadow-emerald-500/20 transition hover:from-emerald-300 hover:to-emerald-400"
                >
                  Google Play · {packageName}
                </a>
                <Link
                  href="/play"
                  className="rounded-xl border border-zinc-700 bg-zinc-950 px-5 py-3 text-xs font-bold uppercase tracking-wider text-zinc-200 transition hover:border-amber-400 hover:text-amber-300"
                >
                  Acceso Rápido Web
                </Link>
              </div>
            </div>

            <div className="lg:col-span-5">
              <img
                src="/images/madrid-hero.jpg"
                alt="Gran Vía Madrid Nocturno en Unreal Engine 5.5"
                className="aspect-video w-full rounded-2xl border border-zinc-800 object-cover shadow-xl"
              />
            </div>
          </div>
        </section>

        {/* Platform Release Cards */}
        <section className="grid gap-6 md:grid-cols-3">
          <div className="rounded-2xl border border-emerald-500/35 bg-zinc-900/75 p-6">
            <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-black uppercase text-emerald-300">
              Android · Google Play (AAB)
            </span>
            <h2 className="mt-3 text-xl font-black text-white">
              Android Vulkan Mobile
            </h2>
            <ul className="mt-3 space-y-1.5 text-xs text-zinc-300">
              <li>Paquete: {packageName}</li>
              <li>Arquitectura: ARM64-v8a (AAB firmado)</li>
              <li>SDK: Android 10+ (API 29) · Target API 35</li>
              <li>Gráficos: Vulkan SM5 + Escalado Dinámico 60 FPS</li>
            </ul>
          </div>

          <div className="rounded-2xl border border-sky-500/35 bg-zinc-900/75 p-6">
            <span className="rounded border border-sky-500/40 bg-sky-500/15 px-2 py-0.5 text-[10px] font-black uppercase text-sky-300">
              Windows 64-bit (DX12)
            </span>
            <h2 className="mt-3 text-xl font-black text-white">
              PC Master Build HD
            </h2>
            <ul className="mt-3 space-y-1.5 text-xs text-zinc-300">
              <li>RHI: DirectX 12 SM6 + TSR + VSM</li>
              <li>GPU recomendada: RTX 3060 / RX 6700 XT+</li>
              <li>Objetivos: 1080p 60 FPS (Medium) / 4K Ultra</li>
              <li>Controles: Teclado/Ratón + DualSense/Xbox</li>
            </ul>
          </div>

          <div className="rounded-2xl border border-zinc-700 bg-zinc-900/75 p-6">
            <span className="rounded border border-zinc-600 bg-zinc-800 px-2 py-0.5 text-[10px] font-black uppercase text-zinc-200">
              macOS Apple Silicon
            </span>
            <h2 className="mt-3 text-xl font-black text-white">
              Mac Metal SM6 Nativo
            </h2>
            <ul className="mt-3 space-y-1.5 text-xs text-zinc-300">
              <li>RHI: Metal SM6 nativo sin emulación</li>
              <li>Chip recomendado: Apple M2 Pro o superior</li>
              <li>Misma cuenta, progresión e inventario MMO</li>
              <li>Smartphone OS + Voz/Chat de zona en vivo</li>
            </ul>
          </div>
        </section>

        {/* Flagship Cities */}
        <section className="space-y-4">
          <div>
            <h2 className="text-2xl font-black text-white">
              4 Distritos Insignia HD (Fase 1–3)
            </h2>
            <p className="text-sm text-zinc-400">
              Cada ciudad se sincroniza con el viaje interurbano del servidor y
              carga su mapa UE 5.5 dedicado.
            </p>
          </div>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {districts.map((dist) => (
              <div
                key={dist.zoneId}
                className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/70"
              >
                <img
                  src={
                    CITY_PREVIEW_IMAGES[dist.zoneId] ??
                    '/images/madrid-hero.jpg'
                  }
                  alt={dist.displayName}
                  className="aspect-video w-full object-cover"
                />
                <div className="space-y-1.5 p-4">
                  <p className="text-[11px] font-black uppercase tracking-wider text-amber-400">
                    {dist.city} · {dist.zoneId}
                  </p>
                  <h3 className="text-sm font-black text-white">
                    {dist.displayName}
                  </h3>
                  <p className="text-[11px] text-zinc-400">
                    Mapa: <code>{dist.mapPath}</code>
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Google Play & Legal Compliance Footer */}
        <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-zinc-800 pt-6 text-xs text-zinc-400">
          <span>
            Nexus AI Holding · VidaLoca MMORPG (+18) · {packageName}
          </span>
          <div className="flex flex-wrap gap-4">
            <Link
              href="/privacy"
              className="font-semibold text-zinc-300 hover:text-amber-300"
            >
              Política de Privacidad
            </Link>
            <Link
              href="/delete-account"
              className="font-semibold text-rose-300 hover:underline"
            >
              Eliminar Cuenta y Datos (Google Play)
            </Link>
            <Link
              href="/terms"
              className="font-semibold text-zinc-300 hover:text-amber-300"
            >
              Términos (+18)
            </Link>
          </div>
        </footer>
      </div>
    </main>
  );
}
