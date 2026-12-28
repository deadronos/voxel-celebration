import React from 'react';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render } from '@testing-library/react';
import * as THREE from 'three';

const { useFrameCallbacks, mockClonedMaterial, sharedEmissiveMaterial } = vi.hoisted(() => {
  const cloned = { color: { setRGB: vi.fn() }, dispose: vi.fn(), kind: 'clonedEmissiveMaterial' };
  const shared = { clone: vi.fn(() => cloned), kind: 'mockEmissiveMaterial' };
  return {
    useFrameCallbacks: [] as Array<(state: { clock: { getElapsedTime: () => number } }) => void>,
    mockClonedMaterial: cloned,
    sharedEmissiveMaterial: shared,
  };
});

vi.mock('@react-three/fiber', () => ({
  useFrame: vi.fn((cb: (state: { clock: { getElapsedTime: () => number } }) => void) => {
    useFrameCallbacks.push(cb);
  }),
}));

const instancedCalls: Array<{ instances: unknown[]; material?: unknown }> = [];

vi.mock('@/components/InstancedVoxels', () => ({
  InstancedVoxels: ({ instances, material }: { instances: unknown[]; material?: unknown }) => {
    instancedCalls.push({ instances, material });
    return null;
  },
}));

vi.mock('@/utils/threeCache', () => ({
  getVoxelMaterial: () => ({ kind: 'mockMaterial' }),
  getFireworksParticleMaterial: () => sharedEmissiveMaterial,
}));

import House from '@/components/House';

describe('House', () => {
  beforeEach(() => {
    instancedCalls.length = 0;
    useFrameCallbacks.length = 0;
    sharedEmissiveMaterial.clone.mockClear();
    mockClonedMaterial.color.setRGB.mockClear();
    mockClonedMaterial.dispose.mockClear();
    vi.restoreAllMocks();
    vi.useFakeTimers();
  });

  afterEach(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    vi.useRealTimers();
  });

  it('fires a rocket when the timer elapses (launch position accounts for rotation)', () => {
    const onShootRocket = vi.fn();

    // Random call order in House (litWindows are now deterministic):
    // 1) start delay => ((0 * 10) + 5) * 1000 = 5000ms
    // 2) randomColor index
    // 3) next delay
    const randomSpy = vi.spyOn(Math, 'random');

    // Initial delay calculation: (random * 10 + 5) * 1000
    // Let's ensure delay is 5000ms
    randomSpy.mockReturnValueOnce(0.0);

    // Color selection inside the callback
    randomSpy.mockReturnValueOnce(0);

    // Next delay calculation inside the callback
    randomSpy.mockReturnValueOnce(0.0);

    const { container } = render(
      <House position={[10, 0, 0]} rotation={Math.PI / 2} onShootRocket={onShootRocket} />
    );

    // Initially not called
    expect(onShootRocket).not.toHaveBeenCalled();

    // Advance time by 4.9s - still nothing
    vi.advanceTimersByTime(4900);
    expect(onShootRocket).not.toHaveBeenCalled();

    // Advance time by another 200ms (total 5.1s) - should fire
    vi.advanceTimersByTime(200);

    expect(onShootRocket).toHaveBeenCalledTimes(1);
    const [launchPos, color] = onShootRocket.mock.calls[0] as [THREE.Vector3, string];

    // For width=4,height=3,depth=4 the chimney offset is (1,5,1)
    // Rotated by +90deg around Y using applyAxisAngle => (1,5,-1)
    expect(launchPos.x).toBeCloseTo(11, 6);
    expect(launchPos.y).toBeCloseTo(5, 6);
    expect(launchPos.z).toBeCloseTo(-1, 6);
    expect(color).toBeTruthy();

    // Emissive window instances provide the warm glow without per-house pointLights
    expect(instancedCalls.length).toBe(2);
    expect(instancedCalls[1].instances.length).toBeGreaterThan(0);
    expect(container.querySelector('pointlight')).toBeFalsy();
  });

  it('renders without a per-house pointLight', () => {
    const onShootRocket = vi.fn();
    vi.spyOn(Math, 'random').mockReturnValue(0.0);

    const { container } = render(<House position={[0, 0, 0]} onShootRocket={onShootRocket} />);
    expect(container.querySelector('pointlight')).toBeFalsy();
  });

  it('derives lit windows deterministically independent of Math.random', () => {
    const onShootRocket = vi.fn();
    const randomSpy = vi.spyOn(Math, 'random');

    randomSpy.mockReturnValue(0.0);
    render(<House position={[10, 0, 0]} onShootRocket={onShootRocket} />);
    const firstEmissive = instancedCalls[1]?.instances;

    instancedCalls.length = 0;
    randomSpy.mockReturnValue(0.99);
    render(<House position={[10, 0, 0]} onShootRocket={onShootRocket} />);
    const secondEmissive = instancedCalls[1]?.instances;

    expect(firstEmissive).toBeDefined();
    expect(secondEmissive).toBeDefined();
    expect(firstEmissive!.length).toBeGreaterThan(0);
    expect(secondEmissive).toEqual(firstEmissive);
  });

  it('does not schedule or fire while document.hidden is true and resumes without bursting', () => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    const onShootRocket = vi.fn();
    vi.spyOn(Math, 'random').mockReturnValue(0);

    render(<House position={[0, 0, 0]} onShootRocket={onShootRocket} />);

    // Hidden on mount: advancing a long time must not fire any rockets
    vi.advanceTimersByTime(60_000);
    expect(onShootRocket).not.toHaveBeenCalled();

    // Returning to visible schedules exactly one fresh timer (no catch-up burst)
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(onShootRocket).not.toHaveBeenCalled();

    vi.advanceTimersByTime(4900);
    expect(onShootRocket).not.toHaveBeenCalled();

    vi.advanceTimersByTime(200);
    expect(onShootRocket).toHaveBeenCalledTimes(1);

    // Hiding again cancels the newly scheduled pending timer
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(60_000);
    expect(onShootRocket).toHaveBeenCalledTimes(1);
  });

  it('guards against firing if document.hidden becomes true right before a timeout callback runs', () => {
    const capturedCallbacks: Array<() => void> = [];
    vi.spyOn(globalThis, 'setTimeout').mockImplementation(((cb: TimerHandler) => {
      capturedCallbacks.push(cb as () => void);
      return 1 as unknown as ReturnType<typeof setTimeout>;
    }) as unknown as typeof setTimeout);
    vi.spyOn(Math, 'random').mockReturnValue(0);

    const onShootRocket = vi.fn();
    render(<House position={[0, 0, 0]} onShootRocket={onShootRocket} />);

    expect(capturedCallbacks).toHaveLength(1);

    // Flip hidden without dispatching visibilitychange to simulate a racing timer callback
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    capturedCallbacks[0]();

    expect(onShootRocket).not.toHaveBeenCalled();
  });

  it('cancels pending timers when paused is true and resumes when toggled back to false', () => {
    const onShootRocket = vi.fn();
    vi.spyOn(Math, 'random').mockReturnValue(0);

    const { rerender } = render(<House position={[0, 0, 0]} onShootRocket={onShootRocket} />);

    vi.advanceTimersByTime(3000);
    expect(onShootRocket).not.toHaveBeenCalled();

    rerender(<House position={[0, 0, 0]} onShootRocket={onShootRocket} paused />);
    vi.advanceTimersByTime(60_000);
    expect(onShootRocket).not.toHaveBeenCalled();

    // visibilitychange while paused must not schedule or fire any rockets
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    document.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(60_000);
    expect(onShootRocket).not.toHaveBeenCalled();

    rerender(<House position={[0, 0, 0]} onShootRocket={onShootRocket} paused={false} />);
    vi.advanceTimersByTime(4900);
    expect(onShootRocket).not.toHaveBeenCalled();

    vi.advanceTimersByTime(200);
    expect(onShootRocket).toHaveBeenCalledTimes(1);
  });

  it('clones the emissive material for hearth flicker, skips when paused/hidden, and disposes on unmount', () => {
    const onShootRocket = vi.fn();
    vi.spyOn(Math, 'random').mockReturnValue(0.8);

    const { unmount } = render(<House position={[0, 0, 0]} onShootRocket={onShootRocket} />);
    expect(sharedEmissiveMaterial.clone).toHaveBeenCalledTimes(1);
    expect(instancedCalls[1].material).toBe(mockClonedMaterial);

    const frameCb = useFrameCallbacks[useFrameCallbacks.length - 1];
    frameCb({ clock: { getElapsedTime: () => 1.5 } });
    expect(mockClonedMaterial.color.setRGB).toHaveBeenCalledTimes(1);

    // Hidden skips flicker updates
    mockClonedMaterial.color.setRGB.mockClear();
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    frameCb({ clock: { getElapsedTime: () => 2.0 } });
    expect(mockClonedMaterial.color.setRGB).not.toHaveBeenCalled();

    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    unmount();
    expect(mockClonedMaterial.dispose).toHaveBeenCalledTimes(1);
  });

  it('skips hearth flicker while paused', () => {
    const onShootRocket = vi.fn();
    vi.spyOn(Math, 'random').mockReturnValue(0.8);

    render(<House position={[0, 0, 0]} onShootRocket={onShootRocket} paused />);
    const frameCb = useFrameCallbacks[useFrameCallbacks.length - 1];
    frameCb({ clock: { getElapsedTime: () => 1.5 } });
    expect(mockClonedMaterial.color.setRGB).not.toHaveBeenCalled();
  });

  it('continues flickering cleanly after React StrictMode mount-cleanup-remount cycle', () => {
    const onShootRocket = vi.fn();
    vi.spyOn(Math, 'random').mockReturnValue(0.8);

    const { unmount } = render(
      <React.StrictMode>
        <House position={[0, 0, 0]} onShootRocket={onShootRocket} />
      </React.StrictMode>
    );

    const frameCb = useFrameCallbacks[useFrameCallbacks.length - 1];
    mockClonedMaterial.color.setRGB.mockClear();
    frameCb({ clock: { getElapsedTime: () => 2.5 } });
    expect(mockClonedMaterial.color.setRGB).toHaveBeenCalledTimes(1);

    unmount();
    expect(mockClonedMaterial.dispose).toHaveBeenCalled();
  });

  it('scales chimney launch delay by 2.5x and dampens hearth flicker amplitude when reducedMotion is true', () => {
    const onShootRocket = vi.fn();
    vi.spyOn(Math, 'random').mockReturnValue(0.0);

    const { rerender } = render(
      <House position={[0, 0, 0]} onShootRocket={onShootRocket} reducedMotion />
    );

    // Base min delay is 5000ms -> 2.5x is 12500ms
    vi.advanceTimersByTime(5100);
    expect(onShootRocket).not.toHaveBeenCalled();
    vi.advanceTimersByTime(7300);
    expect(onShootRocket).not.toHaveBeenCalled();
    vi.advanceTimersByTime(200);
    expect(onShootRocket).toHaveBeenCalledTimes(1);

    // Compare flicker deviation from baseline (0.92)
    mockClonedMaterial.color.setRGB.mockClear();
    const reducedFrameCb = useFrameCallbacks[useFrameCallbacks.length - 1];
    reducedFrameCb({ clock: { getElapsedTime: () => 1.5 } });
    const reducedR = mockClonedMaterial.color.setRGB.mock.calls[0][0] as number;

    rerender(<House position={[0, 0, 0]} onShootRocket={onShootRocket} reducedMotion={false} />);
    mockClonedMaterial.color.setRGB.mockClear();
    const normalFrameCb = useFrameCallbacks[useFrameCallbacks.length - 1];
    normalFrameCb({ clock: { getElapsedTime: () => 1.5 } });
    const normalR = mockClonedMaterial.color.setRGB.mock.calls[0][0] as number;

    expect(Math.abs(reducedR - 0.92)).toBeCloseTo(Math.abs(normalR - 0.92) * 0.35, 5);
  });
});
