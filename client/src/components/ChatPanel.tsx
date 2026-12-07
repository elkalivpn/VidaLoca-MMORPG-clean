'use client';

import { useEffect, useMemo, useState } from 'react';
import type { ChatMessage } from '@/lib/socket';
import {
  decryptRoomMessage,
  encryptRoomMessage,
  isRoomEncrypted,
} from '@/lib/e2ee';
import type { DecryptedDirectMessage, E2eePeerInfo } from '@/hooks/useRealtime';

type ChatTab = 'zone' | 'global' | 'e2ee';

export interface ChatPanelProps {
  messages: ChatMessage[];
  connected?: boolean;
  onSend: (
    text: string,
    scope: 'zone' | 'global',
  ) => Promise<{ ok: boolean; error?: string } | void> | void;
  localPlayerId?: string | null;
  myFingerprint?: string | null;
  e2eePeers?: E2eePeerInfo[];
  encryptedMessages?: DecryptedDirectMessage[];
  onSendEncryptedDm?: (
    targetPlayerId: string,
    text: string,
  ) => Promise<{ ok: boolean; error?: string }>;
}

export default function ChatPanel({
  messages,
  connected = true,
  onSend,
  localPlayerId,
  myFingerprint,
  e2eePeers = [],
  encryptedMessages = [],
  onSendEncryptedDm,
}: ChatPanelProps) {
  const [tab, setTab] = useState<ChatTab>('zone');
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  // Optional client-side "Sala Secreta" passphrase encryption for Zone/Global
  const [secretRoomOpen, setSecretRoomOpen] = useState(false);
  const [secretPassphrase, setSecretPassphrase] = useState('');
  const [decryptedRoomCache, setDecryptedRoomCache] = useState<
    Record<string, string | null>
  >({});

  // Peer selection for 🔒 Privado E2EE
  const selectablePeers = useMemo(
    () => e2eePeers.filter((p) => p.playerId !== localPlayerId),
    [e2eePeers, localPlayerId],
  );
  const [selectedPeerId, setSelectedPeerId] = useState<string>('');

  useEffect(() => {
    if (
      selectablePeers.length > 0 &&
      !selectablePeers.some((p) => p.playerId === selectedPeerId)
    ) {
      setSelectedPeerId(selectablePeers[0].playerId);
    }
  }, [selectablePeers, selectedPeerId]);

  const selectedPeer = useMemo(
    () => selectablePeers.find((p) => p.playerId === selectedPeerId) ?? null,
    [selectablePeers, selectedPeerId],
  );

  // Filter Zone / Global messages
  const visiblePublicMessages = useMemo(() => {
    return messages.filter((m) => {
      if (tab === 'global') return m.channel === 'global';
      if (tab === 'zone') return m.channel !== 'global';
      return false;
    });
  }, [messages, tab]);

  // Decrypt ENCv1:... room messages when secretPassphrase is active
  useEffect(() => {
    if (!secretRoomOpen || !secretPassphrase.trim()) return;
    let cancelled = false;
    const pending = visiblePublicMessages.filter((m) => {
      if (!isRoomEncrypted(m.message)) return false;
      const key = `${m.id}:${m.message}:${secretPassphrase}`;
      return !(key in decryptedRoomCache);
    });
    if (pending.length === 0) return;

    void Promise.all(
      pending.map(async (m) => {
        const key = `${m.id}:${m.message}:${secretPassphrase}`;
        const plain = await decryptRoomMessage(secretPassphrase, m.message);
        return [key, plain] as const;
      }),
    ).then((entries) => {
      if (cancelled) return;
      setDecryptedRoomCache((prev) => {
        const next = { ...prev };
        for (const [k, v] of entries) {
          next[k] = v;
        }
        return next;
      });
    });

    return () => {
      cancelled = true;
    };
  }, [
    visiblePublicMessages,
    secretRoomOpen,
    secretPassphrase,
    decryptedRoomCache,
  ]);

  const visibleDirectMessages = useMemo(() => {
    if (!selectedPeerId) return encryptedMessages;
    return encryptedMessages.filter((m) => m.peerId === selectedPeerId);
  }, [encryptedMessages, selectedPeerId]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || !connected || sending) return;
    setSending(true);
    setError('');
    try {
      if (tab === 'e2ee') {
        if (!selectedPeerId || !onSendEncryptedDm) {
          setError('Selecciona un jugador online con clave E2EE');
          return;
        }
        const res = await onSendEncryptedDm(selectedPeerId, trimmed);
        if (!res.ok) {
          setError(res.error || 'No se pudo enviar el mensaje E2EE');
        } else {
          setText('');
        }
      } else {
        let outgoing = trimmed;
        if (secretRoomOpen && secretPassphrase.trim()) {
          outgoing = await encryptRoomMessage(secretPassphrase, trimmed);
        }
        const res = await onSend(
          outgoing,
          tab === 'global' ? 'global' : 'zone',
        );
        if (res && res.ok === false) {
          setError(res.error || 'No se pudo enviar');
        } else {
          setText('');
        }
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error de envío');
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex h-full min-h-[280px] min-w-0 flex-col rounded-xl border border-zinc-800 bg-zinc-900/60">
      {/* Header + Status */}
      <div className="flex items-center justify-between border-b border-zinc-800 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-zinc-400">
        <span>Comunicaciones</span>
        <span
          className={`inline-flex items-center gap-1 text-[10px] font-medium normal-case ${
            connected ? 'text-emerald-400' : 'text-amber-400'
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              connected ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'
            }`}
          />
          {connected ? 'En vivo' : 'Reconectando…'}
        </span>
      </div>

      {/* 3 Tabs: Zona, Global, 🔒 Privado E2EE */}
      <div className="grid grid-cols-3 gap-1 border-b border-zinc-800 bg-zinc-950/60 p-1 text-[11px]">
        <button
          type="button"
          onClick={() => {
            setTab('zone');
            setError('');
          }}
          className={`rounded-md py-1 font-semibold transition ${
            tab === 'zone'
              ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          Zona
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('global');
            setError('');
          }}
          className={`rounded-md py-1 font-semibold transition ${
            tab === 'global'
              ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          Global
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('e2ee');
            setError('');
          }}
          className={`rounded-md py-1 font-semibold transition ${
            tab === 'e2ee'
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          🔒 Privado E2EE
        </button>
      </div>

      {/* Optional 🔐 Sala Secreta passphrase bar on Zone / Global */}
      {tab !== 'e2ee' && (
        <div className="border-b border-zinc-800/80 bg-zinc-950/40 px-2.5 py-1.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setSecretRoomOpen((v) => !v)}
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-semibold border transition ${
                secretRoomOpen && secretPassphrase.trim()
                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                  : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              🔐 Sala Secreta
              {secretRoomOpen && secretPassphrase.trim() ? ' (Activa)' : ''}
            </button>
            <span className="text-[10px] text-zinc-500">
              {secretRoomOpen ? 'PBKDF2 + AES-256-GCM' : 'Texto plano'}
            </span>
          </div>
          {secretRoomOpen && (
            <input
              type="password"
              value={secretPassphrase}
              onChange={(e) => setSecretPassphrase(e.target.value)}
              placeholder="Frase secreta (solo en tu navegador)…"
              className="w-full rounded border border-emerald-500/30 bg-zinc-950 px-2 py-1 text-[11px] text-emerald-200 placeholder:text-zinc-600"
            />
          )}
        </div>
      )}

      {/* E2EE Peer Selector & Verified SHA-256 Fingerprint */}
      {tab === 'e2ee' && (
        <div className="border-b border-zinc-800 bg-emerald-950/15 px-2.5 py-2 space-y-1.5 text-[11px]">
          <div className="flex items-center justify-between gap-1 text-[10px] text-emerald-300">
            <span className="font-bold">🛡️ ECDH P-256 + AES-256-GCM</span>
            {myFingerprint && (
              <span
                className="font-mono text-zinc-400"
                title="Tu huella SHA-256"
              >
                Tú: {myFingerprint}
              </span>
            )}
          </div>
          {selectablePeers.length === 0 ? (
            <p className="text-[11px] text-zinc-400">
              Esperando otros jugadores con cifrado E2EE activo…
            </p>
          ) : (
            <div className="space-y-1">
              <select
                aria-label="Seleccionar jugador E2EE"
                value={selectedPeerId}
                onChange={(e) => setSelectedPeerId(e.target.value)}
                className="w-full rounded border border-emerald-500/40 bg-zinc-950 px-2 py-1 text-xs text-zinc-100"
              >
                {selectablePeers.map((p) => (
                  <option key={p.playerId} value={p.playerId}>
                    {p.displayName} ({p.fingerprint})
                  </option>
                ))}
              </select>
              {selectedPeer && (
                <div className="flex items-center justify-between rounded bg-zinc-950/70 px-2 py-1 text-[10px] text-zinc-300 border border-zinc-800">
                  <span>Huella SHA-256 verificada:</span>
                  <span className="font-mono font-bold text-emerald-300">
                    {selectedPeer.fingerprint}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Message List */}
      <div className="flex-1 overflow-y-auto space-y-1.5 p-2 text-sm">
        {tab !== 'e2ee' ? (
          <>
            {visiblePublicMessages.length === 0 && (
              <p className="text-zinc-600 text-xs">Sin mensajes aún…</p>
            )}
            {visiblePublicMessages.map((m, i) => {
              const encrypted = isRoomEncrypted(m.message);
              const cacheKey = `${m.id}:${m.message}:${secretPassphrase}`;
              const decrypted =
                encrypted && secretRoomOpen && secretPassphrase.trim()
                  ? decryptedRoomCache[cacheKey]
                  : null;

              return (
                <div key={m.id || i} className="text-zinc-300 break-words">
                  <span className="text-amber-400/90 font-medium">
                    {m.displayName || 'sistema'}
                  </span>
                  {m.locationId && (
                    <span className="text-zinc-600 text-xs ml-1">
                      [{m.locationId}]
                    </span>
                  )}
                  {m.channel === 'global' && (
                    <span className="text-sky-400/80 text-xs ml-1">
                      [Global]
                    </span>
                  )}
                  {encrypted && (
                    <span className="text-emerald-400 text-[10px] ml-1">
                      🔐
                    </span>
                  )}
                  <span className="text-zinc-500">: </span>
                  {encrypted ? (
                    decrypted ? (
                      <span className="text-emerald-200">{decrypted}</span>
                    ) : (
                      <span className="italic text-zinc-500 text-xs">
                        [Mensaje cifrado ENCv1 — activa 🔐 Sala Secreta con la
                        frase]
                      </span>
                    )
                  ) : (
                    m.message
                  )}
                  {m.timestamp && (
                    <span className="text-zinc-600 text-[10px] ml-1.5">
                      {new Date(m.timestamp).toLocaleTimeString('es-ES', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  )}
                </div>
              );
            })}
          </>
        ) : (
          <>
            {visibleDirectMessages.length === 0 && (
              <p className="text-zinc-500 text-xs">
                Los mensajes aquí se cifran en tu navegador antes de enviarse.
                El servidor jamás ve el texto.
              </p>
            )}
            {visibleDirectMessages.map((m) => (
              <div
                key={m.id}
                className={`rounded-lg px-2 py-1 text-xs break-words border ${
                  m.isSelf
                    ? 'bg-emerald-950/30 border-emerald-500/30 text-emerald-100 ml-4'
                    : 'bg-zinc-950/70 border-zinc-800 text-zinc-200 mr-4'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[10px] mb-0.5">
                  <span
                    className={
                      m.isSelf
                        ? 'font-bold text-emerald-300'
                        : 'font-bold text-sky-300'
                    }
                  >
                    {m.senderName}
                  </span>
                  <span className="font-mono text-zinc-500">
                    {m.fingerprint}
                  </span>
                </div>
                <p className={m.decryptionError ? 'text-rose-300 italic' : ''}>
                  {m.plaintext}
                </p>
              </div>
            ))}
          </>
        )}
      </div>

      {error && (
        <div className="border-t border-red-500/30 bg-red-950/40 px-2.5 py-1 text-[11px] text-red-300">
          {error}
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={(e) => {
          void submit(e);
        }}
        className="flex min-w-0 items-center gap-1 border-t border-zinc-800 p-2"
      >
        <input
          className="min-w-0 flex-1 rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-sm disabled:opacity-50"
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={!connected || (tab === 'e2ee' && !selectedPeer)}
          placeholder={
            !connected
              ? 'Esperando WebSocket…'
              : tab === 'e2ee'
                ? selectedPeer
                  ? `DM E2EE a ${selectedPeer.displayName}…`
                  : 'Sin peer E2EE disponible…'
                : secretRoomOpen && secretPassphrase.trim()
                  ? 'Mensaje cifrado Sala Secreta…'
                  : 'Escribe…'
          }
        />
        <button
          type="submit"
          disabled={
            !connected ||
            sending ||
            !text.trim() ||
            (tab === 'e2ee' && !selectedPeer)
          }
          className="shrink-0 rounded bg-zinc-700 px-2.5 py-1 text-xs font-medium hover:bg-zinc-600 disabled:opacity-50"
        >
          {sending ? '…' : tab === 'e2ee' ? '🔒 Enviar' : 'Enviar'}
        </button>
      </form>
    </div>
  );
}
