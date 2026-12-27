import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import ReactThreeTestRenderer from '@react-three/test-renderer';
import { InstancedVoxels, type VoxelInstance } from '@/components/InstancedVoxels';
import { type InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3 } from 'three';

type SceneNode = { instance: unknown };
type RendererWithSceneFind = {
  scene: {
    find: (predicate: (node: SceneNode) => boolean) => SceneNode;
  };
};

const isInstancedMesh = (value: unknown): value is InstancedMesh =>
  typeof value === 'object' && value !== null && (value as InstancedMesh).isInstancedMesh === true;

const findInstancedMesh = (renderer: RendererWithSceneFind): InstancedMesh => {
  const node = renderer.scene.find((n) => isInstancedMesh(n.instance));
  const inst = node.instance;
  if (!isInstancedMesh(inst)) throw new Error('Expected an InstancedMesh in the scene');
  return inst;
};

describe('InstancedVoxels', () => {
  it('creates an InstancedMesh with expected count and instanceColor', async () => {
    const instances: VoxelInstance[] = [{ position: [0, 0, 0], color: '#ff0000' }];
    const renderer = await ReactThreeTestRenderer.create(<InstancedVoxels instances={instances} />);

    const mesh = findInstancedMesh(renderer);
    expect(mesh.count).toBe(1);
    expect(mesh.instanceColor).toBeTruthy();
    expect(mesh.geometry.boundingBox).toBeTruthy();
    expect(mesh.geometry.boundingSphere).toBeTruthy();

    await renderer.unmount();
  });

  it('returns null when instances is empty', async () => {
    const renderer = await ReactThreeTestRenderer.create(<InstancedVoxels instances={[]} />);
    const all = renderer.scene.findAllByType('InstancedMesh');
    expect(all).toHaveLength(0);
    await renderer.unmount();
  });

  it('honors per-instance scale values', async () => {
    const instances: VoxelInstance[] = [
      { position: [0, 0, 0], color: '#ff0000' },
      { position: [1, 0, 0], color: '#00ff00', scale: [2, 3, 4] },
    ];

    const renderer = await ReactThreeTestRenderer.create(<InstancedVoxels instances={instances} />);
    const mesh = findInstancedMesh(renderer);

    // Matrix for instance #1 should include the provided scale
    const m = new Matrix4();
    mesh.getMatrixAt(1, m);
    const scale = new Vector3();
    const pos = new Vector3();
    const quat = new Quaternion();
    m.decompose(pos, quat, scale);

    expect(scale.x).toBeCloseTo(2, 6);
    expect(scale.y).toBeCloseTo(3, 6);
    expect(scale.z).toBeCloseTo(4, 6);

    await renderer.unmount();
  });

  it('disposes InstancedMesh GPU buffers on unmount without disposing shared geometry/material', async () => {
    const instances: VoxelInstance[] = [{ position: [0, 0, 0], color: '#ff0000' }];
    const renderer = await ReactThreeTestRenderer.create(<InstancedVoxels instances={instances} />);
    const mesh = findInstancedMesh(renderer);

    const meshDisposeSpy = vi.spyOn(mesh, 'dispose');
    const geometryDisposeSpy = vi.spyOn(mesh.geometry, 'dispose');

    await renderer.unmount();

    expect(meshDisposeSpy).toHaveBeenCalledTimes(1);
    expect(geometryDisposeSpy).not.toHaveBeenCalled();
  });

  it('swaps material in place without reconstructing, and re-applies updated material on length-triggered recreation', async () => {
    const matA = new MeshStandardMaterial({ color: '#ff0000' });
    const matB = new MeshStandardMaterial({ color: '#00ffff' });
    const matADisposeSpy = vi.spyOn(matA, 'dispose');
    const matBDisposeSpy = vi.spyOn(matB, 'dispose');

    const oneInstance: VoxelInstance[] = [{ position: [0, 0, 0], color: '#ffffff' }];
    const twoInstances: VoxelInstance[] = [
      { position: [0, 0, 0], color: '#ffffff' },
      { position: [1, 0, 0], color: '#ffffff' },
    ];

    const renderer = await ReactThreeTestRenderer.create(
      <InstancedVoxels instances={oneInstance} material={matA} />
    );
    const initialMesh = findInstancedMesh(renderer);
    const initialMeshDisposeSpy = vi.spyOn(initialMesh, 'dispose');
    const geometryDisposeSpy = vi.spyOn(initialMesh.geometry, 'dispose');
    expect(initialMesh.material).toBe(matA);

    // Swap material while instances.length stays the same -> same InstancedMesh, no dispose
    await ReactThreeTestRenderer.act(async () => {
      await renderer.update(<InstancedVoxels instances={oneInstance} material={matB} />);
    });
    const swappedMesh = findInstancedMesh(renderer);
    expect(swappedMesh).toBe(initialMesh);
    expect(swappedMesh.material).toBe(matB);
    expect(initialMeshDisposeSpy).not.toHaveBeenCalled();
    expect(matADisposeSpy).not.toHaveBeenCalled();

    // Change instances.length after material changed -> reconstructs mesh with matB still applied
    await ReactThreeTestRenderer.act(async () => {
      await renderer.update(<InstancedVoxels instances={twoInstances} material={matB} />);
    });
    const recreatedMesh = findInstancedMesh(renderer);
    expect(recreatedMesh).not.toBe(initialMesh);
    expect(recreatedMesh.count).toBe(2);
    expect(recreatedMesh.material).toBe(matB);
    // Dispose may run from both our effect cleanup and R3F's instance swap (InstancedMesh.dispose is idempotent)
    expect(initialMeshDisposeSpy).toHaveBeenCalled();
    expect(geometryDisposeSpy).not.toHaveBeenCalled();
    expect(matADisposeSpy).not.toHaveBeenCalled();
    expect(matBDisposeSpy).not.toHaveBeenCalled();

    await renderer.unmount();
    expect(matADisposeSpy).not.toHaveBeenCalled();
    expect(matBDisposeSpy).not.toHaveBeenCalled();
    matA.dispose();
    matB.dispose();
  });
});
