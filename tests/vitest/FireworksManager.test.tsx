/* eslint-disable @typescript-eslint/no-explicit-any */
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

    // Frame 1 explodes all 100 rockets at simTime = 1.016 (which rounds up in Float32Array).
    // With Float64Array startTime, age === 0 exactly so all 8000 live slots compact on frame 1.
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

    // Frame 1: first burst spawns (peony durations in [1.55, 2.0])
    await ReactThreeTestRenderer.act(async () => {
      rocketStore.addRocket(new Vector3(0, 0, 0), '#ff0000', { shape: 'peony' });
    });
    await ReactThreeTestRenderer.act(async () => {
      simTime = 10.016;
      await renderer.advanceFrames(1, 0.016);
    });
    const firstBurstCount = particleMesh.count;
    expect(firstBurstCount).toBeGreaterThan(0);

    // Frame 2: second burst spawns while first is still live (peony durations in [1.55, 2.0])
    await ReactThreeTestRenderer.act(async () => {
      rocketStore.addRocket(new Vector3(5, 0, 0), '#00ff00', { shape: 'peony' });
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

  it('triggers decaying explosion flash lights, evicts the oldest slot past 4, and keeps ticking flashes after particles expire', async () => {
    let simTime = 1;
    const clockSpy = vi.spyOn(Clock.prototype, 'getElapsedTime').mockImplementation(() => simTime);
    stepRocketPositionMock.mockReturnValue({ newY: 10, exploded: true });

    let renderer: any;
    await ReactThreeTestRenderer.act(async () => {
      renderer = await ReactThreeTestRenderer.create(<FireworksManager />);
    });

    const lights = renderer.scene.findAllByType('PointLight').map((n: any) => n.instance);
    expect(lights).toHaveLength(4);
    expect(lights[0].distance).toBe(28);
    expect(lights[0].decay).toBe(2);

    // Spawn 5 explosions at staggered times to test oldest-slot eviction
    for (let i = 0; i < 4; i++) {
      simTime = 1 + i * 0.1;
      await ReactThreeTestRenderer.act(async () => {
        rocketStore.addRocket(new Vector3(i * 2, 0, 0), '#ff0000', {
          shape: 'peony',
          driftX: 0,
          driftZ: 0,
        });
      });
      await ReactThreeTestRenderer.act(async () => {
        await renderer.advanceFrames(1, 0.016);
      });
    }

    // Slot 0 was oldest (t=1.0), so the 5th explosion (mega at x=99) must evict slot 0
    simTime = 1.4;
    await ReactThreeTestRenderer.act(async () => {
      rocketStore.addRocket(new Vector3(99, 0, 0), '#00ffff', {
        tier: 'mega',
        shape: 'peony',
        driftX: 0,
        driftZ: 0,
      });
    });
    await ReactThreeTestRenderer.act(async () => {
      await renderer.advanceFrames(1, 0.016);
    });

    expect(lights[0].position.x).toBeCloseTo(99, 4);
    expect(lights[0].intensity).toBeCloseTo(36, 2);

    // Advance past flash duration (0.9s) and assert all flash lights cleanly reach exact 0
    simTime = 3.0;
    await ReactThreeTestRenderer.act(async () => {
      await renderer.advanceFrames(1, 0.016);
    });
    for (const light of lights) {
      expect(light.intensity).toBe(0);
    }

    // Rewinding clock (age < 0) keeps a newly triggered flash silent until age >= 0
    simTime = 5.0;
    await ReactThreeTestRenderer.act(async () => {
      rocketStore.addRocket(new Vector3(1, 2, 3), '#ffffff', {
        shape: 'peony',
        driftX: 0,
        driftZ: 0,
      });
    });
    await ReactThreeTestRenderer.act(async () => {
      await renderer.advanceFrames(1, 0.016);
    });
    expect(lights[0].intensity).toBeGreaterThan(0);

    // Wait until a clock rewind would make age < 0 (slot was spawned at 5.0)
    // Note: FireworksManager updates simTimeRef = uTime before running flashes,
    // so simulate by spawning at 5.0 and triggering next frame at 4.0.
    // On that frame, no new explosion runs; only existing flash slot evaluates age = -1.
    simTime = 4.0;
    await ReactThreeTestRenderer.act(async () => {
      await renderer.advanceFrames(1, 0.016);
    });
    expect(lights[0].intensity).toBe(0);

    clockSpy.mockRestore();
    await renderer.unmount();
  });

  it('spawns trails via time accumulator capped at 3 per frame and applies lateral drift', async () => {
    let simTime = 1;
    const clockSpy = vi.spyOn(Clock.prototype, 'getElapsedTime').mockImplementation(() => simTime);
    stepRocketPositionMock.mockImplementation((y, speed, delta) => ({
      newY: y + speed * delta,
      exploded: false,
    }));

    let renderer: any;
    await ReactThreeTestRenderer.act(async () => {
      renderer = await ReactThreeTestRenderer.create(<FireworksManager />);
    });

    const meshes = renderer.scene
      .findAll((n: any) => isInstancedMesh(n.instance))
      .map((node: any) => node.instance as InstancedMesh);
    const particleMesh = meshes.find((m: InstancedMesh) => m.instanceMatrix.count === 8000)!;

    await ReactThreeTestRenderer.act(async () => {
      rocketStore.addRocket(new Vector3(0, 0, 0), '#00ff88', {
        driftX: 2.5,
        driftZ: -1.5,
      });
    });

    // Small delta (0.01s < TRAIL_INTERVAL 0.025s) produces 0 trail particles
    await ReactThreeTestRenderer.act(async () => {
      simTime += 0.01;
      await renderer.advanceFrames(1, 0.01);
    });
    expect(particleMesh.count).toBe(0);

    // Clamped MAX_FRAME_DELTA (0.05s) + 0.01s = 0.06s -> spawns 2 trails (leaves 0.01s)
    await ReactThreeTestRenderer.act(async () => {
      simTime += 0.05;
      await renderer.advanceFrames(1, 0.05);
    });
    expect(particleMesh.count).toBe(2);

    // Mega rocket uses faster speed (17.5)
    stepRocketPositionMock.mockClear();
    await ReactThreeTestRenderer.act(async () => {
      rocketStore.addRocket(new Vector3(5, 0, 0), '#ff00ff', {
        tier: 'mega',
        driftX: 0,
        driftZ: 0,
      });
    });
    await ReactThreeTestRenderer.act(async () => {
      simTime += 0.016;
      await renderer.advanceFrames(1, 0.016);
    });
    expect(stepRocketPositionMock).toHaveBeenCalledWith(0, 17.5, 0.016, expect.any(Number));

    clockSpy.mockRestore();
    await renderer.unmount();
  });

  it('scales flash peakIntensity for reducedMotion and invokes onDetonate on explosion', async () => {
    const simTime = 1;
    const clockSpy = vi.spyOn(Clock.prototype, 'getElapsedTime').mockImplementation(() => simTime);
    stepRocketPositionMock.mockReturnValue({ newY: 12, exploded: true });
    const onDetonate = vi.fn();

    let renderer: any;
    await ReactThreeTestRenderer.act(async () => {
      renderer = await ReactThreeTestRenderer.create(
        <FireworksManager reducedMotion onDetonate={onDetonate} />
      );
    });

    const lights = renderer.scene.findAllByType('PointLight').map((n: any) => n.instance);

    await ReactThreeTestRenderer.act(async () => {
      rocketStore.addRocket(new Vector3(4, 0, 0), '#00ffff', {
        tier: 'mega',
        shape: 'willow',
        driftX: 0,
        driftZ: 0,
      });
    });
    await ReactThreeTestRenderer.act(async () => {
      await renderer.advanceFrames(1, 0.016);
    });

    expect(lights[0].intensity).toBeCloseTo(36 * 0.35, 2);
    expect(onDetonate).toHaveBeenCalledTimes(1);
    expect(onDetonate).toHaveBeenCalledWith(4, true, 'willow');

    clockSpy.mockRestore();
    await renderer.unmount();
  });
});

const isInstancedMesh = (value: unknown): value is InstancedMesh =>
  typeof value === 'object' && value !== null && (value as InstancedMesh).isInstancedMesh === true;
