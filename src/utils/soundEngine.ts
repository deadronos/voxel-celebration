import type { ExplosionShape } from '@/types';

type AudioContextConstructor = typeof AudioContext;

type WindowWithWebkitAudio = {
  AudioContext?: AudioContextConstructor;
  webkitAudioContext?: AudioContextConstructor;
};

interface WindNodes {
  source: AudioBufferSourceNode;
  filter: BiquadFilterNode;
  gain: GainNode;
  lfo: OscillatorNode;
  lfoGain: GainNode;
}

const NOISE_DURATION_SECONDS = 2;
const MASTER_VOLUME = 0.72;
const LAUNCH_MIN_INTERVAL_MS = 60;
const BURST_MIN_INTERVAL_MS = 70;
const WORLD_PAN_DIVISOR = 22;

function getAudioContextConstructor(): AudioContextConstructor | null {
  if (typeof window === 'undefined') {
    return null;
  }

  const win = window as unknown as WindowWithWebkitAudio;
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

function nowMs(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function isDocumentHidden(): boolean {
  return typeof document !== 'undefined' && document.hidden === true;
}

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private windNodes: WindNodes | null = null;
  private muted = true;
  private visibilityListenerBound = false;
  private lastLaunchMs = -Infinity;
  private lastBurstMs = -Infinity;

  private readonly handleVisibilityChange = (): void => {
    if (!this.ctx || !this.masterGain) {
      return;
    }

    const hidden = isDocumentHidden();
    const now = this.ctx.currentTime;

    if (hidden) {
      this.stopWind();
      this.masterGain.gain.cancelScheduledValues?.(now);
      this.masterGain.gain.setTargetAtTime(0, now, 0.04);
    } else if (!this.muted) {
      if (this.ctx.state === 'suspended' && typeof this.ctx.resume === 'function') {
        void this.ctx.resume().catch(() => {});
      }
      this.masterGain.gain.cancelScheduledValues?.(now);
      this.masterGain.gain.setTargetAtTime(MASTER_VOLUME, now, 0.05);
      this.startWind();
    }
  };

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;

    if (muted) {
      this.stopWind();
      if (this.ctx && this.masterGain) {
        const now = this.ctx.currentTime;
        this.masterGain.gain.cancelScheduledValues?.(now);
        this.masterGain.gain.setTargetAtTime(0, now, 0.03);
      }
      return;
    }

    if (!this.ensureContext()) {
      return;
    }

    const ctx = this.ctx;
    const masterGain = this.masterGain;
    if (!ctx || !masterGain) {
      return;
    }

    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      void ctx.resume().catch(() => {});
    }

    if (isDocumentHidden()) {
      this.stopWind();
      masterGain.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
      return;
    }

    masterGain.gain.cancelScheduledValues?.(ctx.currentTime);
    masterGain.gain.setTargetAtTime(MASTER_VOLUME, ctx.currentTime, 0.05);
    this.startWind();
  }

  playLaunch(worldX = 0, isMega = false): void {
    if (this.muted || isDocumentHidden()) {
      return;
    }

    const tMs = nowMs();
    if (tMs - this.lastLaunchMs < LAUNCH_MIN_INTERVAL_MS) {
      return;
    }

    const ctx = this.ctx;
    const masterGain = this.masterGain;
    const noiseBuffer = this.noiseBuffer;
    if (!ctx || !masterGain || !noiseBuffer) {
      return;
    }

    this.lastLaunchMs = tMs;

    const now = ctx.currentTime;
    const duration = isMega ? 0.52 : 0.34;
    const out = this.createPannedDestination(ctx, masterGain, worldX);
    let remainingSources = 2;
    const releaseOut = () => {
      remainingSources -= 1;
      if (remainingSources === 0) {
        out.cleanup();
      }
    };

    // Band-pass filtered noise whoosh
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(isMega ? 2.4 : 3.2, now);
    filter.frequency.setValueAtTime(isMega ? 320 : 480, now);
    filter.frequency.exponentialRampToValueAtTime(isMega ? 1500 : 2100, now + duration);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.0001, now);
    noiseGain.gain.linearRampToValueAtTime(isMega ? 0.28 : 0.18, now + 0.04);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(out.input);
    noise.onended = () => {
      this.safeDisconnect(noise);
      this.safeDisconnect(filter);
      this.safeDisconnect(noiseGain);
      releaseOut();
    };
    noise.start(now, Math.random() * Math.max(0.1, NOISE_DURATION_SECONDS - duration), duration);
    noise.stop(now + duration + 0.02);

    // Rising whistle oscillator
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    const startFreq = isMega ? 220 : 380 + Math.random() * 140;
    const endFreq = isMega ? 860 : 1280 + Math.random() * 260;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration * 0.92);

    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(0.0001, now);
    oscGain.gain.linearRampToValueAtTime(isMega ? 0.11 : 0.065, now + 0.05);
    oscGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(oscGain);
    oscGain.connect(out.input);
    osc.onended = () => {
      this.safeDisconnect(osc);
      this.safeDisconnect(oscGain);
      releaseOut();
    };
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playBurst(worldX = 0, isMega = false, shape?: ExplosionShape): void {
    if (this.muted || isDocumentHidden()) {
      return;
    }

    const tMs = nowMs();
    if (tMs - this.lastBurstMs < BURST_MIN_INTERVAL_MS) {
      return;
    }

    const ctx = this.ctx;
    const masterGain = this.masterGain;
    const noiseBuffer = this.noiseBuffer;
    if (!ctx || !masterGain || !noiseBuffer) {
      return;
    }

    this.lastBurstMs = tMs;

    const now = ctx.currentTime;
    const boomDuration = isMega ? 0.95 : 0.58;
    const out = this.createPannedDestination(ctx, masterGain, worldX);
    const hasExtraCrackle = isMega || shape === 'strobe' || shape === 'willow';
    const popCount = hasExtraCrackle ? 5 + Math.floor(Math.random() * 2) : 3;
    let remainingSources = 2 + popCount;
    const releaseOut = () => {
      remainingSources -= 1;
      if (remainingSources === 0) {
        out.cleanup();
      }
    };

    // Low-pass filtered noise boom
    const boom = ctx.createBufferSource();
    boom.buffer = noiseBuffer;
    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.setValueAtTime(isMega ? 920 : 1150, now);
    lowpass.frequency.exponentialRampToValueAtTime(isMega ? 95 : 140, now + boomDuration);

    const boomGain = ctx.createGain();
    boomGain.gain.setValueAtTime(0.0001, now);
    boomGain.gain.linearRampToValueAtTime(isMega ? 0.65 : 0.42, now + 0.012);
    boomGain.gain.exponentialRampToValueAtTime(0.0001, now + boomDuration);

    boom.connect(lowpass);
    lowpass.connect(boomGain);
    boomGain.connect(out.input);
    boom.onended = () => {
      this.safeDisconnect(boom);
      this.safeDisconnect(lowpass);
      this.safeDisconnect(boomGain);
      releaseOut();
    };
    boom.start(now, Math.random() * 0.6, boomDuration);
    boom.stop(now + boomDuration + 0.03);

    // Pitched sub-thump drop
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(isMega ? 115 : 145, now);
    sub.frequency.exponentialRampToValueAtTime(isMega ? 32 : 46, now + (isMega ? 0.42 : 0.28));

    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.0001, now);
    subGain.gain.linearRampToValueAtTime(isMega ? 0.5 : 0.28, now + 0.008);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + (isMega ? 0.46 : 0.3));

    sub.connect(subGain);
    subGain.connect(out.input);
    sub.onended = () => {
      this.safeDisconnect(sub);
      this.safeDisconnect(subGain);
      releaseOut();
    };
    sub.start(now);
    sub.stop(now + (isMega ? 0.48 : 0.32));

    // Staggered high-pass crackle pops

    for (let i = 0; i < popCount; i++) {
      const popDelay = 0.08 + i * 0.075 + Math.random() * 0.09;
      const popDuration = 0.045 + Math.random() * 0.035;
      const popStart = now + popDelay;

      const pop = ctx.createBufferSource();
      pop.buffer = noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(1800 + Math.random() * 2200, popStart);

      const popGain = ctx.createGain();
      const peak = (isMega ? 0.16 : 0.11) * (1 - i / (popCount + 2));
      popGain.gain.setValueAtTime(0.0001, popStart);
      popGain.gain.linearRampToValueAtTime(peak, popStart + 0.005);
      popGain.gain.exponentialRampToValueAtTime(0.0001, popStart + popDuration);

      pop.connect(hp);
      hp.connect(popGain);
      popGain.connect(out.input);
      pop.onended = () => {
        this.safeDisconnect(pop);
        this.safeDisconnect(hp);
        this.safeDisconnect(popGain);
        releaseOut();
      };
      pop.start(popStart, Math.random() * 1.4, popDuration);
      pop.stop(popStart + popDuration + 0.02);
    }
  }

  dispose(): void {
    this.muted = true;
    this.stopWind();

    if (this.visibilityListenerBound && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
      this.visibilityListenerBound = false;
    }

    this.safeDisconnect(this.masterGain);
    this.safeDisconnect(this.compressor);

    const ctx = this.ctx;
    this.ctx = null;
    this.masterGain = null;
    this.compressor = null;
    this.noiseBuffer = null;
    this.lastLaunchMs = -Infinity;
    this.lastBurstMs = -Infinity;

    if (ctx && typeof ctx.close === 'function') {
      void Promise.resolve(ctx.close()).catch(() => {});
    }
  }

  private ensureContext(): boolean {
    if (this.ctx) {
      return true;
    }

    const AudioCtx = getAudioContextConstructor();
    if (!AudioCtx) {
      return false;
    }

    try {
      const ctx = new AudioCtx();
      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(0, ctx.currentTime);

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-12, ctx.currentTime);
      compressor.knee.setValueAtTime(18, ctx.currentTime);
      compressor.ratio.setValueAtTime(6, ctx.currentTime);
      compressor.attack.setValueAtTime(0.005, ctx.currentTime);
      compressor.release.setValueAtTime(0.15, ctx.currentTime);

      masterGain.connect(compressor);
      compressor.connect(ctx.destination);

      const frameCount = Math.max(1, Math.floor(ctx.sampleRate * NOISE_DURATION_SECONDS));
      const buffer = ctx.createBuffer(1, frameCount, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < frameCount; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      this.ctx = ctx;
      this.masterGain = masterGain;
      this.compressor = compressor;
      this.noiseBuffer = buffer;

      if (!this.visibilityListenerBound && typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', this.handleVisibilityChange);
        this.visibilityListenerBound = true;
      }

      return true;
    } catch {
      this.ctx = null;
      this.masterGain = null;
      this.compressor = null;
      this.noiseBuffer = null;
      return false;
    }
  }

  private startWind(): void {
    if (this.windNodes || this.muted || isDocumentHidden()) {
      return;
    }

    const ctx = this.ctx;
    const masterGain = this.masterGain;
    const noiseBuffer = this.noiseBuffer;
    if (!ctx || !masterGain || !noiseBuffer) {
      return;
    }

    const now = ctx.currentTime;
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer;
    source.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(260, now);
    filter.Q.setValueAtTime(0.8, now);

    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(0.12, now);

    const lfoGain = ctx.createGain();
    lfoGain.gain.setValueAtTime(110, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.setTargetAtTime(0.045, now, 0.35);

    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);

    source.start(now);
    lfo.start(now);

    this.windNodes = { source, filter, gain, lfo, lfoGain };
  }

  private stopWind(): void {
    const nodes = this.windNodes;
    if (!nodes) {
      return;
    }
    this.windNodes = null;

    try {
      nodes.source.stop();
    } catch {
      // Ignore already-stopped source errors
    }
    try {
      nodes.lfo.stop();
    } catch {
      // Ignore already-stopped oscillator errors
    }

    this.safeDisconnect(nodes.source);
    this.safeDisconnect(nodes.filter);
    this.safeDisconnect(nodes.gain);
    this.safeDisconnect(nodes.lfo);
    this.safeDisconnect(nodes.lfoGain);
  }

  private createPannedDestination(
    ctx: AudioContext,
    masterGain: GainNode,
    worldX: number
  ): { input: AudioNode; cleanup: () => void } {
    if (typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(clamp(worldX / WORLD_PAN_DIVISOR, -1, 1), ctx.currentTime);
      panner.connect(masterGain);
      return {
        input: panner,
        cleanup: () => this.safeDisconnect(panner),
      };
    }

    return {
      input: masterGain,
      cleanup: () => {},
    };
  }

  private safeDisconnect(node: AudioNode | null | undefined): void {
    if (!node) {
      return;
    }
    try {
      node.disconnect();
    } catch {
      // Ignore disconnect errors on torn-down nodes
    }
  }
}

export const soundEngine = new SoundEngine();
