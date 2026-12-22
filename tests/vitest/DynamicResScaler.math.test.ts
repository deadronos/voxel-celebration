import { describe, expect, it } from 'vitest';
import { computeDprStep, computeNextDpr } from '@/components/DynamicResScaler';

const base = {
  minDpr: 0.5,
  maxDpr: 1.0,
  step: 0.1,
  targetFps: 60,
  fpsTolerance: 5,
  recoveryFpsMargin: 2,
  recoveryStreakRequired: 3,
};

describe('computeNextDpr / computeDprStep', () => {
  it('reduces DPR when FPS is low but never below min, and resets healthy streak', () => {
    const res = computeDprStep({ ...base, fps: 40, currentDpr: 0.55, healthyStreak: 2 });
    expect(res.nextDpr).toBeGreaterThanOrEqual(base.minDpr);
    expect(res.nextDpr).toBeLessThan(0.55);
    expect(res.nextHealthyStreak).toBe(0);
  });

  it('keeps DPR unchanged and resets streak in the deadband (55 <= fps < 58)', () => {
    const res = computeDprStep({ ...base, fps: 56, currentDpr: 0.8, healthyStreak: 2 });
    expect(res.nextDpr).toBe(0.8);
    expect(res.nextHealthyStreak).toBe(0);
  });

  it('requires consecutive healthy checks (hysteresis) before stepping up on 60 Hz displays', () => {
    const step1 = computeDprStep({ ...base, fps: 60, currentDpr: 0.6, healthyStreak: 0 });
    expect(step1).toEqual({ nextDpr: 0.6, nextHealthyStreak: 1 });

    const step2 = computeDprStep({
      ...base,
      fps: 58,
      currentDpr: step1.nextDpr,
      healthyStreak: step1.nextHealthyStreak,
    });
    expect(step2).toEqual({ nextDpr: 0.6, nextHealthyStreak: 2 });

    const step3 = computeDprStep({
      ...base,
      fps: 60,
      currentDpr: step2.nextDpr,
      healthyStreak: step2.nextHealthyStreak,
    });
    expect(step3).toEqual({ nextDpr: 0.7, nextHealthyStreak: 0 });
  });

  it('increases DPR when FPS is high after required streak, clamped to max', () => {
    const next = computeNextDpr({ ...base, fps: 120, currentDpr: 0.95, healthyStreak: 2 });
    expect(next).toBeLessThanOrEqual(base.maxDpr);
    expect(next).toBeGreaterThan(0.95);
  });

  it('keeps DPR unchanged on a single 60 FPS check without prior streak', () => {
    const next = computeNextDpr({ ...base, fps: 60, currentDpr: 0.8 });
    expect(next).toBe(0.8);
  });
});
