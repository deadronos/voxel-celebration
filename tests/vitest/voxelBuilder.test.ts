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

  it('supports full integer range [-2048, 2047] and normalizes -0 to 0', () => {
    const grid = new VoxelGrid();
    grid.set(-2048, -2048, -2048, '#112233');
    grid.set(2047, 2047, 2047, '#445566');
    grid.set(-0, 0, -0, '#abcdef');

    expect(grid.get(-2048, -2048, -2048)?.color).toBe('#112233');
    expect(grid.get(2047, 2047, 2047)?.color).toBe('#445566');
    expect(grid.get(0, 0, 0)?.color).toBe('#abcdef');
    expect(grid.size).toBe(3);

    const out = grid.toInstances({ voxelSize: 1, cullHidden: true, ambientOcclusion: true });
    expect(out.solid).toHaveLength(3);
    expect(out.solid.map((v) => v.position)).toEqual([
      [-2048, -2048, -2048],
      [2047, 2047, 2047],
      [0, 0, 0],
    ]);
  });

  it('throws RangeError for coordinates outside [-2048, 2047], non-finite values, and invalid fillBox bounds', () => {
    const grid = new VoxelGrid();
    expect(() => grid.set(-2049, 0, 0, '#ffffff')).toThrow(RangeError);
    expect(() => grid.set(0, 2048, 0, '#ffffff')).toThrow(RangeError);
    expect(() => grid.get(0, 0, -2049)).toThrow(RangeError);
    expect(() => grid.has(2048, 0, 0)).toThrow(RangeError);
    expect(() => grid.remove(0, -2049, 0)).toThrow(RangeError);

    // Non-finite coordinates must throw rather than inserting NaN keys
    expect(() => grid.set(NaN, 0, 0, '#ffffff')).toThrow(RangeError);
    expect(() => grid.set(0, Infinity, 0, '#ffffff')).toThrow(RangeError);
    expect(() => grid.get(0, 0, -Infinity)).toThrow(RangeError);
    expect(() => grid.has(NaN, 0, 0)).toThrow(RangeError);
    expect(() => grid.remove(Infinity, 0, 0)).toThrow(RangeError);

    // Rounding near integer boundaries
    grid.set(2047.4, -2048.4, 0, '#123456');
    expect(grid.get(2047, -2048, 0)?.color).toBe('#123456');
    expect(() => grid.set(2047.6, 0, 0, '#ffffff')).toThrow(RangeError);
    expect(() => grid.set(-2048.6, 0, 0, '#ffffff')).toThrow(RangeError);

    // fillBox fails fast on NaN/out-of-range without partially mutating the grid
    const sizeBefore = grid.size;
    expect(() => grid.fillBox(NaN, 0, 0, 1, 1, 1, '#ffffff')).toThrow(RangeError);
    expect(() => grid.fillBox(2046, 0, 0, 2049, 0, 0, '#ffffff')).toThrow(RangeError);
    expect(grid.size).toBe(sizeBefore);
  });

  it('culls and applies ambient occlusion accurately across negative coordinates', () => {
    const grid = new VoxelGrid();
    grid.fillBox(-3, -3, -3, -1, -1, -1, '#ffffff');

    const culled = grid.toInstances({
      voxelSize: 0.25,
      cullHidden: true,
      ambientOcclusion: true,
      aoStrength: 0.3,
    });
    expect(culled.solid).toHaveLength(26);

    const center = culled.solid.find(
      (v) => v.position[0] === -0.5 && v.position[1] === -0.5 && v.position[2] === -0.5
    );
    expect(center).toBeUndefined();

    const lowerCorner = culled.solid.find(
      (v) => v.position[0] === -0.75 && v.position[1] === -0.75 && v.position[2] === -0.75
    );
    expect(lowerCorner?.color).not.toBe('#ffffff');
  });
});
