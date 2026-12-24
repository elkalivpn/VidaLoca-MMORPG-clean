#!/usr/bin/env node
/**
 * Pro Gamer 2 — Live End-to-End Verification Suite for VidaLoca MMORPG (+18)
 * Checks: HTTP security headers, CORS, Branching 4-City Story Mode,
 * DGOJ-compliant PvP Texas Hold'em Poker (hole-card privacy + anti-mint),
 * and GDPR guest cleanup. Zero external npm dependencies.
 */

import crypto from 'node:crypto';

const BASE_URL = (
  process.env.BASE_URL || 'https://vidaloca-api.nexusaiholding.com'
).replace(/\/+$/, '');
const API_BASE = `${BASE_URL}/api`;
const TIMEOUT_MS = Number(process.env.TIMEOUT_MS || 15000);

function unwrap(payload) {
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

async function rawFetch(path, { method = 'GET', token, body, headers: extra } = {}) {
  const headers = {
    Accept: 'application/json',
    ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(extra || {}),
  };
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { res, status: res.status, ok: res.ok, json, data: unwrap(json), text };
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function run() {
  const results = [];
  const tokensToCleanup = [];
  const pass = (name, detail) => {
    results.push({ name, status: 'PASS', detail });
    console.log(`PASS | ${name} — ${detail}`);
  };
  const fail = (name, err) => {
    const detail = err instanceof Error ? err.message : String(err);
    results.push({ name, status: 'FAIL', detail });
    console.error(`FAIL | ${name} — ${detail}`);
  };

  try {
    // 1. Security Headers & CORS check
    try {
      const h = await rawFetch('/health', {
        headers: { Origin: 'https://evil.example' },
      });
      assert(h.status === 200, `Expected 200 on /health (with evil Origin), got ${h.status}`);
      const hsts = h.res.headers.get('strict-transport-security');
      const csp = h.res.headers.get('content-security-policy');
      const refPol = h.res.headers.get('referrer-policy');
      const xpb = h.res.headers.get('x-powered-by');
      const acao = h.res.headers.get('access-control-allow-origin');
      assert(Boolean(hsts), 'Missing Strict-Transport-Security');
      assert(Boolean(csp), 'Missing Content-Security-Policy');
      assert(refPol === 'strict-origin-when-cross-origin', `Unexpected Referrer-Policy: ${refPol}`);
      assert(!xpb, `X-Powered-By leaked: ${xpb}`);
      assert(!acao, `Expected no ACAO header for evil origin, got: ${acao}`);
      pass(
        'HTTP Security Headers & CORS',
        `HSTS=ok, CSP=ok, Referrer-Policy=${refPol}, X-Powered-By=absent, evil-CORS=${acao ?? 'blocked'}`,
      );
    } catch (e) {
      fail('HTTP Security Headers & CORS', e);
    }

    // 2. Guest login
    const suffix = crypto.randomBytes(3).toString('hex');
    const auth = await rawFetch('/auth/guest', {
      method: 'POST',
      body: { displayName: `ProQA2_${suffix}` },
    });
    assert(auth.ok && auth.data?.accessToken, `Guest login failed: ${auth.status} ${auth.text.slice(0, 200)}`);
    const token = auth.data.accessToken;
    tokensToCleanup.push(token);
    const playerId = auth.data?.user?.player?.id;
    pass('POST /api/auth/guest', `playerId=${playerId}`);

    // 3. Branching 4-City Story Mode
    try {
      const campaign = await rawFetch('/story/campaign', { token });
      assert(campaign.ok, `GET /story/campaign HTTP ${campaign.status}`);
      const acts = campaign.data?.acts || [];
      const chapters = acts.flatMap((a) => a.chapters || []);
      const endings = campaign.data?.endings || [];
      assert(acts.length === 4 && campaign.data?.totalActs === 4, `Expected 4 acts, got ${acts.length}`);
      assert(chapters.length === 12 && campaign.data?.totalChapters === 12, `Expected 12 chapters, got ${chapters.length}`);
      assert(endings.length === 4 && campaign.data?.totalEndings === 4, `Expected 4 endings, got ${endings.length}`);

      const st0 = await rawFetch('/story/state', { token });
      assert(st0.ok, `GET /story/state HTTP ${st0.status}`);
      const ch1Id = st0.data?.currentChapter?.id;
      const ch1Choice = st0.data?.currentChapter?.choices?.[0];
      assert(ch1Id && ch1Choice?.id, `Invalid initial story state: ${JSON.stringify(st0.data).slice(0, 200)}`);

      // Anti-skip test: attempt jumping straight to a later chapter
      const skipChapter = chapters.find((c) => c.id !== ch1Id && c.id.startsWith('ibi_')) || chapters[chapters.length - 1];
      const skipAttempt = await rawFetch('/story/choose', {
        method: 'POST',
        token,
        body: {
          chapterId: skipChapter.id,
          choiceId: 'invalid_skip_choice',
        },
      });
      assert(
        skipAttempt.status === 400 || skipAttempt.status === 409,
        `Anti-skip expected 400/409, got ${skipAttempt.status}`,
      );

      // Make choice 1
      const c1 = await rawFetch('/story/choose', {
        method: 'POST',
        token,
        body: { chapterId: ch1Id, choiceId: ch1Choice.id },
      });
      assert(c1.ok, `Choice 1 failed HTTP ${c1.status}: ${c1.text.slice(0, 200)}`);
      const ch2Id = c1.data?.state?.currentChapter?.id || c1.data?.currentChapter?.id;
      const ch2Choice = (c1.data?.state?.currentChapter || c1.data?.currentChapter)?.choices?.[1];
      assert(ch2Id && ch2Choice?.id, `No chapter 2 returned after choice 1`);

      // Make choice 2
      const c2 = await rawFetch('/story/choose', {
        method: 'POST',
        token,
        body: { chapterId: ch2Id, choiceId: ch2Choice.id },
      });
      assert(c2.ok, `Choice 2 failed HTTP ${c2.status}: ${c2.text.slice(0, 200)}`);

      // Reset campaign
      const rst = await rawFetch('/story/reset', { method: 'POST', token });
      assert(rst.ok, `Reset failed HTTP ${rst.status}: ${rst.text.slice(0, 200)}`);

      pass(
        'Story Mode (4 cities / 12 chapters / anti-skip / reset)',
        `acts=${acts.length}, chapters=${chapters.length}, endings=${endings.length}, ch1=${ch1Id}, ch2=${ch2Id}, skipStatus=${skipAttempt.status}`,
      );
    } catch (e) {
      fail('Story Mode E2E', e);
    }

    // 4. PvP Texas Hold'em Poker Tournaments (anti-cheat buy-in + Freeroll + DGOJ + hole-card privacy)
    try {
      // 4a. Confirm guest with 5 VC cannot buy into a 50 VC table (economy anti-cheat)
      const reject50 = await rawFetch('/casino/poker/tables', {
        method: 'POST',
        token,
        body: {
          name: `Reject50_${suffix}`,
          buyInVidaCoins: 50,
          maxPlayers: 4,
          startingStack: 1000,
        },
      });
      assert(
        reject50.status === 400,
        `Expected HTTP 400 for 50 VC buy-in with 5 VC balance, got ${reject50.status}`,
      );

      // 4b. Create Freeroll table (0 VC)
      const createRes = await rawFetch('/casino/poker/tables', {
        method: 'POST',
        token,
        body: {
          name: `ProQA2_${suffix}`,
          buyInVidaCoins: 0,
          maxPlayers: 4,
          startingStack: 1000,
        },
      });
      assert(createRes.ok, `Create freeroll poker table HTTP ${createRes.status}: ${createRes.text.slice(0, 200)}`);
      const table = createRes.data?.tournament || createRes.data?.table || createRes.data;
      const tableId = table?.id;
      assert(tableId, `No table id in response: ${JSON.stringify(createRes.data).slice(0, 250)}`);

      assert(
        createRes.data?.prizeType === 'VIRTUAL_VIDACOINS_AND_COSMETICS' &&
          createRes.data?.cashoutAllowed === false,
        `Invalid DGOJ compliance metadata: ${JSON.stringify(createRes.data).slice(0, 200)}`,
      );

      const fillRes = await rawFetch(`/casino/poker/tables/${tableId}/fill-bots`, {
        method: 'POST',
        token,
      });
      assert(fillRes.ok, `fill-bots HTTP ${fillRes.status}: ${fillRes.text.slice(0, 200)}`);

      const startRes = await rawFetch(`/casino/poker/tables/${tableId}/start`, {
        method: 'POST',
        token,
      });
      assert(startRes.ok, `start HTTP ${startRes.status}: ${startRes.text.slice(0, 200)}`);

      let detail = startRes.data;
      let gameState = detail?.gameState || detail?.tournament?.gameState;
      const seats = gameState?.seats || [];
      assert(seats.length >= 2, `Expected >=2 seats, got ${seats.length}`);

      // Verify opponent hole-card redaction in raw HTTP payload!
      const myUserId = auth.data?.user?.id;
      const leakedSeats = seats.filter(
        (s) => s.userId !== myUserId && s.holeCards !== null && s.holeCards !== undefined,
      );
      assert(
        leakedSeats.length === 0,
        `CRITICAL: Opponent hole cards leaked! ${JSON.stringify(leakedSeats)}`,
      );

      // Verify anti-mint: Freeroll prizePool MUST remain 0 even with bots
      const prizePool = detail?.tournament?.prizePool;
      assert(prizePool === 0, `Expected anti-mint Freeroll prizePool=0, got ${prizePool}`);

      // Play actions until hand finishes or max 20 turns
      let actionsTaken = 0;
      let handCompleted = false;
      for (let i = 0; i < 20; i++) {
        const phase = gameState?.phase;
        if (phase === 'SHOWDOWN' || phase === 'FINISHED' || detail?.tournament?.status === 'FINISHED') {
          handCompleted = true;
          break;
        }
        const myActions = detail?.myTurn || {};
        const pick = myActions.canCheck
          ? 'CHECK'
          : myActions.canCall
            ? 'CALL'
            : 'FOLD';
        const actRes = await rawFetch(`/casino/poker/tables/${tableId}/action`, {
          method: 'POST',
          token,
          body: { action: pick },
        });
        if (!actRes.ok) {
          break;
        }
        actionsTaken++;
        detail = actRes.data;
        gameState = detail?.gameState || detail?.tournament?.gameState;
      }

      const lb = await rawFetch('/casino/poker/leaderboard', { token });
      assert(lb.ok, `leaderboard HTTP ${lb.status}`);

      pass(
        'PvP Poker Freeroll / DGOJ / Hole-Card Redaction / Anti-Mint',
        `reject50=400, tableId=${tableId}, seats=${seats.length}, prizePool=${prizePool} VC, leakedOpponents=0, cashoutAllowed=false, actionsTaken=${actionsTaken}, handCompleted=${handCompleted}`,
      );
    } catch (e) {
      fail('PvP Poker E2E', e);
    }
  } finally {
    // 5. GDPR Cleanup
    let cleaned = 0;
    for (const tk of tokensToCleanup) {
      const del = await rawFetch('/auth/account', { method: 'DELETE', token: tk, body: {} }).catch(() => null);
      if (del && del.ok) cleaned++;
    }
    console.log(`GDPR_CLEANUP=${cleaned}/${tokensToCleanup.length}`);
  }

  const failed = results.filter((r) => r.status === 'FAIL');
  console.log(`\nSUMMARY: ${results.length - failed.length}/${results.length} PASS`);
  if (failed.length > 0) process.exit(1);
}

run().catch((err) => {
  console.error('FATAL:', err);
  process.exit(1);
});
