import { describe, expect, it, vi } from 'vitest';
import {
  DarkroomAudioEngine,
  type AudioBufferLike,
  type AudioBufferSourceNodeLike,
  type AudioContextLike,
  type AudioParamLike,
  type BiquadFilterNodeLike,
  type GainNodeLike,
  type OscillatorNodeLike,
} from '../../src/audio/darkroomAudio';
import { useSessionStore } from '../../src/state/sessionStore';

function createMockParam(initial = 0): AudioParamLike & { events: Array<[string, number, number]> } {
  const events: Array<[string, number, number]> = [];
  const param = {
    value: initial,
    events,
    setValueAtTime(value: number, startTime: number) {
      param.value = value;
      events.push(['set', value, startTime]);
      return param;
    },
    linearRampToValueAtTime(value: number, endTime: number) {
      param.value = value;
      events.push(['linear', value, endTime]);
      return param;
    },
    exponentialRampToValueAtTime(value: number, endTime: number) {
      param.value = value;
      events.push(['exp', value, endTime]);
      return param;
    },
  };
  return param;
}

function createMockAudioContext() {
  const oscillators: Array<
    OscillatorNodeLike & {
      frequency: ReturnType<typeof createMockParam>;
      started: boolean;
      stopped: boolean;
    }
  > = [];
  const bufferSources: Array<AudioBufferSourceNodeLike & { started: boolean; stopped: boolean; disconnected: boolean }> = [];
  const filters: BiquadFilterNodeLike[] = [];
  const gains: Array<GainNodeLike & { gain: ReturnType<typeof createMockParam> }> = [];
  const createdBuffers: AudioBufferLike[] = [];
  const resume = vi.fn(() => {
    ctx.state = 'running';
  });
  const close = vi.fn(() => {
    ctx.state = 'closed';
  });

  const ctx: AudioContextLike & { state: string } = {
    currentTime: 1.0,
    sampleRate: 44100,
    state: 'suspended',
    destination: { connect: vi.fn(), disconnect: vi.fn() },
    resume,
    close,
    createGain() {
      const node = {
        gain: createMockParam(1),
        connect: vi.fn((dest) => dest),
        disconnect: vi.fn(),
      };
      gains.push(node);
      return node;
    },
    createOscillator() {
      const node = {
        type: 'sine' as OscillatorType,
        frequency: createMockParam(440),
        started: false,
        stopped: false,
        connect: vi.fn((dest) => dest),
        disconnect: vi.fn(),
        start: vi.fn(() => {
          node.started = true;
        }),
        stop: vi.fn(() => {
          node.stopped = true;
        }),
      };
      oscillators.push(node);
      return node;
    },
    createBiquadFilter() {
      const node: BiquadFilterNodeLike = {
        type: 'lowpass',
        frequency: createMockParam(1000),
        Q: createMockParam(1),
        connect: vi.fn((dest) => dest),
        disconnect: vi.fn(),
      };
      filters.push(node);
      return node;
    },
    createBuffer(_channels: number, length: number) {
      const data = new Float32Array(length);
      const buf: AudioBufferLike = { getChannelData: () => data };
      createdBuffers.push(buf);
      return buf;
    },
    createBufferSource() {
      const node = {
        buffer: null as AudioBufferLike | null,
        loop: false,
        started: false,
        stopped: false,
        disconnected: false,
        connect: vi.fn((dest) => dest),
        disconnect: vi.fn(() => {
          node.disconnected = true;
        }),
        start: vi.fn(() => {
          node.started = true;
        }),
        stop: vi.fn(() => {
          node.stopped = true;
        }),
      };
      bufferSources.push(node);
      return node;
    },
  };

  return { ctx, oscillators, bufferSources, filters, gains, createdBuffers, resume, close };
}

describe('DarkroomAudioEngine', () => {
  it('non crea AudioContext finche e disabilitato', () => {
    const factory = vi.fn(() => createMockAudioContext().ctx);
    const engine = new DarkroomAudioEngine({ createContext: factory });

    expect(engine.isEnabled()).toBe(false);
    engine.playTimerTick();
    engine.playTimerBell();
    engine.playShutterClick();
    engine.playBathSplash('developer');
    engine.setAmbientHum(true);

    expect(factory).not.toHaveBeenCalled();
  });

  it('sblocca il contesto e regola il master gain con clamp del volume', () => {
    const mock = createMockAudioContext();
    const engine = new DarkroomAudioEngine({
      volume: 1.8,
      createContext: () => mock.ctx,
    });

    expect(engine.getVolume()).toBe(1);
    engine.setEnabled(true);
    expect(mock.resume).toHaveBeenCalledTimes(1);
    expect(mock.gains[0].gain.value).toBe(1);

    engine.setVolume(-0.4);
    expect(engine.getVolume()).toBe(0);
    expect(mock.gains[0].gain.value).toBe(0);

    engine.setVolume(0.45);
    expect(engine.getVolume()).toBe(0.45);
    expect(mock.gains[0].gain.value).toBe(0.45);
  });

  it('sintetizza tick normale e accentato con frequenze distinte', () => {
    const mock = createMockAudioContext();
    const engine = new DarkroomAudioEngine({ enabled: true, createContext: () => mock.ctx });

    engine.playTimerTick(false);
    engine.playTimerTick(true);

    expect(mock.oscillators).toHaveLength(2);
    expect(mock.oscillators[0].frequency.events[0][1]).toBe(940);
    expect(mock.oscillators[1].frequency.events[0][1]).toBe(1320);
    expect(mock.oscillators.every((o) => o.started && o.stopped)).toBe(true);
  });

  it('sintetizza campanello di fine sviluppo con 3 armoniche', () => {
    const mock = createMockAudioContext();
    const engine = new DarkroomAudioEngine({ enabled: true, createContext: () => mock.ctx });

    engine.playTimerBell();
    expect(mock.oscillators).toHaveLength(3);
    expect(mock.oscillators.every((o) => o.type === 'sine' && o.started && o.stopped)).toBe(true);
  });

  it('sintetizza shutter click e bath splash riusando il buffer di rumore rosa', () => {
    const mock = createMockAudioContext();
    const engine = new DarkroomAudioEngine({ enabled: true, createContext: () => mock.ctx });

    engine.playShutterClick();
    engine.playBathSplash('developer');
    engine.playBathSplash('stop');
    engine.playBathSplash('fixer');
    engine.playBathSplash('washed');

    expect(mock.createdBuffers).toHaveLength(1);
    expect(mock.bufferSources).toHaveLength(5);
    expect(mock.oscillators).toHaveLength(1); // corpo risonante dello shutter click
  });

  it('gestisce sottofondo ambient loop senza duplicazioni e si ferma su disabilitazione', () => {
    const mock = createMockAudioContext();
    const engine = new DarkroomAudioEngine({ enabled: true, createContext: () => mock.ctx });

    engine.setAmbientHum(true);
    engine.setAmbientHum(true);
    expect(mock.bufferSources).toHaveLength(1);
    expect(mock.bufferSources[0].loop).toBe(true);
    expect(mock.bufferSources[0].started).toBe(true);

    engine.setEnabled(false);
    expect(mock.bufferSources[0].stopped).toBe(true);
    expect(mock.bufferSources[0].disconnected).toBe(true);
  });

  it('chiude il contesto in dispose e ignora chiamate successive', () => {
    const mock = createMockAudioContext();
    const engine = new DarkroomAudioEngine({ enabled: true, createContext: () => mock.ctx });

    engine.playTimerTick();
    engine.dispose();
    expect(mock.close).toHaveBeenCalledTimes(1);

    engine.playTimerTick();
    expect(mock.oscillators).toHaveLength(1);
  });

  it('non sintetizza eventi quando il volume e a zero', () => {
    const mock = createMockAudioContext();
    const engine = new DarkroomAudioEngine({
      enabled: true,
      volume: 0,
      createContext: () => mock.ctx,
    });

    engine.playTimerTick();
    engine.playTimerBell();
    engine.playShutterClick();
    engine.playBathSplash('washed');

    expect(mock.oscillators).toHaveLength(0);
    expect(mock.bufferSources).toHaveLength(0);
  });
});

describe('sessionStore audio preferences', () => {
  it('parte disabilitato e permette toggle e clamp del volume', () => {
    const store = useSessionStore.getState();
    store.setAudioEnabled(false);
    store.setAudioVolume(0.6);

    expect(useSessionStore.getState().audioEnabled).toBe(false);
    expect(useSessionStore.getState().audioVolume).toBe(0.6);

    store.toggleAudio();
    expect(useSessionStore.getState().audioEnabled).toBe(true);

    store.setAudioVolume(2);
    expect(useSessionStore.getState().audioVolume).toBe(1);

    store.setAudioVolume(-1);
    expect(useSessionStore.getState().audioVolume).toBe(0);

    store.setAudioEnabled(false);
    store.setAudioVolume(0.6);
  });
});
