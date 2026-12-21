import type { BathStage } from '../engine/webglPipeline';

export interface AudioParamLike {
  value: number;
  setValueAtTime(value: number, startTime: number): AudioParamLike;
  linearRampToValueAtTime(value: number, endTime: number): AudioParamLike;
  exponentialRampToValueAtTime(value: number, endTime: number): AudioParamLike;
}

export interface AudioNodeLike {
  connect(destination: AudioNodeLike): AudioNodeLike;
  disconnect(): void;
}

export interface GainNodeLike extends AudioNodeLike {
  gain: AudioParamLike;
}

export interface OscillatorNodeLike extends AudioNodeLike {
  type: OscillatorType;
  frequency: AudioParamLike;
  start(when?: number): void;
  stop(when?: number): void;
}

export interface BiquadFilterNodeLike extends AudioNodeLike {
  type: BiquadFilterType;
  frequency: AudioParamLike;
  Q: AudioParamLike;
}

export interface AudioBufferLike {
  getChannelData(channel: number): Float32Array;
}

export interface AudioBufferSourceNodeLike extends AudioNodeLike {
  buffer: AudioBufferLike | null;
  loop: boolean;
  start(when?: number): void;
  stop(when?: number): void;
}

export interface AudioContextLike {
  readonly currentTime: number;
  readonly sampleRate: number;
  readonly state: AudioContextState | string;
  readonly destination: AudioNodeLike;
  resume(): Promise<void> | void;
  close(): Promise<void> | void;
  createGain(): GainNodeLike;
  createOscillator(): OscillatorNodeLike;
  createBiquadFilter(): BiquadFilterNodeLike;
  createBuffer(numberOfChannels: number, length: number, sampleRate: number): AudioBufferLike;
  createBufferSource(): AudioBufferSourceNodeLike;
}

export interface DarkroomAudioOptions {
  enabled?: boolean;
  volume?: number;
  createContext?: () => AudioContextLike | null;
}

const MIN_EXP_VALUE = 0.0001;

function clampVolume(value: number): number {
  if (!Number.isFinite(value)) return 0.6;
  return Math.max(0, Math.min(1, value));
}

function defaultCreateAudioContext(): AudioContextLike | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    AudioContext?: new () => AudioContextLike;
    webkitAudioContext?: new () => AudioContextLike;
  };
  const Ctor = win.AudioContext ?? win.webkitAudioContext;
  if (!Ctor) return null;
  try {
    return new Ctor();
  } catch {
    return null;
  }
}

/**
 * Motore audio procedurale Web Audio API per la camera oscura.
 * Non richiede asset esterni: sintetizza tick meccanici, campana del timer,
 * click interruttori/otturatore, immersione in bacinella e un lieve sottofondo.
 */
export class DarkroomAudioEngine {
  private readonly createContext: () => AudioContextLike | null;
  private ctx: AudioContextLike | null = null;
  private masterGain: GainNodeLike | null = null;
  private noiseBuffer: AudioBufferLike | null = null;
  private ambientSource: AudioBufferSourceNodeLike | null = null;
  private ambientGain: GainNodeLike | null = null;
  private enabled: boolean;
  private volume: number;
  private disposed = false;

  constructor(options: DarkroomAudioOptions = {}) {
    this.enabled = options.enabled ?? false;
    this.volume = clampVolume(options.volume ?? 0.6);
    this.createContext = options.createContext ?? defaultCreateAudioContext;
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  getVolume(): number {
    return this.volume;
  }

  isSupported(): boolean {
    if (this.ctx) return true;
    if (typeof window === 'undefined') return false;
    const win = window as unknown as {
      AudioContext?: unknown;
      webkitAudioContext?: unknown;
    };
    return Boolean(win.AudioContext || win.webkitAudioContext);
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.stopAmbient();
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setValueAtTime(0, this.ctx.currentTime);
      }
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    this.masterGain.gain.setValueAtTime(this.volume, ctx.currentTime);
  }

  setVolume(volume: number): void {
    this.volume = clampVolume(volume);
    if (this.masterGain && this.ctx && this.enabled) {
      this.masterGain.gain.setValueAtTime(this.volume, this.ctx.currentTime);
    }
  }

  /** Sblocca l'AudioContext dentro un gesto utente e aggiorna il gain master. */
  unlock(): boolean {
    if (this.disposed || !this.enabled) return false;
    const ctx = this.ensureContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    return true;
  }

  /** Tick meccanico del timer da camera oscura (Gralab-style). */
  playTimerTick(accent = false): void {
    const ctx = this.getActiveContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(accent ? 1320 : 940, now);
    osc.frequency.exponentialRampToValueAtTime(accent ? 320 : 210, now + 0.035);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(accent ? 2200 : 1500, now);
    filter.Q.setValueAtTime(accent ? 3.2 : 2.4, now);

    const peak = accent ? 0.24 : 0.14;
    gain.gain.setValueAtTime(MIN_EXP_VALUE, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.002);
    gain.gain.exponentialRampToValueAtTime(MIN_EXP_VALUE, now + (accent ? 0.055 : 0.038));

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    osc.start(now);
    osc.stop(now + 0.065);
  }

  /** Campanello metallico di fine sviluppo (90 s). */
  playTimerBell(): void {
    const ctx = this.getActiveContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const partials: ReadonlyArray<{ freq: number; amp: number; decay: number }> = [
      { freq: 1046.5, amp: 0.24, decay: 1.35 },
      { freq: 2093.0, amp: 0.12, decay: 0.9 },
      { freq: 3136.0, amp: 0.06, decay: 0.55 },
    ];

    for (const p of partials) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(p.freq, now);

      gain.gain.setValueAtTime(MIN_EXP_VALUE, now);
      gain.gain.linearRampToValueAtTime(p.amp, now + 0.006);
      gain.gain.exponentialRampToValueAtTime(MIN_EXP_VALUE, now + p.decay);

      osc.connect(gain);
      gain.connect(this.masterGain);

      osc.start(now);
      osc.stop(now + p.decay + 0.02);
    }
  }

  /** Scatto breve tipo interruttore safelight / banco di lavoro. */
  playShutterClick(): void {
    const ctx = this.getActiveContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const noise = this.createNoiseSource(ctx);
    if (noise) {
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1900, now);
      filter.Q.setValueAtTime(1.8, now);

      gain.gain.setValueAtTime(MIN_EXP_VALUE, now);
      gain.gain.linearRampToValueAtTime(0.18, now + 0.002);
      gain.gain.exponentialRampToValueAtTime(MIN_EXP_VALUE, now + 0.032);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);

      noise.start(now);
      noise.stop(now + 0.04);
    }

    const body = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    body.type = 'sine';
    body.frequency.setValueAtTime(185, now);
    body.frequency.exponentialRampToValueAtTime(72, now + 0.045);

    bodyGain.gain.setValueAtTime(MIN_EXP_VALUE, now);
    bodyGain.gain.linearRampToValueAtTime(0.14, now + 0.003);
    bodyGain.gain.exponentialRampToValueAtTime(MIN_EXP_VALUE, now + 0.05);

    body.connect(bodyGain);
    bodyGain.connect(this.masterGain);

    body.start(now);
    body.stop(now + 0.055);
  }

  /** Suono di immersione della carta in bacinella chimica. */
  playBathSplash(stage: BathStage): void {
    const ctx = this.getActiveContext();
    if (!ctx || !this.masterGain) return;
    const noise = this.createNoiseSource(ctx);
    if (!noise) return;

    const now = ctx.currentTime;
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    const profiles: Record<BathStage, { startHz: number; endHz: number; dur: number; peak: number }> = {
      developer: { startHz: 720, endHz: 340, dur: 0.34, peak: 0.2 },
      stop: { startHz: 1150, endHz: 460, dur: 0.24, peak: 0.16 },
      fixer: { startHz: 840, endHz: 380, dur: 0.38, peak: 0.18 },
      washed: { startHz: 1320, endHz: 620, dur: 0.45, peak: 0.22 },
    };
    const p = profiles[stage];

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(p.startHz, now);
    filter.frequency.exponentialRampToValueAtTime(p.endHz, now + p.dur);
    filter.Q.setValueAtTime(1.1, now);

    gain.gain.setValueAtTime(MIN_EXP_VALUE, now);
    gain.gain.linearRampToValueAtTime(p.peak, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(MIN_EXP_VALUE, now + p.dur);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    noise.start(now);
    noise.stop(now + p.dur + 0.02);
  }

  /** Avvia/ferma il lieve sottofondo d'aria/acqua della camera oscura. */
  setAmbientHum(active: boolean): void {
    if (!active || !this.enabled || this.disposed) {
      this.stopAmbient();
      return;
    }
    if (this.ambientSource) return;

    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const noise = this.createNoiseSource(ctx);
    if (!noise) return;
    noise.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(290, ctx.currentTime);
    filter.Q.setValueAtTime(0.7, ctx.currentTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(MIN_EXP_VALUE, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.035, ctx.currentTime + 0.4);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    noise.start(ctx.currentTime);

    this.ambientSource = noise;
    this.ambientGain = gain;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopAmbient();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.masterGain = null;
      this.noiseBuffer = null;
    }
  }

  private ensureContext(): AudioContextLike | null {
    if (this.disposed) return null;
    if (!this.ctx) {
      this.ctx = this.createContext();
      if (!this.ctx) return null;
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(this.enabled ? this.volume : 0, this.ctx.currentTime);
      this.masterGain.connect(this.ctx.destination);
    }
    return this.ctx;
  }

  private getActiveContext(): AudioContextLike | null {
    if (this.disposed || !this.enabled || this.volume <= 0) return null;
    const ctx = this.ensureContext();
    if (!ctx) return null;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    return ctx;
  }

  private createNoiseSource(ctx: AudioContextLike): AudioBufferSourceNodeLike | null {
    if (!this.noiseBuffer) {
      const length = Math.max(1, Math.floor(ctx.sampleRate * 1.5));
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      // Rumore rosa semplificato (piu caldo del white noise per acqua e aspiratore)
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.950 * b2 + white * 0.048;
        data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.18) * 1.8));
      }
      this.noiseBuffer = buffer;
    }
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    return source;
  }

  private stopAmbient(): void {
    if (!this.ambientSource) return;
    try {
      this.ambientSource.stop();
    } catch {
      // Alcuni browser lanciano se la sorgente non e mai partita o e gia ferma
    }
    this.ambientSource.disconnect();
    this.ambientGain?.disconnect();
    this.ambientSource = null;
    this.ambientGain = null;
  }
}

let sharedAudioEngine: DarkroomAudioEngine | null = null;

export function getDarkroomAudioEngine(): DarkroomAudioEngine {
  if (!sharedAudioEngine) {
    sharedAudioEngine = new DarkroomAudioEngine();
  }
  return sharedAudioEngine;
}
