import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ReactThreeTestRenderer from '@react-three/test-renderer';
import * as THREE from 'three';
import { TwinklingVoxels } from '@/components/TwinklingVoxels';
import { getFireworksParticleMaterial, getSharedBoxGeometry } from '@/utils/threeCache';

const isInstancedMesh = (value: unknown): value is THREE.InstancedMesh =>
  typeof value === 'object' && value !== null && (value as THREE.InstancedMesh).isInstancedMesh;

describe('TwinklingVoxels', () => {
  afterEach(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    vi.restoreAllMocks();
  });

  it('returns null when instances array is empty', async () => {
    const renderer = await ReactThreeTestRenderer.create(<TwinklingVoxels instances={[]} />);
    const meshes = renderer.scene.findAll((n: { instance: unknown }) =>
      isInstancedMesh(n.instance)
    );
    expect(meshes).toHaveLength(0);
    await renderer.unmount();
  });

  it('initializes instanceColor, keeps shared material unmutated, twinkles on useFrame, skips when hidden, and disposes only mesh on unmount', async () => {
    const sharedGeom = getSharedBoxGeometry();
    const sharedMat = getFireworksParticleMaterial();
    const matColorHexBefore = sharedMat.color.getHexString();
    const geomDisposeSpy = vi.spyOn(sharedGeom, 'dispose');
    const matDisposeSpy = vi.spyOn(sharedMat, 'dispose');

    const instances = [
      { position: [0, 1, 0] as const, color: '#ffaa33' },
      { position: [2, 1, -1] as const, color: '#00ffff', scale: [0.5, 0.5, 0.5] as const },
    ];

    const renderer = await ReactThreeTestRenderer.create(<TwinklingVoxels instances={instances} />);
    const meshNode = renderer.scene.find((n: { instance: unknown }) => isInstancedMesh(n.instance));
    const mesh = meshNode.instance as THREE.InstancedMesh;

    expect(mesh.count).toBe(2);
    expect(mesh.geometry).toBe(sharedGeom);
    expect(mesh.material).toBe(sharedMat);
    expect(mesh.instanceColor).toBeTruthy();
    expect(mesh.instanceColor!.usage).toBe(THREE.DynamicDrawUsage);
    expect(mesh.instanceMatrix.usage).toBe(THREE.StaticDrawUsage);

    const meshDisposeSpy = vi.spyOn(mesh, 'dispose');
    const initialVersion = mesh.instanceColor!.version;

    // Frame updates twinkle colors and do not mutate shared material
    await ReactThreeTestRenderer.act(async () => {
      await renderer.advanceFrames(2, 0.25);
    });
    expect(mesh.instanceColor!.version).toBeGreaterThan(initialVersion);
    expect(sharedMat.color.getHexString()).toBe(matColorHexBefore);

    // Hidden tab skips updates
    const hiddenVersion = mesh.instanceColor!.version;
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    await ReactThreeTestRenderer.act(async () => {
      await renderer.advanceFrames(2, 0.25);
    });
    expect(mesh.instanceColor!.version).toBe(hiddenVersion);

    // Unmount disposes the InstancedMesh instance buffers without touching shared geometry/material
    await renderer.unmount();
    expect(meshDisposeSpy).toHaveBeenCalledTimes(1);
    expect(geomDisposeSpy).not.toHaveBeenCalled();
    expect(matDisposeSpy).not.toHaveBeenCalled();
  });
});
