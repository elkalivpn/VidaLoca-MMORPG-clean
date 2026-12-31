'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import AgeGateModal from '@/components/AgeGateModal';
import AuthModal from '@/components/AuthModal';
import PayPalStoreSection from '@/components/PayPalStoreSection';
import { useAuth } from '@/store/auth';
import type { PayPalStoreProduct } from '@/types/game';

type WorldCity = {
  id: string;
  tab: string;
  title: string;
  district: string;
  tag: string;
  image: string;
  description: string;
};

const DISCORD_INVITE_URL =
  process.env.NEXT_PUBLIC_DISCORD_INVITE_URL ||
  'https://discord.gg/Fgd3esh3vy';

function DiscordIcon({ className = 'h-3.5 w-3.5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
    </svg>
  );
}

const WORLD_CITIES: WorldCity[] = [
  {
    id: 'madrid',
    tab: 'Madrid',
    title: 'Madrid · Gran Vía',
    district: 'Centro Financiero · Sol · Castellana',
    tag: 'Capital · Calor Alto',
    image: '/images/madrid-hero.jpg',
    description:
      'Asfalto mojado bajo neones, atracos a convoyes financieros y persecuciones nocturnas entre las arterias del centro.',
  },
  {
    id: 'marbella',
    tab: 'Marbella',
    title: 'Marbella · Puerto Banús',
    district: 'Milla de Oro · Marina VIP',
    tag: 'Costa del Sol · +18',
    image: '/images/marbella-banus.jpg',
    description:
      'Superdeportivos frente al mar, clubes privados sin censura y operaciones de alto voltaje en el Mediterráneo.',
  },
  {
    id: 'barcelona',
    tab: 'Barcelona',
    title: 'Barcelona · Barrio Gótico',
    district: 'Las Ramblas · Puerto Olímpico',
    tag: 'Levante · Muy Alto',
    image: '/images/barcelona-chase.jpg',
    description:
      'Emboscadas callejeras en callejones históricos y fugas a alta velocidad esquivando bloqueos tácticos.',
  },
  {
    id: 'ibiza',
    tab: 'Ibiza',
    title: 'Ibiza · Marina Botafoch',
    district: 'Dalt Vila · Clubes VIP',
    tag: 'Baleares · +18',
    image: '/images/ibiza-marina.jpg',
    description:
      'Superclubes frente al Mediterráneo, operaciones nocturnas de alto voltaje y control de la isla tras el atardecer.',
  },
  {
    id: 'casino',
    tab: 'Gran Casino',
    title: 'Madrid · Gran Casino 3D',
    district: 'Salón VIP · Ruleta · Póker · Blackjack',
    tag: 'Alto Riesgo · +18',
    image: '/images/casino-luxury.jpg',
    description:
      'Mesas de ruleta, póker y blackjack con croupiers, reservas VIP y la tensión de apostarlo todo en pleno centro de Madrid.',
  },
];

const TRAILER_CLIPS = [
  {
    id: 'teaser-16x9',
    label: 'Teaser Oficial +18 (16:9)',
    src: '/clips/vidaloca-teaser-v3-16x9.mp4',
  },
  {
    id: 'reel-9x16',
    label: 'Reel Vertical +18 (9:16)',
    src: '/clips/vidaloca-reel-v3-9x16.mp4',
  },
];

const FACTIONS = [
  {
    index: '01',
    name: 'Policía Nacional',
    role: 'Orden Urbano',
    tagline: '«La ley tiene mi espalda»',
    cta: 'Elijo la Ley',
    barClass: 'bg-sky-400',
    roleClass: 'text-sky-400',
    btnClass:
      'border-sky-400/50 text-sky-300 hover:bg-sky-500 hover:text-zinc-950',
    perks: [
      'Patrullas de intervención rápida y sirenas',
      'Radar de distrito en tiempo real',
      'Recompensas por capturas en ciudad',
      'Escudo Anti-RDM garantizado',
    ],
  },
  {
    index: '02',
    name: 'Guardia Civil',
    role: 'Interceptación',
    tagline: '«No hay autopista que me escape»',
    cta: 'Elijo el Aire',
    barClass: 'bg-emerald-400',
    roleClass: 'text-emerald-400',
    btnClass:
      'border-emerald-400/50 text-emerald-300 hover:bg-emerald-500 hover:text-zinc-950',
    perks: [
      'Apoyo táctico y cercos interurbanos',
      'Control de accesos y aduanas portuarias',
      'Intercepción de fugas a alta velocidad',
      'Coordinación con Policía Nacional',
    ],
  },
  {
    index: '03',
    name: 'Sindicato',
    role: 'Calle & Mercado Negro',
    tagline: '«La calle tiene mi nombre»',
    cta: 'Elijo la Calle',
    barClass: 'bg-rose-500',
    roleClass: 'text-rose-400',
    btnClass:
      'border-rose-500/50 text-rose-300 hover:bg-rose-500 hover:text-white',
    perks: [
      'Golpes coordinados y rutas nocturnas',
      'Garajes clandestinos y mercado negro',
      'Secretos legendarios ocultos por el mapa',
      'Guerra fría por el control de distritos',
    ],
  },
  {
    index: '04',
    name: 'Gremio Empresarial',
    role: 'Imperio & Flotas',
    tagline: '«El dinero mueve la ciudad»',
    cta: 'Elijo el Imperio',
    barClass: 'bg-amber-400',
    roleClass: 'text-amber-400',
    btnClass:
      'border-amber-400/50 text-amber-300 hover:bg-amber-500 hover:text-zinc-950',
    perks: [
      'Rentas pasivas por distrito',
      'Clubes VIP y concesionarios exclusivos',
      'Acceso prioritario a mesas del Gran Casino 3D',
      'Flotas ejecutivas y comercio P2P',
    ],
  },
];

const ENGINE_PILLARS = [
  {
    label: 'Lumen & Nanite',
    title: 'Iluminación Cinematográfica',
    desc: 'Reflejos globales en tiempo real sobre asfalto mojado, neones dinámicos y arquitectura europea de alta densidad sin trucos visuales.',
  },
  {
    label: 'Chaos Vehicles',
    title: 'Conducción con Peso Real',
    desc: 'Suspensión física, transferencia de masas, derrapes en lluvia y soporte nativo para mandos DualSense, Xbox y Switch Pro.',
  },
  {
    label: 'Servidor Autoritativo',
    title: 'Economía Blindada',
    desc: 'Toda la economía, combates, inventarios y transacciones se validan en servidor en tiempo real, protegiendo tu progreso y el de tu clan.',
  },
  {
    label: 'Combate Limpio +18',
    title: 'Sin Armas de Pago',
    desc: 'Sin armas de pago ni ventajas en PvP. El armamento competitivo y los 12 secretos legendarios se desbloquean jugando; el VIP es transparente y puramente de apoyo/progresión PvE.',
  },
];

export default function HomePage() {
  const router = useRouter();
  const { token, player, refreshPlayer } = useAuth();
  const [mounted, setMounted] = useState(false);
  const [selectedCityId, setSelectedCityId] = useState('madrid');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [trailerOpen, setTrailerOpen] = useState(false);
  const [activeClipId, setActiveClipId] = useState(TRAILER_CLIPS[0].id);
  const [shareCopied, setShareCopied] = useState(false);

  const [ageModalOpen, setAgeModalOpen] = useState(false);
  const [ageVerified, setAgeVerified] = useState(false);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authInitialMode, setAuthInitialMode] = useState<'login' | 'register'>(
    'login',
  );
  const [referralCode, setReferralCode] = useState('');
  const [pendingProductNotice, setPendingProductNotice] = useState('');

  const activeCity =
    WORLD_CITIES.find((c) => c.id === selectedCityId) ?? WORLD_CITIES[0];
  const hasSession = mounted && Boolean(token);
  const sessionPlayer = mounted ? player : null;

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!trailerOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setTrailerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [trailerOpen]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const ref = params.get('ref')?.trim().toUpperCase();
    if (ref) {
      setReferralCode(ref);
      setAuthInitialMode('register');
      setAuthModalOpen(true);
    }
  }, []);

  useEffect(() => {
    if (token && !player) {
      void refreshPlayer();
    }
  }, [token, player, refreshPlayer]);

  function openAuth(mode: 'login' | 'register' = 'login', notice = '') {
    setAuthInitialMode(mode);
    setPendingProductNotice(notice);
    setAuthModalOpen(true);
    setMobileMenuOpen(false);
  }

  function handleLandingPayPalAuthRequired(product: PayPalStoreProduct) {
    const formattedPrice = product.amountEur.toLocaleString('es-ES', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    openAuth(
      'login',
      `Inicia sesión o crea tu cuenta para comprar ${product.name} (${formattedPrice} €) con PayPal.`,
    );
  }

  async function handleShareSite() {
    if (typeof window === 'undefined') return;
    const shareData = {
      title: 'VidaLoca MMORPG (+18)',
      text: 'España es tuya. Vívela. Mundo abierto en Unreal Engine 5.8.',
      url: window.location.origin,
    };
    try {
      if (navigator.share) {
        await navigator.share(shareData);
        return;
      }
      await navigator.clipboard.writeText(window.location.origin);
      setShareCopied(true);
      window.setTimeout(() => setShareCopied(false), 2400);
    } catch {
      // User cancelled share dialog
    }
  }

  const activeClip =
    TRAILER_CLIPS.find((c) => c.id === activeClipId) ?? TRAILER_CLIPS[0];

  function handleAuthSuccess() {
    setAuthModalOpen(false);
    const hadPendingProduct = Boolean(pendingProductNotice);
    setPendingProductNotice('');
    void refreshPlayer();
    if (typeof window !== 'undefined' && hadPendingProduct) {
      document.getElementById('tienda')?.scrollIntoView({ behavior: 'smooth' });
      return;
    }
    router.push('/download');
  }

  return (
    <div className="min-h-screen bg-[#070709] text-zinc-100 selection:bg-amber-500 selection:text-zinc-950">
      <AgeGateModal
        forceOpen={ageModalOpen}
        onClose={() => setAgeModalOpen(false)}
        onVerifiedChange={setAgeVerified}
      />

      <AuthModal
        open={authModalOpen}
        initialMode={authInitialMode}
        initialReferralCode={referralCode}
        notice={pendingProductNotice}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={handleAuthSuccess}
      />

      {trailerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-label="Avance en vídeo de VidaLoca MMORPG"
          onClick={() => setTrailerOpen(false)}
        >
          <div
            className="w-full max-w-4xl overflow-hidden border border-amber-500/40 bg-[#0b0b0f] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3.5">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-amber-400">
                  Teaser Oficial +18 · VidaLoca: España
                </p>
                <p className="text-xs text-zinc-400">
                  Avance conceptual oficial (+18). Capturas reales de conducción y gameplay en UE 5.8 próximamente.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTrailerOpen(false)}
                className="border border-zinc-700 px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-zinc-300 transition hover:border-amber-400 hover:text-white"
              >
                Cerrar ✕
              </button>
            </div>
            <video
              key={activeClip.src}
              src={activeClip.src}
              poster="/images/madrid-hero.jpg"
              controls
              autoPlay
              playsInline
              className="max-h-[72vh] w-full bg-black object-contain"
            />
            <div className="flex flex-wrap gap-2 border-t border-zinc-800 bg-[#070709] p-3">
              {TRAILER_CLIPS.map((clip) => (
                <button
                  key={clip.id}
                  type="button"
                  onClick={() => setActiveClipId(clip.id)}
                  className={`border px-3.5 py-2 text-[11px] font-bold uppercase tracking-[0.16em] transition ${
                    clip.id === activeClip.id
                      ? 'border-amber-400 bg-amber-500 text-zinc-950'
                      : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-600'
                  }`}
                >
                  {clip.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* FLOATING AAA NAVBAR */}
      <header className="fixed inset-x-0 top-0 z-40 border-b border-white/10 bg-[#070709]/70 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3.5 sm:px-8">
          <div className="flex shrink-0 items-center gap-3">
            <a href="#inicio" className="flex shrink-0 items-center gap-2.5 whitespace-nowrap">
              <img
                src="/images/vidaloca-logo.png"
                alt="VidaLoca MMORPG"
                className="h-9 w-9 shrink-0 border border-amber-500/40 object-cover"
              />
              <span className="font-display text-2xl tracking-[0.22em] text-white">
                VIDALOCA
              </span>
            </a>

            <button
              type="button"
              onClick={() => setAgeModalOpen(true)}
              title="Clasificación +18"
              className="shrink-0 whitespace-nowrap border border-rose-500/60 bg-rose-600/20 px-2 py-0.5 text-[10px] font-black uppercase tracking-widest text-rose-300 transition hover:bg-rose-600/35"
            >
              {ageVerified ? '+18 OK' : '+18'}
            </button>
          </div>

          <nav className="hidden items-center gap-7 text-[11px] font-bold uppercase tracking-[0.2em] text-zinc-300 lg:flex">
            <a href="#mundo" className="whitespace-nowrap transition hover:text-white">
              El Mundo
            </a>
            <a href="#facciones" className="whitespace-nowrap transition hover:text-white">
              Facciones
            </a>
            <a href="#motor" className="whitespace-nowrap transition hover:text-white">
              Motor
            </a>
            <a href="#tienda" className="whitespace-nowrap transition hover:text-amber-300">
              Tienda
            </a>
            <Link href="/download" className="whitespace-nowrap transition hover:text-white">
              Descargar
            </Link>
            <a
              href={DISCORD_INVITE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 whitespace-nowrap text-[#8ea1e1] transition hover:text-white"
            >
              <DiscordIcon className="h-3.5 w-3.5" />
              Discord
            </a>
          </nav>

          <div className="flex shrink-0 items-center gap-2.5">
            {hasSession && sessionPlayer ? (
              <Link
                href="/download"
                className="hidden shrink-0 items-center gap-2 whitespace-nowrap border border-zinc-700 bg-zinc-900/90 px-3.5 py-2 text-[11px] font-bold uppercase tracking-wider text-zinc-200 transition hover:border-amber-400 sm:inline-flex"
              >
                <span>{sessionPlayer.displayName}</span>
                <span className="text-amber-400">{sessionPlayer.vidaCoins} VC</span>
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => openAuth('login')}
                className="hidden shrink-0 whitespace-nowrap border border-zinc-700/80 bg-zinc-950/60 px-4 py-2 text-[11px] font-bold uppercase tracking-[0.18em] text-zinc-200 transition hover:border-amber-400 hover:text-white sm:inline-flex"
              >
                Entrar
              </button>
            )}

            <Link
              href="/download"
              className="shrink-0 whitespace-nowrap bg-amber-500 px-4 py-2 text-[11px] font-black uppercase tracking-[0.18em] text-zinc-950 transition hover:bg-amber-400 sm:px-5"
            >
              Descargar
            </Link>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-expanded={mobileMenuOpen}
              aria-label="Abrir menú"
              className="shrink-0 whitespace-nowrap border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-bold uppercase tracking-wider text-zinc-200 lg:hidden"
            >
              {mobileMenuOpen ? 'Cerrar' : 'Menú'}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="border-t border-zinc-800 bg-[#070709]/95 px-4 py-4 lg:hidden">
            <nav className="grid grid-cols-2 gap-2 text-xs font-bold uppercase tracking-wider">
              <a
                href="#mundo"
                onClick={() => setMobileMenuOpen(false)}
                className="border border-zinc-800 bg-zinc-900/80 px-3 py-2.5 text-zinc-200"
              >
                El Mundo
              </a>
              <a
                href="#facciones"
                onClick={() => setMobileMenuOpen(false)}
                className="border border-zinc-800 bg-zinc-900/80 px-3 py-2.5 text-zinc-200"
              >
                Facciones
              </a>
              <a
                href="#motor"
                onClick={() => setMobileMenuOpen(false)}
                className="border border-zinc-800 bg-zinc-900/80 px-3 py-2.5 text-zinc-200"
              >
                Motor
              </a>
              <a
                href="#tienda"
                onClick={() => setMobileMenuOpen(false)}
                className="border border-zinc-800 bg-zinc-900/80 px-3 py-2.5 text-amber-300"
              >
                Tienda
              </a>
              <a
                href={DISCORD_INVITE_URL}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setMobileMenuOpen(false)}
                className="col-span-2 inline-flex items-center justify-center gap-2 border border-[#5865F2]/50 bg-[#5865F2]/15 px-3 py-2.5 text-[#c7d0fb]"
              >
                <DiscordIcon className="h-4 w-4" />
                Unirse al Discord Oficial
              </a>
              <button
                type="button"
                onClick={() => openAuth('login')}
                className="col-span-2 border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-left text-zinc-200"
              >
                {hasSession && sessionPlayer
                  ? `${sessionPlayer.displayName} (${sessionPlayer.vidaCoins} VC)`
                  : 'Cuenta / Iniciar Sesión'}
              </button>
            </nav>
          </div>
        )}
      </header>

      <main>
        {/* 1. FULL-BLEED CINEMATIC HERO — FLAMENCA & SPORTS CAR BACKGROUND */}
        <section
          id="inicio"
          className="relative flex min-h-screen items-end overflow-hidden pt-20"
        >
          {/* Seamless full-bleed background artwork (no square frame or borders) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden bg-[#070709]"
          >
            {/* Ambient edge extension for wide desktop viewports */}
            <img
              src="/images/vidaloca-logo.png"
              alt=""
              className="h-full w-full scale-125 object-cover object-center opacity-40 blur-3xl"
            />

            {/* Mobile & tablet full-bleed crop centered on flamenca + car */}
            <img
              src="/images/vidaloca-logo.png"
              alt=""
              className="animate-kenburns absolute inset-0 h-full w-full object-cover object-[center_22%] opacity-85 lg:hidden"
            />

            {/* Desktop right-aligned full-height square with feathered left/right mask */}
            <div
              className="absolute inset-y-0 right-0 hidden h-full aspect-square lg:block"
              style={{
                maskImage:
                  'linear-gradient(to right, transparent 0%, rgba(0,0,0,0.65) 14%, black 30%, black 95%, transparent 100%)',
                WebkitMaskImage:
                  'linear-gradient(to right, transparent 0%, rgba(0,0,0,0.65) 14%, black 30%, black 95%, transparent 100%)',
              }}
            >
              <img
                src="/images/vidaloca-logo.png"
                alt="VidaLoca MMORPG — Portada oficial con deportivo y bailaora flamenca"
                className="animate-kenburns h-full w-full object-cover object-center opacity-95"
              />
            </div>

            {/* Readability obsidian scrims */}
            <div className="absolute inset-0 bg-gradient-to-t from-[#070709] via-[#070709]/45 to-[#070709]/55" />
            <div className="absolute inset-0 bg-gradient-to-r from-[#070709]/95 via-[#070709]/55 to-transparent" />
          </div>

          <div className="relative z-10 mx-auto w-full max-w-7xl px-4 pb-14 pt-28 sm:px-8 sm:pb-20">
            <div className="max-w-2xl space-y-6">
              <p className="text-[11px] font-bold uppercase tracking-[0.3em] text-amber-400">
                Unreal Engine 5.8 · Mundo Abierto +18 · 3ª Persona · España
              </p>

              <h1 className="font-display text-6xl uppercase leading-[0.88] tracking-wide text-white sm:text-8xl lg:text-[7.25rem]">
                España es tuya. Vívela.
              </h1>

              <p className="max-w-xl text-base leading-relaxed text-zinc-200 sm:text-lg">
                Madrid, Marbella, Barcelona e Ibiza en un único servidor
                persistente. Conduce con física real, pelea cuerpo a cuerpo,
                entra al Gran Casino 3D o domina la calle con tu facción.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                {hasSession ? (
                  <Link
                    href="/download"
                    className="bg-amber-500 px-8 py-4 text-xs font-black uppercase tracking-[0.22em] text-zinc-950 shadow-xl shadow-amber-500/20 transition hover:bg-amber-400"
                  >
                    Descargar Cliente Win64
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => openAuth('register')}
                    className="bg-amber-500 px-8 py-4 text-xs font-black uppercase tracking-[0.22em] text-zinc-950 shadow-xl shadow-amber-500/20 transition hover:bg-amber-400"
                  >
                    Acceso Anticipado Gratis
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setTrailerOpen(true)}
                  className="border border-white/25 bg-black/45 px-7 py-4 text-xs font-bold uppercase tracking-[0.22em] text-white backdrop-blur-md transition hover:border-amber-400 hover:bg-black/70"
                >
                  ▶ Ver Teaser Oficial +18
                </button>

                <button
                  type="button"
                  onClick={() => {
                    void handleShareSite();
                  }}
                  className="border border-zinc-700/80 bg-black/35 px-4 py-4 text-[11px] font-bold uppercase tracking-[0.18em] text-zinc-300 backdrop-blur-md transition hover:border-zinc-500 hover:text-white"
                >
                  {shareCopied ? 'Enlace copiado ✓' : 'Compartir'}
                </button>
              </div>

              <div className="pt-4 text-[10px] font-bold uppercase tracking-[0.25em] text-zinc-400">
                Windows 64-bit DX12 (Beta) &nbsp;·&nbsp; macOS Metal &amp;
                Android (Próximamente) &nbsp;·&nbsp; DualSense &amp; Xbox
              </div>
            </div>
          </div>
        </section>

        {/* 2. EL MUNDO — FULL-BLEED 4-CITY SHOWCASE */}
        <section
          id="mundo"
          className="border-t border-zinc-800/80 bg-[#070709] py-20"
        >
          <div className="mx-auto max-w-7xl px-4 sm:px-8">
            <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.28em] text-amber-400">
                  Escenarios Auténticos
                </p>
                <h2 className="mt-1 font-display text-4xl uppercase tracking-wide text-white sm:text-6xl">
                  Cuatro Ciudades. Un Solo Mapa Vivo.
                </h2>
              </div>
              <p className="max-w-sm text-xs leading-relaxed text-zinc-400">
                Viaja entre distritos sin perder tu progreso, flota ni estatus
                en el servidor.
              </p>
            </div>

            <div className="relative overflow-hidden border border-zinc-800 bg-[#0b0b0f]">
              <div className="relative min-h-[440px] w-full sm:min-h-[560px]">
                <img
                  key={activeCity.id}
                  src={activeCity.image}
                  alt={activeCity.title}
                  className="absolute inset-0 h-full w-full object-cover transition duration-700"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#070709] via-[#070709]/40 to-transparent" />
                <div className="absolute inset-0 bg-gradient-to-r from-[#070709]/85 via-transparent to-transparent" />

                <div className="relative z-10 flex min-h-[440px] flex-col justify-end p-6 sm:min-h-[560px] sm:p-10">
                  <div className="max-w-xl space-y-2.5">
                    <span className="inline-block border border-amber-500/40 bg-[#070709]/80 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.22em] text-amber-300 backdrop-blur-sm">
                      {activeCity.tag}
                    </span>
                    <h3 className="font-display text-4xl uppercase tracking-wide text-white sm:text-6xl">
                      {activeCity.title}
                    </h3>
                    <p className="text-xs font-semibold uppercase tracking-[0.2em] text-zinc-300">
                      {activeCity.district}
                    </p>
                    <p className="pt-1 text-sm leading-relaxed text-zinc-200">
                      {activeCity.description}
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 border-t border-zinc-800 bg-[#0b0b0f] sm:grid-cols-4">
                {WORLD_CITIES.map((city) => {
                  const isActive = city.id === activeCity.id;
                  return (
                    <button
                      key={city.id}
                      type="button"
                      onClick={() => setSelectedCityId(city.id)}
                      className={`border-b-2 px-5 py-4 text-left transition sm:border-b-0 sm:border-t-2 ${
                        isActive
                          ? 'border-amber-400 bg-zinc-900/90 text-white'
                          : 'border-transparent text-zinc-400 hover:bg-zinc-900/40 hover:text-zinc-200'
                      }`}
                    >
                      <span className="block font-display text-2xl uppercase tracking-wider">
                        {city.tab}
                      </span>
                      <span className="mt-0.5 block text-[10px] uppercase tracking-[0.18em] text-zinc-500">
                        {city.tag}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* 3. FACCIONES — EDITORIAL 4-COLUMN GRID */}
        <section
          id="facciones"
          className="border-t border-zinc-800/80 bg-[#09090d] py-20"
        >
          <div className="mx-auto max-w-7xl px-4 sm:px-8">
            <div className="mb-10">
              <p className="text-[11px] font-bold uppercase tracking-[0.28em] text-amber-400">
                Elige Tu Camino
              </p>
              <h2 className="mt-1 font-display text-4xl uppercase tracking-wide text-white sm:text-6xl">
                Cuatro Facciones. Una Sola Calle.
              </h2>
            </div>

            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {FACTIONS.map((faction) => (
                <div
                  key={faction.name}
                  className="flex flex-col justify-between border border-zinc-800 bg-[#0d0d12] p-6"
                >
                  <div>
                    <div className={`mb-5 h-0.5 w-12 ${faction.barClass}`} />
                    <p
                      className={`text-[10px] font-bold uppercase tracking-[0.22em] ${faction.roleClass}`}
                    >
                      {faction.index} · {faction.role}
                    </p>
                    <h3 className="mt-2 font-display text-3xl uppercase tracking-wide text-white">
                      {faction.name}
                    </h3>
                    <p className="mt-1.5 text-xs italic text-zinc-200">
                      {faction.tagline}
                    </p>
                    <ul className="mt-4 space-y-1.5 text-xs leading-relaxed text-zinc-400">
                      {faction.perks.map((perk) => (
                        <li key={perk}>· {perk}</li>
                      ))}
                    </ul>
                  </div>

                  {hasSession ? (
                    <Link
                      href="/download"
                      className={`mt-6 block border px-4 py-2.5 text-center text-[11px] font-black uppercase tracking-[0.18em] transition ${faction.btnClass}`}
                    >
                      {faction.cta}
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        openAuth(
                          'register',
                          `Crea tu cuenta gratis (+18) para unirte a ${faction.name}.`,
                        )
                      }
                      className={`mt-6 w-full border px-4 py-2.5 text-[11px] font-black uppercase tracking-[0.18em] transition ${faction.btnClass}`}
                    >
                      {faction.cta}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 4. MOTOR Y EXPERIENCIA */}
        <section
          id="motor"
          className="border-t border-zinc-800/80 bg-[#070709] py-20"
        >
          <div className="mx-auto max-w-7xl px-4 sm:px-8">
            <div className="mb-12 flex flex-col justify-between gap-4 md:flex-row md:items-end">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.28em] text-amber-400">
                  Arquitectura Nativa
                </p>
                <h2 className="mt-1 font-display text-4xl uppercase tracking-wide text-white sm:text-6xl">
                  Construido Sobre Unreal Engine 5.8
                </h2>
              </div>
              <Link
                href="/download"
                className="text-xs font-bold uppercase tracking-[0.2em] text-amber-400 transition hover:text-amber-300"
              >
                Ver requisitos y plataformas →
              </Link>
            </div>

            <div className="grid divide-y divide-zinc-800/80 border-y border-zinc-800/80 md:grid-cols-4 md:divide-x md:divide-y-0">
              {ENGINE_PILLARS.map((pillar) => (
                <div key={pillar.title} className="p-6 md:px-7 md:py-8">
                  <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-amber-400">
                    {pillar.label}
                  </p>
                  <h3 className="mt-2 font-display text-2xl uppercase tracking-wide text-white">
                    {pillar.title}
                  </h3>
                  <p className="mt-3 text-xs leading-relaxed text-zinc-400">
                    {pillar.desc}
                  </p>
                </div>
              ))}
            </div>

            <div className="mt-10 border border-zinc-800 bg-[#0b0b0f] p-6 sm:p-8">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-4">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-sky-400">
                    Requisitos PC Windows · DirectX 12
                  </p>
                  <h3 className="mt-1 font-display text-3xl uppercase tracking-wide text-white">
                    Beta Activa en Win64
                  </h3>
                </div>
                <span className="border border-zinc-700 bg-zinc-900 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-zinc-300">
                  macOS Apple Silicon &amp; Android Vulkan: Próximamente
                </span>
              </div>

              <div className="mt-5 grid gap-6 sm:grid-cols-2">
                <div className="space-y-1.5 text-xs text-zinc-400">
                  <p className="text-[11px] font-black uppercase tracking-[0.2em] text-zinc-200">
                    Mínimo
                  </p>
                  <p>· Windows 10 / 11 64-bit (DirectX 12)</p>
                  <p>· GPU: NVIDIA GTX 1660 / equivalente</p>
                  <p>· Memoria: 16 GB RAM · 20 GB SSD libre</p>
                </div>
                <div className="space-y-1.5 text-xs text-zinc-400">
                  <p className="text-[11px] font-black uppercase tracking-[0.2em] text-amber-300">
                    Recomendado (1080p 60 FPS)
                  </p>
                  <p>· Windows 11 64-bit · Lumen &amp; Nanite activos</p>
                  <p>· GPU: RTX 3060 / RX 6700 XT o superior</p>
                  <p>· Mando DualSense o Xbox compatible de forma nativa</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 5. TIENDA OFICIAL PAYPAL */}
        <PayPalStoreSection
          mode="landing"
          onRequireAuth={handleLandingPayPalAuthRequired}
        />

        {/* 6. CLOSING DOWNLOAD CALLOUT */}
        <section className="relative overflow-hidden border-t border-zinc-800/80 bg-[#0b0b0f] py-20">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-20"
          >
            <img
              src="/images/vidaloca-loading.png"
              alt=""
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#070709] via-[#070709]/80 to-[#070709]" />
          </div>

          <div className="relative z-10 mx-auto flex max-w-7xl flex-col items-start justify-between gap-8 px-4 sm:px-8 lg:flex-row lg:items-center">
            <div className="space-y-3">
              <p className="text-[11px] font-bold uppercase tracking-[0.28em] text-amber-400">
                Windows · macOS · Android
              </p>
              <h2 className="font-display text-5xl uppercase leading-[0.9] tracking-wide text-white sm:text-7xl">
                La calle no espera
              </h2>
              <p className="max-w-xl text-sm text-zinc-300">
                Prepara tu cuenta oficial, descarga el cliente nativo Unreal
                Engine 5.8 y entra en Madrid Gran Vía.
              </p>
            </div>

            <div className="flex flex-wrap gap-4">
              <Link
                href="/download"
                className="bg-amber-500 px-8 py-4 text-xs font-black uppercase tracking-[0.22em] text-zinc-950 transition hover:bg-amber-400"
              >
                Descargar Cliente UE 5.8
              </Link>
              <Link
                href="/login"
                className="border border-zinc-700 bg-zinc-950/90 px-7 py-4 text-xs font-bold uppercase tracking-[0.2em] text-white transition hover:border-amber-400"
              >
                Crear Cuenta
              </Link>
              <a
                href={DISCORD_INVITE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 border border-[#5865F2]/70 bg-[#5865F2] px-7 py-4 text-xs font-black uppercase tracking-[0.2em] text-white transition hover:bg-[#4752c4]"
              >
                <DiscordIcon className="h-4 w-4" />
                Unirse al Discord Oficial
              </a>
            </div>
          </div>
        </section>
      </main>

      {/* MINIMALIST LEGAL FOOTER */}
      <footer className="border-t border-zinc-800/80 bg-[#050507] py-10 text-xs text-zinc-500">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 px-4 sm:flex-row sm:items-center sm:px-8">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-display text-xl tracking-[0.2em] text-zinc-200">
              VIDALOCA
            </span>
            <span>·</span>
            <span>Nexus AI Holding · Solo adultos +18</span>
          </div>

          <div className="flex flex-wrap items-center gap-6">
            <button
              type="button"
              onClick={() => setAgeModalOpen(true)}
              className="font-semibold text-rose-400 transition hover:text-rose-300"
            >
              Clasificación +18
            </button>
            <Link href="/download" className="transition hover:text-zinc-200">
              Descargar
            </Link>
            <a
              href={DISCORD_INVITE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-[#8ea1e1] transition hover:text-white"
            >
              <DiscordIcon className="h-3.5 w-3.5" />
              Discord Oficial
            </a>
            <Link href="/login" className="transition hover:text-zinc-200">
              Cuenta
            </Link>
            <Link href="/terms" className="transition hover:text-zinc-200">
              Términos
            </Link>
            <Link href="/privacy" className="transition hover:text-zinc-200">
              Privacidad
            </Link>
            <Link
              href="/delete-account"
              className="transition hover:text-zinc-200"
            >
              Eliminar Cuenta
            </Link>
            <Link
              href="/download"
              className="text-zinc-400 transition hover:text-amber-300"
            >
              Cliente Nativo UE 5.8
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
