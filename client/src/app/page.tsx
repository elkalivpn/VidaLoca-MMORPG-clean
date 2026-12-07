'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import AgeGateModal from '@/components/AgeGateModal';
import CinematicBackdrop from '@/components/CinematicBackdrop';
import PayPalStoreSection, {
  PENDING_PAYPAL_PRODUCT_KEY,
} from '@/components/PayPalStoreSection';
import { api } from '@/lib/api';
import { useAuth } from '@/store/auth';
import type { PayPalStoreProduct, Player, User } from '@/types/game';

type AuthResult = {
  accessToken: string;
  refreshToken?: string;
  user?: (Partial<User> & { player?: Player | null }) | null;
};

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

type TrailerScene = {
  id: string;
  label: string;
  clip: string;
  poster: string;
  sceneIndex: number;
};

type WorldCity = {
  id: string;
  tab: string;
  name: string;
  zone: string;
  badge: string;
  heat: string;
  economy: string;
  image: string;
  description: string;
  sceneIndex: number;
};

type DownloadPlatform = {
  id: string;
  name: string;
  format: string;
  requirement: string;
  pwaGuide: string;
  pwaSteps: string[];
};

const TRAILER_SCENES: TrailerScene[] = [
  {
    id: 'trailer',
    label: 'Tráiler Oficial',
    clip: '/clips/vidaloca-trailer.mp4',
    poster: '/images/madrid-hero.jpg',
    sceneIndex: 0,
  },
  {
    id: 'madrid',
    label: 'Madrid',
    clip: '/clips/madrid-hero.mp4',
    poster: '/images/madrid-hero.jpg',
    sceneIndex: 0,
  },
  {
    id: 'marbella',
    label: 'Marbella',
    clip: '/clips/marbella-banus.mp4',
    poster: '/images/marbella-banus.jpg',
    sceneIndex: 1,
  },
  {
    id: 'barcelona',
    label: 'Barcelona',
    clip: '/clips/barcelona-chase.mp4',
    poster: '/images/barcelona-chase.jpg',
    sceneIndex: 2,
  },
  {
    id: 'valencia',
    label: 'Valencia',
    clip: '/clips/valencia-fleet.mp4',
    poster: '/images/valencia-fleet.jpg',
    sceneIndex: 3,
  },
];

const ADVANTAGE_CARDS = [
  {
    icon: '⚡',
    title: '60 FPS sin descargas',
    badge: 'Web 3D + PWA',
    vs: 'vs 30 FPS y +100 GB de instalación',
    desc: 'Entra al distrito en 1 clic desde tu navegador o App PWA con físicas de derrape y carga instantánea.',
    accent: 'border-amber-500/40 bg-amber-950/15',
  },
  {
    icon: '🎮',
    title: 'Mandos PS5 / Xbox / Switch',
    badge: 'Soporte Nativo',
    vs: 'vs táctil forzado en OneState RP',
    desc: 'Conecta DualSense, Xbox o Switch Pro por USB/Bluetooth y pilota con precisión de consola en PC o móvil.',
    accent: 'border-sky-500/40 bg-sky-950/15',
  },
  {
    icon: '🛡️',
    title: 'Zero Pay-to-Win & Anti-RDM',
    badge: 'Juego Justo',
    vs: 'Modo Pasivo + Zonas Seguras',
    desc: 'Sin armas rotas de pago: activa Modo Pasivo cuando quieras explorar o refúgiate en Zonas Seguras.',
    accent: 'border-emerald-500/40 bg-emerald-950/15',
  },
  {
    icon: '🔐',
    title: 'Chat Ultra-Cifrado E2EE',
    badge: 'ECDH P-256 + AES-256-GCM',
    vs: 'Privacidad directa en navegador',
    desc: 'Negocia contratos de clan y rutas privadas con cifrado real de extremo a extremo sin intermediarios.',
    accent: 'border-fuchsia-500/40 bg-fuchsia-950/15',
  },
];

const WORLD_CITIES: WorldCity[] = [
  {
    id: 'madrid',
    tab: 'Madrid',
    name: 'Madrid · Gran Vía & Centro',
    zone: 'Gran Vía · Castellana · Sol',
    badge: 'Capital · Calor Alto',
    heat: 'Alto',
    economy: 'Banca & Blindados',
    image: '/images/madrid-hero.jpg',
    description:
      'Asfalto nocturno bajo lluvia, atracos a convoyes financieros y persecuciones entre túneles del centro.',
    sceneIndex: 0,
  },
  {
    id: 'marbella',
    tab: 'Marbella',
    name: 'Marbella · Puerto Banús',
    zone: 'Puerto Banús · Milla de Oro',
    badge: 'Costa del Sol · VIP',
    heat: 'Medio',
    economy: 'Yates & Casino +18',
    image: '/images/marbella-banus.jpg',
    description:
      'Superdeportivos frente al mar, clubes privados sin censura y mesas clandestinas de alto voltaje.',
    sceneIndex: 1,
  },
  {
    id: 'barcelona',
    tab: 'Barcelona',
    name: 'Barcelona · Barrio Gótico',
    zone: 'Las Ramblas · Puerto Olímpico',
    badge: 'Levante · Muy Alto',
    heat: 'Muy Alto',
    economy: 'Contrabando & Motos',
    image: '/images/barcelona-chase.jpg',
    description:
      'Emboscadas callejeras en callejones históricos y fugas a 280 km/h esquivando bloqueos tácticos.',
    sceneIndex: 2,
  },
  {
    id: 'valencia',
    tab: 'Valencia',
    name: 'Valencia · Ciudad de las Artes',
    zone: 'Explanada · Puerto de Carga',
    badge: 'Logística & Aire',
    heat: 'Alto',
    economy: 'Flotas & Helicópteros',
    image: '/images/valencia-fleet.jpg',
    description:
      'Despliegue de camiones de convoy, rutas portuarias y extracciones aéreas al crepúsculo.',
    sceneIndex: 3,
  },
  {
    id: 'galicia',
    tab: 'Galicia',
    name: 'Galicia · Rías Baixas',
    zone: 'A Coruña · Santiago · Ría de Vigo',
    badge: 'Atlántico · Nocturno',
    heat: 'Alto',
    economy: 'Navieras & Astilleros',
    image: '/images/barcelona-chase.jpg',
    description:
      'Planeadoras rápidas bajo la lluvia atlántica, descargas en muelles ocultos y pactos en la costa.',
    sceneIndex: 2,
  },
  {
    id: 'bilbao',
    tab: 'Bilbao',
    name: 'Bilbao · País Vasco',
    zone: 'Abando · La Concha · Ría',
    badge: 'Norte · Controlado',
    heat: 'Controlado',
    economy: 'Banca & Blindaje',
    image: '/images/madrid-hero.jpg',
    description:
      'Distrito financiero blindado, muelles industriales y rutas de alta velocidad por el Cantábrico.',
    sceneIndex: 0,
  },
  {
    id: 'ibiza',
    tab: 'Ibiza',
    name: 'Ibiza · Islas Baleares',
    zone: 'Dalt Vila · Marina Botafoch',
    badge: 'Mediterráneo · Club VIP',
    heat: 'Medio',
    economy: 'Megayates & Clubes',
    image: '/images/marbella-banus.jpg',
    description:
      'Noches electrónicas interminables, fiestas privadas offshore y tráfico de lujo entre calas.',
    sceneIndex: 1,
  },
  {
    id: 'canarias',
    tab: 'Canarias',
    name: 'Canarias · Puente Atlántico',
    zone: 'Las Palmas · Santa Cruz',
    badge: 'Zona Franca · Táctico',
    heat: 'Táctico',
    economy: 'Puertos & Puente Aéreo',
    image: '/images/valencia-fleet.jpg',
    description:
      'Conexión aérea tricontinental y carreteras volcánicas abiertas para derrapes y convoyes.',
    sceneIndex: 3,
  },
];

const FACTIONS = [
  {
    name: 'Policía Nacional',
    role: 'Orden Urbano',
    accent: 'border-sky-500/40 bg-sky-950/20 text-sky-300',
    desc: 'Patrullas 4x4, sirenas prioritarias, radar ampliado y bonos por detenciones en ciudad.',
  },
  {
    name: 'Guardia Civil',
    role: 'Interceptación',
    accent: 'border-emerald-500/40 bg-emerald-950/20 text-emerald-300',
    desc: 'Helicópteros de apoyo, control de autopistas, aduanas portuarias y precisión táctica.',
  },
  {
    name: 'Sindicato',
    role: 'Calle & Mercado Negro',
    accent: 'border-rose-500/40 bg-rose-950/20 text-rose-300',
    desc: 'Golpes relámpago, garajes clandestinos, rutas nocturnas y control del mercado negro.',
  },
  {
    name: 'Gremio Empresarial',
    role: 'Imperio & Flotas',
    accent: 'border-amber-500/40 bg-amber-950/20 text-amber-300',
    desc: 'Rentas pasivas por distrito, clubes nocturnos VIP, concesionarios y blindaje ejecutivo.',
  },
];

const DOWNLOAD_PLATFORMS: DownloadPlatform[] = [
  {
    id: 'windows',
    name: 'Windows',
    format: 'PWA · 60 FPS',
    requirement: 'Windows 10/11 · Chrome, Edge o Brave',
    pwaGuide:
      'En Chrome o Edge: pulsa "Instalar App PWA" o el icono de instalación en la barra de direcciones.',
    pwaSteps: [
      'Pulsa "Instalar App PWA Ahora" o el icono Instalar en la barra de Chrome/Edge.',
      'Abre VidaLoca en ventana propia desde el escritorio o menú Inicio.',
      'Juega con ratón/teclado o conecta tu mando PS5, Xbox o Switch por USB/Bluetooth.',
    ],
  },
  {
    id: 'macos',
    name: 'macOS',
    format: 'PWA · Dock',
    requirement: 'macOS 12+ · Safari, Chrome o Edge',
    pwaGuide:
      'En Safari: Archivo → "Añadir al Dock". En Chrome/Edge: instala la App PWA en 1 clic.',
    pwaSteps: [
      'En Safari abre Archivo → "Añadir al Dock" (o usa el botón Instalar en Chrome).',
      'Lanza VidaLoca directo desde tu Dock o Spotlight en ventana dedicada.',
      'Empareja DualSense, Xbox o Switch Pro por Bluetooth o juega con teclado/ratón.',
    ],
  },
  {
    id: 'linux',
    name: 'Linux',
    format: 'PWA · Web 3D',
    requirement: 'x86_64 · Chrome, Chromium o Brave',
    pwaGuide:
      'En Chromium/Chrome/Brave: haz clic en el icono de instalación de la barra de URL.',
    pwaSteps: [
      'Pulsa "Instalar VidaLoca" en la barra de direcciones sin paquetes adicionales.',
      'Fija la App Web 3D en tu lanzador de escritorio.',
      'Disfruta a 60 FPS con teclado/ratón o mando compatible.',
    ],
  },
  {
    id: 'android',
    name: 'Android',
    format: 'PWA · Móvil',
    requirement: 'Android 9+ · Chrome o Edge',
    pwaGuide:
      'En Chrome: toca "Instalar App PWA" o el menú (⋮) → "Instalar aplicación".',
    pwaSteps: [
      'Toca "Instalar App PWA Ahora" o menú (⋮) → "Instalar aplicación".',
      'Inicia desde tu pantalla de inicio en pantalla completa sin barras.',
      'Usa controles táctiles adaptativos o mando Bluetooth PS5/Xbox/Switch.',
    ],
  },
  {
    id: 'ios',
    name: 'iOS',
    format: 'PWA · Safari',
    requirement: 'iOS / iPadOS 15+ · Safari',
    pwaGuide:
      'En Safari: pulsa Compartir (□↑) → "Añadir a pantalla de inicio" en 1 toque.',
    pwaSteps: [
      'Abre VidaLoca en Safari y toca el botón Compartir (□↑).',
      'Elige "Añadir a pantalla de inicio" y confirma.',
      'Abre la App PWA y juega con controles táctiles o mando Bluetooth.',
    ],
  },
];

const FAQ_ITEMS = [
  {
    q: '¿Puedo jugar gratis sin descargar gigabytes?',
    a: 'Sí. Pulsa "Jugar Gratis Ya (Invitado)" para entrar directo en el mundo 3D a 60 FPS desde el navegador, o instala la App PWA ligera en 1 clic.',
  },
  {
    q: '¿Funciona con mandos de PS5, Xbox y Nintendo Switch?',
    a: 'Sí, incluye detección automática por USB o Bluetooth en PC, Mac y móviles Android/iOS, además de teclado/ratón y HUD táctil.',
  },
  {
    q: '¿Hay Pay-to-Win o RDM sin control como en otros RP?',
    a: 'No. El combate es Zero Pay-to-Win y dispones de Escudo Anti-RDM, Modo Pasivo activable y Zonas Seguras protegidas en todas las ciudades.',
  },
  {
    q: '¿Cómo protege mi privacidad el Chat Cifrado E2EE?',
    a: 'Los mensajes privados utilizan criptografía de extremo a extremo (ECDH P-256 + AES-256-GCM) ejecutada localmente en tu navegador.',
  },
  {
    q: '¿Cómo se acreditan las compras de PayPal y por qué es +18?',
    a: 'Las recargas de VidaCoins, Club VIP y Battle Pass usan PayPal Orders v2 con entrega automática al instante. El acceso está restringido a +18 por temática urbana adulta.',
  },
];

export default function HomePage() {
  const router = useRouter();
  const { token, player, setAuth, refreshPlayer } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [referralCode, setReferralCode] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [error, setError] = useState('');
  const [pendingProductNotice, setPendingProductNotice] = useState('');
  const [loading, setLoading] = useState(false);

  const [sceneIndex, setSceneIndex] = useState(0);
  const [selectedTrailerId, setSelectedTrailerId] = useState('trailer');
  const [trailerClipSrc, setTrailerClipSrc] = useState(
    '/clips/vidaloca-trailer.mp4',
  );
  const [trailerMuted, setTrailerMuted] = useState(true);
  const [cinemaPreview, setCinemaPreview] = useState(false);

  const [selectedCityId, setSelectedCityId] = useState('madrid');
  const [selectedPlatformId, setSelectedPlatformId] = useState('windows');
  const [selectedDownload, setSelectedDownload] =
    useState<DownloadPlatform | null>(null);
  const [deferredInstallPrompt, setDeferredInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [pwaStatusMsg, setPwaStatusMsg] = useState('');

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [ageModalOpen, setAgeModalOpen] = useState(false);
  const [ageVerified, setAgeVerified] = useState(false);

  const emailInputRef = useRef<HTMLInputElement | null>(null);
  const trailerVideoRef = useRef<HTMLVideoElement | null>(null);

  const activeTrailer =
    TRAILER_SCENES.find((t) => t.id === selectedTrailerId) ?? TRAILER_SCENES[0];
  const activeCity =
    WORLD_CITIES.find((c) => c.id === selectedCityId) ?? WORLD_CITIES[0];
  const activePlatform =
    DOWNLOAD_PLATFORMS.find((p) => p.id === selectedPlatformId) ??
    DOWNLOAD_PLATFORMS[0];

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const ref = params.get('ref')?.trim().toUpperCase();
    if (ref) {
      setReferralCode(ref);
      setMode('register');
    }

    const ua = window.navigator.userAgent.toLowerCase();
    if (/iphone|ipad|ipod/.test(ua)) setSelectedPlatformId('ios');
    else if (/android/.test(ua)) setSelectedPlatformId('android');
    else if (/mac os|macintosh/.test(ua)) setSelectedPlatformId('macos');
    else if (/linux/.test(ua)) setSelectedPlatformId('linux');

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredInstallPrompt(event as BeforeInstallPromptEvent);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    return () => {
      window.removeEventListener(
        'beforeinstallprompt',
        handleBeforeInstallPrompt,
      );
    };
  }, []);

  useEffect(() => {
    if (token && !player) {
      void refreshPlayer();
    }
  }, [token, player, refreshPlayer]);

  function getPostAuthDestination(): string {
    if (typeof window !== 'undefined') {
      const pendingProductId = sessionStorage.getItem(
        PENDING_PAYPAL_PRODUCT_KEY,
      );
      if (pendingProductId) {
        sessionStorage.removeItem(PENDING_PAYPAL_PRODUCT_KEY);
        return `/play?tab=mercado&subtab=paypal&product=${encodeURIComponent(pendingProductId)}`;
      }
    }
    return '/play';
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (
      mode === 'register' &&
      (password.length < 8 || !/^(?=.*[A-Za-z])(?=.*\d).+$/.test(password))
    ) {
      setError(
        'La contraseña debe tener al menos 8 caracteres e incluir una letra y un número.',
      );
      return;
    }
    if (mode === 'register' && !acceptedTerms) {
      setError(
        'Debes confirmar que eres mayor de 18 años (+18) y aceptar los Términos y Política de Privacidad.',
      );
      return;
    }
    setLoading(true);
    try {
      const data = (
        mode === 'login'
          ? await api.login({ email, password })
          : await api.register({
              email,
              username,
              password,
              displayName: username,
              acceptedTerms: true,
              isAdultConfirmed: true,
              ...(referralCode.trim()
                ? { referralCode: referralCode.trim().toUpperCase() }
                : {}),
            })
      ) as AuthResult;
      const nextPlayer = data.user?.player ?? null;
      const resolvedUser: User | null =
        data.user?.id && data.user?.role
          ? {
              id: data.user.id,
              email: data.user.email ?? email,
              username: data.user.username ?? username,
              role: data.user.role,
              isGuest: data.user.isGuest,
            }
          : null;
      setAuth(
        data.accessToken,
        nextPlayer,
        data.refreshToken ?? null,
        resolvedUser,
      );
      router.push(getPostAuthDestination());
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error de autenticación');
    } finally {
      setLoading(false);
    }
  }

  async function playAsGuest() {
    setError('');
    setLoading(true);
    try {
      const data = (await api.guestLogin({
        ...(referralCode.trim()
          ? { referralCode: referralCode.trim().toUpperCase() }
          : {}),
      })) as AuthResult;
      const nextPlayer = data.user?.player ?? null;
      const resolvedUser: User | null =
        data.user?.id && data.user?.role
          ? {
              id: data.user.id,
              email: data.user.email ?? '',
              username: data.user.username ?? 'invitado',
              role: data.user.role,
              isGuest: data.user.isGuest ?? true,
            }
          : null;
      setAuth(
        data.accessToken,
        nextPlayer,
        data.refreshToken ?? null,
        resolvedUser,
      );
      router.push(getPostAuthDestination());
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Error al entrar como invitado',
      );
    } finally {
      setLoading(false);
    }
  }

  function focusPortal(nextMode?: 'login' | 'register') {
    if (nextMode) setMode(nextMode);
    setMobileMenuOpen(false);
    document.getElementById('portal')?.scrollIntoView({ behavior: 'smooth' });
    window.setTimeout(() => {
      emailInputRef.current?.focus();
    }, 350);
  }

  function handleSelectTrailer(scene: TrailerScene) {
    setSelectedTrailerId(scene.id);
    setTrailerClipSrc(scene.clip);
    setSceneIndex(scene.sceneIndex);
  }

  function toggleTrailerMute() {
    setTrailerMuted((prev) => {
      const next = !prev;
      if (trailerVideoRef.current) {
        trailerVideoRef.current.muted = next;
      }
      return next;
    });
  }

  async function triggerPwaInstall() {
    setPwaStatusMsg('');
    if (!deferredInstallPrompt) {
      setSelectedDownload(activePlatform);
      setPwaStatusMsg(
        'Sigue la guía de 3 pasos de tu navegador o entra al instante en Web 3D.',
      );
      return;
    }
    try {
      await deferredInstallPrompt.prompt();
      const result = await deferredInstallPrompt.userChoice;
      if (result.outcome === 'accepted') {
        setPwaStatusMsg('✓ VidaLoca instalada como aplicación PWA.');
        setDeferredInstallPrompt(null);
      } else {
        setPwaStatusMsg(
          'Instalación cancelada. Puedes volver a intentarlo cuando quieras.',
        );
      }
    } catch {
      setSelectedDownload(activePlatform);
      setPwaStatusMsg(
        'Usa "Instalar / Añadir a inicio" en el menú de tu navegador.',
      );
    }
  }

  function handleLandingPayPalAuthRequired(product: PayPalStoreProduct) {
    setPendingProductNotice(
      `Inicia sesión o crea tu cuenta para comprar ${product.name} (${product.amountEur.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €) con PayPal.`,
    );
    focusPortal('login');
  }

  const passwordValid =
    password.length >= 8 && /^(?=.*[A-Za-z])(?=.*\d).+$/.test(password);

  return (
    <div className="relative min-h-screen text-zinc-100 selection:bg-amber-500 selection:text-zinc-950">
      <CinematicBackdrop
        activeIndex={sceneIndex}
        onIndexChange={setSceneIndex}
      />

      <AgeGateModal
        forceOpen={ageModalOpen}
        onClose={() => setAgeModalOpen(false)}
        onVerifiedChange={setAgeVerified}
      />

      {/* STICKY MINIMAL NAVBAR */}
      <header className="sticky top-0 z-30 border-b border-zinc-800/70 bg-zinc-950/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <a href="#portal" className="flex items-center gap-2.5">
              <img
                src="/images/vidaloca-logo.png"
                alt="VidaLoca MMORPG Logo"
                className="h-9 w-9 rounded-xl border border-amber-500/40 bg-zinc-900 object-cover shadow-lg shadow-amber-500/20"
              />
              <span className="text-base font-black tracking-wider text-white">
                VIDALOCA
              </span>
            </a>

            <button
              type="button"
              onClick={() => setAgeModalOpen(true)}
              title="Ver clasificación +18 y advertencias"
              className="inline-flex items-center gap-1 rounded-md border border-rose-500/60 bg-rose-600/90 px-2 py-0.5 text-[11px] font-black uppercase text-white transition hover:bg-rose-500"
            >
              <span>+18</span>
              <span className="hidden text-[9px] text-rose-100 sm:inline">
                {ageVerified ? 'OK' : 'Adultos'}
              </span>
            </button>
          </div>

          <nav className="hidden items-center gap-6 text-xs font-bold uppercase tracking-wider text-zinc-300 md:flex">
            <a href="#trailer" className="transition hover:text-amber-300">
              Tráiler
            </a>
            <a
              href="#tienda"
              className="text-amber-300 transition hover:text-amber-200"
            >
              💳 Tienda
            </a>
            <a href="#mundo" className="transition hover:text-amber-300">
              Mundo 3D
            </a>
            <a href="#descargas" className="transition hover:text-amber-300">
              App PWA
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <span className="hidden items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 lg:flex">
              <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
              España · 60 FPS
            </span>

            <button
              type="button"
              disabled={loading}
              onClick={() => {
                void playAsGuest();
              }}
              className="rounded-xl bg-gradient-to-r from-emerald-400 to-emerald-500 px-3.5 py-2 text-xs font-black uppercase tracking-wider text-zinc-950 shadow-lg shadow-emerald-500/25 transition hover:brightness-110 disabled:opacity-50"
            >
              ⚡ Jugar Gratis
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-expanded={mobileMenuOpen}
              aria-label="Abrir menú"
              className="rounded-xl border border-zinc-700 bg-zinc-900 px-2.5 py-2 text-xs font-bold text-zinc-200 md:hidden"
            >
              {mobileMenuOpen ? '✕' : '☰'}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="border-t border-zinc-800 bg-zinc-950/95 px-4 py-3 md:hidden">
            <nav className="grid grid-cols-2 gap-2 text-xs font-bold uppercase">
              {[
                { href: '#trailer', label: '🎬 Tráiler' },
                { href: '#tienda', label: '💳 Tienda' },
                { href: '#mundo', label: '🗺️ Mundo 3D' },
                { href: '#descargas', label: '📲 App PWA' },
              ].map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-zinc-200"
                >
                  {item.label}
                </a>
              ))}
            </nav>
          </div>
        )}
      </header>

      <main className="relative z-10">
        {/* HERO ABOVE THE FOLD */}
        <section
          id="portal"
          className="mx-auto grid max-w-7xl items-center gap-8 px-4 py-8 sm:px-6 lg:min-h-[calc(100vh-64px)] lg:grid-cols-12 lg:py-10"
        >
          {/* Left Column: Trailer Player + Headline + Primary CTA */}
          <div id="trailer" className="space-y-5 lg:col-span-7">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-wider">
              <span className="rounded-full border border-rose-500/50 bg-rose-600/20 px-3 py-1 text-rose-300">
                +18 Sin Censura
              </span>
              <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-3 py-1 text-amber-300">
                32 Distritos · 27 Ciudades
              </span>
              <span className="rounded-full border border-sky-500/40 bg-sky-500/15 px-3 py-1 text-sky-300">
                PS5 · Xbox · Switch · Web 3D
              </span>
            </div>

            <h1 className="text-3xl font-black leading-[1.08] tracking-tight text-white sm:text-5xl">
              España es tuya.{' '}
              <span className="bg-gradient-to-r from-amber-300 via-amber-400 to-orange-500 bg-clip-text text-transparent">
                Sin descargas. A 60 FPS.
              </span>
            </h1>

            <p className="max-w-2xl text-sm leading-relaxed text-zinc-300 sm:text-base">
              La alternativa instantánea a GTA Online y OneState RP: mundo
              abierto 3D en Madrid, Marbella, Barcelona y Valencia con derrapes,
              facciones, Modo Pasivo Anti-RDM y Chat E2EE directo en tu
              navegador.
            </p>

            {/* Multi-scene Auto-Playing Trailer Card */}
            <div
              className={`overflow-hidden rounded-2xl border border-zinc-700/80 bg-zinc-950/85 shadow-2xl shadow-black/70 transition-all ${
                cinemaPreview ? 'ring-2 ring-amber-400/60' : ''
              }`}
            >
              <div
                className={`relative w-full overflow-hidden bg-zinc-950 ${
                  cinemaPreview ? 'aspect-[21/9]' : 'aspect-video'
                }`}
              >
                <video
                  ref={trailerVideoRef}
                  key={trailerClipSrc}
                  src={trailerClipSrc}
                  poster={activeTrailer.poster}
                  autoPlay
                  loop
                  muted={trailerMuted}
                  playsInline
                  onError={() => {
                    if (trailerClipSrc !== '/clips/madrid-hero.mp4') {
                      setTrailerClipSrc('/clips/madrid-hero.mp4');
                    }
                  }}
                  className="h-full w-full object-cover"
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-zinc-950/90 via-transparent to-zinc-950/40" />

                <div className="absolute left-3 right-3 top-3 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-700/80 bg-zinc-950/80 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-amber-300 backdrop-blur">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-rose-500" />
                    {activeTrailer.label} · 60 FPS
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={toggleTrailerMute}
                      className="rounded-lg border border-zinc-700/80 bg-zinc-950/85 px-2.5 py-1 text-[11px] font-bold text-zinc-200 backdrop-blur transition hover:border-amber-400"
                    >
                      {trailerMuted ? '🔇 Silencio' : '🔊 Audio'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setCinemaPreview((prev) => !prev)}
                      className="rounded-lg border border-amber-500/40 bg-zinc-950/85 px-2.5 py-1 text-[11px] font-bold text-amber-300 backdrop-blur transition hover:bg-amber-500/20"
                    >
                      {cinemaPreview ? '✕ Normal' : '🎬 Cine'}
                    </button>
                  </div>
                </div>

                <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-center gap-1.5">
                  {TRAILER_SCENES.map((sc) => (
                    <button
                      key={sc.id}
                      type="button"
                      onClick={() => handleSelectTrailer(sc)}
                      className={`rounded-lg border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider backdrop-blur transition ${
                        selectedTrailerId === sc.id
                          ? 'border-amber-400 bg-amber-500 text-zinc-950'
                          : 'border-zinc-700/80 bg-zinc-950/75 text-zinc-300 hover:border-zinc-500'
                      }`}
                    >
                      {sc.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={loading}
                onClick={() => {
                  void playAsGuest();
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 to-emerald-500 px-6 py-3.5 text-sm font-black uppercase tracking-wider text-zinc-950 shadow-lg shadow-emerald-500/25 transition hover:brightness-110 disabled:opacity-50"
              >
                ⚡ Jugar Gratis Ya (Invitado)
              </button>
              <a
                href="#tienda"
                className="inline-flex items-center gap-2 rounded-xl border border-sky-400/50 bg-sky-500/15 px-5 py-3.5 text-xs font-black uppercase tracking-wider text-sky-200 transition hover:bg-sky-500/25"
              >
                💳 Tienda PayPal &amp; VIP
              </a>
              <Link
                href="/download"
                className="inline-flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900/90 px-4 py-3.5 text-xs font-bold uppercase tracking-wider text-zinc-200 transition hover:border-amber-400"
              >
                Cliente UE 5.5
              </Link>
            </div>
          </div>

          {/* Right Column: Glassmorphic Auth Portal */}
          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-zinc-700/70 bg-zinc-950/85 p-6 shadow-2xl shadow-black/80 backdrop-blur-xl sm:p-7">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-amber-400">
                    Acceso Instantáneo · +18
                  </p>
                  <h2 className="mt-0.5 text-2xl font-black tracking-tight text-white">
                    {mode === 'login'
                      ? 'Entrar al Distrito'
                      : 'Crear Personaje'}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setAgeModalOpen(true)}
                  className="rounded-lg border border-rose-500/50 bg-rose-600/20 px-2.5 py-1 text-[10px] font-black text-rose-300 transition hover:bg-rose-600/35"
                >
                  +18 · 3D
                </button>
              </div>

              {pendingProductNotice && (
                <div className="mt-3 rounded-xl border border-sky-500/40 bg-sky-950/30 px-3.5 py-2.5 text-xs text-sky-200">
                  {pendingProductNotice}
                </div>
              )}

              <div className="mt-4 grid grid-cols-2 gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900/80 p-1 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError('');
                  }}
                  className={`rounded-lg py-2 transition ${
                    mode === 'login'
                      ? 'bg-amber-500 text-zinc-950 shadow'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Entrar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError('');
                  }}
                  className={`rounded-lg py-2 transition ${
                    mode === 'register'
                      ? 'bg-amber-500 text-zinc-950 shadow'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Crear Cuenta
                </button>
              </div>

              <form
                onSubmit={(e) => {
                  void submit(e);
                }}
                className="mt-4 space-y-3"
              >
                <div>
                  <label
                    htmlFor="auth-email"
                    className="mb-1 block text-[11px] font-medium text-zinc-400"
                  >
                    Correo electrónico
                  </label>
                  <input
                    id="auth-email"
                    ref={emailInputRef}
                    type="email"
                    className="w-full rounded-xl border border-zinc-700/90 bg-zinc-900/90 px-3.5 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 outline-none transition focus:border-amber-400"
                    placeholder="jugador@vidaloca.es"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoComplete="email"
                    required
                  />
                </div>

                {mode === 'register' && (
                  <div>
                    <label
                      htmlFor="auth-username"
                      className="mb-1 block text-[11px] font-medium text-zinc-400"
                    >
                      Nombre en la calle
                    </label>
                    <input
                      id="auth-username"
                      className="w-full rounded-xl border border-zinc-700/90 bg-zinc-900/90 px-3.5 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 outline-none transition focus:border-amber-400"
                      placeholder="Ej. ElHalconMadrid"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      autoComplete="username"
                      required
                    />
                  </div>
                )}

                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label
                      htmlFor="auth-password"
                      className="block text-[11px] font-medium text-zinc-400"
                    >
                      Contraseña
                    </label>
                    {mode === 'login' ? (
                      <Link
                        href="/forgot-password"
                        className="text-[11px] font-semibold text-amber-300 underline decoration-amber-500/40 underline-offset-2 hover:text-amber-200"
                      >
                        ¿Olvidaste tu contraseña?
                      </Link>
                    ) : (
                      <span
                        className={`text-[10px] font-semibold ${
                          password.length === 0
                            ? 'text-zinc-500'
                            : passwordValid
                              ? 'text-emerald-400'
                              : 'text-amber-400'
                        }`}
                      >
                        {password.length === 0
                          ? 'Mín. 8 car. (letra + número)'
                          : passwordValid
                            ? '✓ Contraseña segura'
                            : password.length < 8
                              ? `Faltan ${8 - password.length} caracteres`
                              : 'Incluye letra y número'}
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      minLength={mode === 'register' ? 8 : undefined}
                      className="w-full rounded-xl border border-zinc-700/90 bg-zinc-900/90 py-2.5 pl-3.5 pr-20 text-sm text-zinc-100 placeholder-zinc-500 outline-none transition focus:border-amber-400"
                      placeholder="••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete={
                        mode === 'login' ? 'current-password' : 'new-password'
                      }
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={
                        showPassword
                          ? 'Ocultar contraseña'
                          : 'Mostrar contraseña'
                      }
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg border border-zinc-700 bg-zinc-800/90 px-2 py-1 text-[11px] font-semibold text-zinc-300 hover:border-amber-400 hover:text-white"
                    >
                      {showPassword ? '🙈 Ocultar' : '👁️ Ver'}
                    </button>
                  </div>
                </div>

                {mode === 'register' && (
                  <>
                    <div>
                      <label
                        htmlFor="auth-referral"
                        className="mb-1 block text-[11px] font-medium text-zinc-400"
                      >
                        Código de referido (opcional · +1.500 € y +15 VC)
                      </label>
                      <input
                        id="auth-referral"
                        className="w-full rounded-xl border border-zinc-700/90 bg-zinc-900/90 px-3.5 py-2 text-sm uppercase text-zinc-100 placeholder-zinc-500 outline-none transition focus:border-amber-400"
                        placeholder="VL-XXXXXX"
                        value={referralCode}
                        onChange={(e) => setReferralCode(e.target.value)}
                      />
                    </div>

                    <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-zinc-800 bg-zinc-900/60 p-2.5 text-[11px] leading-relaxed text-zinc-300">
                      <input
                        type="checkbox"
                        checked={acceptedTerms}
                        onChange={(e) => setAcceptedTerms(e.target.checked)}
                        className="mt-0.5 h-4 w-4 shrink-0 accent-amber-400"
                      />
                      <span>
                        Confirmo tener{' '}
                        <strong className="text-rose-300">+18 años</strong> y
                        acepto los{' '}
                        <Link
                          href="/terms"
                          className="font-semibold text-amber-300 underline"
                        >
                          Términos
                        </Link>{' '}
                        y{' '}
                        <Link
                          href="/privacy"
                          className="font-semibold text-amber-300 underline"
                        >
                          Privacidad
                        </Link>
                        .
                      </span>
                    </label>
                  </>
                )}

                {error && (
                  <p className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 py-3 text-sm font-black uppercase tracking-wider text-zinc-950 shadow-lg shadow-amber-500/25 transition hover:brightness-110 disabled:opacity-50"
                >
                  {loading
                    ? 'Conectando…'
                    : mode === 'login'
                      ? 'Entrar a España'
                      : 'Crear Cuenta y Jugar'}
                </button>
              </form>

              <button
                type="button"
                disabled={loading}
                onClick={() => {
                  void playAsGuest();
                }}
                className="mt-3 w-full rounded-xl border border-emerald-500/40 bg-emerald-500/15 py-2.5 text-xs font-bold uppercase tracking-wider text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-50"
              >
                ⚡ Probar Gratis en 1 Clic (Modo Invitado)
              </button>

              <p className="mt-3 text-center text-[11px] text-zinc-400">
                <button
                  type="button"
                  onClick={() => setAgeModalOpen(true)}
                  className="font-semibold text-rose-300 underline decoration-rose-500/50 underline-offset-2"
                >
                  +18 Exclusivo
                </button>{' '}
                · Controles: <span className="text-zinc-200">WASD</span> ·{' '}
                <span className="text-amber-300">[F]</span> vehículo ·{' '}
                <span className="text-sky-300">[Espacio]</span> drift
              </p>
            </div>
          </div>
        </section>

        {/* 4 COMPETITIVE ADVANTAGE CARDS */}
        <section className="border-t border-zinc-800/80 bg-zinc-950/90 py-14 backdrop-blur-md">
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <div className="mb-8 flex flex-col justify-between gap-3 md:flex-row md:items-end">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-amber-400">
                  Nueva Generación Web 3D
                </p>
                <h2 className="mt-1 text-2xl font-black tracking-tight text-white sm:text-3xl">
                  Por qué VidaLoca supera a los RP tradicionales
                </h2>
              </div>
              <span className="text-xs font-semibold text-zinc-400">
                Sin esperas · Sin Pay-to-Win · Sin pantallas táctiles forzadas
              </span>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {ADVANTAGE_CARDS.map((card) => (
                <div
                  key={card.title}
                  className={`flex flex-col justify-between rounded-2xl border p-5 ${card.accent}`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-2xl" aria-hidden="true">
                        {card.icon}
                      </span>
                      <span className="rounded-full border border-zinc-700/80 bg-zinc-950/80 px-2.5 py-0.5 text-[10px] font-bold uppercase text-zinc-200">
                        {card.badge}
                      </span>
                    </div>
                    <h3 className="mt-3 text-base font-black text-white">
                      {card.title}
                    </h3>
                    <p className="mt-0.5 text-[11px] font-semibold text-amber-300">
                      {card.vs}
                    </p>
                    <p className="mt-2 text-xs leading-relaxed text-zinc-300">
                      {card.desc}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* TIENDA OFICIAL PAYPAL (#tienda) */}
        <PayPalStoreSection
          mode="landing"
          onRequireAuth={handleLandingPayPalAuthRequired}
        />

        {/* COMPACT WORLD SHOWCASE (#mundo) */}
        <section
          id="mundo"
          className="border-t border-zinc-800/80 bg-zinc-950/90 py-14 backdrop-blur-md"
        >
          <div className="mx-auto max-w-7xl space-y-10 px-4 sm:px-6">
            <div>
              <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
                <div>
                  <p className="text-xs font-bold uppercase tracking-widest text-amber-400">
                    Mapa Persistente de España
                  </p>
                  <h2 className="mt-1 text-2xl font-black tracking-tight text-white sm:text-3xl">
                    8 Ciudades Emblemáticas &amp; 4 Facciones
                  </h2>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {WORLD_CITIES.map((city) => (
                    <button
                      key={city.id}
                      type="button"
                      onClick={() => {
                        setSelectedCityId(city.id);
                        setSceneIndex(city.sceneIndex);
                      }}
                      className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                        selectedCityId === city.id
                          ? 'border-amber-400 bg-amber-500 text-zinc-950'
                          : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-600'
                      }`}
                    >
                      {city.tab}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-6 grid overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/75 lg:grid-cols-12">
                <div className="relative aspect-video w-full overflow-hidden lg:col-span-7 lg:aspect-auto lg:min-h-[300px]">
                  <img
                    src={activeCity.image}
                    alt={activeCity.name}
                    className="h-full w-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-zinc-950/90 via-zinc-950/20 to-transparent" />
                  <span className="absolute left-4 top-4 rounded-lg border border-amber-500/40 bg-zinc-950/85 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-amber-300 backdrop-blur">
                    {activeCity.badge}
                  </span>
                </div>
                <div className="flex flex-col justify-between p-6 lg:col-span-5">
                  <div className="space-y-3">
                    <p className="text-xs font-semibold text-zinc-400">
                      {activeCity.zone}
                    </p>
                    <h3 className="text-2xl font-black text-white">
                      {activeCity.name}
                    </h3>
                    <p className="text-sm leading-relaxed text-zinc-300">
                      {activeCity.description}
                    </p>
                    <div className="flex flex-wrap gap-2 pt-1 text-xs">
                      <span className="rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-zinc-300">
                        Sector:{' '}
                        <strong className="text-amber-300">
                          {activeCity.economy}
                        </strong>
                      </span>
                      <span className="rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-zinc-300">
                        Calor:{' '}
                        <strong className="text-rose-300">
                          {activeCity.heat}
                        </strong>
                      </span>
                    </div>
                  </div>
                  <div className="mt-5">
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => {
                        void playAsGuest();
                      }}
                      className="w-full rounded-xl bg-amber-500 px-4 py-3 text-xs font-black uppercase tracking-wider text-zinc-950 transition hover:bg-amber-400 disabled:opacity-50"
                    >
                      ⚡ Desplegar en {activeCity.tab}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {FACTIONS.map((f) => (
                <div
                  key={f.name}
                  className={`rounded-2xl border p-4 ${f.accent}`}
                >
                  <span className="text-[10px] font-black uppercase tracking-widest">
                    {f.role}
                  </span>
                  <h3 className="mt-1 text-lg font-black text-white">
                    {f.name}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-zinc-300">
                    {f.desc}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* PWA 1-CLICK INSTALL (#descargas) */}
        <section
          id="descargas"
          className="border-t border-zinc-800/80 bg-zinc-900/75 py-14 backdrop-blur-md"
        >
          <div className="mx-auto max-w-5xl px-4 sm:px-6">
            <div className="rounded-3xl border border-zinc-800 bg-zinc-950/85 p-6 sm:p-8">
              <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
                <div>
                  <p className="text-xs font-bold uppercase tracking-widest text-sky-400">
                    App Web PWA · Multiplataforma
                  </p>
                  <h2 className="mt-1 text-2xl font-black text-white sm:text-3xl">
                    Instala VidaLoca en 1 Clic
                  </h2>
                  <p className="mt-1 text-xs text-zinc-400">
                    Ventana dedicada, acceso directo y soporte completo de
                    mandos PS5, Xbox y Switch.
                  </p>
                </div>
                <Link
                  href="/download"
                  className="shrink-0 rounded-xl border border-rose-500/40 bg-rose-600/20 px-4 py-2 text-xs font-bold text-rose-200 transition hover:bg-rose-600/35"
                >
                  Cliente Nativo UE 5.5 · Android →
                </Link>
              </div>

              <div className="mt-5 flex flex-wrap gap-2">
                {DOWNLOAD_PLATFORMS.map((plat) => (
                  <button
                    key={plat.id}
                    type="button"
                    onClick={() => {
                      setSelectedPlatformId(plat.id);
                      setPwaStatusMsg('');
                    }}
                    className={`rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                      selectedPlatformId === plat.id
                        ? 'border-sky-400 bg-sky-500 text-zinc-950'
                        : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-600'
                    }`}
                  >
                    {plat.name}
                  </button>
                ))}
              </div>

              <div className="mt-5 flex flex-col justify-between gap-4 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 sm:flex-row sm:items-center">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-sky-500/20 px-2 py-0.5 text-[10px] font-black text-sky-300">
                      {activePlatform.format}
                    </span>
                    <span className="text-xs font-semibold text-zinc-400">
                      {activePlatform.requirement}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-300">
                    {activePlatform.pwaGuide}
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      void triggerPwaInstall();
                    }}
                    className="rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-black uppercase tracking-wider text-zinc-950 transition hover:bg-amber-400"
                  >
                    {deferredInstallPrompt
                      ? '📲 Instalar App Ahora'
                      : `Instalar en ${activePlatform.name}`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedDownload(activePlatform)}
                    className="rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2.5 text-xs font-bold text-zinc-200 transition hover:border-amber-400"
                  >
                    Ver Guía
                  </button>
                </div>
              </div>

              {pwaStatusMsg && (
                <p className="mt-3 rounded-xl border border-sky-500/30 bg-sky-950/30 px-3.5 py-2 text-xs text-sky-200">
                  {pwaStatusMsg}
                </p>
              )}
            </div>
          </div>
        </section>

        {/* COMPACT SEO FAQ (#faq) */}
        <section
          id="faq"
          className="border-t border-zinc-800/80 bg-zinc-950/95 py-12"
        >
          <div className="mx-auto max-w-4xl px-4 sm:px-6">
            <h2 className="text-center text-2xl font-black text-white">
              Preguntas Frecuentes
            </h2>
            <div className="mt-6 space-y-2.5">
              {FAQ_ITEMS.map((item) => (
                <details
                  key={item.q}
                  className="group rounded-xl border border-zinc-800 bg-zinc-900/70 px-4 py-3"
                >
                  <summary className="cursor-pointer list-none text-sm font-bold text-zinc-100 group-open:text-amber-300">
                    {item.q}
                  </summary>
                  <p className="mt-2 text-xs leading-relaxed text-zinc-400">
                    {item.a}
                  </p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* LEGAL FOOTER */}
      <footer className="relative z-10 border-t border-zinc-800 bg-zinc-950 px-4 py-8 text-xs text-zinc-400 sm:px-6">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 sm:flex-row">
          <div className="flex items-center gap-3">
            <img
              src="/images/vidaloca-logo.png"
              alt="VidaLoca MMORPG"
              className="h-8 w-8 rounded-lg border border-amber-500/40 object-cover"
            />
            <div>
              <p className="font-black text-white">VIDALOCA MMORPG (+18)</p>
              <p className="text-[11px] text-zinc-500">
                © {new Date().getFullYear()} · Mundo Abierto 3D en España · Solo
                adultos
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-4 text-[11px]">
            <Link href="/download" className="text-rose-300 hover:underline">
              Descargas UE 5.5
            </Link>
            <Link
              href="/terms"
              className="hover:text-amber-300 hover:underline"
            >
              Términos (+18)
            </Link>
            <Link
              href="/privacy"
              className="hover:text-amber-300 hover:underline"
            >
              Privacidad
            </Link>
            <Link
              href="/delete-account"
              className="hover:text-rose-300 hover:underline"
            >
              Eliminar Cuenta
            </Link>
            <Link
              href="/admin"
              className="hover:text-amber-300 hover:underline"
            >
              Admin
            </Link>
            <button
              type="button"
              onClick={() => setAgeModalOpen(true)}
              className="rounded border border-rose-500/50 bg-rose-600/20 px-2 py-0.5 font-black text-rose-300 hover:bg-rose-600/35"
            >
              +18 Legal
            </button>
          </div>
        </div>
      </footer>

      {/* PWA INSTALL GUIDE MODAL */}
      {selectedDownload && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="download-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/85 p-4 backdrop-blur-xl"
        >
          <div className="w-full max-w-lg overflow-hidden rounded-3xl border border-amber-500/40 bg-zinc-900 p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <span className="rounded bg-sky-500/20 px-2 py-0.5 text-[10px] font-bold uppercase text-sky-300">
                  {selectedDownload.format}
                </span>
                <h3
                  id="download-modal-title"
                  className="mt-2 text-xl font-black text-white"
                >
                  Instalar App PWA en {selectedDownload.name}
                </h3>
                <p className="text-xs text-amber-400">
                  {selectedDownload.requirement}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDownload(null)}
                className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs font-bold text-zinc-300"
              >
                ✕
              </button>
            </div>

            <ol className="mt-4 space-y-2 rounded-2xl border border-zinc-800 bg-zinc-950/80 p-4 text-xs text-zinc-300">
              {selectedDownload.pwaSteps.map((step, idx) => (
                <li key={step} className="flex gap-2">
                  <span className="font-black text-amber-400">{idx + 1}.</span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>

            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
              {deferredInstallPrompt ? (
                <button
                  type="button"
                  onClick={() => {
                    void triggerPwaInstall();
                  }}
                  className="flex-1 rounded-xl bg-amber-500 px-4 py-3 text-xs font-black uppercase text-zinc-950"
                >
                  📲 Instalar App Ahora
                </button>
              ) : (
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    setSelectedDownload(null);
                    void playAsGuest();
                  }}
                  className="flex-1 rounded-xl bg-emerald-500 px-4 py-3 text-xs font-black uppercase text-zinc-950 disabled:opacity-50"
                >
                  ⚡ Jugar Ahora en Web 3D
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedDownload(null)}
                className="rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-3 text-xs font-bold text-zinc-300"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
