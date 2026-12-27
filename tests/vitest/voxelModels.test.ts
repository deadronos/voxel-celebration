import { describe, expect, it } from 'vitest';
import { VOXEL_SIZE } from '@/constants';
import {
  LAKE_CENTER_X,
  LAKE_CENTER_Z,
  LAKE_SURFACE_Y,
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
});
