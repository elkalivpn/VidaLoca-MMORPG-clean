/* eslint-disable @typescript-eslint/require-await */
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Currency, TransactionType } from '@prisma/client';
import { Test, TestingModule } from '@nestjs/testing';
import * as fs from 'fs';
import * as path from 'path';
import { PrismaService } from '../../prisma/prisma.service';
import { AntiCheatService } from '../../security/anti-cheat.service';
import { PokerAction } from './dto/poker.dto';
import {
  Card,
  createShuffledDeck,
  createStandardDeck,
  drawCards,
} from './poker-deck';
import {
  compareHandValues,
  evaluateHand,
  HandRank,
} from './poker-hand-evaluator';
import {
  computeBlinds,
  computeSidePots,
  POKER_COMPLIANCE,
  PokerGameState,
  PokerService,
  PokerTournamentEntryRow,
  PokerTournamentRow,
} from './poker.service';

function card(code: string): Card {
  const rankChar = code[0];
  const suit = code[1] as Card['suit'];
  const rankMap: Record<string, Card['rank']> = {
    '2': 2,
    '3': 3,
    '4': 4,
    '5': 5,
    '6': 6,
    '7': 7,
    '8': 8,
    '9': 9,
    T: 10,
    J: 11,
    Q: 12,
    K: 13,
    A: 14,
  };
  return { rank: rankMap[rankChar], suit, code };
}

function cards(codes: string[]): Card[] {
  return codes.map(card);
}

interface MockPlayer {
  id: string;
  userId: string;
  displayName: string;
  vidaCoins: number;
  jailUntil: Date | null;
}

function createInMemoryPrisma(initialPlayers: MockPlayer[]) {
  const players = new Map<string, MockPlayer>(
    initialPlayers.map((p) => [p.id, { ...p }]),
  );
  const tournaments = new Map<string, PokerTournamentRow>();
  const entries = new Map<string, PokerTournamentEntryRow>();
  const txLogs: Array<Record<string, unknown>> = [];

  const attachEntries = (t: PokerTournamentRow): PokerTournamentRow => {
    const tEntries = Array.from(entries.values())
      .filter((e) => e.tournamentId === t.id)
      .sort((a, b) => a.seatNumber - b.seatNumber)
      .map((e) => ({
        ...e,
        player: e.playerId
          ? {
              id: e.playerId,
              userId: players.get(e.playerId)!.userId,
              displayName: players.get(e.playerId)!.displayName,
            }
          : null,
      }));
    return { ...t, entries: tEntries };
  };

  const db = {
    _state: { players, tournaments, entries, txLogs },
    player: {
      findUnique: jest.fn(
        async ({ where }: { where: { id?: string; userId?: string } }) => {
          if (where.id) {
            const p = players.get(where.id);
            return p ? { ...p } : null;
          }
          if (where.userId) {
            for (const p of players.values()) {
              if (p.userId === where.userId) return { ...p };
            }
          }
          return null;
        },
      ),
      updateMany: jest.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string; vidaCoins?: { gte?: number } };
          data: { vidaCoins?: { decrement?: number; increment?: number } };
        }) => {
          const p = players.get(where.id);
          if (!p) return { count: 0 };
          if (
            where.vidaCoins?.gte !== undefined &&
            p.vidaCoins < where.vidaCoins.gte
          ) {
            return { count: 0 };
          }
          if (data.vidaCoins?.decrement !== undefined) {
            p.vidaCoins -= data.vidaCoins.decrement;
          }
          if (data.vidaCoins?.increment !== undefined) {
            p.vidaCoins += data.vidaCoins.increment;
          }
          return { count: 1 };
        },
      ),
      update: jest.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: { vidaCoins?: { increment?: number; decrement?: number } };
        }) => {
          const p = players.get(where.id);
          if (!p) throw new Error('Player not found');
          if (data.vidaCoins?.increment !== undefined) {
            p.vidaCoins += data.vidaCoins.increment;
          }
          if (data.vidaCoins?.decrement !== undefined) {
            p.vidaCoins -= data.vidaCoins.decrement;
          }
          return { ...p };
        },
      ),
    },
    transactionLog: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        txLogs.push({ ...data });
        return data;
      }),
    },
    pokerTournament: {
      findMany: jest.fn(async () =>
        Array.from(tournaments.values()).map(attachEntries),
      ),
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) => {
        const t = tournaments.get(where.id);
        return t ? attachEntries(t) : null;
      }),
      create: jest.fn(
        async ({ data }: { data: Partial<PokerTournamentRow> }) => {
          const now = new Date();
          const row: PokerTournamentRow = {
            id: data.id!,
            name: data.name!,
            status: data.status!,
            buyInVidaCoins: data.buyInVidaCoins!,
            maxPlayers: data.maxPlayers!,
            startingStack: data.startingStack!,
            prizePool: data.prizePool!,
            createdByPlayerId: data.createdByPlayerId!,
            winnerPlayerId: null,
            winnerTrophyTitle: null,
            gameState: data.gameState ?? null,
            startedAt: null,
            finishedAt: null,
            createdAt: now,
            updatedAt: now,
          };
          tournaments.set(row.id, row);
          return attachEntries(row);
        },
      ),
      update: jest.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: Partial<PokerTournamentRow>;
        }) => {
          const t = tournaments.get(where.id);
          if (!t) throw new Error('Tournament not found');
          Object.assign(t, data, { updatedAt: new Date() });
          return attachEntries(t);
        },
      ),
      updateMany: jest.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string; status?: string };
          data: Partial<PokerTournamentRow>;
        }) => {
          const t = tournaments.get(where.id);
          if (!t) return { count: 0 };
          if (where.status && t.status !== where.status) return { count: 0 };
          Object.assign(t, data, { updatedAt: new Date() });
          return { count: 1 };
        },
      ),
      deleteMany: jest.fn(async ({ where }: { where: { id: string } }) => {
        return { count: tournaments.delete(where.id) ? 1 : 0 };
      }),
    },
    pokerTournamentEntry: {
      findMany: jest.fn(
        async ({ where }: { where?: { isBot?: boolean } } = {}) => {
          return Array.from(entries.values())
            .filter((e) =>
              where?.isBot === undefined ? true : e.isBot === where.isBot,
            )
            .map((e) => ({
              ...e,
              player: e.playerId
                ? {
                    id: e.playerId,
                    userId: players.get(e.playerId)!.userId,
                    displayName: players.get(e.playerId)!.displayName,
                  }
                : null,
            }));
        },
      ),
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) => {
        return entries.get(where.id) ?? null;
      }),
      create: jest.fn(
        async ({ data }: { data: Partial<PokerTournamentEntryRow> }) => {
          const row: PokerTournamentEntryRow = {
            id: data.id!,
            tournamentId: data.tournamentId!,
            playerId: data.playerId ?? null,
            seatNumber: data.seatNumber!,
            displayName: data.displayName!,
            isBot: data.isBot ?? false,
            chipStack: data.chipStack ?? 1500,
            placement: data.placement ?? null,
            prizeAwarded: data.prizeAwarded ?? 0,
            trophyTitle: data.trophyTitle ?? null,
            eliminatedAt: null,
            createdAt: new Date(),
          };
          entries.set(row.id, row);
          return row;
        },
      ),
      update: jest.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: Partial<PokerTournamentEntryRow>;
        }) => {
          const e = entries.get(where.id);
          if (!e) throw new Error('Entry not found');
          Object.assign(e, data);
          return e;
        },
      ),
      updateMany: jest.fn(
        async ({
          where,
          data,
        }: {
          where: { id?: string; tournamentId?: string };
          data: Partial<PokerTournamentEntryRow>;
        }) => {
          let count = 0;
          for (const e of entries.values()) {
            if (where.id && e.id !== where.id) continue;
            if (where.tournamentId && e.tournamentId !== where.tournamentId)
              continue;
            Object.assign(e, data);
            count += 1;
          }
          return { count };
        },
      ),
      deleteMany: jest.fn(
        async ({ where }: { where: { id: string; tournamentId?: string } }) => {
          const e = entries.get(where.id);
          if (!e) return { count: 0 };
          if (where.tournamentId && e.tournamentId !== where.tournamentId) {
            return { count: 0 };
          }
          entries.delete(where.id);
          return { count: 1 };
        },
      ),
    },
    $transaction: jest.fn(),
  };

  db.$transaction.mockImplementation((cb: (tx: typeof db) => unknown) =>
    Promise.resolve(cb(db)),
  );

  return db;
}

describe('PokerDeck & CSPRNG security', () => {
  it('generates 52 unique cards with zero duplicates', () => {
    const deck = createShuffledDeck();
    expect(deck).toHaveLength(52);
    const uniqueCodes = new Set(deck.map((c) => c.code));
    expect(uniqueCodes.size).toBe(52);
    expect(createStandardDeck()).toHaveLength(52);
  });

  it('draws cards properly and throws when deck lacks enough cards', () => {
    const deck = createShuffledDeck();
    const drawn = drawCards(deck, 5);
    expect(drawn).toHaveLength(5);
    expect(deck).toHaveLength(47);
    expect(() => drawCards(deck, 48)).toThrow(/Insufficient cards/);
  });

  it('contains ZERO Math.random() calls in any poker source file', () => {
    const pokerDir = __dirname;
    const files = fs
      .readdirSync(pokerDir)
      .filter((f) => f.endsWith('.ts') && !f.endsWith('.spec.ts'));
    for (const file of files) {
      const content = fs.readFileSync(path.join(pokerDir, file), 'utf8');
      expect(content).not.toContain('Math.random');
    }
    const dtoDir = path.join(pokerDir, 'dto');
    if (fs.existsSync(dtoDir)) {
      for (const file of fs.readdirSync(dtoDir)) {
        const content = fs.readFileSync(path.join(dtoDir, file), 'utf8');
        expect(content).not.toContain('Math.random');
      }
    }
    // Also sanity-check poker UI component has zero Math.random
    const uiPath = path.resolve(
      pokerDir,
      '../../../client/src/components/PokerTournamentPanel.tsx',
    );
    if (fs.existsSync(uiPath)) {
      const uiContent = fs.readFileSync(uiPath, 'utf8');
      expect(uiContent).not.toContain('Math.random');
    }
  });
});

describe('PokerHandEvaluator', () => {
  it('evaluates all 10 hand rankings from HIGH_CARD to ROYAL_FLUSH', () => {
    const highCard = evaluateHand(
      cards(['AS', 'KD', '9C', '7H', '4S', '3D', '2C']),
    );
    expect(highCard.rank).toBe(HandRank.HIGH_CARD);
    expect(highCard.labelEs).toBe('Carta Alta');

    const onePair = evaluateHand(
      cards(['AS', 'AD', '9C', '7H', '4S', '3D', '2C']),
    );
    expect(onePair.rank).toBe(HandRank.ONE_PAIR);
    expect(onePair.labelEs).toBe('Pareja');

    const twoPair = evaluateHand(
      cards(['AS', 'AD', '9C', '9H', '4S', '3D', '2C']),
    );
    expect(twoPair.rank).toBe(HandRank.TWO_PAIR);
    expect(twoPair.labelEs).toBe('Doble Pareja');

    const trips = evaluateHand(
      cards(['KS', 'KD', 'KC', '9H', '4S', '3D', '2C']),
    );
    expect(trips.rank).toBe(HandRank.THREE_OF_A_KIND);
    expect(trips.labelEs).toBe('Trío');

    const straight = evaluateHand(
      cards(['9S', '8D', '7C', '6H', '5S', '2D', 'AC']),
    );
    expect(straight.rank).toBe(HandRank.STRAIGHT);
    expect(straight.labelEs).toBe('Escalera');

    const flush = evaluateHand(
      cards(['AS', 'JS', '8S', '4S', '2S', 'KD', 'QC']),
    );
    expect(flush.rank).toBe(HandRank.FLUSH);
    expect(flush.labelEs).toBe('Color');

    const fullHouse = evaluateHand(
      cards(['QS', 'QD', 'QC', '7H', '7S', '3D', '2C']),
    );
    expect(fullHouse.rank).toBe(HandRank.FULL_HOUSE);
    expect(fullHouse.labelEs).toBe('Full House');

    const quads = evaluateHand(
      cards(['JS', 'JD', 'JC', 'JH', '4S', '3D', '2C']),
    );
    expect(quads.rank).toBe(HandRank.FOUR_OF_A_KIND);
    expect(quads.labelEs).toBe('Póker');

    const straightFlush = evaluateHand(
      cards(['9H', '8H', '7H', '6H', '5H', 'AD', 'KC']),
    );
    expect(straightFlush.rank).toBe(HandRank.STRAIGHT_FLUSH);
    expect(straightFlush.labelEs).toBe('Escalera de Color');

    const royalFlush = evaluateHand(
      cards(['AS', 'KS', 'QS', 'JS', 'TS', '3D', '2C']),
    );
    expect(royalFlush.rank).toBe(HandRank.ROYAL_FLUSH);
    expect(royalFlush.labelEs).toBe('Escalera Real');

    expect(compareHandValues(royalFlush, straightFlush)).toBe(1);
    expect(compareHandValues(straightFlush, quads)).toBe(1);
    expect(compareHandValues(quads, fullHouse)).toBe(1);
    expect(compareHandValues(fullHouse, flush)).toBe(1);
    expect(compareHandValues(flush, straight)).toBe(1);
    expect(compareHandValues(straight, trips)).toBe(1);
    expect(compareHandValues(trips, twoPair)).toBe(1);
    expect(compareHandValues(twoPair, onePair)).toBe(1);
    expect(compareHandValues(onePair, highCard)).toBe(1);
  });

  it('recognizes A-2-3-4-5 wheel straight and ranks it below 6-high straight', () => {
    const wheel = evaluateHand(
      cards(['AS', '2D', '3C', '4H', '5S', 'KD', 'QC']),
    );
    const sixHigh = evaluateHand(
      cards(['6S', '2D', '3C', '4H', '5S', 'KD', 'QC']),
    );
    expect(wheel.rank).toBe(HandRank.STRAIGHT);
    expect(wheel.score).toEqual([HandRank.STRAIGHT, 5]);
    expect(compareHandValues(sixHigh, wheel)).toBe(1);
  });

  it('resolves kicker tiebreaks and detects exact split pots', () => {
    const board = cards(['AS', 'KD', '8C', '4H', '2S']);
    const pairWithQueen = evaluateHand([...cards(['AH', 'QC']), ...board]);
    const pairWithJack = evaluateHand([...cards(['AD', 'JC']), ...board]);
    expect(compareHandValues(pairWithQueen, pairWithJack)).toBe(1);

    // Exact split pot: both play board straight
    const straightBoard = cards(['TS', 'JD', 'QC', 'KH', 'AS']);
    const handA = evaluateHand([...cards(['2C', '3D']), ...straightBoard]);
    const handB = evaluateHand([...cards(['4H', '5C']), ...straightBoard]);
    expect(compareHandValues(handA, handB)).toBe(0);
  });

  it('escalates blinds every 3 hands and computes exact side pots', () => {
    expect(computeBlinds(1)).toEqual({ sb: 25, bb: 50 });
    expect(computeBlinds(3)).toEqual({ sb: 25, bb: 50 });
    expect(computeBlinds(4)).toEqual({ sb: 50, bb: 100 });
    expect(computeBlinds(7)).toEqual({ sb: 100, bb: 200 });

    const sidePots = computeSidePots([
      {
        entryId: 'p1',
        seatNumber: 0,
        playerId: 'a',
        userId: 'ua',
        displayName: 'A',
        isBot: false,
        chipStack: 0,
        currentBet: 0,
        totalHandBet: 100,
        folded: false,
        allIn: true,
        eliminated: false,
        placement: null,
        lastAction: null,
        holeCards: [],
        hasActedThisStreet: true,
      },
      {
        entryId: 'p2',
        seatNumber: 1,
        playerId: 'b',
        userId: 'ub',
        displayName: 'B',
        isBot: false,
        chipStack: 0,
        currentBet: 0,
        totalHandBet: 300,
        folded: false,
        allIn: true,
        eliminated: false,
        placement: null,
        lastAction: null,
        holeCards: [],
        hasActedThisStreet: true,
      },
      {
        entryId: 'p3',
        seatNumber: 2,
        playerId: 'c',
        userId: 'uc',
        displayName: 'C',
        isBot: false,
        chipStack: 500,
        currentBet: 0,
        totalHandBet: 300,
        folded: false,
        allIn: false,
        eliminated: false,
        placement: null,
        lastAction: null,
        holeCards: [],
        hasActedThisStreet: true,
      },
    ]);
    expect(sidePots).toEqual([
      { amount: 300, eligibleEntryIds: ['p1', 'p2', 'p3'] },
      { amount: 400, eligibleEntryIds: ['p2', 'p3'] },
    ]);
  });
});

describe('PokerService', () => {
  let service: PokerService;
  let prisma: ReturnType<typeof createInMemoryPrisma>;
  let antiCheat: { assertActionCooldown: jest.Mock };

  beforeEach(async () => {
    prisma = createInMemoryPrisma([
      {
        id: 'p1',
        userId: 'u1',
        displayName: 'Madrileño',
        vidaCoins: 1000,
        jailUntil: null,
      },
      {
        id: 'p2',
        userId: 'u2',
        displayName: 'Sevillana',
        vidaCoins: 1000,
        jailUntil: null,
      },
      {
        id: 'p3',
        userId: 'u3',
        displayName: 'Pobre',
        vidaCoins: 10,
        jailUntil: null,
      },
    ]);
    antiCheat = { assertActionCooldown: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PokerService,
        { provide: PrismaService, useValue: prisma },
        { provide: AntiCheatService, useValue: antiCheat },
      ],
    }).compile();

    service = module.get<PokerService>(PokerService);
  });

  it('rejects atomic buy-in when player has insufficient VidaCoins', async () => {
    await expect(
      service.createTournament('u3', {
        name: 'Mesa VIP',
        buyInVidaCoins: 200,
        maxPlayers: 2,
      }),
    ).rejects.toThrow(BadRequestException);
    expect(prisma._state.tournaments.size).toBe(0);
    expect(prisma._state.players.get('p3')!.vidaCoins).toBe(10);
  });

  it('rejects invalid non-zero buy-ins below 50 VC', async () => {
    await expect(
      service.createTournament('u1', {
        name: 'Mesa Inválida',
        buyInVidaCoins: 25,
        maxPlayers: 2,
      }),
    ).rejects.toThrow(BadRequestException);
    expect(prisma._state.tournaments.size).toBe(0);
  });

  it('supports Freeroll tables (0 VC) without debiting VidaCoins or minting prize pool', async () => {
    const created = await service.createTournament('u3', {
      name: '',
      buyInVidaCoins: 0,
      maxPlayers: 2,
    });
    expect(created.tournament.name).toBe("Mesa Freeroll Hold'em");
    expect(created.tournament.prizePool).toBe(0);
    expect(prisma._state.players.get('p3')!.vidaCoins).toBe(10);
    expect(prisma._state.txLogs).toHaveLength(0);

    const joined = await service.joinTournament('u1', created.tournament.id);
    expect(joined.tournament.prizePool).toBe(0);
    expect(prisma._state.players.get('p1')!.vidaCoins).toBe(1000);
    expect(prisma._state.txLogs).toHaveLength(0);

    const left = await service.leaveTournament('u1', created.tournament.id);
    expect(left.refundedVidaCoins).toBe(0);
    expect(prisma._state.players.get('p1')!.vidaCoins).toBe(1000);
  });

  it('returns explicit DGOJ compliance metadata on create and list responses', async () => {
    const created = await service.createTournament('u1', {
      name: 'Noche Madrid',
      buyInVidaCoins: 100,
      maxPlayers: 2,
    });
    expect(created.prizeType).toBe(POKER_COMPLIANCE.prizeType);
    expect(created.cashoutAllowed).toBe(false);
    expect(created.legalNotice).toBe(POKER_COMPLIANCE.legalNotice);
    expect(created.tournament.prizePool).toBe(100);
    expect(prisma._state.players.get('p1')!.vidaCoins).toBe(900);
    expect(prisma._state.txLogs).toContainEqual(
      expect.objectContaining({
        playerId: 'p1',
        type: TransactionType.SPEND,
        currency: Currency.VIDACOIN,
        amount: 100,
        reason: 'POKER:TOURNAMENT_BUYIN',
      }),
    );

    const list = await service.listTables('u1');
    expect(list.cashoutAllowed).toBe(false);
    expect(list.tables).toHaveLength(1);
  });

  it('strictly redacts opponent holeCards to null until SHOWDOWN (and never leaks deck)', async () => {
    const created = await service.createTournament('u1', {
      name: 'Privacidad Mesa',
      buyInVidaCoins: 100,
      maxPlayers: 2,
    });
    const tid = created.tournament.id;
    await service.joinTournament('u2', tid);
    await service.startTournament('u1', tid);

    // Check PREFLOP projection for both players
    const stateU1 = await service.getTournamentState('u1', tid);
    const stateU2 = await service.getTournamentState('u2', tid);

    expect(stateU1.gameState!.phase).toBe('PREFLOP');
    expect(
      (stateU1.gameState as unknown as { deck?: unknown }).deck,
    ).toBeUndefined();

    const u1Self = stateU1.gameState!.seats.find((s) => s.userId === 'u1')!;
    const u1Opp = stateU1.gameState!.seats.find((s) => s.userId === 'u2')!;
    expect(u1Self.holeCards).toHaveLength(2);
    expect(u1Opp.holeCards).toBeNull();

    const u2Self = stateU2.gameState!.seats.find((s) => s.userId === 'u2')!;
    const u2Opp = stateU2.gameState!.seats.find((s) => s.userId === 'u1')!;
    expect(u2Self.holeCards).toHaveLength(2);
    expect(u2Opp.holeCards).toBeNull();

    // Advance straight through FLOP, TURN, RIVER by checking/calling and assert redaction on every street
    const seenPhases = new Set<string>(['PREFLOP']);
    for (let step = 0; step < 20; step++) {
      const tRow = prisma._state.tournaments.get(tid)!;
      const raw = tRow.gameState as PokerGameState;
      if (raw.phase === 'SHOWDOWN' || raw.phase === 'FINISHED') break;

      const actorUser = raw.seats.find(
        (s) => s.seatNumber === raw.activeSeat,
      )!.userId!;
      const view = await service.getTournamentState(actorUser, tid);
      const otherView = view.gameState!.seats.find(
        (s) => s.userId !== actorUser,
      )!;
      expect(otherView.holeCards).toBeNull();
      seenPhases.add(raw.phase);

      await service.submitAction(actorUser, tid, {
        action: view.viewer.canCheck ? PokerAction.CHECK : PokerAction.CALL,
      });
    }

    expect(seenPhases.has('FLOP')).toBe(true);
    expect(seenPhases.has('TURN')).toBe(true);
    expect(seenPhases.has('RIVER')).toBe(true);

    // At SHOWDOWN, both non-folded players' hole cards ARE revealed!
    const showdownU1 = await service.getTournamentState('u1', tid);
    expect(showdownU1.gameState!.phase).toBe('SHOWDOWN');
    for (const s of showdownU1.gameState!.seats) {
      expect(s.holeCards).toHaveLength(2);
    }
    expect(showdownU1.gameState!.lastShowdown!.reason).toBe('SHOWDOWN');
    expect(showdownU1.gameState!.lastShowdown!.revealedHands).toHaveLength(2);
  });

  it('rejects out-of-turn actions with ConflictException', async () => {
    const created = await service.createTournament('u1', {
      name: 'Turn Check',
      buyInVidaCoins: 50,
      maxPlayers: 2,
    });
    const tid = created.tournament.id;
    await service.joinTournament('u2', tid);
    const started = await service.startTournament('u1', tid);

    const activeSeat = started.gameState!.seats.find(
      (s) => s.seatNumber === started.gameState!.activeSeat,
    )!;
    const wrongUser = activeSeat.userId === 'u1' ? 'u2' : 'u1';

    await expect(
      service.submitAction(wrongUser, tid, { action: PokerAction.CALL }),
    ).rejects.toThrow(ConflictException);
  });

  it('supports atomic refund on leave while WAITING', async () => {
    const created = await service.createTournament('u1', {
      name: 'Refund Test',
      buyInVidaCoins: 250,
      maxPlayers: 4,
    });
    const tid = created.tournament.id;
    expect(prisma._state.players.get('p1')!.vidaCoins).toBe(750);

    const left = await service.leaveTournament('u1', tid);
    expect(left).toMatchObject({
      left: true,
      refundedVidaCoins: 250,
      cancelled: true,
    });
    expect(prisma._state.players.get('p1')!.vidaCoins).toBe(1000);
    expect(prisma._state.tournaments.get(tid)!.status).toBe('CANCELLED');
  });

  it('plays a complete solo-with-bots tournament to FINISHED obeying anti-mint invariant', async () => {
    const initialHumanVc = prisma._state.players.get('p1')!.vidaCoins;
    const buyIn = 200;

    const created = await service.createTournament('u1', {
      name: 'Solo Bots Madrid',
      buyInVidaCoins: buyIn,
      maxPlayers: 3,
      startingStack: 500,
    });
    const tid = created.tournament.id;

    // Fill remaining 2 seats with house bots — prizePool MUST stay strictly 200 (human buy-ins only!)
    const filled = await service.fillWithHouseBots('u1', tid);
    expect(filled.tournament.playerCount).toBe(3);
    expect(filled.tournament.botCount).toBe(2);
    expect(filled.tournament.prizePool).toBe(buyIn);

    await service.startTournament('u1', tid);

    // Play aggressively (ALL_IN whenever it's human's turn) until tournament finishes
    let safety = 0;
    while (safety < 60) {
      safety += 1;
      const state = await service.getTournamentState('u1', tid);
      if (state.tournament.status === 'FINISHED') break;

      if (state.gameState!.phase === 'SHOWDOWN') {
        await service.nextHand('u1', tid);
        continue;
      }

      if (state.viewer.isMyTurn) {
        await service.submitAction('u1', tid, {
          action: PokerAction.ALL_IN,
        });
      }
    }

    const finalState = await service.getTournamentState('u1', tid);
    expect(finalState.tournament.status).toBe('FINISHED');
    expect(finalState.tournament.prizePool).toBe(buyIn);

    const endHumanVc = prisma._state.players.get('p1')!.vidaCoins;
    const humanEntry = finalState.tournament.entries.find((e) => !e.isBot)!;
    const botTotalPrize = finalState.tournament.entries
      .filter((e) => e.isBot)
      .reduce((acc, e) => acc + e.prizeAwarded, 0);

    // Bots NEVER mint or receive real VidaCoins
    expect(botTotalPrize).toBe(0);

    if (humanEntry.placement === 1) {
      expect(humanEntry.prizeAwarded).toBe(buyIn);
      expect(humanEntry.trophyTitle).toBeTruthy();
      expect(endHumanVc).toBe(initialHumanVc); // Zero net minting!
    } else {
      expect(humanEntry.prizeAwarded).toBe(0);
      expect(endHumanVc).toBe(initialHumanVc - buyIn); // Lost buy-in to house sink
    }

    // Leaderboard works cleanly
    const lb = await service.getLeaderboard();
    expect(lb.cashoutAllowed).toBe(false);
    expect(Array.isArray(lb.leaderboard)).toBe(true);
  });

  it('throws NotFoundException when tournament does not exist', async () => {
    await expect(
      service.getTournamentState('u1', 'missing-id'),
    ).rejects.toThrow(NotFoundException);
  });
});
