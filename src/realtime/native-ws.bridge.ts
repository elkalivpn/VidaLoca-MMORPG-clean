import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import type * as http from 'node:http';
import type { Duplex } from 'node:stream';
import { AuthenticatedSocket, RealtimeGateway } from './realtime.gateway';
import type {
  ChatMessageDto,
  CombatFireDto,
  CombatPvpHitDto,
  JoinZoneDto,
  PlayerMoveDto,
} from './dto/realtime.dto';

const WS_MAGIC_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const DEFAULT_MAX_PAYLOAD_BYTES = 65_536;

export interface DecodedWsFrame {
  fin: boolean;
  opcode: number;
  payload: Buffer;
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
): DecodeWsResult {
  const frames: DecodedWsFrame[] = [];
  let offset = 0;

  while (offset + 2 <= buffer.length) {
    const firstByte = buffer[offset];
    const secondByte = buffer[offset + 1];
    const fin = (firstByte & 0x80) !== 0;
    const opcode = firstByte & 0x0f;
    const masked = (secondByte & 0x80) !== 0;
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

    frames.push({ fin, opcode, payload });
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
  closed: boolean;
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

  constructor(private readonly realtimeGateway: RealtimeGateway) {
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
      this.handleUpgrade(req, socket, head);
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

  private handleUpgrade(
    req: http.IncomingMessage,
    socket: Duplex,
    head: Buffer,
  ): void {
    const parsedUrl = new URL(req.url ?? '/', 'http://localhost');
    if (parsedUrl.pathname !== '/ws-native') {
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

    if (client.buffer.length > 0) {
      this.drainBuffer(client);
    }

    void this.realtimeGateway.handleConnection(client.adapter);
  }

  private onSocketData(client: NativeClient, chunk: Buffer): void {
    if (client.closed) return;
    client.buffer =
      client.buffer.length > 0 ? Buffer.concat([client.buffer, chunk]) : chunk;
    this.drainBuffer(client);
  }

  private drainBuffer(client: NativeClient): void {
    const decoded = decodeWsFrames(client.buffer);
    client.buffer = decoded.remainder;

    if (decoded.protocolError) {
      this.closeClient(client, 1009, decoded.protocolError);
      return;
    }

    for (const frame of decoded.frames) {
      if (client.closed) return;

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
        case 'player:move':
          result = this.realtimeGateway.handlePlayerMove(
            client.adapter,
            data as unknown as PlayerMoveDto,
          );
          break;
        case 'zone:join':
          result = await this.realtimeGateway.handleJoinZone(
            client.adapter,
            data as unknown as JoinZoneDto,
          );
          break;
        case 'combat:fire':
          result = this.realtimeGateway.handleCombatFire(
            client.adapter,
            data as unknown as CombatFireDto,
          );
          break;
        case 'combat:pvp-hit':
          result = await this.realtimeGateway.handleCombatPvpHit(
            client.adapter,
            data as unknown as CombatPvpHitDto,
          );
          break;
        case 'chat:zone':
          result = await this.realtimeGateway.handleZoneChat(
            client.adapter,
            data as unknown as ChatMessageDto,
          );
          break;
        case 'chat:global':
          result = await this.realtimeGateway.handleGlobalChat(
            client.adapter,
            data as unknown as ChatMessageDto,
          );
          break;
        case 'presence:request':
          result = this.realtimeGateway.handlePresenceRequest(client.adapter);
          break;
        default:
          this.sendJson(client, 'error', {
            message: `Unsupported event: ${event}`,
          });
          return;
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Internal error';
      this.sendJson(client, 'error', { event, message: msg });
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
