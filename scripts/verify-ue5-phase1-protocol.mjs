#!/usr/bin/env node
/**
 * Live End-to-End Protocol Verifier for VidaLoca UE 5.5 Phase 1 (Madrid Centro)
 * Zero external npm dependencies (uses Node built-in http/https/net/tls/crypto/fetch).
 */

import crypto from 'node:crypto';
import http from 'node:http';
import tls from 'node:tls';

const BASE_URL = (
  process.env.BASE_URL ||
  'https://vidaloca-mmorpg-clean-production.up.railway.app'
).replace(/\/+$/, '');
const API_BASE = `${BASE_URL}/api`;
const TIMEOUT_MS = Number(process.env.PROTOCOL_TIMEOUT_MS || 12000);

function unwrapEnvelope(payload) {
  if (
    payload &&
    typeof payload === 'object' &&
    'success' in payload &&
    'data' in payload
  ) {
    return payload.data;
  }
  return payload;
}

async function apiRequest(path, { method = 'GET', token, body } = {}) {
  const headers = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  const text = await res.text();
  let parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(
      `Invalid JSON on ${method} ${path} (HTTP ${res.status}): ${text.slice(0, 200)}`,
    );
  }

  if (!res.ok || parsed?.success === false) {
    throw new Error(
      `${method} ${path} failed (HTTP ${res.status}): ${parsed?.message || text.slice(0, 200)}`,
    );
  }

  return {
    status: res.status,
    raw: parsed,
    data: unwrapEnvelope(parsed),
  };
}

class NativeWsClient {
  constructor(urlString, label) {
    this.url = new URL(urlString);
    this.label = label;
    this.socket = null;
    this.buffer = Buffer.alloc(0);
    this.fragmentChunks = [];
    this.events = [];
    this.waiters = [];
    this.closed = false;
  }

  connect() {
    return new Promise((resolve, reject) => {
      const isSecure = this.url.protocol === 'wss:';
      const port = Number(this.url.port || (isSecure ? 443 : 80));
      const host = this.url.hostname;
      const pathWithQuery = `${this.url.pathname}${this.url.search}`;
      const secKey = crypto.randomBytes(16).toString('base64');
      const expectedAccept = crypto
        .createHash('sha1')
        .update(`${secKey}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
        .digest('base64');

      const timer = setTimeout(() => {
        reject(new Error(`[${this.label}] WebSocket connect timeout`));
      }, TIMEOUT_MS);

      const onConnected = () => {
        const hostHeader =
          (isSecure && port === 443) || (!isSecure && port === 80)
            ? host
            : `${host}:${port}`;
        const reqLines = [
          `GET ${pathWithQuery} HTTP/1.1`,
          `Host: ${hostHeader}`,
          'Upgrade: websocket',
          'Connection: Upgrade',
          `Sec-WebSocket-Key: ${secKey}`,
          'Sec-WebSocket-Version: 13',
          '',
          '',
        ].join('\r\n');
        this.socket.write(reqLines);
      };

      this.socket = isSecure
        ? tls.connect(
            { host, port, servername: host },
            onConnected,
          )
        : http.request({ host, port, path: pathWithQuery }).socket;

      let upgraded = false;
      const onData = (chunk) => {
        if (!upgraded) {
          this.buffer = Buffer.concat([this.buffer, chunk]);
          const headerEnd = this.buffer.indexOf('\r\n\r\n');
          if (headerEnd === -1) return;

          const headerStr = this.buffer.subarray(0, headerEnd).toString('utf8');
          const rest = this.buffer.subarray(headerEnd + 4);
          this.buffer = Buffer.from(rest);

          if (!headerStr.includes('101')) {
            clearTimeout(timer);
            reject(
              new Error(
                `[${this.label}] Upgrade rejected:\n${headerStr}`,
              ),
            );
            return;
          }

          const acceptMatch = headerStr.match(/sec-websocket-accept:\s*([^\r\n]+)/i);
          if (!acceptMatch || acceptMatch[1].trim() !== expectedAccept) {
            clearTimeout(timer);
            reject(new Error(`[${this.label}] Invalid Sec-WebSocket-Accept`));
            return;
          }

          upgraded = true;
          clearTimeout(timer);
          if (this.buffer.length > 0) {
            this.parseFrames();
          }
          resolve();
          return;
        }

        this.buffer = Buffer.concat([this.buffer, chunk]);
        this.parseFrames();
      };

      this.socket.on('data', onData);
      this.socket.on('error', (err) => {
        clearTimeout(timer);
        if (!upgraded) reject(err);
      });
      this.socket.on('close', () => {
        this.closed = true;
      });
    });
  }

  sendFrame(opcode, payloadBuffer) {
    if (!this.socket || this.closed) return;
    const len = payloadBuffer.length;
    const mask = crypto.randomBytes(4);
    let header;
    if (len < 126) {
      header = Buffer.alloc(2);
      header[0] = 0x80 | opcode;
      header[1] = 0x80 | len;
    } else if (len < 65536) {
      header = Buffer.alloc(4);
      header[0] = 0x80 | opcode;
      header[1] = 0x80 | 126;
      header.writeUInt16BE(len, 2);
    } else {
      throw new Error('Frame exceeds 65535 bytes');
    }

    const masked = Buffer.alloc(len);
    for (let i = 0; i < len; i += 1) {
      masked[i] = payloadBuffer[i] ^ mask[i % 4];
    }

    this.socket.write(Buffer.concat([header, mask, masked]));
  }

  sendEvent(event, data = {}, reqId) {
    const envelope = { event, data };
    if (reqId) envelope.reqId = reqId;
    this.sendFrame(0x1, Buffer.from(JSON.stringify(envelope), 'utf8'));
  }

  parseFrames() {
    while (this.buffer.length >= 2) {
      const b0 = this.buffer[0];
      const b1 = this.buffer[1];
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let payloadLen = b1 & 0x7f;
      let offset = 2;

      if (payloadLen === 126) {
        if (this.buffer.length < 4) return;
        payloadLen = this.buffer.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (this.buffer.length < 10) return;
        payloadLen = Number(this.buffer.readBigUInt64BE(2));
        offset = 10;
      }

      const maskBytes = masked ? 4 : 0;
      if (this.buffer.length < offset + maskBytes + payloadLen) return;

      let payload = this.buffer.subarray(
        offset + maskBytes,
        offset + maskBytes + payloadLen,
      );
      if (masked) {
        const mask = this.buffer.subarray(offset, offset + 4);
        const unmasked = Buffer.alloc(payloadLen);
        for (let i = 0; i < payloadLen; i += 1) {
          unmasked[i] = payload[i] ^ mask[i % 4];
        }
        payload = unmasked;
      }
      this.buffer = this.buffer.subarray(offset + maskBytes + payloadLen);

      if (opcode === 0x8) {
        this.close();
        return;
      }
      if (opcode === 0x9) {
        this.sendFrame(0xa, payload);
        continue;
      }
      if (opcode === 0xa) continue;

      if (opcode === 0x1 || opcode === 0x0) {
        this.fragmentChunks.push(payload);
        if (!fin) continue;
        const text = Buffer.concat(this.fragmentChunks).toString('utf8');
        this.fragmentChunks = [];
        try {
          const msg = JSON.parse(text);
          this.events.push(msg);
          this.flushWaiters();
        } catch {
          // Ignore malformed non-JSON messages
        }
      }
    }
  }

  flushWaiters() {
    for (let i = this.waiters.length - 1; i >= 0; i -= 1) {
      const waiter = this.waiters[i];
      const match = this.events.find(waiter.predicate);
      if (match) {
        clearTimeout(waiter.timer);
        this.waiters.splice(i, 1);
        waiter.resolve(match);
      }
    }
  }

  waitForEvent(eventName, predicate = () => true, timeoutMs = TIMEOUT_MS) {
    const wrapped = (msg) => msg?.event === eventName && predicate(msg);
    const existing = this.events.find(wrapped);
    if (existing) {
      return Promise.resolve(existing);
    }

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = this.waiters.findIndex((w) => w.timer === timer);
        if (idx >= 0) this.waiters.splice(idx, 1);
        reject(
          new Error(
            `[${this.label}] Timed out waiting for WS event "${eventName}". Received: ${this.events.map((e) => e.event).join(', ')}`,
          ),
        );
      }, timeoutMs);

      this.waiters.push({ predicate: wrapped, resolve, reject, timer });
    });
  }

  close() {
    this.closed = true;
    if (this.socket && !this.socket.destroyed) {
      this.socket.end();
      this.socket.destroy();
    }
  }
}

async function run() {
  const report = {
    baseUrl: BASE_URL,
    checks: [],
  };
  const pass = (name, detail) => {
    report.checks.push({ name, status: 'PASS', detail });
  };

  let wsA;
  let wsB;

  try {
    // 1. Client Manifest + Vertical Slice POIs
    const manifestRes = await apiRequest('/client/manifest');
    const manifest = manifestRes.data;
    if (
      manifest?.engine !== 'Unreal Engine 5.5' ||
      manifest?.verticalSlice?.zoneId !== 'madrid_centro' ||
      !Array.isArray(manifest?.verticalSlice?.pois) ||
      manifest.verticalSlice.pois.length !== 4
    ) {
      throw new Error(
        `Unexpected manifest payload: ${JSON.stringify(manifest)}`,
      );
    }
    pass(
      'GET /api/client/manifest',
      `engine=${manifest.engine}, pois=${manifest.verticalSlice.pois.map((p) => p.id).join(',')}`,
    );

    // 2. Dual Guest Auth (simulating 2 concurrent UE 5.5 clients)
    const suffix = crypto.randomBytes(3).toString('hex');
    const guestARes = await apiRequest('/auth/guest', {
      method: 'POST',
      body: { displayName: `UE5_Alpha_${suffix}` },
    });
    const guestBRes = await apiRequest('/auth/guest', {
      method: 'POST',
      body: { displayName: `UE5_Beta_${suffix}` },
    });

    const tokenA = guestARes.data?.accessToken;
    const tokenB = guestBRes.data?.accessToken;
    const playerAId = guestARes.data?.user?.player?.id;
    const playerBId = guestBRes.data?.user?.player?.id;
    if (!tokenA || !tokenB || !playerAId || !playerBId) {
      throw new Error('Failed to create both guest sessions with player IDs');
    }
    pass('POST /api/auth/guest (x2)', `A=${playerAId}, B=${playerBId}`);

    // 3. Profile & District State
    const meRes = await apiRequest('/players/me', { token: tokenA });
    const streetRes = await apiRequest('/world/street', { token: tokenA });
    const streetLoc =
      streetRes.data?.zone?.locationId || streetRes.data?.locationId;
    if (!meRes.data?.id || !streetLoc) {
      throw new Error(
        `Profile or street state incomplete: me=${Boolean(meRes.data?.id)}, street=${JSON.stringify(streetRes.data).slice(0, 200)}`,
      );
    }
    pass(
      'GET /api/players/me & /api/world/street',
      `location=${streetLoc}, euros=${meRes.data.euros}`,
    );

    // 4. Dual Native WebSocket (/ws-native)
    const wsBase = manifest.wsNativeUrl || BASE_URL.replace(/^http/, 'ws') + '/ws-native';
    wsA = new NativeWsClient(`${wsBase}?token=${encodeURIComponent(tokenA)}`, 'ClientA');
    wsB = new NativeWsClient(`${wsBase}?token=${encodeURIComponent(tokenB)}`, 'ClientB');

    await Promise.all([wsA.connect(), wsB.connect()]);
    const [connA, connB] = await Promise.all([
      wsA.waitForEvent('connected'),
      wsB.waitForEvent('connected'),
    ]);
    pass(
      'WSS /ws-native dual connect',
      `A=${connA.data?.locationId}, B=${connB.data?.locationId}`,
    );

    // 5. Ping/Pong heartbeat
    wsA.sendEvent('ping', {}, 'hb-1');
    const pong = await wsA.waitForEvent('pong');
    pass('WS ping/pong', `timestamp=${pong.data?.timestamp}`);

    // 6. Player move & 10 Hz world:snapshot sync
    wsA.sendEvent('player:move', {
      x: 12.5,
      y: 0,
      z: -8.2,
      rotY: 1.57,
      anim: 'run',
      vehicleId: 'veh-sports-01',
      vehicleClass: 'SPORTS',
      isDrifting: true,
    });
    const snapshot = await wsB.waitForEvent('world:snapshot', (msg) =>
      Array.isArray(msg?.data?.players) &&
      msg.data.players.some((p) => p.playerId === playerAId),
    );
    const syncedA = snapshot.data.players.find((p) => p.playerId === playerAId);
    pass(
      'WS player:move -> world:snapshot',
      `pos=(${syncedA.x},${syncedA.z}), vehicleClass=${syncedA.vehicleClass}, isDrifting=${syncedA.isDrifting}`,
    );

    // 7. Combat shot broadcast
    wsA.sendEvent('combat:fire', {
      x: 12.5,
      y: 1.4,
      z: -8.2,
      dirX: 0.9,
      dirZ: 0.4,
      weaponType: 'PISTOL',
    });
    const shotMsg = await wsB.waitForEvent(
      'combat:shot',
      (msg) => msg?.data?.playerId === playerAId,
    );
    pass('WS combat:fire -> combat:shot', `weapon=${shotMsg.data?.weaponType}`);

    // 8. Zone chat broadcast
    const chatProbe = `GranVia_HD_${suffix}`;
    wsA.sendEvent('chat:zone', { message: chatProbe });
    const chatMsg = await wsB.waitForEvent(
      'chat:message',
      (msg) => msg?.data?.message === chatProbe,
    );
    pass('WS chat:zone -> chat:message', `sender=${chatMsg.data?.displayName}`);

    // 9. Authoritative street combat REST endpoint
    const combatRes = await apiRequest('/world/combat', {
      method: 'POST',
      token: tokenA,
      body: {
        targetType: 'THUG',
        weaponUsed: 'Glock 19 Táctica',
      },
    });
    pass(
      'POST /api/world/combat',
      combatRes.data?.narrative || 'Combat resolved',
    );

    console.log(JSON.stringify({ ok: true, ...report }, null, 2));
  } catch (err) {
    console.error(
      JSON.stringify(
        {
          ok: false,
          error: err instanceof Error ? err.message : String(err),
          ...report,
        },
        null,
        2,
      ),
    );
    process.exitCode = 1;
  } finally {
    wsA?.close();
    wsB?.close();
  }
}

await run();
