import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import ReactThreeTestRenderer from '@react-three/test-renderer';
import { SkyLantern } from '@/components/SkyLantern';
import type { Group } from 'three';

describe('SkyLantern', () => {
  it('has proper displayName for debugging', () => {
    expect(SkyLantern.displayName).toBe('SkyLantern');
  });

  it('moves upward and sways on frames without a per-instance pointLight', async () => {
    // Make randomOffset/speed deterministic
    vi.spyOn(Math, 'random')
      .mockReturnValueOnce(0) // randomOffset
      .mockReturnValueOnce(0); // speed (0.5)

    const renderer = await ReactThreeTestRenderer.create(<SkyLantern position={[0, 0, 0]} />);
    const groupNode = renderer.scene.findByType('Group');
    const pointLights = renderer.scene.findAllByType('PointLight');
    const group = groupNode.instance as unknown as Group;

    expect(pointLights).toHaveLength(0);

    const y0 = group.position.y;

    await ReactThreeTestRenderer.act(async () => {
      await renderer.advanceFrames(2, 1);
    });

    expect(group.position.y).toBeGreaterThan(y0);

    await renderer.unmount();
  });

  it('wraps back to bottom after exceeding max height', async () => {
    vi.spyOn(Math, 'random')
      .mockReturnValueOnce(0) // randomOffset
      .mockReturnValueOnce(0) // speed
      .mockReturnValue(0.5);

    const renderer = await ReactThreeTestRenderer.create(<SkyLantern position={[0, 41, 0]} />);
    const groupNode = renderer.scene.findByType('Group');
    const group = groupNode.instance as unknown as Group;

    await ReactThreeTestRenderer.act(async () => {
      await renderer.advanceFrames(1, 1);
    });

    // After reset, y should be near -5 (plus one additional speed increment)
    expect(group.position.y).toBeLessThan(0);
    await renderer.unmount();
  });
});
