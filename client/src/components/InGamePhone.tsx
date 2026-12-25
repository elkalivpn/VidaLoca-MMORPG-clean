'use client';

import { useEffect, useState } from 'react';
import type { Player } from '@/types/game';

export type PhoneAppTab =
  | 'calle'
  | 'mapa'
  | 'misiones'
  | 'mercado'
  | 'casino'
  | 'vehiculos'
  | 'propiedades'
  | 'clanes'
  | 'facciones'
  | 'skills'
  | 'diario';

interface InGamePhoneProps {
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  currentTab: string;
  onSelectApp: (tab: PhoneAppTab) => void;
  player: Player;
  isPassive?: boolean;
  onTogglePassive?: () => void;
  hideFloatingButton?: boolean;
}

const PHONE_APPS: Array<{
  id: PhoneAppTab;
  label: string;
  subtitle: string;
  icon: string;
  gradient: string;
}> = [
  {
    id: 'mapa',
    label: 'Mapa',
    subtitle: 'GPS España',
    icon: '🗺️',
    gradient: 'from-sky-500/25 to-cyan-600/20 border-sky-400/40 text-sky-200',
  },
  {
    id: 'misiones',
    label: 'Misiones',
    subtitle: 'Contratos',
    icon: '🎯',
    gradient:
      'from-amber-500/25 to-orange-600/20 border-amber-400/40 text-amber-200',
  },
  {
    id: 'mercado',
    label: 'Mercado / PayPal',
    subtitle: 'P2P & VIP',
    icon: '💳',
    gradient:
      'from-emerald-500/25 to-teal-600/20 border-emerald-400/40 text-emerald-200',
  },
  {
    id: 'casino',
    label: 'Casino',
    subtitle: 'Clandestino +18',
    icon: '🎰',
    gradient:
      'from-pink-500/25 to-rose-600/20 border-pink-400/40 text-pink-200',
  },
  {
    id: 'vehiculos',
    label: 'Vehículos',
    subtitle: 'Garaje 3D',
    icon: '🏎️',
    gradient:
      'from-indigo-500/25 to-blue-600/20 border-indigo-400/40 text-indigo-200',
  },
  {
    id: 'propiedades',
    label: 'Propiedades',
    subtitle: 'Pisos & Rentas',
    icon: '🏢',
    gradient:
      'from-purple-500/25 to-fuchsia-600/20 border-purple-400/40 text-purple-200',
  },
  {
    id: 'clanes',
    label: 'Clanes',
    subtitle: 'Territorios',
    icon: '🏴',
    gradient: 'from-red-500/25 to-orange-600/20 border-red-400/40 text-red-200',
  },
  {
    id: 'facciones',
    label: 'Facciones',
    subtitle: 'Ley / Sindicato',
    icon: '🚔',
    gradient:
      'from-blue-500/25 to-slate-600/20 border-blue-400/40 text-blue-200',
  },
  {
    id: 'skills',
    label: 'Skills / BP',
    subtitle: 'Progresión',
    icon: '⚡',
    gradient:
      'from-yellow-500/25 to-amber-600/20 border-yellow-400/40 text-yellow-200',
  },
  {
    id: 'diario',
    label: 'Diario',
    subtitle: 'Racha & Top',
    icon: '🔥',
    gradient:
      'from-orange-500/25 to-red-600/20 border-orange-400/40 text-orange-200',
  },
];

export default function InGamePhone({
  open,
  onToggle,
  onClose,
  currentTab,
  onSelectApp,
  player,
  isPassive = false,
  onTogglePassive,
  hideFloatingButton = false,
}: InGamePhoneProps) {
  const [clockText, setClockText] = useState('22:00');

  useEffect(() => {
    const syncClock = () => {
      setClockText(
        new Date().toLocaleTimeString('es-ES', {
          hour: '2-digit',
          minute: '2-digit',
        }),
      );
    };
    syncClock();
    const timer = window.setInterval(syncClock, 15_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (e.key === 'Tab' && !inInput) {
        e.preventDefault();
        onToggle();
      } else if (e.key === 'Escape' && open) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onToggle, onClose]);

  return (
    <>
      {/* Floating 📱 Móvil Toggle Button (hidden when docked in top bar) */}
      {!hideFloatingButton && (
        <button
          type="button"
          onClick={onToggle}
          title="Abrir Smartphone VidaOS [Tab]"
          className={`fixed bottom-20 right-4 z-40 flex items-center gap-1.5 rounded-2xl border px-3.5 py-2 text-xs font-bold shadow-2xl backdrop-blur-md transition ${
            open
              ? 'border-amber-400 bg-amber-500 text-zinc-950'
              : 'border-zinc-700/90 bg-zinc-950/90 text-zinc-100 hover:border-amber-400/70 hover:text-amber-300'
          }`}
        >
          <span>📱</span>
          <span>Móvil</span>
          <span className="hidden sm:inline rounded bg-black/25 px-1.5 py-0.5 text-[10px] font-mono">
            Tab
          </span>
        </button>
      )}

      {/* Smartphone Overlay */}
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:justify-end bg-black/50 backdrop-blur-[2px] p-3 sm:p-6"
          onClick={onClose}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[330px] rounded-[34px] border-[3px] border-zinc-700 bg-gradient-to-b from-zinc-900 via-zinc-950 to-black p-3.5 shadow-[0_25px_70px_rgba(0,0,0,0.85)] text-zinc-100"
          >
            {/* Dynamic Island / Status Bar */}
            <div className="flex items-center justify-between px-2 pb-2 text-[11px] font-semibold text-zinc-300">
              <span className="tabular-nums">{clockText}</span>
              <div className="h-4 w-24 rounded-full bg-black border border-zinc-800 flex items-center justify-center text-[9px] text-amber-400 tracking-wider">
                VidaOS 5G
              </div>
              <button
                type="button"
                onClick={onClose}
                className="text-zinc-400 hover:text-white text-xs"
                aria-label="Cerrar móvil"
              >
                ✕
              </button>
            </div>

            {/* Player Quick Card */}
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-3 mb-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[10px] uppercase tracking-wider text-amber-400 font-bold">
                    {player.locationId || 'España'}
                  </p>
                  <p className="text-sm font-black truncate">
                    {player.displayName}
                  </p>
                </div>
                {onTogglePassive && (
                  <button
                    type="button"
                    onClick={onTogglePassive}
                    className={`shrink-0 rounded-lg border px-2 py-1 text-[10px] font-bold transition ${
                      isPassive
                        ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                        : 'border-zinc-700 bg-zinc-950 text-zinc-300 hover:border-zinc-500'
                    }`}
                  >
                    🛡️ {isPassive ? 'Pasivo ON' : 'Pasivo OFF'}
                  </button>
                )}
              </div>
              <div className="grid grid-cols-3 gap-1.5 text-center text-[11px]">
                <div className="rounded-lg bg-zinc-950/90 px-2 py-1 border border-zinc-800/80">
                  <div className="text-[9px] text-zinc-500">Euros</div>
                  <div className="font-bold text-amber-300">
                    {Math.floor(player.euros).toLocaleString('es-ES')}€
                  </div>
                </div>
                <div className="rounded-lg bg-zinc-950/90 px-2 py-1 border border-zinc-800/80">
                  <div className="text-[9px] text-zinc-500">VidaCoins</div>
                  <div className="font-bold text-sky-300">
                    {player.vidaCoins} VC
                  </div>
                </div>
                <div className="rounded-lg bg-zinc-950/90 px-2 py-1 border border-zinc-800/80">
                  <div className="text-[9px] text-zinc-500">Calor</div>
                  <div
                    className={`font-bold ${
                      (player.heat ?? 0) >= 60
                        ? 'text-rose-400'
                        : 'text-emerald-300'
                    }`}
                  >
                    {player.heat ?? 0}/100
                  </div>
                </div>
              </div>
            </div>

            {/* App Grid */}
            <div className="grid grid-cols-2 gap-2 max-h-[340px] overflow-y-auto pr-0.5">
              {PHONE_APPS.map((app) => {
                const active = currentTab === app.id;
                return (
                  <button
                    key={app.id}
                    type="button"
                    onClick={() => {
                      onSelectApp(app.id);
                      onClose();
                    }}
                    className={`flex items-center gap-2 rounded-2xl border bg-gradient-to-br p-2.5 text-left transition hover:scale-[1.02] ${
                      app.gradient
                    } ${active ? 'ring-2 ring-amber-400' : ''}`}
                  >
                    <span className="text-xl leading-none">{app.icon}</span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold leading-tight truncate">
                        {app.label}
                      </div>
                      <div className="text-[10px] opacity-75 truncate">
                        {app.subtitle}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Home Bar */}
            <div className="mt-3 flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  onSelectApp('calle');
                  onClose();
                }}
                className="flex-1 rounded-xl border border-zinc-800 bg-zinc-900 py-1.5 text-[11px] font-bold text-zinc-200 hover:border-amber-400/50"
              >
                🏙️ Volver a Calle 3D
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-[11px] text-zinc-400 hover:text-white"
              >
                [Tab]
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
