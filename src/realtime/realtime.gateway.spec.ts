import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { RealtimeGateway } from './realtime.gateway';
import { PrismaService } from '../prisma/prisma.service';
import { WorldService } from '../world/world.service';

describe('RealtimeGateway', () => {
  let gateway: RealtimeGateway;
  let prisma: {
    user: { findUnique: jest.Mock };
    player: { findUnique: jest.Mock; update: jest.Mock };
  };
  let jwtService: { verify: jest.Mock };
  let configService: { getOrThrow: jest.Mock };
  let roomEmitMock: jest.Mock;
  let serverEmitMock: jest.Mock;
  let serverToMock: jest.Mock;

  beforeEach(async () => {
    prisma = {
      user: { findUnique: jest.fn() },
      player: {
        findUnique: jest.fn().mockResolvedValue({
          locationId: 'madrid_centro',
          jailUntil: null,
        }),
        update: jest.fn().mockResolvedValue({}),
      },
    };
    jwtService = { verify: jest.fn() };
    configService = { getOrThrow: jest.fn().mockReturnValue('test-secret') };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RealtimeGateway,
        { provide: JwtService, useValue: jwtService },
        { provide: ConfigService, useValue: configService },
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    gateway = module.get<RealtimeGateway>(RealtimeGateway);

    roomEmitMock = jest.fn();
    serverEmitMock = jest.fn();
    serverToMock = jest.fn().mockReturnValue({ emit: roomEmitMock });
    gateway.server = {
      to: serverToMock,
      emit: serverEmitMock,
    } as any;
  });

  afterEach(async () => {
    await gateway.onModuleDestroy();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  const createMockSocket = (overrides: Record<string, any> = {}) => {
    const toEmit = jest.fn();
    return {
      id: 'sock-1',
      handshake: { auth: { token: 'valid-token' }, headers: {} },
      join: jest.fn(),
      leave: jest.fn(),
      emit: jest.fn(),
      disconnect: jest.fn(),
      to: jest.fn().mockReturnValue({ emit: toEmit }),
      _toEmit: toEmit,
      ...overrides,
    } as any;
  };

  const connectPlayer = async (
    socketId = 'sock-1',
    userId = 'user-1',
    playerId = 'player-1',
    displayName = 'El Rubio',
    locationId = 'madrid_centro',
  ) => {
    jwtService.verify.mockReturnValue({ sub: userId });
    prisma.user.findUnique.mockResolvedValue({
      id: userId,
      player: { id: playerId, displayName, locationId },
    });
    const client = createMockSocket({ id: socketId });
    await gateway.handleConnection(client);
    return client;
  };

  describe('handlePlayerMove', () => {
    it('updates spatial state on valid move and emits world:snapshot on tick', async () => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));

      const client = await connectPlayer();
      // Clear initial dirty flag from connection
      gateway.flushWorldSnapshots();
      roomEmitMock.mockClear();

      jest.advanceTimersByTime(100);
      const res = gateway.handlePlayerMove(client, {
        x: 5,
        y: 0,
        z: 3,
        rotY: 1.5,
        anim: 'run',
        vehicleId: 'veh-1',
      });

      expect(res).toEqual({ ok: true });

      gateway.flushWorldSnapshots();

      expect(serverToMock).toHaveBeenCalledWith('zone:madrid_centro');
      expect(roomEmitMock).toHaveBeenCalledWith(
        'world:snapshot',
        expect.objectContaining({
          locationId: 'madrid_centro',
          players: [
            {
              playerId: 'player-1',
              displayName: 'El Rubio',
              x: 5,
              y: 0,
              z: 3,
              rotY: 1.5,
              anim: 'run',
              hp: 100,
              vehicleId: 'veh-1',
            },
          ],
        }),
      );

      // Second flush without movement should not emit anything
      roomEmitMock.mockClear();
      gateway.flushWorldSnapshots();
      expect(roomEmitMock).not.toHaveBeenCalled();
    });

    it('rate-limits moves faster than 40ms', async () => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));

      const client = await connectPlayer();

      const first = gateway.handlePlayerMove(client, {
        x: 1,
        y: 0,
        z: 1,
        rotY: 0,
        anim: 'walk',
      });
      expect(first).toEqual({ ok: true });

      // Advance only 20ms (< 40ms)
      jest.advanceTimersByTime(20);
      const second = gateway.handlePlayerMove(client, {
        x: 2,
        y: 0,
        z: 2,
        rotY: 0,
        anim: 'walk',
      });
      expect(second).toEqual({ ok: false, reason: 'rate_limited' });

      // Advance another 25ms (total 45ms >= 40ms)
      jest.advanceTimersByTime(25);
      const third = gateway.handlePlayerMove(client, {
        x: 2,
        y: 0,
        z: 2,
        rotY: 0,
        anim: 'walk',
      });
      expect(third).toEqual({ ok: true });
    });

    it('rejects absurd teleport exceeding 60 units/sec', async () => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));

      const client = await connectPlayer();

      // Valid initial move near spawn
      expect(
        gateway.handlePlayerMove(client, {
          x: 2,
          y: 0,
          z: 0,
          rotY: 0,
          anim: 'walk',
        }),
      ).toEqual({ ok: true });

      // 100ms later -> max allowed distance is 6 units (60 * 0.1s)
      jest.advanceTimersByTime(100);
      const teleport = gateway.handlePlayerMove(client, {
        x: 100,
        y: 0,
        z: 0,
        rotY: 0,
        anim: 'run',
      });

      expect(teleport).toEqual({ ok: false, reason: 'speed_limit_exceeded' });

      // Verify state remained at x: 2
      gateway.flushWorldSnapshots();
      expect(roomEmitMock).toHaveBeenCalledWith(
        'world:snapshot',
        expect.objectContaining({
          players: [expect.objectContaining({ playerId: 'player-1', x: 2 })],
        }),
      );
    });

    it('returns error when socket is not authenticated', () => {
      const unauthSocket = createMockSocket({ id: 'unauth' });
      const res = gateway.handlePlayerMove(unauthSocket, {
        x: 1,
        y: 0,
        z: 1,
        rotY: 0,
      });
      expect(res).toEqual({ ok: false, error: 'Not authenticated' });
    });
  });

  describe('handleJoinZone', () => {
    it('resets spatial state to spawn and emits initial world:snapshot', async () => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));

      const client = await connectPlayer();
      gateway.handlePlayerMove(client, {
        x: 10,
        y: 0,
        z: 10,
        rotY: 1,
        anim: 'run',
      });

      client.emit.mockClear();
      const res = await gateway.handleJoinZone(client, {
        locationId: 'malasana',
      });

      expect(res).toEqual(
        expect.objectContaining({ ok: true, locationId: 'malasana' }),
      );
      expect(client.emit).toHaveBeenCalledWith(
        'world:snapshot',
        expect.objectContaining({
          locationId: 'malasana',
          players: [
            expect.objectContaining({
              playerId: 'player-1',
              x: 0,
              y: 0,
              z: 0,
              rotY: 0,
              anim: 'idle',
            }),
          ],
        }),
      );
    });

    it('blocks free cross-city teleportation unless DB locationId already matches /world/travel', async () => {
      const client = await connectPlayer();
      prisma.player.findUnique.mockResolvedValue({
        locationId: 'madrid_centro',
        jailUntil: null,
      });

      const blocked = await gateway.handleJoinZone(client, {
        locationId: 'barcelona_ramblas',
      });
      expect(blocked).toEqual({
        error: 'Intercity travel requires /world/travel',
      });

      // When /world/travel already updated DB locationId, zone:join succeeds
      prisma.player.findUnique.mockResolvedValue({
        locationId: 'barcelona_ramblas',
        jailUntil: null,
      });
      const allowed = await gateway.handleJoinZone(client, {
        locationId: 'barcelona_ramblas',
      });
      expect(allowed).toEqual(
        expect.objectContaining({ ok: true, locationId: 'barcelona_ramblas' }),
      );
    });
  });

  describe('lifecycle and cleanup', () => {
    it('removes presence on disconnect and cleans up timers onModuleDestroy', async () => {
      jest.useFakeTimers();
      const client = await connectPlayer();

      gateway.onModuleInit();
      expect((gateway as any).tickTimer).toBeDefined();

      // Advance 100ms to trigger tick loop automatically
      gateway.handlePlayerMove(client, {
        x: 1,
        y: 0,
        z: 0,
        rotY: 0,
        anim: 'walk',
      });
      roomEmitMock.mockClear();
      jest.advanceTimersByTime(100);
      expect(roomEmitMock).toHaveBeenCalledWith(
        'world:snapshot',
        expect.objectContaining({ locationId: 'madrid_centro' }),
      );

      await gateway.handleDisconnect(client);
      expect(prisma.player.update).toHaveBeenCalledWith({
        where: { id: 'player-1' },
        data: { isOnline: false },
      });

      // After disconnect, move should fail with Presence not found
      const moveAfterDisconnect = gateway.handlePlayerMove(client, {
        x: 2,
        y: 0,
        z: 0,
        rotY: 0,
      });
      expect(moveAfterDisconnect).toEqual({
        ok: false,
        error: 'Presence not found',
      });

      await gateway.onModuleDestroy();
      expect((gateway as any).tickTimer).toBeUndefined();
      expect((gateway as any).worldEventTimer).toBeUndefined();
    });
  });

  describe('chat rate limiting', () => {
    it('rate-limits chat:zone messages faster than 500ms per socket', async () => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));

      const client = await connectPlayer();
      roomEmitMock.mockClear();

      const first = await gateway.handleZoneChat(client, { message: 'Hola!' });
      expect(first).toEqual(
        expect.objectContaining({ ok: true, message: 'Hola!' }),
      );
      expect(roomEmitMock).toHaveBeenCalledTimes(1);

      jest.advanceTimersByTime(250);
      const second = await gateway.handleZoneChat(client, { message: 'Spam!' });
      expect(second).toEqual({
        ok: false,
        error: 'Rate limit exceeded',
        reason: 'rate_limited',
      });
      expect(roomEmitMock).toHaveBeenCalledTimes(1);

      jest.advanceTimersByTime(300);
      const third = await gateway.handleZoneChat(client, {
        message: 'Ya puedo!',
      });
      expect(third).toEqual(
        expect.objectContaining({ ok: true, message: 'Ya puedo!' }),
      );
      expect(roomEmitMock).toHaveBeenCalledTimes(2);
    });

    it('rate-limits chat:global messages faster than 500ms per socket', async () => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));

      const client = await connectPlayer();
      serverEmitMock.mockClear();

      const first = await gateway.handleGlobalChat(client, {
        message: 'Global 1',
      });
      expect(first).toEqual(
        expect.objectContaining({ ok: true, message: 'Global 1' }),
      );
      expect(serverEmitMock).toHaveBeenCalledTimes(1);

      jest.advanceTimersByTime(499);
      const second = await gateway.handleGlobalChat(client, {
        message: 'Global spam',
      });
      expect(second).toEqual({
        ok: false,
        error: 'Rate limit exceeded',
        reason: 'rate_limited',
      });
      expect(serverEmitMock).toHaveBeenCalledTimes(1);

      jest.advanceTimersByTime(1);
      const third = await gateway.handleGlobalChat(client, {
        message: 'Global 2',
      });
      expect(third).toEqual(
        expect.objectContaining({ ok: true, message: 'Global 2' }),
      );
      expect(serverEmitMock).toHaveBeenCalledTimes(2);
    });
  });

  describe('combat:pvp-hit', () => {
    it('applies authoritative SHOT/MELEE damage, emits combat:damaged, and updates snapshot hp', async () => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));

      const attacker = await connectPlayer(
        'sock-att',
        'user-att',
        'player-att',
        'El Rubio',
        'madrid_centro',
      );
      const target = await connectPlayer(
        'sock-tgt',
        'user-tgt',
        'player-tgt',
        'El Cobra',
        'madrid_centro',
      );

      gateway.handlePlayerMove(attacker, { x: 30, y: 0, z: 0, rotY: 0 });
      gateway.handlePlayerMove(target, { x: 33, y: 0, z: 4, rotY: 0 });
      gateway.flushWorldSnapshots();
      roomEmitMock.mockClear();

      jest.spyOn(Math, 'random').mockReturnValue(0.5); // SHOT: 24 + 6 = 30
      const shotRes = await gateway.handleCombatPvpHit(attacker, {
        targetPlayerId: 'player-tgt',
        attackType: 'SHOT',
        weaponType: 'PISTOL',
      });

      expect(shotRes).toEqual(
        expect.objectContaining({
          ok: true,
          attackerId: 'player-att',
          attackerName: 'El Rubio',
          targetPlayerId: 'player-tgt',
          targetName: 'El Cobra',
          attackType: 'SHOT',
          damage: 30,
          remainingHp: 70,
          knockout: false,
          lootEuros: 0,
          x: 33,
          z: 4,
        }),
      );
      expect(serverToMock).toHaveBeenCalledWith('zone:madrid_centro');
      expect(roomEmitMock).toHaveBeenCalledWith(
        'combat:damaged',
        expect.objectContaining({
          targetPlayerId: 'player-tgt',
          damage: 30,
          remainingHp: 70,
          knockout: false,
        }),
      );

      // Snapshot reflects updated hp
      roomEmitMock.mockClear();
      gateway.flushWorldSnapshots();
      expect(roomEmitMock).toHaveBeenCalledWith(
        'world:snapshot',
        expect.objectContaining({
          players: expect.arrayContaining([
            expect.objectContaining({ playerId: 'player-tgt', hp: 70 }),
          ]),
        }),
      );
    });

    it('rejects self-target, different zone, out-of-range attacks, and enforces 350ms rate limit', async () => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));

      const attacker = await connectPlayer(
        'sock-att',
        'user-att',
        'player-att',
        'El Rubio',
        'madrid_centro',
      );
      const target = await connectPlayer(
        'sock-tgt',
        'user-tgt',
        'player-tgt',
        'El Cobra',
        'madrid_centro',
      );
      await connectPlayer(
        'sock-far-zone',
        'user-other',
        'player-other',
        'Sombra',
        'malasana',
      );

      expect(
        await gateway.handleCombatPvpHit(attacker, {
          targetPlayerId: 'player-att',
          attackType: 'MELEE',
        }),
      ).toEqual({ ok: false, error: 'Cannot target yourself' });

      expect(
        await gateway.handleCombatPvpHit(attacker, {
          targetPlayerId: 'player-other',
          attackType: 'SHOT',
        }),
      ).toEqual({ ok: false, error: 'Target player is in a different zone' });

      // Move target 10 units away (> 6.5 MELEE max range, <= 65 SHOT max range) outside Safe Zone
      gateway.handlePlayerMove(attacker, { x: 30, y: 0, z: 0, rotY: 0 });
      gateway.handlePlayerMove(target, { x: 40, y: 0, z: 0, rotY: 0 });

      expect(
        await gateway.handleCombatPvpHit(attacker, {
          targetPlayerId: 'player-tgt',
          attackType: 'MELEE',
        }),
      ).toEqual({ ok: false, reason: 'out_of_range' });

      // Valid SHOT at distance 10
      const firstHit = await gateway.handleCombatPvpHit(attacker, {
        targetPlayerId: 'player-tgt',
        attackType: 'SHOT',
      });
      expect(firstHit).toEqual(expect.objectContaining({ ok: true }));

      // Second hit after 200ms (< 350ms) is rate-limited
      jest.advanceTimersByTime(200);
      expect(
        await gateway.handleCombatPvpHit(attacker, {
          targetPlayerId: 'player-tgt',
          attackType: 'SHOT',
        }),
      ).toEqual({ ok: false, reason: 'rate_limited' });

      // Third hit after +150ms (total 350ms) succeeds
      jest.advanceTimersByTime(150);
      expect(
        await gateway.handleCombatPvpHit(attacker, {
          targetPlayerId: 'player-tgt',
          attackType: 'SHOT',
        }),
      ).toEqual(expect.objectContaining({ ok: true }));
    });

    it('resolves knockout via WorldService, resets HP to 100, and emits pvp_ko world:event', async () => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));

      const worldServiceMock = {
        resolvePvpKnockout: jest.fn().mockResolvedValue({
          lootEuros: 45,
          attackerStats: {
            level: 2,
            xp: 150,
            euros: 545,
            reputation: 30,
            heat: 20,
            wantedLevel: 1,
          },
          targetRemainingEuros: 0,
        }),
      };

      const pvpModule = await Test.createTestingModule({
        providers: [
          RealtimeGateway,
          { provide: JwtService, useValue: jwtService },
          { provide: ConfigService, useValue: configService },
          { provide: PrismaService, useValue: prisma },
          { provide: WorldService, useValue: worldServiceMock },
        ],
      }).compile();

      const pvpGateway = pvpModule.get<RealtimeGateway>(RealtimeGateway);
      const pvpRoomEmit = jest.fn();
      pvpGateway.server = {
        to: jest.fn().mockReturnValue({ emit: pvpRoomEmit }),
        emit: jest.fn(),
      } as any;

      jwtService.verify.mockReturnValue({ sub: 'user-att' });
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-att',
        player: {
          id: 'player-att',
          displayName: 'El Rubio',
          locationId: 'madrid_centro',
        },
      });
      const attacker = createMockSocket({ id: 'sock-att' });
      await pvpGateway.handleConnection(attacker);

      jwtService.verify.mockReturnValue({ sub: 'user-tgt' });
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-tgt',
        player: {
          id: 'player-tgt',
          displayName: 'El Cobra',
          locationId: 'madrid_centro',
        },
      });
      const target = createMockSocket({ id: 'sock-tgt' });
      await pvpGateway.handleConnection(target);

      // Position outside Safe Zone and lower target HP to 20 so next MELEE hit knocks out
      (pvpGateway as any).presence.get('sock-att').x = 30;
      (pvpGateway as any).presence.get('sock-tgt').x = 31;
      (pvpGateway as any).presence.get('sock-tgt').hp = 20;
      jest.spyOn(Math, 'random').mockReturnValue(0.5);
      pvpRoomEmit.mockClear();

      const koRes = await pvpGateway.handleCombatPvpHit(attacker, {
        targetPlayerId: 'player-tgt',
        attackType: 'MELEE',
      });

      expect(worldServiceMock.resolvePvpKnockout).toHaveBeenCalledWith(
        'user-att',
        'user-tgt',
      );
      expect(koRes).toEqual(
        expect.objectContaining({
          ok: true,
          damage: 23,
          remainingHp: 100,
          knockout: true,
          lootEuros: 45,
          attackerStats: expect.objectContaining({ euros: 545, xp: 150 }),
        }),
      );
      expect((pvpGateway as any).presence.get('sock-tgt').hp).toBe(100);
      expect(pvpRoomEmit).toHaveBeenCalledWith(
        'combat:damaged',
        expect.objectContaining({
          knockout: true,
          remainingHp: 100,
          lootEuros: 45,
        }),
      );
      expect(pvpRoomEmit).toHaveBeenCalledWith(
        'world:event',
        expect.objectContaining({
          type: 'pvp_ko',
          attackerId: 'player-att',
          targetPlayerId: 'player-tgt',
          lootEuros: 45,
        }),
      );

      // Verify DB error during knockout resolution is caught safely
      (pvpGateway as any).presence.get('sock-att').x = 30;
      (pvpGateway as any).presence.get('sock-tgt').x = 31;
      (pvpGateway as any).presence.get('sock-tgt').hp = 10;
      worldServiceMock.resolvePvpKnockout.mockRejectedValueOnce(
        new Error('DB timeout'),
      );
      jest.advanceTimersByTime(400);

      const safeRes = await pvpGateway.handleCombatPvpHit(attacker, {
        targetPlayerId: 'player-tgt',
        attackType: 'MELEE',
      });
      expect(safeRes).toEqual(
        expect.objectContaining({
          ok: true,
          knockout: true,
          remainingHp: 100,
          lootEuros: 0,
        }),
      );

      await pvpGateway.onModuleDestroy();
    });

    it('deduplicates same playerId when connected via multiple sockets in world:snapshot', async () => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));

      await connectPlayer(
        'sock-dup-1',
        'user-dup',
        'player-dup',
        'Dupli',
        'madrid_centro',
      );
      await connectPlayer(
        'sock-dup-2',
        'user-dup',
        'player-dup',
        'Dupli',
        'madrid_centro',
      );

      roomEmitMock.mockClear();
      gateway.flushWorldSnapshots();

      expect(roomEmitMock).toHaveBeenCalledWith(
        'world:snapshot',
        expect.objectContaining({
          locationId: 'madrid_centro',
          players: [expect.objectContaining({ playerId: 'player-dup' })],
        }),
      );
      const snapshotPayload = roomEmitMock.mock.calls.find(
        ([event]) => event === 'world:snapshot',
      )?.[1];
      expect(snapshotPayload.players).toHaveLength(1);
    });

    it('skips speed-delta violation on first player:move (lastMoveAt === 0) while still enforcing world bounds', async () => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));

      const antiCheatMock = {
        isWithinWorldBounds: jest.fn(
          (x: number, y: number, z: number) =>
            Math.abs(x) <= 2500 && Math.abs(z) <= 2500 && y >= -20 && y <= 500,
        ),
        recordViolation: jest
          .fn()
          .mockResolvedValue({ strikesInWindow: 1, shouldDisconnect: false }),
      };

      const boundedModule = await Test.createTestingModule({
        providers: [
          RealtimeGateway,
          { provide: JwtService, useValue: jwtService },
          { provide: ConfigService, useValue: configService },
          { provide: PrismaService, useValue: prisma },
          { provide: 'AntiCheatService', useValue: antiCheatMock },
        ],
      })
        .overrideProvider(RealtimeGateway)
        .useFactory({
          factory: () =>
            new RealtimeGateway(
              jwtService as any,
              configService as any,
              prisma as any,
              antiCheatMock as any,
            ),
        })
        .compile();

      const boundedGateway =
        boundedModule.get<RealtimeGateway>(RealtimeGateway);
      jwtService.verify.mockReturnValue({ sub: 'user-bounds' });
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-bounds',
        player: {
          id: 'player-bounds',
          displayName: 'BoundsTester',
          locationId: 'madrid_centro',
        },
      });
      const client = createMockSocket({ id: 'sock-bounds' });
      await boundedGateway.handleConnection(client);

      // Out-of-bounds on very first move is still blocked
      expect(
        boundedGateway.handlePlayerMove(client, {
          x: 99999,
          y: 0,
          z: 0,
          rotY: 0,
        }),
      ).toEqual({ ok: false, reason: 'out_of_bounds' });

      // Valid spawn coords (> 60 units from 0,0,0) succeed on first move when lastMoveAt === 0
      expect(
        boundedGateway.handlePlayerMove(client, {
          x: 350,
          y: 0,
          z: -400,
          rotY: 0,
          anim: 'idle',
        }),
      ).toEqual({ ok: true });

      // Subsequent teleport (> 60 units/sec) after 100ms is rejected
      jest.advanceTimersByTime(100);
      expect(
        boundedGateway.handlePlayerMove(client, {
          x: 600,
          y: 0,
          z: -400,
          rotY: 0,
        }),
      ).toEqual({
        ok: false,
        reason: 'speed_limit_exceeded',
      });

      await boundedGateway.onModuleDestroy();
    });

    it('enforces 60s per-victim PvP KO cooldown before awarding KO XP/Rep again', async () => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));

      const worldServiceMock = {
        resolvePvpKnockout: jest.fn().mockResolvedValue({
          lootEuros: 50,
          attackerStats: {
            level: 2,
            xp: 150,
            euros: 550,
            reputation: 30,
            heat: 20,
            wantedLevel: 1,
          },
          targetRemainingEuros: 50,
        }),
      };

      const pvpModule = await Test.createTestingModule({
        providers: [
          RealtimeGateway,
          { provide: JwtService, useValue: jwtService },
          { provide: ConfigService, useValue: configService },
          { provide: PrismaService, useValue: prisma },
          { provide: WorldService, useValue: worldServiceMock },
        ],
      }).compile();

      const pvpGateway = pvpModule.get<RealtimeGateway>(RealtimeGateway);
      pvpGateway.server = {
        to: jest.fn().mockReturnValue({ emit: jest.fn() }),
        emit: jest.fn(),
      } as any;

      jwtService.verify.mockReturnValue({ sub: 'user-att' });
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-att',
        player: {
          id: 'player-att',
          displayName: 'El Rubio',
          locationId: 'madrid_centro',
        },
      });
      const attacker = createMockSocket({ id: 'sock-att' });
      await pvpGateway.handleConnection(attacker);

      jwtService.verify.mockReturnValue({ sub: 'user-tgt' });
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-tgt',
        player: {
          id: 'player-tgt',
          displayName: 'El Cobra',
          locationId: 'madrid_centro',
        },
      });
      const target = createMockSocket({ id: 'sock-tgt' });
      await pvpGateway.handleConnection(target);

      (pvpGateway as any).presence.get('sock-att').x = 30;
      (pvpGateway as any).presence.get('sock-tgt').x = 31;
      (pvpGateway as any).presence.get('sock-tgt').hp = 10;
      const ko1 = await pvpGateway.handleCombatPvpHit(attacker, {
        targetPlayerId: 'player-tgt',
        attackType: 'MELEE',
      });
      expect(ko1).toEqual(
        expect.objectContaining({ ok: true, knockout: true }),
      );
      expect(worldServiceMock.resolvePvpKnockout).toHaveBeenCalledTimes(1);

      // 10s later (< 60s): KO occurs visually, but resolvePvpKnockout is NOT called
      jest.advanceTimersByTime(10_000);
      (pvpGateway as any).presence.get('sock-att').x = 30;
      (pvpGateway as any).presence.get('sock-tgt').x = 31;
      (pvpGateway as any).presence.get('sock-tgt').hp = 10;
      const ko2 = await pvpGateway.handleCombatPvpHit(attacker, {
        targetPlayerId: 'player-tgt',
        attackType: 'MELEE',
      });
      expect(ko2).toEqual(
        expect.objectContaining({ ok: true, knockout: true, lootEuros: 0 }),
      );
      expect(worldServiceMock.resolvePvpKnockout).toHaveBeenCalledTimes(1);

      // After 60s total: cooldown expired -> resolvePvpKnockout is called again
      jest.advanceTimersByTime(51_000);
      (pvpGateway as any).presence.get('sock-att').x = 30;
      (pvpGateway as any).presence.get('sock-tgt').x = 31;
      (pvpGateway as any).presence.get('sock-tgt').hp = 10;
      const ko3 = await pvpGateway.handleCombatPvpHit(attacker, {
        targetPlayerId: 'player-tgt',
        attackType: 'MELEE',
      });
      expect(ko3).toEqual(
        expect.objectContaining({ ok: true, knockout: true }),
      );
      expect(worldServiceMock.resolvePvpKnockout).toHaveBeenCalledTimes(2);

      await pvpGateway.onModuleDestroy();
    });
  });

  describe('Anti-RDM, E2EE Relay, Proximity Voice & Emotes (Squad 1)', () => {
    it('blocks PvP for passive_mode, safe_zone, and newbie_protection, and triggers RDM_ABUSE + pursuit:alert on civilian KO', async () => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));

      const antiCheatMock = {
        isWithinWorldBounds: jest.fn().mockReturnValue(true),
        recordViolation: jest
          .fn()
          .mockResolvedValue({ strikesInWindow: 1, shouldDisconnect: false }),
      };

      const rdmModule = await Test.createTestingModule({
        providers: [
          RealtimeGateway,
          { provide: JwtService, useValue: jwtService },
          { provide: ConfigService, useValue: configService },
          { provide: PrismaService, useValue: prisma },
        ],
      })
        .overrideProvider(RealtimeGateway)
        .useFactory({
          factory: () =>
            new RealtimeGateway(
              jwtService as any,
              configService as any,
              prisma as any,
              antiCheatMock as any,
            ),
        })
        .compile();

      const rdmGateway = rdmModule.get<RealtimeGateway>(RealtimeGateway);
      const rdmRoomEmit = jest.fn();
      const rdmToMock = jest.fn().mockReturnValue({ emit: rdmRoomEmit });
      rdmGateway.server = {
        to: rdmToMock,
        emit: jest.fn(),
      } as any;

      jwtService.verify.mockReturnValue({ sub: 'user-att' });
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-att',
        player: {
          id: 'player-att',
          displayName: 'Agresor',
          locationId: 'madrid_centro',
          level: 12,
        },
      });
      const attacker = createMockSocket({ id: 'sock-att' });
      await rdmGateway.handleConnection(attacker);

      jwtService.verify.mockReturnValue({ sub: 'user-newbie' });
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-newbie',
        player: {
          id: 'player-newbie',
          displayName: 'Novato',
          locationId: 'madrid_centro',
          level: 3,
        },
      });
      const newbie = createMockSocket({ id: 'sock-newbie' });
      await rdmGateway.handleConnection(newbie);

      jwtService.verify.mockReturnValue({ sub: 'user-civ' });
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-civ',
        player: {
          id: 'player-civ',
          displayName: 'Civil',
          locationId: 'madrid_centro',
          level: 10,
        },
      });
      const civilian = createMockSocket({ id: 'sock-civ' });
      await rdmGateway.handleConnection(civilian);

      // Safe zone block (attacker at 0,0,0 -> hypot <= 18)
      expect(
        await rdmGateway.handleCombatPvpHit(attacker, {
          targetPlayerId: 'player-civ',
          attackType: 'MELEE',
        }),
      ).toEqual({ ok: false, reason: 'safe_zone' });

      // Move all outside Safe Zone (x >= 30)
      rdmGateway.handlePlayerMove(attacker, { x: 30, y: 0, z: 0, rotY: 0 });
      rdmGateway.handlePlayerMove(newbie, { x: 32, y: 0, z: 0, rotY: 0 });
      rdmGateway.handlePlayerMove(civilian, { x: 32, y: 0, z: 0, rotY: 0 });

      // Newbie protection block (level <= 5)
      expect(
        await rdmGateway.handleCombatPvpHit(attacker, {
          targetPlayerId: 'player-newbie',
          attackType: 'MELEE',
        }),
      ).toEqual({ ok: false, reason: 'newbie_protection' });

      // Passive mode toggle, 10s cooldown, broadcast, and PvP block
      rdmRoomEmit.mockClear();
      const passiveOn = rdmGateway.handlePlayerPassive(civilian, {
        isPassive: true,
      });
      expect(passiveOn).toEqual({ ok: true, isPassive: true });
      expect(rdmRoomEmit).toHaveBeenCalledWith('player:passive-updated', {
        playerId: 'player-civ',
        isPassive: true,
      });

      // Immediate toggle blocked by 10s cooldown
      expect(
        rdmGateway.handlePlayerPassive(civilian, { isPassive: false }),
      ).toEqual(expect.objectContaining({ ok: false, reason: 'cooldown' }));

      // PvP blocked due to passive_mode
      expect(
        await rdmGateway.handleCombatPvpHit(attacker, {
          targetPlayerId: 'player-civ',
          attackType: 'MELEE',
        }),
      ).toEqual({ ok: false, reason: 'passive_mode' });

      // After 10s cooldown, disable passive mode
      jest.advanceTimersByTime(10_000);
      expect(
        rdmGateway.handlePlayerPassive(civilian, { isPassive: false }),
      ).toEqual({ ok: true, isPassive: false });

      // Unprovoked KO on civilian (wantedLevel === 0 && heat < 20) triggers RDM_ABUSE + pursuit:alert
      (rdmGateway as any).presence.get('sock-civ').hp = 10;
      prisma.player.findUnique.mockResolvedValueOnce({
        wantedLevel: 0,
        heat: 5,
      });
      rdmRoomEmit.mockClear();

      const koRes = await rdmGateway.handleCombatPvpHit(attacker, {
        targetPlayerId: 'player-civ',
        attackType: 'MELEE',
      });
      expect(koRes).toEqual(
        expect.objectContaining({ ok: true, knockout: true }),
      );
      expect(antiCheatMock.recordViolation).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user-att',
          playerId: 'player-att',
          rule: 'RDM_ABUSE',
        }),
      );
      expect(rdmRoomEmit).toHaveBeenCalledWith(
        'pursuit:alert',
        expect.objectContaining({
          type: 'rdm_bounty',
          suspectPlayerId: 'player-att',
          victimPlayerId: 'player-civ',
        }),
      );

      await rdmGateway.onModuleDestroy();
    });

    it('registers E2EE public keys, lists keys, and relays encrypted DMs directly to target socket', async () => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));

      const alice = await connectPlayer(
        'sock-alice',
        'user-alice',
        'player-alice',
        'Alice',
        'madrid_centro',
      );
      const bob = await connectPlayer(
        'sock-bob',
        'user-bob',
        'player-bob',
        'Bob',
        'madrid_centro',
      );

      const aliceJwk = { kty: 'EC', crv: 'P-256', x: 'abc', y: 'def' };
      const bobJwk = { kty: 'EC', crv: 'P-256', x: 'ghi', y: 'jkl' };

      expect(
        gateway.handleE2eeRegister(alice, {
          publicKeyJwk: aliceJwk,
          fingerprint: 'fp-alice-1',
        }),
      ).toEqual({ ok: true });
      expect(alice._toEmit).toHaveBeenCalledWith('chat:e2ee:peer-key', {
        playerId: 'player-alice',
        displayName: 'Alice',
        publicKeyJwk: aliceJwk,
        fingerprint: 'fp-alice-1',
      });

      expect(
        gateway.handleE2eeRegister(bob, {
          publicKeyJwk: bobJwk,
          fingerprint: 'fp-bob-1',
        }),
      ).toEqual({ ok: true });

      const keysRes = gateway.handleE2eeKeys(alice);
      expect(keysRes).toEqual({
        ok: true,
        keys: expect.arrayContaining([
          expect.objectContaining({
            playerId: 'player-alice',
            fingerprint: 'fp-alice-1',
          }),
          expect.objectContaining({
            playerId: 'player-bob',
            fingerprint: 'fp-bob-1',
          }),
        ]),
      });

      serverToMock.mockClear();
      roomEmitMock.mockClear();
      const dmRes = gateway.handleEncryptedDm(alice, {
        toPlayerId: 'player-bob',
        iv: 'iv-base64-123',
        ciphertext: 'ciphertext-opaque-payload',
        senderPublicKeyJwk: aliceJwk,
        senderFingerprint: 'fp-alice-1',
        algorithm: 'AES-GCM-256',
      });

      expect(dmRes).toEqual(
        expect.objectContaining({
          ok: true,
          id: expect.any(String),
          timestamp: expect.any(String),
        }),
      );
      expect(serverToMock).toHaveBeenCalledWith('sock-bob');
      expect(roomEmitMock).toHaveBeenCalledWith(
        'chat:dm:encrypted',
        expect.objectContaining({
          fromPlayerId: 'player-alice',
          fromDisplayName: 'Alice',
          toPlayerId: 'player-bob',
          iv: 'iv-base64-123',
          ciphertext: 'ciphertext-opaque-payload',
          algorithm: 'AES-GCM-256',
        }),
      );

      // Oversized ciphertext rejected
      expect(
        gateway.handleEncryptedDm(alice, {
          toPlayerId: 'player-bob',
          iv: 'iv',
          ciphertext: 'x'.repeat(4097),
          senderPublicKeyJwk: aliceJwk,
          senderFingerprint: 'fp-alice-1',
          algorithm: 'AES-GCM-256',
        }),
      ).toEqual(expect.objectContaining({ ok: false }));
    });

    it('enforces 55-unit proximity range for voice:signal and broadcasts whitelisted player:emote', async () => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));

      const p1 = await connectPlayer(
        'sock-v1',
        'user-v1',
        'player-v1',
        'Voz1',
        'madrid_centro',
      );
      const p2 = await connectPlayer(
        'sock-v2',
        'user-v2',
        'player-v2',
        'Voz2',
        'madrid_centro',
      );

      gateway.handlePlayerMove(p1, { x: 0, y: 0, z: 0, rotY: 0 });
      gateway.handlePlayerMove(p2, { x: 40, y: 0, z: 0, rotY: 0 });

      serverToMock.mockClear();
      roomEmitMock.mockClear();
      expect(
        gateway.handleVoiceSignal(p1, {
          toPlayerId: 'player-v2',
          signalType: 'offer',
          payload: { sdp: 'v=0...' },
        }),
      ).toEqual({ ok: true });
      expect(serverToMock).toHaveBeenCalledWith('sock-v2');
      expect(roomEmitMock).toHaveBeenCalledWith('voice:signal', {
        fromPlayerId: 'player-v1',
        fromDisplayName: 'Voz1',
        signalType: 'offer',
        payload: { sdp: 'v=0...' },
      });

      // Move out of 55-unit range (distance = 60)
      jest.advanceTimersByTime(1000);
      expect(
        gateway.handlePlayerMove(p2, { x: 60, y: 0, z: 0, rotY: 0 }),
      ).toEqual({ ok: true });
      expect(
        gateway.handleVoiceSignal(p1, {
          toPlayerId: 'player-v2',
          signalType: 'ice',
          payload: { candidate: 'candidate:1' },
        }),
      ).toEqual({ ok: false, reason: 'out_of_range' });

      // Emote broadcast and whitelist check
      serverToMock.mockClear();
      roomEmitMock.mockClear();
      const emoteRes = gateway.handlePlayerEmote(p1, { emote: 'police_halt' });
      expect(emoteRes).toEqual(
        expect.objectContaining({
          ok: true,
          playerId: 'player-v1',
          displayName: 'Voz1',
          emote: 'police_halt',
        }),
      );
      expect(serverToMock).toHaveBeenCalledWith('zone:madrid_centro');
      expect(roomEmitMock).toHaveBeenCalledWith(
        'player:emote',
        expect.objectContaining({
          playerId: 'player-v1',
          emote: 'police_halt',
        }),
      );

      expect(
        gateway.handlePlayerEmote(p1, { emote: 'invalid_emote' as any }),
      ).toEqual({ ok: false, error: 'Invalid emote' });
    });
  });
});
