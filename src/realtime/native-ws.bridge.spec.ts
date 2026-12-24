import {
  NativeWsBridge,
  computeWebSocketAccept,
  decodeWsFrames,
  encodeWsTextFrame,
  isAllowedNativeWsOrigin,
} from './native-ws.bridge';
import type { AuthenticatedSocket, RealtimeGateway } from './realtime.gateway';

function createMaskedClientFrame(text: string, opcode = 0x1): Buffer {
  const payload = Buffer.from(text, 'utf8');
  const mask = Buffer.from([0x12, 0x34, 0x56, 0x78]);
  let header: Buffer;

  if (payload.length < 126) {
    header = Buffer.allocUnsafe(2);
    header[0] = 0x80 | opcode;
    header[1] = 0x80 | payload.length;
  } else {
    header = Buffer.allocUnsafe(4);
    header[0] = 0x80 | opcode;
    header[1] = 0x80 | 126;
    header.writeUInt16BE(payload.length, 2);
  }

  const maskedPayload = Buffer.allocUnsafe(payload.length);
  for (let i = 0; i < payload.length; i++) {
    maskedPayload[i] = payload[i] ^ mask[i & 3];
  }

  return Buffer.concat([header, mask, maskedPayload]);
}

describe('NativeWsBridge & RFC-6455 codec', () => {
  it('computes the standard RFC-6455 Sec-WebSocket-Accept hash', () => {
    expect(computeWebSocketAccept('dGhlIHNhbXBsZSBub25jZQ==')).toBe(
      's3pPLMBiTxaQ9kYGzzhZRbK+xOo=',
    );
  });

  it('decodes masked frames and enforces max payload size', () => {
    const small = createMaskedClientFrame('{"event":"ping"}');
    const extendedText = JSON.stringify({ msg: 'x'.repeat(200) });
    const extended = createMaskedClientFrame(extendedText);

    const combined = Buffer.concat([small, extended]);
    const partial = decodeWsFrames(combined.subarray(0, small.length + 10));
    expect(partial.frames).toHaveLength(1);
    expect(partial.frames[0].payload.toString('utf8')).toBe('{"event":"ping"}');
    expect(partial.remainder.length).toBe(10);

    const full = decodeWsFrames(combined);
    expect(full.protocolError).toBeUndefined();
    expect(full.frames).toHaveLength(2);
    expect(full.frames[1].payload.toString('utf8')).toBe(extendedText);
    expect(full.remainder.length).toBe(0);

    const tooLarge = decodeWsFrames(extended, 64);
    expect(tooLarge.protocolError).toBe('Payload too large');
  });

  it('encodes unmasked server text frames cleanly', () => {
    const frame = encodeWsTextFrame('{"event":"pong"}');
    expect(frame[0]).toBe(0x81);
    expect(frame[1]).toBe(16);
    expect(frame.subarray(2).toString('utf8')).toBe('{"event":"pong"}');
  });

  it('dispatches JSON events and broadcasts to room members', async () => {
    const handleMoveMock = jest.fn().mockReturnValue({ ok: true });
    const registerMock = jest.fn();
    const gatewayMock = {
      registerNativeBroadcaster: registerMock,
      handleConnection: jest.fn(),
      handleDisconnect: jest.fn(),
      handlePlayerMove: handleMoveMock,
      handleJoinZone: jest.fn(),
      handleCombatFire: jest.fn(),
      handleCombatPvpHit: jest.fn(),
      handleZoneChat: jest.fn(),
      handleGlobalChat: jest.fn(),
      handlePresenceRequest: jest.fn(),
    } as unknown as RealtimeGateway;

    const bridge = new NativeWsBridge(gatewayMock);
    expect(registerMock).toHaveBeenCalledTimes(1);

    const writtenA: Buffer[] = [];
    const writtenB: Buffer[] = [];
    const roomsA = new Set<string>(['zone:madrid_centro']);
    const roomsB = new Set<string>(['zone:madrid_centro']);

    const clientA = {
      id: 'ue5-a',
      socket: {
        destroyed: false,
        write: jest.fn((buf: Buffer) => {
          writtenA.push(buf);
          return true;
        }),
      },
      adapter: { id: 'ue5-a' } as AuthenticatedSocket,
      rooms: roomsA,
      buffer: Buffer.alloc(0),
      fragmentChunks: [],
      closed: false,
    };

    const clientB = {
      id: 'ue5-b',
      socket: {
        destroyed: false,
        write: jest.fn((buf: Buffer) => {
          writtenB.push(buf);
          return true;
        }),
      },
      adapter: { id: 'ue5-b' } as AuthenticatedSocket,
      rooms: roomsB,
      buffer: Buffer.alloc(0),
      fragmentChunks: [],
      closed: false,
    };

    (bridge as unknown as { rooms: Map<string, Set<unknown>> }).rooms.set(
      'zone:madrid_centro',
      new Set([clientA, clientB]),
    );

    const movePayload = { x: 10, y: 0, z: 5, rotY: 1.2, anim: 'run' };
    await bridge.handleIncomingText(
      clientA as never,
      JSON.stringify({
        event: 'player:move',
        reqId: 'req-1',
        data: movePayload,
      }),
    );

    expect(handleMoveMock).toHaveBeenCalledWith(clientA.adapter, movePayload);

    const decodedAck = decodeWsFrames(Buffer.concat(writtenA));
    expect(decodedAck.frames).toHaveLength(1);
    const ackRaw = decodedAck.frames[0].payload.toString('utf8');
    expect(JSON.parse(ackRaw)).toEqual({
      event: 'ack',
      data: { reqId: 'req-1', event: 'player:move', data: { ok: true } },
    });

    bridge.emitToRoom(
      'zone:madrid_centro',
      'combat:shot',
      { playerId: 'p-a' },
      'ue5-a',
    );
    expect(writtenA).toHaveLength(1);
    expect(writtenB).toHaveLength(1);
    const decodedShot = decodeWsFrames(writtenB[0]);
    expect(JSON.parse(decodedShot.frames[0].payload.toString('utf8'))).toEqual({
      event: 'combat:shot',
      data: { playerId: 'p-a' },
    });
  });

  it('rejects unmasked client frames when requireMasked is enabled and caps fragmentChunks', () => {
    const unmasked = encodeWsTextFrame('{"event":"ping"}');
    const res = decodeWsFrames(unmasked, 65_536, { requireMasked: true });
    expect(res.protocolError).toBe('Client frames must be masked');

    const gatewayMock = {
      registerNativeBroadcaster: jest.fn(),
      handleConnection: jest.fn(),
      handleDisconnect: jest.fn(),
    } as unknown as RealtimeGateway;
    const bridge = new NativeWsBridge(gatewayMock);

    const endMock = jest.fn();
    const destroyMock = jest.fn();
    const client = {
      id: 'ue5-frag',
      socket: {
        destroyed: false,
        write: jest.fn().mockReturnValue(true),
        end: endMock,
        destroy: destroyMock,
      },
      adapter: { id: 'ue5-frag' } as AuthenticatedSocket,
      rooms: new Set<string>(),
      buffer: Buffer.alloc(0) as Buffer,
      fragmentChunks: new Array(16).fill(Buffer.from('a')),
      authenticated: true,
      closed: false,
    };

    const nonFinFrag = createMaskedClientFrame('part', 0x0);
    nonFinFrag[0] = 0x00; // fin = 0, opcode = 0
    client.buffer = nonFinFrag;
    (bridge as unknown as { drainBuffer: (c: unknown) => void }).drainBuffer(
      client,
    );
    expect(client.closed).toBe(true);
    expect(destroyMock).toHaveBeenCalled();
  });

  it('validates inbound JSON DTOs with plainToInstance + validateSync and checks production WS Origin', async () => {
    expect(
      isAllowedNativeWsOrigin('https://vidaloca.nexusaiholding.com', {
        nodeEnv: 'production',
      }),
    ).toBe(true);
    expect(
      isAllowedNativeWsOrigin('https://vidaloca-preview.vercel.app', {
        nodeEnv: 'production',
      }),
    ).toBe(true);
    expect(isAllowedNativeWsOrigin(undefined, { nodeEnv: 'production' })).toBe(
      true,
    );
    expect(
      isAllowedNativeWsOrigin('https://evil.example.com', {
        nodeEnv: 'production',
      }),
    ).toBe(false);

    const handleMoveMock = jest.fn();
    const gatewayMock = {
      registerNativeBroadcaster: jest.fn(),
      handleConnection: jest.fn(),
      handleDisconnect: jest.fn(),
      handlePlayerMove: handleMoveMock,
    } as unknown as RealtimeGateway;
    const bridge = new NativeWsBridge(gatewayMock);
    const written: Buffer[] = [];
    const client = {
      id: 'ue5-dto',
      socket: {
        destroyed: false,
        write: jest.fn((b: Buffer) => {
          written.push(b);
          return true;
        }),
      },
      adapter: { id: 'ue5-dto' } as AuthenticatedSocket,
      rooms: new Set<string>(),
      buffer: Buffer.alloc(0),
      fragmentChunks: [],
      authenticated: true,
      closed: false,
    };

    await bridge.handleIncomingText(
      client as never,
      JSON.stringify({
        event: 'player:move',
        data: { x: 'not-a-number', y: 0, z: 0, rotY: 0 },
      }),
    );

    expect(handleMoveMock).not.toHaveBeenCalled();
    const decoded = decodeWsFrames(Buffer.concat(written));
    expect(JSON.parse(decoded.frames[0].payload.toString('utf8'))).toEqual(
      expect.objectContaining({ event: 'error' }),
    );
  });

  it('disconnects abusive clients that exceed per-second frame rate limit', () => {
    const gatewayMock = {
      registerNativeBroadcaster: jest.fn(),
      handleConnection: jest.fn(),
      handleDisconnect: jest.fn(),
    } as unknown as RealtimeGateway;
    const bridge = new NativeWsBridge(gatewayMock);
    const destroyMock = jest.fn();
    const client = {
      id: 'ue5-flood',
      socket: {
        destroyed: false,
        write: jest.fn().mockReturnValue(true),
        end: jest.fn(),
        destroy: destroyMock,
      },
      adapter: { id: 'ue5-flood' } as AuthenticatedSocket,
      rooms: new Set<string>(),
      buffer: Buffer.concat(
        Array.from({ length: 65 }, () =>
          createMaskedClientFrame('{"event":"ping"}'),
        ),
      ),
      fragmentChunks: [],
      authenticated: true,
      closed: false,
    };

    (bridge as unknown as { drainBuffer: (c: unknown) => void }).drainBuffer(
      client,
    );
    expect(client.closed).toBe(true);
    expect(destroyMock).toHaveBeenCalled();
  });

  it('masks unexpected internal error details on /ws-native events', async () => {
    const gatewayMock = {
      registerNativeBroadcaster: jest.fn(),
      handleConnection: jest.fn(),
      handleDisconnect: jest.fn(),
      handlePresenceRequest: jest.fn(() => {
        throw new Error('SELECT password FROM users failed');
      }),
    } as unknown as RealtimeGateway;
    const bridge = new NativeWsBridge(gatewayMock);
    const written: Buffer[] = [];
    const client = {
      id: 'ue5-err',
      socket: {
        destroyed: false,
        write: jest.fn((b: Buffer) => {
          written.push(b);
          return true;
        }),
      },
      adapter: { id: 'ue5-err' } as AuthenticatedSocket,
      rooms: new Set<string>(),
      buffer: Buffer.alloc(0),
      fragmentChunks: [],
      authenticated: true,
      closed: false,
    };

    await bridge.handleIncomingText(
      client as never,
      JSON.stringify({ event: 'presence:request' }),
    );
    const decoded = decodeWsFrames(Buffer.concat(written));
    const msg = JSON.parse(decoded.frames[0].payload.toString('utf8'));
    expect(msg).toEqual({
      event: 'error',
      data: { event: 'presence:request', message: 'Internal server error' },
    });
  });
});
