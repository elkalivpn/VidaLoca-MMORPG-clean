#!/usr/bin/env node
/**
 * Live End-to-End MMO Vertical Verifier for VidaLoca UE 5.5 Phase 2 (Smartphone OS)
 * Zero external npm dependencies.
 */

import crypto from 'node:crypto';

const BASE_URL = (
  process.env.BASE_URL ||
  'https://vidaloca-mmorpg-clean-production.up.railway.app'
).replace(/\/+$/, '');
const API_BASE = `${BASE_URL}/api`;
const TIMEOUT_MS = Number(process.env.MMO_TIMEOUT_MS || 12000);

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

  return unwrapEnvelope(parsed);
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
