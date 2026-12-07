import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  PaymentOrder,
  PaymentOrderStatus,
  PaymentProvider,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SecurityAuditService } from '../security/security-audit.service';
import { VaultCryptoService } from '../security/vault-crypto.service';
import { AntiCheatService } from '../security/anti-cheat.service';
import { CreatePayPalOrderDto } from './dto/payments.dto';
import {
  PAYPAL_STORE_PRODUCTS,
  findPayPalStoreProduct,
} from './payments.catalog';
import { PayPalApiClient, PayPalOrderResponse } from './paypal-api.client';

const DAY_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly paypalClient: PayPalApiClient,
    @Optional() private readonly auditService?: SecurityAuditService,
    @Optional() private readonly vaultCrypto?: VaultCryptoService,
    @Optional() private readonly antiCheat?: AntiCheatService,
  ) {}

  getCatalog() {
    return {
      configured: this.paypalClient.isConfigured(),
      environment: this.paypalClient.getEnvironment(),
      currency: 'EUR' as const,
      products: PAYPAL_STORE_PRODUCTS,
    };
  }

  async getPlayerOrders(userId: string) {
    const player = await this.prisma.player.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!player) throw new NotFoundException('Player not found');

    const orders = await this.prisma.paymentOrder.findMany({
      where: { playerId: player.id },
      orderBy: { createdAt: 'desc' },
      take: 25,
      select: {
        id: true,
        provider: true,
        environment: true,
        externalOrderId: true,
        productId: true,
        productCategory: true,
        productName: true,
        amountEur: true,
        currencyCode: true,
        vidaCoinsGranted: true,
        vipDaysGranted: true,
        status: true,
        completedAt: true,
        createdAt: true,
      },
    });

    return orders.map((order) => ({
      ...order,
      amountEur: Number(order.amountEur),
    }));
  }

  private resolveFrontendOrigin(): string {
    const configured = (this.configService.get<string>('FRONTEND_URL') ?? '')
      .split(',')[0]
      .trim()
      .replace(/\/+$/, '');
    if (configured && /^https?:\/\//.test(configured)) {
      return configured;
    }
    const isProd = this.configService.get<string>('NODE_ENV') === 'production';
    return isProd
      ? 'https://vidaloca.nexusaiholding.com'
      : 'http://localhost:3001';
  }

  private centsOf(value: unknown): number {
    const num = Number(value);
    if (!Number.isFinite(num)) return NaN;
    return Math.round(num * 100);
  }

  private maskEmail(email: string | null | undefined): string | null {
    if (!email || typeof email !== 'string') return null;
    const trimmed = email.trim();
    if (!trimmed) return null;
    const atIndex = trimmed.indexOf('@');
    if (atIndex <= 0) return '***';
    const local = trimmed.slice(0, atIndex);
    const domain = trimmed.slice(atIndex + 1);
    return `${local[0]}***@${domain}`;
  }

  private protectRawMetadata(
    payload: Record<string, unknown>,
    fallback?: Prisma.InputJsonValue,
  ): Prisma.InputJsonValue {
    if (!this.vaultCrypto) {
      return fallback ?? (payload as unknown as Prisma.InputJsonValue);
    }
    const encryptedEnvelope = this.vaultCrypto.encryptJson(payload);
    return {
      encryptedEnvelope,
    } as unknown as Prisma.InputJsonValue;
  }

  private describeOrderReward(order: {
    productCategory: string;
    vidaCoinsGranted: number;
    vipDaysGranted: number;
  }): string {
    if (order.productCategory === 'VIDACOINS') {
      return `+${order.vidaCoinsGranted} VidaCoins acreditados en tu cuenta`;
    }
    if (order.productCategory === 'VIP_PASS') {
      return `Club VIP activado (+${order.vipDaysGranted} días)`;
    }
    if (order.productCategory === 'BATTLE_PASS') {
      return 'Battle Pass Premium desbloqueado para la temporada activa';
    }
    return 'Compra completada';
  }

  async createPayPalOrder(
    userId: string,
    dto: CreatePayPalOrderDto,
    ip?: string,
  ) {
    if (!this.paypalClient.isConfigured()) {
      throw new ServiceUnavailableException(
        'Los pagos con PayPal aún no están activados en el servidor.',
      );
    }

    const product = findPayPalStoreProduct(dto.productId);
    if (!product) {
      throw new NotFoundException('Producto de tienda no encontrado');
    }

    const player = await this.prisma.player.findUnique({
      where: { userId },
      select: { id: true, displayName: true },
    });
    if (!player) throw new NotFoundException('Player not found');

    let activeSeasonId: string | null = null;
    if (product.unlocksBattlePassPremium) {
      const season = await this.prisma.battlePassSeason.findFirst({
        where: { isActive: true },
        select: { id: true },
      });
      if (!season) {
        throw new BadRequestException(
          'No hay una temporada activa de Battle Pass disponible ahora mismo',
        );
      }
      activeSeasonId = season.id;

      const existingBp = await this.prisma.battlePassProgress.findUnique({
        where: { playerId: player.id },
        select: { seasonId: true, isPremium: true },
      });
      if (
        existingBp &&
        existingBp.seasonId === season.id &&
        existingBp.isPremium
      ) {
        throw new BadRequestException(
          'Ya tienes el Battle Pass Premium activo en esta temporada',
        );
      }
    }

    const origin = this.resolveFrontendOrigin();
    const returnPath = dto.returnPath === '/' ? '/' : '/play';
    const source = dto.source ?? (returnPath === '/' ? 'landing' : 'ingame');
    const returnUrl = `${origin}${returnPath}?paypal_status=approved&paypal_source=${encodeURIComponent(source)}`;
    const cancelUrl = `${origin}${returnPath}?paypal_status=cancelled&paypal_source=${encodeURIComponent(source)}`;

    const environment = this.paypalClient.getEnvironment();
    const customRef = `${player.id}:${product.id}`;

    const paypalRes = await this.paypalClient.createOrder({
      productId: product.id,
      customId: customRef,
      description: `${product.name} — VidaLoca MMORPG`,
      amountEur: product.amountEur,
      returnUrl,
      cancelUrl,
    });

    const created = await this.prisma.paymentOrder.create({
      data: {
        playerId: player.id,
        provider: PaymentProvider.PAYPAL,
        environment,
        externalOrderId: paypalRes.id,
        productId: product.id,
        productCategory: product.category,
        productName: product.name,
        amountEur: product.amountEur,
        currencyCode: product.currencyCode,
        vidaCoinsGranted: product.vidaCoinsGranted,
        vipDaysGranted: product.vipDaysGranted,
        battlePassSeasonId: activeSeasonId,
        status: PaymentOrderStatus.CREATED,
        rawMetadata: this.protectRawMetadata(
          paypalRes.raw && typeof paypalRes.raw === 'object'
            ? (paypalRes.raw as unknown as Record<string, unknown>)
            : { raw: paypalRes.raw },
          paypalRes.raw as unknown as Prisma.InputJsonValue,
        ),
      },
    });

    await this.auditService?.logEvent({
      actorId: userId,
      eventType: 'PAYMENT_ORDER_CREATED',
      severity: 'INFO',
      target: created.id,
      ip,
      details: {
        provider: 'PAYPAL',
        environment,
        externalOrderId: paypalRes.id,
        productId: product.id,
        amountEur: product.amountEur,
      },
    });

    return {
      orderId: paypalRes.id,
      localOrderId: created.id,
      approvalUrl: paypalRes.approvalUrl,
      environment,
      product,
    };
  }

  async capturePayPalOrder(userId: string, orderId: string, ip?: string) {
    const order = await this.prisma.paymentOrder.findUnique({
      where: { externalOrderId: orderId },
      include: {
        player: {
          select: {
            id: true,
            userId: true,
            vidaCoins: true,
            isVip: true,
            vipExpiresAt: true,
          },
        },
      },
    });

    if (!order) {
      throw new NotFoundException('Orden de pago no encontrada');
    }

    if (order.player.userId !== userId) {
      await this.antiCheat?.recordViolation({
        userId,
        rule: 'PAYMENT_ABUSE',
        severity: 'HIGH',
        evidence: {
          reason: 'unauthorized_capture_attempt',
          orderId: order.id,
          externalOrderId: order.externalOrderId,
          targetPlayerId: order.playerId,
        },
      });
      throw new ForbiddenException(
        'No tienes permiso para capturar esta orden de pago',
      );
    }

    if (order.status === PaymentOrderStatus.COMPLETED) {
      return {
        alreadyCompleted: true,
        orderId: order.externalOrderId,
        status: order.status,
        productId: order.productId,
        productName: order.productName,
        amountEur: Number(order.amountEur),
        rewardDetail: this.describeOrderReward(order),
        player: {
          vidaCoins: order.player.vidaCoins,
          isVip: order.player.isVip,
          vipExpiresAt: order.player.vipExpiresAt,
        },
      };
    }

    if (order.status !== PaymentOrderStatus.CREATED) {
      throw new BadRequestException(
        `La orden se encuentra en estado ${order.status} y no puede capturarse`,
      );
    }

    const paypalOrder = await this.paypalClient.captureOrder(
      order.externalOrderId,
    );
    return this.verifyAndFulfillCapturedOrder(order, paypalOrder, ip, userId);
  }

  private async verifyAndFulfillCapturedOrder(
    order: PaymentOrder,
    paypalOrder: PayPalOrderResponse,
    ip?: string,
    actorUserId?: string,
  ) {
    const capture = paypalOrder.purchase_units?.[0]?.payments?.captures?.[0];
    if (!capture || capture.status !== 'COMPLETED') {
      throw new BadRequestException(
        `El pago en PayPal todavía no está completado (estado: ${capture?.status ?? paypalOrder.status})`,
      );
    }

    const capturedCurrency = capture.amount?.currency_code;
    const expectedCents = this.centsOf(order.amountEur);
    const capturedCents = this.centsOf(capture.amount?.value);

    if (
      capturedCurrency !== order.currencyCode ||
      !Number.isFinite(capturedCents) ||
      capturedCents !== expectedCents
    ) {
      await this.auditService?.logEvent({
        actorId: actorUserId ?? null,
        eventType: 'PAYMENT_AMOUNT_MISMATCH',
        severity: 'HIGH',
        target: order.id,
        ip,
        details: {
          externalOrderId: order.externalOrderId,
          expectedEur: Number(order.amountEur),
          capturedValue: capture.amount?.value,
          capturedCurrency,
        },
      });
      await this.antiCheat?.recordViolation({
        userId: actorUserId,
        playerId: order.playerId,
        rule: 'PAYMENT_ABUSE',
        severity: 'HIGH',
        evidence: {
          reason: 'amount_currency_mismatch',
          orderId: order.id,
          externalOrderId: order.externalOrderId,
          expectedEur: Number(order.amountEur),
          expectedCurrency: order.currencyCode,
          capturedValue: capture.amount?.value,
          capturedCurrency,
        },
      });
      throw new BadRequestException(
        'El importe o divisa capturado no coincide con la orden original',
      );
    }

    return this.fulfillOrderAtomically({
      order,
      externalCaptureId: capture.id,
      payerEmail: paypalOrder.payer?.email_address ?? null,
      rawMetadata: paypalOrder as unknown as Prisma.InputJsonValue,
      ip,
      actorUserId,
    });
  }

  private async fulfillOrderAtomically(input: {
    order: PaymentOrder;
    externalCaptureId: string;
    payerEmail: string | null;
    rawMetadata: Prisma.InputJsonValue;
    ip?: string;
    actorUserId?: string;
  }) {
    const { order, externalCaptureId, payerEmail, rawMetadata } = input;
    const now = new Date();
    const maskedEmail = this.maskEmail(payerEmail);
    const protectedMetadata = this.protectRawMetadata(
      {
        payerEmail: payerEmail ?? null,
        paypalPayload: rawMetadata,
      },
      rawMetadata,
    );

    const result = await this.prisma.$transaction(async (tx) => {
      const lock = await tx.paymentOrder.updateMany({
        where: {
          id: order.id,
          status: PaymentOrderStatus.CREATED,
        },
        data: {
          status: PaymentOrderStatus.COMPLETED,
          externalCaptureId,
          payerEmail: maskedEmail,
          rawMetadata: protectedMetadata,
          completedAt: now,
        },
      });

      if (lock.count === 0) {
        const currentPlayer = await tx.player.findUnique({
          where: { id: order.playerId },
          select: { vidaCoins: true, isVip: true, vipExpiresAt: true },
        });
        return {
          alreadyCompleted: true,
          player: currentPlayer,
        };
      }

      let updatedPlayer: {
        vidaCoins: number;
        isVip: boolean;
        vipExpiresAt: Date | null;
      } | null = null;

      if (order.productCategory === 'VIDACOINS' && order.vidaCoinsGranted > 0) {
        updatedPlayer = await tx.player.update({
          where: { id: order.playerId },
          data: {
            vidaCoins: { increment: order.vidaCoinsGranted },
          },
          select: { vidaCoins: true, isVip: true, vipExpiresAt: true },
        });

        await tx.transactionLog.create({
          data: {
            playerId: order.playerId,
            type: 'PURCHASE',
            amount: order.vidaCoinsGranted,
            currency: 'VIDACOIN',
            reason: `PayPal: ${order.productName} (${Number(order.amountEur).toFixed(2)} €)`,
            reference: order.externalOrderId,
          },
        });
      } else if (
        order.productCategory === 'VIP_PASS' &&
        order.vipDaysGranted > 0
      ) {
        const current = await tx.player.findUnique({
          where: { id: order.playerId },
          select: { vipExpiresAt: true },
        });
        const baseTime =
          current?.vipExpiresAt && current.vipExpiresAt > now
            ? current.vipExpiresAt.getTime()
            : now.getTime();
        const nextExpiry = new Date(baseTime + order.vipDaysGranted * DAY_MS);

        updatedPlayer = await tx.player.update({
          where: { id: order.playerId },
          data: {
            isVip: true,
            vipExpiresAt: nextExpiry,
          },
          select: { vidaCoins: true, isVip: true, vipExpiresAt: true },
        });

        await tx.transactionLog.create({
          data: {
            playerId: order.playerId,
            type: 'PURCHASE',
            amount: order.amountEur,
            currency: 'EUR',
            reason: `PayPal: ${order.productName}`,
            reference: order.externalOrderId,
          },
        });
      } else if (order.productCategory === 'BATTLE_PASS') {
        const season = order.battlePassSeasonId
          ? await tx.battlePassSeason.findUnique({
              where: { id: order.battlePassSeasonId },
            })
          : await tx.battlePassSeason.findFirst({
              where: { isActive: true },
            });

        if (!season) {
          throw new BadRequestException(
            'No hay temporada activa de Battle Pass para acreditar la compra',
          );
        }

        const existingBp = await tx.battlePassProgress.findUnique({
          where: { playerId: order.playerId },
        });

        if (!existingBp) {
          await tx.battlePassProgress.create({
            data: {
              playerId: order.playerId,
              seasonId: season.id,
              level: 1,
              xp: 0,
              isPremium: true,
              rewardsClaimed: [],
            },
          });
        } else if (existingBp.seasonId !== season.id) {
          await tx.battlePassProgress.update({
            where: { id: existingBp.id },
            data: {
              seasonId: season.id,
              level: 1,
              xp: 0,
              isPremium: true,
              rewardsClaimed: [],
            },
          });
        } else {
          await tx.battlePassProgress.update({
            where: { id: existingBp.id },
            data: { isPremium: true },
          });
        }

        updatedPlayer = await tx.player.findUnique({
          where: { id: order.playerId },
          select: { vidaCoins: true, isVip: true, vipExpiresAt: true },
        });

        await tx.transactionLog.create({
          data: {
            playerId: order.playerId,
            type: 'PURCHASE',
            amount: order.amountEur,
            currency: 'EUR',
            reason: `PayPal: ${order.productName}`,
            reference: order.externalOrderId,
          },
        });
      }

      return {
        alreadyCompleted: false,
        player: updatedPlayer,
      };
    });

    if (!result.alreadyCompleted) {
      await this.auditService?.logEvent({
        actorId: input.actorUserId ?? null,
        eventType: 'PAYMENT_ORDER_COMPLETED',
        severity: 'INFO',
        target: order.id,
        ip: input.ip,
        details: {
          externalOrderId: order.externalOrderId,
          externalCaptureId,
          productId: order.productId,
          amountEur: Number(order.amountEur),
        },
      });
    }

    return {
      alreadyCompleted: result.alreadyCompleted,
      orderId: order.externalOrderId,
      status: PaymentOrderStatus.COMPLETED,
      productId: order.productId,
      productName: order.productName,
      amountEur: Number(order.amountEur),
      rewardDetail: this.describeOrderReward(order),
      player: result.player,
    };
  }

  async handlePayPalWebhook(
    headers: Record<string, string | string[] | undefined>,
    payload: Record<string, unknown>,
    ip?: string,
    rawBody?: string,
  ) {
    if (!this.paypalClient.isWebhookConfigured()) {
      throw new ServiceUnavailableException(
        'PayPal Webhook no está configurado en el servidor (falta PAYPAL_WEBHOOK_ID).',
      );
    }

    const isValid = await this.paypalClient.verifyWebhookSignature(
      headers,
      payload,
      rawBody,
    );
    if (!isValid) {
      await this.auditService?.logEvent({
        actorId: null,
        eventType: 'PAYPAL_WEBHOOK_INVALID_SIGNATURE',
        severity: 'HIGH',
        target: 'paypal/webhook',
        ip,
        details: {
          eventType: payload.event_type ?? null,
        },
      });
      throw new UnauthorizedException('Firma de webhook de PayPal inválida');
    }

    const eventType =
      typeof payload.event_type === 'string' ? payload.event_type : '';
    const resource =
      payload.resource && typeof payload.resource === 'object'
        ? (payload.resource as Record<string, unknown>)
        : {};

    if (eventType === 'CHECKOUT.ORDER.APPROVED') {
      const externalOrderId =
        typeof resource.id === 'string' ? resource.id : '';
      if (externalOrderId) {
        const order = await this.prisma.paymentOrder.findUnique({
          where: { externalOrderId },
        });
        if (order && order.status === PaymentOrderStatus.CREATED) {
          const captured =
            await this.paypalClient.captureOrder(externalOrderId);
          await this.verifyAndFulfillCapturedOrder(order, captured, ip);
        }
      }
    } else if (eventType === 'PAYMENT.CAPTURE.COMPLETED') {
      const supplementary = resource.supplementary_data as
        { related_ids?: { order_id?: string } } | undefined;
      const relatedOrderId = supplementary?.related_ids?.order_id;
      const captureId = typeof resource.id === 'string' ? resource.id : '';
      const amount = resource.amount as
        { currency_code?: string; value?: string } | undefined;

      if (relatedOrderId) {
        const order = await this.prisma.paymentOrder.findUnique({
          where: { externalOrderId: relatedOrderId },
        });
        if (order && order.status === PaymentOrderStatus.CREATED) {
          if (
            amount?.currency_code === order.currencyCode &&
            this.centsOf(amount?.value) === this.centsOf(order.amountEur) &&
            captureId
          ) {
            await this.fulfillOrderAtomically({
              order,
              externalCaptureId: captureId,
              payerEmail: null,
              rawMetadata: payload as unknown as Prisma.InputJsonValue,
              ip,
            });
          } else {
            this.logger.warn(
              `Webhook capture mismatch for order ${relatedOrderId}`,
            );
            await this.antiCheat?.recordViolation({
              playerId: order.playerId,
              rule: 'PAYMENT_ABUSE',
              severity: 'HIGH',
              evidence: {
                reason: 'webhook_capture_mismatch',
                orderId: order.id,
                externalOrderId: relatedOrderId,
                expectedEur: Number(order.amountEur),
                expectedCurrency: order.currencyCode,
                capturedValue: amount?.value,
                capturedCurrency: amount?.currency_code,
              },
            });
          }
        }
      }
    } else if (
      eventType === 'PAYMENT.CAPTURE.DENIED' ||
      eventType === 'CHECKOUT.ORDER.VOIDED'
    ) {
      const supplementary = resource.supplementary_data as
        { related_ids?: { order_id?: string } } | undefined;
      const relatedOrderId =
        supplementary?.related_ids?.order_id ??
        (typeof resource.id === 'string' ? resource.id : '');
      if (relatedOrderId) {
        await this.prisma.paymentOrder.updateMany({
          where: {
            externalOrderId: relatedOrderId,
            status: PaymentOrderStatus.CREATED,
          },
          data: {
            status:
              eventType === 'CHECKOUT.ORDER.VOIDED'
                ? PaymentOrderStatus.CANCELLED
                : PaymentOrderStatus.FAILED,
          },
        });
      }
    } else if (
      eventType === 'PAYMENT.CAPTURE.REFUNDED' ||
      eventType === 'PAYMENT.CAPTURE.REVERSED'
    ) {
      const supplementary = resource.supplementary_data as
        | { related_ids?: { order_id?: string; capture_id?: string } }
        | undefined;
      const relatedOrderId = supplementary?.related_ids?.order_id;
      const captureId =
        supplementary?.related_ids?.capture_id ??
        (typeof resource.id === 'string' ? resource.id : '');

      const order = relatedOrderId
        ? await this.prisma.paymentOrder.findUnique({
            where: { externalOrderId: relatedOrderId },
          })
        : captureId
          ? await this.prisma.paymentOrder.findUnique({
              where: { externalCaptureId: captureId },
            })
          : null;

      if (order && order.status === PaymentOrderStatus.COMPLETED) {
        await this.prisma.paymentOrder.updateMany({
          where: {
            id: order.id,
            status: PaymentOrderStatus.COMPLETED,
          },
          data: { status: PaymentOrderStatus.REFUNDED },
        });
        await this.auditService?.logEvent({
          actorId: null,
          eventType: 'PAYMENT_ORDER_REFUNDED',
          severity: 'HIGH',
          target: order.id,
          ip,
          details: {
            eventType,
            externalOrderId: order.externalOrderId,
            externalCaptureId: order.externalCaptureId,
            productId: order.productId,
            amountEur: Number(order.amountEur),
          },
        });
      }
    }

    return { received: true, eventType };
  }
}
