import { useFrame, useThree } from '@react-three/fiber';
import { useRef, useEffect } from 'react';

// Configuration
const TARGET_FPS = 60;
const CHECK_INTERVAL = 500; // Check every 500ms
const MAX_VALID_ELAPSED_MS = 2000; // Ignore stalls from tab switches / sleep / DevTools pauses
const FPS_TOLERANCE = 5; // Drop DPR below 55 FPS
const RECOVERY_FPS_MARGIN = 2; // Allow recovery at >= 58 FPS (reachable on 60 Hz vsync displays)
const RECOVERY_STREAK_REQUIRED = 3; // Require 3 consecutive healthy checks (1.5s) before stepping up
const MIN_DPR = 0.5;
const MAX_DPR_CEILING = 1.5; // Cap at 1.5x to prevent 4x VRAM / fillrate spikes on Retina displays
const MAX_DPR =
  typeof window !== 'undefined' ? Math.min(window.devicePixelRatio ?? 1, MAX_DPR_CEILING) : 1;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const roundDpr = (value: number) => Math.round(value * 100) / 100;

const START_DPR = clamp(1.0, MIN_DPR, MAX_DPR);
const STEP = 0.1;

type DynamicResScalerProps = {
  minDpr?: number;
  maxDpr?: number;
};

export type DprAdjustParams = {
  fps: number;
  currentDpr: number;
  minDpr: number;
  maxDpr: number;
  step: number;
  targetFps: number;
  fpsTolerance: number;
  recoveryFpsMargin?: number;
  healthyStreak?: number;
  recoveryStreakRequired?: number;
};

export type DprStepResult = {
  nextDpr: number;
  nextHealthyStreak: number;
};

export function computeDprStep({
  fps,
  currentDpr,
  minDpr,
  maxDpr,
  step,
  targetFps,
  fpsTolerance,
  recoveryFpsMargin = RECOVERY_FPS_MARGIN,
  healthyStreak = 0,
  recoveryStreakRequired = RECOVERY_STREAK_REQUIRED,
}: DprAdjustParams): DprStepResult {
  if (fps < targetFps - fpsTolerance) {
    return {
      nextDpr: roundDpr(clamp(currentDpr - step, minDpr, maxDpr)),
      nextHealthyStreak: 0,
    };
  }

  if (fps >= targetFps - recoveryFpsMargin) {
    if (currentDpr >= maxDpr) {
      return {
        nextDpr: currentDpr,
        nextHealthyStreak: 0,
      };
    }

    const nextStreak = healthyStreak + 1;
    if (nextStreak >= recoveryStreakRequired) {
      return {
        nextDpr: roundDpr(clamp(currentDpr + step, minDpr, maxDpr)),
        nextHealthyStreak: 0,
      };
    }

    return {
      nextDpr: currentDpr,
      nextHealthyStreak: nextStreak,
    };
  }

  return {
    nextDpr: currentDpr,
    nextHealthyStreak: 0,
  };
}

export function computeNextDpr(params: DprAdjustParams) {
  return computeDprStep(params).nextDpr;
}

export function DynamicResScaler({ minDpr, maxDpr }: DynamicResScalerProps) {
  const setDpr = useThree((state) => state.setDpr);

  const deviceMaxDpr =
    typeof window !== 'undefined' ? Math.min(window.devicePixelRatio ?? 1, MAX_DPR_CEILING) : 1;
  const effectiveMaxDpr = clamp(maxDpr ?? deviceMaxDpr, MIN_DPR, deviceMaxDpr);
  const effectiveMinDpr = clamp(minDpr ?? MIN_DPR, MIN_DPR, effectiveMaxDpr);
  const initialDpr = clamp(START_DPR, effectiveMinDpr, effectiveMaxDpr);

  // Refs to store state without triggering re-renders for the logic loop
  const frameCount = useRef(0);
  const lastTime = useRef(performance.now());
  const dprRef = useRef(initialDpr); // Start conservative to reduce GPU pressure within bounds
  const healthyStreakRef = useRef(0);

  // We'll just set the initial DPR once on mount to ensure we start at a known state
  useEffect(() => {
    setDpr(dprRef.current);
  }, [setDpr]);

  // Reset sampling counters when tab visibility changes so background throttling
  // does not trigger false DPR drops and FBO resize churn on return.
  useEffect(() => {
    if (typeof document === 'undefined') return;

    const handleVisibilityChange = () => {
      frameCount.current = 0;
      lastTime.current = performance.now();
      healthyStreakRef.current = 0;
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  useFrame((_state) => {
    if (typeof document !== 'undefined' && document.hidden) {
      return;
    }

    frameCount.current++;
    const time = performance.now();
    const elapsed = time - lastTime.current;

    if (elapsed > MAX_VALID_ELAPSED_MS) {
      // Discard stalled intervals (e.g. tab switch, OS sleep, DevTools pause)
      frameCount.current = 0;
      lastTime.current = time;
      healthyStreakRef.current = 0;
      return;
    }

    if (elapsed >= CHECK_INTERVAL) {
      const fps = Math.round((frameCount.current * 1000) / elapsed);

      // Reset counters
      frameCount.current = 0;
      lastTime.current = time;

      // Expose FPS for testing
      // @ts-expect-error - Adding custom property to window for testing
      window.__FPS__ = fps;

      // Logic to adjust DPR with hysteresis so 60 Hz displays can recover smoothly
      const { nextDpr, nextHealthyStreak } = computeDprStep({
        fps,
        currentDpr: dprRef.current,
        minDpr: effectiveMinDpr,
        maxDpr: effectiveMaxDpr,
        step: STEP,
        targetFps: TARGET_FPS,
        fpsTolerance: FPS_TOLERANCE,
        recoveryFpsMargin: RECOVERY_FPS_MARGIN,
        healthyStreak: healthyStreakRef.current,
        recoveryStreakRequired: RECOVERY_STREAK_REQUIRED,
      });

      healthyStreakRef.current = nextHealthyStreak;

      // Apply change if needed
      if (nextDpr !== dprRef.current) {
        dprRef.current = nextDpr;
        setDpr(nextDpr);
        if (process.env.NODE_ENV === 'development') {
          console.log(`[DynamicResScaler] FPS: ${fps}, Adjusting DPR to: ${nextDpr.toFixed(2)}`);
        }
      }
    }
  });

  return null;
}
