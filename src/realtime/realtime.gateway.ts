import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
  ConnectedSocket,
  MessageBody,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import {
  Logger,
  OnModuleInit,
  OnModuleDestroy,
  Optional,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import {
  ALLOWED_EMOTES,
  AllowedEmote,
  ChatMessageDto,
  CombatFireDto,
  CombatPvpHitDto,
  EncryptedDmDto,
  JoinZoneDto,
  PassiveModeDto,
  PlayerAnim,
  PlayerEmoteDto,
  PlayerMoveDto,
  RegisterE2eeKeyDto,
  VoiceSignalDto,
} from './dto/realtime.dto';
import { isValidZoneId, ZONES_BY_ID } from '../common/constants/zones';
import { AntiCheatService } from '../security/anti-cheat.service';
import { AntiPromptInjectionService } from '../security/anti-prompt-injection.service';
import { WorldService } from '../world/world.service';

export interface AuthenticatedSocket extends Socket {
  userId?: string;
  playerId?: string;
  displayName?: string;
  locationId?: string;
}

export interface NativeBroadcaster {
  emitToRoom: (
    room: string,
    event: string,
    data: unknown,
    excludeSocketId?: string,
  ) => void;
  emitAll: (event: string, data: unknown) => void;
}

export interface PresenceEntry {
  userId: string;
  playerId: string;
  displayName: string;
  locationId: string;
  socketId: string;
  x: number;
  y: number;
  z: number;
  rotY: number;
  anim: PlayerAnim;
  hp: number;
  vehicleId?: string;
  vehicleClass?: string;
  isDrifting?: boolean;
  lastMoveAt: number;
  isPassive?: boolean;
  lastPassiveToggleAt?: number;
  level?: number;
  e2eePublicKeyJwk?: Record<string, unknown>;
  e2eeFingerprint?: string;
}

@WebSocketGateway({
  cors: {
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      if (process.env.NODE_ENV !== 'production') {
        callback(null, true);
        return;
      }
      const allowed = [
        process.env.FRONTEND_URL || '',
        process.env.ALLOWED_ORIGINS || '',
        'https://vidaloca.nexusaiholding.com',
        'https://vidaloca-mmorpg.vercel.app',
        'http://localhost:3001',
      ]
        .join(',')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (
        !origin ||
        allowed.includes(origin) ||
        /^https:\/\/vidaloca[a-z0-9-]*\.vercel\.app$/.test(origin) ||
        /^https:\/\/([a-z0-9-]+\.)?nexusaiholding\.com$/.test(origin)
      ) {
        callback(null, true);
      } else {
        callback(
          new Error('Origin not allowed by WebSocket CORS policy'),
          false,
        );
      }
    },
    credentials: true,
  },
  namespace: '/game',
})
export class RealtimeGateway
  implements
    OnGatewayConnection,
    OnGatewayDisconnect,
    OnModuleInit,
    OnModuleDestroy
{
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(RealtimeGateway.name);
  private readonly MOVE_RATE_LIMIT_MS = 40;
  private readonly CHAT_RATE_LIMIT_MS = 500;
  private readonly COMBAT_FIRE_RATE_LIMIT_MS = 180;
  private readonly COMBAT_PVP_RATE_LIMIT_MS = 350;
  private readonly PVP_KO_COOLDOWN_MS = 60_000;
  private readonly PASSIVE_TOGGLE_COOLDOWN_MS = 10_000;
  private readonly SAFE_ZONE_RADIUS = 18;
  private readonly NEWBIE_PROTECTION_MAX_LEVEL = 5;
  private readonly VOICE_PROXIMITY_RANGE = 55;
  private readonly E2EE_MAX_CIPHERTEXT_LENGTH = 4096;
  private readonly MAX_SPEED_UNITS_PER_SEC = 60;
  private readonly TICK_INTERVAL_MS = 100;

  /** socketId → presence */
  private presence = new Map<string, PresenceEntry>();
  /** socketId → last chat timestamp (ms) */
  private lastChatAt = new Map<string, number>();
  /** socketId → last combat:fire timestamp (ms) */
  private lastCombatFireAt = new Map<string, number>();
  /** socketId → last combat:pvp-hit timestamp (ms) */
  private lastCombatPvpAt = new Map<string, number>();
  /** targetPlayerId → last PvP KO timestamp (ms) */
  private lastVictimKoAt = new Map<string, number>();
  /** Zonas con movimiento pendiente de emitir en el siguiente tick */
  private dirtyZones = new Set<string>();
  private worldEventTimer?: ReturnType<typeof setInterval>;
  private worldEventInitialTimer?: ReturnType<typeof setTimeout>;
  private tickTimer?: ReturnType<typeof setInterval>;
  private nativeBroadcaster?: NativeBroadcaster;

  registerNativeBroadcaster(broadcaster: NativeBroadcaster) {
    this.nativeBroadcaster = broadcaster;
  }

  private broadcastRoom(room: string, event: string, data: unknown) {
    this.server?.to(room).emit(event, data);
    this.nativeBroadcaster?.emitToRoom(room, event, data);
  }

  private broadcastAll(event: string, data: unknown) {
    this.server?.emit(event, data);
    this.nativeBroadcaster?.emitAll(event, data);
  }

  private readonly WORLD_EVENTS = [
    {
      type: 'raid',
      title: 'Redada en Malasaña',
      message:
        'La policía peina Malasaña. Evita la zona o prepárate para correr.',
      zone: 'malasana',
      severity: 'high',
    },
    {
      type: 'deal',
      title: 'Negocio en Puerto Banús',
      message:
        'Un contacto ofrece un trato opaco en los yates. Solo para los que se atreven.',
      zone: 'puerto_banus',
      severity: 'medium',
    },
    {
      type: 'festival',
      title: 'Noche en las Ramblas',
      message: 'El turismo desborda Barcelona. Más objetivos… y más testigos.',
      zone: 'barcelona_ramblas',
      severity: 'low',
    },
    {
      type: 'power',
      title: 'Apagón en el Casco Antiguo',
      message:
        'Sevilla a oscuras. Ideal para moverse sin cámaras… si no te pierdes.',
      zone: 'sevilla_casco',
      severity: 'medium',
    },
    {
      type: 'heist',
      title: 'Alarma en Salamanca',
      message:
        'Algo grande se mueve en los áticos de Salamanca. Los clanes ya están al tanto.',
      zone: 'salamanca',
      severity: 'high',
    },
    {
      type: 'market',
      title: 'Boom del mercado gris',
      message:
        'Los precios de vehículos de lujo fluctúan. Quien compre ahora, gana o quema dinero.',
      zone: null,
      severity: 'low',
    },
  ];

  constructor(
    private jwtService: JwtService,
    private configService: ConfigService,
    private prisma: PrismaService,
    @Optional() private readonly antiCheat?: AntiCheatService,
    @Optional()
    private readonly antiPromptInjection?: AntiPromptInjectionService,
    @Optional() private readonly worldService?: WorldService,
  ) {}

  // ─── Connection lifecycle ────────────────────────────────────────────

  async handleConnection(client: AuthenticatedSocket) {
    try {
      const authPayload = client.handshake.auth as
        { token?: unknown } | undefined;
      const authHeader = client.handshake.headers?.authorization;
      const token =
        (typeof authPayload?.token === 'string'
          ? authPayload.token
          : undefined) ||
        (typeof authHeader === 'string'
          ? authHeader.replace('Bearer ', '')
          : undefined);

      if (!token) {
        this.logger.warn(`Client ${client.id} rejected: no token`);
        client.emit('error', { message: 'Authentication required' });
        client.disconnect(true);
        return;
      }

      const secret = this.configService.getOrThrow<string>('JWT_SECRET');
      const payload = this.jwtService.verify<{
        sub: string;
        tokenType?: string;
        tv?: number;
      }>(token, { secret });
      if (payload?.tokenType && payload.tokenType !== 'access') {
        client.emit('error', { message: 'Invalid token type' });
        client.disconnect(true);
        return;
      }
      const userId = payload.sub;

      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        include: { player: true },
      });

      if (!user || user.isBanned) {
        client.emit('error', { message: 'Account banned or not found' });
        client.disconnect(true);
        return;
      }

      if (
        typeof payload.tv === 'number' &&
        typeof user.tokenVersion === 'number' &&
        payload.tv !== user.tokenVersion
      ) {
        client.emit('error', { message: 'Session revoked' });
        client.disconnect(true);
        return;
      }

      if (!user.player) {
        client.emit('error', { message: 'Player not found' });
        client.disconnect(true);
        return;
      }

      client.userId = userId;
      client.playerId = user.player.id;
      client.displayName = user.player.displayName;
      client.locationId = user.player.locationId || 'madrid_centro';

      // Mark online in DB
      await this.prisma.player.update({
        where: { id: user.player.id },
        data: { isOnline: true, lastLogin: new Date() },
      });

      // Join personal room + zone room
      void client.join(`user:${userId}`);
      void client.join(`zone:${client.locationId}`);

      this.presence.set(client.id, {
        userId,
        playerId: user.player.id,
        displayName: user.player.displayName,
        locationId: client.locationId,
        socketId: client.id,
        x: 0,
        y: 0,
        z: 0,
        rotY: 0,
        anim: 'idle',
        hp: 100,
        vehicleId: undefined,
        lastMoveAt: 0,
        level:
          typeof user.player.level === 'number' ? user.player.level : undefined,
      });
      this.dirtyZones.add(client.locationId);

      // Notify zone of arrival
      const joinedPayload = {
        playerId: user.player.id,
        displayName: user.player.displayName,
        locationId: client.locationId,
      };
      const zoneRoom = `zone:${client.locationId}`;
      client.to(zoneRoom).emit('player:joined', joinedPayload);
      this.nativeBroadcaster?.emitToRoom(
        zoneRoom,
        'player:joined',
        joinedPayload,
        client.id,
      );

      // Send current zone presence to the new client
      const zonePlayers = this.getZonePresence(client.locationId);
      client.emit('presence:zone', {
        locationId: client.locationId,
        players: zonePlayers,
      });

      client.emit('world:snapshot', {
        locationId: client.locationId,
        timestamp: Date.now(),
        players: this.getZoneSnapshotPlayers(client.locationId),
      });

      client.emit('connected', {
        playerId: user.player.id,
        displayName: user.player.displayName,
        locationId: client.locationId,
      });

      this.logger.log(
        `${user.player.displayName} connected → zone ${client.locationId}`,
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.warn(`Auth failed for ${client.id}: ${msg}`);
      client.emit('error', { message: 'Invalid token' });
      client.disconnect(true);
    }
  }

  async handleDisconnect(client: AuthenticatedSocket) {
    this.lastChatAt.delete(client.id);
    this.lastCombatFireAt.delete(client.id);
    this.lastCombatPvpAt.delete(client.id);
    const entry = this.presence.get(client.id);
    if (!entry) return;

    this.presence.delete(client.id);

    // Only mark offline if no other sockets for this user
    const stillOnline = [...this.presence.values()].some(
      (p) => p.userId === entry.userId,
    );

    if (!stillOnline) {
      await this.prisma.player
        .update({
          where: { id: entry.playerId },
          data: { isOnline: false },
        })
        .catch(() => undefined);
    }

    const leftPayload = {
      playerId: entry.playerId,
      displayName: entry.displayName,
      locationId: entry.locationId,
    };
    const zoneRoom = `zone:${entry.locationId}`;
    client.to(zoneRoom).emit('player:left', leftPayload);
    this.nativeBroadcaster?.emitToRoom(
      zoneRoom,
      'player:left',
      leftPayload,
      client.id,
    );

    this.logger.log(`${entry.displayName} disconnected`);
  }

  // ─── Zone travel ─────────────────────────────────────────────────────

  @SubscribeMessage('zone:join')
  async handleJoinZone(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() body: JoinZoneDto,
  ) {
    if (!client.userId || !client.playerId)
      return { error: 'Not authenticated' };

    const nextZone = body?.locationId;
    if (!nextZone || !isValidZoneId(nextZone)) {
      return { error: 'Invalid locationId' };
    }

    const prevZone = client.locationId;
    if (prevZone === nextZone) {
      return { ok: true, locationId: nextZone };
    }

    const dbPlayer = this.prisma.player.findUnique
      ? await this.prisma.player.findUnique({
          where: { id: client.playerId },
          select: { locationId: true, jailUntil: true },
        })
      : null;

    if (
      dbPlayer?.jailUntil &&
      new Date(dbPlayer.jailUntil).getTime() > Date.now()
    ) {
      return { error: 'No puedes viajar mientras estás en el calabozo' };
    }

    const authoritativeZone =
      dbPlayer?.locationId || prevZone || 'madrid_centro';
    const prevCity = ZONES_BY_ID[authoritativeZone]?.city;
    const nextCity = ZONES_BY_ID[nextZone]?.city;
    const sameCityMove = Boolean(prevCity && nextCity && prevCity === nextCity);

    // Block free cross-city teleportation over WebSocket unless DB locationId already moved via /world/travel
    if (
      dbPlayer?.locationId &&
      dbPlayer.locationId !== nextZone &&
      !sameCityMove
    ) {
      void this.antiCheat?.recordViolation({
        userId: client.userId,
        playerId: client.playerId,
        rule: 'TELEPORT',
        severity: 'HIGH',
        evidence: {
          channel: 'zone:join',
          from: dbPlayer.locationId,
          attemptedTo: nextZone,
        },
      });
      return { error: 'Intercity travel requires /world/travel' };
    }

    // Leave old zone room
    if (prevZone) {
      void client.leave(`zone:${prevZone}`);
      const prevRoom = `zone:${prevZone}`;
      const leftPayload = {
        playerId: client.playerId,
        displayName: client.displayName,
        locationId: prevZone,
      };
      client.to(prevRoom).emit('player:left', leftPayload);
      this.nativeBroadcaster?.emitToRoom(
        prevRoom,
        'player:left',
        leftPayload,
        client.id,
      );
    }

    // Join new zone
    void client.join(`zone:${nextZone}`);
    client.locationId = nextZone;

    const entry = this.presence.get(client.id);
    if (entry) {
      entry.locationId = nextZone;
      entry.x = 0;
      entry.y = 0;
      entry.z = 0;
      entry.rotY = 0;
      entry.anim = 'idle';
      entry.vehicleId = undefined;
      entry.vehicleClass = undefined;
      entry.isDrifting = undefined;
      entry.lastMoveAt = 0;
    }
    this.dirtyZones.add(nextZone);

    // Persist location only for same-city district switches (intercity already persisted via /world/travel)
    if (!dbPlayer || dbPlayer.locationId !== nextZone) {
      await this.prisma.player.update({
        where: { id: client.playerId },
        data: { locationId: nextZone },
      });
    }

    const nextRoom = `zone:${nextZone}`;
    const joinedPayload = {
      playerId: client.playerId,
      displayName: client.displayName,
      locationId: nextZone,
    };
    client.to(nextRoom).emit('player:joined', joinedPayload);
    this.nativeBroadcaster?.emitToRoom(
      nextRoom,
      'player:joined',
      joinedPayload,
      client.id,
    );

    const zonePlayers = this.getZonePresence(nextZone);
    client.emit('presence:zone', {
      locationId: nextZone,
      players: zonePlayers,
    });

    client.emit('world:snapshot', {
      locationId: nextZone,
      timestamp: Date.now(),
      players: this.getZoneSnapshotPlayers(nextZone),
    });

    // Broadcast world event
    this.broadcastAll('world:event', {
      type: 'travel',
      displayName: client.displayName,
      from: prevZone,
      to: nextZone,
      timestamp: new Date().toISOString(),
    });

    return { ok: true, locationId: nextZone, players: zonePlayers };
  }

  // ─── Chat ────────────────────────────────────────────────────────────

  @SubscribeMessage('chat:zone')
  async handleZoneChat(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() body: ChatMessageDto,
  ) {
    if (!client.userId || !client.displayName) {
      return { error: 'Not authenticated' };
    }

    let message = (body?.message || '').trim().slice(0, 500);
    if (!message) return { error: 'Empty message' };

    if (this.antiPromptInjection) {
      const inspection = this.antiPromptInjection.inspectInput(message, 500);
      if (!inspection.safe) {
        const res = await this.antiCheat?.recordViolation({
          userId: client.userId,
          playerId: client.playerId,
          rule: 'PROMPT_INJECT',
          severity: 'HIGH',
          evidence: { channel: 'chat:zone', rules: inspection.matchedRules },
        });
        if (res?.shouldDisconnect) {
          client.disconnect(true);
        }
        return {
          ok: false,
          error: 'Mensaje bloqueado por el escudo anti-inyección',
          reason: 'security_blocked',
        };
      }
      message = inspection.sanitized;
      if (!message) return { error: 'Empty message' };
    }

    if (this.isChatRateLimited(client.id)) {
      return {
        ok: false,
        error: 'Rate limit exceeded',
        reason: 'rate_limited',
      };
    }

    const locationId = client.locationId || 'madrid_centro';
    const payload = {
      id: `${Date.now()}-${client.id.slice(0, 6)}`,
      playerId: client.playerId,
      displayName: client.displayName,
      message,
      locationId,
      timestamp: new Date().toISOString(),
    };

    this.broadcastRoom(`zone:${locationId}`, 'chat:message', payload);
    return { ok: true, ...payload };
  }

  @SubscribeMessage('chat:global')
  async handleGlobalChat(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() body: ChatMessageDto,
  ) {
    if (!client.userId || !client.displayName) {
      return { error: 'Not authenticated' };
    }

    let message = (body?.message || '').trim().slice(0, 500);
    if (!message) return { error: 'Empty message' };

    if (this.antiPromptInjection) {
      const inspection = this.antiPromptInjection.inspectInput(message, 500);
      if (!inspection.safe) {
        const res = await this.antiCheat?.recordViolation({
          userId: client.userId,
          playerId: client.playerId,
          rule: 'PROMPT_INJECT',
          severity: 'HIGH',
          evidence: { channel: 'chat:global', rules: inspection.matchedRules },
        });
        if (res?.shouldDisconnect) {
          client.disconnect(true);
        }
        return {
          ok: false,
          error: 'Mensaje bloqueado por el escudo anti-inyección',
          reason: 'security_blocked',
        };
      }
      message = inspection.sanitized;
      if (!message) return { error: 'Empty message' };
    }

    if (this.isChatRateLimited(client.id)) {
      return {
        ok: false,
        error: 'Rate limit exceeded',
        reason: 'rate_limited',
      };
    }

    const payload = {
      id: `${Date.now()}-${client.id.slice(0, 6)}`,
      playerId: client.playerId,
      displayName: client.displayName,
      message,
      channel: 'global',
      timestamp: new Date().toISOString(),
    };

    this.broadcastAll('chat:message', payload);
    return { ok: true, ...payload };
  }

  // ─── Zero-Knowledge E2EE Chat Relay ──────────────────────────────────

  @SubscribeMessage('chat:e2ee:register')
  handleE2eeRegister(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() body: RegisterE2eeKeyDto,
  ) {
    if (!client.userId || !client.playerId || !client.displayName) {
      return { ok: false, error: 'Not authenticated' };
    }
    const entry = this.presence.get(client.id);
    if (!entry) {
      return { ok: false, error: 'Presence not found' };
    }

    if (
      !body ||
      !this.isPlainRecord(body.publicKeyJwk) ||
      typeof body.fingerprint !== 'string' ||
      !body.fingerprint.trim() ||
      body.fingerprint.length > 128
    ) {
      return { ok: false, error: 'Invalid E2EE key registration payload' };
    }

    const fingerprint = body.fingerprint.trim();
    entry.e2eePublicKeyJwk = body.publicKeyJwk;
    entry.e2eeFingerprint = fingerprint;

    const zoneRoom = `zone:${entry.locationId}`;
    const peerPayload = {
      playerId: entry.playerId,
      displayName: entry.displayName,
      publicKeyJwk: entry.e2eePublicKeyJwk,
      fingerprint,
    };
    client.to(zoneRoom).emit('chat:e2ee:peer-key', peerPayload);
    this.nativeBroadcaster?.emitToRoom(
      zoneRoom,
      'chat:e2ee:peer-key',
      peerPayload,
      client.id,
    );

    return { ok: true };
  }

  @SubscribeMessage('chat:e2ee:keys')
  handleE2eeKeys(@ConnectedSocket() client: AuthenticatedSocket) {
    if (!client.userId || !client.playerId) {
      return { ok: false, error: 'Not authenticated' };
    }

    const byPlayer = new Map<
      string,
      {
        playerId: string;
        displayName: string;
        locationId: string;
        publicKeyJwk: Record<string, unknown>;
        fingerprint?: string;
      }
    >();
    for (const p of this.presence.values()) {
      if (!p.e2eePublicKeyJwk) continue;
      byPlayer.set(p.playerId, {
        playerId: p.playerId,
        displayName: p.displayName,
        locationId: p.locationId,
        publicKeyJwk: p.e2eePublicKeyJwk,
        fingerprint: p.e2eeFingerprint,
      });
    }

    return { ok: true, keys: [...byPlayer.values()] };
  }

  @SubscribeMessage('chat:dm:encrypted')
  handleEncryptedDm(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() body: EncryptedDmDto,
  ) {
    if (!client.userId || !client.playerId || !client.displayName) {
      return { ok: false, error: 'Not authenticated' };
    }
    const entry = this.presence.get(client.id);
    if (!entry) {
      return { ok: false, error: 'Presence not found' };
    }

    if (
      !body ||
      typeof body.toPlayerId !== 'string' ||
      !body.toPlayerId.trim() ||
      typeof body.iv !== 'string' ||
      !body.iv.trim() ||
      body.iv.length > 128 ||
      typeof body.ciphertext !== 'string' ||
      !body.ciphertext.trim() ||
      !this.isPlainRecord(body.senderPublicKeyJwk) ||
      typeof body.senderFingerprint !== 'string' ||
      !body.senderFingerprint.trim() ||
      body.senderFingerprint.length > 128 ||
      typeof body.algorithm !== 'string' ||
      !body.algorithm.trim() ||
      body.algorithm.length > 64
    ) {
      return { ok: false, error: 'Invalid encrypted DM payload' };
    }

    if (body.ciphertext.length > this.E2EE_MAX_CIPHERTEXT_LENGTH) {
      return { ok: false, error: 'Ciphertext exceeds maximum length' };
    }

    if (this.isChatRateLimited(client.id)) {
      void this.antiCheat?.recordViolation({
        userId: client.userId,
        playerId: client.playerId,
        rule: 'CHAT_FLOOD',
        severity: 'LOW',
        evidence: { channel: 'chat:dm:encrypted' },
      });
      return {
        ok: false,
        error: 'Rate limit exceeded',
        reason: 'rate_limited',
      };
    }

    const targetEntries = [...this.presence.values()].filter(
      (p) => p.playerId === body.toPlayerId,
    );
    if (targetEntries.length === 0) {
      return { ok: false, error: 'Target player not found' };
    }

    const id = `${Date.now()}-${client.id.slice(0, 6)}`;
    const timestamp = new Date().toISOString();
    const relayPayload = {
      id,
      fromPlayerId: client.playerId,
      fromDisplayName: client.displayName,
      toPlayerId: body.toPlayerId,
      iv: body.iv,
      ciphertext: body.ciphertext,
      senderPublicKeyJwk: body.senderPublicKeyJwk,
      senderFingerprint: body.senderFingerprint,
      algorithm: body.algorithm,
      timestamp,
    };

    for (const targetEntry of targetEntries) {
      this.server
        ?.to(targetEntry.socketId)
        .emit('chat:dm:encrypted', relayPayload);
    }

    return { ok: true, id, timestamp };
  }

  // ─── Proximity Voice Signaling & RP Emotes ───────────────────────────

  @SubscribeMessage('voice:signal')
  handleVoiceSignal(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() body: VoiceSignalDto,
  ) {
    if (!client.userId || !client.playerId || !client.displayName) {
      return { ok: false, error: 'Not authenticated' };
    }
    const entry = this.presence.get(client.id);
    if (!entry) {
      return { ok: false, error: 'Presence not found' };
    }

    if (
      !body ||
      typeof body.toPlayerId !== 'string' ||
      !body.toPlayerId.trim() ||
      (body.signalType !== 'offer' &&
        body.signalType !== 'answer' &&
        body.signalType !== 'ice') ||
      !this.isPlainRecord(body.payload)
    ) {
      return { ok: false, error: 'Invalid voice signal payload' };
    }

    if (body.toPlayerId === client.playerId) {
      return { ok: false, error: 'Cannot signal yourself' };
    }

    const targetEntry = [...this.presence.values()].find(
      (p) => p.playerId === body.toPlayerId,
    );
    if (!targetEntry) {
      return { ok: false, error: 'Target player not found' };
    }

    if (targetEntry.locationId !== entry.locationId) {
      return { ok: false, error: 'Target player is in a different zone' };
    }

    const dy =
      Number.isFinite(entry.y) && Number.isFinite(targetEntry.y)
        ? targetEntry.y - entry.y
        : 0;
    const distance = Math.hypot(
      targetEntry.x - entry.x,
      dy,
      targetEntry.z - entry.z,
    );
    if (!Number.isFinite(distance) || distance > this.VOICE_PROXIMITY_RANGE) {
      return { ok: false, reason: 'out_of_range' };
    }

    this.server?.to(targetEntry.socketId).emit('voice:signal', {
      fromPlayerId: entry.playerId,
      fromDisplayName: entry.displayName,
      signalType: body.signalType,
      payload: body.payload,
    });

    return { ok: true };
  }

  @SubscribeMessage('player:emote')
  handlePlayerEmote(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() body: PlayerEmoteDto,
  ) {
    if (!client.userId || !client.playerId || !client.displayName) {
      return { ok: false, error: 'Not authenticated' };
    }
    const entry = this.presence.get(client.id);
    if (!entry) {
      return { ok: false, error: 'Presence not found' };
    }

    if (
      !body ||
      typeof body.emote !== 'string' ||
      !(ALLOWED_EMOTES as readonly string[]).includes(body.emote)
    ) {
      return { ok: false, error: 'Invalid emote' };
    }

    const emote: AllowedEmote = body.emote;
    const locationId = entry.locationId || client.locationId || 'madrid_centro';
    const timestamp = new Date().toISOString();
    const payload = {
      playerId: entry.playerId,
      displayName: entry.displayName,
      emote,
      timestamp,
    };

    this.broadcastRoom(`zone:${locationId}`, 'player:emote', payload);
    return { ok: true, ...payload };
  }

  @SubscribeMessage('player:passive')
  handlePlayerPassive(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() body: PassiveModeDto,
  ) {
    if (!client.userId || !client.playerId) {
      return { ok: false, error: 'Not authenticated' };
    }
    const entry = this.presence.get(client.id);
    if (!entry) {
      return { ok: false, error: 'Presence not found' };
    }
    if (!body || typeof body.isPassive !== 'boolean') {
      return { ok: false, error: 'Invalid passive mode payload' };
    }

    const now = Date.now();
    if (
      entry.lastPassiveToggleAt &&
      now - entry.lastPassiveToggleAt < this.PASSIVE_TOGGLE_COOLDOWN_MS
    ) {
      const retryAfterSec = Math.ceil(
        (this.PASSIVE_TOGGLE_COOLDOWN_MS - (now - entry.lastPassiveToggleAt)) /
          1000,
      );
      return {
        ok: false,
        reason: 'cooldown',
        retryAfterSec,
      };
    }

    entry.isPassive = body.isPassive;
    entry.lastPassiveToggleAt = now;
    this.dirtyZones.add(entry.locationId);

    this.broadcastRoom(`zone:${entry.locationId}`, 'player:passive-updated', {
      playerId: entry.playerId,
      isPassive: entry.isPassive,
    });

    return { ok: true, isPassive: entry.isPassive };
  }

  private isPlainRecord(value: unknown): value is Record<string, unknown> {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  }

  private isChatRateLimited(socketId: string, now = Date.now()): boolean {
    const last = this.lastChatAt.get(socketId) ?? 0;
    if (last > 0 && now - last < this.CHAT_RATE_LIMIT_MS) {
      return true;
    }
    this.lastChatAt.set(socketId, now);
    return false;
  }

  // ─── Presence query ──────────────────────────────────────────────────

  @SubscribeMessage('presence:request')
  handlePresenceRequest(@ConnectedSocket() client: AuthenticatedSocket) {
    const locationId = client.locationId || 'madrid_centro';
    return {
      locationId,
      players: this.getZonePresence(locationId),
      onlineTotal: this.presence.size,
    };
  }

  // ─── Spatial movement (Fase 2) ────────────────────────────────────────

  @SubscribeMessage('player:move')
  handlePlayerMove(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() body: PlayerMoveDto,
  ) {
    if (!client.userId || !client.playerId) {
      return { ok: false, error: 'Not authenticated' };
    }

    const entry = this.presence.get(client.id);
    if (!entry) {
      return { ok: false, error: 'Presence not found' };
    }

    if (
      !body ||
      !Number.isFinite(body.x) ||
      !Number.isFinite(body.y) ||
      !Number.isFinite(body.z) ||
      !Number.isFinite(body.rotY)
    ) {
      return { ok: false, error: 'Invalid coordinates' };
    }

    if (
      this.antiCheat &&
      !this.antiCheat.isWithinWorldBounds(body.x, body.y, body.z)
    ) {
      void this.antiCheat
        .recordViolation({
          userId: client.userId,
          playerId: client.playerId,
          rule: 'OUT_OF_BOUNDS',
          evidence: { x: body.x, y: body.y, z: body.z },
        })
        .then(({ shouldDisconnect }) => {
          if (shouldDisconnect) client.disconnect(true);
        });
      return { ok: false, reason: 'out_of_bounds' };
    }

    const now = Date.now();

    // Rate-limit por socket (< 40ms desde el último move)
    if (
      entry.lastMoveAt > 0 &&
      now - entry.lastMoveAt < this.MOVE_RATE_LIMIT_MS
    ) {
      return { ok: false, reason: 'rate_limited' };
    }

    // Anti-cheat server-authoritative: velocidad máxima 60 unidades/seg (skip delta on first move after spawn/zone join)
    if (entry.lastMoveAt > 0) {
      const dtSeconds = Math.min((now - entry.lastMoveAt) / 1000, 1);
      const distance = Math.hypot(
        body.x - entry.x,
        body.y - entry.y,
        body.z - entry.z,
      );
      const maxAllowedDistance = this.MAX_SPEED_UNITS_PER_SEC * dtSeconds;

      if (distance > maxAllowedDistance) {
        this.logger.warn(
          `Rejected move for ${entry.displayName}: distance=${distance.toFixed(2)} > max=${maxAllowedDistance.toFixed(2)}`,
        );
        void this.antiCheat
          ?.recordViolation({
            userId: client.userId,
            playerId: client.playerId,
            rule: distance > maxAllowedDistance * 4 ? 'TELEPORT' : 'SPEEDHACK',
            evidence: { distance, maxAllowedDistance },
          })
          .then(({ shouldDisconnect }) => {
            if (shouldDisconnect) client.disconnect(true);
          });
        return { ok: false, reason: 'speed_limit_exceeded' };
      }
    }

    entry.x = body.x;
    entry.y = body.y;
    entry.z = body.z;
    entry.rotY = body.rotY;
    entry.anim = body.anim ?? 'idle';
    entry.vehicleId = body.vehicleId;
    entry.vehicleClass = body.vehicleClass;
    entry.isDrifting = body.isDrifting;
    entry.lastMoveAt = now;

    this.dirtyZones.add(entry.locationId);

    return { ok: true };
  }

  // ─── Combat sync ─────────────────────────────────────────────────────

  @SubscribeMessage('combat:fire')
  handleCombatFire(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() body: CombatFireDto,
  ) {
    if (!client.userId || !client.playerId) {
      return { ok: false, error: 'Not authenticated' };
    }

    const entry = this.presence.get(client.id);
    if (!entry) {
      return { ok: false, error: 'Presence not found' };
    }

    if (
      !body ||
      !Number.isFinite(body.x) ||
      !Number.isFinite(body.y) ||
      !Number.isFinite(body.z) ||
      !Number.isFinite(body.dirX) ||
      !Number.isFinite(body.dirZ)
    ) {
      return { ok: false, error: 'Invalid coordinates' };
    }

    const now = Date.now();
    const lastFire = this.lastCombatFireAt.get(client.id) ?? 0;
    if (lastFire > 0 && now - lastFire < this.COMBAT_FIRE_RATE_LIMIT_MS) {
      return { ok: false, reason: 'rate_limited' };
    }
    this.lastCombatFireAt.set(client.id, now);

    const payload = {
      playerId: client.playerId,
      displayName: client.displayName,
      x: body.x,
      y: body.y,
      z: body.z,
      dirX: body.dirX,
      dirZ: body.dirZ,
      weaponType: body.weaponType || 'PISTOL',
      timestamp: new Date().toISOString(),
    };

    this.broadcastRoom(
      `zone:${client.locationId || 'madrid_centro'}`,
      'combat:shot',
      payload,
    );

    return { ok: true, ...payload };
  }

  @SubscribeMessage('combat:pvp-hit')
  async handleCombatPvpHit(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() body: CombatPvpHitDto,
  ) {
    if (!client.userId || !client.playerId) {
      return { ok: false, error: 'Not authenticated' };
    }

    const entry = this.presence.get(client.id);
    if (!entry) {
      return { ok: false, error: 'Presence not found' };
    }

    if (
      !body ||
      typeof body.targetPlayerId !== 'string' ||
      !body.targetPlayerId.trim() ||
      (body.attackType !== 'SHOT' && body.attackType !== 'MELEE')
    ) {
      return { ok: false, error: 'Invalid PvP hit payload' };
    }

    if (body.targetPlayerId === client.playerId) {
      return { ok: false, error: 'Cannot target yourself' };
    }

    const targetEntry = [...this.presence.values()].find(
      (p) => p.playerId === body.targetPlayerId,
    );
    if (!targetEntry) {
      return { ok: false, error: 'Target player not found' };
    }

    if (targetEntry.locationId !== entry.locationId) {
      return { ok: false, error: 'Target player is in a different zone' };
    }

    if (entry.isPassive === true || targetEntry.isPassive === true) {
      return { ok: false, reason: 'passive_mode' };
    }

    const attackerInSafeZone =
      Number.isFinite(entry.x) &&
      Number.isFinite(entry.z) &&
      Math.hypot(entry.x, entry.z) <= this.SAFE_ZONE_RADIUS;
    const targetInSafeZone =
      Number.isFinite(targetEntry.x) &&
      Number.isFinite(targetEntry.z) &&
      Math.hypot(targetEntry.x, targetEntry.z) <= this.SAFE_ZONE_RADIUS;
    if (attackerInSafeZone || targetInSafeZone) {
      return { ok: false, reason: 'safe_zone' };
    }

    if (
      typeof targetEntry.level === 'number' &&
      targetEntry.level <= this.NEWBIE_PROTECTION_MAX_LEVEL
    ) {
      return { ok: false, reason: 'newbie_protection' };
    }

    const hasAttackerCoords =
      Number.isFinite(entry.x) && Number.isFinite(entry.z);
    const hasTargetCoords =
      Number.isFinite(targetEntry.x) && Number.isFinite(targetEntry.z);
    if (hasAttackerCoords && hasTargetCoords) {
      const dy =
        Number.isFinite(entry.y) && Number.isFinite(targetEntry.y)
          ? targetEntry.y - entry.y
          : 0;
      const distance = Math.hypot(
        targetEntry.x - entry.x,
        dy,
        targetEntry.z - entry.z,
      );
      const maxRange = body.attackType === 'MELEE' ? 6.5 : 65;
      if (distance > maxRange) {
        return { ok: false, reason: 'out_of_range' };
      }
    }

    const now = Date.now();
    const lastPvp = this.lastCombatPvpAt.get(client.id) ?? 0;
    if (lastPvp > 0 && now - lastPvp < this.COMBAT_PVP_RATE_LIMIT_MS) {
      return { ok: false, reason: 'rate_limited' };
    }
    this.lastCombatPvpAt.set(client.id, now);

    const damage =
      body.attackType === 'MELEE'
        ? 18 + Math.floor(Math.random() * 11)
        : 24 + Math.floor(Math.random() * 13);

    const currentHp = Number.isFinite(targetEntry.hp) ? targetEntry.hp : 100;
    targetEntry.hp = Math.max(0, currentHp - damage);

    let knockout = false;
    let lootEuros = 0;
    let attackerStats: Record<string, unknown> | undefined;

    if (targetEntry.hp <= 0) {
      knockout = true;
      targetEntry.hp = 100;
      const lastKo = this.lastVictimKoAt.get(targetEntry.playerId) ?? 0;
      const onKoCooldown = lastKo > 0 && now - lastKo < this.PVP_KO_COOLDOWN_MS;
      if (!onKoCooldown && this.worldService) {
        this.lastVictimKoAt.set(targetEntry.playerId, now);
        if (this.lastVictimKoAt.size > 2000) {
          for (const [pid, ts] of this.lastVictimKoAt.entries()) {
            if (now - ts >= this.PVP_KO_COOLDOWN_MS) {
              this.lastVictimKoAt.delete(pid);
            }
          }
        }
        try {
          const koRes = await this.worldService.resolvePvpKnockout(
            entry.userId,
            targetEntry.userId,
          );
          lootEuros = koRes?.lootEuros ?? 0;
          attackerStats = koRes?.attackerStats;
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err);
          this.logger.warn(
            `Error resolving PvP knockout (${entry.userId} -> ${targetEntry.userId}): ${msg}`,
          );
        }
      }
    }

    this.dirtyZones.add(entry.locationId);

    const timestamp = new Date().toISOString();
    const narrative = knockout
      ? `${entry.displayName} deja KO a ${targetEntry.displayName}${lootEuros > 0 ? ` y le roba ${lootEuros}€` : ''}.`
      : `${entry.displayName} golpea a ${targetEntry.displayName} (${body.attackType === 'MELEE' ? 'cuerpo a cuerpo' : body.weaponType || 'PISTOL'}) por ${damage} de daño.`;

    const damagePayload = {
      attackerId: entry.playerId,
      attackerName: entry.displayName,
      targetPlayerId: targetEntry.playerId,
      targetName: targetEntry.displayName,
      attackType: body.attackType,
      damage,
      remainingHp: targetEntry.hp,
      knockout,
      lootEuros,
      narrative,
      x: targetEntry.x,
      z: targetEntry.z,
      timestamp,
    };

    this.broadcastRoom(
      `zone:${entry.locationId}`,
      'combat:damaged',
      damagePayload,
    );

    if (knockout) {
      if (this.prisma?.player?.findUnique) {
        try {
          const victimRecord = await this.prisma.player.findUnique({
            where: { id: targetEntry.playerId },
            select: { wantedLevel: true, heat: true },
          });
          if (
            victimRecord &&
            typeof victimRecord.wantedLevel === 'number' &&
            typeof victimRecord.heat === 'number' &&
            victimRecord.wantedLevel === 0 &&
            victimRecord.heat < 20
          ) {
            void this.antiCheat?.recordViolation({
              userId: entry.userId,
              playerId: entry.playerId,
              rule: 'RDM_ABUSE',
              severity: 'MEDIUM',
              evidence: {
                targetPlayerId: targetEntry.playerId,
                targetWantedLevel: victimRecord.wantedLevel,
                targetHeat: victimRecord.heat,
                locationId: entry.locationId,
              },
            });
            this.emitPursuitEvent(
              entry.locationId,
              {
                type: 'rdm_bounty',
                title: 'Alerta de búsqueda — Agresión a civil',
                message: `${entry.displayName} ha dejado KO a un civil inocente (${targetEntry.displayName}). Recompensa activa para Policía / Guardia Civil.`,
                suspectPlayerId: entry.playerId,
                suspectName: entry.displayName,
                victimPlayerId: targetEntry.playerId,
                victimName: targetEntry.displayName,
                bountyEuros: 500,
                x: targetEntry.x,
                z: targetEntry.z,
              },
              'pursuit:alert',
            );
          }
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err);
          this.logger.warn(`Failed to evaluate RDM status on KO: ${msg}`);
        }
      }

      this.broadcastRoom(`zone:${entry.locationId}`, 'world:event', {
        type: 'pvp_ko',
        title: 'KO en la calle',
        message: narrative,
        zone: entry.locationId,
        attackerId: entry.playerId,
        attackerName: entry.displayName,
        targetPlayerId: targetEntry.playerId,
        targetName: targetEntry.displayName,
        lootEuros,
        severity: 'medium',
        timestamp,
      });
    }

    return {
      ok: true,
      ...damagePayload,
      ...(attackerStats ? { attackerStats } : {}),
    };
  }

  // ─── Helpers (callable from other services) ──────────────────────────

  onModuleInit() {
    // Limpia estados isOnline fantasma tras reinicios abruptos en modo single-node
    const hasRedis = Boolean(
      this.configService?.get?.<string>('REDIS_URL')?.trim() ??
      process.env.REDIS_URL?.trim(),
    );
    if (!hasRedis && this.prisma?.player?.updateMany) {
      void Promise.resolve(
        this.prisma.player.updateMany({
          where: { isOnline: true },
          data: { isOnline: false },
        }),
      ).catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err);
        this.logger.warn(
          `Could not reset stale isOnline flags on boot: ${msg}`,
        );
      });
    }

    // Eventos dinámicos de mundo cada 3 minutos en producción
    this.worldEventTimer = setInterval(
      () => this.broadcastRandomWorldEvent(),
      3 * 60 * 1000,
    );
    // Primer evento dinámico a los 45s tras el arranque
    this.worldEventInitialTimer = setTimeout(
      () => this.broadcastRandomWorldEvent(),
      45_000,
    );
    // Tick loop autoritativo a 10 Hz (~100ms)
    this.tickTimer = setInterval(
      () => this.flushWorldSnapshots(),
      this.TICK_INTERVAL_MS,
    );
    this.logger.log('World events scheduler and 10 Hz tick loop started');
  }

  async onModuleDestroy() {
    if (this.worldEventTimer) {
      clearInterval(this.worldEventTimer);
      this.worldEventTimer = undefined;
    }
    if (this.worldEventInitialTimer) {
      clearTimeout(this.worldEventInitialTimer);
      this.worldEventInitialTimer = undefined;
    }
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = undefined;
    }

    const activePlayerIds = Array.from(
      new Set(Array.from(this.presence.values()).map((p) => p.playerId)),
    );
    if (activePlayerIds.length > 0 && this.prisma?.player?.updateMany) {
      await Promise.resolve(
        this.prisma.player.updateMany({
          where: { id: { in: activePlayerIds } },
          data: { isOnline: false },
        }),
      ).catch(() => undefined);
    }
    this.presence.clear();
    this.lastVictimKoAt.clear();
  }

  flushWorldSnapshots() {
    if (this.dirtyZones.size === 0 || !this.server) return;

    const timestamp = Date.now();
    for (const locationId of this.dirtyZones) {
      const players = this.getZoneSnapshotPlayers(locationId);
      if (players.length === 0) continue;

      this.broadcastRoom(`zone:${locationId}`, 'world:snapshot', {
        locationId,
        timestamp,
        players,
      });
    }
    this.dirtyZones.clear();
  }

  private broadcastRandomWorldEvent() {
    const ev =
      this.WORLD_EVENTS[Math.floor(Math.random() * this.WORLD_EVENTS.length)];
    this.emitWorldEvent({
      type: ev.type,
      title: ev.title,
      message: ev.message,
      zone: ev.zone,
      severity: ev.severity,
    });
    this.logger.log(`World event: ${ev.title}`);
  }

  /** Broadcast a world event to everyone */
  emitWorldEvent(event: { type: string; [key: string]: unknown }) {
    this.broadcastAll('world:event', {
      ...event,
      timestamp: new Date().toISOString(),
    });
  }

  /** Notify a specific user */
  emitToUser(userId: string, event: string, data: unknown) {
    this.broadcastRoom(`user:${userId}`, event, data);
  }

  /** Notify everyone in a zone */
  emitToZone(locationId: string, event: string, data: unknown) {
    this.broadcastRoom(`zone:${locationId}`, event, data);
  }

  /** Notify everyone in a zone about pursuit resolution or alerts */
  emitPursuitEvent(
    locationId: string,
    payload: Record<string, unknown>,
    event: 'pursuit:resolved' | 'pursuit:alert' = 'pursuit:resolved',
  ) {
    if (!this.server) return;
    this.broadcastRoom(`zone:${locationId}`, event, {
      ...payload,
      locationId,
      timestamp: new Date().toISOString(),
    });
  }

  private getUniqueZoneEntries(locationId: string): PresenceEntry[] {
    const byPlayer = new Map<string, PresenceEntry>();
    for (const p of this.presence.values()) {
      if (p.locationId !== locationId) continue;
      const existing = byPlayer.get(p.playerId);
      if (!existing || p.lastMoveAt >= existing.lastMoveAt) {
        byPlayer.set(p.playerId, p);
      }
    }
    return [...byPlayer.values()];
  }

  private getZonePresence(locationId: string) {
    return this.getUniqueZoneEntries(locationId).map(
      ({ playerId, displayName, locationId: loc }) => ({
        playerId,
        displayName,
        locationId: loc,
      }),
    );
  }

  private getZoneSnapshotPlayers(locationId: string) {
    return this.getUniqueZoneEntries(locationId).map(
      ({
        playerId,
        displayName,
        x,
        y,
        z,
        rotY,
        anim,
        hp,
        vehicleId,
        vehicleClass,
        isDrifting,
        isPassive,
      }) => ({
        playerId,
        displayName,
        x,
        y,
        z,
        rotY,
        anim,
        hp,
        vehicleId,
        vehicleClass,
        isDrifting,
        isPassive,
      }),
    );
  }
}
