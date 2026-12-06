import type { Metadata } from 'next';
import Link from 'next/link';
import DeleteAccountClient from '@/components/DeleteAccountClient';

export const metadata: Metadata = {
  title: 'Eliminación de Cuenta y Datos — VidaLoca MMORPG (+18)',
  description:
    'Portal oficial de eliminación de cuenta y datos personales RGPD para VidaLoca MMORPG (+18) (com.nexusaiholding.vidaloca) en Google Play, PC y Mac.',
};

const DELETED_DATA_ITEMS = [
  'Credenciales de acceso (correo electrónico, nombre de usuario y hash de contraseña)',
  'Perfil de jugador, nivel, reputación, balances virtuales (EUR / VidaCoins), inventario, armas, vehículos y propiedades',
  'Membresía de clan, mensajes de chat asociados a la cuenta y tokens de sesión/refresh activos',
];

const RETAINED_DATA_ITEMS = [
  'Registros anónimos de auditoría de seguridad y prevención de fraude (hashes HMAC-SHA256 sin datos identificativos personales) durante un máximo de 90 días por obligación legal y seguridad (RGPD Art. 6.1.f / LOPDGDD)',
];

export default function DeleteAccountPage() {
  return (
    <main className="min-h-screen bg-zinc-950 px-4 py-10 text-zinc-100 sm:px-6">
      <div className="mx-auto max-w-4xl">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-xs font-bold text-zinc-200 transition hover:border-amber-400 hover:text-amber-300"
          >
            ← Volver a VidaLoca
          </Link>
          <div className="flex items-center gap-2 text-xs">
            <span className="rounded-md border border-rose-500/60 bg-rose-600/20 px-2.5 py-0.5 font-bold text-rose-300">
              Google Play · RGPD
            </span>
            <Link
              href="/privacy"
              className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 font-semibold text-zinc-300 transition hover:border-amber-400 hover:text-amber-200"
            >
              Privacidad
            </Link>
          </div>
        </div>

        <article className="overflow-hidden rounded-3xl border border-zinc-800 bg-zinc-900/75 shadow-2xl">
          <div className="h-1.5 w-full bg-gradient-to-r from-rose-600 via-amber-500 to-emerald-500" />
          <div className="p-6 sm:p-10">
            <p className="text-[11px] font-bold uppercase tracking-widest text-rose-400">
              Nexus AI Holding · com.nexusaiholding.vidaloca
            </p>
            <h1 className="mt-1 text-3xl font-black tracking-tight text-white sm:text-4xl">
              Eliminación de Cuenta y Datos (+18)
            </h1>
            <p className="mt-2 text-xs text-zinc-400">
              Cumplimiento oficial de Seguridad de Datos de Google Play Store,
              RGPD (UE) 2016/679 y LOPDGDD España para{' '}
              <strong className="text-zinc-200">VidaLoca MMORPG (+18)</strong>.
            </p>

            <div className="mt-8 space-y-6">
              <DeleteAccountClient />

              <section className="rounded-2xl border border-zinc-800/90 bg-zinc-950/60 p-5">
                <h2 className="text-base font-black text-amber-300 sm:text-lg">
                  1. Soporte alternativo por correo (si no recuerdas tu acceso)
                </h2>
                <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-zinc-300">
                  <li>
                    Envía un correo electrónico desde la dirección vinculada a tu
                    cuenta a{' '}
                    <a
                      href="mailto:privacidad@nexusaiholding.com?subject=ELIMINAR%20CUENTA%20VIDALOCA"
                      className="font-bold text-amber-300 underline"
                    >
                      privacidad@nexusaiholding.com
                    </a>{' '}
                    con el asunto{' '}
                    <strong className="text-white">
                      ELIMINAR CUENTA VIDALOCA
                    </strong>
                    .
                  </li>
                  <li>
                    Indica tu nombre de usuario o identificador de jugador (por
                    ejemplo, tu alias dentro de VidaLoca).
                  </li>
                  <li>
                    Tras verificar la titularidad del correo, ejecutaremos el
                    borrado irreversible en un plazo máximo de{' '}
                    <strong className="text-white">7 a 30 días naturales</strong>{' '}
                    y recibirás confirmación por email.
                  </li>
                </ol>
              </section>

              <section className="rounded-2xl border border-zinc-800/90 bg-zinc-950/60 p-5">
                <h2 className="text-base font-black text-emerald-300 sm:text-lg">
                  2. Datos que se eliminan de forma permanente
                </h2>
                <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-zinc-300">
                  {DELETED_DATA_ITEMS.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </section>

              <section className="rounded-2xl border border-zinc-800/90 bg-zinc-950/60 p-5">
                <h2 className="text-base font-black text-sky-300 sm:text-lg">
                  3. Datos retenidos temporalmente por seguridad y ley
                </h2>
                <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-zinc-300">
                  {RETAINED_DATA_ITEMS.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </section>
            </div>

            <footer className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-800 pt-6 text-xs text-zinc-400">
              <span>
                DPO / Soporte:{' '}
                <strong className="text-zinc-200">
                  privacidad@nexusaiholding.com
                </strong>
              </span>
              <div className="flex flex-wrap gap-3">
                <Link
                  href="/download"
                  className="font-semibold text-amber-300 hover:underline"
                >
                  Descargar Cliente HD
                </Link>
                <Link
                  href="/privacy"
                  className="font-semibold text-zinc-300 hover:text-amber-300 hover:underline"
                >
                  Política de Privacidad
                </Link>
                <Link
                  href="/terms"
                  className="font-semibold text-zinc-300 hover:text-amber-300 hover:underline"
                >
                  Términos (+18)
                </Link>
              </div>
            </footer>
          </div>
        </article>
      </div>
    </main>
  );
}
