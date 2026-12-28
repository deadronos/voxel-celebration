import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SoundEngine } from '@/utils/soundEngine';

function createFakeParam() {
  return {
    value: 0,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
    setTargetAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
  };
}

function createFakeNode() {
  return {
    connect: vi.fn(),
    disconnect: vi.fn(),
  };
}

function createMockAudioContext() {
  const sources: Array<{
    buffer: unknown;
    loop: boolean;
    onended: (() => void) | null;
    start: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
  }> = [];
  const oscillators: Array<{
    type: string;
    frequency: ReturnType<typeof createFakeParam>;
    onended: (() => void) | null;
    start: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
  }> = [];
  const panners: Array<{
    pan: ReturnType<typeof createFakeParam>;
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
  }> = [];
  const gains: Array<{
    gain: ReturnType<typeof createFakeParam>;
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
  }> = [];

  const ctx = {
    currentTime: 0,
    sampleRate: 44100,
    state: 'suspended' as AudioContextState,
    destination: createFakeNode(),
    resume: vi.fn(() => {
      ctx.state = 'running';
      return Promise.resolve();
    }),
    close: vi.fn(() => Promise.resolve()),
    createGain: vi.fn(() => {
      const node = { ...createFakeNode(), gain: createFakeParam() };
      gains.push(node);
      return node;
    }),
    createDynamicsCompressor: vi.fn(() => ({
      ...createFakeNode(),
      threshold: createFakeParam(),
      knee: createFakeParam(),
      ratio: createFakeParam(),
      attack: createFakeParam(),
      release: createFakeParam(),
    })),
    createBuffer: vi.fn((channels: number, length: number, sampleRate: number) => ({
      channels,
      length,
      sampleRate,
      getChannelData: () => new Float32Array(length),
    })),
    createBufferSource: vi.fn(() => {
      const node = {
        ...createFakeNode(),
        buffer: null as unknown,
        loop: false,
        onended: null as (() => void) | null,
        start: vi.fn(),
        stop: vi.fn(),
      };
      sources.push(node);
      return node;
    }),
    createBiquadFilter: vi.fn(() => ({
      ...createFakeNode(),
      type: 'lowpass',
      frequency: createFakeParam(),
      Q: createFakeParam(),
    })),
    createOscillator: vi.fn(() => {
      const node = {
        ...createFakeNode(),
        type: 'sine',
        frequency: createFakeParam(),
        onended: null as (() => void) | null,
        start: vi.fn(),
        stop: vi.fn(),
      };
      oscillators.push(node);
      return node;
    }),
    createStereoPanner: vi.fn(() => {
      const node = { ...createFakeNode(), pan: createFakeParam() };
      panners.push(node);
      return node;
    }),
  };

  return { ctx, sources, oscillators, panners, gains };
}

describe('SoundEngine', () => {
  const originalAudioContext = (window as unknown as { AudioContext?: unknown }).AudioContext;
  const originalWebkitAudioContext = (window as unknown as { webkitAudioContext?: unknown })
    .webkitAudioContext;

  beforeEach(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    vi.useFakeTimers();
  });

  afterEach(() => {
    Object.defineProperty(window, 'AudioContext', {
      configurable: true,
      writable: true,
      value: originalAudioContext,
    });
    Object.defineProperty(window, 'webkitAudioContext', {
      configurable: true,
      writable: true,
      value: originalWebkitAudioContext,
    });
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('stays muted by default and lazily creates AudioContext only when unmuted', () => {
    const mock = createMockAudioContext();
    const AudioCtxCtor = vi.fn(function AudioContextMock() {
      return mock.ctx;
    });
    Object.defineProperty(window, 'AudioContext', {
      configurable: true,
      writable: true,
      value: AudioCtxCtor,
    });

    const engine = new SoundEngine();
    expect(engine.isMuted()).toBe(true);
    engine.playLaunch(0, false);
    engine.playBurst(0, false, 'peony');
    expect(AudioCtxCtor).not.toHaveBeenCalled();

    engine.setMuted(false);
    expect(AudioCtxCtor).toHaveBeenCalledTimes(1);
    expect(mock.ctx.resume).toHaveBeenCalledTimes(1);
    expect(mock.ctx.createDynamicsCompressor).toHaveBeenCalledTimes(1);
    expect(mock.ctx.createBuffer).toHaveBeenCalledTimes(1);

    // Wind loop started (1 buffer source + 1 LFO oscillator)
    expect(mock.sources.length).toBe(1);
    expect(mock.sources[0].loop).toBe(true);
    expect(mock.oscillators.length).toBe(1);

    engine.dispose();
    expect(mock.ctx.close).toHaveBeenCalledTimes(1);
  });

  it('throttles playLaunch and playBurst and clamps stereo pan to [-1, 1]', () => {
    const mock = createMockAudioContext();
    Object.defineProperty(window, 'AudioContext', {
      configurable: true,
      writable: true,
      value: vi.fn(function AudioContextMock() {
        return mock.ctx;
      }),
    });

    const engine = new SoundEngine();
    engine.setMuted(false);

    const baseSources = mock.sources.length;
    engine.playLaunch(100, false); // pan clamped to +1
    expect(mock.sources.length).toBe(baseSources + 1);
    expect(mock.panners[0].pan.setValueAtTime).toHaveBeenCalledWith(1, 0);

    // Within 60ms throttle window -> skipped
    vi.advanceTimersByTime(30);
    engine.playLaunch(-100, false);
    expect(mock.sources.length).toBe(baseSources + 1);

    // Past 60ms throttle window -> fires
    vi.advanceTimersByTime(40);
    engine.playLaunch(-100, true);
    expect(mock.sources.length).toBe(baseSources + 2);
    expect(mock.panners[1].pan.setValueAtTime).toHaveBeenCalledWith(-1, 0);

    const afterLaunchSources = mock.sources.length;
    engine.playBurst(0, true, 'strobe');
    const burstSourcesAdded = mock.sources.length - afterLaunchSources;
    expect(burstSourcesAdded).toBeGreaterThanOrEqual(6); // boom + 5..6 crackle pops

    // Throttled within 70ms
    vi.advanceTimersByTime(40);
    engine.playBurst(0, false, 'peony');
    expect(mock.sources.length).toBe(afterLaunchSources + burstSourcesAdded);

    engine.dispose();
  });

  it('pauses wind and ducks gain on visibilitychange hidden and cleans up on mute/dispose', () => {
    const mock = createMockAudioContext();
    Object.defineProperty(window, 'AudioContext', {
      configurable: true,
      writable: true,
      value: vi.fn(function AudioContextMock() {
        return mock.ctx;
      }),
    });

    const engine = new SoundEngine();
    engine.setMuted(false);
    expect(mock.sources).toHaveLength(1);

    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(mock.sources[0].stop).toHaveBeenCalledTimes(1);

    // While hidden, new sounds are suppressed
    engine.playLaunch(0, false);
    expect(mock.sources).toHaveLength(1);

    // Returning visible while unmuted restarts wind
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(mock.sources).toHaveLength(2);

    // Muting stops wind
    engine.setMuted(true);
    expect(mock.sources[1].stop).toHaveBeenCalledTimes(1);

    // Dispose removes listener and closes context
    const removeSpy = vi.spyOn(document, 'removeEventListener');
    engine.dispose();
    expect(removeSpy).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
  });

  it('keeps stereo panner connected until all burst and launch sources end', () => {
    const mock = createMockAudioContext();
    Object.defineProperty(window, 'AudioContext', {
      configurable: true,
      writable: true,
      value: vi.fn(function AudioContextMock() {
        return mock.ctx;
      }),
    });

    const engine = new SoundEngine();
    engine.setMuted(false);

    const sourcesBefore = mock.sources.length;
    const oscsBefore = mock.oscillators.length;
    engine.playBurst(10, true, 'peony');

    const panner = mock.panners[0];
    const burstSources = mock.sources.slice(sourcesBefore);
    const burstSub = mock.oscillators[oscsBefore];
    const [boom, ...pops] = burstSources;

    // Even after every crackle pop and sub-thump ends, the panner must stay connected for the boom tail
    for (const pop of pops) {
      pop.onended?.();
    }
    burstSub.onended?.();
    expect(panner.disconnect).not.toHaveBeenCalled();

    // Once the final source (boom) finishes, the panner disconnects cleanly
    boom.onended?.();
    expect(panner.disconnect).toHaveBeenCalledTimes(1);

    // Same ref-counted safety for playLaunch regardless of node end order
    vi.advanceTimersByTime(100);
    const launchSourcesBefore = mock.sources.length;
    const launchOscsBefore = mock.oscillators.length;
    engine.playLaunch(-5, false);

    const launchPanner = mock.panners[1];
    mock.oscillators[launchOscsBefore].onended?.();
    expect(launchPanner.disconnect).not.toHaveBeenCalled();
    mock.sources[launchSourcesBefore].onended?.();
    expect(launchPanner.disconnect).toHaveBeenCalledTimes(1);

    engine.dispose();
  });

  it('no-ops gracefully when Web Audio API is unavailable', () => {
    Object.defineProperty(window, 'AudioContext', {
      configurable: true,
      writable: true,
      value: undefined,
    });
    Object.defineProperty(window, 'webkitAudioContext', {
      configurable: true,
      writable: true,
      value: undefined,
    });

    const engine = new SoundEngine();
    expect(() => engine.setMuted(false)).not.toThrow();
    expect(() => engine.playLaunch(0, true)).not.toThrow();
    expect(() => engine.playBurst(0, true, 'willow')).not.toThrow();
    expect(() => engine.dispose()).not.toThrow();
  });
});
