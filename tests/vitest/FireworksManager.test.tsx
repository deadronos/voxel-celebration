/* eslint-disable @typescript-eslint/no-explicit-any */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ReactThreeTestRenderer from '@react-three/test-renderer';
import { Clock, Color, type InstancedMesh, Vector3 } from 'three';
import { MAX_FRAME_DELTA } from '@/constants';
import { rocketStore } from '@/utils/rocketStore';
import { getFireworksParticleMaterial } from '@/utils/threeCache';

type StepRocketPosition = (
  y: number,
  speed: number,
  delta: number,
  targetHeight: number
) => { newY: number; exploded: boolean };

const { stepRocketPositionMock } = vi.hoisted(() => ({
  stepRocketPositionMock: vi.fn<StepRocketPosition>(),
}));

vi.mock('@/utils/rocket', () => ({
  stepRocketPosition: stepRocketPositionMock,
}));

import { FireworksManager, getExplosionBrightness } from '@/components/FireworksManager';

describe('FireworksManager', () => {
  beforeEach(() => {
    rocketStore.getRockets().forEach((r) => rocketStore.removeRocket(r.id));
  });
  beforeEach(() => {
    stepRocketPositionMock.mockReset();
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
  });
  afterEach(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    vi.restoreAllMocks();
  });

  it('initializes an instanced particle mesh with max capacity, drawing nothing yet', async () => {
    let renderer: any;
    await ReactThreeTestRenderer.act(async () => {
      renderer = await ReactThreeTestRenderer.create(<FireworksManager />);
    });

    // Find all instanced meshes
    const meshes = renderer.scene.findAll((n: any) => isInstancedMesh(n.instance));
    // One for particles, one for rockets
    expect(meshes.length).toBe(2);

    const particleMesh = meshes.find(
      (m: any) => (m.instance as InstancedMesh).instanceMatrix.count === 8000
    );
    expect(particleMesh).toBeDefined();
    // Uses the shared particle material singleton from threeCache
    expect((particleMesh.instance as InstancedMesh).material).toBe(getFireworksParticleMaterial());
    // No live particles yet, so the compacted draw is empty
    expect((particleMesh.instance as InstancedMesh).count).toBe(0);

    await renderer.unmount();
  });

  it('explodes a rocket, removes it, and draws the explosion particles', async () => {
    let stepCalls = 0;
    stepRocketPositionMock.mockImplementation((_y, _speed, _delta, _target) => {
      stepCalls++;
      return { newY: 10, exploded: stepCalls === 1 };
    });

    let renderer: any;
    await ReactThreeTestRenderer.act(async () => {
      renderer = await ReactThreeTestRenderer.create(<FireworksManager />);
    });
    // Give a tick for useEffect to run
    await ReactThreeTestRenderer.act(async () => {
      await Promise.resolve();
    });

    const spy = vi.spyOn(rocketStore, 'removeRocket');
    await ReactThreeTestRenderer.act(async () => {
      rocketStore.addRocket(new Vector3(0, 0, 0), '#ff0000');
    });

    await ReactThreeTestRenderer.act(async () => {
      await renderer.advanceFrames(1, 0.016);
    });

    expect(spy).toHaveBeenCalled();

    // The burst particles are stamped at the end of the frame they were born
    // in, so they become visible in the compaction on the following frame.
    await ReactThreeTestRenderer.act(async () => {
      await renderer.advanceFrames(1, 0.016);
    });

    const particleMesh = renderer.scene
      .findAll((n: any) => isInstancedMesh(n.instance))
      .map((node: any) => node.instance as InstancedMesh)
      .find((mesh: any) => mesh.instanceMatrix.count === 8000);

    expect(particleMesh?.count).toBeGreaterThan(0);

    await renderer.unmount();
  });

  it('keeps all active rockets within the instanced rocket pool', async () => {
    stepRocketPositionMock.mockReturnValue({ newY: 1, exploded: false });

    let renderer: any;
    await ReactThreeTestRenderer.act(async () => {
      renderer = await ReactThreeTestRenderer.create(<FireworksManager />);
    });
    // Give a tick for useEffect to run
    await ReactThreeTestRenderer.act(async () => {
      await Promise.resolve();
    });

    await ReactThreeTestRenderer.act(async () => {
      for (let i = 0; i < 51; i++) {
        rocketStore.addRocket(new Vector3(i, 0, 0), '#00ff88');
      }
    });

    await ReactThreeTestRenderer.act(async () => {
      await renderer.advanceFrames(1, 0.016);
    });

    const rocketMesh = renderer.scene
      .findAll((n: any) => isInstancedMesh(n.instance))
      .map((node: any) => node.instance as InstancedMesh)
      .find((mesh: any) => mesh.instanceMatrix.count === 256);

    expect(rocketMesh?.count).toBe(51);

    await renderer.unmount();
  });

  it('caps pooled rocket pointLights to 4', async () => {
    let renderer: any;
    await ReactThreeTestRenderer.act(async () => {
      renderer = await ReactThreeTestRenderer.create(<FireworksManager />);
    });

    const pointLights = renderer.scene.findAllByType('PointLight');
    expect(pointLights).toHaveLength(4);

    await renderer.unmount();
  });

  it('short-circuits GPU buffer uploads when idle and after particles expire', async () => {
    let simTime = 1;
    const clockSpy = vi.spyOn(Clock.prototype, 'getElapsedTime').mockImplementation(() => simTime);

    let stepCalls = 0;
    stepRocketPositionMock.mockImplementation(() => {
      stepCalls++;
      return { newY: 10, exploded: stepCalls === 1 };
    });

    let renderer: any;
    await ReactThreeTestRenderer.act(async () => {
      renderer = await ReactThreeTestRenderer.create(<FireworksManager />);
    });
    await ReactThreeTestRenderer.act(async () => {
      await Promise.resolve();
    });

    const meshes = renderer.scene
      .findAll((n: any) => isInstancedMesh(n.instance))
      .map((node: any) => node.instance as InstancedMesh);
    const particleMesh = meshes.find((m: InstancedMesh) => m.instanceMatrix.count === 8000)!;
    const rocketMesh = meshes.find((m: InstancedMesh) => m.instanceMatrix.count === 256)!;

    // Reset initial version counters after mount
    const initialParticleMatrixVer = particleMesh.instanceMatrix.version;
    const initialRocketMatrixVer = rocketMesh.instanceMatrix.version;

    // Idle frames should not trigger GPU buffer uploads
    await ReactThreeTestRenderer.act(async () => {
      simTime += 0.016;
      await renderer.advanceFrames(3, 0.016);
    });

    expect(particleMesh.instanceMatrix.version).toBe(initialParticleMatrixVer);
    expect(rocketMesh.instanceMatrix.version).toBe(initialRocketMatrixVer);

    // Spawn and explode a rocket -> should upload active explosion particles immediately
    await ReactThreeTestRenderer.act(async () => {
      rocketStore.addRocket(new Vector3(0, 0, 0), '#ffaa00');
    });
    await ReactThreeTestRenderer.act(async () => {
      simTime += 0.016;
      await renderer.advanceFrames(1, 0.016);
    });

    expect(particleMesh.count).toBeGreaterThan(0);
    expect(particleMesh.instanceMatrix.version).toBeGreaterThan(initialParticleMatrixVer);

    // Advance past max particle lifetime (> 2.0s) so active -> idle transition flushes count=0
    await ReactThreeTestRenderer.act(async () => {
      simTime += 3.0;
      await renderer.advanceFrames(1, 0.016);
    });

    expect(particleMesh.count).toBe(0);
    expect(rocketMesh.count).toBe(0);

    const idleParticleMatrixVer = particleMesh.instanceMatrix.version;
    const idleRocketMatrixVer = rocketMesh.instanceMatrix.version;

    // Subsequent idle frames must not upload again
    await ReactThreeTestRenderer.act(async () => {
      simTime += 0.016;
      await renderer.advanceFrames(3, 0.016);
    });

    expect(particleMesh.instanceMatrix.version).toBe(idleParticleMatrixVer);
    expect(rocketMesh.instanceMatrix.version).toBe(idleRocketMatrixVer);

    clockSpy.mockRestore();
    await renderer.unmount();
  });

  it('tempers HDR brightness for high-luminance white bursts while preserving saturated color pop', () => {
    const redBrightness = getExplosionBrightness(new Color('#ff0000'));
    const blueBrightness = getExplosionBrightness(new Color('#0000ff'));
    const cyanBrightness = getExplosionBrightness(new Color('#00ffff'));
    const whiteBrightness = getExplosionBrightness(new Color('#ffffff'));

    expect(redBrightness).toBeCloseTo(4.5, 2);
    expect(blueBrightness).toBeCloseTo(4.5, 2);
    expect(cyanBrightness).toBeGreaterThan(whiteBrightness);
    expect(whiteBrightness).toBeGreaterThanOrEqual(2.4);
    expect(whiteBrightness).toBeLessThanOrEqual(2.8);
  });

  it('does not subscribe to rocketStore (avoids React re-renders on rocket changes)', async () => {
    const subscribeSpy = vi.spyOn(rocketStore, 'subscribe');

    let renderer: any;
    await ReactThreeTestRenderer.act(async () => {
      renderer = await ReactThreeTestRenderer.create(<FireworksManager />);
    });

    await ReactThreeTestRenderer.act(async () => {
      rocketStore.addRocket(new Vector3(0, 0, 0), '#00ffff');
    });

    expect(subscribeSpy).not.toHaveBeenCalled();

    await renderer.unmount();
  });

  it('clamps large positive and negative frame deltas to [0, MAX_FRAME_DELTA]', async () => {
    stepRocketPositionMock.mockReturnValue({ newY: 1, exploded: false });

    let renderer: any;
    await ReactThreeTestRenderer.act(async () => {
      renderer = await ReactThreeTestRenderer.create(<FireworksManager />);
    });

    await ReactThreeTestRenderer.act(async () => {
      rocketStore.addRocket(new Vector3(0, 0, 0), '#ff00ff');
    });

    await ReactThreeTestRenderer.act(async () => {
      await renderer.advanceFrames(1, 5.0);
    });
    expect(stepRocketPositionMock).toHaveBeenCalledWith(0, 15, MAX_FRAME_DELTA, expect.any(Number));

    stepRocketPositionMock.mockClear();
    await ReactThreeTestRenderer.act(async () => {
      await renderer.advanceFrames(1, -2.0);
    });
    expect(stepRocketPositionMock).toHaveBeenCalledWith(1, 15, 0, expect.any(Number));

    await renderer.unmount();
  });

  it('returns early in useFrame when document.hidden is true', async () => {
    stepRocketPositionMock.mockReturnValue({ newY: 1, exploded: false });

    let renderer: any;
    await ReactThreeTestRenderer.act(async () => {
      renderer = await ReactThreeTestRenderer.create(<FireworksManager />);
    });

    await ReactThreeTestRenderer.act(async () => {
      rocketStore.addRocket(new Vector3(0, 0, 0), '#ffff00');
    });

    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    await ReactThreeTestRenderer.act(async () => {
      await renderer.advanceFrames(2, 0.016);
    });

    expect(stepRocketPositionMock).not.toHaveBeenCalled();

    await renderer.unmount();
  });

  it('keeps active particle count bounded and deduplicated past MAX_PARTICLES overwrites', async () => {
    let simTime = 1;
    const clockSpy = vi.spyOn(Clock.prototype, 'getElapsedTime').mockImplementation(() => simTime);
    stepRocketPositionMock.mockReturnValue({ newY: 10, exploded: true });

    let renderer: any;
    await ReactThreeTestRenderer.act(async () => {
      renderer = await ReactThreeTestRenderer.create(<FireworksManager />);
    });

    const particleMesh = renderer.scene
      .findAll((n: any) => isInstancedMesh(n.instance))
      .map((node: any) => node.instance as InstancedMesh)
      .find((m: InstancedMesh) => m.instanceMatrix.count === 8000)!;

    // 100 exploding rockets spawn ~9,000-14,000 particles (> MAX_PARTICLES = 8000)
    await ReactThreeTestRenderer.act(async () => {
      for (let i = 0; i < 100; i++) {
        rocketStore.addRocket(new Vector3(i * 0.1, 0, 0), '#ff6600');
      }
    });

    // Frame 1 explodes all 100 rockets (filling and overwriting the 8000-slot ring buffer).
    // Frame 2 ensures age > 0 despite Float32Array startTime rounding so all live slots compact.
    await ReactThreeTestRenderer.act(async () => {
      simTime += 0.016;
      await renderer.advanceFrames(1, 0.016);
    });
    await ReactThreeTestRenderer.act(async () => {
      simTime += 0.016;
      await renderer.advanceFrames(1, 0.016);
    });

    expect(particleMesh.count).toBe(8000);

    clockSpy.mockRestore();
    await renderer.unmount();
  });

  it('processes a swapped-in particle on the same frame when an earlier particle expires', async () => {
    let simTime = 10;
    const clockSpy = vi.spyOn(Clock.prototype, 'getElapsedTime').mockImplementation(() => simTime);

    let stepCount = 0;
    stepRocketPositionMock.mockImplementation(() => {
      stepCount++;
      // Rocket 1 explodes on frame 1 (t=10.016); rocket 2 explodes on frame 2 (t=11.7)
      return { newY: 10, exploded: stepCount === 1 || stepCount === 2 };
    });

    let renderer: any;
    await ReactThreeTestRenderer.act(async () => {
      renderer = await ReactThreeTestRenderer.create(<FireworksManager />);
    });

    const particleMesh = renderer.scene
      .findAll((n: any) => isInstancedMesh(n.instance))
      .map((node: any) => node.instance as InstancedMesh)
      .find((m: InstancedMesh) => m.instanceMatrix.count === 8000)!;

    // Frame 1: first burst spawns (durations in [1.5, 2.0])
    await ReactThreeTestRenderer.act(async () => {
      rocketStore.addRocket(new Vector3(0, 0, 0), '#ff0000');
    });
    await ReactThreeTestRenderer.act(async () => {
      simTime = 10.016;
      await renderer.advanceFrames(1, 0.016);
    });
    const firstBurstCount = particleMesh.count;
    expect(firstBurstCount).toBeGreaterThan(0);

    // Frame 2: second burst spawns while first is still live (durations in [1.5, 2.0])
    await ReactThreeTestRenderer.act(async () => {
      rocketStore.addRocket(new Vector3(5, 0, 0), '#00ff00');
    });
    await ReactThreeTestRenderer.act(async () => {
      simTime = 11.4;
      await renderer.advanceFrames(1, 0.016);
    });
    const combinedCount = particleMesh.count;
    const secondBurstCount = combinedCount - firstBurstCount;
    expect(secondBurstCount).toBeGreaterThan(0);

    // Frame 3: advance past ALL first-burst particles (age >= 2.2s > 2.0s) while ALL second-burst particles are still live (age = 0.85s < 1.5s)
    // Every expired slot from burst 1 gets swap-removed with a live slot from burst 2 and must be drawn on this exact frame.
    await ReactThreeTestRenderer.act(async () => {
      simTime = 12.25;
      await renderer.advanceFrames(1, 0.016);
    });
    expect(particleMesh.count).toBe(secondBurstCount);

    clockSpy.mockRestore();
    await renderer.unmount();
  });
});

const isInstancedMesh = (value: unknown): value is InstancedMesh =>
  typeof value === 'object' && value !== null && (value as InstancedMesh).isInstancedMesh === true;
