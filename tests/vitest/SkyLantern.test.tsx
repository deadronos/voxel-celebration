import React from 'react';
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
import type { Group } from 'three';

describe('SkyLantern', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('has proper displayName for debugging', () => {
    expect(SkyLantern.displayName).toBe('SkyLantern');
  });

  it('moves upward and sways on frames without a per-instance pointLight', async () => {
    // Make randomColor, randomOffset, and speed deterministic
    vi.spyOn(Math, 'random')
      .mockReturnValueOnce(0) // randomColor
      .mockReturnValueOnce(0) // randomOffset
      .mockReturnValueOnce(0); // speed (0.5)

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
    vi.spyOn(Math, 'random')
      .mockReturnValueOnce(0) // randomColor
      .mockReturnValueOnce(0) // randomOffset
      .mockReturnValueOnce(0) // speed
      .mockReturnValue(0.5);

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
    vi.spyOn(Math, 'random').mockReturnValue(0); // deterministic randomColor, randomOffset, and speed = 0.5

    const renderer = await ReactThreeTestRenderer.create(<SkyLantern position={[0, 10, 0]} />);
    const groupNode = renderer.scene.findByType('Group');
    const group = groupNode.instance as unknown as Group;

    const y0 = group.position.y;

    // Huge positive delta must be clamped to MAX_FRAME_DELTA (0.05 * 0.5 = 0.025)
    await ReactThreeTestRenderer.act(async () => {
      await renderer.advanceFrames(1, 10);
    });
    expect(group.position.y).toBeCloseTo(y0 + 0.5 * MAX_FRAME_DELTA, 6);

    const yAfterClampedStep = group.position.y;

    // Negative delta must be clamped to 0 (no downward jump)
    await ReactThreeTestRenderer.act(async () => {
      await renderer.advanceFrames(1, -5);
    });
    expect(group.position.y).toBeCloseTo(yAfterClampedStep, 6);

    await renderer.unmount();
  });
});
