import { describe, expect, it } from 'vitest';
import { VOXEL_SIZE } from '@/constants';
import {
  LAKE_CENTER_X,
  LAKE_CENTER_Z,
  LAKE_SURFACE_Y,
  TERRAIN_OUTER_RADIUS,
  getTerrainEdgeRadius,
  getTerrainHeight,
  isInsideLake,
  isOnVillagePath,
} from '@/utils/terrain';
import { DEFAULT_VILLAGE_LAYOUT } from '@/utils/villageLayout';
import {
  buildBushVoxels,
  buildGroundVoxels,
  buildHouseVoxels,
  buildLaunchPadVoxels,
  buildSkyLanternVoxels,
  buildStaticVillagePropsVoxels,
  buildStreetLightVoxels,
  buildTreeVoxels,
  buildVillageDetailsVoxels,
  positionSeed,
} from '@/utils/voxelModels';

describe('terrain', () => {
  it('carves the lake basin cleanly below LAKE_SURFACE_Y', () => {
    expect(isInsideLake(LAKE_CENTER_X, LAKE_CENTER_Z)).toBe(true);
    expect(getTerrainHeight(LAKE_CENTER_X, LAKE_CENTER_Z)).toBeLessThan(LAKE_SURFACE_Y);
  });

  it('keeps house pads, launch pads, and village square flat at y = 0', () => {
    const [sx, sz] = DEFAULT_VILLAGE_LAYOUT.squareCenter;
    expect(isOnVillagePath(sx, sz, DEFAULT_VILLAGE_LAYOUT)).toBe(true);
    expect(getTerrainHeight(sx, sz, DEFAULT_VILLAGE_LAYOUT)).toBe(0);

    for (const house of DEFAULT_VILLAGE_LAYOUT.houses) {
      expect(getTerrainHeight(house.position[0], house.position[2], DEFAULT_VILLAGE_LAYOUT)).toBe(
        0
      );
    }
    for (const pad of DEFAULT_VILLAGE_LAYOUT.launchPads) {
      expect(getTerrainHeight(pad[0], pad[2], DEFAULT_VILLAGE_LAYOUT)).toBe(0);
    }
  });

  it('raises terraced hills outside the village plateau', () => {
    expect(getTerrainHeight(26, -24)).toBeGreaterThan(0);
  });

  it('bounds getTerrainEdgeRadius cleanly inside [23.8, 26.0]', () => {
    expect(TERRAIN_OUTER_RADIUS).toBe(24.5);
    for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 12) {
      const r = getTerrainEdgeRadius(Math.cos(angle) * 24, Math.sin(angle) * 24);
      expect(r).toBeGreaterThanOrEqual(23.8);
      expect(r).toBeLessThanOrEqual(26.0);
    }
  });
});

describe('voxelModels', () => {
  it('builds houses at VOXEL_SIZE with lit windows as emissive instances', () => {
    const lit = buildHouseVoxels({
      width: 4,
      height: 3,
      depth: 4,
      litWindows: [true, false, true],
      seed: 101,
    });
    const dark = buildHouseVoxels({
      width: 4,
      height: 3,
      depth: 4,
      litWindows: [false, false, false],
      seed: 101,
    });

    expect(lit.solid.length).toBeGreaterThan(400);
    expect(lit.solid[0].scale).toEqual([VOXEL_SIZE, VOXEL_SIZE, VOXEL_SIZE]);
    expect(lit.emissive.length).toBeGreaterThan(dark.emissive.length);
  });

  it('builds trees, bushes, street lights, launch pads, sky lanterns, ground, and village details', () => {
    const tree = buildTreeVoxels({ seed: 7, festive: true });
    expect(tree.solid.length).toBeGreaterThan(80);
    expect(tree.emissive.length).toBeGreaterThan(0);

    const bush = buildBushVoxels(21);
    expect(bush.solid.length).toBeGreaterThan(30);

    const lamp = buildStreetLightVoxels();
    expect(lamp.solid.length).toBeGreaterThan(20);
    expect(lamp.emissive.length).toBe(3);

    const padIdle = buildLaunchPadVoxels(false);
    const padHover = buildLaunchPadVoxels(true);
    expect(padIdle.solid.length).toBeGreaterThan(80);
    expect(padHover.emissive[0].color).toBe('#00ffff');

    const lantern = buildSkyLanternVoxels('#ff8800');
    expect(lantern.solid.length).toBeGreaterThan(10);
    expect(lantern.emissive.length).toBeGreaterThan(10);

    const ground = buildGroundVoxels(DEFAULT_VILLAGE_LAYOUT);
    expect(ground.solid.length).toBeGreaterThan(5000);

    const details = buildVillageDetailsVoxels(DEFAULT_VILLAGE_LAYOUT);
    expect(details.solid.length).toBeGreaterThan(500);
    expect(details.emissive.length).toBe(2);

    // Regression check: no perimeter pine/detail voxel clips into any launch pad
    for (const [px, , pz] of DEFAULT_VILLAGE_LAYOUT.launchPads) {
      const clipping = details.solid.some(
        (v) => Math.hypot(v.position[0] - px, v.position[2] - pz) < 2.1
      );
      expect(clipping).toBe(false);
    }
  });

  it('batches static village props with exact counts, translated positions, and zero launch-pad clipping', () => {
    const batched = buildStaticVillagePropsVoxels(DEFAULT_VILLAGE_LAYOUT);
    const details = buildVillageDetailsVoxels(DEFAULT_VILLAGE_LAYOUT);
    const lamp = buildStreetLightVoxels();

    let expectedSolid = details.solid.length;
    let expectedGlow = details.emissive.length;
    let expectedLamp = 0;

    expectedSolid += lamp.solid.length * DEFAULT_VILLAGE_LAYOUT.streetLights.length;
    expectedLamp += lamp.emissive.length * DEFAULT_VILLAGE_LAYOUT.streetLights.length;

    const firstLightPos = DEFAULT_VILLAGE_LAYOUT.streetLights[0];
    const expectedFirstLampPos = [
      lamp.emissive[0].position[0] + firstLightPos[0],
      lamp.emissive[0].position[1] + firstLightPos[1],
      lamp.emissive[0].position[2] + firstLightPos[2],
    ];
    expect(batched.lampEmissive[0].position).toEqual(expectedFirstLampPos);

    for (const tree of DEFAULT_VILLAGE_LAYOUT.trees) {
      const seed = positionSeed(tree.position, 7);
      const heightVoxels = 19 + (seed % 7);
      const built = buildTreeVoxels({ seed, heightVoxels, festive: tree.festive });
      expectedSolid += built.solid.length;
      expectedGlow += built.emissive.length;
    }

    for (const pos of DEFAULT_VILLAGE_LAYOUT.bushes) {
      const built = buildBushVoxels(positionSeed(pos, 29));
      expectedSolid += built.solid.length;
    }

    expect(batched.solid).toHaveLength(expectedSolid);
    expect(batched.glowEmissive).toHaveLength(expectedGlow);
    expect(batched.lampEmissive).toHaveLength(expectedLamp);

    // Zero launch-pad clipping across the entire batched solid layer
    for (const [px, , pz] of DEFAULT_VILLAGE_LAYOUT.launchPads) {
      const clipping = batched.solid.some(
        (v) => Math.hypot(v.position[0] - px, v.position[2] - pz) < 2.1
      );
      expect(clipping).toBe(false);
    }
  });

  it('blankets roof eaves and ridge continuously with coherent mid-slope snowdrifts', () => {
    const house = buildHouseVoxels({
      width: 5,
      height: 4,
      depth: 5,
      litWindows: [true, true, true],
      seed: 101,
    });
    const toKey = (x: number, y: number, z: number) =>
      `${Math.round(x / VOXEL_SIZE)},${Math.round((y - VOXEL_SIZE * 0.5) / VOXEL_SIZE)},${Math.round(z / VOXEL_SIZE)}`;
    const occupied = new Set(
      house.solid.map((v) => toKey(v.position[0], v.position[1], v.position[2]))
    );

    // width=5 -> hw=10, hd=10, wallTop=16, overhang=2, maxRoofSteps=12
    const hw = 10;
    const hd = 10;
    const wallTop = 16;
    const overhang = 2;

    // Ridge (rx=0, step=12, y=28) and lower eaves (step=0..1) must have continuous snow (y+1)
    for (let z = -hd - overhang; z <= hd + overhang; z++) {
      expect(occupied.has(`0,${wallTop + hw + overhang + 1},${z}`)).toBe(true);
      expect(occupied.has(`${-(hw + overhang)},${wallTop + 1},${z}`)).toBe(true);
      expect(occupied.has(`${hw + overhang},${wallTop + 1},${z}`)).toBe(true);
      expect(occupied.has(`${-(hw + overhang - 1)},${wallTop + 2},${z}`)).toBe(true);
      expect(occupied.has(`${hw + overhang - 1},${wallTop + 2},${z}`)).toBe(true);
    }

    // Mid-slope (step >= 2) has coherent snowdrifts (mostly covered, not empty or 100% uniform)
    let midTotal = 0;
    let midSnow = 0;
    for (let step = 2; step < hw + overhang; step++) {
      const rx = hw + overhang - step;
      const y = wallTop + step;
      for (let z = -hd - overhang; z <= hd + overhang; z++) {
        midTotal += 2;
        if (occupied.has(`${-rx},${y + 1},${z}`)) midSnow++;
        if (occupied.has(`${rx},${y + 1},${z}`)) midSnow++;
      }
    }
    const coverage = midSnow / midTotal;
    expect(coverage).toBeGreaterThan(0.5);
    expect(coverage).toBeLessThan(0.99);
  });

  it('clips ground to a circular rim with no square corners and darkens the outer rim toward twilight', () => {
    const ground = buildGroundVoxels(DEFAULT_VILLAGE_LAYOUT);

    // No square-corner tiles outside getTerrainEdgeRadius
    for (const tile of ground.solid) {
      const [x, , z] = tile.position;
      const r = Math.hypot(x, z);
      expect(r).toBeLessThanOrEqual(getTerrainEdgeRadius(x, z) + 0.001);
    }

    const luminance = (hex: string) => {
      const v = parseInt(hex.slice(1), 16);
      return ((v >> 16) & 255) * 0.299 + ((v >> 8) & 255) * 0.587 + (v & 255) * 0.114;
    };

    const innerSnow = ground.solid.filter((t) => {
      const r = Math.hypot(t.position[0], t.position[2]);
      return r > 8 && r < 14 && t.position[2] < 0;
    });
    const outerRim = ground.solid.filter((t) => {
      const r = Math.hypot(t.position[0], t.position[2]);
      const edgeR = getTerrainEdgeRadius(t.position[0], t.position[2]);
      return r > edgeR - 1.0 && t.position[2] < 0;
    });

    expect(innerSnow.length).toBeGreaterThan(0);
    expect(outerRim.length).toBeGreaterThan(0);

    const avgInnerLum =
      innerSnow.reduce((sum, t) => sum + luminance(t.color), 0) / innerSnow.length;
    const avgOuterLum = outerRim.reduce((sum, t) => sum + luminance(t.color), 0) / outerRim.length;
    expect(avgOuterLum).toBeLessThan(avgInnerLum * 0.4);
  });

  it('scales sky lanterns to 0.115 and shades paper brighter near the flame core than the top vent', () => {
    const lantern = buildSkyLanternVoxels('#ff8800');
    expect(lantern.emissive[0].scale).toEqual([0.115, 0.115, 0.115]);

    const luminance = (hex: string) => {
      const v = parseInt(hex.slice(1), 16);
      return ((v >> 16) & 255) * 0.299 + ((v >> 8) & 255) * 0.587 + (v & 255) * 0.114;
    };

    const lowerY = -2 * 0.115;
    const upperY = 2 * 0.115;
    // Exclude the center flame core (0, -2, 0) so we strictly test the paper shell shading gradient
    const lowerPaper = lantern.emissive.filter(
      (v) =>
        Math.abs(v.position[1] - lowerY) < 0.001 && Math.hypot(v.position[0], v.position[2]) > 0.001
    );
    const upperPaper = lantern.emissive.filter((v) => Math.abs(v.position[1] - upperY) < 0.001);

    expect(lowerPaper.length).toBe(4);
    expect(upperPaper.length).toBe(4);

    const avgLower = lowerPaper.reduce((s, v) => s + luminance(v.color), 0) / lowerPaper.length;
    const avgUpper = upperPaper.reduce((s, v) => s + luminance(v.color), 0) / upperPaper.length;
    expect(avgUpper).toBeLessThan(avgLower);

    // Full-height cardinal bamboo ribs along x = 0 or z = 0 for y = -2..2
    const ribKeys = new Set(
      lantern.solid.map(
        (v) =>
          `${Math.round(v.position[0] / 0.115)},${Math.round(v.position[1] / 0.115)},${Math.round(v.position[2] / 0.115)}`
      )
    );
    for (let y = -2; y <= 2; y++) {
      const r = y === -2 || y === 2 ? 1 : 2;
      expect(ribKeys.has(`${r},${y},0`)).toBe(true);
      expect(ribKeys.has(`${-r},${y},0`)).toBe(true);
      expect(ribKeys.has(`0,${y},${r}`)).toBe(true);
      expect(ribKeys.has(`0,${y},${-r}`)).toBe(true);
    }
  });
});
