import { COLORS, TERRAIN_STEP, VOXEL_SIZE } from '@/constants';
import { VoxelGrid, fbm2D, hash2D, shadeColor, type VoxelBuildResult } from '../voxelBuilder';
import {
  getLakeDistance,
  getTerrainEdgeRadius,
  getTerrainHeight,
  isInsideLake,
  isOnLakeShore,
  isOnVillagePath,
} from '../terrain';
import { DEFAULT_VILLAGE_LAYOUT, type VillageLayout } from '../villageLayout';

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
