import { COLORS, VOXEL_SIZE } from '@/constants';
import { VoxelGrid, shadeColor, type VoxelBuildResult } from '../voxelBuilder';

const LANTERN_LAYER_SHADE: Readonly<Record<number, number>> = {
  [-2]: 0.98,
  [-1]: 0.86,
  0: 0.72,
  1: 0.56,
  2: 0.42,
};

/**
 * Builds a Victorian-style voxel street lamp with stepped stone plinth,
 * iron post, lantern cage, warm glowing core, and snow-dusted peaked cap.
 */
export function buildStreetLightVoxels(): VoxelBuildResult {
  const grid = new VoxelGrid();

  // Stepped stone plinth (y = 0..2)
  grid.fillBox(-1, 0, -1, 1, 0, 1, COLORS.stonePalette[2]);
  grid.set(0, 1, 0, COLORS.stonePalette[1]);
  grid.set(0, 2, 0, COLORS.ironLight);

  // Slim wrought-iron shaft (y = 3..13) with collar rings
  for (let y = 3; y <= 13; y++) {
    grid.set(0, y, 0, y === 7 || y === 12 ? COLORS.ironLight : COLORS.iron);
  }

  // Lantern base gallery
  grid.fillBox(-1, 13, -1, 1, 13, 1, COLORS.ironLight);

  // Glowing glass core surrounded by tiny dark corner ribs
  for (let y = 14; y <= 16; y++) {
    grid.set(0, y, 0, '#fff2b2', true);
    grid.set(1, y, 1, COLORS.iron);
    grid.set(-1, y, 1, COLORS.iron);
    grid.set(1, y, -1, COLORS.iron);
    grid.set(-1, y, -1, COLORS.iron);
  }

  // Peaked roof cap + tiny finial + snow tuft
  grid.fillBox(-2, 17, -2, 2, 17, 2, COLORS.iron);
  grid.fillBox(-1, 18, -1, 1, 18, 1, COLORS.ironLight);
  grid.set(0, 19, 0, COLORS.iron);
  grid.set(-1, 18, 0, COLORS.snow);
  grid.set(0, 18, 1, COLORS.snow);

  return grid.toInstances({
    voxelSize: VOXEL_SIZE,
    offset: [0, VOXEL_SIZE * 0.5, 0],
    cullHidden: true,
    ambientOcclusion: true,
    aoStrength: 0.18,
  });
}

/**
 * Builds a chamfered multi-tier firework launch pad with hazard corner trim,
 * recessed mortar tube, and glowing status ring.
 */
export function buildLaunchPadVoxels(hovered: boolean): VoxelBuildResult {
  const grid = new VoxelGrid();
  const glowColor = hovered ? '#00ffff' : '#ffaa33';

  // Octagonal concrete base (y = 0..1)
  for (let x = -6; x <= 6; x++) {
    for (let z = -6; z <= 6; z++) {
      const cornerSum = Math.abs(x) + Math.abs(z);
      if (cornerSum > 9) continue;

      const isEdge = Math.abs(x) === 6 || Math.abs(z) === 6 || cornerSum === 9;
      if (isEdge) {
        const stripe = (x + z) % 2 === 0;
        grid.set(x, 0, z, stripe ? '#2e333f' : '#c9932c');
      } else {
        grid.set(x, 0, z, (x + z) % 2 === 0 ? '#4d5463' : '#586070');
      }
    }
  }

  // Elevated deck + glowing corner beacons
  for (let x = -4; x <= 4; x++) {
    for (let z = -4; z <= 4; z++) {
      if (Math.abs(x) + Math.abs(z) > 6) continue;
      grid.set(x, 1, z, Math.abs(x) === 4 || Math.abs(z) === 4 ? '#6e7687' : '#3b414f');
    }
  }
  grid.set(-4, 2, -2, glowColor, true);
  grid.set(4, 2, -2, glowColor, true);
  grid.set(-4, 2, 2, glowColor, true);
  grid.set(4, 2, 2, glowColor, true);
  grid.set(-2, 2, -4, glowColor, true);
  grid.set(2, 2, -4, glowColor, true);
  grid.set(-2, 2, 4, glowColor, true);
  grid.set(2, 2, 4, glowColor, true);

  // Ribbed hollow mortar tube (y = 2..6)
  for (let y = 2; y <= 6; y++) {
    for (let x = -2; x <= 2; x++) {
      for (let z = -2; z <= 2; z++) {
        const onOuter = Math.abs(x) === 2 || Math.abs(z) === 2;
        if (!onOuter) continue;
        if (Math.abs(x) === 2 && Math.abs(z) === 2) continue;
        const color = y === 6 ? glowColor : y % 2 === 0 ? COLORS.ironLight : COLORS.stonePalette[1];
        grid.set(x, y, z, color, y === 6);
      }
    }
  }
  // Inner dark bore
  grid.fillBox(-1, 2, -1, 1, 5, 1, '#1b1f29');

  return grid.toInstances({
    voxelSize: VOXEL_SIZE,
    offset: [0, VOXEL_SIZE * 0.5, 0],
    cullHidden: true,
    ambientOcclusion: true,
    aoStrength: 0.16,
  });
}

/**
 * Builds a multi-voxel glowing paper sky lantern with bamboo rim and flame core.
 */
export function buildSkyLanternVoxels(baseColor: string): VoxelBuildResult {
  const grid = new VoxelGrid();
  const scale = 0.115;
  const rimColor = '#5b3a29';

  // Tapered bottom bamboo ring
  for (let x = -1; x <= 1; x++) {
    for (let z = -1; z <= 1; z++) {
      if (Math.abs(x) === 1 || Math.abs(z) === 1) {
        grid.set(x, -3, z, rimColor);
      }
    }
  }
  // Bright flame core inside bottom opening
  grid.set(0, -2, 0, '#fff4b8', true);

  // Bulging translucent-looking paper body framed by full-height cardinal bamboo ribs
  for (let y = -2; y <= 2; y++) {
    const r = y === -2 || y === 2 ? 1 : 2;
    const layerColor = shadeColor(baseColor, LANTERN_LAYER_SHADE[y] ?? 0.72);
    for (let x = -r; x <= r; x++) {
      for (let z = -r; z <= r; z++) {
        const edge = Math.abs(x) === r || Math.abs(z) === r;
        if (!edge) continue;
        if (r === 2 && Math.abs(x) === 2 && Math.abs(z) === 2) continue;
        const isRib = x === 0 || z === 0;
        if (isRib) {
          grid.set(x, y, z, rimColor);
        } else {
          grid.set(x, y, z, layerColor, true);
        }
      }
    }
  }

  // Top vent cap
  for (let x = -1; x <= 1; x++) {
    for (let z = -1; z <= 1; z++) {
      if (Math.abs(x) === 1 && Math.abs(z) === 1) continue;
      grid.set(x, 3, z, rimColor);
    }
  }

  return grid.toInstances({
    voxelSize: scale,
    cullHidden: false,
  });
}
