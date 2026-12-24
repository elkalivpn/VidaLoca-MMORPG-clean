import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { ItemType, MarketListingStatus } from '@prisma/client';
import { MarketplaceService } from './marketplace.service';
import { PrismaService } from '../prisma/prisma.service';

describe('MarketplaceService', () => {
  let service: MarketplaceService;
  let prisma: {
    player: {
      findUnique: jest.Mock;
      update: jest.Mock;
      updateMany: jest.Mock;
    };
    inventoryItem: {
      findFirst: jest.Mock;
      update: jest.Mock;
      updateMany: jest.Mock;
      create: jest.Mock;
      delete: jest.Mock;
      deleteMany: jest.Mock;
    };
    marketListing: {
      findMany: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      updateMany: jest.Mock;
    };
    itemTemplate: {
      findFirst: jest.Mock;
    };
    playerWeapon: {
      findFirst: jest.Mock;
      create: jest.Mock;
    };
    transactionLog: {
      create: jest.Mock;
      createMany: jest.Mock;
    };
    $transaction: jest.Mock;
  };

  beforeEach(async () => {
    prisma = {
      player: {
        findUnique: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      inventoryItem: {
        findFirst: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
        create: jest.fn(),
        delete: jest.fn(),
        deleteMany: jest.fn(),
      },
      marketListing: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        updateMany: jest.fn(),
      },
      itemTemplate: {
        findFirst: jest.fn(),
      },
      playerWeapon: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'pw-1' }),
      },
      transactionLog: {
        create: jest.fn(),
        createMany: jest.fn(),
      },
      $transaction: jest.fn(),
    };

    prisma.$transaction.mockImplementation((cb: (tx: any) => any) =>
      Promise.resolve(cb(prisma)),
    );

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MarketplaceService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<MarketplaceService>(MarketplaceService);
  });

  it('buys an active P2P listing, deducts 5% fee, and transfers item', async () => {
    prisma.player.findUnique.mockResolvedValue({ id: 'buyer-1' });
    prisma.marketListing.findUnique.mockResolvedValue({
      id: 'lst-1',
      sellerId: 'seller-1',
      templateId: 'tpl-1',
      quantity: 2,
      priceEuros: 1000,
      status: MarketListingStatus.ACTIVE,
      template: { name: 'AK-47 Táctica' },
    });
    prisma.marketListing.updateMany.mockResolvedValue({ count: 1 });
    prisma.player.updateMany.mockResolvedValue({ count: 1 });
    prisma.player.update.mockResolvedValue({});
    prisma.inventoryItem.findFirst.mockResolvedValue(null);
    prisma.inventoryItem.create.mockResolvedValue({});
    prisma.transactionLog.createMany.mockResolvedValue({});

    const res = await service.buyListing('u-buyer', 'lst-1');

    expect(res.priceEuros).toBe(1000);
    expect(res.feeEuros).toBe(50);
    expect(res.sellerNetEuros).toBe(950);
    expect(prisma.inventoryItem.create).toHaveBeenCalledTimes(1);
  });

  it('forbids buying own listing', async () => {
    prisma.player.findUnique.mockResolvedValue({ id: 'seller-1' });
    prisma.marketListing.findUnique.mockResolvedValue({
      id: 'lst-1',
      sellerId: 'seller-1',
      status: MarketListingStatus.ACTIVE,
      template: { name: 'Item' },
    });

    await expect(service.buyListing('u-seller', 'lst-1')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('forbids cancelling another player listing', async () => {
    prisma.player.findUnique.mockResolvedValue({ id: 'other-1' });
    prisma.marketListing.findUnique.mockResolvedValue({
      id: 'lst-1',
      sellerId: 'seller-1',
      status: MarketListingStatus.ACTIVE,
    });

    await expect(service.cancelListing('u-other', 'lst-1')).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('activates 7-day Club VIP with VidaCoins', async () => {
    prisma.player.findUnique.mockResolvedValue({
      id: 'p1',
      vidaCoins: 200,
      vipExpiresAt: null,
    });
    prisma.player.updateMany.mockResolvedValue({ count: 1 });
    prisma.player.update.mockResolvedValue({});
    prisma.transactionLog.create.mockResolvedValue({});

    const res = await service.buyVipOffer('u1', 'vip_7d');

    expect(res.offerId).toBe('vip_7d');
    expect(res.priceVida).toBe(120);
    expect(prisma.player.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ isVip: true }),
      }),
    );
  });

  it('applies 3% P2P seller fee instead of 5% when seller has active Club VIP', async () => {
    prisma.player.findUnique
      .mockResolvedValueOnce({ id: 'buyer-1' })
      .mockResolvedValueOnce({
        id: 'seller-vip',
        isVip: true,
        vipExpiresAt: new Date(Date.now() + 86_400_000),
      });
    prisma.marketListing.findUnique.mockResolvedValue({
      id: 'lst-vip',
      sellerId: 'seller-vip',
      templateId: 'tpl-1',
      quantity: 1,
      priceEuros: 1000,
      status: MarketListingStatus.ACTIVE,
      template: { name: 'La Jefa de Ibiza' },
    });
    prisma.marketListing.updateMany.mockResolvedValue({ count: 1 });
    prisma.player.updateMany.mockResolvedValue({ count: 1 });
    prisma.player.update.mockResolvedValue({});
    prisma.inventoryItem.findFirst.mockResolvedValue(null);
    prisma.inventoryItem.create.mockResolvedValue({});
    prisma.transactionLog.createMany.mockResolvedValue({});

    const res = await service.buyListing('u-buyer', 'lst-vip');

    expect(res.feeEuros).toBe(30);
    expect(res.feeRate).toBe(0.03);
    expect(res.vipDiscountApplied).toBe(true);
    expect(res.sellerNetEuros).toBe(970);
  });

  it('unlocks CHARACTER and grants XP pack in VIP Shop', async () => {
    prisma.player.findUnique.mockResolvedValue({
      id: 'p1',
      xp: 0,
      level: 1,
      vidaCoins: 500,
    });
    prisma.player.updateMany.mockResolvedValue({ count: 1 });
    prisma.itemTemplate.findFirst.mockResolvedValue({
      id: 'tpl-char',
      name: 'La Jefa de Ibiza',
    });
    prisma.inventoryItem.findFirst.mockResolvedValue(null);
    prisma.inventoryItem.create.mockResolvedValue({});
    prisma.transactionLog.create.mockResolvedValue({});

    const charRes = await service.buyVipOffer('u1', 'char_dona_ibiza');
    expect(charRes.offerId).toBe('char_dona_ibiza');
    expect(prisma.inventoryItem.create).toHaveBeenCalledTimes(1);

    prisma.player.update.mockResolvedValue({});
    const xpRes = await service.buyVipOffer('u1', 'vip_xp_pack');
    expect(xpRes.offerId).toBe('vip_xp_pack');
    expect(prisma.player.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ xp: 1000 }),
      }),
    );
  });

  it('forbids listing an item that is currently equipped', async () => {
    prisma.player.findUnique.mockResolvedValue({ id: 'seller-1' });
    prisma.inventoryItem.findFirst.mockResolvedValue({
      id: 'inv-eq',
      playerId: 'seller-1',
      quantity: 1,
      equipped: true,
      template: { name: 'La Jefa de Ibiza' },
    });

    await expect(
      service.createListing('u-seller', {
        inventoryItemId: 'inv-eq',
        quantity: 1,
        priceEuros: 500,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('enforces P2P active listing cap and anti-laundering price bands', async () => {
    (prisma.marketListing as any).count = jest.fn().mockResolvedValueOnce(10);
    prisma.player.findUnique.mockResolvedValue({
      id: 'seller-1',
      isVip: false,
    });
    prisma.inventoryItem.findFirst.mockResolvedValue({
      id: 'inv-1',
      playerId: 'seller-1',
      templateId: 'tpl-1',
      quantity: 1,
      equipped: false,
      template: { name: 'Botiquín Urbano', priceEuros: 100 },
    });

    await expect(
      service.createListing('u-seller-cap', {
        inventoryItemId: 'inv-1',
        quantity: 1,
        priceEuros: 100,
      }),
    ).rejects.toThrow(BadRequestException);

    (prisma.marketListing as any).count = jest.fn().mockResolvedValueOnce(0);
    await expect(
      service.createListing('u-seller-band', {
        inventoryItemId: 'inv-1',
        quantity: 1,
        priceEuros: 900000,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('blocks repeated P2P buyer-seller pair laundering (>= 5 trades/hour)', async () => {
    (prisma.marketListing as any).count = jest.fn().mockResolvedValueOnce(5);
    prisma.player.findUnique.mockResolvedValue({ id: 'buyer-1' });
    prisma.marketListing.findUnique.mockResolvedValue({
      id: 'lst-launder',
      sellerId: 'seller-1',
      templateId: 'tpl-1',
      quantity: 1,
      priceEuros: 500,
      status: MarketListingStatus.ACTIVE,
      template: { name: 'Glock 19 Negra' },
    });

    await expect(
      service.buyListing('u-buyer-pair', 'lst-launder'),
    ).rejects.toThrow(ForbiddenException);
  });

  it('syncs PlayerWeapon when buying weapons in VIP shop or P2P', async () => {
    prisma.player.findUnique.mockResolvedValue({
      id: 'p1',
      vidaCoins: 300,
    });
    prisma.player.updateMany.mockResolvedValue({ count: 1 });
    prisma.itemTemplate.findFirst.mockResolvedValue({
      id: 'tpl-deagle-vip',
      name: 'Desert Eagle Baño Oro',
      type: ItemType.WEAPON,
      stats: { damage: 58, range: 42, accuracy: 88 },
    });
    prisma.inventoryItem.findFirst.mockResolvedValue(null);
    prisma.inventoryItem.create.mockResolvedValue({});
    prisma.transactionLog.create.mockResolvedValue({});

    await service.buyVipOffer('u1', 'weap_desert_gold');

    expect(prisma.playerWeapon.create).toHaveBeenCalledWith({
      data: {
        playerId: 'p1',
        name: 'Desert Eagle Baño Oro',
        damage: 58,
        range: 42,
        accuracy: 88,
        equipped: false,
      },
    });

    prisma.playerWeapon.create.mockClear();
    (prisma.marketListing as any).count = jest.fn().mockResolvedValueOnce(0);
    prisma.player.findUnique
      .mockResolvedValueOnce({ id: 'buyer-1' })
      .mockResolvedValueOnce({ id: 'seller-1', isVip: false });
    prisma.marketListing.findUnique.mockResolvedValue({
      id: 'lst-weap',
      sellerId: 'seller-1',
      templateId: 'tpl-katana',
      quantity: 1,
      priceEuros: 2000,
      status: MarketListingStatus.ACTIVE,
      template: {
        name: 'Katana Fibra Carbono Neo',
        type: ItemType.WEAPON,
        stats: { damage: 52, range: 14, accuracy: 96 },
      },
    });
    prisma.marketListing.updateMany.mockResolvedValue({ count: 1 });
    prisma.player.update.mockResolvedValue({});
    prisma.transactionLog.createMany.mockResolvedValue({});

    await service.buyListing('u-buyer', 'lst-weap');

    expect(prisma.playerWeapon.create).toHaveBeenCalledWith({
      data: {
        playerId: 'buyer-1',
        name: 'Katana Fibra Carbono Neo',
        damage: 52,
        range: 14,
        accuracy: 96,
        equipped: false,
      },
    });
  });

  it('locks player row with FOR UPDATE in buyVipOffer and masks expired VIP in listActiveListings', async () => {
    (prisma as any).$queryRaw = jest.fn().mockResolvedValue([]);
    prisma.player.findUnique.mockResolvedValue({
      id: 'p1',
      vidaCoins: 500,
      vipExpiresAt: null,
      xp: 0,
      level: 1,
    });
    prisma.player.updateMany.mockResolvedValue({ count: 1 });
    prisma.player.update.mockResolvedValue({});
    prisma.transactionLog.create.mockResolvedValue({});

    await service.buyVipOffer('u1', 'vip_7d');
    expect((prisma as any).$queryRaw).toHaveBeenCalledTimes(1);

    prisma.marketListing.findMany.mockResolvedValue([
      {
        id: 'lst-exp',
        seller: {
          id: 'seller-exp',
          displayName: 'ExVIP',
          level: 10,
          isVip: true,
          vipExpiresAt: new Date(Date.now() - 60_000),
        },
      },
    ]);
    const listings = await service.listActiveListings();
    expect(listings[0].seller.isVip).toBe(false);
  });

  it('rejects concurrent createListing race when conditional inventory decrement matches 0 rows', async () => {
    (prisma.marketListing as any).count = jest.fn().mockResolvedValueOnce(0);
    prisma.player.findUnique.mockResolvedValue({
      id: 'seller-race',
      isVip: false,
    });
    prisma.inventoryItem.findFirst.mockResolvedValue({
      id: 'inv-race',
      playerId: 'seller-race',
      templateId: 'tpl-1',
      quantity: 3,
      equipped: false,
      template: { name: 'Botiquín Urbano', priceEuros: 100 },
    });
    prisma.inventoryItem.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.createListing('u-seller-race', {
        inventoryItemId: 'inv-race',
        quantity: 2,
        priceEuros: 200,
      }),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.marketListing.create).not.toHaveBeenCalled();
  });
});
