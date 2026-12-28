import type { VoxelInstance } from '@/components/InstancedVoxels';
import { COLORS, LAKE_CENTER_X, LAKE_CENTER_Z, VOXEL_SIZE } from '@/constants';
import { VoxelGrid, createRng, jitterColor, pick, type VoxelBuildResult } from '../voxelBuilder';
import { getTerrainHeight } from '../terrain';
import { DEFAULT_VILLAGE_LAYOUT, type VillageLayout } from '../villageLayout';
import { buildBushVoxels, buildTreeVoxels } from './foliage';
import { buildStreetLightVoxels } from './props';
import { positionSeed, toGrid } from './shared';

export type StaticVillagePropsVoxels = Readonly<{
  solid: readonly VoxelInstance[];
  glowEmissive: readonly VoxelInstance[];
  lampEmissive: readonly VoxelInstance[];
}>;

function pushAll(target: VoxelInstance[], items: readonly VoxelInstance[]): void {
  for (let i = 0; i < items.length; i++) {
    target.push(items[i]);
  }
}

function pushTranslated(
  target: VoxelInstance[],
  items: readonly VoxelInstance[],
  offset: readonly [number, number, number]
): void {
  const [ox, oy, oz] = offset;
  for (let i = 0; i < items.length; i++) {
    const inst = items[i];
    target.push({
      position: [inst.position[0] + ox, inst.position[1] + oy, inst.position[2] + oz],
      color: inst.color,
      scale: inst.scale,
    });
  }
}

/**
 * Batches all static village props (details, street lights, trees, bushes) into
 * three instanced layers to minimize draw calls while preserving material separation.
 */
export function buildStaticVillagePropsVoxels(
  layout: VillageLayout = DEFAULT_VILLAGE_LAYOUT
): StaticVillagePropsVoxels {
  const solid: VoxelInstance[] = [];
  const glowEmissive: VoxelInstance[] = [];
  const lampEmissive: VoxelInstance[] = [];

  const details = buildVillageDetailsVoxels(layout);
  pushAll(solid, details.solid);
  pushAll(glowEmissive, details.emissive);

  const streetLight = buildStreetLightVoxels();
  for (let i = 0; i < layout.streetLights.length; i++) {
    const pos = layout.streetLights[i];
    pushTranslated(solid, streetLight.solid, pos);
    pushTranslated(lampEmissive, streetLight.emissive, pos);
  }

  for (let i = 0; i < layout.trees.length; i++) {
    const tree = layout.trees[i];
    const seed = positionSeed(tree.position, 7);
    const heightVoxels = 19 + (seed % 7);
    const built = buildTreeVoxels({ seed, heightVoxels, festive: tree.festive });
    pushTranslated(solid, built.solid, tree.position);
    if (built.emissive.length > 0) {
      pushTranslated(glowEmissive, built.emissive, tree.position);
    }
  }

  for (let i = 0; i < layout.bushes.length; i++) {
    const pos = layout.bushes[i];
    const built = buildBushVoxels(positionSeed(pos, 29));
    pushTranslated(solid, built.solid, pos);
  }

  return { solid, glowEmissive, lampEmissive };
}

/**
 * Builds handcrafted miniature village storytelling details:
 * - A wooden pier/dock jutting onto the frozen ice lake with a glowing bollard lantern
 * - Two charming voxel snowmen with scarves, carrot noses, and coal eyes
 * - Shoreline boulders & timber fence segments along the lakefront
 * - A ring of perimeter alpine pine silhouettes framing the village hills
 */
export function buildVillageDetailsVoxels(
  layout: VillageLayout = DEFAULT_VILLAGE_LAYOUT
): VoxelBuildResult {
  const rng = createRng(layout.seed ^ 0x51a7);
  const grid = new VoxelGrid();

  // 1) Wooden pier extending south from the winding lake path onto the frozen lake
  const pierCenterX = toGrid(layout.pierX);
  const pierZStart = toGrid(11.0);
  const pierZEnd = toGrid(14.5);
  for (let z = pierZStart; z <= pierZEnd; z++) {
    for (let dx = -3; dx <= 3; dx++) {
      const plank = z % 2 === 0 ? COLORS.woodPlanks[0] : COLORS.woodPlanks[2];
      grid.set(pierCenterX + dx, 0, z, jitterColor(plank, 0.06, rng));
    }
    // Pilings into the ice at intervals
    if (z === pierZStart || z === pierZEnd || z === Math.round((pierZStart + pierZEnd) / 2)) {
      for (let py = -3; py <= 2; py++) {
        grid.set(pierCenterX - 4, py, z, jitterColor(COLORS.woodDark, 0.05, rng));
        grid.set(pierCenterX + 4, py, z, jitterColor(COLORS.woodDark, 0.05, rng));
      }
    }
  }
  // Pier end warm lantern bollards
  grid.set(pierCenterX - 4, 3, pierZEnd, '#ffe082', true);
  grid.set(pierCenterX + 4, 3, pierZEnd, '#ffe082', true);
  grid.set(pierCenterX - 4, 4, pierZEnd, COLORS.iron);
  grid.set(pierCenterX + 4, 4, pierZEnd, COLORS.iron);

  // 2) Helper to stamp a charming classic voxel snowman grounded at (wx, wz)
  const addSnowman = (wx: number, wz: number, facingZ: 1 | -1) => {
    const cx = toGrid(wx);
    const cz = toGrid(wz);
    const baseY = toGrid(getTerrainHeight(wx, wz, layout));
    // Rounded wide base snowball (y = 0..1)
    for (let x = -1; x <= 1; x++) {
      for (let z = -1; z <= 1; z++) {
        grid.set(cx + x, baseY, cz + z, jitterColor('#eef6fc', 0.02, rng));
        if (Math.abs(x) + Math.abs(z) <= 1) {
          grid.set(cx + x, baseY + 1, cz + z, jitterColor('#f2f8fd', 0.02, rng));
        }
      }
    }
    // Clear white torso (y = 2..3) + coal button
    for (let x = -1; x <= 1; x++) {
      grid.set(cx + x, baseY + 2, cz, '#f2f8fd');
    }
    grid.set(cx, baseY + 2, cz + facingZ, '#f2f8fd');
    grid.set(cx, baseY + 2, cz - facingZ, '#f2f8fd');
    // Bright white head (y = 4..5) framed with a neat red scarf collar (y = 3)
    grid.set(cx, baseY + 3, cz, '#f4f9fe');
    grid.set(cx - 1, baseY + 3, cz, '#d9383a');
    grid.set(cx + 1, baseY + 3, cz, '#d9383a');
    grid.set(cx, baseY + 3, cz + facingZ, '#d9383a');
    grid.set(cx + 1, baseY + 2, cz + facingZ, '#d9383a'); // Scarf tail
    for (let x = -1; x <= 1; x++) {
      for (let z = -1; z <= 1; z++) {
        if (Math.abs(x) + Math.abs(z) <= 1) {
          grid.set(cx + x, baseY + 4, cz + z, '#f4f9fe');
        }
      }
    }
    // Carrot nose + slim dark hat brim
    grid.set(cx, baseY + 4, cz + facingZ + facingZ, '#ff7a29');
    grid.set(cx, baseY + 5, cz, '#222630');
    grid.set(cx, baseY + 6, cz, '#222630');
  };

  const snowmanLeftX = layout.pierX - 3.2 - rng() * 1.1;
  const snowmanRightX = layout.pierX + 3.2 + rng() * 1.1;
  addSnowman(snowmanLeftX, 10.5, 1);
  addSnowman(snowmanRightX, 10.3, 1);

  // 3) Scattered shoreline boulders around the lake edge
  const boulderAngles = [0.25, 0.85, 1.35, 2.0, 2.65, 3.4, 4.1, 5.2, 5.8];
  for (let i = 0; i < boulderAngles.length; i++) {
    const a = boulderAngles[i] + (rng() - 0.5) * 0.2;
    const bx = LAKE_CENTER_X + Math.cos(a) * 9.8;
    const bz = LAKE_CENTER_Z + Math.sin(a) * 5.2;
    const gx = toGrid(bx);
    const gz = toGrid(bz);
    const gy = toGrid(getTerrainHeight(bx, bz, layout));
    grid.set(gx, gy, gz, jitterColor(COLORS.stonePalette[2], 0.08, rng));
    grid.set(gx + 1, gy, gz, jitterColor(COLORS.stonePalette[1], 0.08, rng));
    grid.set(gx, gy, gz + 1, jitterColor(COLORS.stonePalette[0], 0.08, rng));
    grid.set(gx, gy + 1, gz, jitterColor(COLORS.snowPalette[0], 0.04, rng));
  }

  // 4) Low rustic wooden fence flanking the village side of the pond
  for (let fx = -7.5; fx <= 7.5; fx += 0.25) {
    if (Math.abs(fx - layout.pierX) < 1.6) continue; // Gap for pier
    const fz = 11.4 + Math.sin(fx * 0.35) * 0.35;
    const gx = toGrid(fx);
    const gz = toGrid(fz);
    const gy = toGrid(getTerrainHeight(fx, fz, layout));
    const isPost = Math.abs(Math.round(fx * 4)) % 6 === 0;
    if (isPost) {
      grid.set(gx, gy, gz, COLORS.woodDark);
      grid.set(gx, gy + 1, gz, COLORS.woodDark);
      grid.set(gx, gy + 2, gz, COLORS.snowPalette[0]);
    } else {
      grid.set(gx, gy + 1, gz, COLORS.wood);
    }
  }

  // 5) Distant perimeter alpine pine forest framing the diorama hills
  const ringCount = 28;
  for (let i = 0; i < ringCount; i++) {
    const angle = (i / ringCount) * Math.PI * 2 + (rng() - 0.5) * 0.16;
    const radius = 19.6 + rng() * 3.8;
    const tx = Math.cos(angle) * radius;
    const tz = Math.sin(angle) * radius;

    // Leave front lake vista slightly open for an unobstructed diorama camera view
    if (tz > 14 && Math.abs(tx) < 10) continue;

    // Never clip perimeter pines into any randomized launch pad or cottage
    if (layout.launchPads.some((p) => Math.hypot(tx - p[0], tz - p[2]) < 4.8)) continue;
    if (
      layout.houses.some(
        (h) => Math.hypot(tx - h.position[0], tz - h.position[2]) < h.padRadius + 2.4
      )
    ) {
      continue;
    }

    const gx = toGrid(tx);
    const gz = toGrid(tz);
    const gy = toGrid(getTerrainHeight(tx, tz, layout));
    const treeH = 14 + Math.floor(rng() * 11);
    const trunkH = 3 + Math.floor(rng() * 2);

    for (let y = 0; y <= trunkH; y++) {
      grid.set(gx, gy + y, gz, COLORS.woodDark);
    }
    const canopyH = treeH - trunkH;
    const maxR = 3 + (treeH > 20 ? 1 : 0);
    for (let dy = 0; dy <= canopyH; dy++) {
      const progress = dy / Math.max(1, canopyH);
      const wave = dy % 3 === 0 ? 1 : 0;
      const r = Math.max(0, Math.round((1 - progress) * maxR + wave * 0.5));
      for (let dx = -r; dx <= r; dx++) {
        for (let dz = -r; dz <= r; dz++) {
          if (Math.hypot(dx, dz) > r + 0.3) continue;
          const green = jitterColor(pick(COLORS.pinePalette, rng), 0.08, rng);
          grid.set(gx + dx, gy + trunkH + dy, gz + dz, green);
          if (r > 0 && Math.hypot(dx, dz) >= r - 0.4 && dy % 3 === 0 && rng() < 0.5) {
            grid.set(gx + dx, gy + trunkH + dy + 1, gz + dz, COLORS.snowPalette[1]);
          }
        }
      }
    }
    grid.set(gx, gy + treeH + 1, gz, COLORS.snowPalette[0]);
  }

  return grid.toInstances({
    voxelSize: VOXEL_SIZE,
    offset: [0, VOXEL_SIZE * 0.5, 0],
    cullHidden: true,
    ambientOcclusion: true,
    aoStrength: 0.22,
  });
}
