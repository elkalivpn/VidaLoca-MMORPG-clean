'use client';

/**
 * Client-side Ultra-Encrypted E2EE engine built on Web Crypto API:
 * - Identity / DM: ECDH (P-256) key exchange -> AES-256-GCM authenticated encryption.
 * - Secret Room ("Sala Secreta"): PBKDF2 (SHA-256, 120,000 iterations) -> AES-256-GCM.
 * Private keys and passphrases NEVER leave browser memory.
 */

export interface E2eeIdentity {
  publicKeyJwk: JsonWebKey;
  fingerprint: string;
}

export interface E2eeCipherPayload {
  iv: string;
  ciphertext: string;
}

const ROOM_PREFIX = 'ENCv1:';
const PBKDF2_ITERATIONS = 120_000;

interface CachedIdentity {
  keyPair: CryptoKeyPair;
  publicKeyJwk: JsonWebKey;
  fingerprint: string;
}

let identityPromise: Promise<CachedIdentity> | null = null;
const sharedKeyCache = new Map<string, Promise<CryptoKey>>();

function ensureWebCrypto(): SubtleCrypto {
  if (typeof globalThis === 'undefined' || !globalThis.crypto?.subtle) {
    throw new Error('Web Crypto API no disponible en este navegador');
  }
  return globalThis.crypto.subtle;
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const buffer = new ArrayBuffer(binary.length);
  const out = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  const buffer = new ArrayBuffer(length);
  const out = new Uint8Array(buffer);
  globalThis.crypto.getRandomValues(out);
  return out;
}

function encodeUtf8(text: string): Uint8Array<ArrayBuffer> {
  const encoded = new TextEncoder().encode(text);
  const buffer = new ArrayBuffer(encoded.byteLength);
  const out = new Uint8Array(buffer);
  out.set(encoded);
  return out;
}

function canonicalPublicJwk(jwk: JsonWebKey): string {
  return JSON.stringify({
    crv: jwk.crv ?? 'P-256',
    kty: jwk.kty ?? 'EC',
    x: jwk.x ?? '',
    y: jwk.y ?? '',
  });
}

/**
 * Computes a readable 12-char SHA-256 Safety Fingerprint (XXXX-XXXX-XXXX)
 * from an ECDH public JWK.
 */
export async function computeSafetyFingerprint(
  publicKeyJwk: JsonWebKey,
): Promise<string> {
  const subtle = ensureWebCrypto();
  const canonical = canonicalPublicJwk(publicKeyJwk);
  const digest = await subtle.digest('SHA-256', encodeUtf8(canonical));
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < 6; i++) {
    hex += bytes[i].toString(16).padStart(2, '0').toUpperCase();
  }
  return `${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}`;
}

async function createOrLoadIdentity(): Promise<CachedIdentity> {
  const subtle = ensureWebCrypto();
  // extractable = false guarantees the ECDH private key can NEVER be exported.
  const keyPair = await subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveKey', 'deriveBits'],
  );
  const publicKeyJwk = await subtle.exportKey('jwk', keyPair.publicKey);
  const sanitizedPublicJwk: JsonWebKey = {
    kty: publicKeyJwk.kty,
    crv: publicKeyJwk.crv,
    x: publicKeyJwk.x,
    y: publicKeyJwk.y,
    ext: true,
  };
  const fingerprint = await computeSafetyFingerprint(sanitizedPublicJwk);
  return {
    keyPair,
    publicKeyJwk: sanitizedPublicJwk,
    fingerprint,
  };
}

/**
 * Returns the session's non-extractable ECDH P-256 identity (public JWK + fingerprint).
 */
export async function getOrCreateE2eeIdentity(): Promise<E2eeIdentity> {
  if (!identityPromise) {
    identityPromise = createOrLoadIdentity().catch((err) => {
      identityPromise = null;
      throw err;
    });
  }
  const cached = await identityPromise;
  return {
    publicKeyJwk: cached.publicKeyJwk,
    fingerprint: cached.fingerprint,
  };
}

export async function deriveSharedAesKey(
  peerPublicJwk: JsonWebKey,
): Promise<CryptoKey> {
  const cacheKey = canonicalPublicJwk(peerPublicJwk);
  const existing = sharedKeyCache.get(cacheKey);
  if (existing) return existing;

  const promise = (async () => {
    const subtle = ensureWebCrypto();
    if (!identityPromise) {
      identityPromise = createOrLoadIdentity();
    }
    const { keyPair } = await identityPromise;
    const peerKey = await subtle.importKey(
      'jwk',
      {
        kty: peerPublicJwk.kty ?? 'EC',
        crv: peerPublicJwk.crv ?? 'P-256',
        x: peerPublicJwk.x,
        y: peerPublicJwk.y,
        ext: true,
      },
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      [],
    );

    const sharedBits = await subtle.deriveBits(
      { name: 'ECDH', public: peerKey },
      keyPair.privateKey,
      256,
    );

    return subtle.importKey(
      'raw',
      sharedBits,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    );
  })().catch((err) => {
    sharedKeyCache.delete(cacheKey);
    throw err;
  });

  sharedKeyCache.set(cacheKey, promise);
  return promise;
}

export async function encryptDirectMessage(
  peerPublicJwk: JsonWebKey,
  plaintext: string,
): Promise<E2eeCipherPayload> {
  const subtle = ensureWebCrypto();
  const aesKey = await deriveSharedAesKey(peerPublicJwk);
  const iv = randomBytes(12);
  const encrypted = await subtle.encrypt(
    { name: 'AES-GCM', iv },
    aesKey,
    encodeUtf8(plaintext),
  );
  return {
    iv: toBase64(iv),
    ciphertext: toBase64(new Uint8Array(encrypted)),
  };
}

export async function decryptDirectMessage(
  peerPublicJwk: JsonWebKey,
  payload: E2eeCipherPayload,
): Promise<string> {
  const subtle = ensureWebCrypto();
  const aesKey = await deriveSharedAesKey(peerPublicJwk);
  const iv = fromBase64(payload.iv);
  const cipherBytes = fromBase64(payload.ciphertext);
  const plainBuf = await subtle.decrypt(
    { name: 'AES-GCM', iv },
    aesKey,
    cipherBytes,
  );
  return new TextDecoder().decode(plainBuf);
}

async function deriveRoomKey(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
): Promise<CryptoKey> {
  const subtle = ensureWebCrypto();
  const baseKey = await subtle.importKey(
    'raw',
    encodeUtf8(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export function isRoomEncrypted(message: string): boolean {
  return typeof message === 'string' && message.startsWith(ROOM_PREFIX);
}

export async function encryptRoomMessage(
  passphrase: string,
  plaintext: string,
): Promise<string> {
  const subtle = ensureWebCrypto();
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = await deriveRoomKey(passphrase, salt);
  const encrypted = await subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    encodeUtf8(plaintext),
  );
  return `${ROOM_PREFIX}${toBase64(salt)}.${toBase64(iv)}.${toBase64(new Uint8Array(encrypted))}`;
}

export async function decryptRoomMessage(
  passphrase: string,
  envelope: string,
): Promise<string | null> {
  if (!isRoomEncrypted(envelope) || !passphrase) return null;
  try {
    const subtle = ensureWebCrypto();
    const parts = envelope.slice(ROOM_PREFIX.length).split('.');
    if (parts.length !== 3) return null;
    const salt = fromBase64(parts[0]);
    const iv = fromBase64(parts[1]);
    const cipherBytes = fromBase64(parts[2]);
    const key = await deriveRoomKey(passphrase, salt);
    const plainBuf = await subtle.decrypt(
      { name: 'AES-GCM', iv },
      key,
      cipherBytes,
    );
    return new TextDecoder().decode(plainBuf);
  } catch {
    return null;
  }
}
