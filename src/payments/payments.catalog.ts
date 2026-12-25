export type PayPalProductCategory = 'VIDACOINS' | 'VIP_PASS' | 'BATTLE_PASS';

export interface PayPalStoreProduct {
  id: string;
  category: PayPalProductCategory;
  name: string;
  subtitle: string;
  description: string;
  amountEur: number;
  currencyCode: 'EUR';
  vidaCoinsGranted: number;
  vipDaysGranted: number;
  unlocksBattlePassPremium: boolean;
  badge?: string;
  highlight?: boolean;
}

export const PAYPAL_STORE_PRODUCTS: PayPalStoreProduct[] = [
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
      'Recarga de alto volumen (+33% VC/€) para desbloquear superdeportivos VIP y skins doradas cosméticas.',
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

export function findPayPalStoreProduct(
  productId: string,
): PayPalStoreProduct | undefined {
  return PAYPAL_STORE_PRODUCTS.find((p) => p.id === productId);
}
