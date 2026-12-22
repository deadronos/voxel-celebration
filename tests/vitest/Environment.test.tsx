import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';

const instancedCalls: Array<{ instances: unknown; material?: unknown }> = [];
const getVoxelMaterialSpy = vi.fn((args: unknown) => {
  void args;
  return { kind: 'mockMaterial' };
});
const getFireworksParticleMaterialSpy = vi.fn(() => ({ kind: 'mockEmissiveMaterial' }));

vi.mock('@/components/InstancedVoxels', () => ({
  InstancedVoxels: ({ instances, material }: { instances: unknown; material?: unknown }) => {
    instancedCalls.push({ instances, material });
    return <div data-testid="instanced" />;
  },
}));

vi.mock('@/utils/threeCache', () => ({
  getVoxelMaterial: (args: unknown) => getVoxelMaterialSpy(args),
  getFireworksParticleMaterial: () => getFireworksParticleMaterialSpy(),
}));

import { Tree, StreetLight, Ground, Bush, VillageDetails } from '@/components/Environment';

afterEach(() => {
  instancedCalls.length = 0;
  getVoxelMaterialSpy.mockClear();
  getFireworksParticleMaterialSpy.mockClear();
  vi.restoreAllMocks();
});

describe('Tree', () => {
  it('renders finely-grained conifer voxels', () => {
    render(<Tree position={[0, 0, 0]} />);
    const solidCount = (instancedCalls[0]?.instances as unknown[])?.length ?? 0;
    expect(solidCount).toBeGreaterThan(80);
  });

  it('renders fairy-light emissive voxels when festive is true', () => {
    render(<Tree position={[-5, 0, 5]} festive />);
    expect(instancedCalls.length).toBeGreaterThanOrEqual(2);
    const emissiveCount = (instancedCalls[1]?.instances as unknown[])?.length ?? 0;
    expect(emissiveCount).toBeGreaterThan(0);
  });

  it('renders with memoization (displayName is set)', () => {
    expect(Tree.displayName).toBe('Tree');
  });
});

describe('StreetLight', () => {
  it('renders detailed lantern post and emissive core without a per-instance pointLight', () => {
    const { container } = render(<StreetLight position={[0, 0, 0]} />);

    expect(container.querySelector('pointlight')).toBeFalsy();

    const counts = instancedCalls.map((c) => (c.instances as unknown[]).length);
    expect(counts[0]).toBeGreaterThan(20);
    expect(counts[1]).toBeGreaterThanOrEqual(3);

    expect(getVoxelMaterialSpy).toHaveBeenCalledWith(
      expect.objectContaining({ emissive: '#fffacd', emissiveIntensity: 0.8 })
    );
  });

  it('renders with memoization (displayName is set)', () => {
    expect(StreetLight.displayName).toBe('StreetLight');
  });
});

describe('Ground', () => {
  it('renders finely terraced terrain voxels', () => {
    render(<Ground />);
    const count = (instancedCalls[0]?.instances as unknown[])?.length ?? 0;
    expect(count).toBeGreaterThan(1000);
  });

  it('renders with memoization (displayName is set)', () => {
    expect(Ground.displayName).toBe('Ground');
  });
});

describe('Bush', () => {
  it('renders an organic snow-dusted shrub cluster', () => {
    render(<Bush position={[0, 0, 0]} />);
    const count = (instancedCalls[0]?.instances as unknown[])?.length ?? 0;
    expect(count).toBeGreaterThan(30);
  });

  it('renders with memoization (displayName is set)', () => {
    expect(Bush.displayName).toBe('Bush');
  });
});

describe('VillageDetails', () => {
  it('renders pier, snowmen, shoreline rocks, fence, and perimeter pines', () => {
    render(<VillageDetails />);
    const solidCount = (instancedCalls[0]?.instances as unknown[])?.length ?? 0;
    const emissiveCount = (instancedCalls[1]?.instances as unknown[])?.length ?? 0;
    expect(solidCount).toBeGreaterThan(500);
    expect(emissiveCount).toBeGreaterThan(0);
  });

  it('renders with memoization (displayName is set)', () => {
    expect(VillageDetails.displayName).toBe('VillageDetails');
  });
});
