'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AuthPanel } from '@/components/AuthModal';
import { PENDING_PAYPAL_PRODUCT_KEY } from '@/components/PayPalStoreSection';

export default function LoginPage() {
  const router = useRouter();
  const [initialMode, setInitialMode] = useState<'login' | 'register'>('login');
  const [referralCode, setReferralCode] = useState('');
  const [nextPath, setNextPath] = useState('/download');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('mode') === 'register') {
      setInitialMode('register');
    }
    const ref = params.get('ref')?.trim().toUpperCase();
    if (ref) {
      setReferralCode(ref);
      setInitialMode('register');
    }
    const next = params.get('next');
    if (next && next.startsWith('/') && !next.startsWith('/play')) {
      setNextPath(next);
    }
    const pendingProduct = sessionStorage.getItem(PENDING_PAYPAL_PRODUCT_KEY);
    if (pendingProduct) {
      setNotice(
        'Inicia sesión o crea tu cuenta para completar tu compra en la Tienda Oficial con PayPal.',
      );
    }
  }, []);

  function handleSuccess() {
    if (typeof window !== 'undefined') {
      const pendingProduct = sessionStorage.getItem(PENDING_PAYPAL_PRODUCT_KEY);
      if (pendingProduct) {
        sessionStorage.removeItem(PENDING_PAYPAL_PRODUCT_KEY);
        router.push(`/?product=${encodeURIComponent(pendingProduct)}#tienda`);
        return;
      }
    }
    router.push(nextPath);
  }

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#070709] text-zinc-100">
      <div aria-hidden="true" className="pointer-events-none fixed inset-0">
        <img
          src="/images/madrid-hero.jpg"
          alt="Madrid Nocturno"
          className="h-full w-full object-cover opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#070709]/85 via-[#070709]/75 to-[#070709]" />
      </div>

      <header className="relative z-10 border-b border-zinc-800/70 bg-[#070709]/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 sm:px-8">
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

          <div className="flex items-center gap-5 text-xs font-bold uppercase tracking-[0.18em]">
            <Link
              href="/download"
              className="text-zinc-300 transition hover:text-amber-300"
            >
              Descargar UE 5.8
            </Link>
            <Link
              href="/"
              className="border border-zinc-700 px-3.5 py-2 text-zinc-200 transition hover:border-amber-400 hover:text-white"
            >
              Volver al Portal
            </Link>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto flex min-h-[calc(100vh-74px)] max-w-7xl items-center justify-center px-4 py-12 sm:px-8">
        <div className="grid w-full max-w-5xl items-center gap-10 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-6">
            <p className="text-[11px] font-bold uppercase tracking-[0.28em] text-amber-400">
              Identidad Única · España +18
            </p>
            <h1 className="font-display text-5xl uppercase leading-[0.9] tracking-wide text-white sm:text-7xl">
              Tu imperio empieza aquí
            </h1>
            <p className="max-w-md text-sm leading-relaxed text-zinc-300">
              Accede con tu cuenta de VidaLoca para sincronizar tu personaje,
              flota, facción y compras de PayPal en Windows, macOS y Android.
            </p>
            <div className="flex flex-wrap gap-3 pt-2 text-[11px] font-semibold uppercase tracking-widest text-zinc-400">
              <span className="border border-zinc-800 bg-zinc-900/70 px-3 py-1.5">
                Unreal Engine 5.8
              </span>
              <span className="border border-zinc-800 bg-zinc-900/70 px-3 py-1.5">
                Progresión Persistente
              </span>
              <span className="border border-zinc-800 bg-zinc-900/70 px-3 py-1.5">
                PayPal Live EUR
              </span>
            </div>
          </div>

          <div className="lg:col-span-6">
            <AuthPanel
              initialMode={initialMode}
              initialReferralCode={referralCode}
              notice={notice}
              onSuccess={handleSuccess}
            />
          </div>
        </div>
      </main>
    </div>
  );
}
