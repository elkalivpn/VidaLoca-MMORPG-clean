'use client';

/**
 * Procedural Spanish Urban Radio synthesizer (Web Audio API).
 * Zero external copyrighted audio files — 100% real-time synthesis.
 */

export type RadioStationId =
  'OFF' | 'MADRID_TRAP' | 'IBIZA_TECHNO' | 'COSTA_LOUNGE' | 'POLICE_SCANNER';

export interface RadioStationMeta {
  id: RadioStationId;
  name: string;
  freq: string;
  shortLabel: string;
  color: string;
}

export const RADIO_STATIONS: RadioStationMeta[] = [
  {
    id: 'OFF',
    name: 'Radio Apagada',
    freq: '--.-',
    shortLabel: 'OFF',
    color: '#71717a',
  },
  {
    id: 'MADRID_TRAP',
    name: 'Madrid Trap 94.5',
    freq: '94.5 FM',
    shortLabel: 'Madrid Trap',
    color: '#f59e0b',
  },
  {
    id: 'IBIZA_TECHNO',
    name: 'Ibiza Techno 101.2',
    freq: '101.2 FM',
    shortLabel: 'Ibiza Techno',
    color: '#38bdf8',
  },
  {
    id: 'COSTA_LOUNGE',
    name: 'Costa del Sol Lounge 88.9',
    freq: '88.9 FM',
    shortLabel: 'Costa Lounge',
    color: '#ec4899',
  },
  {
    id: 'POLICE_SCANNER',
    name: 'Scanner Policial',
    freq: 'CH 091',
    shortLabel: 'Scanner 091',
    color: '#ef4444',
  },
];

class UrbanRadioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private timerId: number | null = null;
  private station: RadioStationId = 'OFF';
  private volume = 0.24;
  private step = 0;
  private listeners = new Set<(station: RadioStationId) => void>();

  getStation(): RadioStationId {
    return this.station;
  }

  getVolume(): number {
    return this.volume;
  }

  subscribe(cb: (station: RadioStationId) => void): () => void {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  private notify(): void {
    for (const cb of this.listeners) {
      cb(this.station);
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctx) return null;
    try {
      if (!this.ctx || this.ctx.state === 'closed') {
        this.ctx = new Ctx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.volume;
        this.masterGain.connect(this.ctx.destination);
        this.noiseBuffer = null;
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => undefined);
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 1.2);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      ch[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
    return buf;
  }

  setVolume(val: number): void {
    this.volume = Math.max(0, Math.min(0.8, val));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.volume,
        this.ctx.currentTime,
        0.04,
      );
    }
  }

  setStation(next: RadioStationId): void {
    if (next === this.station) return;
    if (next === 'OFF') {
      this.stop();
      return;
    }
    this.play(next);
  }

  play(station: Exclude<RadioStationId, 'OFF'>): void {
    this.clearLoop();
    this.station = station;
    this.step = 0;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) {
      this.notify();
      return;
    }

    // Subtle FM tuning static click on switch
    this.triggerNoiseBurst(ctx, 0.08, 1800, 'bandpass', 2.4, 0.09);

    const intervalMs =
      station === 'MADRID_TRAP'
        ? 110
        : station === 'IBIZA_TECHNO'
          ? 117
          : station === 'COSTA_LOUNGE'
            ? 156
            : 260;

    this.tickStation();
    this.timerId = window.setInterval(() => {
      this.tickStation();
    }, intervalMs);

    this.notify();
  }

  stop(): void {
    this.clearLoop();
    this.station = 'OFF';
    this.notify();
  }

  private clearLoop(): void {
    if (this.timerId !== null && typeof window !== 'undefined') {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  private tickStation(): void {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain || ctx.state !== 'running') return;
    const s = this.step++;

    if (this.station === 'MADRID_TRAP') {
      this.tickMadridTrap(ctx, s);
    } else if (this.station === 'IBIZA_TECHNO') {
      this.tickIbizaTechno(ctx, s);
    } else if (this.station === 'COSTA_LOUNGE') {
      this.tickCostaLounge(ctx, s);
    } else if (this.station === 'POLICE_SCANNER') {
      this.tickPoliceScanner(ctx, s);
    }
  }

  private triggerKick(
    ctx: AudioContext,
    startFreq: number,
    endFreq: number,
    duration: number,
    gainPeak: number,
  ): void {
    if (!this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration * 0.7);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private triggerSynthNote(
    ctx: AudioContext,
    freq: number,
    duration: number,
    type: OscillatorType,
    gainPeak: number,
    filterFreq = 2600,
  ): void {
    if (!this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(filterFreq, now);
    filter.Q.setValueAtTime(2.2, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private triggerNoiseBurst(
    ctx: AudioContext,
    duration: number,
    freq: number,
    filterType: BiquadFilterType,
    q: number,
    gainPeak: number,
  ): void {
    if (!this.masterGain) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, now);
    filter.Q.setValueAtTime(q, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  private tickMadridTrap(ctx: AudioContext, s: number): void {
    const pos = s % 16;
    // 808 Sub Kick pattern
    if (pos === 0 || pos === 6 || pos === 10 || s % 32 === 30) {
      this.triggerKick(ctx, 118, 38, 0.34, 0.55);
    }
    // Crisp trap snare on beat 3 (pos 8)
    if (pos === 8) {
      this.triggerNoiseBurst(ctx, 0.14, 1900, 'bandpass', 1.4, 0.25);
      this.triggerSynthNote(ctx, 185, 0.09, 'triangle', 0.16, 1200);
    }
    // Hi-hat rolls
    if (pos % 2 === 0 || pos === 11 || pos === 13 || pos === 15) {
      this.triggerNoiseBurst(ctx, 0.045, 7600, 'highpass', 1.2, 0.09);
    }
    // Dark Phrygian minor bell/pluck melody (D minor / F / Bb / A)
    const melody = [
      293.66, 0, 349.23, 0, 440, 0, 466.16, 0, 349.23, 0, 311.13, 0, 293.66, 0,
      220, 0,
    ];
    const note = melody[pos];
    if (note > 0) {
      this.triggerSynthNote(ctx, note, 0.28, 'sawtooth', 0.11, 1450);
    }
  }

  private tickIbizaTechno(ctx: AudioContext, s: number): void {
    const pos = s % 16;
    // Driving 4-on-the-floor kick
    if (pos % 4 === 0) {
      this.triggerKick(ctx, 145, 44, 0.22, 0.58);
    }
    // Off-beat open hi-hat
    if (pos % 4 === 2) {
      this.triggerNoiseBurst(ctx, 0.11, 6800, 'highpass', 1.5, 0.14);
    }
    // Clap on 4 & 12
    if (pos === 4 || pos === 12) {
      this.triggerNoiseBurst(ctx, 0.1, 2200, 'bandpass', 1.6, 0.2);
    }
    // Acid rolling bassline with sweeping filter cutoff
    const bassNotes = [55, 55, 110, 55, 65.41, 55, 82.41, 73.42];
    const cutoff = 500 + Math.abs(Math.sin(s * 0.12)) * 1800;
    this.triggerSynthNote(
      ctx,
      bassNotes[pos % bassNotes.length],
      0.11,
      'sawtooth',
      0.16,
      cutoff,
    );
    // Hypnotic Ibiza chord stab every 8 steps
    if (pos === 0 || pos === 6) {
      this.triggerSynthNote(ctx, 220, 0.22, 'square', 0.06, 2200);
      this.triggerSynthNote(ctx, 261.63, 0.22, 'square', 0.05, 2200);
      this.triggerSynthNote(ctx, 329.63, 0.22, 'square', 0.05, 2200);
    }
  }

  private tickCostaLounge(ctx: AudioContext, s: number): void {
    const pos = s % 16;
    // Soft Balearic kick
    if (pos === 0 || pos === 6 || pos === 8) {
      this.triggerKick(ctx, 90, 42, 0.22, 0.3);
    }
    // Gentle shaker
    if (pos % 2 === 1) {
      this.triggerNoiseBurst(ctx, 0.05, 5500, 'highpass', 1, 0.055);
    }
    // Warm electric piano / pad chords (Am7 -> Fmaj7 -> Dm7 -> Em7)
    if (pos === 0) {
      const bar = Math.floor(s / 16) % 4;
      const chords = [
        [220, 261.63, 329.63, 392],
        [174.61, 220, 261.63, 329.63],
        [146.83, 174.61, 220, 261.63],
        [164.81, 196, 246.94, 293.66],
      ];
      for (const f of chords[bar]) {
        this.triggerSynthNote(ctx, f, 0.9, 'triangle', 0.065, 1100);
      }
    }
    // Soft walking bass
    if (pos % 4 === 0) {
      const bar = Math.floor(s / 16) % 4;
      const roots = [110, 87.31, 73.42, 82.41];
      this.triggerSynthNote(ctx, roots[bar], 0.35, 'sine', 0.16, 400);
    }
  }

  private tickPoliceScanner(ctx: AudioContext, s: number): void {
    const pos = s % 20;
    // Background VHF static bed
    if (pos % 2 === 0) {
      this.triggerNoiseBurst(ctx, 0.24, 1450, 'bandpass', 2.8, 0.045);
    }
    // Dispatch Roger beep / alert tone
    if (pos === 0) {
      this.triggerSynthNote(ctx, 1080, 0.09, 'sine', 0.12, 3000);
    } else if (pos === 1) {
      this.triggerSynthNote(ctx, 1420, 0.08, 'sine', 0.11, 3000);
    }
    // Simulated voice burst chatter (narrow bandpass formant noise)
    if (pos >= 3 && pos <= 10 && pos % 2 === 1) {
      const formant = 700 + ((s * 173) % 900);
      this.triggerNoiseBurst(ctx, 0.19, formant, 'bandpass', 5.2, 0.14);
    }
    // Squelch tail
    if (pos === 11) {
      this.triggerNoiseBurst(ctx, 0.07, 2600, 'highpass', 1.4, 0.11);
    }
  }
}

export const urbanRadio = new UrbanRadioEngine();
