import { COLORS, VOXEL_SIZE } from '@/constants';
import {
  VoxelGrid,
  createRng,
  fbm2D,
  hash2D,
  jitterColor,
  pick,
  shadeColor,
  type VoxelBuildResult,
} from '../voxelBuilder';
import { INV_VOXEL, toGrid } from './shared';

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
    const winW = 1; // 3 voxels wide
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
