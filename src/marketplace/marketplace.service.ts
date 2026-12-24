import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { MarketListingStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AntiCheatService } from '../security/anti-cheat.service';
import { calculateLevelFromXp } from '../common/utils/level.util';
import { roundEuros, toEuros } from '../common/utils/money.util';
import { isPlayerVipActive } from '../common/utils/vip.util';
import { ensurePlayerWeaponTx } from '../common/utils/weapon.util';
import { CreateListingDto } from './dto/marketplace.dto';

export const MARKETPLACE_FEE_RATE = 0.05; // 5% sink estándar
export const MARKETPLACE_VIP_FEE_RATE = 0.03; // 3% tasa reducida Club VIP (equilibrada anti-P2W)
export const MAX_ACTIVE_LISTINGS_STD = 10;
export const MAX_ACTIVE_LISTINGS_VIP = 20;
export const P2P_PAIR_WINDOW_MS = 60 * 60 * 1000;
export const P2P_PAIR_STRIKE_THRESHOLD = 3;
export const P2P_PAIR_BLOCK_THRESHOLD = 5;

export interface VipShopOffer {
  id: string;
  name: string;
  description: string;
  priceVida: number;
  category:
    'VIP' | 'UTILITY' | 'CHARACTER' | 'CLOTHING' | 'WEAPON' | 'COSMETIC';
  templateName?: string;
}

export const VIP_SHOP_OFFERS: VipShopOffer[] = [
  {
    id: 'vip_7d',
    name: 'Club VIP VidaLoca (7 días)',
    description:
      '+15% XP global, +5% € en misiones y rentas, 3% tasa P2P y acceso a misiones/vehículos/mansiones VIP (sin ventajas de combate).',
    priceVida: 120,
    category: 'VIP',
  },
  {
    id: 'vip_30d',
    name: 'Club VIP VidaLoca (30 días)',
    description:
      'Mes completo VIP con progresión +15% XP, +5% €, catálogo exclusivo y ahorro de 120 VC.',
    priceVida: 360,
    category: 'VIP',
  },
  {
    id: 'vip_90d',
    name: 'Club VIP VidaLoca (90 días · Trimestre)',
    description:
      '90 días de estatus 👑 VIP máximo con ahorro de 640 VC frente a pases semanales.',
    priceVida: 900,
    category: 'VIP',
  },
  {
    id: 'clear_heat',
    name: 'Soborno Limpio (Calor a 0)',
    description:
      'Borra instantáneamente todo tu nivel de búsqueda (Heat 0) y antecedentes activos.',
    priceVida: 35,
    category: 'UTILITY',
  },
  {
    id: 'vip_xp_pack',
    name: 'Contrato Relámpago +1.000 XP',
    description:
      'Inyección directa de +1.000 XP en tu expediente para acelerar subidas de nivel.',
    priceVida: 50,
    category: 'UTILITY',
  },
  {
    id: 'vip_euro_briefcase',
    name: 'Maletín Blindado +15.000 €',
    description:
      'Liquidez inmediata de 15.000 € limpios acreditados al instante en tu cuenta.',
    priceVida: 80,
    category: 'UTILITY',
  },
  {
    id: 'gadget_blackbox',
    name: 'Caja Negra Anti-Radar Pro',
    description:
      'Contramedida electrónica que reduce calor y mejora huida en golpes (intercambiable P2P).',
    priceVida: 50,
    category: 'UTILITY',
    templateName: 'Caja Negra Anti-Radar Pro',
  },
  {
    id: 'skill_master_vip',
    name: 'Carta Maestra: Imperio VIP',
    description:
      'Manual confidencial de alta gestión y expansión patrimonial (intercambiable P2P).',
    priceVida: 70,
    category: 'UTILITY',
    templateName: 'Carta Maestra: Imperio VIP',
  },
  {
    id: 'char_dona_ibiza',
    name: 'La Jefa de Ibiza',
    description:
      'Personaje jugable exclusivo con +10% reputación y presencia nocturna balear (equipa en Personaje).',
    priceVida: 140,
    category: 'CHARACTER',
    templateName: 'La Jefa de Ibiza',
  },
  {
    id: 'char_sombra_madrid',
    name: 'Agente Sombra CNI',
    description:
      'Operador encubierto de élite con sigilo mejorado en infiltraciones urbanas.',
    priceVida: 110,
    category: 'CHARACTER',
    templateName: 'Agente Sombra CNI',
  },
  {
    id: 'char_piloto_apex',
    name: 'Piloto Nocturno Apex',
    description:
      'As del volante underground especializado en fugas de autopista y circuitos.',
    priceVida: 95,
    category: 'CHARACTER',
    templateName: 'Piloto Nocturno Apex',
  },
  {
    id: 'char_magnate_banus',
    name: 'Magnate de Puerto Banús',
    description:
      'Perfil legendario de alto standing con bonificación de negociación en Marbella.',
    priceVida: 160,
    category: 'CHARACTER',
    templateName: 'Magnate de Puerto Banús',
  },
  {
    id: 'cloth_traje_marbella',
    name: 'Esmoquin Blanco Puerto Banús',
    description:
      'Vestimenta de gala VIP perfecta para casinos, clubes exclusivos y subastas.',
    priceVida: 55,
    category: 'CLOTHING',
    templateName: 'Esmoquin Blanco Puerto Banús',
  },
  {
    id: 'cloth_chaqueta_drift',
    name: 'Chaqueta Cuero Apex Drift',
    description:
      'Prenda técnica ignífuga para pilotos nocturnos (intercambiable en P2P).',
    priceVida: 40,
    category: 'CLOTHING',
    templateName: 'Chaqueta Cuero Apex Drift',
  },
  {
    id: 'cloth_traje_blindado',
    name: 'Gabardina Táctica Kevlar',
    description:
      'Abrigo elegante con placas balísticas ocultas (+22 blindaje en asaltos).',
    priceVida: 85,
    category: 'CLOTHING',
    templateName: 'Gabardina Táctica Kevlar',
  },
  {
    id: 'cloth_gafas_oro',
    name: 'Gafas Aviador Oro 24K',
    description:
      'Complemento de lujo con filtro nocturno polarizado y carisma VIP.',
    priceVida: 35,
    category: 'CLOTHING',
    templateName: 'Gafas Aviador Oro 24K',
  },
  {
    id: 'weap_desert_gold',
    name: 'Desert Eagle Baño Oro',
    description:
      'Pistola pesada calibre .50 personalizada en oro de colección (equipa o vende en P2P).',
    priceVida: 125,
    category: 'WEAPON',
    templateName: 'Desert Eagle Baño Oro',
  },
  {
    id: 'weap_katana_neo',
    name: 'Katana Fibra Carbono Neo',
    description:
      'Hoja táctica silenciosa ultraligera para infiltraciones sin disparos.',
    priceVida: 90,
    category: 'WEAPON',
    templateName: 'Katana Fibra Carbono Neo',
  },
  {
    id: 'cosmetic_plate',
    name: 'Matrícula Dorada VIP',
    description:
      'Placa personalizada con acabado oro cepillado (intercambiable en P2P).',
    priceVida: 60,
    category: 'COSMETIC',
    templateName: 'Matrícula Dorada VIP',
  },
  {
    id: 'cosmetic_neon',
    name: 'Kit Neón Azul Nocturno',
    description:
      'Iluminación LED inferior para autopistas nocturnas (intercambiable en P2P).',
    priceVida: 45,
    category: 'COSMETIC',
    templateName: 'Kit Neón Azul Nocturno',
  },
  {
    id: 'cosmetic_founder',
    name: 'Emblema Fundador VidaLoca',
    description:
      'Insignia legendaria de prestigio (intercambiable en el Mercado Negro P2P).',
    priceVida: 180,
    category: 'COSMETIC',
    templateName: 'Emblema Fundador VidaLoca',
  },
];

@Injectable()
export class MarketplaceService {
  constructor(
    private prisma: PrismaService,
    @Optional() private readonly antiCheat?: AntiCheatService,
  ) {}

  async listActiveListings() {
    const listings = await this.prisma.marketListing.findMany({
      where: { status: MarketListingStatus.ACTIVE },
      include: {
        template: true,
        seller: {
          select: {
            id: true,
            displayName: true,
            level: true,
            isVip: true,
            vipExpiresAt: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 60,
    });
    return listings.map((listing) => ({
      ...listing,
      seller: listing.seller
        ? {
            id: listing.seller.id,
            displayName: listing.seller.displayName,
            level: listing.seller.level,
            isVip: isPlayerVipActive(listing.seller),
          }
        : listing.seller,
    }));
  }

  async createListing(userId: string, dto: CreateListingDto) {
    this.antiCheat?.assertFinitePositive(
      dto.priceEuros,
      'priceEuros',
      50_000_000,
    );
    if (!Number.isInteger(dto.quantity) || dto.quantity < 1) {
      throw new BadRequestException('La cantidad debe ser un entero positivo');
    }

    const player = await this.prisma.player.findUnique({ where: { userId } });
    if (!player) throw new NotFoundException('Player not found');

    this.antiCheat?.assertActionCooldown(
      userId,
      'p2p_list',
      2000,
      'Espera un momento antes de publicar otro anuncio P2P',
    );

    const priceEuros = roundEuros(dto.priceEuros);
    const maxActiveListings = isPlayerVipActive(player)
      ? MAX_ACTIVE_LISTINGS_VIP
      : MAX_ACTIVE_LISTINGS_STD;

    return this.prisma.$transaction(async (tx) => {
      const invItem = await tx.inventoryItem.findFirst({
        where: { id: dto.inventoryItemId, playerId: player.id },
        include: { template: true },
      });

      if (!invItem) {
        throw new NotFoundException('Ítem no encontrado en tu inventario');
      }
      if (invItem.equipped) {
        throw new BadRequestException(
          'Desequipa el objeto antes de ponerlo a la venta en el mercado P2P',
        );
      }
      if (invItem.quantity < dto.quantity) {
        throw new BadRequestException(
          `Cantidad insuficiente (tienes ${invItem.quantity})`,
        );
      }

      if (tx.marketListing.count) {
        const activeCount = await tx.marketListing.count({
          where: {
            sellerId: player.id,
            status: MarketListingStatus.ACTIVE,
          },
        });
        if (activeCount >= maxActiveListings) {
          throw new BadRequestException(
            `Has alcanzado el máximo de ${maxActiveListings} anuncios P2P activos simultáneos`,
          );
        }
      }

      const templateEuros = toEuros(invItem.template?.priceEuros);
      const unitRef =
        templateEuros > 0
          ? templateEuros
          : invItem.template?.priceVida && invItem.template.priceVida > 0
            ? invItem.template.priceVida * 60
            : 500;
      const fairTotal = Math.max(50, unitRef * dto.quantity);
      const minAllowed = Math.max(10, Math.round(fairTotal * 0.15));
      const maxAllowed = Math.max(50_000, Math.round(fairTotal * 15));

      if (priceEuros < minAllowed || priceEuros > maxAllowed) {
        await this.antiCheat?.recordViolation({
          userId,
          playerId: player.id,
          rule: 'ECONOMY_TAMPER',
          severity: 'MEDIUM',
          evidence: {
            reason: 'p2p_price_out_of_band',
            templateName: invItem.template?.name,
            priceEuros,
            minAllowed,
            maxAllowed,
          },
        });
        throw new BadRequestException(
          `Precio fuera de banda anti-lavado para ${invItem.template?.name ?? 'este ítem'} (${minAllowed.toLocaleString('es-ES')} € – ${maxAllowed.toLocaleString('es-ES')} €).`,
        );
      }

      if (invItem.quantity === dto.quantity) {
        const removed = await tx.inventoryItem.deleteMany({
          where: {
            id: invItem.id,
            playerId: player.id,
            equipped: false,
            quantity: dto.quantity,
          },
        });
        if (removed.count === 0) {
          throw new BadRequestException(
            'El objeto cambió durante la publicación; inténtalo de nuevo',
          );
        }
      } else {
        const decremented = await tx.inventoryItem.updateMany({
          where: {
            id: invItem.id,
            playerId: player.id,
            equipped: false,
            quantity: { gte: dto.quantity },
          },
          data: { quantity: { decrement: dto.quantity } },
        });
        if (decremented.count === 0) {
          throw new BadRequestException(
            'Cantidad insuficiente durante la publicación; inténtalo de nuevo',
          );
        }
      }

      const created = await tx.marketListing.create({
        data: {
          sellerId: player.id,
          templateId: invItem.templateId,
          quantity: dto.quantity,
          priceEuros,
          status: MarketListingStatus.ACTIVE,
        },
        include: {
          template: true,
          seller: {
            select: {
              id: true,
              displayName: true,
              level: true,
              isVip: true,
              vipExpiresAt: true,
            },
          },
        },
      });
      return {
        ...created,
        seller: created.seller
          ? {
              id: created.seller.id,
              displayName: created.seller.displayName,
              level: created.seller.level,
              isVip: isPlayerVipActive(created.seller),
            }
          : created.seller,
      };
    });
  }

  async buyListing(userId: string, listingId: string) {
    const buyer = await this.prisma.player.findUnique({ where: { userId } });
    if (!buyer) throw new NotFoundException('Player not found');

    this.antiCheat?.assertActionCooldown(
      userId,
      'p2p_buy',
      1500,
      'Espera un momento entre compras en el Mercado P2P',
    );

    return this.prisma.$transaction(async (tx) => {
      const listing = await tx.marketListing.findUnique({
        where: { id: listingId },
        include: { template: true },
      });
      if (!listing) throw new NotFoundException('Anuncio no encontrado');
      if (listing.status !== MarketListingStatus.ACTIVE) {
        throw new BadRequestException('Este anuncio ya no está disponible');
      }
      if (listing.sellerId === buyer.id) {
        throw new BadRequestException(
          'No puedes comprar tu propio anuncio; cancélalo para recuperarlo.',
        );
      }

      if (tx.marketListing.count) {
        const windowStart = new Date(Date.now() - P2P_PAIR_WINDOW_MS);
        const recentPairTrades = await tx.marketListing.count({
          where: {
            sellerId: listing.sellerId,
            buyerId: buyer.id,
            status: MarketListingStatus.SOLD,
            soldAt: { gte: windowStart },
          },
        });
        if (recentPairTrades >= P2P_PAIR_BLOCK_THRESHOLD) {
          await this.antiCheat?.recordViolation({
            userId,
            playerId: buyer.id,
            rule: 'ECONOMY_TAMPER',
            severity: 'HIGH',
            evidence: {
              reason: 'p2p_pair_laundering_limit',
              sellerId: listing.sellerId,
              recentPairTrades,
            },
          });
          throw new ForbiddenException(
            `Protección anti-lavado: máximo ${P2P_PAIR_BLOCK_THRESHOLD} operaciones por hora con el mismo vendedor.`,
          );
        }
        if (recentPairTrades >= P2P_PAIR_STRIKE_THRESHOLD) {
          await this.antiCheat?.recordViolation({
            userId,
            playerId: buyer.id,
            rule: 'ECONOMY_TAMPER',
            severity: 'LOW',
            blocked: false,
            evidence: {
              reason: 'p2p_frequent_pair_warning',
              sellerId: listing.sellerId,
              recentPairTrades,
            },
          });
        }
      }

      const now = new Date();
      const lock = await tx.marketListing.updateMany({
        where: { id: listing.id, status: MarketListingStatus.ACTIVE },
        data: {
          status: MarketListingStatus.SOLD,
          buyerId: buyer.id,
          soldAt: now,
        },
      });
      if (lock.count === 0) {
        throw new BadRequestException('El anuncio acaba de ser vendido');
      }

      const listingPriceEuros = toEuros(listing.priceEuros);
      const debit = await tx.player.updateMany({
        where: { id: buyer.id, euros: { gte: listing.priceEuros } },
        data: { euros: { decrement: listing.priceEuros } },
      });
      if (debit.count === 0) {
        throw new BadRequestException(
          `No tienes suficientes euros (necesitas ${listingPriceEuros}€)`,
        );
      }

      const seller = await tx.player.findUnique({
        where: { id: listing.sellerId },
        select: { isVip: true, vipExpiresAt: true },
      });
      const sellerIsVip = seller ? isPlayerVipActive(seller) : false;
      const feeRate = sellerIsVip
        ? MARKETPLACE_VIP_FEE_RATE
        : MARKETPLACE_FEE_RATE;
      const fee = roundEuros(listingPriceEuros * feeRate);
      const sellerNet = roundEuros(listingPriceEuros - fee);

      await tx.player.update({
        where: { id: listing.sellerId },
        data: { euros: { increment: sellerNet } },
      });

      const existingStack = await tx.inventoryItem.findFirst({
        where: {
          playerId: buyer.id,
          templateId: listing.templateId,
          equipped: false,
        },
      });
      if (existingStack) {
        await tx.inventoryItem.update({
          where: { id: existingStack.id },
          data: { quantity: { increment: listing.quantity } },
        });
      } else {
        await tx.inventoryItem.create({
          data: {
            playerId: buyer.id,
            templateId: listing.templateId,
            quantity: listing.quantity,
            equipped: false,
          },
        });
      }

      await ensurePlayerWeaponTx(tx, buyer.id, listing.template);

      await tx.transactionLog.createMany({
        data: [
          {
            playerId: buyer.id,
            type: 'PURCHASE',
            amount: listing.priceEuros,
            currency: 'EUR',
            reason: `P2P Compra: ${listing.quantity}x ${listing.template.name}`,
            reference: listing.id,
          },
          {
            playerId: listing.sellerId,
            type: 'EARN',
            amount: sellerNet,
            currency: 'EUR',
            reason: `P2P Venta (${sellerIsVip ? '3% tasa VIP' : '5% tasa'}): ${listing.quantity}x ${listing.template.name}`,
            reference: listing.id,
          },
        ],
      });

      return {
        listingId: listing.id,
        itemName: listing.template.name,
        quantity: listing.quantity,
        priceEuros: listing.priceEuros,
        feeEuros: fee,
        feeRate,
        vipDiscountApplied: sellerIsVip,
        sellerNetEuros: sellerNet,
      };
    });
  }

  async cancelListing(userId: string, listingId: string) {
    const player = await this.prisma.player.findUnique({ where: { userId } });
    if (!player) throw new NotFoundException('Player not found');

    return this.prisma.$transaction(async (tx) => {
      const listing = await tx.marketListing.findUnique({
        where: { id: listingId },
      });
      if (!listing) throw new NotFoundException('Anuncio no encontrado');
      if (listing.sellerId !== player.id) {
        throw new ForbiddenException('No eres el vendedor de este anuncio');
      }
      if (listing.status !== MarketListingStatus.ACTIVE) {
        throw new BadRequestException('El anuncio ya no está activo');
      }

      const lock = await tx.marketListing.updateMany({
        where: {
          id: listing.id,
          sellerId: player.id,
          status: MarketListingStatus.ACTIVE,
        },
        data: { status: MarketListingStatus.CANCELLED },
      });
      if (lock.count === 0) {
        throw new BadRequestException('No se pudo cancelar el anuncio');
      }

      const existingStack = await tx.inventoryItem.findFirst({
        where: {
          playerId: player.id,
          templateId: listing.templateId,
          equipped: false,
        },
      });
      if (existingStack) {
        await tx.inventoryItem.update({
          where: { id: existingStack.id },
          data: { quantity: { increment: listing.quantity } },
        });
      } else {
        await tx.inventoryItem.create({
          data: {
            playerId: player.id,
            templateId: listing.templateId,
            quantity: listing.quantity,
            equipped: false,
          },
        });
      }

      return { cancelled: true, listingId: listing.id };
    });
  }

  getVipShopCatalog() {
    return VIP_SHOP_OFFERS;
  }

  async buyVipOffer(userId: string, offerId: string) {
    const offer = VIP_SHOP_OFFERS.find((o) => o.id === offerId);
    if (!offer) throw new NotFoundException('Oferta VIP no encontrada');

    return this.prisma.$transaction(async (tx) => {
      const initialPlayer = await tx.player.findUnique({
        where: { userId },
        select: { id: true },
      });
      if (!initialPlayer) throw new NotFoundException('Player not found');

      if (typeof (tx as { $queryRaw?: unknown }).$queryRaw === 'function') {
        await tx.$queryRaw`SELECT id FROM public.players WHERE id = ${initialPlayer.id} FOR UPDATE`;
      }

      const player = await tx.player.findUnique({
        where: { id: initialPlayer.id },
      });
      if (!player) throw new NotFoundException('Player not found');

      const debit = await tx.player.updateMany({
        where: { id: player.id, vidaCoins: { gte: offer.priceVida } },
        data: { vidaCoins: { decrement: offer.priceVida } },
      });
      if (debit.count === 0) {
        throw new BadRequestException(
          `No tienes suficientes VidaCoins (necesitas ${offer.priceVida} VC)`,
        );
      }

      const now = new Date();
      let detail = '';

      if (
        offer.id === 'vip_7d' ||
        offer.id === 'vip_30d' ||
        offer.id === 'vip_90d'
      ) {
        const days =
          offer.id === 'vip_7d' ? 7 : offer.id === 'vip_30d' ? 30 : 90;
        const baseTime =
          player.vipExpiresAt && player.vipExpiresAt > now
            ? player.vipExpiresAt.getTime()
            : now.getTime();
        const nextExpiry = new Date(baseTime + days * 24 * 60 * 60 * 1000);
        await tx.player.update({
          where: { id: player.id },
          data: { isVip: true, vipExpiresAt: nextExpiry },
        });
        detail = `Club VIP activo hasta ${nextExpiry.toLocaleDateString('es-ES')}`;
      } else if (offer.id === 'clear_heat') {
        await tx.player.update({
          where: { id: player.id },
          data: { heat: 0, wantedLevel: 0, jailUntil: null },
        });
        detail = 'Nivel de búsqueda limpiado a 0';
      } else if (offer.id === 'vip_xp_pack') {
        const newXp = (player.xp ?? 0) + 1000;
        const calcLevel = calculateLevelFromXp(newXp);
        const newLevel =
          calcLevel > (player.level ?? 1) ? calcLevel : player.level;
        await tx.player.update({
          where: { id: player.id },
          data: { xp: newXp, level: newLevel },
        });
        detail = `+1.000 XP añadidos (Nv.${newLevel})`;
      } else if (offer.id === 'vip_euro_briefcase') {
        await tx.player.update({
          where: { id: player.id },
          data: { euros: { increment: 15000 } },
        });
        detail = '+15.000 € acreditados en tu cuenta';
      } else if (offer.templateName) {
        const tpl = await tx.itemTemplate.findFirst({
          where: { name: offer.templateName },
        });
        if (!tpl) {
          throw new NotFoundException(
            `Plantilla "${offer.templateName}" no disponible aún`,
          );
        }
        const existing = await tx.inventoryItem.findFirst({
          where: { playerId: player.id, templateId: tpl.id, equipped: false },
        });
        if (existing) {
          await tx.inventoryItem.update({
            where: { id: existing.id },
            data: { quantity: { increment: 1 } },
          });
        } else {
          await tx.inventoryItem.create({
            data: {
              playerId: player.id,
              templateId: tpl.id,
              quantity: 1,
              equipped: false,
            },
          });
        }
        await ensurePlayerWeaponTx(tx, player.id, tpl);
        detail = `${tpl.name} añadido a tu inventario`;
      }

      await tx.transactionLog.create({
        data: {
          playerId: player.id,
          type: 'PURCHASE',
          amount: offer.priceVida,
          currency: 'VIDACOIN',
          reason: `Tienda VIP: ${offer.name}`,
          reference: offer.id,
        },
      });

      return {
        offerId: offer.id,
        name: offer.name,
        priceVida: offer.priceVida,
        detail,
      };
    });
  }
}
