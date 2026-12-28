import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';

const frameCallbacks: Array<(state: unknown, delta: number) => void> = [];
const setDprSpy = vi.fn();

vi.mock('@react-three/fiber', () => ({
  useFrame: (cb: (state: unknown, delta: number) => void) => {
    frameCallbacks.push(cb);
  },
  useThree: (selector: (state: { setDpr: (dpr: number) => void }) => unknown) =>
    selector({ setDpr: setDprSpy }),
}));

import { DynamicResScaler } from '@/components/DynamicResScaler';

const runFrames = (count: number, delta = 1 / 60) => {
  const cb = frameCallbacks.at(-1);
  if (!cb) throw new Error('No useFrame callback registered');
  for (let i = 0; i < count; i++) cb({} as unknown, delta);
};

describe('DynamicResScaler', () => {
  const originalEnv = process.env.NODE_ENV;
  const startDpr = 1.0;

  beforeEach(() => {
    frameCallbacks.length = 0;
    setDprSpy.mockClear();
    vi.stubGlobal('devicePixelRatio', 2.0);
  });

  afterEach(() => {
    process.env.NODE_ENV = originalEnv;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('sets initial DPR once on mount', () => {
    render(<DynamicResScaler />);
    expect(setDprSpy).toHaveBeenCalledTimes(1);
    expect(setDprSpy).toHaveBeenCalledWith(startDpr);
  });

  it('reduces DPR when FPS is consistently low (clamped)', () => {
    let t = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => t);

    render(<DynamicResScaler />);
    expect(setDprSpy).toHaveBeenCalledWith(startDpr);

    // Drive a low-FPS interval: 10 frames over 500ms => 20 FPS.
    for (let i = 0; i < 10; i++) {
      t += 50;
      runFrames(1);
    }

    const afterLow = setDprSpy.mock.calls.map((c) => c[0] as number).at(-1) ?? 2;
    expect(afterLow).toBeLessThan(startDpr);
    expect(afterLow).toBeGreaterThanOrEqual(0.5);
  });

  it('increases DPR when FPS is high (up to MAX_DPR_CEILING)', () => {
    let t = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => t);

    render(<DynamicResScaler />);

    // Low FPS interval to reduce DPR
    for (let step = 0; step < 2; step++) {
      for (let i = 0; i < 10; i++) {
        t += 50;
        runFrames(1);
      }
    }

    const afterLow = setDprSpy.mock.calls.map((c) => c[0] as number).at(-1) ?? 2;
    expect(afterLow).toBeLessThan(startDpr);

    // 3 consecutive high-FPS intervals (hysteresis) to step up: 80 frames over 500ms => 160 FPS
    for (let check = 0; check < 3; check++) {
      for (let i = 0; i < 80; i++) {
        t += 500 / 80;
        runFrames(1);
      }
    }

    const afterHigh = setDprSpy.mock.calls.map((c) => c[0] as number).at(-1) ?? 0;
    expect(afterHigh).toBeGreaterThan(afterLow);
    expect(afterHigh).toBeLessThanOrEqual(2.0);
  });

  it('recovers DPR on a 60 Hz display after 3 consecutive healthy checks without oscillating', () => {
    let t = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => t);

    render(<DynamicResScaler />);

    // Drop DPR with two low-FPS intervals (20 FPS)
    for (let step = 0; step < 2; step++) {
      for (let i = 0; i < 10; i++) {
        t += 50;
        runFrames(1);
      }
    }

    const afterLow = setDprSpy.mock.calls.map((c) => c[0] as number).at(-1) ?? 2;
    expect(afterLow).toBeLessThan(startDpr);

    // 2 consecutive 60 FPS intervals (30 frames over 500ms) should NOT step up yet
    const callsBeforeRecovery = setDprSpy.mock.calls.length;
    for (let check = 0; check < 2; check++) {
      const startT = t;
      for (let i = 1; i <= 30; i++) {
        t = startT + (i * 500) / 30;
        runFrames(1);
      }
    }
    expect(setDprSpy.mock.calls.length).toBe(callsBeforeRecovery);

    // 3rd consecutive 60 FPS interval triggers a step up
    const startT = t;
    for (let i = 1; i <= 30; i++) {
      t = startT + (i * 500) / 30;
      runFrames(1);
    }

    const afterRecovery = setDprSpy.mock.calls.map((c) => c[0] as number).at(-1) ?? 0;
    expect(afterRecovery).toBeGreaterThan(afterLow);
  });

  it('logs DPR adjustments in development', () => {
    process.env.NODE_ENV = 'development';
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

    let t = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => t);

    render(<DynamicResScaler />);
    // Trigger one low-FPS adjustment
    for (let i = 0; i < 10; i++) {
      t += 50;
      runFrames(1);
    }

    expect(logSpy).toHaveBeenCalled();
  });

  it('clamps DPR to provided minDpr when FPS stays low', () => {
    let t = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => t);

    render(<DynamicResScaler minDpr={0.8} maxDpr={1.2} />);

    // Drive several low-FPS intervals to force multiple reductions.
    for (let step = 0; step < 6; step++) {
      for (let i = 0; i < 10; i++) {
        t += 50;
        runFrames(1);
      }
    }

    const calls = setDprSpy.mock.calls.map((c) => c[0] as number);
    expect(calls.length).toBeGreaterThan(0);
    const last = calls[calls.length - 1];
    expect(last).toBeGreaterThanOrEqual(0.8);
  });

  it('clamps DPR to provided maxDpr when FPS is high', () => {
    let t = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => t);

    render(<DynamicResScaler minDpr={0.5} maxDpr={0.9} />);

    // Low FPS to drop it
    for (let step = 0; step < 10; step++) {
      for (let i = 0; i < 10; i++) {
        t += 50;
        runFrames(1);
      }
    }

    const afterLow = setDprSpy.mock.calls.map((c) => c[0] as number).at(-1) ?? 0;

    // 3 consecutive high-FPS intervals to trigger increases.
    for (let check = 0; check < 3; check++) {
      for (let i = 0; i < 80; i++) {
        t += 500 / 80;
        runFrames(1);
      }
    }

    const afterHigh = setDprSpy.mock.calls.map((c) => c[0] as number).at(-1) ?? 0;
    expect(afterHigh).toBeGreaterThan(afterLow);
    expect(afterHigh).toBeLessThanOrEqual(0.9);
  });

  it('caps DPR at 1.5 even on 2x Retina displays', () => {
    let t = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => t);

    render(<DynamicResScaler />);

    // Drive many consecutive high-FPS intervals to push DPR to its ceiling
    for (let check = 0; check < 30; check++) {
      for (let i = 0; i < 60; i++) {
        t += 500 / 60;
        runFrames(1);
      }
    }

    const maxObserved = Math.max(...setDprSpy.mock.calls.map((c) => c[0] as number));
    expect(maxObserved).toBeLessThanOrEqual(1.5);
  });

  it('reads window.devicePixelRatio dynamically when clamping initial DPR', () => {
    vi.stubGlobal('devicePixelRatio', 0.75);
    render(<DynamicResScaler />);
    expect(setDprSpy).toHaveBeenCalledTimes(1);
    expect(setDprSpy).toHaveBeenCalledWith(0.75);
  });

  it('ignores stalled intervals (e.g. tab switch > 2000ms) without dropping DPR', () => {
    let t = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => t);

    render(<DynamicResScaler />);
    expect(setDprSpy).toHaveBeenCalledTimes(1);

    // Simulate a 10-second tab pause followed by a single frame
    t += 10000;
    runFrames(1);

    // DPR must not have dropped due to the background stall
    expect(setDprSpy).toHaveBeenCalledTimes(1);
  });
});
