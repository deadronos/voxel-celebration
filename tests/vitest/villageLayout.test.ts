import { describe, expect, it } from 'vitest';
import { getLakeDistance, getTerrainHeight } from '@/utils/terrain';
import { generateVillageLayout } from '@/utils/villageLayout';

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
    }
  });
});
