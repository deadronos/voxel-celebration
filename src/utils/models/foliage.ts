import { COLORS, VOXEL_SIZE } from '@/constants';
import { VoxelGrid, createRng, jitterColor, pick, type VoxelBuildResult } from '../voxelBuilder';

export interface TreeVoxelOptions {
  seed?: number;
  heightVoxels?: number;
  festive?: boolean;
}

/**
 * Builds a layered Nordic conifer pine tree on the VOXEL_SIZE (0.25) grid
 * with root flare, tapered tiers, needle variation, and snow-dusted tips.
 */
export function buildTreeVoxels({
  seed = 7,
  heightVoxels = 21,
  festive = false,
}: TreeVoxelOptions = {}): VoxelBuildResult {
  const rng = createRng(seed);
  const grid = new VoxelGrid();

  // Root-flared textured trunk
  const trunkH = Math.max(5, Math.floor(heightVoxels * 0.28));
  for (let y = 0; y <= trunkH + 4; y++) {
    grid.set(0, y, 0, jitterColor(COLORS.woodDark, 0.08, rng));
    if (y === 0) {
      if (rng() > 0.3) grid.set(1, 0, 0, jitterColor(COLORS.woodDark, 0.06, rng));
      if (rng() > 0.3) grid.set(-1, 0, 0, jitterColor(COLORS.woodDark, 0.06, rng));
      if (rng() > 0.3) grid.set(0, 0, 1, jitterColor(COLORS.woodDark, 0.06, rng));
      if (rng() > 0.3) grid.set(0, 0, -1, jitterColor(COLORS.woodDark, 0.06, rng));
    }
  }

  // Tapered pine tiers with organic notches and snow caps
  const canopyStart = trunkH;
  const canopyHeight = heightVoxels - canopyStart;
  const maxRadius = Math.max(4, Math.min(6, Math.round(heightVoxels * 0.26)));

  for (let dy = 0; dy <= canopyHeight; dy++) {
    const y = canopyStart + dy;
    const progress = dy / Math.max(1, canopyHeight);
    // Saw-tooth profile gives crisp evergreen bough tiers
    const tierWave = (dy % 3 === 0 ? 1 : dy % 3 === 1 ? 0.35 : -0.35) * (1 - progress * 0.65);
    const radius = Math.max(0, Math.round((1 - progress) * maxRadius + tierWave));

    if (radius === 0) {
      grid.set(0, y, 0, jitterColor(pick(COLORS.pinePalette, rng), 0.06, rng));
      if (dy === canopyHeight) {
        if (festive) {
          grid.set(0, y + 1, 0, '#ffe066', true);
        } else {
          grid.set(0, y + 1, 0, jitterColor(COLORS.snow, 0.03, rng));
        }
      }
      continue;
    }

    for (let x = -radius; x <= radius; x++) {
      for (let z = -radius; z <= radius; z++) {
        const dist = Math.hypot(x, z);
        if (dist > radius + 0.32) continue;

        // Slightly ragged outer tips for organic hand-placed look
        const isTip = dist >= radius - 0.5;
        if (isTip && rng() < 0.18) continue;

        const baseGreen = pick(COLORS.pinePalette, rng);
        grid.set(x, y, z, jitterColor(baseGreen, 0.07, rng));

        // Snow dusting on upper/outer branch tips
        if (isTip && dy % 3 === 0 && rng() < 0.55) {
          grid.set(x, y + 1, z, jitterColor(pick(COLORS.snowPalette, rng), 0.03, rng));
        }

        // Occasional warm fairy-light voxels on festive square trees
        if (festive && isTip && dy > 1 && dy < canopyHeight - 1 && rng() < 0.08) {
          grid.set(x, y, z, pick(COLORS.garlandColors, rng), true);
        }
      }
    }
  }

  return grid.toInstances({
    voxelSize: VOXEL_SIZE,
    offset: [0, VOXEL_SIZE * 0.5, 0],
    cullHidden: true,
    ambientOcclusion: true,
    aoStrength: 0.25,
  });
}

/**
 * Builds an organic snow-dusted shrub/bush cluster on the VOXEL_SIZE (0.25) grid.
 */
export function buildBushVoxels(seed = 21): VoxelBuildResult {
  const rng = createRng(seed);
  const grid = new VoxelGrid();

  const lobes: ReadonlyArray<readonly [number, number, number, number]> = [
    [0, 1, 0, 2.3],
    [2, 1, 0, 1.8],
    [-2, 1, 1, 1.7],
    [0, 1, -2, 1.6],
  ];

  for (let i = 0; i < lobes.length; i++) {
    const [lx, ly, lz, lr] = lobes[i];
    const r = Math.ceil(lr);
    for (let x = -r; x <= r; x++) {
      for (let y = 0; y <= r; y++) {
        for (let z = -r; z <= r; z++) {
          const d = Math.hypot(x, y * 1.15, z);
          if (d <= lr + (rng() - 0.5) * 0.45) {
            grid.set(
              lx + x,
              Math.max(0, ly + y - 1),
              lz + z,
              jitterColor(pick(COLORS.bushPalette, rng), 0.08, rng)
            );
          }
        }
      }
    }
  }

  // Snow cap on exposed top voxels
  const topCandidates: Array<readonly [number, number, number]> = [];
  for (let x = -5; x <= 5; x++) {
    for (let z = -5; z <= 5; z++) {
      for (let y = 4; y >= 0; y--) {
        if (grid.hasSolid(x, y, z)) {
          if (!grid.hasSolid(x, y + 1, z) && rng() < 0.6) {
            topCandidates.push([x, y + 1, z]);
          }
          break;
        }
      }
    }
  }
  for (let i = 0; i < topCandidates.length; i++) {
    const [tx, ty, tz] = topCandidates[i];
    grid.set(tx, ty, tz, jitterColor(pick(COLORS.snowPalette, rng), 0.03, rng));
  }

  return grid.toInstances({
    voxelSize: VOXEL_SIZE,
    offset: [0, VOXEL_SIZE * 0.5, 0],
    cullHidden: true,
    ambientOcclusion: true,
    aoStrength: 0.22,
  });
}
