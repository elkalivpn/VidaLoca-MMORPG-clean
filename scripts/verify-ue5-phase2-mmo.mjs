#!/usr/bin/env node
/**
 * Live End-to-End MMO Vertical Verifier for VidaLoca UE 5.5 Phase 2 (Smartphone OS)
 * Zero external npm dependencies.
 */

import crypto from 'node:crypto';

const BASE_URL = (
  process.env.BASE_URL ||
  'https://vidaloca-api.nexusaiholding.com'
).replace(/\/+$/, '');
const API_BASE = `${BASE_URL}/api`;
const TIMEOUT_MS = Number(process.env.MMO_TIMEOUT_MS || 12000);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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

async function apiProbe(path, { method = 'GET', token, body } = {}) {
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

  return {
    status: res.status,
    ok: res.ok && parsed?.success !== false,
    parsed,
    data: unwrapEnvelope(parsed),
    message: parsed?.message || text.slice(0, 200),
  };
}

async function apiRequest(path, options = {}) {
  const res = await apiProbe(path, options);
  if (!res.ok) {
    throw new Error(
      `${options.method || 'GET'} ${path} failed (HTTP ${res.status}): ${res.message}`,
    );
  }
  return res.data;
}

async function run() {
  const report = { baseUrl: BASE_URL, checks: [] };
  const pass = (name, detail) => report.checks.push({ name, status: 'PASS', detail });

  try {
    const suffix = crypto.randomBytes(3).toString('hex');
    const authData = await apiRequest('/auth/guest', {
      method: 'POST',
      body: { displayName: `UE5_MMO_${suffix}` },
    });
    const token = authData?.accessToken;
    if (!token) {
      throw new Error('Guest login did not return accessToken');
    }
    pass('POST /api/auth/guest', `playerId=${authData?.user?.player?.id}`);

    // Verify GET /api/players/me flat shape
    const me = await apiRequest('/players/me', { token });
    if (!me?.id || me.player) {
      throw new Error(
        `GET /api/players/me expected flat player object, got keys: ${Object.keys(me || {}).join(',')}`,
      );
    }
    pass('GET /api/players/me (flat shape)', `id=${me.id}, location=${me.locationId}`);

    const endpoints = [
      '/inventory/shop',
      '/marketplace/vip-shop',
      '/marketplace/listings',
      '/missions/templates',
      '/missions/my',
      '/heists',
      '/vehicles/catalog',
      '/properties/catalog',
      '/casino/status',
      '/clans/leaderboard',
      '/clans/territories',
      '/factions',
      '/factions/wanted',
    ];

    for (const path of endpoints) {
      const data = await apiRequest(path, { token });
      const count = Array.isArray(data)
        ? data.length
        : data && typeof data === 'object'
          ? Object.keys(data).length
          : 0;
      pass(`GET /api${path}`, `ok (entries=${count})`);
    }

    // Safe POST DTO validation & gameplay probes using disposable guest session
    const roulette = await apiRequest('/casino/roulette', {
      method: 'POST',
      token,
      body: { bet: 10, betType: 'RED', currency: 'EUR' },
    });
    pass(
      'POST /api/casino/roulette',
      `outcome=${roulette?.outcome ?? 'ok'}, newEuros=${roulette?.newEuros ?? roulette?.euros ?? 'n/a'}`,
    );

    await sleep(500);

    const dice = await apiRequest('/casino/dice', {
      method: 'POST',
      token,
      body: { bet: 10, choice: 'SEVEN', currency: 'EUR' },
    });
    pass(
      'POST /api/casino/dice',
      `sum=${dice?.sum ?? 'ok'}, won=${dice?.won ?? 'n/a'}`,
    );

    await sleep(500);

    const bjStart = await apiRequest('/casino/blackjack/start', {
      method: 'POST',
      token,
      body: { bet: 10, currency: 'EUR' },
    });
    if (bjStart?.handId) {
      pass('POST /api/casino/blackjack/start', `handId=${bjStart.handId}`);
      await sleep(500);
      const bjAction = await apiRequest('/casino/blackjack/action', {
        method: 'POST',
        token,
        body: { handId: bjStart.handId, action: 'STAND' },
      });
      pass(
        'POST /api/casino/blackjack/action',
        `status=${bjAction?.status ?? bjAction?.outcome ?? 'resolved'}`,
      );
    } else if (
      bjStart?.status &&
      ['PLAYER_BLACKJACK', 'DEALER_BLACKJACK', 'PLAYER_WIN', 'DEALER_WIN', 'PUSH', 'FINISHED'].includes(
        bjStart.status,
      )
    ) {
      pass(
        'POST /api/casino/blackjack/start (instant natural/resolved)',
        `status=${bjStart.status}`,
      );
    } else {
      throw new Error(
        `POST /api/casino/blackjack/start returned unexpected payload: ${JSON.stringify(bjStart).slice(0, 180)}`,
      );
    }

    // Heist join DTO probe (nonexistent lobby -> expects 404 NotFound, NOT 400 DTO ValidationError)
    const heistProbe = await apiProbe('/heists/probe-missing-lobby/join', {
      method: 'POST',
      token,
      body: { role: 'DRIVER' },
    });
    if (heistProbe.status === 400) {
      throw new Error(`POST /api/heists/:id/join DTO rejected: ${heistProbe.message}`);
    }
    pass(
      'POST /api/heists/:lobbyId/join (DTO probe)',
      `HTTP ${heistProbe.status} (DTO accepted role=DRIVER)`,
    );

    // Property buy DTO probe ({ templateId } only — forbidNonWhitelisted must not fail)
    const propProbe = await apiProbe('/properties/buy', {
      method: 'POST',
      token,
      body: { templateId: 'probe-missing-template' },
    });
    if (propProbe.status === 400) {
      throw new Error(`POST /api/properties/buy DTO rejected: ${propProbe.message}`);
    }
    pass(
      'POST /api/properties/buy (DTO probe)',
      `HTTP ${propProbe.status} (DTO accepted { templateId })`,
    );

    // Vehicle buy DTO probe
    const vehProbe = await apiProbe('/vehicles/buy', {
      method: 'POST',
      token,
      body: { templateId: 'probe-missing-vehicle', currency: 'EUR' },
    });
    if (vehProbe.status === 400) {
      throw new Error(`POST /api/vehicles/buy DTO rejected: ${vehProbe.message}`);
    }
    pass(
      'POST /api/vehicles/buy (DTO probe)',
      `HTTP ${vehProbe.status} (DTO accepted { templateId, currency })`,
    );

    // P2P marketplace buy probe (empty body)
    const marketProbe = await apiProbe('/marketplace/listings/probe-missing-listing/buy', {
      method: 'POST',
      token,
      body: {},
    });
    if (marketProbe.status === 400) {
      throw new Error(`POST /api/marketplace/listings/:id/buy DTO rejected: ${marketProbe.message}`);
    }
    pass(
      'POST /api/marketplace/listings/:id/buy (DTO probe)',
      `HTTP ${marketProbe.status} (DTO accepted {})`,
    );

    // Clean up disposable guest account via GDPR self-deletion endpoint
    const gdprDelete = await apiRequest('/auth/account', {
      method: 'DELETE',
      token,
      body: {},
    });
    pass(
      'DELETE /api/auth/account (GDPR guest cleanup)',
      `deleted=${gdprDelete?.deleted ?? true}`,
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
  }
}

await run();
