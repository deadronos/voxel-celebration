import { afterEach, describe, expect, it, vi } from 'vitest';
import ReactThreeTestRenderer from '@react-three/test-renderer';
import {
  SkyLantern,
  MIN_Y,
  FADE_IN_END_Y,
  FADE_OUT_START_Y,
  MAX_Y,
  computeLanternScale,
} from '@/components/SkyLantern';
import { MAX_FRAME_DELTA } from '@/constants';
import { createRng } from '@/utils/voxelBuilder';
import { positionSeed } from '@/utils/voxelModels';
import type { Group } from 'three';

describe('SkyLantern', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('has proper displayName for debugging', () => {
    expect(SkyLantern.displayName).toBe('SkyLantern');
  });

  it('moves upward and sways on frames without a per-instance pointLight', async () => {
    const renderer = await ReactThreeTestRenderer.create(<SkyLantern position={[0, 12, 0]} />);
    const groupNode = renderer.scene.findByType('Group');
    const pointLights = renderer.scene.findAllByType('PointLight');
    const group = groupNode.instance as unknown as Group;

    expect(pointLights).toHaveLength(0);

    const y0 = group.position.y;

    await ReactThreeTestRenderer.act(async () => {
      await renderer.advanceFrames(2, 1);
    });

    expect(group.position.y).toBeGreaterThan(y0);
    expect(group.scale.x).toBe(1);

    await renderer.unmount();
  });

  it('wraps back to bottom after exceeding max height and fades scale near respawn bounds', async () => {
    const renderer = await ReactThreeTestRenderer.create(<SkyLantern position={[0, 41, 0]} />);
    const groupNode = renderer.scene.findByType('Group');
    const group = groupNode.instance as unknown as Group;

    await ReactThreeTestRenderer.act(async () => {
      await renderer.advanceFrames(1, 1);
    });

    // After reset, y should be MIN_Y (7) and scale faded to 0
    expect(group.position.y).toBe(MIN_Y);
    expect(group.position.y).toBe(7);
    expect(group.scale.x).toBe(0);
    await renderer.unmount();
  });

  it('computes smooth scale fade-in and fade-out near vertical bounds', () => {
    expect(MIN_Y).toBe(7);
    expect(FADE_IN_END_Y).toBe(10);
    expect(FADE_OUT_START_Y).toBe(34);
    expect(MAX_Y).toBe(40);
    expect(computeLanternScale(0)).toBe(0);
    expect(computeLanternScale(7)).toBe(0);
    expect(computeLanternScale(8.5)).toBeCloseTo(0.5, 5);
    expect(computeLanternScale(10)).toBe(1);
    expect(computeLanternScale(15)).toBe(1);
    expect(computeLanternScale(34)).toBe(1);
    expect(computeLanternScale(37)).toBeCloseTo(0.5, 5);
    expect(computeLanternScale(40)).toBe(0);
  });

  it('clamps frame delta to [0, MAX_FRAME_DELTA] during ascent', async () => {
    const rng = createRng(positionSeed([0, 10, 0], 41));
    rng(); // color index
    rng(); // randomOffset
    const expectedSpeed = 0.5 + rng() * 0.5;

    const renderer = await ReactThreeTestRenderer.create(<SkyLantern position={[0, 10, 0]} />);
    const groupNode = renderer.scene.findByType('Group');
    const group = groupNode.instance as unknown as Group;

    const y0 = group.position.y;

    // Huge positive delta must be clamped to MAX_FRAME_DELTA
    await ReactThreeTestRenderer.act(async () => {
      await renderer.advanceFrames(1, 10);
    });
    expect(group.position.y).toBeCloseTo(y0 + expectedSpeed * MAX_FRAME_DELTA, 6);

    const yAfterClampedStep = group.position.y;

    // Negative delta must be clamped to 0 (no downward jump)
    await ReactThreeTestRenderer.act(async () => {
      await renderer.advanceFrames(1, -5);
    });
    expect(group.position.y).toBeCloseTo(yAfterClampedStep, 6);

    await renderer.unmount();
  });

  it('derives ascent speed, drift phase, and default color deterministically per position', async () => {
    const randomSpy = vi.spyOn(Math, 'random');

    randomSpy.mockReturnValue(0.0);
    const rendererA = await ReactThreeTestRenderer.create(<SkyLantern position={[2, 12, -3]} />);
    await ReactThreeTestRenderer.act(async () => {
      await rendererA.advanceFrames(1, 0.04);
    });
    const groupA = rendererA.scene.findByType('Group').instance as unknown as Group;
    const stateA = {
      x: groupA.position.x,
      y: groupA.position.y,
      z: groupA.position.z,
      rx: groupA.rotation.x,
      rz: groupA.rotation.z,
    };
    await rendererA.unmount();

    randomSpy.mockReturnValue(0.99);
    const rendererB = await ReactThreeTestRenderer.create(<SkyLantern position={[2, 12, -3]} />);
    await ReactThreeTestRenderer.act(async () => {
      await rendererB.advanceFrames(1, 0.04);
    });
    const groupB = rendererB.scene.findByType('Group').instance as unknown as Group;
    expect(groupB.position.x).toBeCloseTo(stateA.x, 6);
    expect(groupB.position.y).toBeCloseTo(stateA.y, 6);
    expect(groupB.position.z).toBeCloseTo(stateA.z, 6);
    expect(groupB.rotation.x).toBeCloseTo(stateA.rx, 6);
    expect(groupB.rotation.z).toBeCloseTo(stateA.rz, 6);
    await rendererB.unmount();

    const rendererC = await ReactThreeTestRenderer.create(<SkyLantern position={[8, 12, 4]} />);
    await ReactThreeTestRenderer.act(async () => {
      await rendererC.advanceFrames(1, 0.04);
    });
    const groupC = rendererC.scene.findByType('Group').instance as unknown as Group;
    expect(groupC.position.y).not.toBeCloseTo(stateA.y, 6);
    await rendererC.unmount();
  });

  it('re-centers drift when the position prop updates', async () => {
    const renderer = await ReactThreeTestRenderer.create(<SkyLantern position={[0, 12, 0]} />);
    await ReactThreeTestRenderer.act(async () => {
      await renderer.advanceFrames(1, 0.04);
    });
    const group = renderer.scene.findByType('Group').instance as unknown as Group;
    expect(Math.abs(group.position.x)).toBeLessThan(3);

    await ReactThreeTestRenderer.act(async () => {
      await renderer.update(<SkyLantern position={[20, 12, -10]} />);
      await renderer.advanceFrames(1, 0.04);
    });
    // Drift amplitude is at most 2.0 (1.5 + 0.5) around the updated [20, 12, -10]
    expect(Math.abs(group.position.x - 20)).toBeLessThanOrEqual(2.01);
    expect(Math.abs(group.position.z - -10)).toBeLessThanOrEqual(2.01);

    await renderer.unmount();
  });
});
