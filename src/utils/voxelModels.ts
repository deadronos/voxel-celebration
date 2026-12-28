import type { VoxelInstance } from '@/components/InstancedVoxels';
import { COLORS, TERRAIN_STEP, VOXEL_SIZE } from '@/constants';
import {
  VoxelGrid,
  createRng,
  fbm2D,
  hash2D,
  jitterColor,
  pick,
  shadeColor,
  type VoxelBuildResult,
} from './voxelBuilder';
import {
  LAKE_CENTER_X,
  LAKE_CENTER_Z,
  getLakeDistance,
  getTerrainEdgeRadius,
  getTerrainHeight,
  isInsideLake,
  isOnLakeShore,
  isOnVillagePath,
} from './terrain';
import { DEFAULT_VILLAGE_LAYOUT, type VillageLayout } from './villageLayout';

const INV_VOXEL = Math.round(1 / VOXEL_SIZE); // 4 voxels per world unit

const RIM_TWILIGHT_COLOR = '#070a1c';

function smoothstepRange(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function blendHex(hexA: string, hexB: string, t: number): string {
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const ar = (a >> 16) & 255;
  const ag = (a >> 8) & 255;
  const ab = a & 255;
  const br = (b >> 16) & 255;
  const bg = (b >> 8) & 255;
  const bb = b & 255;
  const mix = (x: number, y: number) => Math.max(0, Math.min(255, Math.round(x + (y - x) * t)));
  return (
    '#' +
    mix(ar, br).toString(16).padStart(2, '0') +
    mix(ag, bg).toString(16).padStart(2, '0') +
    mix(ab, bb).toString(16).padStart(2, '0')
  );
}

const LANTERN_LAYER_SHADE: Readonly<Record<number, number>> = {
  [-2]: 0.98,
  [-1]: 0.86,
  0: 0.72,
  1: 0.56,
  2: 0.42,
};

function toGrid(worldVal: number): number {
  return Math.round(worldVal * INV_VOXEL);
}

export interface HouseVoxelOptions {
  width: number;
  height: number;
  depth: number;
  litWindows: readonly boolean[];
  seed?: number;
}

/**
 * Builds a finely-grained voxel winter cottage on the VOXEL_SIZE (0.25) grid.
 * Footprint stays centered on (0, 0, 0) with base at y = 0 and chimney aligned
 * to (width/4, height+2, depth/4) to match rocket launch offsets.
 */
export function buildHouseVoxels({
  width,
  height,
  depth,
  litWindows,
  seed = 101,
}: HouseVoxelOptions): VoxelBuildResult {
  const rng = createRng(seed);
  const grid = new VoxelGrid();

  const hw = Math.max(4, Math.floor((width * INV_VOXEL) / 2));
  const hd = Math.max(4, Math.floor((depth * INV_VOXEL) / 2));
  const wallTop = Math.max(8, toGrid(height));
  const roofVariant = seed % 3;
  const wallMode = roofVariant === 1 ? 'plaster' : 'timber';

  // Stone foundation (y = 0..1)
  for (let x = -hw; x <= hw; x++) {
    for (let z = -hd; z <= hd; z++) {
      const onPerimeter = x === -hw || x === hw || z === -hd || z === hd;
      if (!onPerimeter) continue;
      const isCorner = (x === -hw || x === hw) && (z === -hd || z === hd);
      const base = isCorner
        ? shadeColor(COLORS.stonePalette[2], 0.92)
        : pick(COLORS.stonePalette, rng);
      grid.set(x, 0, z, jitterColor(base, 0.05, rng));
      grid.set(x, 1, z, jitterColor(pick(COLORS.stonePalette, rng), 0.05, rng));
    }
  }

  // Timber-framed walls (y = 2..wallTop-1)
  for (let x = -hw; x <= hw; x++) {
    for (let z = -hd; z <= hd; z++) {
      const onX = x === -hw || x === hw;
      const onZ = z === -hd || z === hd;
      if (!onX && !onZ) continue;
      const isCorner = onX && onZ;
      for (let y = 2; y < wallTop; y++) {
        const isBeam =
          isCorner ||
          y === 2 ||
          y === wallTop - 1 ||
          (wallMode === 'plaster' && y === Math.floor((wallTop + 2) / 2));
        if (isBeam) {
          grid.set(x, y, z, jitterColor(COLORS.woodDark, 0.06, rng));
        } else if (wallMode === 'plaster') {
          grid.set(x, y, z, jitterColor(pick(COLORS.plaster, rng), 0.04, rng));
        } else {
          // Horizontal plank banding for rich log-cabin texture
          const plankRow = y % 2 === 0 ? COLORS.woodPlanks[0] : COLORS.woodPlanks[1];
          grid.set(x, y, z, jitterColor(plankRow, 0.07, rng));
        }
      }
    }
  }

  // Interior dark backing plane so recessed windows never show hollow gaps
  for (let x = -hw + 1; x <= hw - 1; x++) {
    for (let y = 1; y < wallTop; y++) {
      grid.set(x, y, hd - 1, '#1e1612');
      grid.set(x, y, -hd + 1, '#1e1612');
    }
  }
  for (let z = -hd + 1; z <= hd - 1; z++) {
    for (let y = 1; y < wallTop; y++) {
      grid.set(-hw + 1, y, z, '#1e1612');
      grid.set(hw - 1, y, z, '#1e1612');
    }
  }

  // Helper to carve a framed recessed window on front/back (+z/-z) walls
  const placeZWindow = (cx: number, cy: number, wz: number, outwardDir: 1 | -1, lit: boolean) => {
    const winW = hw >= 8 ? 1 : 1; // 3 voxels wide
    const winH = wallTop >= 14 ? 2 : 1;
    // Carve recess and place glass
    for (let dx = -winW; dx <= winW; dx++) {
      for (let dy = -1; dy <= winH; dy++) {
        const wx = cx + dx;
        if (Math.abs(wx) >= hw - 1 || cy + dy <= 2 || cy + dy >= wallTop - 1) continue;
        if (lit) {
          // Warm interior gradient — brightest at center
          const warm = dx === 0 && dy === 0 ? '#fff099' : pick(COLORS.windowWarm, rng);
          grid.set(wx, cy + dy, wz - outwardDir, warm, true);
          grid.remove(wx, cy + dy, wz);
        } else {
          grid.set(wx, cy + dy, wz - outwardDir, COLORS.windowDark);
          grid.remove(wx, cy + dy, wz);
        }
      }
    }
    // Keep window panes clean and glowing (avoid lone floating dark center dot)
    void winH;
    // Outer window sill + snow tuft
    for (let dx = -winW - 1; dx <= winW + 1; dx++) {
      const sx = cx + dx;
      if (Math.abs(sx) > hw) continue;
      grid.set(sx, cy - 2, wz + outwardDir, COLORS.woodDark);
      if (Math.abs(dx) <= winW && rng() > 0.25) {
        grid.set(sx, cy - 1, wz + outwardDir, jitterColor(COLORS.snow, 0.03, rng));
      }
    }
    // Subtle dark shutter accents
    for (let dy = -1; dy <= winH; dy++) {
      const sy = cy + dy;
      if (sy <= 1 || sy >= wallTop - 1) continue;
      if (Math.abs(cx - winW - 1) < hw) grid.set(cx - winW - 1, sy, wz, COLORS.woodDark);
      if (Math.abs(cx + winW + 1) < hw) grid.set(cx + winW + 1, sy, wz, COLORS.woodDark);
    }
  };

  // Helper to carve a framed recessed window on side (+x/-x) walls
  const placeXWindow = (wx: number, cy: number, cz: number, outwardDir: 1 | -1, lit: boolean) => {
    const winD = 1;
    const winH = wallTop >= 14 ? 2 : 1;
    for (let dz = -winD; dz <= winD; dz++) {
      for (let dy = -1; dy <= winH; dy++) {
        const wz = cz + dz;
        if (Math.abs(wz) >= hd - 1 || cy + dy <= 2 || cy + dy >= wallTop - 1) continue;
        if (lit) {
          const warm = dz === 0 && dy === 0 ? '#fff099' : pick(COLORS.windowWarm, rng);
          grid.set(wx - outwardDir, cy + dy, wz, warm, true);
          grid.remove(wx, cy + dy, wz);
        } else {
          grid.set(wx - outwardDir, cy + dy, wz, COLORS.windowDark);
          grid.remove(wx, cy + dy, wz);
        }
      }
    }
    for (let dz = -winD - 1; dz <= winD + 1; dz++) {
      const sz = cz + dz;
      if (Math.abs(sz) > hd) continue;
      grid.set(wx + outwardDir, cy - 2, sz, COLORS.woodDark);
      if (Math.abs(dz) <= winD && rng() > 0.25) {
        grid.set(wx + outwardDir, cy - 1, sz, jitterColor(COLORS.snow, 0.03, rng));
      }
    }
  };

  const winY = Math.max(5, Math.round(wallTop * 0.56));
  const frontWinOffset = Math.max(3, Math.floor(hw * 0.55));
  placeZWindow(-frontWinOffset, winY, hd, 1, Boolean(litWindows[0]));
  placeZWindow(frontWinOffset, winY, hd, 1, Boolean(litWindows[1]));
  placeXWindow(-hw, winY, 0, -1, Boolean(litWindows[2]));
  // Bonus cozy back & opposite side windows driven by existing lit flags
  if (hd >= 7) {
    placeXWindow(hw, winY, 0, 1, Boolean(litWindows[0]));
  }
  placeZWindow(0, winY, -hd, -1, Boolean(litWindows[1] || litWindows[2]));

  // Front wooden door + brass knob + awning + stone step
  const doorH = Math.min(7, wallTop - 3);
  for (let dx = -1; dx <= 1; dx++) {
    for (let y = 1; y <= doorH; y++) {
      const doorColor = dx === 0 ? '#3a2219' : '#4a2c20';
      grid.set(dx, y, hd, jitterColor(doorColor, 0.04, rng));
    }
  }
  // Tiny warm doorknob & transom light
  grid.set(1, 3, hd + 1, '#e6b84c');
  if (litWindows.some(Boolean)) {
    grid.set(0, doorH + 1, hd, '#ffe082', true);
  }
  // Door frame & overhanging snow-dusted porch awning
  for (let dx = -2; dx <= 2; dx++) {
    grid.set(dx, doorH + 1, hd + 1, COLORS.woodDark);
    grid.set(dx, doorH + 2, hd + 1, COLORS.roof);
    grid.set(dx, doorH + 2, hd + 2, COLORS.woodDark);
    grid.set(dx, doorH + 3, hd + 1, jitterColor(COLORS.snow, 0.03, rng));
    grid.set(dx, doorH + 3, hd + 2, jitterColor(COLORS.snow, 0.03, rng));
  }
  // Support posts and stone front steps
  for (let y = 0; y <= doorH + 1; y++) {
    if (y === 0 || y <= doorH) {
      grid.set(-2, y, hd + 2, COLORS.woodDark);
      grid.set(2, y, hd + 2, COLORS.woodDark);
    }
  }
  for (let dx = -2; dx <= 2; dx++) {
    grid.set(dx, 0, hd + 1, jitterColor(pick(COLORS.stonePalette, rng), 0.04, rng));
    grid.set(dx, 0, hd + 2, jitterColor(pick(COLORS.stonePalette, rng), 0.04, rng));
    if (Math.abs(dx) <= 1) {
      grid.set(dx, 0, hd + 3, jitterColor(pick(COLORS.stonePalette, rng), 0.05, rng));
    }
  }

  // Pitched A-frame voxel roof with eaves, gable ends, snow blanket, and tiny icicles
  const overhang = 2;
  const maxRoofSteps = hw + overhang;
  const roofTint = roofVariant === 2 ? ['#3e5c76', '#4a6b88', '#334d64'] : COLORS.roofPalette;

  for (let step = 0; step <= maxRoofSteps; step++) {
    const y = wallTop + step;
    const rx = hw + overhang - step;

    for (let z = -hd - overhang; z <= hd + overhang; z++) {
      const isGableEnd = z === -hd || z === hd;
      const isOverhangEnd = z < -hd || z > hd;
      const roofColor = jitterColor(pick(roofTint, rng), 0.06, rng);

      // Sloped roof tiles (both sides meet cleanly at ridge)
      if (rx === 0) {
        grid.set(0, y, z, COLORS.roofTrim);
        grid.set(0, y + 1, z, jitterColor(pick(COLORS.snowPalette, rng), 0.03, rng));
      } else {
        grid.set(-rx, y, z, isOverhangEnd ? shadeColor(COLORS.roofTrim, 1.08) : roofColor);
        grid.set(rx, y, z, isOverhangEnd ? shadeColor(COLORS.roofTrim, 1.08) : roofColor);

        // Coherent fbm2D snowdrift blanket per roof slope: eaves & ridge always blanketed
        for (const side of [-1, 1] as const) {
          const sx = side * rx;
          const hasSnow =
            step <= 1 ||
            fbm2D(
              z * 0.22 + side * 7.3,
              step * 0.28 + seed * 0.13,
              2,
              seed + (side < 0 ? 11 : 37)
            ) > 0.34;
          if (hasSnow) {
            const snowCol = jitterColor(pick(COLORS.snowPalette, rng), 0.03, rng);
            grid.set(sx, y + 1, z, snowCol);
            if (step === 0 && hash2D(z, side, seed + 19) > 0.6) {
              grid.set(sx, y - 1, z, '#cbe9f8'); // Tiny icicle
            }
          }
        }
      }

      // Fill triangular gable walls at front and back
      if (isGableEnd && rx > 0) {
        for (let gx = -rx + 1; gx <= rx - 1; gx++) {
          const isGableTrim = Math.abs(gx) === rx - 1 || gx === 0;
          const gableCol = isGableTrim
            ? COLORS.woodDark
            : wallMode === 'plaster'
              ? jitterColor(pick(COLORS.plaster, rng), 0.04, rng)
              : jitterColor(pick(COLORS.woodPlanks, rng), 0.06, rng);
          grid.set(gx, y, z, gableCol);
        }
      }
    }
  }

  // Cozy circular/square attic gable window on the front triangle
  const atticY = wallTop + Math.max(2, Math.floor(hw * 0.48));
  if (atticY < wallTop + maxRoofSteps - 1) {
    const atticLit = litWindows.some(Boolean);
    if (atticLit) {
      grid.set(0, atticY, hd, '#ffe082', true);
      grid.set(0, atticY + 1, hd, '#ffd54f', true);
    } else {
      grid.set(0, atticY, hd, COLORS.windowDark);
      grid.set(0, atticY + 1, hd, COLORS.windowDark);
    }
  }

  // Festive string lights draped along the front eave
  for (let x = -hw - 1; x <= hw + 1; x++) {
    if (Math.abs(x) % 2 === 1) {
      const bulbColor = COLORS.garlandColors[Math.abs(x + seed) % COLORS.garlandColors.length];
      grid.set(x, wallTop - 1, hd + overhang, bulbColor, true);
    }
  }

  // Stone/brick chimney aligned with launch offset (width/4, height+2, depth/4)
  const chimX = toGrid(width / 4);
  const chimZ = toGrid(depth / 4);
  const chimTop = toGrid(height + 2) + 1;
  const chimStart = Math.max(wallTop, wallTop + maxRoofSteps - Math.abs(chimX) - 2);
  for (let y = chimStart; y <= chimTop; y++) {
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const isEdge = Math.abs(dx) === 1 || Math.abs(dz) === 1;
        if (!isEdge) {
          if (y === chimTop) grid.set(chimX + dx, y - 1, chimZ + dz, '#23262e'); // Soot hole
          continue;
        }
        const stone = jitterColor(pick(COLORS.stonePalette, rng), 0.06, rng);
        grid.set(chimX + dx, y, chimZ + dz, y === chimTop ? shadeColor(stone, 0.85) : stone);
      }
    }
  }
  // Flared chimney cap rim + snow dusting
  for (let dx = -2; dx <= 2; dx++) {
    for (let dz = -2; dz <= 2; dz++) {
      const outer = Math.abs(dx) === 2 || Math.abs(dz) === 2;
      if (outer && !(Math.abs(dx) === 2 && Math.abs(dz) === 2)) {
        grid.set(chimX + dx, chimTop, chimZ + dz, jitterColor(COLORS.stonePalette[2], 0.05, rng));
        if (rng() > 0.35) {
          grid.set(chimX + dx, chimTop + 1, chimZ + dz, jitterColor(COLORS.snow, 0.03, rng));
        }
      }
    }
  }

  return grid.toInstances({
    voxelSize: VOXEL_SIZE,
    offset: [0, VOXEL_SIZE * 0.5, 0],
    cullHidden: true,
    ambientOcclusion: true,
    aoStrength: 0.24,
  });
}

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

/**
 * Builds the finely terraced winter terrain with frozen lake basin, rocky shoreline,
 * cobblestone village square & walkways, snow drifts, and perimeter alpine hills.
 */
export function buildGroundVoxels(
  layout: VillageLayout = DEFAULT_VILLAGE_LAYOUT
): VoxelBuildResult {
  const grid = new VoxelGrid();
  const halfExtent = 26;
  const invStep = Math.round(1 / TERRAIN_STEP); // 2 cells per world unit

  for (let ix = -halfExtent * invStep; ix <= halfExtent * invStep; ix++) {
    for (let iz = -halfExtent * invStep; iz <= halfExtent * invStep; iz++) {
      const wx = ix * TERRAIN_STEP;
      const wz = iz * TERRAIN_STEP;
      const r = Math.hypot(wx, wz);
      const edgeR = getTerrainEdgeRadius(wx, wz);
      if (r > edgeR) continue;

      const surfaceY = getTerrainHeight(wx, wz, layout);
      const topIy = Math.round(surfaceY / VOXEL_SIZE);

      let color: string;
      const n = hash2D(ix, iz, 557);
      const insideLake = isInsideLake(wx, wz);
      const rimT = smoothstepRange(edgeR - 4.5, edgeR, r);

      if (insideLake) {
        // Dark teal-navy frozen basin bed underneath the reflective ice plane
        color = shadeColor(COLORS.lakeBed, 0.88 + n * 0.28);
      } else if (isOnVillagePath(wx, wz, layout)) {
        // Cobblestone plaza and pathways with subtle snow dusting along edges
        const isCobble = n > 0.14;
        color = isCobble
          ? COLORS.cobblePalette[Math.floor(n * 100) % COLORS.cobblePalette.length]
          : COLORS.snowPalette[0];
      } else if (isOnLakeShore(wx, wz)) {
        const lakeD = getLakeDistance(wx, wz);
        const shoreRock = fbm2D(wx * 0.65, wz * 0.65, 2, 313);
        if (lakeD < 1.04 || shoreRock > 0.58) {
          color = COLORS.shorelinePalette[Math.floor(n * 100) % COLORS.shorelinePalette.length];
        } else {
          color = COLORS.snowPalette[Math.floor(n * 100) % COLORS.snowPalette.length];
        }
      } else {
        // Rich multi-tone moonlight snow with gentle elevation tint
        const snowIdx = Math.floor(n * COLORS.snowPalette.length) % COLORS.snowPalette.length;
        const elevShade = 0.94 + Math.min(0.1, surfaceY * 0.025);
        color = shadeColor(COLORS.snowPalette[snowIdx], elevShade);
      }

      if (!insideLake && rimT > 0) {
        color = blendHex(color, RIM_TWILIGHT_COLOR, rimT);
      }

      grid.set(ix, topIy, iz, color);

      // Fill skirts down a few steps so height transitions look solid (skipping probes outside rim)
      const neighborCoords: ReadonlyArray<readonly [number, number]> = [
        [wx + TERRAIN_STEP, wz],
        [wx - TERRAIN_STEP, wz],
        [wx, wz + TERRAIN_STEP],
        [wx, wz - TERRAIN_STEP],
      ];
      let minNeighbor = surfaceY;
      for (let i = 0; i < neighborCoords.length; i++) {
        const [nx, nz] = neighborCoords[i];
        if (Math.hypot(nx, nz) > getTerrainEdgeRadius(nx, nz)) continue;
        const nh = getTerrainHeight(nx, nz, layout);
        if (nh < minNeighbor) minNeighbor = nh;
      }
      const minIy = Math.round(minNeighbor / VOXEL_SIZE);

      if (minIy < topIy) {
        const skirtBase = isOnLakeShore(wx, wz) ? COLORS.shorelinePalette[0] : COLORS.snowShadow;
        for (let sy = minIy; sy < topIy; sy++) {
          let skirtCol = shadeColor(skirtBase, 0.9 + (sy - minIy) * 0.03);
          if (!insideLake && rimT > 0) {
            skirtCol = blendHex(skirtCol, RIM_TWILIGHT_COLOR, rimT);
          }
          grid.set(ix, sy, iz, skirtCol);
        }
      }
    }
  }

  // Note: scale each terrain cell horizontally by TERRAIN_STEP and vertically by VOXEL_SIZE
  // by converting directly to instances for crisp thin terraces.
  const solid = [];
  for (const inst of grid.toInstances({
    voxelSize: 1,
    cullHidden: false,
    ambientOcclusion: true,
    aoStrength: 0.14,
  }).solid) {
    const [ix, iy, iz] = inst.position;
    solid.push({
      position: [ix * TERRAIN_STEP, iy * VOXEL_SIZE - VOXEL_SIZE * 0.5, iz * TERRAIN_STEP] as const,
      color: inst.color,
      scale: [TERRAIN_STEP, VOXEL_SIZE, TERRAIN_STEP] as const,
    });
  }

  return { solid, emissive: [] };
}

export function positionSeed(position: readonly [number, number, number], offset: number): number {
  const [x, y, z] = position;
  return Math.abs(Math.round(x * 31 + y * 17 + z * 53 + offset)) || offset;
}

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
