import React from 'react';
import { describe, expect, it } from 'vitest';
import ReactThreeTestRenderer from '@react-three/test-renderer';
import type { InstancedMesh } from 'three';
import {
  ChimneySmoke,
  PUFFS_PER_CHIMNEY,
  SmokeMaterial,
  getChimneyTopPosition,
} from '@/components/ChimneySmoke';
import type { HousePlacement } from '@/utils/villageLayout';

const SAMPLE_HOUSES: readonly HousePlacement[] = [
  {
    key: 'house-1',
    position: [-8, 0, -4],
    rotation: 0,
    width: 4,
    height: 3,
    depth: 4,
    padRadius: 3.5,
  },
  {
    key: 'house-2',
    position: [6, 0, -6],
    rotation: Math.PI / 2,
    width: 6,
    height: 4,
    depth: 4,
    padRadius: 4.5,
  },
];

describe('ChimneySmoke', () => {
  it('renders a single InstancedMesh for all cottage chimneys with zero PointLights', async () => {
    const renderer = await ReactThreeTestRenderer.create(<ChimneySmoke houses={SAMPLE_HOUSES} />);

    const instancedMeshes = renderer.scene.findAll(
      (n) => (n.instance as unknown as InstancedMesh)?.isInstancedMesh === true
    );
    const pointLights = renderer.scene.findAllByType('PointLight');

    expect(instancedMeshes).toHaveLength(1);
    expect(pointLights).toHaveLength(0);

    const mesh = instancedMeshes[0].instance as unknown as InstancedMesh;
    expect(mesh.count).toBe(SAMPLE_HOUSES.length * PUFFS_PER_CHIMNEY);

    const initialVersion = mesh.instanceMatrix.version;
    await ReactThreeTestRenderer.act(async () => {
      await renderer.advanceFrames(2, 0.5);
    });
    expect(mesh.instanceMatrix.version).toBeGreaterThan(initialVersion);

    await renderer.unmount();
  });

  it('returns null when there are no houses', async () => {
    const renderer = await ReactThreeTestRenderer.create(<ChimneySmoke houses={[]} />);
    const instancedMeshes = renderer.scene.findAll(
      (n) => (n.instance as unknown as InstancedMesh)?.isInstancedMesh === true
    );

    expect(instancedMeshes).toHaveLength(0);
    await renderer.unmount();
  });

  it('computes rotated chimney top positions matching House offsets', () => {
    const [x1, y1, z1] = getChimneyTopPosition(SAMPLE_HOUSES[0]);
    expect(x1).toBeCloseTo(-7, 5);
    expect(y1).toBeCloseTo(5.35, 5);
    expect(z1).toBeCloseTo(-3, 5);

    // Rotated +90 deg around Y: (localX=1.5, localZ=1.0) -> (1.0, -1.5)
    const [x2, y2, z2] = getChimneyTopPosition(SAMPLE_HOUSES[1]);
    expect(x2).toBeCloseTo(7, 5);
    expect(y2).toBeCloseTo(6.35, 5);
    expect(z2).toBeCloseTo(-7.5, 5);
  });

  it('uses a readable smoke material opacity and emits visible puff scales aloft', async () => {
    expect(SmokeMaterial.opacity).toBeGreaterThanOrEqual(0.45);
    expect(SmokeMaterial.emissiveIntensity).toBeLessThan(0.88);
    expect(SmokeMaterial.transparent).toBe(true);
    expect(SmokeMaterial.depthWrite).toBe(false);

    const renderer = await ReactThreeTestRenderer.create(<ChimneySmoke houses={SAMPLE_HOUSES} />);
    const instancedMeshes = renderer.scene.findAll(
      (n) => (n.instance as unknown as InstancedMesh)?.isInstancedMesh === true
    );
    const mesh = instancedMeshes[0].instance as unknown as InstancedMesh;

    await ReactThreeTestRenderer.act(async () => {
      await renderer.advanceFrames(1, 0.5);
    });

    // Extract max instance scale from the 4x4 column-major instanceMatrix buffer
    let maxScale = 0;
    const arr = mesh.instanceMatrix.array;
    for (let i = 0; i < mesh.count; i++) {
      const o = i * 16;
      const sx = Math.hypot(arr[o], arr[o + 1], arr[o + 2]);
      if (sx > maxScale) maxScale = sx;
    }
    expect(maxScale).toBeGreaterThan(0.35);

    await renderer.unmount();
  });
});
