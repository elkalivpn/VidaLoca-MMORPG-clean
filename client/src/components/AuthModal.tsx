'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { PENDING_PAYPAL_PRODUCT_KEY } from '@/components/PayPalStoreSection';
import { api } from '@/lib/api';
import { useAuth } from '@/store/auth';
import type { Player, User } from '@/types/game';

type AuthResult = {
  accessToken: string;
  refreshToken?: string;
  user?: (Partial<User> & { player?: Player | null }) | null;
};

interface AuthPanelProps {
  initialMode?: 'login' | 'register';
  initialReferralCode?: string;
  notice?: string;
  onSuccess?: () => void;
  onClose?: () => void;
}

export function AuthPanel({
  initialMode = 'login',
  initialReferralCode = '',
  notice = '',
  onSuccess,
  onClose,
}: AuthPanelProps) {
  const { setAuth } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [referralCode, setReferralCode] = useState(initialReferralCode);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const emailInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    if (initialReferralCode) {
      setReferralCode(initialReferralCode);
      setMode('register');
    }
  }, [initialReferralCode]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      emailInputRef.current?.focus();
    }, 60);
    return () => window.clearTimeout(timer);
  }, []);

  const passwordValid =
    password.length >= 8 && /^(?=.*[A-Za-z])(?=.*\d).+$/.test(password);

  async function handleSubmit(e: React.FormEvent) {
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
        'Debes confirmar ser mayor de 18 años (+18) y aceptar los Términos y Política de Privacidad.',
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
      onSuccess?.();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error de autenticación');
    } finally {
      setLoading(false);
    }
  }

  async function handleGuestLogin() {
    setError('');
    setLoading(true);
    try {
      const randomTag = Math.floor(1000 + Math.random() * 9000);
      const guestName = `Invitado_${randomTag}`;
      const data = (await api.guestLogin({
        displayName: guestName,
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
              username: data.user.username ?? guestName,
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
      onSuccess?.();
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo iniciar sesión como invitado',
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative w-full border border-zinc-800 bg-[#0b0b0f]/95 p-6 shadow-2xl shadow-black/90 backdrop-blur-2xl sm:p-8">
      <div className="h-0.5 w-full bg-gradient-to-r from-amber-500 via-amber-300 to-transparent mb-6" />

      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.25em] text-amber-400">
            Cuenta Oficial · +18
          </p>
          <h2 className="mt-1 font-display text-3xl tracking-wide uppercase text-white sm:text-4xl">
            {mode === 'login' ? 'Iniciar Sesión' : 'Crear Personaje'}
          </h2>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana"
            className="border border-zinc-800 bg-zinc-900/90 px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400 transition hover:border-amber-400 hover:text-white"
          >
            Cerrar
          </button>
        )}
      </div>

      {notice && (
        <div className="mt-4 border-l-2 border-amber-400 bg-amber-500/10 px-4 py-3 text-xs leading-relaxed text-amber-200">
          {notice}
        </div>
      )}

      <div className="mt-5 grid grid-cols-2 border border-zinc-800 bg-zinc-950/90 p-1 text-xs font-bold uppercase tracking-wider">
        <button
          type="button"
          onClick={() => {
            setMode('login');
            setError('');
          }}
          className={`py-2.5 transition ${
            mode === 'login'
              ? 'bg-amber-500 text-zinc-950'
              : 'text-zinc-400 hover:text-white'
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
          className={`py-2.5 transition ${
            mode === 'register'
              ? 'bg-amber-500 text-zinc-950'
              : 'text-zinc-400 hover:text-white'
          }`}
        >
          Registrarse
        </button>
      </div>

      <form
        onSubmit={(e) => {
          void handleSubmit(e);
        }}
        className="mt-5 space-y-4"
      >
        <div>
          <label
            htmlFor="vidaloca-auth-email"
            className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400"
          >
            Correo electrónico
          </label>
          <input
            id="vidaloca-auth-email"
            ref={emailInputRef}
            type="email"
            className="w-full border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 placeholder-zinc-600 outline-none transition focus:border-amber-400"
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
              htmlFor="vidaloca-auth-username"
              className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400"
            >
              Nombre de personaje
            </label>
            <input
              id="vidaloca-auth-username"
              className="w-full border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 placeholder-zinc-600 outline-none transition focus:border-amber-400"
              placeholder="Ej. ElHalconMadrid"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              required
            />
          </div>
        )}

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label
              htmlFor="vidaloca-auth-password"
              className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400"
            >
              Contraseña
            </label>
            {mode === 'login' ? (
              <Link
                href="/forgot-password"
                className="text-[11px] font-medium text-amber-300 transition hover:text-amber-200"
              >
                ¿Olvidaste tu contraseña?
              </Link>
            ) : (
              <span
                className={`text-[11px] font-semibold ${
                  password.length === 0
                    ? 'text-zinc-500'
                    : passwordValid
                      ? 'text-emerald-400'
                      : 'text-amber-400'
                }`}
              >
                {password.length === 0
                  ? 'Mín. 8 caracteres (letra + número)'
                  : passwordValid
                    ? 'Válida'
                    : password.length < 8
                      ? `Faltan ${8 - password.length} caracteres`
                      : 'Incluye letra y número'}
              </span>
            )}
          </div>

          <div className="relative">
            <input
              id="vidaloca-auth-password"
              type={showPassword ? 'text' : 'password'}
              minLength={mode === 'register' ? 8 : undefined}
              className="w-full border border-zinc-800 bg-zinc-950 py-2.5 pl-3.5 pr-20 text-sm text-zinc-100 placeholder-zinc-600 outline-none transition focus:border-amber-400"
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
                showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'
              }
              className="absolute right-2 top-1/2 -translate-y-1/2 border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-zinc-300 transition hover:border-amber-400 hover:text-white"
            >
              {showPassword ? 'Ocultar' : 'Ver'}
            </button>
          </div>
        </div>

        {mode === 'register' && (
          <>
            <div>
              <label
                htmlFor="vidaloca-auth-referral"
                className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400"
              >
                Código de referido (opcional)
              </label>
              <input
                id="vidaloca-auth-referral"
                className="w-full border border-zinc-800 bg-zinc-950 px-3.5 py-2 text-sm uppercase text-zinc-100 placeholder-zinc-600 outline-none transition focus:border-amber-400"
                placeholder="VL-XXXXXX"
                value={referralCode}
                onChange={(e) => setReferralCode(e.target.value)}
              />
            </div>

            <label className="flex cursor-pointer items-start gap-2.5 border border-zinc-800/80 bg-zinc-950/60 p-3 text-xs leading-relaxed text-zinc-300">
              <input
                type="checkbox"
                checked={acceptedTerms}
                onChange={(e) => setAcceptedTerms(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-amber-400"
              />
              <span>
                Confirmo ser mayor de <strong className="text-white">18 años</strong> y acepto los{' '}
                <Link
                  href="/terms"
                  className="font-semibold text-amber-300 underline"
                >
                  Términos de Servicio
                </Link>{' '}
                y la{' '}
                <Link
                  href="/privacy"
                  className="font-semibold text-amber-300 underline"
                >
                  Política de Privacidad
                </Link>
                .
              </span>
            </label>
          </>
        )}

        {error && (
          <p className="border-l-2 border-rose-500 bg-rose-950/35 px-3.5 py-2.5 text-xs text-rose-200">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full bg-amber-500 py-3.5 text-xs font-black uppercase tracking-[0.2em] text-zinc-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading
            ? 'Conectando...'
            : mode === 'login'
              ? 'Entrar en VidaLoca'
              : 'Crear Cuenta Oficial'}
        </button>
      </form>

      <div className="mt-4 flex items-center gap-3">
        <div className="h-px flex-1 bg-zinc-800" />
        <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-zinc-500">
          o acceso rápido
        </span>
        <div className="h-px flex-1 bg-zinc-800" />
      </div>

      <button
        type="button"
        disabled={loading}
        onClick={() => {
          void handleGuestLogin();
        }}
        className="mt-3 w-full border border-emerald-500/45 bg-emerald-500/10 py-3 text-xs font-black uppercase tracking-[0.16em] text-emerald-300 transition hover:border-emerald-400 hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-50"
      >
        Jugar como Invitado (+18 · Sin registro)
      </button>

      <p className="mt-4 text-center text-[11px] text-zinc-500">
        Tu cuenta funciona en el cliente nativo UE 5.8 y en la tienda oficial.
      </p>
    </div>
  );
}

interface AuthModalProps {
  open: boolean;
  initialMode?: 'login' | 'register';
  initialReferralCode?: string;
  notice?: string;
  onClose: () => void;
  onSuccess?: () => void;
}

export default function AuthModal({
  open,
  initialMode = 'login',
  initialReferralCode = '',
  notice = '',
  onClose,
  onSuccess,
}: AuthModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleSuccess = () => {
    if (typeof window !== 'undefined') {
      const pendingProduct = sessionStorage.getItem(PENDING_PAYPAL_PRODUCT_KEY);
      if (pendingProduct) {
        sessionStorage.removeItem(PENDING_PAYPAL_PRODUCT_KEY);
      }
    }
    onSuccess?.();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Acceso oficial VidaLoca MMORPG"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-4 py-6 backdrop-blur-md"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="animate-modal-in w-full max-w-md">
        <AuthPanel
          initialMode={initialMode}
          initialReferralCode={initialReferralCode}
          notice={notice}
          onClose={onClose}
          onSuccess={handleSuccess}
        />
      </div>
    </div>
  );
}
