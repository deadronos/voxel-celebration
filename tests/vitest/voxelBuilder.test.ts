import { describe, expect, it } from 'vitest';
import { VoxelGrid, createRng, fbm2D, hash2D, jitterColor, shadeColor } from '@/utils/voxelBuilder';

describe('voxelBuilder', () => {
  it('produces deterministic sequences from createRng', () => {
    const a = createRng(42);
    const b = createRng(42);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });

  it('returns bounded values from hash2D and fbm2D', () => {
    for (let i = -5; i <= 5; i++) {
      const h = hash2D(i, i * 2, 17);
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThan(1);

      const n = fbm2D(i * 0.3, -i * 0.2, 3, 99);
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThanOrEqual(1);
    }
  });

  it('shades and jitters hex colors cleanly', () => {
    expect(shadeColor('#808080', 0.5)).toBe('#404040');
    expect(shadeColor('#ffffff', 2)).toBe('#ffffff');

    const jittered = jitterColor('#886644', 0.1, createRng(123));
    expect(jittered).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('culls interior solid voxels completely surrounded on all 6 cardinal sides', () => {
    const grid = new VoxelGrid();
    grid.fillBox(0, 0, 0, 2, 2, 2, '#ff0000');

    const culled = grid.toInstances({ voxelSize: 0.25, cullHidden: true });
    const unculled = grid.toInstances({ voxelSize: 0.25, cullHidden: false });

    // 3x3x3 cube has 27 voxels; 1 center voxel is fully occluded
    expect(unculled.solid).toHaveLength(27);
    expect(culled.solid).toHaveLength(26);
  });

  it('separates emissive voxels and never culls them', () => {
    const grid = new VoxelGrid();
    grid.fillBox(0, 0, 0, 2, 2, 2, '#555555');
    grid.set(1, 1, 1, '#ffee66', true);

    const result = grid.toInstances({ voxelSize: 0.5, cullHidden: true });
    expect(result.emissive).toHaveLength(1);
    expect(result.emissive[0].color).toBe('#ffee66');
    expect(result.emissive[0].scale).toEqual([0.5, 0.5, 0.5]);
    expect(result.solid).toHaveLength(26);
  });

  it('applies ambient occlusion darkening to occluded crevice neighbors', () => {
    const grid = new VoxelGrid();
    grid.set(0, 0, 0, '#ffffff');
    grid.set(1, 0, 0, '#ffffff');
    grid.set(0, 1, 0, '#ffffff');

    const ao = grid.toInstances({
      voxelSize: 0.25,
      cullHidden: false,
      ambientOcclusion: true,
      aoStrength: 0.3,
    });
    const baseVoxel = ao.solid.find(
      (v) => v.position[0] === 0 && v.position[1] === 0 && v.position[2] === 0
    );
    expect(baseVoxel?.color).not.toBe('#ffffff');
  });
});
