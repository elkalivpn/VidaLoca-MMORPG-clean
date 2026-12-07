'use client';

export interface VoiceSignalPayload {
  targetPlayerId: string;
  fromPlayerId?: string;
  fromDisplayName?: string;
  type: 'offer' | 'answer' | 'ice';
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
}

export interface VoiceStateSnapshot {
  pttActive: boolean;
  muted: boolean;
  permission: 'prompt' | 'granted' | 'denied' | 'unavailable';
  connectedPeers: string[];
  audiblePeers: string[];
  error: string | null;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
};

const FULL_VOLUME_DIST = 8;
const SILENT_DIST = 45;

interface PeerChannel {
  pc: RTCPeerConnection;
  audioEl: HTMLAudioElement;
  pendingIce: RTCIceCandidateInit[];
  remoteDescSet: boolean;
  lastVolume: number;
}

export function computeProximityVolume(distance: number): number {
  if (!Number.isFinite(distance) || distance >= SILENT_DIST) return 0;
  if (distance <= FULL_VOLUME_DIST) return 1;
  return Math.max(
    0,
    Math.min(
      1,
      1 - (distance - FULL_VOLUME_DIST) / (SILENT_DIST - FULL_VOLUME_DIST),
    ),
  );
}

/**
 * WebRTC mesh proximity voice manager over Socket.IO `voice:signal`.
 * Handles Push-to-Talk mic capture, graceful permission-denied fallback,
 * ICE candidate queueing, and 3D distance-based audio attenuation.
 */
export class ProximityVoiceManager {
  private localPlayerId = '';
  private sendSignal: (payload: VoiceSignalPayload) => void = () => {};
  private onStateChange?: (state: VoiceStateSnapshot) => void;

  private localStream: MediaStream | null = null;
  private peers = new Map<string, PeerChannel>();
  private pttActive = false;
  private muted = false;
  private permission: VoiceStateSnapshot['permission'] = 'prompt';
  private error: string | null = null;
  private destroyed = false;

  configure(options: {
    localPlayerId: string;
    sendSignal: (payload: VoiceSignalPayload) => void;
    onStateChange?: (state: VoiceStateSnapshot) => void;
  }): void {
    this.localPlayerId = options.localPlayerId;
    this.sendSignal = options.sendSignal;
    this.onStateChange = options.onStateChange;
    this.emitState();
  }

  getState(): VoiceStateSnapshot {
    const connectedPeers: string[] = [];
    const audiblePeers: string[] = [];
    for (const [id, ch] of this.peers.entries()) {
      if (
        ch.pc.connectionState === 'connected' ||
        ch.pc.iceConnectionState === 'connected'
      ) {
        connectedPeers.push(id);
      }
      if (ch.lastVolume > 0.02 && !this.muted) {
        audiblePeers.push(id);
      }
    }
    return {
      pttActive: this.pttActive,
      muted: this.muted,
      permission: this.permission,
      connectedPeers,
      audiblePeers,
      error: this.error,
    };
  }

  private emitState(): void {
    this.onStateChange?.(this.getState());
  }

  private async ensureMicrophone(): Promise<MediaStream | null> {
    if (this.destroyed) return null;
    if (this.localStream) return this.localStream;

    if (
      typeof window === 'undefined' ||
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof RTCPeerConnection === 'undefined'
    ) {
      this.permission = 'unavailable';
      this.error = 'Voz WebRTC no disponible en este navegador';
      this.emitState();
      return null;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
      if (this.destroyed) {
        stream.getTracks().forEach((t) => t.stop());
        return null;
      }
      this.localStream = stream;
      this.permission = 'granted';
      this.error = null;
      this.syncLocalTracks();

      // Attach local tracks to any already-open peer connections
      for (const [peerId, ch] of this.peers.entries()) {
        const senders = ch.pc.getSenders();
        for (const track of stream.getAudioTracks()) {
          if (!senders.some((s) => s.track?.id === track.id)) {
            ch.pc.addTrack(track, stream);
          }
        }
        if (this.localPlayerId && this.localPlayerId < peerId) {
          void this.createAndSendOffer(peerId, ch.pc);
        }
      }

      this.emitState();
      return stream;
    } catch {
      this.permission = 'denied';
      this.pttActive = false;
      this.error = 'Permiso de micrófono denegado (escucha activa)';
      this.emitState();
      return null;
    }
  }

  private syncLocalTracks(): void {
    const active = this.pttActive && !this.muted;
    if (!this.localStream) return;
    for (const track of this.localStream.getAudioTracks()) {
      track.enabled = active;
    }
  }

  async setPushToTalk(active: boolean): Promise<void> {
    if (this.destroyed) return;
    if (active) {
      this.pttActive = true;
      await this.ensureMicrophone();
      if (this.permission === 'denied' || this.permission === 'unavailable') {
        this.pttActive = false;
      }
    } else {
      this.pttActive = false;
    }
    this.syncLocalTracks();
    this.emitState();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.syncLocalTracks();
    for (const ch of this.peers.values()) {
      ch.audioEl.muted = muted || ch.lastVolume <= 0.01;
    }
    this.emitState();
  }

  private createPeerChannel(peerId: string): PeerChannel | null {
    if (typeof RTCPeerConnection === 'undefined' || this.destroyed) {
      return null;
    }
    const existing = this.peers.get(peerId);
    if (existing) return existing;

    const pc = new RTCPeerConnection(RTC_CONFIG);
    const audioEl = document.createElement('audio');
    audioEl.autoplay = true;
    audioEl.setAttribute('playsinline', 'true');
    audioEl.volume = 0;
    audioEl.muted = true;

    const channel: PeerChannel = {
      pc,
      audioEl,
      pendingIce: [],
      remoteDescSet: false,
      lastVolume: 0,
    };

    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        pc.addTrack(track, this.localStream);
      }
    } else {
      pc.addTransceiver('audio', { direction: 'recvonly' });
    }

    pc.onicecandidate = (ev) => {
      if (ev.candidate && !this.destroyed) {
        this.sendSignal({
          targetPlayerId: peerId,
          type: 'ice',
          candidate: ev.candidate.toJSON(),
        });
      }
    };

    pc.ontrack = (ev) => {
      const [remoteStream] = ev.streams;
      if (remoteStream) {
        audioEl.srcObject = remoteStream;
      } else {
        const ms = new MediaStream([ev.track]);
        audioEl.srcObject = ms;
      }
      void audioEl.play().catch(() => undefined);
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        this.removePeer(peerId);
      } else {
        this.emitState();
      }
    };

    this.peers.set(peerId, channel);
    return channel;
  }

  private async createAndSendOffer(
    peerId: string,
    pc: RTCPeerConnection,
  ): Promise<void> {
    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      this.sendSignal({
        targetPlayerId: peerId,
        type: 'offer',
        sdp: pc.localDescription ?? offer,
      });
    } catch {
      // Ignore transient signaling race
    }
  }

  syncPeers(activePeerIds: string[]): void {
    if (this.destroyed || typeof RTCPeerConnection === 'undefined') return;
    const activeSet = new Set(activePeerIds);

    for (const existingId of [...this.peers.keys()]) {
      if (!activeSet.has(existingId)) {
        this.removePeer(existingId);
      }
    }

    for (const peerId of activeSet) {
      if (!peerId || peerId === this.localPlayerId) continue;
      if (this.peers.has(peerId)) continue;
      const ch = this.createPeerChannel(peerId);
      if (ch && this.localPlayerId && this.localPlayerId < peerId) {
        void this.createAndSendOffer(peerId, ch.pc);
      }
    }
  }

  async handleSignal(signal: VoiceSignalPayload): Promise<void> {
    if (this.destroyed) return;
    const peerId = signal.fromPlayerId;
    if (!peerId || peerId === this.localPlayerId) return;

    const ch = this.createPeerChannel(peerId);
    if (!ch) return;

    try {
      if (signal.type === 'offer' && signal.sdp) {
        await ch.pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
        ch.remoteDescSet = true;
        for (const cand of ch.pendingIce) {
          await ch.pc.addIceCandidate(new RTCIceCandidate(cand));
        }
        ch.pendingIce = [];
        const answer = await ch.pc.createAnswer();
        await ch.pc.setLocalDescription(answer);
        this.sendSignal({
          targetPlayerId: peerId,
          type: 'answer',
          sdp: ch.pc.localDescription ?? answer,
        });
      } else if (signal.type === 'answer' && signal.sdp) {
        await ch.pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
        ch.remoteDescSet = true;
        for (const cand of ch.pendingIce) {
          await ch.pc.addIceCandidate(new RTCIceCandidate(cand));
        }
        ch.pendingIce = [];
      } else if (signal.type === 'ice' && signal.candidate) {
        if (ch.remoteDescSet) {
          await ch.pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
        } else {
          ch.pendingIce.push(signal.candidate);
        }
      }
    } catch {
      // Ignore malformed/out-of-order signaling frames
    }
  }

  updateDistances(
    localPos: { x: number; z: number },
    peerPositions: Map<string, { x: number; z: number }>,
  ): void {
    for (const [peerId, ch] of this.peers.entries()) {
      const pos = peerPositions.get(peerId);
      const vol = pos
        ? computeProximityVolume(
            Math.hypot(pos.x - localPos.x, pos.z - localPos.z),
          )
        : 0;
      ch.lastVolume = vol;
      ch.audioEl.volume = this.muted ? 0 : vol;
      ch.audioEl.muted = this.muted || vol <= 0.01;
    }
  }

  removePeer(peerId: string): void {
    const ch = this.peers.get(peerId);
    if (!ch) return;
    this.peers.delete(peerId);
    ch.audioEl.pause();
    ch.audioEl.srcObject = null;
    ch.pc.close();
    this.emitState();
  }

  destroy(): void {
    this.destroyed = true;
    for (const peerId of [...this.peers.keys()]) {
      this.removePeer(peerId);
    }
    if (this.localStream) {
      this.localStream.getTracks().forEach((t) => t.stop());
      this.localStream = null;
    }
    this.pttActive = false;
  }
}
