import { afterEach, describe, expect, it, vi } from 'vitest';
import ReactThreeTestRenderer from '@react-three/test-renderer';
import type { InstancedMesh, MeshStandardMaterial, Vector3 } from 'three';

import * as voxelModels from '@/utils/voxelModels';
import { LaunchPad } from '@/components/LaunchPad';

type SceneNode = {
  instance: unknown;
  props: Record<string, unknown>;
};

const isInstancedMesh = (value: unknown): value is InstancedMesh =>
  typeof value === 'object' && value !== null && (value as InstancedMesh).isInstancedMesh === true;

describe('LaunchPad', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('builds voxel geometry once, swaps cached beacon materials on hover without rebuilding the InstancedMesh, and fires from the mortar tube on click', async () => {
    const buildSpy = vi.spyOn(voxelModels, 'buildLaunchPadVoxels');
    const onShootMega = vi.fn();

    let renderer!: Awaited<ReturnType<typeof ReactThreeTestRenderer.create>>;
    await ReactThreeTestRenderer.act(async () => {
      renderer = await ReactThreeTestRenderer.create(
        <LaunchPad position={[2, 1, -3]} onShootMega={onShootMega} />
      );
    });

    expect(buildSpy).toHaveBeenCalledTimes(1);
    expect(buildSpy).toHaveBeenCalledWith(false);

    const meshNodes = renderer.scene.findAll((node: SceneNode) => isInstancedMesh(node.instance));
    expect(meshNodes).toHaveLength(2);

    // Solid mesh has more instances than the emissive beacon mesh
    const emissiveMesh = meshNodes
      .map((node: SceneNode) => node.instance as InstancedMesh)
      .reduce((min, mesh) => (mesh.count < min.count ? mesh : min));

    const initialCount = emissiveMesh.count;
    const initialMatrixBuffer = emissiveMesh.instanceMatrix;
    const idleMaterial = emissiveMesh.material as MeshStandardMaterial;

    expect(initialCount).toBeGreaterThan(0);
    expect(idleMaterial.color.getHexString()).toBe('000000');
    expect(idleMaterial.emissive.getHexString()).toBe('ffaa33');
    expect(idleMaterial.emissiveIntensity).toBeCloseTo(1.1, 6);
    expect(idleMaterial.toneMapped).toBe(false);

    // Find the interactive VoxelModel group wrapping the LaunchPad
    const interactiveGroup = renderer.scene.find(
      (node: SceneNode) => typeof node.props.onPointerOver === 'function'
    );

    // Hover: must not rebuild voxel data or recreate the emissive InstancedMesh
    await ReactThreeTestRenderer.act(async () => {
      (interactiveGroup.props.onPointerOver as () => void)();
    });

    expect(buildSpy).toHaveBeenCalledTimes(1);

    const meshNodesAfterHover = renderer.scene.findAll((node: SceneNode) =>
      isInstancedMesh(node.instance)
    );
    const emissiveMeshAfterHover = meshNodesAfterHover
      .map((node: SceneNode) => node.instance as InstancedMesh)
      .reduce((min, mesh) => (mesh.count < min.count ? mesh : min));

    expect(emissiveMeshAfterHover).toBe(emissiveMesh);
    expect(emissiveMeshAfterHover.count).toBe(initialCount);
    expect(emissiveMeshAfterHover.instanceMatrix).toBe(initialMatrixBuffer);

    const hoverMaterial = emissiveMeshAfterHover.material as MeshStandardMaterial;
    expect(hoverMaterial).not.toBe(idleMaterial);
    expect(hoverMaterial.color.getHexString()).toBe('000000');
    expect(hoverMaterial.emissive.getHexString()).toBe('00ffff');
    expect(hoverMaterial.emissiveIntensity).toBeCloseTo(2.2, 6);
    expect(hoverMaterial.toneMapped).toBe(false);

    // Unhover: restores exact idle material without rebuilding
    await ReactThreeTestRenderer.act(async () => {
      (interactiveGroup.props.onPointerOut as () => void)();
    });

    expect(buildSpy).toHaveBeenCalledTimes(1);
    expect(emissiveMeshAfterHover.material).toBe(idleMaterial);
    expect(emissiveMeshAfterHover.instanceMatrix).toBe(initialMatrixBuffer);

    // Click launches mega rocket from (x, y + 1.8, z)
    const stopPropagation = vi.fn();
    await ReactThreeTestRenderer.act(async () => {
      (interactiveGroup.props.onClick as (event: { stopPropagation: () => void }) => void)({
        stopPropagation,
      });
    });

    expect(stopPropagation).toHaveBeenCalledTimes(1);
    expect(onShootMega).toHaveBeenCalledTimes(1);
    const [launchPos, color, options] = onShootMega.mock.calls[0] as [
      Vector3,
      string,
      { tier?: string; shape?: string; secondaryColor?: string },
    ];
    expect(launchPos.x).toBe(2);
    expect(launchPos.y).toBeCloseTo(2.8, 6);
    expect(launchPos.z).toBe(-3);
    expect(color).toMatch(/^#[0-9a-f]{6}$/i);
    expect(options?.tier).toBe('mega');
    expect(['double-ring', 'willow', 'strobe', 'peony']).toContain(options?.shape);
    expect(options?.secondaryColor).toMatch(/^#[0-9a-f]{6}$/i);

    await renderer.unmount();
  });

  it('stops pointerUp propagation and ref-counts document.body cursor across multiple hovered pads', async () => {
    document.body.style.cursor = '';
    const onShootMega = vi.fn();

    let r1!: Awaited<ReturnType<typeof ReactThreeTestRenderer.create>>;
    let r2!: Awaited<ReturnType<typeof ReactThreeTestRenderer.create>>;
    await ReactThreeTestRenderer.act(async () => {
      r1 = await ReactThreeTestRenderer.create(
        <LaunchPad position={[0, 0, 0]} onShootMega={onShootMega} />
      );
      r2 = await ReactThreeTestRenderer.create(
        <LaunchPad position={[5, 0, 0]} onShootMega={onShootMega} />
      );
    });

    const g1 = r1.scene.find((n: SceneNode) => typeof n.props.onPointerOver === 'function');
    const g2 = r2.scene.find((n: SceneNode) => typeof n.props.onPointerOver === 'function');

    const stopPointerUp = vi.fn();
    (g1.props.onPointerUp as (e: { stopPropagation: () => void }) => void)({
      stopPropagation: stopPointerUp,
    });
    expect(stopPointerUp).toHaveBeenCalledTimes(1);

    await ReactThreeTestRenderer.act(async () => {
      (g1.props.onPointerOver as () => void)();
    });
    expect(document.body.style.cursor).toBe('pointer');

    await ReactThreeTestRenderer.act(async () => {
      (g2.props.onPointerOver as () => void)();
    });
    expect(document.body.style.cursor).toBe('pointer');

    // Unmounting/unhovering only one keeps cursor as pointer
    await ReactThreeTestRenderer.act(async () => {
      (g1.props.onPointerOut as () => void)();
    });
    expect(document.body.style.cursor).toBe('pointer');

    // Unmounting the second hovered pad resets cursor cleanly
    await r2.unmount();
    expect(document.body.style.cursor).toBe('');

    await r1.unmount();
  });

  it('ignores click launches when pointer drag delta exceeds 5px', async () => {
    const onShootMega = vi.fn();
    let renderer!: Awaited<ReturnType<typeof ReactThreeTestRenderer.create>>;
    await ReactThreeTestRenderer.act(async () => {
      renderer = await ReactThreeTestRenderer.create(
        <LaunchPad position={[0, 0, 0]} onShootMega={onShootMega} />
      );
    });

    const interactiveGroup = renderer.scene.find(
      (node: SceneNode) => typeof node.props.onPointerOver === 'function'
    );
    const stopPropagation = vi.fn();
    await ReactThreeTestRenderer.act(async () => {
      (
        interactiveGroup.props.onClick as (event: {
          stopPropagation: () => void;
          delta?: number;
        }) => void
      )({ stopPropagation, delta: 12 });
    });

    expect(stopPropagation).toHaveBeenCalledTimes(1);
    expect(onShootMega).not.toHaveBeenCalled();

    await renderer.unmount();
  });
});
