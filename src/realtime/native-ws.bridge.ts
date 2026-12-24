import {
  HttpException,
  Injectable,
  Logger,
  OnModuleDestroy,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { createHash, randomUUID } from 'node:crypto';
import type * as http from 'node:http';
import type { Duplex } from 'node:stream';
import { AuthenticatedSocket, RealtimeGateway } from './realtime.gateway';
import {
  ChatMessageDto,
  CombatFireDto,
  CombatPvpHitDto,
  JoinZoneDto,
  PlayerMoveDto,
} from './dto/realtime.dto';

const WS_MAGIC_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const DEFAULT_MAX_PAYLOAD_BYTES = 65_536;
const MAX_FRAGMENT_CHUNKS = 16;
const WS_RATE_WINDOW_MS = 1000;
const WS_MAX_FRAMES_PER_WINDOW = 60;

export function isAllowedNativeWsOrigin(
  originHeader: string | string[] | undefined,
  env?: {
    nodeEnv?: string;
    frontendUrl?: string;
    allowedOrigins?: string;
  },
): boolean {
  const nodeEnv = env?.nodeEnv ?? process.env.NODE_ENV;
  if (nodeEnv !== 'production') {
    return true;
  }

  const rawOrigin = Array.isArray(originHeader)
    ? originHeader[0]
    : originHeader;
  const origin = typeof rawOrigin === 'string' ? rawOrigin.trim() : '';
  // Native desktop/mobile UE5 clients typically omit the browser Origin header
  if (!origin) {
    return true;
  }

  const allowed = [
    env?.frontendUrl ?? process.env.FRONTEND_URL ?? '',
    env?.allowedOrigins ?? process.env.ALLOWED_ORIGINS ?? '',
    'https://vidaloca.nexusaiholding.com',
    'https://api.vidaloca.nexusaiholding.com',
    'https://vidaloca-mmorpg.vercel.app',
    'http://localhost:3001',
  ]
    .join(',')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  return (
    allowed.includes(origin) ||
    /^https:\/\/vidaloca[a-z0-9-]*\.vercel\.app$/.test(origin) ||
    /^https:\/\/([a-z0-9-]+\.)?nexusaiholding\.com$/.test(origin)
  );
}

export interface DecodedWsFrame {
  fin: boolean;
  opcode: number;
  masked: boolean;
  payload: Buffer;
}

export interface DecodeWsOptions {
  requireMasked?: boolean;
}

export interface DecodeWsResult {
  frames: DecodedWsFrame[];
  remainder: Buffer;
  protocolError?: string;
}

export function computeWebSocketAccept(secWebSocketKey: string): string {
  return createHash('sha1')
    .update(`${secWebSocketKey.trim()}${WS_MAGIC_GUID}`)
    .digest('base64');
}

export function encodeWsFrame(opcode: number, payload: Buffer): Buffer {
  const len = payload.length;
  let header: Buffer;

  if (len < 126) {
    header = Buffer.allocUnsafe(2);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = len;
  } else if (len <= 0xffff) {
    header = Buffer.allocUnsafe(4);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.allocUnsafe(10);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }

  return Buffer.concat([header, payload]);
}

export function encodeWsTextFrame(text: string): Buffer {
  return encodeWsFrame(0x1, Buffer.from(text, 'utf8'));
}

export function decodeWsFrames(
  buffer: Buffer,
  maxPayloadBytes = DEFAULT_MAX_PAYLOAD_BYTES,
  options?: DecodeWsOptions,
): DecodeWsResult {
  const frames: DecodedWsFrame[] = [];
  let offset = 0;

  while (offset + 2 <= buffer.length) {
    const firstByte = buffer[offset];
    const secondByte = buffer[offset + 1];
    const fin = (firstByte & 0x80) !== 0;
    const opcode = firstByte & 0x0f;
    const masked = (secondByte & 0x80) !== 0;
    if (options?.requireMasked && !masked) {
      return {
        frames,
        remainder: Buffer.alloc(0),
        protocolError: 'Client frames must be masked',
      };
    }
    let payloadLen = secondByte & 0x7f;
    let headerLen = 2;

    if (payloadLen === 126) {
      if (offset + 4 > buffer.length) break;
      payloadLen = buffer.readUInt16BE(offset + 2);
      headerLen = 4;
    } else if (payloadLen === 127) {
      if (offset + 10 > buffer.length) break;
      const hi = buffer.readUInt32BE(offset + 2);
      const lo = buffer.readUInt32BE(offset + 6);
      if (hi > 0 || lo > maxPayloadBytes) {
        return {
          frames,
          remainder: Buffer.alloc(0),
          protocolError: 'Payload too large',
        };
      }
      payloadLen = lo;
      headerLen = 10;
    }

    if (payloadLen > maxPayloadBytes) {
      return {
        frames,
        remainder: Buffer.alloc(0),
        protocolError: 'Payload too large',
      };
    }

    const maskLen = masked ? 4 : 0;
    const totalLen = headerLen + maskLen + payloadLen;
    if (offset + totalLen > buffer.length) {
      break;
    }

    const payloadOffset = offset + headerLen + maskLen;
    const rawSlice = buffer.subarray(payloadOffset, payloadOffset + payloadLen);
    let payload: Buffer;

    if (masked) {
      const maskStart = offset + headerLen;
      payload = Buffer.allocUnsafe(payloadLen);
      for (let i = 0; i < payloadLen; i++) {
        payload[i] = rawSlice[i] ^ buffer[maskStart + (i & 3)];
      }
    } else {
      payload = Buffer.from(rawSlice);
    }

    frames.push({ fin, opcode, masked, payload });
    offset += totalLen;
  }

  return {
    frames,
    remainder: buffer.subarray(offset),
  };
}

interface NativeClient {
  id: string;
  socket: Duplex;
  adapter: AuthenticatedSocket;
  rooms: Set<string>;
  buffer: Buffer;
  fragmentChunks: Buffer[];
  authenticated: boolean;
  closed: boolean;
  rateWindowStart?: number;
  rateFrameCount?: number;
}

interface NativeSocketAdapter {
  id: string;
  userId?: string;
  playerId?: string;
  displayName?: string;
  locationId?: string;
  handshake: {
    auth: { token: string };
    headers: Record<string, string | string[] | undefined>;
  };
  join: (room: string) => void;
  leave: (room: string) => void;
  emit: (event: string, data: unknown) => void;
  disconnect: (close?: boolean) => void;
  to: (room: string) => { emit: (event: string, data: unknown) => void };
}

function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

@Injectable()
export class NativeWsBridge implements OnModuleDestroy {
  private readonly logger = new Logger(NativeWsBridge.name);
  private readonly clients = new Map<string, NativeClient>();
  private readonly rooms = new Map<string, Set<NativeClient>>();
  private httpServer?: http.Server;
  private upgradeListener?: (
    req: http.IncomingMessage,
    socket: Duplex,
    head: Buffer,
  ) => void;

  constructor(
    private readonly realtimeGateway: RealtimeGateway,
    @Optional() private readonly configService?: ConfigService,
  ) {
    this.realtimeGateway.registerNativeBroadcaster({
      emitToRoom: (room, event, data, excludeSocketId) =>
        this.emitToRoom(room, event, data, excludeSocketId),
      emitAll: (event, data) => this.emitAll(event, data),
    });
  }

  attach(httpServer: http.Server): void {
    if (this.httpServer === httpServer) {
      return;
    }
    this.detachUpgradeListener();
    this.httpServer = httpServer;
    this.upgradeListener = (req, socket, head) => {
      void this.handleUpgrade(req, socket, head);
    };
    httpServer.on('upgrade', this.upgradeListener);
    this.logger.log('Native RFC-6455 bridge attached on /ws-native');
  }

  onModuleDestroy(): void {
    this.detachUpgradeListener();
    for (const client of [...this.clients.values()]) {
      this.closeClient(client, 1001, 'Server shutting down');
    }
    this.clients.clear();
    this.rooms.clear();
  }

  private detachUpgradeListener(): void {
    if (this.httpServer && this.upgradeListener) {
      this.httpServer.off('upgrade', this.upgradeListener);
    }
    this.httpServer = undefined;
    this.upgradeListener = undefined;
  }

  private async handleUpgrade(
    req: http.IncomingMessage,
    socket: Duplex,
    head: Buffer,
  ): Promise<void> {
    const parsedUrl = new URL(req.url ?? '/', 'http://localhost');
    if (parsedUrl.pathname !== '/ws-native') {
      return;
    }

    const originAllowed = isAllowedNativeWsOrigin(req.headers.origin, {
      nodeEnv: this.configService?.get<string>('NODE_ENV'),
      frontendUrl: this.configService?.get<string>('FRONTEND_URL'),
      allowedOrigins: this.configService?.get<string>('ALLOWED_ORIGINS'),
    });
    if (!originAllowed) {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    const upgradeHeader = req.headers.upgrade?.toLowerCase();
    const rawKeyHeader = (req.headers as Record<string, unknown>)[
      'sec-websocket-key'
    ];
    let secKey = '';
    if (typeof rawKeyHeader === 'string') {
      secKey = rawKeyHeader;
    } else if (Array.isArray(rawKeyHeader)) {
      const firstKey: unknown = rawKeyHeader[0];
      if (typeof firstKey === 'string') {
        secKey = firstKey;
      }
    }

    if (upgradeHeader !== 'websocket' || !secKey.trim()) {
      socket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    const accept = computeWebSocketAccept(secKey);
    socket.write(
      [
        'HTTP/1.1 101 Switching Protocols',
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Accept: ${accept}`,
        '',
        '',
      ].join('\r\n'),
    );

    const authHeader = req.headers.authorization;
    const bearer =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : '';
    const token = bearer || parsedUrl.searchParams.get('token')?.trim() || '';

    const clientId = `ue5-${randomUUID()}`;
    const rooms = new Set<string>();

    const clientRef: { current?: NativeClient } = {};
    const adapterImpl: NativeSocketAdapter = {
      id: clientId,
      handshake: {
        auth: { token },
        headers: req.headers,
      },
      join: (room: string) => {
        if (!clientRef.current || clientRef.current.closed) return;
        rooms.add(room);
        let members = this.rooms.get(room);
        if (!members) {
          members = new Set();
          this.rooms.set(room, members);
        }
        members.add(clientRef.current);
      },
      leave: (room: string) => {
        if (!clientRef.current) return;
        rooms.delete(room);
        const members = this.rooms.get(room);
        if (members) {
          members.delete(clientRef.current);
          if (members.size === 0) {
            this.rooms.delete(room);
          }
        }
      },
      emit: (event: string, data: unknown) => {
        if (clientRef.current) {
          this.sendJson(clientRef.current, event, data);
        }
      },
      disconnect: () => {
        if (clientRef.current) {
          this.closeClient(clientRef.current, 1000, 'Disconnected');
        }
      },
      to: (room: string) => ({
        emit: (event: string, data: unknown) => {
          this.emitToRoom(room, event, data, clientId);
        },
      }),
    };

    const client: NativeClient = {
      id: clientId,
      socket,
      adapter: adapterImpl as unknown as AuthenticatedSocket,
      rooms,
      buffer: head.length > 0 ? Buffer.from(head) : Buffer.alloc(0),
      fragmentChunks: [],
      authenticated: false,
      closed: false,
    };
    clientRef.current = client;

    this.clients.set(clientId, client);

    socket.on('data', (chunk: Buffer) => {
      this.onSocketData(client, chunk);
    });
    socket.on('close', () => {
      this.cleanupClient(client);
    });
    socket.on('error', () => {
      this.cleanupClient(client);
    });

    await this.realtimeGateway.handleConnection(client.adapter);
    if (client.closed || !client.adapter.userId) {
      if (!client.closed) {
        this.closeClient(client, 1008, 'Authentication required');
      }
      return;
    }

    client.authenticated = true;
    if (client.buffer.length > 0) {
      this.drainBuffer(client);
    }
  }

  private onSocketData(client: NativeClient, chunk: Buffer): void {
    if (client.closed) return;
    if (
      !client.authenticated &&
      client.buffer.length + chunk.length > DEFAULT_MAX_PAYLOAD_BYTES * 2
    ) {
      this.closeClient(client, 1009, 'Pre-auth buffer limit exceeded');
      return;
    }
    client.buffer =
      client.buffer.length > 0 ? Buffer.concat([client.buffer, chunk]) : chunk;
    if (client.authenticated) {
      this.drainBuffer(client);
    }
  }

  private drainBuffer(client: NativeClient): void {
    const decoded = decodeWsFrames(client.buffer, DEFAULT_MAX_PAYLOAD_BYTES, {
      requireMasked: true,
    });
    client.buffer = decoded.remainder;

    if (decoded.protocolError) {
      const code =
        decoded.protocolError === 'Client frames must be masked' ? 1002 : 1009;
      this.closeClient(client, code, decoded.protocolError);
      return;
    }

    for (const frame of decoded.frames) {
      if (client.closed) return;

      const now = Date.now();
      if (
        !client.rateWindowStart ||
        now - client.rateWindowStart >= WS_RATE_WINDOW_MS
      ) {
        client.rateWindowStart = now;
        client.rateFrameCount = 0;
      }
      client.rateFrameCount = (client.rateFrameCount ?? 0) + 1;
      if (client.rateFrameCount > WS_MAX_FRAMES_PER_WINDOW) {
        this.logger.warn(
          `Native WS client ${client.id} exceeded frame rate limit (${WS_MAX_FRAMES_PER_WINDOW}/s)`,
        );
        this.closeClient(client, 1008, 'Rate limit exceeded');
        return;
      }

      if (frame.opcode === 0x8) {
        this.closeClient(client, 1000, 'Client closed');
        return;
      }

      if (frame.opcode === 0x9) {
        this.writeFrame(client, 0x0a, frame.payload);
        continue;
      }

      if (frame.opcode === 0x0a) {
        continue;
      }

      if (
        frame.opcode === 0x1 ||
        frame.opcode === 0x2 ||
        frame.opcode === 0x0
      ) {
        if (!frame.fin) {
          if (client.fragmentChunks.length >= MAX_FRAGMENT_CHUNKS) {
            this.closeClient(client, 1009, 'Too many frame fragments');
            return;
          }
          client.fragmentChunks.push(frame.payload);
          const total = client.fragmentChunks.reduce(
            (acc, part) => acc + part.length,
            0,
          );
          if (total > DEFAULT_MAX_PAYLOAD_BYTES) {
            this.closeClient(client, 1009, 'Fragmented message too large');
            return;
          }
          continue;
        }

        const payload =
          client.fragmentChunks.length > 0
            ? Buffer.concat([...client.fragmentChunks, frame.payload])
            : frame.payload;
        client.fragmentChunks = [];

        void this.handleIncomingText(client, payload.toString('utf8'));
      }
    }
  }

  private validateDto<T extends object>(
    cls: new () => T,
    raw: Record<string, unknown>,
  ): { dto?: T; error?: string } {
    const instance = plainToInstance(cls, raw);
    const errors = validateSync(instance, {
      whitelist: true,
      forbidNonWhitelisted: false,
      skipMissingProperties: false,
    });
    if (errors.length > 0) {
      const messages = errors
        .flatMap((err) => Object.values(err.constraints ?? {}))
        .join('; ');
      return { error: messages || 'Invalid payload' };
    }
    return { dto: { ...instance } };
  }

  async handleIncomingText(
    client: NativeClient,
    rawText: string,
  ): Promise<void> {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      this.sendJson(client, 'error', { message: 'Invalid JSON frame' });
      return;
    }

    if (!isRecord(parsed) || typeof parsed.event !== 'string') {
      this.sendJson(client, 'error', { message: 'Missing event name' });
      return;
    }

    const event = parsed.event;
    const data = isRecord(parsed.data) ? parsed.data : {};
    const reqId =
      typeof parsed.reqId === 'string' || typeof parsed.reqId === 'number'
        ? parsed.reqId
        : undefined;

    let result: unknown;
    try {
      switch (event) {
        case 'ping':
          this.sendJson(client, 'pong', { timestamp: Date.now() });
          return;
        case 'player:move': {
          const check = this.validateDto(PlayerMoveDto, data);
          if (check.error || !check.dto) {
            this.sendJson(client, 'error', { event, message: check.error });
            return;
          }
          result = this.realtimeGateway.handlePlayerMove(
            client.adapter,
            check.dto,
          );
          break;
        }
        case 'zone:join': {
          const check = this.validateDto(JoinZoneDto, data);
          if (check.error || !check.dto) {
            this.sendJson(client, 'error', { event, message: check.error });
            return;
          }
          result = await this.realtimeGateway.handleJoinZone(
            client.adapter,
            check.dto,
          );
          break;
        }
        case 'combat:fire': {
          const check = this.validateDto(CombatFireDto, data);
          if (check.error || !check.dto) {
            this.sendJson(client, 'error', { event, message: check.error });
            return;
          }
          result = this.realtimeGateway.handleCombatFire(
            client.adapter,
            check.dto,
          );
          break;
        }
        case 'combat:pvp-hit': {
          const check = this.validateDto(CombatPvpHitDto, data);
          if (check.error || !check.dto) {
            this.sendJson(client, 'error', { event, message: check.error });
            return;
          }
          result = await this.realtimeGateway.handleCombatPvpHit(
            client.adapter,
            check.dto,
          );
          break;
        }
        case 'chat:zone': {
          const check = this.validateDto(ChatMessageDto, data);
          if (check.error || !check.dto) {
            this.sendJson(client, 'error', { event, message: check.error });
            return;
          }
          result = await this.realtimeGateway.handleZoneChat(
            client.adapter,
            check.dto,
          );
          break;
        }
        case 'chat:global': {
          const check = this.validateDto(ChatMessageDto, data);
          if (check.error || !check.dto) {
            this.sendJson(client, 'error', { event, message: check.error });
            return;
          }
          result = await this.realtimeGateway.handleGlobalChat(
            client.adapter,
            check.dto,
          );
          break;
        }
        case 'presence:request':
          result = this.realtimeGateway.handlePresenceRequest(client.adapter);
          break;
        default:
          this.sendJson(client, 'error', {
            message: `Unsupported event: ${event.slice(0, 64)}`,
          });
          return;
      }
    } catch (err: unknown) {
      if (err instanceof HttpException) {
        this.sendJson(client, 'error', { event, message: err.message });
      } else {
        this.logger.warn(
          `Unhandled error on /ws-native event=${event.slice(0, 64)}: ${err instanceof Error ? err.message : String(err)}`,
        );
        this.sendJson(client, 'error', {
          event,
          message: 'Internal server error',
        });
      }
      return;
    }

    if (reqId !== undefined) {
      this.sendJson(client, 'ack', { reqId, event, data: result });
    }
  }

  emitToRoom(
    room: string,
    event: string,
    data: unknown,
    excludeSocketId?: string,
  ): void {
    const members = this.rooms.get(room);
    if (!members || members.size === 0) return;

    const frame = encodeWsTextFrame(JSON.stringify({ event, data }));
    for (const client of members) {
      if (excludeSocketId && client.id === excludeSocketId) continue;
      this.writeRawFrame(client, frame);
    }
  }

  emitAll(event: string, data: unknown): void {
    if (this.clients.size === 0) return;
    const frame = encodeWsTextFrame(JSON.stringify({ event, data }));
    for (const client of this.clients.values()) {
      this.writeRawFrame(client, frame);
    }
  }

  private sendJson(client: NativeClient, event: string, data: unknown): void {
    if (client.closed) return;
    this.writeRawFrame(
      client,
      encodeWsTextFrame(JSON.stringify({ event, data })),
    );
  }

  private writeFrame(
    client: NativeClient,
    opcode: number,
    payload: Buffer,
  ): void {
    this.writeRawFrame(client, encodeWsFrame(opcode, payload));
  }

  private writeRawFrame(client: NativeClient, frame: Buffer): void {
    if (client.closed || client.socket.destroyed) return;
    try {
      client.socket.write(frame);
    } catch {
      this.cleanupClient(client);
    }
  }

  private closeClient(
    client: NativeClient,
    code: number,
    reason: string,
  ): void {
    if (!client.closed) {
      const reasonBuf = Buffer.from(reason.slice(0, 100), 'utf8');
      const payload = Buffer.allocUnsafe(2 + reasonBuf.length);
      payload.writeUInt16BE(code, 0);
      reasonBuf.copy(payload, 2);
      this.writeRawFrame(client, encodeWsFrame(0x8, payload));
    }
    this.cleanupClient(client);
    if (!client.socket.destroyed) {
      client.socket.end();
      client.socket.destroy();
    }
  }

  private cleanupClient(client: NativeClient): void {
    if (client.closed) return;
    client.closed = true;

    this.clients.delete(client.id);
    for (const room of client.rooms) {
      const members = this.rooms.get(room);
      if (members) {
        members.delete(client);
        if (members.size === 0) {
          this.rooms.delete(room);
        }
      }
    }
    client.rooms.clear();

    void this.realtimeGateway.handleDisconnect(client.adapter);
  }
}
