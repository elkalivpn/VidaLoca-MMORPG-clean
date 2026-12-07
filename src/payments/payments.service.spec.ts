import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PaymentOrderStatus, PaymentProvider } from '@prisma/client';
import { PaymentsService } from './payments.service';
import { PayPalApiClient } from './paypal-api.client';
import { PrismaService } from '../prisma/prisma.service';
import { SecurityAuditService } from '../security/security-audit.service';
import { VaultCryptoService } from '../security/vault-crypto.service';
import { AntiCheatService } from '../security/anti-cheat.service';

describe('PaymentsService', () => {
  let service: PaymentsService;
  let prisma: {
    player: { findUnique: jest.Mock; update: jest.Mock };
    battlePassSeason: { findFirst: jest.Mock; findUnique: jest.Mock };
    battlePassProgress: {
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
    };
    paymentOrder: {
      create: jest.Mock;
      findUnique: jest.Mock;
      findMany: jest.Mock;
      updateMany: jest.Mock;
    };
    transactionLog: { create: jest.Mock };
    $transaction: jest.Mock;
  };
  let paypalClient: {
    isConfigured: jest.Mock;
    isWebhookConfigured: jest.Mock;
    getEnvironment: jest.Mock;
    createOrder: jest.Mock;
    captureOrder: jest.Mock;
    verifyWebhookSignature: jest.Mock;
  };
  let auditService: { logEvent: jest.Mock };
  let configValues: Record<string, string>;

  beforeEach(async () => {
    configValues = {
      NODE_ENV: 'test',
      FRONTEND_URL: 'https://vidaloca.nexusaiholding.com',
    };

    prisma = {
      player: {
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      battlePassSeason: {
        findFirst: jest.fn(),
        findUnique: jest.fn(),
      },
      battlePassProgress: {
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      paymentOrder: {
        create: jest.fn(),
        findUnique: jest.fn(),
        findMany: jest.fn(),
        updateMany: jest.fn(),
      },
      transactionLog: {
        create: jest.fn(),
      },
      $transaction: jest.fn((cb: (tx: any) => any) =>
        Promise.resolve(cb(prisma)),
      ),
    };

    paypalClient = {
      isConfigured: jest.fn().mockReturnValue(true),
      isWebhookConfigured: jest.fn().mockReturnValue(true),
      getEnvironment: jest.fn().mockReturnValue('SANDBOX'),
      createOrder: jest.fn(),
      captureOrder: jest.fn(),
      verifyWebhookSignature: jest.fn(),
    };

    auditService = {
      logEvent: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PaymentsService,
        { provide: PrismaService, useValue: prisma },
        { provide: PayPalApiClient, useValue: paypalClient },
        { provide: SecurityAuditService, useValue: auditService },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string) => configValues[key]),
          },
        },
      ],
    }).compile();

    service = module.get(PaymentsService);
  });

  it('returns the public catalog with 8 EUR products and sandbox mode', () => {
    const catalog = service.getCatalog();
    expect(catalog.configured).toBe(true);
    expect(catalog.environment).toBe('SANDBOX');
    expect(catalog.currency).toBe('EUR');
    expect(catalog.products).toHaveLength(8);
  });

  it('throws ServiceUnavailableException when creating order without PayPal keys', async () => {
    paypalClient.isConfigured.mockReturnValue(false);
    await expect(
      service.createPayPalOrder('u-1', { productId: 'vc_150' }),
    ).rejects.toThrow(ServiceUnavailableException);
  });

  it('rejects unknown productId when creating PayPal order', async () => {
    await expect(
      service.createPayPalOrder('u-1', { productId: 'non_existent' }),
    ).rejects.toThrow(NotFoundException);
  });

  it('blocks duplicate Battle Pass Premium checkout in active season', async () => {
    prisma.player.findUnique.mockResolvedValue({
      id: 'p-1',
      displayName: 'ElMadrid',
    });
    prisma.battlePassSeason.findFirst.mockResolvedValue({ id: 'season-1' });
    prisma.battlePassProgress.findUnique.mockResolvedValue({
      seasonId: 'season-1',
      isPremium: true,
    });

    await expect(
      service.createPayPalOrder('u-1', { productId: 'battle_pass_premium' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('creates PayPal order and persists CREATED local order', async () => {
    prisma.player.findUnique.mockResolvedValue({
      id: 'p-1',
      displayName: 'ElMadrid',
    });
    paypalClient.createOrder.mockResolvedValue({
      id: 'PP-ORDER-123',
      status: 'PAYER_ACTION_REQUIRED',
      approvalUrl:
        'https://www.sandbox.paypal.com/checkoutnow?token=PP-ORDER-123',
      raw: { id: 'PP-ORDER-123', status: 'PAYER_ACTION_REQUIRED' },
    });
    prisma.paymentOrder.create.mockResolvedValue({
      id: 'local-1',
      externalOrderId: 'PP-ORDER-123',
    });

    const res = await service.createPayPalOrder('u-1', {
      productId: 'vc_400',
      returnPath: '/',
      source: 'landing',
    });

    expect(res.orderId).toBe('PP-ORDER-123');
    expect(res.approvalUrl).toContain('PP-ORDER-123');
    expect(paypalClient.createOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        productId: 'vc_400',
        amountEur: 6.99,
        returnUrl:
          'https://vidaloca.nexusaiholding.com/?paypal_status=approved&paypal_source=landing',
        cancelUrl:
          'https://vidaloca.nexusaiholding.com/?paypal_status=cancelled&paypal_source=landing',
      }),
    );
    expect(prisma.paymentOrder.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          playerId: 'p-1',
          externalOrderId: 'PP-ORDER-123',
          vidaCoinsGranted: 400,
          status: PaymentOrderStatus.CREATED,
        }),
      }),
    );
  });

  it('forbids capturing an order owned by another user', async () => {
    prisma.paymentOrder.findUnique.mockResolvedValue({
      id: 'local-1',
      externalOrderId: 'PP-ORDER-123',
      status: PaymentOrderStatus.CREATED,
      player: { id: 'p-other', userId: 'u-other' },
    });

    await expect(
      service.capturePayPalOrder('u-1', 'PP-ORDER-123'),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejects capture if PayPal amount or currency mismatches original order', async () => {
    prisma.paymentOrder.findUnique.mockResolvedValue({
      id: 'local-1',
      playerId: 'p-1',
      provider: PaymentProvider.PAYPAL,
      environment: 'SANDBOX',
      externalOrderId: 'PP-ORDER-123',
      productId: 'vc_400',
      productCategory: 'VIDACOINS',
      productName: 'Pack 400 VidaCoins',
      amountEur: 6.99,
      currencyCode: 'EUR',
      vidaCoinsGranted: 400,
      vipDaysGranted: 0,
      status: PaymentOrderStatus.CREATED,
      player: {
        id: 'p-1',
        userId: 'u-1',
        vidaCoins: 10,
        isVip: false,
        vipExpiresAt: null,
      },
    });
    paypalClient.captureOrder.mockResolvedValue({
      id: 'PP-ORDER-123',
      status: 'COMPLETED',
      purchase_units: [
        {
          payments: {
            captures: [
              {
                id: 'CAP-1',
                status: 'COMPLETED',
                amount: { currency_code: 'EUR', value: '0.01' },
              },
            ],
          },
        },
      ],
    });

    await expect(
      service.capturePayPalOrder('u-1', 'PP-ORDER-123'),
    ).rejects.toThrow(BadRequestException);
    expect(auditService.logEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'PAYMENT_AMOUNT_MISMATCH',
        severity: 'HIGH',
      }),
    );
  });

  it('atomically fulfills VIDACOINS order and prevents double-credit on repeat capture', async () => {
    const baseOrder = {
      id: 'local-1',
      playerId: 'p-1',
      provider: PaymentProvider.PAYPAL,
      environment: 'SANDBOX',
      externalOrderId: 'PP-ORDER-123',
      productId: 'vc_400',
      productCategory: 'VIDACOINS',
      productName: 'Pack 400 VidaCoins',
      amountEur: 6.99,
      currencyCode: 'EUR',
      vidaCoinsGranted: 400,
      vipDaysGranted: 0,
      status: PaymentOrderStatus.CREATED,
      player: {
        id: 'p-1',
        userId: 'u-1',
        vidaCoins: 50,
        isVip: false,
        vipExpiresAt: null,
      },
    };
    prisma.paymentOrder.findUnique
      .mockResolvedValueOnce(baseOrder)
      .mockResolvedValueOnce({
        ...baseOrder,
        status: PaymentOrderStatus.COMPLETED,
        player: { ...baseOrder.player, vidaCoins: 450 },
      });
    paypalClient.captureOrder.mockResolvedValue({
      id: 'PP-ORDER-123',
      status: 'COMPLETED',
      payer: { email_address: 'buyer@example.com' },
      purchase_units: [
        {
          payments: {
            captures: [
              {
                id: 'CAP-1',
                status: 'COMPLETED',
                amount: { currency_code: 'EUR', value: '6.99' },
              },
            ],
          },
        },
      ],
    });
    prisma.paymentOrder.updateMany.mockResolvedValue({ count: 1 });
    prisma.player.update.mockResolvedValue({
      vidaCoins: 450,
      isVip: false,
      vipExpiresAt: null,
    });

    const first = await service.capturePayPalOrder('u-1', 'PP-ORDER-123');
    expect(first.alreadyCompleted).toBe(false);
    expect(first.player?.vidaCoins).toBe(450);
    expect(prisma.transactionLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          currency: 'VIDACOIN',
          amount: 400,
          type: 'PURCHASE',
        }),
      }),
    );

    const second = await service.capturePayPalOrder('u-1', 'PP-ORDER-123');
    expect(second.alreadyCompleted).toBe(true);
    expect(prisma.player.update).toHaveBeenCalledTimes(1);
  });

  it('atomically fulfills VIP_PASS and BATTLE_PASS orders', async () => {
    prisma.paymentOrder.findUnique.mockResolvedValueOnce({
      id: 'local-vip',
      playerId: 'p-1',
      provider: PaymentProvider.PAYPAL,
      environment: 'SANDBOX',
      externalOrderId: 'PP-VIP-1',
      productId: 'vip_pass_30d',
      productCategory: 'VIP_PASS',
      productName: 'Club VIP VidaLoca (30 días)',
      amountEur: 6.99,
      currencyCode: 'EUR',
      vidaCoinsGranted: 0,
      vipDaysGranted: 30,
      status: PaymentOrderStatus.CREATED,
      player: {
        id: 'p-1',
        userId: 'u-1',
        vidaCoins: 50,
        isVip: false,
        vipExpiresAt: null,
      },
    });
    paypalClient.captureOrder.mockResolvedValueOnce({
      id: 'PP-VIP-1',
      status: 'COMPLETED',
      purchase_units: [
        {
          payments: {
            captures: [
              {
                id: 'CAP-VIP',
                status: 'COMPLETED',
                amount: { currency_code: 'EUR', value: '6.99' },
              },
            ],
          },
        },
      ],
    });
    prisma.paymentOrder.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.player.findUnique.mockResolvedValueOnce({ vipExpiresAt: null });
    prisma.player.update.mockResolvedValueOnce({
      vidaCoins: 50,
      isVip: true,
      vipExpiresAt: new Date(Date.now() + 30 * 86_400_000),
    });

    const vipRes = await service.capturePayPalOrder('u-1', 'PP-VIP-1');
    expect(vipRes.player?.isVip).toBe(true);

    prisma.paymentOrder.findUnique.mockResolvedValueOnce({
      id: 'local-bp',
      playerId: 'p-1',
      provider: PaymentProvider.PAYPAL,
      environment: 'SANDBOX',
      externalOrderId: 'PP-BP-1',
      productId: 'battle_pass_premium',
      productCategory: 'BATTLE_PASS',
      productName: 'Battle Pass Premium (Temporada Activa)',
      amountEur: 4.99,
      currencyCode: 'EUR',
      vidaCoinsGranted: 0,
      vipDaysGranted: 0,
      battlePassSeasonId: 'season-1',
      status: PaymentOrderStatus.CREATED,
      player: {
        id: 'p-1',
        userId: 'u-1',
        vidaCoins: 50,
        isVip: false,
        vipExpiresAt: null,
      },
    });
    paypalClient.captureOrder.mockResolvedValueOnce({
      id: 'PP-BP-1',
      status: 'COMPLETED',
      purchase_units: [
        {
          payments: {
            captures: [
              {
                id: 'CAP-BP',
                status: 'COMPLETED',
                amount: { currency_code: 'EUR', value: '4.99' },
              },
            ],
          },
        },
      ],
    });
    prisma.paymentOrder.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.battlePassSeason.findUnique.mockResolvedValueOnce({
      id: 'season-1',
    });
    prisma.battlePassProgress.findUnique.mockResolvedValueOnce({
      id: 'bp-1',
      seasonId: 'season-1',
      isPremium: false,
    });
    prisma.battlePassProgress.update.mockResolvedValueOnce({ isPremium: true });
    prisma.player.findUnique.mockResolvedValueOnce({
      vidaCoins: 50,
      isVip: false,
      vipExpiresAt: null,
    });

    const bpRes = await service.capturePayPalOrder('u-1', 'PP-BP-1');
    expect(bpRes.status).toBe(PaymentOrderStatus.COMPLETED);
    expect(prisma.battlePassProgress.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { isPremium: true },
      }),
    );
  });

  it('rejects webhooks with invalid signature and processes valid capture & refund events', async () => {
    paypalClient.verifyWebhookSignature.mockResolvedValueOnce(false);
    await expect(
      service.handlePayPalWebhook(
        {},
        { event_type: 'PAYMENT.CAPTURE.COMPLETED' },
      ),
    ).rejects.toThrow(UnauthorizedException);
    expect(auditService.logEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'PAYPAL_WEBHOOK_INVALID_SIGNATURE',
        severity: 'HIGH',
      }),
    );

    paypalClient.verifyWebhookSignature.mockResolvedValueOnce(true);
    prisma.paymentOrder.findUnique.mockResolvedValueOnce({
      id: 'local-1',
      playerId: 'p-1',
      externalOrderId: 'PP-ORDER-9',
      productId: 'vc_150',
      productCategory: 'VIDACOINS',
      productName: 'Pack 150 VidaCoins',
      amountEur: 2.99,
      currencyCode: 'EUR',
      vidaCoinsGranted: 150,
      vipDaysGranted: 0,
      status: PaymentOrderStatus.CREATED,
    });
    prisma.paymentOrder.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.player.update.mockResolvedValueOnce({
      vidaCoins: 150,
      isVip: false,
      vipExpiresAt: null,
    });

    const captureWebhook = await service.handlePayPalWebhook(
      { 'paypal-transmission-id': 'tx-1' },
      {
        event_type: 'PAYMENT.CAPTURE.COMPLETED',
        resource: {
          id: 'CAP-9',
          amount: { currency_code: 'EUR', value: '2.99' },
          supplementary_data: { related_ids: { order_id: 'PP-ORDER-9' } },
        },
      },
    );
    expect(captureWebhook).toEqual({
      received: true,
      eventType: 'PAYMENT.CAPTURE.COMPLETED',
    });

    paypalClient.verifyWebhookSignature.mockResolvedValueOnce(true);
    prisma.paymentOrder.findUnique.mockResolvedValueOnce({
      id: 'local-1',
      externalOrderId: 'PP-ORDER-9',
      externalCaptureId: 'CAP-9',
      productId: 'vc_150',
      amountEur: 2.99,
      status: PaymentOrderStatus.COMPLETED,
    });
    prisma.paymentOrder.updateMany.mockResolvedValueOnce({ count: 1 });

    const refundWebhook = await service.handlePayPalWebhook(
      { 'paypal-transmission-id': 'tx-2' },
      {
        event_type: 'PAYMENT.CAPTURE.REFUNDED',
        resource: {
          id: 'REF-9',
          supplementary_data: {
            related_ids: { order_id: 'PP-ORDER-9', capture_id: 'CAP-9' },
          },
        },
      },
    );
    expect(refundWebhook).toEqual({
      received: true,
      eventType: 'PAYMENT.CAPTURE.REFUNDED',
    });
    expect(auditService.logEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'PAYMENT_ORDER_REFUNDED',
        severity: 'HIGH',
      }),
    );
  });

  it('masks payerEmail, encrypts rawMetadata with VaultCryptoService, and records PAYMENT_ABUSE violations', async () => {
    const configWithMasterKey = {
      get: jest.fn((key: string) => {
        if (key === 'VAULT_MASTER_KEY') {
          return 'super-secret-master-key-32-chars-minimum-length!';
        }
        return configValues[key];
      }),
    } as unknown as ConfigService;
    const vaultCrypto = new VaultCryptoService(configWithMasterKey);
    const antiCheatMock = {
      recordViolation: jest
        .fn()
        .mockResolvedValue({ strikesInWindow: 1, shouldDisconnect: false }),
    };

    const hardenedService = new PaymentsService(
      prisma as any,
      configWithMasterKey,
      paypalClient as any,
      auditService as any,
      vaultCrypto,
      antiCheatMock as unknown as AntiCheatService,
    );

    // 1. Create order encrypts rawMetadata
    prisma.player.findUnique.mockResolvedValueOnce({
      id: 'p-1',
      displayName: 'ElMadrid',
    });
    paypalClient.createOrder.mockResolvedValueOnce({
      id: 'PP-ENC-1',
      status: 'PAYER_ACTION_REQUIRED',
      approvalUrl: 'https://www.sandbox.paypal.com/checkoutnow?token=PP-ENC-1',
      raw: { id: 'PP-ENC-1', status: 'PAYER_ACTION_REQUIRED' },
    });
    prisma.paymentOrder.create.mockResolvedValueOnce({
      id: 'local-enc-1',
      externalOrderId: 'PP-ENC-1',
    });

    await hardenedService.createPayPalOrder('u-1', { productId: 'vc_150' });
    const createCallArg = prisma.paymentOrder.create.mock.calls[0][0];
    expect(createCallArg.data.rawMetadata).toEqual({
      encryptedEnvelope: expect.objectContaining({
        algorithm: 'AES-256-GCM',
        keyVersion: 1,
      }),
    });

    // 2. Capture order masks payerEmail and encrypts full PII inside encryptedEnvelope
    prisma.paymentOrder.findUnique.mockResolvedValueOnce({
      id: 'local-enc-1',
      playerId: 'p-1',
      provider: PaymentProvider.PAYPAL,
      environment: 'SANDBOX',
      externalOrderId: 'PP-ENC-1',
      productId: 'vc_150',
      productCategory: 'VIDACOINS',
      productName: 'Pack 150 VidaCoins',
      amountEur: 2.99,
      currencyCode: 'EUR',
      vidaCoinsGranted: 150,
      vipDaysGranted: 0,
      status: PaymentOrderStatus.CREATED,
      player: {
        id: 'p-1',
        userId: 'u-1',
        vidaCoins: 0,
        isVip: false,
        vipExpiresAt: null,
      },
    });
    paypalClient.captureOrder.mockResolvedValueOnce({
      id: 'PP-ENC-1',
      status: 'COMPLETED',
      payer: { email_address: 'john.doe@example.com' },
      purchase_units: [
        {
          payments: {
            captures: [
              {
                id: 'CAP-ENC-1',
                status: 'COMPLETED',
                amount: { currency_code: 'EUR', value: '2.99' },
              },
            ],
          },
        },
      ],
    });
    prisma.paymentOrder.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.player.update.mockResolvedValueOnce({
      vidaCoins: 150,
      isVip: false,
      vipExpiresAt: null,
    });

    await hardenedService.capturePayPalOrder('u-1', 'PP-ENC-1');
    const updateCallArg = prisma.paymentOrder.updateMany.mock.calls[0][0];
    expect(updateCallArg.data.payerEmail).toBe('j***@example.com');
    expect(updateCallArg.data.payerEmail).not.toContain('john.doe');
    const storedMetadata = updateCallArg.data.rawMetadata;
    expect(storedMetadata.encryptedEnvelope).toBeDefined();
    expect(JSON.stringify(storedMetadata)).not.toContain(
      'john.doe@example.com',
    );
    const decrypted = vaultCrypto.decryptJson(storedMetadata.encryptedEnvelope);
    expect(decrypted.payerEmail).toBe('john.doe@example.com');

    // 3. Unauthorized capture records PAYMENT_ABUSE
    prisma.paymentOrder.findUnique.mockResolvedValueOnce({
      id: 'local-other',
      playerId: 'p-other',
      externalOrderId: 'PP-OTHER',
      status: PaymentOrderStatus.CREATED,
      player: { id: 'p-other', userId: 'u-other' },
    });
    await expect(
      hardenedService.capturePayPalOrder('u-attacker', 'PP-OTHER'),
    ).rejects.toThrow(ForbiddenException);
    expect(antiCheatMock.recordViolation).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'u-attacker',
        rule: 'PAYMENT_ABUSE',
        severity: 'HIGH',
      }),
    );

    // 4. Amount mismatch records PAYMENT_ABUSE
    prisma.paymentOrder.findUnique.mockResolvedValueOnce({
      id: 'local-mismatch',
      playerId: 'p-1',
      provider: PaymentProvider.PAYPAL,
      environment: 'SANDBOX',
      externalOrderId: 'PP-MISMATCH',
      productId: 'vc_400',
      productCategory: 'VIDACOINS',
      productName: 'Pack 400 VidaCoins',
      amountEur: 6.99,
      currencyCode: 'EUR',
      vidaCoinsGranted: 400,
      vipDaysGranted: 0,
      status: PaymentOrderStatus.CREATED,
      player: {
        id: 'p-1',
        userId: 'u-1',
        vidaCoins: 0,
        isVip: false,
        vipExpiresAt: null,
      },
    });
    paypalClient.captureOrder.mockResolvedValueOnce({
      id: 'PP-MISMATCH',
      status: 'COMPLETED',
      purchase_units: [
        {
          payments: {
            captures: [
              {
                id: 'CAP-MISMATCH',
                status: 'COMPLETED',
                amount: { currency_code: 'USD', value: '0.01' },
              },
            ],
          },
        },
      ],
    });
    await expect(
      hardenedService.capturePayPalOrder('u-1', 'PP-MISMATCH'),
    ).rejects.toThrow(BadRequestException);
    expect(antiCheatMock.recordViolation).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'u-1',
        playerId: 'p-1',
        rule: 'PAYMENT_ABUSE',
        severity: 'HIGH',
      }),
    );
  });
});
