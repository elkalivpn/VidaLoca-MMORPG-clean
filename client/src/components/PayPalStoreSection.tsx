'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { playCoinSfx } from '@/lib/sfx';
import { useAuth } from '@/store/auth';
import type {
  PaymentOrderSummary,
  PayPalCatalogResponse,
  PayPalProductCategory,
  PayPalStoreProduct,
} from '@/types/game';

export const PENDING_PAYPAL_PRODUCT_KEY = 'vidaloca_pending_paypal_product';

const FALLBACK_PRODUCTS: PayPalStoreProduct[] = [
  {
    id: 'vc_150',
    category: 'VIDACOINS',
    name: 'Pack 150 VidaCoins',
    subtitle: '150 VC · Recarga inicial',
    description:
      'Acreditación instantánea de 150 VidaCoins para personajes, cosméticos o pases.',
    amountEur: 2.99,
    currencyCode: 'EUR',
    vidaCoinsGranted: 150,
    vipDaysGranted: 0,
    unlocksBattlePassPremium: false,
  },
  {
    id: 'vc_400',
    category: 'VIDACOINS',
    name: 'Pack 400 VidaCoins',
    subtitle: '400 VC · Equivale a 1 mes VIP + extras',
    description:
      'Pack popular con +14% de VidaCoins por euro respecto al paquete básico.',
    amountEur: 6.99,
    currencyCode: 'EUR',
    vidaCoinsGranted: 400,
    vipDaysGranted: 0,
    unlocksBattlePassPremium: false,
    badge: 'Popular · +14%',
    highlight: true,
  },
  {
    id: 'vc_1000',
    category: 'VIDACOINS',
    name: 'Pack 1.000 VidaCoins',
    subtitle: '1.000 VC · Para flota y colección VIP',
    description:
      'Recarga de alto volumen (+33% VC/€) para desbloquear superdeportivos VIP y arsenal oro.',
    amountEur: 14.99,
    currencyCode: 'EUR',
    vidaCoinsGranted: 1000,
    vipDaysGranted: 0,
    unlocksBattlePassPremium: false,
    badge: 'Mejor valor · +33%',
  },
  {
    id: 'vc_2500',
    category: 'VIDACOINS',
    name: 'Pack 2.500 VidaCoins',
    subtitle: '2.500 VC · Cofre Magnate',
    description:
      'La mayor reserva de VidaCoins (+66% VC/€) para dominar el catálogo exclusivo.',
    amountEur: 29.99,
    currencyCode: 'EUR',
    vidaCoinsGranted: 2500,
    vipDaysGranted: 0,
    unlocksBattlePassPremium: false,
    badge: 'Magnate · +66%',
  },
  {
    id: 'vip_pass_7d',
    category: 'VIP_PASS',
    name: 'Club VIP VidaLoca (7 días)',
    subtitle: '7 días de estatus 👑 VIP directo',
    description:
      '+15% XP global, +5% € en misiones y rentas, 3% tasa P2P, Battle Pass Premium incluido y catálogo VIP.',
    amountEur: 2.49,
    currencyCode: 'EUR',
    vidaCoinsGranted: 0,
    vipDaysGranted: 7,
    unlocksBattlePassPremium: false,
  },
  {
    id: 'vip_pass_30d',
    category: 'VIP_PASS',
    name: 'Club VIP VidaLoca (30 días)',
    subtitle: '1 mes completo de estatus 👑 VIP',
    description:
      'Todas las ventajas del Club VIP y acceso al Battle Pass Premium durante 30 días acumulables.',
    amountEur: 6.99,
    currencyCode: 'EUR',
    vidaCoinsGranted: 0,
    vipDaysGranted: 30,
    unlocksBattlePassPremium: false,
    badge: 'Más elegido',
    highlight: true,
  },
  {
    id: 'vip_pass_90d',
    category: 'VIP_PASS',
    name: 'Club VIP VidaLoca (90 días · Trimestre)',
    subtitle: '90 días de estatus 👑 VIP máximo',
    description:
      'Trimestre completo VIP con 35% de ahorro frente al pase semanal.',
    amountEur: 16.99,
    currencyCode: 'EUR',
    vidaCoinsGranted: 0,
    vipDaysGranted: 90,
    unlocksBattlePassPremium: false,
    badge: 'Ahorra 35%',
  },
  {
    id: 'battle_pass_premium',
    category: 'BATTLE_PASS',
    name: 'Battle Pass Premium (Temporada Activa)',
    subtitle: 'Desbloqueo permanente de la pista Premium',
    description:
      'Desbloquea 2.5x € y VidaCoins en los 100 niveles de la temporada activa al instante.',
    amountEur: 4.99,
    currencyCode: 'EUR',
    vidaCoinsGranted: 0,
    vipDaysGranted: 0,
    unlocksBattlePassPremium: true,
    badge: 'Temporada Activa',
    highlight: true,
  },
];

const CATEGORY_TABS: Array<{
  id: 'ALL' | PayPalProductCategory;
  label: string;
}> = [
  { id: 'ALL', label: 'Todo (8)' },
  { id: 'VIDACOINS', label: '🪙 VidaCoins' },
  { id: 'VIP_PASS', label: '👑 Club VIP' },
  { id: 'BATTLE_PASS', label: '🎟️ Battle Pass' },
];

const CATEGORY_STYLES: Record<PayPalProductCategory, string> = {
  VIDACOINS: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
  VIP_PASS: 'border-fuchsia-500/40 bg-fuchsia-500/15 text-fuchsia-300',
  BATTLE_PASS: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
};

const CATEGORY_LABELS: Record<PayPalProductCategory, string> = {
  VIDACOINS: '🪙 VidaCoins',
  VIP_PASS: '👑 Club VIP',
  BATTLE_PASS: '🎟️ Battle Pass',
};

const PRODUCT_THUMBNAILS: Record<string, string> = {
  vc_150: '/images/store/vc-150.png',
  vc_400: '/images/store/vc-400.png',
  vc_1000: '/images/store/vc-1000.png',
  vc_2500: '/images/store/vc-2500.png',
  vip_pass_7d: '/images/store/vip-7d.png',
  vip_pass_30d: '/images/store/vip-30d.png',
  vip_pass_90d: '/images/store/vip-90d.png',
  battle_pass_premium: '/images/store/battle-pass.png',
};

const CATEGORY_FALLBACK_BG: Record<PayPalProductCategory, string> = {
  VIDACOINS: 'from-amber-950/90 via-zinc-900 to-zinc-950',
  VIP_PASS: 'from-fuchsia-950/90 via-zinc-900 to-zinc-950',
  BATTLE_PASS: 'from-emerald-950/90 via-zinc-900 to-zinc-950',
};

const CATEGORY_ICON: Record<PayPalProductCategory, string> = {
  VIDACOINS: '🪙',
  VIP_PASS: '👑',
  BATTLE_PASS: '🎟️',
};

const ORDER_STATUS_LABELS: Record<PaymentOrderSummary['status'], string> = {
  CREATED: 'Pendiente',
  COMPLETED: 'Completado',
  FAILED: 'Fallido',
  CANCELLED: 'Cancelado',
  REFUNDED: 'Reembolsado',
};

type PayPalStoreSectionProps = {
  mode: 'landing' | 'ingame';
  onRequireAuth?: (product: PayPalStoreProduct) => void;
  onPurchaseComplete?: () => void;
};

export default function PayPalStoreSection({
  mode,
  onRequireAuth,
  onPurchaseComplete,
}: PayPalStoreSectionProps) {
  const { token, player, refreshPlayer } = useAuth();
  const [catalog, setCatalog] = useState<PayPalCatalogResponse>({
    configured: false,
    environment: 'SANDBOX',
    currency: 'EUR',
    products: FALLBACK_PRODUCTS,
  });
  const [catalogLoaded, setCatalogLoaded] = useState(false);
  const [filter, setFilter] = useState<'ALL' | PayPalProductCategory>('ALL');
  const [busyProductId, setBusyProductId] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [orders, setOrders] = useState<PaymentOrderSummary[]>([]);
  const [highlightedProductId, setHighlightedProductId] = useState<
    string | null
  >(null);
  const handledCaptureOrderRef = useRef<string | null>(null);

  const loadCatalog = useCallback(async () => {
    try {
      const data = await api.paymentsCatalog();
      if (data && Array.isArray(data.products)) {
        setCatalog(data);
        setCatalogLoaded(true);
      }
    } catch {
      setCatalogLoaded(false);
    }
  }, []);

  const loadOrders = useCallback(async () => {
    if (!token || mode !== 'ingame') return;
    try {
      const list = await api.myPaymentOrders();
      setOrders(Array.isArray(list) ? list : []);
    } catch {
      /* ignore */
    }
  }, [token, mode]);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const pendingProduct = params.get('product');
    if (pendingProduct) {
      setHighlightedProductId(pendingProduct);
    }

    const paypalStatus = params.get('paypal_status');
    const paypalOrderId = params.get('token');
    if (!paypalStatus) return;

    const cleanPayPalParams = () => {
      const next = new URLSearchParams(window.location.search);
      next.delete('paypal_status');
      next.delete('paypal_source');
      next.delete('token');
      next.delete('PayerID');
      const qs = next.toString();
      const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', nextUrl);
    };

    if (paypalStatus === 'cancelled') {
      setStatusBanner({
        type: 'info',
        text: 'Has cancelado el pago en PayPal. No se ha realizado ningún cargo.',
      });
      cleanPayPalParams();
      return;
    }

    if (paypalStatus === 'approved' && paypalOrderId) {
      if (!token) {
        setStatusBanner({
          type: 'info',
          text: 'Inicia sesión en tu cuenta para confirmar y acreditar tu pago de PayPal.',
        });
        return;
      }
      if (handledCaptureOrderRef.current === paypalOrderId) return;
      handledCaptureOrderRef.current = paypalOrderId;

      setStatusBanner({
        type: 'info',
        text: 'Confirmando pago con PayPal y acreditando tu cuenta…',
      });

      void (async () => {
        try {
          const captured = await api.capturePayPalOrder(paypalOrderId);
          playCoinSfx();
          setStatusBanner({
            type: 'success',
            text: `✓ Pago confirmado (${captured.productName}): ${captured.rewardDetail}.`,
          });
          await refreshPlayer();
          await loadOrders();
          onPurchaseComplete?.();
        } catch (err: unknown) {
          setStatusBanner({
            type: 'error',
            text:
              err instanceof Error
                ? err.message
                : 'No se pudo confirmar la captura del pago en PayPal.',
          });
        } finally {
          cleanPayPalParams();
        }
      })();
    }
  }, [token, refreshPlayer, loadOrders, onPurchaseComplete]);

  async function handleCheckout(product: PayPalStoreProduct) {
    setStatusBanner(null);

    if (!token) {
      if (typeof window !== 'undefined') {
        sessionStorage.setItem(PENDING_PAYPAL_PRODUCT_KEY, product.id);
      }
      onRequireAuth?.(product);
      return;
    }

    if (!catalogLoaded || !catalog.configured) {
      setStatusBanner({
        type: 'error',
        text: 'PayPal aún no está activado con credenciales en el servidor. Configura PAYPAL_CLIENT_ID y PAYPAL_CLIENT_SECRET en Railway.',
      });
      return;
    }

    setBusyProductId(product.id);
    try {
      const order = await api.createPayPalOrder({
        productId: product.id,
        returnPath: mode === 'landing' ? '/' : '/play',
        source: mode,
      });
      window.location.assign(order.approvalUrl);
    } catch (err: unknown) {
      setStatusBanner({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Error iniciando el pago con PayPal',
      });
      setBusyProductId(null);
    }
  }

  const visibleProducts =
    filter === 'ALL'
      ? catalog.products
      : catalog.products.filter((p) => p.category === filter);

  const isGuest = Boolean(player?.user?.isGuest);
  const canPayNow = Boolean(!token || (catalogLoaded && catalog.configured));

  const content = (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-sky-400/50 bg-sky-500/20 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-sky-300">
              💳 Tienda Oficial · PayPal Checkout
            </span>
            {catalog.environment === 'SANDBOX' ? (
              <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-amber-300">
                🧪 Modo Pruebas · PayPal Sandbox
              </span>
            ) : (
              <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                🔒 Pagos Reales en EUR
              </span>
            )}
          </div>

          {mode === 'landing' ? (
            <>
              <h2 className="mt-3 text-3xl font-black tracking-tight text-white sm:text-4xl">
                Recarga VidaCoins, Club VIP y Battle Pass con PayPal
              </h2>
              <p className="mt-2 max-w-2xl text-sm text-zinc-300">
                Compra segura con PayPal Orders v2 y entrega automática al
                instante en tu personaje. Puedes conseguir VidaCoins jugando o
                recargar directamente aquí.
              </p>
            </>
          ) : (
            <>
              <h3 className="mt-3 text-lg font-black text-white">
                Recarga Instantánea con PayPal
              </h3>
              <p className="mt-1 text-xs text-zinc-400">
                Los paquetes de VidaCoins, pases Club VIP y Battle Pass Premium
                se acreditan automáticamente al confirmar el pago en PayPal.
              </p>
            </>
          )}
        </div>

        {token && player && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-500/30 bg-zinc-900/85 px-3.5 py-2 text-xs">
            <span className="text-zinc-400">Tu cuenta:</span>
            <strong className="text-white">{player.displayName}</strong>
            <span className="rounded bg-amber-500/20 px-2 py-0.5 font-black text-amber-300">
              {player.vidaCoins} VC
            </span>
          </div>
        )}
      </div>

      {catalogLoaded && !catalog.configured && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-950/25 px-4 py-3 text-xs text-amber-200">
          <strong>PayPal pendiente de activar claves en el servidor:</strong> el
          catálogo y las rutas ya están listos; añade{' '}
          <code className="rounded bg-zinc-900 px-1 py-0.5 text-amber-300">
            PAYPAL_CLIENT_ID
          </code>{' '}
          y{' '}
          <code className="rounded bg-zinc-900 px-1 py-0.5 text-amber-300">
            PAYPAL_CLIENT_SECRET
          </code>{' '}
          en Railway para habilitar el botón de cobro.
        </div>
      )}

      {token && isGuest && (
        <div className="rounded-xl border border-sky-500/40 bg-sky-950/25 px-4 py-2.5 text-xs text-sky-200">
          Estás en sesión de <strong>Invitado</strong>. Te recomendamos guardar
          tu cuenta con correo electrónico antes o después de comprar para no
          perder tus VidaCoins ni tu pase VIP al cambiar de dispositivo.
        </div>
      )}

      {statusBanner && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs font-medium ${
            statusBanner.type === 'success'
              ? 'border-emerald-500/50 bg-emerald-950/35 text-emerald-200'
              : statusBanner.type === 'error'
                ? 'border-rose-500/50 bg-rose-950/35 text-rose-200'
                : 'border-sky-500/40 bg-sky-950/30 text-sky-200'
          }`}
        >
          {statusBanner.text}
        </div>
      )}

      <div className="flex flex-wrap gap-1.5">
        {CATEGORY_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
              filter === tab.id
                ? 'border-sky-400 bg-sky-500 text-zinc-950 shadow-md shadow-sky-500/20'
                : 'border-zinc-800 bg-zinc-900/80 text-zinc-300 hover:border-sky-500/40 hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {visibleProducts.map((product) => {
          const isBusy = busyProductId === product.id;
          const isHighlighted = highlightedProductId === product.id;
          const thumbnailSrc = PRODUCT_THUMBNAILS[product.id];
          return (
            <div
              key={product.id}
              className={`group flex flex-col justify-between overflow-hidden rounded-2xl border transition ${
                isHighlighted
                  ? 'border-sky-400 bg-sky-950/25 shadow-lg shadow-sky-500/20'
                  : product.highlight
                    ? 'border-amber-500/45 bg-zinc-900/90 shadow-lg shadow-amber-500/10'
                    : 'border-zinc-800 bg-zinc-900/75 hover:border-zinc-700'
              }`}
            >
              <div>
                <div
                  className={`relative aspect-video w-full overflow-hidden bg-gradient-to-br ${CATEGORY_FALLBACK_BG[product.category]}`}
                >
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 flex items-center justify-center text-4xl opacity-35"
                  >
                    {CATEGORY_ICON[product.category]}
                  </div>
                  {thumbnailSrc && (
                    <img
                      src={thumbnailSrc}
                      alt={product.name}
                      loading="lazy"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                      className="relative z-10 h-full w-full object-cover transition duration-500 group-hover:scale-105"
                    />
                  )}
                  <div className="pointer-events-none absolute inset-0 z-20 bg-gradient-to-t from-zinc-950/90 via-zinc-950/20 to-transparent" />
                  <div className="absolute left-2.5 right-2.5 top-2.5 z-30 flex items-center justify-between gap-2">
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-bold backdrop-blur-md ${CATEGORY_STYLES[product.category]}`}
                    >
                      {CATEGORY_LABELS[product.category]}
                    </span>
                    {product.badge && (
                      <span className="rounded bg-amber-500 px-2 py-0.5 text-[10px] font-black text-zinc-950 shadow">
                        {product.badge}
                      </span>
                    )}
                  </div>
                </div>

                <div className="p-4 pb-0">
                  <h4 className="text-base font-black text-white">
                    {product.name}
                  </h4>
                  <p className="mt-0.5 text-xs font-semibold text-amber-300">
                    {product.subtitle}
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-zinc-400">
                    {product.description}
                  </p>
                </div>
              </div>

              <div className="mt-4 space-y-2.5 border-t border-zinc-800/80 p-4 pt-3">
                <div className="flex items-baseline justify-between">
                  <span className="text-[11px] text-zinc-400">Total</span>
                  <span className="text-xl font-black text-white">
                    {product.amountEur.toLocaleString('es-ES', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}{' '}
                    €
                  </span>
                </div>

                <button
                  type="button"
                  disabled={Boolean(busyProductId) || !canPayNow}
                  onClick={() => {
                    void handleCheckout(product);
                  }}
                  className="w-full rounded-xl bg-gradient-to-r from-[#0070ba] to-[#003087] px-3 py-2.5 text-xs font-black tracking-wide text-white shadow-md transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isBusy
                    ? 'Redirigiendo a PayPal…'
                    : !token && mode === 'landing'
                      ? 'Entrar y Pagar con PayPal'
                      : !catalogLoaded || !catalog.configured
                        ? 'PayPal pendiente de claves'
                        : 'Pagar con PayPal'}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {mode === 'ingame' && orders.length > 0 && (
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-2.5">
          <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
            Historial reciente de pagos PayPal
          </h4>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-800 text-[11px] text-zinc-500">
                  <th className="py-1.5 pr-3">Producto</th>
                  <th className="py-1.5 pr-3">Importe</th>
                  <th className="py-1.5 pr-3">Entorno</th>
                  <th className="py-1.5 pr-3">Estado</th>
                  <th className="py-1.5">Fecha</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60">
                {orders.map((order) => (
                  <tr key={order.id} className="text-zinc-300">
                    <td className="py-2 pr-3 font-medium text-white">
                      {order.productName}
                    </td>
                    <td className="py-2 pr-3 font-bold text-amber-300">
                      {order.amountEur.toLocaleString('es-ES', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}{' '}
                      €
                    </td>
                    <td className="py-2 pr-3 text-[11px] text-zinc-400">
                      {order.environment}
                    </td>
                    <td className="py-2 pr-3">
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                          order.status === 'COMPLETED'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : order.status === 'CREATED'
                              ? 'bg-sky-500/20 text-sky-300'
                              : 'bg-rose-500/20 text-rose-300'
                        }`}
                      >
                        {ORDER_STATUS_LABELS[order.status] ?? order.status}
                      </span>
                    </td>
                    <td className="py-2 text-[11px] text-zinc-400">
                      {new Date(order.createdAt).toLocaleDateString('es-ES')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );

  if (mode === 'landing') {
    return (
      <section
        id="tienda"
        className="border-t border-sky-500/30 bg-gradient-to-b from-zinc-950 via-sky-950/15 to-zinc-950 py-16 backdrop-blur-md"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6">{content}</div>
      </section>
    );
  }

  return content;
}
