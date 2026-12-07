'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import {
  connectSocket,
  disconnectSocket,
  emitE2eeRegister,
  emitEncryptedDm,
  emitPassiveToggle,
  emitPlayerEmote,
  emitPlayerMove,
  emitVoiceSignal,
  getSocket,
  type ChatMessage,
  type CombatDamagedEvent,
  type E2eePeerKeyRecord,
  type EncryptedDmEvent,
  type PlayerEmoteEvent,
  type PlayerMovePayload,
  type PlayerPassiveUpdatedEvent,
  type PresencePlayer,
  type PursuitAlert,
  type RemoteCombatShot,
  type SpatialPlayer,
  type VoiceSignalEvent,
  type WorldEvent,
  type WorldSnapshotPayload,
} from '@/lib/socket';
import {
  computeSafetyFingerprint,
  decryptDirectMessage,
  encryptDirectMessage,
  getOrCreateE2eeIdentity,
} from '@/lib/e2ee';

export interface E2eePeerInfo {
  playerId: string;
  displayName: string;
  publicKeyJwk: JsonWebKey;
  fingerprint: string;
}

export interface DecryptedDirectMessage {
  id: string;
  peerId: string;
  senderId: string;
  senderName: string;
  isSelf: boolean;
  plaintext: string;
  fingerprint: string;
  timestamp: string;
  decryptionError?: boolean;
}

export interface ActiveEmoteEntry {
  emote: string;
  expiresAt: number;
}

export function useRealtime(enabled: boolean) {
  const [connected, setConnected] = useState(false);
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [zonePlayers, setZonePlayers] = useState<PresencePlayer[]>([]);
  const [onlineTotal, setOnlineTotal] = useState(0);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [worldEvents, setWorldEvents] = useState<WorldEvent[]>([]);
  const [pursuitAlerts, setPursuitAlerts] = useState<PursuitAlert[]>([]);
  const [locationId, setLocationId] = useState<string | null>(null);

  // E2EE, Passive, Emotes, Voice state
  const [myFingerprint, setMyFingerprint] = useState<string | null>(null);
  const [e2eeReady, setE2eeReady] = useState(false);
  const [e2eePeers, setE2eePeers] = useState<E2eePeerInfo[]>([]);
  const [encryptedMessages, setEncryptedMessages] = useState<
    DecryptedDirectMessage[]
  >([]);
  const [isPassive, setIsPassive] = useState(false);
  const [activeEmotes, setActiveEmotes] = useState<
    Map<string, ActiveEmoteEntry>
  >(() => new Map());

  const playerIdRef = useRef<string | null>(null);
  const remotePlayersRef = useRef<Map<string, SpatialPlayer>>(new Map());
  const combatShotsRef = useRef<RemoteCombatShot[]>([]);
  const e2eePeersRef = useRef<Map<string, E2eePeerInfo>>(new Map());
  const activeEmotesRef = useRef<Map<string, ActiveEmoteEntry>>(new Map());
  const combatShotListenersRef = useRef<Set<(shot: RemoteCombatShot) => void>>(
    new Set(),
  );
  const combatDamagedListenersRef = useRef<
    Set<(ev: CombatDamagedEvent) => void>
  >(new Set());
  const voiceSignalListenersRef = useRef<Set<(sig: VoiceSignalEvent) => void>>(
    new Set(),
  );

  useEffect(() => {
    playerIdRef.current = playerId;
  }, [playerId]);

  const registerE2eeIdentity = useCallback(async () => {
    try {
      const identity = await getOrCreateE2eeIdentity();
      setMyFingerprint(identity.fingerprint);
      setE2eeReady(true);
      emitE2eeRegister({
        publicKeyJwk: identity.publicKeyJwk,
        fingerprint: identity.fingerprint,
      });
    } catch {
      setE2eeReady(false);
    }
  }, []);

  const upsertPeerKey = useCallback(async (raw: E2eePeerKeyRecord) => {
    if (!raw?.playerId || !raw.publicKeyJwk) return;
    try {
      const verifiedFp = await computeSafetyFingerprint(raw.publicKeyJwk);
      const nextPeer: E2eePeerInfo = {
        playerId: raw.playerId,
        displayName: raw.displayName || 'Jugador',
        publicKeyJwk: raw.publicKeyJwk,
        fingerprint: verifiedFp,
      };
      e2eePeersRef.current.set(raw.playerId, nextPeer);
      setE2eePeers(Array.from(e2eePeersRef.current.values()));
    } catch {
      // Ignore invalid JWK
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;

    const token = localStorage.getItem('accessToken');
    if (!token) return;

    const socket = connectSocket(token);

    const onConnect = () => {
      setConnected(true);
      void registerE2eeIdentity();
    };
    const onDisconnect = () => setConnected(false);

    const onConnected = (data: {
      playerId?: string;
      locationId: string;
      displayName: string;
    }) => {
      if (data.playerId) {
        playerIdRef.current = data.playerId;
        setPlayerId(data.playerId);
      }
      setLocationId(data.locationId);
      setConnected(true);
      void registerE2eeIdentity();
    };

    const onPresenceZone = (data: {
      locationId: string;
      players: PresencePlayer[];
    }) => {
      setLocationId(data.locationId);
      setZonePlayers(data.players || []);
      for (const [id, entry] of remotePlayersRef.current.entries()) {
        if (entry.locationId && entry.locationId !== data.locationId) {
          remotePlayersRef.current.delete(id);
        }
      }
    };

    const onPlayerJoined = (p: PresencePlayer) => {
      setZonePlayers((prev) => {
        if (prev.some((x) => x.playerId === p.playerId)) return prev;
        return [...prev, p];
      });
    };

    const onPlayerLeft = (p: { playerId: string }) => {
      setZonePlayers((prev) => prev.filter((x) => x.playerId !== p.playerId));
      remotePlayersRef.current.delete(p.playerId);
      if (e2eePeersRef.current.delete(p.playerId)) {
        setE2eePeers(Array.from(e2eePeersRef.current.values()));
      }
      if (activeEmotesRef.current.delete(p.playerId)) {
        setActiveEmotes(new Map(activeEmotesRef.current));
      }
    };

    const onWorldSnapshot = (
      payload: WorldSnapshotPayload | SpatialPlayer[],
    ) => {
      const list = Array.isArray(payload)
        ? payload
        : Array.isArray(payload?.players)
          ? payload.players
          : [];
      const now = Date.now();
      const activeIds = new Set<string>();
      for (const p of list) {
        if (!p?.playerId) continue;
        activeIds.add(p.playerId);
        const existing = remotePlayersRef.current.get(p.playerId);
        remotePlayersRef.current.set(p.playerId, {
          ...p,
          hp: typeof p.hp === 'number' ? p.hp : existing?.hp,
          isPassive:
            typeof p.isPassive === 'boolean'
              ? p.isPassive
              : existing?.isPassive,
          updatedAt: now,
        });
      }
      for (const id of remotePlayersRef.current.keys()) {
        if (!activeIds.has(id)) {
          remotePlayersRef.current.delete(id);
        }
      }
    };

    const onCombatShotEvent = (shot: RemoteCombatShot) => {
      if (!shot || typeof shot.x !== 'number' || typeof shot.z !== 'number') {
        return;
      }
      const normalized: RemoteCombatShot = {
        ...shot,
        timestamp: shot.timestamp || new Date().toISOString(),
      };
      combatShotsRef.current = [
        ...combatShotsRef.current.slice(-31),
        normalized,
      ];
      for (const listener of combatShotListenersRef.current) {
        listener(normalized);
      }
    };

    const onCombatDamagedEvent = (ev: CombatDamagedEvent) => {
      if (!ev || !ev.targetPlayerId) return;
      const existing = remotePlayersRef.current.get(ev.targetPlayerId);
      if (existing && typeof ev.remainingHp === 'number') {
        remotePlayersRef.current.set(ev.targetPlayerId, {
          ...existing,
          hp: ev.remainingHp,
        });
      }
      for (const listener of combatDamagedListenersRef.current) {
        listener(ev);
      }
    };

    const onChat = (msg: ChatMessage) => {
      setMessages((prev) => [...prev.slice(-99), msg]);
    };

    const onE2eeKeys = (
      payload:
        | E2eePeerKeyRecord[]
        | { peers?: E2eePeerKeyRecord[]; keys?: E2eePeerKeyRecord[] },
    ) => {
      const list = Array.isArray(payload)
        ? payload
        : Array.isArray(payload?.peers)
          ? payload.peers
          : Array.isArray(payload?.keys)
            ? payload.keys
            : [];
      for (const item of list) {
        void upsertPeerKey(item);
      }
    };

    const onE2eePeerKey = (peer: E2eePeerKeyRecord) => {
      void upsertPeerKey(peer);
    };

    const onEncryptedDm = (ev: EncryptedDmEvent) => {
      if (!ev || !ev.fromPlayerId || !ev.iv || !ev.ciphertext) return;
      const localId = playerIdRef.current;
      if (ev.fromPlayerId === localId) return;

      const peer = e2eePeersRef.current.get(ev.fromPlayerId);
      const id =
        ev.id || `e2ee-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const ts = ev.timestamp || new Date().toISOString();

      if (!peer) {
        setEncryptedMessages((prev) => [
          ...prev.slice(-99),
          {
            id,
            peerId: ev.fromPlayerId,
            senderId: ev.fromPlayerId,
            senderName: ev.fromDisplayName || 'Jugador',
            isSelf: false,
            plaintext: '[Clave pública E2EE del remitente no disponible aún]',
            fingerprint: ev.senderFingerprint || 'SIN-VERIFICAR',
            timestamp: ts,
            decryptionError: true,
          },
        ]);
        return;
      }

      void decryptDirectMessage(peer.publicKeyJwk, {
        iv: ev.iv,
        ciphertext: ev.ciphertext,
      })
        .then((plaintext) => {
          setEncryptedMessages((prev) => [
            ...prev.slice(-99),
            {
              id,
              peerId: ev.fromPlayerId,
              senderId: ev.fromPlayerId,
              senderName: ev.fromDisplayName || peer.displayName,
              isSelf: false,
              plaintext,
              fingerprint: peer.fingerprint,
              timestamp: ts,
            },
          ]);
        })
        .catch(() => {
          setEncryptedMessages((prev) => [
            ...prev.slice(-99),
            {
              id,
              peerId: ev.fromPlayerId,
              senderId: ev.fromPlayerId,
              senderName: ev.fromDisplayName || peer.displayName,
              isSelf: false,
              plaintext: '[No se pudo descifrar este mensaje E2EE]',
              fingerprint: peer.fingerprint,
              timestamp: ts,
              decryptionError: true,
            },
          ]);
        });
    };

    const onVoiceSignal = (sig: VoiceSignalEvent) => {
      if (!sig) return;
      for (const listener of voiceSignalListenersRef.current) {
        listener(sig);
      }
    };

    const onPassiveUpdated = (ev: PlayerPassiveUpdatedEvent) => {
      if (!ev || !ev.playerId) return;
      if (ev.playerId === playerIdRef.current) {
        setIsPassive(Boolean(ev.isPassive));
      }
      const existing = remotePlayersRef.current.get(ev.playerId);
      if (existing) {
        remotePlayersRef.current.set(ev.playerId, {
          ...existing,
          isPassive: Boolean(ev.isPassive),
        });
      }
    };

    const onPlayerEmote = (ev: PlayerEmoteEvent) => {
      if (!ev || !ev.playerId || !ev.emote) return;
      const expiresAt = Date.now() + (ev.durationMs ?? 4500);
      activeEmotesRef.current.set(ev.playerId, { emote: ev.emote, expiresAt });
      setActiveEmotes(new Map(activeEmotesRef.current));
    };

    const onWorldEvent = (ev: WorldEvent) => {
      setWorldEvents((prev) => [...prev.slice(-29), ev]);
    };

    const onPursuitAlert = (payload: Partial<PursuitAlert>) => {
      const alert: PursuitAlert = {
        ...payload,
        id:
          payload.id ||
          `alert-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        type: 'alert',
        timestamp: payload.timestamp || new Date().toISOString(),
      };
      setPursuitAlerts((prev) => [...prev.slice(-19), alert]);
    };

    const onPursuitResolved = (payload: Partial<PursuitAlert>) => {
      const alert: PursuitAlert = {
        ...payload,
        id:
          payload.id ||
          `resolved-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        type: 'resolved',
        timestamp: payload.timestamp || new Date().toISOString(),
      };
      setPursuitAlerts((prev) => [...prev.slice(-19), alert]);
    };

    const onError = (err: { message?: string }) => {
      console.warn('[WS]', err?.message);
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('connected', onConnected);
    socket.on('presence:zone', onPresenceZone);
    socket.on('player:joined', onPlayerJoined);
    socket.on('player:left', onPlayerLeft);
    socket.on('world:snapshot', onWorldSnapshot);
    socket.on('combat:shot', onCombatShotEvent);
    socket.on('combat:damaged', onCombatDamagedEvent);
    socket.on('chat:message', onChat);
    socket.on('chat:e2ee:keys', onE2eeKeys);
    socket.on('chat:e2ee:peer-key', onE2eePeerKey);
    socket.on('chat:dm:encrypted', onEncryptedDm);
    socket.on('voice:signal', onVoiceSignal);
    socket.on('player:passive-updated', onPassiveUpdated);
    socket.on('player:emote', onPlayerEmote);
    socket.on('world:event', onWorldEvent);
    socket.on('pursuit:alert', onPursuitAlert);
    socket.on('pursuit:resolved', onPursuitResolved);
    socket.on('error', onError);

    if (socket.connected) {
      setConnected(true);
      void registerE2eeIdentity();
    }

    const emoteCleanupTimer = window.setInterval(() => {
      const now = Date.now();
      let changed = false;
      for (const [id, entry] of activeEmotesRef.current.entries()) {
        if (entry.expiresAt <= now) {
          activeEmotesRef.current.delete(id);
          changed = true;
        }
      }
      if (changed) {
        setActiveEmotes(new Map(activeEmotesRef.current));
      }
    }, 1000);

    return () => {
      window.clearInterval(emoteCleanupTimer);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('connected', onConnected);
      socket.off('presence:zone', onPresenceZone);
      socket.off('player:joined', onPlayerJoined);
      socket.off('player:left', onPlayerLeft);
      socket.off('world:snapshot', onWorldSnapshot);
      socket.off('combat:shot', onCombatShotEvent);
      socket.off('combat:damaged', onCombatDamagedEvent);
      socket.off('chat:message', onChat);
      socket.off('chat:e2ee:keys', onE2eeKeys);
      socket.off('chat:e2ee:peer-key', onE2eePeerKey);
      socket.off('chat:dm:encrypted', onEncryptedDm);
      socket.off('voice:signal', onVoiceSignal);
      socket.off('player:passive-updated', onPassiveUpdated);
      socket.off('player:emote', onPlayerEmote);
      socket.off('world:event', onWorldEvent);
      socket.off('pursuit:alert', onPursuitAlert);
      socket.off('pursuit:resolved', onPursuitResolved);
      socket.off('error', onError);
    };
  }, [enabled, registerE2eeIdentity, upsertPeerKey]);

  const joinZone = useCallback((nextLocationId: string) => {
    const socket = getSocket();
    if (!socket?.connected) return Promise.resolve(null);
    return new Promise<{
      players?: PresencePlayer[];
      locationId?: string;
    } | null>((resolve) => {
      socket.emit(
        'zone:join',
        { locationId: nextLocationId },
        (res: { players?: PresencePlayer[]; locationId?: string } | null) => {
          if (res?.players) setZonePlayers(res.players);
          if (res?.locationId) setLocationId(res.locationId);
          resolve(res);
        },
      );
    });
  }, []);

  const sendZoneChat = useCallback((message: string) => {
    const socket = getSocket();
    if (!socket?.connected) {
      return Promise.resolve({
        ok: false,
        error: 'Sin conexión en tiempo real al servidor',
      });
    }
    return new Promise<{ ok: boolean; error?: string }>((resolve) => {
      socket.emit(
        'chat:zone',
        { message },
        (res?: { ok?: boolean; error?: string; message?: string }) => {
          if (res && res.ok === false) {
            resolve({
              ok: false,
              error: res.error || 'No se pudo enviar el mensaje',
            });
          } else {
            resolve({ ok: true });
          }
        },
      );
    });
  }, []);

  const sendGlobalChat = useCallback((message: string) => {
    const socket = getSocket();
    if (!socket?.connected) {
      return Promise.resolve({
        ok: false,
        error: 'Sin conexión en tiempo real al servidor',
      });
    }
    return new Promise<{ ok: boolean; error?: string }>((resolve) => {
      socket.emit(
        'chat:global',
        { message },
        (res?: { ok?: boolean; error?: string; message?: string }) => {
          if (res && res.ok === false) {
            resolve({
              ok: false,
              error: res.error || 'No se pudo enviar el mensaje',
            });
          } else {
            resolve({ ok: true });
          }
        },
      );
    });
  }, []);

  const sendEncryptedDm = useCallback(
    async (targetPlayerId: string, plaintext: string) => {
      const peer = e2eePeersRef.current.get(targetPlayerId);
      if (!peer) {
        return {
          ok: false,
          error: 'El jugador seleccionado aún no tiene clave E2EE activa',
        };
      }
      try {
        const identity = await getOrCreateE2eeIdentity();
        const encrypted = await encryptDirectMessage(
          peer.publicKeyJwk,
          plaintext,
        );
        const res = await emitEncryptedDm({
          targetPlayerId,
          iv: encrypted.iv,
          ciphertext: encrypted.ciphertext,
          senderFingerprint: identity.fingerprint,
        });
        if (res.ok) {
          setEncryptedMessages((prev) => [
            ...prev.slice(-99),
            {
              id: `self-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              peerId: targetPlayerId,
              senderId: playerIdRef.current || 'self',
              senderName: 'Tú',
              isSelf: true,
              plaintext,
              fingerprint: identity.fingerprint,
              timestamp: new Date().toISOString(),
            },
          ]);
        }
        return res;
      } catch (err: unknown) {
        return {
          ok: false,
          error:
            err instanceof Error ? err.message : 'Error cifrando el mensaje',
        };
      }
    },
    [],
  );

  const togglePassive = useCallback(
    (next?: boolean) => {
      const target = typeof next === 'boolean' ? next : !isPassive;
      setIsPassive(target);
      emitPassiveToggle(target);
    },
    [isPassive],
  );

  const sendEmote = useCallback((emote: string) => {
    const localId = playerIdRef.current;
    if (localId) {
      activeEmotesRef.current.set(localId, {
        emote,
        expiresAt: Date.now() + 4500,
      });
      setActiveEmotes(new Map(activeEmotesRef.current));
    }
    emitPlayerEmote(emote);
  }, []);

  const sendVoiceSignal = useCallback((payload: VoiceSignalEvent) => {
    emitVoiceSignal(payload);
  }, []);

  const subscribeVoiceSignal = useCallback(
    (cb: (sig: VoiceSignalEvent) => void) => {
      voiceSignalListenersRef.current.add(cb);
      return () => {
        voiceSignalListenersRef.current.delete(cb);
      };
    },
    [],
  );

  const requestPresence = useCallback(() => {
    const socket = getSocket();
    if (!socket?.connected) return;
    socket.emit(
      'presence:request',
      {},
      (res: { players?: PresencePlayer[]; onlineTotal?: number } | null) => {
        if (res?.players) setZonePlayers(res.players);
        if (typeof res?.onlineTotal === 'number')
          setOnlineTotal(res.onlineTotal);
      },
    );
  }, []);

  const emitMove = useCallback((payload: PlayerMovePayload) => {
    emitPlayerMove({
      ...payload,
      vehicleClass: payload.vehicleClass,
      isDrifting: payload.isDrifting,
    });
  }, []);

  const subscribeCombatShot = useCallback(
    (cb: (shot: RemoteCombatShot) => void) => {
      combatShotListenersRef.current.add(cb);
      return () => {
        combatShotListenersRef.current.delete(cb);
      };
    },
    [],
  );

  const subscribeCombatDamaged = useCallback(
    (cb: (ev: CombatDamagedEvent) => void) => {
      combatDamagedListenersRef.current.add(cb);
      return () => {
        combatDamagedListenersRef.current.delete(cb);
      };
    },
    [],
  );

  return {
    connected,
    playerId,
    zonePlayers,
    onlineTotal,
    messages,
    worldEvents,
    pursuitAlerts,
    locationId,
    remotePlayersRef,
    combatShotsRef,
    subscribeCombatShot,
    subscribeCombatDamaged,
    joinZone,
    sendZoneChat,
    sendGlobalChat,
    requestPresence,
    emitMove,
    disconnect: disconnectSocket,
    // E2EE, Passive, Emotes, Voice
    myFingerprint,
    e2eeReady,
    e2eePeers,
    encryptedMessages,
    sendEncryptedDm,
    isPassive,
    togglePassive,
    activeEmotes,
    activeEmotesRef,
    sendEmote,
    sendVoiceSignal,
    subscribeVoiceSignal,
  };
}
