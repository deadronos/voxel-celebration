import { describe, expect, it } from 'vitest';
import { getLakeDistance, getTerrainHeight } from '@/utils/terrain';
import {
  computeVillageKeyLightPositions,
  generateVillageLayout,
  type VillageLayout,
} from '@/utils/villageLayout';

function distToSegment2D(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  if (lenSq < 1e-6) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq));
  return Math.hypot(px - (ax + abx * t), pz - (az + abz * t));
}

describe('villageLayout', () => {
  it('is deterministic for the same seed and varies across different seeds', () => {
    const a1 = generateVillageLayout(101);
    const a2 = generateVillageLayout(101);
    const b = generateVillageLayout(202);

    expect(a1).toEqual(a2);
    expect(a1.houses.map((h) => h.position)).not.toEqual(b.houses.map((h) => h.position));
  });

  it('produces collision-free, grounded village layouts across many seeds', () => {
    const seeds = [
      1,
      42,
      777,
      1337,
      9999,
      20261222,
      314159,
      ...Array.from({ length: 200 }, (_, idx) => 5000 + idx * 97),
    ];

    for (const seed of seeds) {
      const layout = generateVillageLayout(seed);

      expect(layout.houses).toHaveLength(5);
      expect(layout.streetLights).toHaveLength(5);
      expect(layout.trees).toHaveLength(6);
      expect(layout.launchPads).toHaveLength(4);
      expect(layout.bushes).toHaveLength(6);

      // Houses stay clear of each other, clear of the lake, and grounded at y = 0
      for (let i = 0; i < layout.houses.length; i++) {
        const hi = layout.houses[i];
        expect(getLakeDistance(hi.position[0], hi.position[2])).toBeGreaterThan(1.3);
        expect(getTerrainHeight(hi.position[0], hi.position[2], layout)).toBe(0);
        // Stay clear behind the shoreline fence/snowmen band
        if (Math.abs(hi.position[0]) < 9.0) {
          expect(hi.position[2] + hi.padRadius).toBeLessThanOrEqual(10.21);
        }

        for (let j = i + 1; j < layout.houses.length; j++) {
          const hj = layout.houses[j];
          const dist = Math.hypot(hi.position[0] - hj.position[0], hi.position[2] - hj.position[2]);
          expect(dist).toBeGreaterThan(hi.padRadius + hj.padRadius - 0.1);
        }
      }

      // Launch pads stay grounded at y = 0 and clear of the lake
      for (const pad of layout.launchPads) {
        expect(getLakeDistance(pad[0], pad[2])).toBeGreaterThan(1.1);
        expect(getTerrainHeight(pad[0], pad[2], layout)).toBe(0);
      }

      // Trees keep squareCenter clear, preserve the pier-to-square vista corridor, and stay spaced apart
      const [sx, sz] = layout.squareCenter;
      for (let i = 0; i < layout.trees.length; i++) {
        const ti = layout.trees[i];
        expect(Math.hypot(ti.position[0] - sx, ti.position[2] - sz)).toBeGreaterThanOrEqual(5.19);
        expect(
          distToSegment2D(ti.position[0], ti.position[2], layout.pierX, 11.4, sx, sz)
        ).toBeGreaterThanOrEqual(3.39);
        for (let j = i + 1; j < layout.trees.length; j++) {
          const tj = layout.trees[j];
          const treeDist = Math.hypot(
            ti.position[0] - tj.position[0],
            ti.position[2] - tj.position[2]
          );
          expect(treeDist).toBeGreaterThanOrEqual(4.19);
        }
      }
    }
  });

  it('computes deterministic, finite, layout-anchored village key lights with safe degenerate fallbacks', () => {
    const l1 = generateVillageLayout(101);
    const l2 = generateVillageLayout(202);
    const k1a = computeVillageKeyLightPositions(l1);
    const k1b = computeVillageKeyLightPositions(l1);
    const k2 = computeVillageKeyLightPositions(l2);

    expect(k1a).toEqual(k1b);
    expect(k1a[0]).toEqual([l1.squareCenter[0], 4.5, l1.squareCenter[1]]);
    expect(k1a).not.toEqual(k2);

    for (const [x, y, z] of k1a) {
      expect(Number.isFinite(x)).toBe(true);
      expect(Number.isFinite(y)).toBe(true);
      expect(Number.isFinite(z)).toBe(true);
      expect(Math.hypot(x, z)).toBeLessThan(20);
    }

    // Empty layout falls back cleanly to 3 distinct finite lights
    const emptyLayout: VillageLayout = {
      seed: 0,
      squareCenter: [0, 0],
      pierX: 0,
      houses: [],
      streetLights: [[0, 0, 0]],
      trees: [],
      launchPads: [],
      bushes: [],
    };
    const emptyLights = computeVillageKeyLightPositions(emptyLayout);
    expect(emptyLights).toEqual([
      [0, 4.5, 0],
      [-8.5, 4.0, -5.5],
      [8.5, 4.0, -5.5],
    ]);

    // Single-sided layout computes the populated centroid and falls back on the empty side
    const leftOnlyLayout: VillageLayout = {
      ...emptyLayout,
      houses: [
        {
          key: 'h1',
          position: [-6, 0, -4],
          rotation: 0,
          width: 4,
          height: 3,
          depth: 4,
          padRadius: 3.5,
        },
      ],
      streetLights: [
        [0, 0, 0],
        [-3, 0, 2],
      ],
    };
    const leftLights = computeVillageKeyLightPositions(leftOnlyLayout);
    expect(leftLights[0]).toEqual([0, 4.5, 0]);
    expect(leftLights[1]).toEqual([-5, 4.0, -2]);
    expect(leftLights[2]).toEqual([8.5, 4.0, -5.5]);

    // Anchors coincident with squareCenter (including when squareCenter hits a default fallback)
    // must still yield 3 distinct finite key lights
    const coincidentLayout: VillageLayout = {
      ...emptyLayout,
      squareCenter: [8.5, -5.5],
      houses: [
        {
          key: 'h1',
          position: [8.5, 0, -5.5],
          rotation: 0,
          width: 4,
          height: 3,
          depth: 4,
          padRadius: 3.5,
        },
      ],
      streetLights: [
        [8.5, 0, -5.5],
        [8.5, 0, -5.5],
      ],
    };
    const coincidentLights = computeVillageKeyLightPositions(coincidentLayout);
    expect(coincidentLights[0]).toEqual([8.5, 4.5, -5.5]);
    for (let i = 0; i < 3; i++) {
      expect(Number.isFinite(coincidentLights[i][0])).toBe(true);
      expect(Number.isFinite(coincidentLights[i][1])).toBe(true);
      expect(Number.isFinite(coincidentLights[i][2])).toBe(true);
      for (let j = i + 1; j < 3; j++) {
        expect(
          Math.hypot(
            coincidentLights[i][0] - coincidentLights[j][0],
            coincidentLights[i][2] - coincidentLights[j][2]
          )
        ).toBeGreaterThanOrEqual(0.5);
      }
    }
  });
});
