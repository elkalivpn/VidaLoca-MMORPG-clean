'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useAuth } from '@/store/auth';
import type { Player, User } from '@/types/game';

type LoginResponse = {
  accessToken: string;
  refreshToken?: string;
  user?: (Partial<User> & { player?: Player | null }) | null;
};

export default function DeleteAccountClient() {
  const { token, player, user, setAuth, refreshPlayer, logout } = useAuth();
  const [email, setEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [confirmChecked, setConfirmChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [deletedMessage, setDeletedMessage] = useState('');

  useEffect(() => {
    if (token && !player) {
      void refreshPlayer();
    }
  }, [token, player, refreshPlayer]);

  const isGuest = Boolean(player?.user?.isGuest ?? user?.isGuest);

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = (await api.login({
        email: email.trim(),
        password: loginPassword,
      })) as LoginResponse;
      const resolvedUser: User | null =
        res.user?.id && res.user?.role
          ? {
              id: res.user.id,
              email: res.user.email ?? email.trim(),
              username: res.user.username ?? '',
              role: res.user.role,
              isGuest: res.user.isGuest,
            }
          : null;
      setAuth(
        res.accessToken,
        res.user?.player ?? null,
        res.refreshToken ?? null,
        resolvedUser,
      );
      setLoginPassword('');
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'No se pudo iniciar sesión',
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteAccount(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!confirmChecked) {
      setError(
        'Debes confirmar que entiendes que la eliminación es permanente e irreversible.',
      );
      return;
    }
    if (!isGuest && !confirmPassword) {
      setError('Introduce tu contraseña actual para confirmar la eliminación.');
      return;
    }
    setBusy(true);
    try {
      const res = await api.deleteAccount(
        isGuest ? undefined : confirmPassword,
      );
      logout();
      setConfirmPassword('');
      setConfirmChecked(false);
      setDeletedMessage(
        res?.message ||
          'Tu cuenta y datos personales asociados han sido eliminados permanentemente.',
      );
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo eliminar la cuenta. Verifica tu contraseña o inténtalo de nuevo.',
      );
    } finally {
      setBusy(false);
    }
  }

  if (deletedMessage) {
    return (
      <section className="rounded-2xl border border-emerald-500/40 bg-emerald-950/25 p-5 space-y-3">
        <h2 className="text-base font-black text-emerald-300 sm:text-lg">
          Cuenta eliminada definitivamente
        </h2>
        <p className="text-sm text-zinc-200">{deletedMessage}</p>
        <div className="pt-1">
          <Link
            href="/"
            className="inline-flex items-center rounded-xl bg-amber-500 px-4 py-2 text-xs font-black text-zinc-950 hover:bg-amber-400"
          >
            Volver al portal principal
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-rose-500/35 bg-rose-950/15 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-black text-rose-300 sm:text-lg">
            Eliminación Automática e Inmediata (RGPD)
          </h2>
          <p className="mt-1 text-xs text-zinc-300">
            Ejecuta el borrado definitivo directamente desde tu cuenta
            autenticada sin esperas.
          </p>
        </div>
        {token && (
          <button
            type="button"
            onClick={logout}
            className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-semibold text-zinc-300 hover:border-zinc-500"
          >
            Cambiar cuenta
          </button>
        )}
      </div>

      {error && (
        <p className="rounded-xl border border-rose-500/50 bg-rose-950/50 px-3 py-2 text-xs text-rose-200">
          {error}
        </p>
      )}

      {!token ? (
        <form
          onSubmit={(e) => {
            void handleSignIn(e);
          }}
          className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-950/70 p-4"
        >
          <p className="text-xs font-semibold text-zinc-200">
            Inicia sesión en la cuenta que deseas eliminar:
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="del-email"
                className="mb-1 block text-[11px] text-zinc-400"
              >
                Correo electrónico
              </label>
              <input
                id="del-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="tu@correo.es"
                className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-zinc-100"
              />
            </div>
            <div>
              <label
                htmlFor="del-login-password"
                className="mb-1 block text-[11px] text-zinc-400"
              >
                Contraseña
              </label>
              <input
                id="del-login-password"
                type="password"
                required
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-zinc-100"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-black text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
          >
            {busy ? 'Verificando…' : 'Iniciar sesión para eliminar cuenta'}
          </button>
        </form>
      ) : (
        <form
          onSubmit={(e) => {
            void handleDeleteAccount(e);
          }}
          className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-950/70 p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-zinc-300">
              Sesión activa:{' '}
              <strong className="text-amber-300">
                {player?.displayName || user?.username || 'Jugador'}
              </strong>{' '}
              {isGuest ? '(Cuenta Invitado)' : '(Cuenta Estándar)'}
            </span>
          </div>

          {!isGuest && (
            <div>
              <label
                htmlFor="del-confirm-password"
                className="mb-1 block text-[11px] text-zinc-400"
              >
                Confirma tu contraseña actual
              </label>
              <input
                id="del-confirm-password"
                type="password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Introduce tu contraseña"
                className="w-full max-w-sm rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-zinc-100"
              />
            </div>
          )}

          <label className="flex items-start gap-2 text-xs text-zinc-300">
            <input
              type="checkbox"
              checked={confirmChecked}
              onChange={(e) => setConfirmChecked(e.target.checked)}
              className="mt-0.5 h-3.5 w-3.5 accent-rose-500"
            />
            <span>
              Confirmo que deseo eliminar permanentemente mi cuenta, personaje,
              inventario, vehículos, propiedades y saldos de VidaLoca MMORPG.
            </span>
          </label>

          <button
            type="submit"
            disabled={busy || !confirmChecked}
            className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-black text-white hover:bg-rose-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy
              ? 'Eliminando cuenta…'
              : isGuest
                ? 'Eliminar Cuenta de Invitado Ahora'
                : 'Eliminar Mi Cuenta Permanentemente'}
          </button>
        </form>
      )}
    </section>
  );
}
