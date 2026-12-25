'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/store/auth';
import { api } from '@/lib/api';
import { CITIES } from '@/data/cities';
import StreetPlay from '@/components/StreetPlay';
import CityMap from '@/components/CityMap';
import MissionsPanel from '@/components/MissionsPanel';
import InventoryPanel from '@/components/InventoryPanel';
import { VehiclesPanel } from '@/components/VehiclesPanel';
import PropertiesPanel from '@/components/PropertiesPanel';
import SkillsBattlePass from '@/components/SkillsBattlePass';
import ClansPanel from '@/components/ClansPanel';
import FactionsPanel from '@/components/FactionsPanel';
import HeistsMarketPanel from '@/components/HeistsMarketPanel';
import EngagementPanel from '@/components/EngagementPanel';
import MarketplacePanel from '@/components/MarketplacePanel';
import ChatPanel from '@/components/ChatPanel';
import StatsBar from '@/components/StatsBar';
import LoadingScreen from '@/components/LoadingScreen';
import CasinoPanel from '@/components/CasinoPanel';
import StoryModePanel from '@/components/StoryModePanel';
import PanelErrorBoundary from '@/components/PanelErrorBoundary';
import InGamePhone from '@/components/InGamePhone';
import { useRealtime } from '@/hooks/useRealtime';

type Tab =
  | 'calle'
  | 'historia'
  | 'mapa'
  | 'casino'
  | 'diario'
  | 'misiones'
  | 'mercado'
  | 'inventario'
  | 'vehiculos'
  | 'propiedades'
  | 'skills'
  | 'clanes'
  | 'facciones'
  | 'golpes';

const TUTORIAL_KEY = 'vidaloca_tutorial_dismissed';

export default function PlayPage() {
  const router = useRouter();
  const { token, player, loading, error, refreshPlayer, logout } = useAuth();
  const [tab, setTab] = useState<Tab>('historia');
  const [marketSubtab, setMarketSubtab] = useState<'p2p' | 'vip' | 'paypal'>(
    'p2p',
  );
  const [marketSubtabNonce, setMarketSubtabNonce] = useState(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [phoneOpen, setPhoneOpen] = useState(false);
  const [showTutorial, setShowTutorial] = useState(false);
  const [showConvertModal, setShowConvertModal] = useState(false);
  const [convertEmail, setConvertEmail] = useState('');
  const [convertUsername, setConvertUsername] = useState('');
  const [convertPassword, setConvertPassword] = useState('');
  const [convertAcceptedTerms, setConvertAcceptedTerms] = useState(false);
  const [convertMsg, setConvertMsg] = useState('');
  const [converting, setConverting] = useState(false);
  const lastLocationIdRef = useRef<string | null>(null);
  const [transitionOverlay, setTransitionOverlay] = useState<{
    visible: boolean;
    subtitle: string;
    zoneName: string;
  }>({
    visible: false,
    subtitle: '',
    zoneName: '',
  });

  const {
    connected,
    playerId,
    messages,
    pursuitAlerts,
    remotePlayersRef,
    combatShotsRef,
    subscribeCombatShot,
    subscribeCombatDamaged,
    sendZoneChat,
    sendGlobalChat,
    joinZone,
    emitMove,
    myFingerprint,
    e2eePeers,
    encryptedMessages,
    sendEncryptedDm,
    isPassive,
    togglePassive,
    activeEmotesRef,
    sendEmote,
    sendVoiceSignal,
    subscribeVoiceSignal,
  } = useRealtime(Boolean(token));

  useEffect(() => {
    if (!token) router.replace('/');
  }, [token, router]);

  useEffect(() => {
    if (token && !player) {
      void refreshPlayer();
    }
  }, [token, player, refreshPlayer]);

  useEffect(() => {
    const locId = player?.locationId;
    if (!locId) return;
    const prevLocId = lastLocationIdRef.current;
    if (prevLocId === locId) return;
    lastLocationIdRef.current = locId;
    const cityMeta = CITIES.find((c) => c.id === locId);
    const zoneLabel = cityMeta ? `${cityMeta.city} · ${cityMeta.name}` : locId;
    setTransitionOverlay({
      visible: true,
      zoneName: zoneLabel,
      subtitle:
        prevLocId === null
          ? `Entrando a ${zoneLabel}…`
          : `Viajando a ${zoneLabel}…`,
    });
  }, [player?.locationId]);

  useEffect(() => {
    if (!transitionOverlay.visible) return;
    const timer = window.setTimeout(() => {
      setTransitionOverlay((prev) =>
        prev.visible ? { ...prev, visible: false } : prev,
      );
    }, 900);
    return () => window.clearTimeout(timer);
  }, [
    transitionOverlay.visible,
    transitionOverlay.zoneName,
    transitionOverlay.subtitle,
  ]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setShowTutorial(localStorage.getItem(TUTORIAL_KEY) !== '1');
      const params = new URLSearchParams(window.location.search);
      const paypalStatus = params.get('paypal_status');
      const queryTab = params.get('tab');
      const querySubtab = params.get('subtab');
      if (paypalStatus || queryTab === 'mercado' || querySubtab === 'paypal') {
        setTab('mercado');
        setMarketSubtab(querySubtab === 'vip' ? 'vip' : 'paypal');
        setMarketSubtabNonce((n) => n + 1);
      }
    }
  }, []);

  function dismissTutorial() {
    if (typeof window !== 'undefined') {
      localStorage.setItem(TUTORIAL_KEY, '1');
    }
    setShowTutorial(false);
  }

  async function handleConvertGuest(e: React.FormEvent) {
    e.preventDefault();
    setConvertMsg('');
    if (!convertAcceptedTerms) {
      setConvertMsg(
        'Debes confirmar ser mayor de 18 años (+18) y aceptar los Términos y Privacidad.',
      );
      return;
    }
    setConverting(true);
    try {
      await api.convertGuest({
        email: convertEmail.trim(),
        username: convertUsername.trim(),
        password: convertPassword,
        displayName: convertUsername.trim(),
        acceptedTerms: true,
        isAdultConfirmed: true,
      });
      setConvertMsg('¡Cuenta guardada! Has recibido tu bono de bienvenida.');
      setShowConvertModal(false);
      await refreshPlayer();
    } catch (err: unknown) {
      setConvertMsg(
        err instanceof Error ? err.message : 'Error al guardar la cuenta',
      );
    } finally {
      setConverting(false);
    }
  }

  if (token && error && !player && !loading) {
    return (
      <main className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-rose-500/40 bg-zinc-900/90 p-6 text-center space-y-4 shadow-2xl">
          <p className="text-xs font-bold uppercase tracking-widest text-rose-400">
            Error de conexión
          </p>
          <h1 className="text-xl font-black text-white">
            No pudimos cargar tu personaje
          </h1>
          <p className="text-xs text-zinc-400 leading-relaxed">{error}</p>
          <div className="flex flex-wrap justify-center gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                void refreshPlayer();
              }}
              className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-black text-zinc-950 hover:bg-amber-400"
            >
              Reintentar
            </button>
            <button
              type="button"
              onClick={() => {
                logout();
                router.replace('/');
              }}
              className="rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-2 text-xs font-semibold text-zinc-200 hover:border-amber-500/50"
            >
              Volver al inicio
            </button>
          </div>
        </div>
      </main>
    );
  }

  if (!token || !player) {
    return <LoadingScreen />;
  }

  const openVipShop = () => {
    setMarketSubtab('vip');
    setMarketSubtabNonce((n) => n + 1);
    setTab('mercado');
    setMobileMenuOpen(false);
  };

  const tabs: { id: Tab; label: string }[] = [
    { id: 'historia', label: '📖 Historia +18' },
    { id: 'calle', label: 'Operaciones' },
    { id: 'mapa', label: 'Mapa' },
    { id: 'casino', label: '🎰 Casino +18' },
    { id: 'diario', label: 'Diario / Top' },
    { id: 'misiones', label: 'Misiones' },
    { id: 'mercado', label: 'Mercado P2P / VIP' },
    { id: 'inventario', label: 'Inventario' },
    { id: 'vehiculos', label: 'Vehículos' },
    { id: 'propiedades', label: 'Propiedades' },
    { id: 'skills', label: 'Skills / BP' },
    { id: 'clanes', label: 'Clanes' },
    { id: 'facciones', label: 'Facciones' },
    { id: 'golpes', label: 'Golpes / Mercado' },
  ];

  const isGuest = Boolean(player.user?.isGuest);
  const currentTabLabel =
    tabs.find((t) => t.id === tab)?.label ?? '📖 Historia +18';

  return (
    <div className="min-h-screen flex flex-col bg-zinc-950 text-zinc-100">
      {transitionOverlay.visible && (
        <LoadingScreen
          compact
          subtitle={transitionOverlay.subtitle}
          zoneName={transitionOverlay.zoneName}
        />
      )}
      <StatsBar
        player={player}
        connected={connected}
        onLogout={logout}
        onOpenVipShop={openVipShop}
      />

      {isGuest && (
        <div className="border-b border-sky-500/30 bg-sky-950/40 px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
          <div className="text-sky-200">
            Estás jugando como <strong>Invitado</strong>. Guarda tu progreso con
            correo y contraseña para recibir un bono extra de{' '}
            <strong className="text-amber-300">+500 € y +10 VC</strong> (o
            +2.000 € / +25 VC si vienes invitado).
          </div>
          <button
            type="button"
            onClick={() => setShowConvertModal((v) => !v)}
            className="rounded-md bg-sky-400 px-3 py-1 font-bold text-zinc-950 hover:bg-sky-300"
          >
            {showConvertModal ? 'Cerrar' : 'Guardar Cuenta Gratis'}
          </button>
        </div>
      )}

      {convertMsg && (!isGuest || !showConvertModal) && (
        <div className="border-b border-emerald-500/40 bg-emerald-950/40 px-4 py-2 text-xs flex items-center justify-between gap-2 text-emerald-200">
          <span>{convertMsg}</span>
          <button
            type="button"
            onClick={() => setConvertMsg('')}
            className="text-emerald-300 hover:text-white"
          >
            ✕
          </button>
        </div>
      )}

      {isGuest && showConvertModal && (
        <form
          onSubmit={(e) => {
            void handleConvertGuest(e);
          }}
          className="border-b border-sky-500/30 bg-zinc-900/95 px-4 py-3 flex flex-wrap items-end gap-2 text-xs"
        >
          <div>
            <label className="mb-1 block text-[11px] text-zinc-400">
              Correo
            </label>
            <input
              type="email"
              required
              value={convertEmail}
              onChange={(e) => setConvertEmail(e.target.value)}
              placeholder="tu@correo.es"
              className="rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-zinc-100"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-zinc-400">
              Nombre en la calle
            </label>
            <input
              required
              minLength={3}
              value={convertUsername}
              onChange={(e) => setConvertUsername(e.target.value)}
              placeholder="TuAlias"
              className="rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-zinc-100"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-zinc-400">
              Contraseña (mín. 8, letra y número)
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={convertPassword}
              onChange={(e) => setConvertPassword(e.target.value)}
              placeholder="••••••••"
              className="rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-zinc-100"
            />
          </div>
          <label className="flex items-center gap-1.5 text-[11px] text-zinc-300">
            <input
              type="checkbox"
              checked={convertAcceptedTerms}
              onChange={(e) => setConvertAcceptedTerms(e.target.checked)}
              className="h-3.5 w-3.5 accent-amber-400"
            />
            <span>
              +18 y acepto{' '}
              <Link href="/terms" className="text-amber-300 underline">
                Términos
              </Link>{' '}
              y{' '}
              <Link href="/privacy" className="text-amber-300 underline">
                Privacidad
              </Link>
            </span>
          </label>
          <button
            type="submit"
            disabled={converting}
            className="rounded bg-amber-500 px-3 py-1.5 font-bold text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
          >
            {converting ? 'Guardando…' : 'Confirmar y Reclamar Bono'}
          </button>
          {convertMsg && <span className="text-amber-300">{convertMsg}</span>}
        </form>
      )}

      {showTutorial && (
        <div className="border-b border-amber-500/30 bg-amber-950/20 px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-zinc-200">
            <span className="font-bold text-amber-300">Primeros pasos:</span>
            <button
              type="button"
              onClick={() => setTab('diario')}
              className="rounded border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-amber-200 hover:bg-amber-500/20"
            >
              1. Reclama tu Racha Diaria
            </button>
            <button
              type="button"
              onClick={() => setTab('historia')}
              className="rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 hover:border-zinc-500"
            >
              2. Toma tu primera decisión en Historia +18
            </button>
            <button
              type="button"
              onClick={() => setTab('misiones')}
              className="rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 hover:border-zinc-500"
            >
              3. Acepta una Misión
            </button>
            <button
              type="button"
              onClick={() => setTab('mercado')}
              className="rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 hover:border-zinc-500"
            >
              4. Visita el Mercado P2P / VIP
            </button>
          </div>
          <button
            type="button"
            onClick={dismissTutorial}
            className="text-zinc-400 hover:text-zinc-200"
          >
            Ocultar ✕
          </button>
        </div>
      )}

      {/* Desktop navigation bar (docked 📱 Móvil button eliminates floating overlap) */}
      <nav className="hidden md:flex flex-wrap items-center justify-between gap-1 border-b border-zinc-800 px-2 py-1 bg-zinc-900/80">
        <div className="flex flex-wrap gap-1">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`shrink-0 rounded-md px-3 py-1.5 text-xs font-medium ${
                tab === t.id
                  ? 'bg-amber-500/20 text-amber-300'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setPhoneOpen((v) => !v)}
          title="Abrir Smartphone VidaOS [Tab]"
          className={`shrink-0 flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-bold transition ${
            phoneOpen
              ? 'border-amber-400 bg-amber-500 text-zinc-950'
              : 'border-zinc-700 bg-zinc-950 text-zinc-200 hover:border-amber-400/70 hover:text-amber-300'
          }`}
        >
          <span>📱</span>
          <span>Móvil</span>
          <span className="rounded bg-black/25 px-1 py-0.5 text-[10px] font-mono">
            Tab
          </span>
        </button>
      </nav>

      {/* Mobile compact section switcher for remaining tabs (bottom bar handles primary 6) */}
      <div className="md:hidden relative border-b border-zinc-800 bg-zinc-900/85 px-3 py-1.5 flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-amber-300 truncate">
          Sección: {currentTabLabel}
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setPhoneOpen((v) => !v)}
            className="rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1 text-[11px] font-semibold text-zinc-200"
          >
            📱 Móvil
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-[11px] font-semibold text-zinc-200"
          >
            {mobileMenuOpen ? 'Cerrar ✕' : 'Más secciones ▾'}
          </button>
        </div>
        {mobileMenuOpen && (
          <div className="absolute left-2 right-2 top-full mt-1 z-40 grid grid-cols-2 gap-1 rounded-xl border border-zinc-700 bg-zinc-950/95 p-2 shadow-2xl backdrop-blur-md">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTab(t.id);
                  setMobileMenuOpen(false);
                }}
                className={`rounded-lg px-2.5 py-2 text-left text-xs font-medium ${
                  tab === t.id
                    ? 'bg-amber-500/20 text-amber-300'
                    : 'text-zinc-300 hover:bg-zinc-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="flex-1 grid grid-cols-1 lg:grid-cols-[1fr_320px] min-h-0 pb-14 md:pb-0">
        <div className="overflow-auto p-3 min-w-0">
          <PanelErrorBoundary panelKey={tab}>
            {tab === 'calle' && (
              <StreetPlay
                remotePlayersRef={remotePlayersRef}
                remoteShotsRef={combatShotsRef}
                onSubscribeCombatShot={subscribeCombatShot}
                onSubscribeCombatDamaged={subscribeCombatDamaged}
                onChanged={() => {
                  void refreshPlayer();
                }}
                emitMove={emitMove}
                connected={connected}
                localPlayerId={playerId || player.id}
                onNavigateTab={(t) => setTab(t)}
                isPassive={isPassive}
                onTogglePassive={() => togglePassive()}
                activeEmotesRef={activeEmotesRef}
                onSendEmote={sendEmote}
                onSendVoiceSignal={sendVoiceSignal}
                onSubscribeVoiceSignal={subscribeVoiceSignal}
              />
            )}
            {tab === 'historia' && <StoryModePanel />}
            {tab === 'mapa' && (
              <CityMap
                onZoneChanged={(z) => {
                  void joinZone(z);
                }}
              />
            )}
            {tab === 'casino' && <CasinoPanel />}
            {tab === 'diario' && <EngagementPanel />}
            {tab === 'misiones' && (
              <MissionsPanel onOpenVipShop={openVipShop} />
            )}
            {tab === 'mercado' && (
              <MarketplacePanel
                initialSubtab={marketSubtab}
                subtabNonce={marketSubtabNonce}
              />
            )}
            {tab === 'inventario' && <InventoryPanel />}
            {tab === 'vehiculos' && (
              <VehiclesPanel onOpenVipShop={openVipShop} />
            )}
            {tab === 'propiedades' && (
              <PropertiesPanel onOpenVipShop={openVipShop} />
            )}
            {tab === 'skills' && <SkillsBattlePass />}
            {tab === 'clanes' && <ClansPanel />}
            {tab === 'facciones' && (
              <FactionsPanel pursuitAlerts={pursuitAlerts} />
            )}
            {tab === 'golpes' && <HeistsMarketPanel />}
          </PanelErrorBoundary>
        </div>
        <aside className="min-w-0 border-t lg:border-t-0 lg:border-l border-zinc-800 p-2">
          <ChatPanel
            messages={messages}
            connected={connected}
            localPlayerId={playerId || player.id}
            myFingerprint={myFingerprint}
            e2eePeers={e2eePeers}
            encryptedMessages={encryptedMessages}
            onSendEncryptedDm={sendEncryptedDm}
            onSend={(text, scope) =>
              scope === 'global' ? sendGlobalChat(text) : sendZoneChat(text)
            }
          />
        </aside>
      </div>

      <InGamePhone
        open={phoneOpen}
        onToggle={() => setPhoneOpen((v) => !v)}
        onClose={() => setPhoneOpen(false)}
        currentTab={tab}
        onSelectApp={(nextTab) => {
          setTab(nextTab);
          setMobileMenuOpen(false);
        }}
        player={player}
        isPassive={isPassive}
        onTogglePassive={() => togglePassive()}
        hideFloatingButton
      />

      {/* Mobile Bottom Quick-Navigation Bar */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-30 grid grid-cols-6 border-t border-zinc-800 bg-zinc-950/95 backdrop-blur-md">
        {(
          [
            { id: 'calle', label: 'Calle', icon: '🏙️' },
            { id: 'mapa', label: 'Mapa', icon: '🗺️' },
            { id: 'casino', label: 'Casino', icon: '🎰' },
            { id: 'diario', label: 'Eventos', icon: '🔥' },
            { id: 'misiones', label: 'Misiones', icon: '🎯' },
            { id: 'mercado', label: 'VIP/P2P', icon: '👑' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setTab(item.id);
              setMobileMenuOpen(false);
            }}
            className={`flex flex-col items-center justify-center py-1.5 text-[10px] font-semibold ${
              tab === item.id ? 'text-amber-300' : 'text-zinc-400'
            }`}
          >
            <span className="text-sm leading-none">{item.icon}</span>
            <span className="mt-0.5">{item.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
