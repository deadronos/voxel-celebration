import {
  LAKE_CENTER_X,
  LAKE_CENTER_Z,
  LAKE_RADIUS_X,
  LAKE_RADIUS_Z,
  LAKE_SURFACE_Y,
} from '@/constants';
import { fbm2D } from './voxelBuilder';
import { DEFAULT_VILLAGE_LAYOUT, type VillageLayout } from './villageLayout';

export { LAKE_CENTER_X, LAKE_CENTER_Z, LAKE_RADIUS_X, LAKE_RADIUS_Z, LAKE_SURFACE_Y };
export const TERRAIN_OUTER_RADIUS = 24.5;

const VILLAGE_PLATEAU_RADIUS = 17.8;

/**
 * Organic outer diorama boundary radius at world (x, z), clamped to [23.8, 26.0]
 * so the perimeter pine ring and frozen lake stay cleanly inside the circular rim.
 */
export function getTerrainEdgeRadius(x: number, z: number): number {
  const wobble = (fbm2D(x * 0.08 + 5.2, z * 0.08 - 3.7, 2, 811) - 0.5) * 3.0;
  return Math.max(23.8, Math.min(26.0, TERRAIN_OUTER_RADIUS + wobble));
}

/**
 * Signed distance ratio to the organic frozen lake shoreline.
 * Values < 1.0 are inside the ice basin; ~1.0 is the rim.
 */
export function getLakeDistance(x: number, z: number): number {
  const dx = (x - LAKE_CENTER_X) / LAKE_RADIUS_X;
  const dz = (z - LAKE_CENTER_Z) / LAKE_RADIUS_Z;
  const wobble = (fbm2D(x * 0.14 + 3.1, z * 0.14 - 1.7, 2, 701) - 0.5) * 0.28;
  return Math.hypot(dx, dz) + wobble;
}

export function isInsideLake(x: number, z: number): boolean {
  return getLakeDistance(x, z) < 0.98;
}

export function isOnLakeShore(x: number, z: number): boolean {
  const d = getLakeDistance(x, z);
  return d >= 0.92 && d < 1.15;
}

/**
 * Distance from point (px, pz) to a gently winding curved segment (ax, az) -> (bx, bz).
 */
function distToWindingPath(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  curveAmount: number
): number {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  if (lenSq < 1e-4) return Math.hypot(px - ax, pz - az);

  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq));
  const len = Math.sqrt(lenSq);
  // Perpendicular gentle S/arc curve that vanishes cleanly at both endpoints
  const nx = -abz / len;
  const nz = abx / len;
  const offset = Math.sin(t * Math.PI) * curveAmount;
  const cx = ax + abx * t + nx * offset;
  const cz = az + abz * t + nz * offset;
  return Math.hypot(px - cx, pz - cz);
}

/**
 * Returns true if (x, z) lies on the organic village plaza or one of the curved
 * cobblestone footpaths connecting the square to each cottage and the lake pier.
 */
export function isOnVillagePath(
  x: number,
  z: number,
  layout: VillageLayout = DEFAULT_VILLAGE_LAYOUT
): boolean {
  const [sx, sz] = layout.squareCenter;
  const r = Math.hypot(x - sx, z - sz);

  // Slightly organic cobblestone village square
  const squareWobble = (fbm2D(x * 0.45, z * 0.45, 2, 307) - 0.5) * 0.7;
  if (r < 2.55 + squareWobble) return true;

  // Gently curving walkway down to the wooden pier
  if (distToWindingPath(x, z, sx, sz, layout.pierX, 11.4, 0.75) < 0.92) {
    return true;
  }

  // Curved stepping paths radiating from the square toward each cottage's entrance side
  for (let i = 0; i < layout.houses.length; i++) {
    const house = layout.houses[i];
    const [hx, , hz] = house.position;
    const doorOffset = Math.max(house.width, house.depth) * 0.45;
    const targetX = hx + Math.sin(house.rotation) * doorOffset;
    const targetZ = hz + Math.cos(house.rotation) * doorOffset;
    const curve = i % 2 === 0 ? 0.85 : -0.85;
    if (distToWindingPath(x, z, sx, sz, targetX, targetZ, curve) < 0.78) {
      return true;
    }
  }

  return false;
}

/**
 * Deterministic terrain surface height (top of ground block) in world units.
 * Keeps the village plateau, randomized house footprints, and launch pads level at y = 0
 * while carving the frozen lake basin below LAKE_SURFACE_Y and raising gentle
 * snowy hills around the perimeter.
 */
export function getTerrainHeight(
  x: number,
  z: number,
  layout: VillageLayout = DEFAULT_VILLAGE_LAYOUT
): number {
  // Keep lake basin below the reflective ice sheet
  const lakeDist = getLakeDistance(x, z);
  if (lakeDist < 1.0) {
    const depth = Math.min(1, (1.0 - lakeDist) * 2.8);
    return LAKE_SURFACE_Y - 0.18 - Math.round(depth * 2) * 0.25;
  }

  // Keep shoreline rim just above the ice
  if (lakeDist < 1.16) {
    return 0;
  }

  // Keep randomized house pads and launch pads dead level at y = 0
  for (let i = 0; i < layout.houses.length; i++) {
    const house = layout.houses[i];
    if (Math.hypot(x - house.position[0], z - house.position[2]) < house.padRadius) {
      return 0;
    }
  }
  for (let i = 0; i < layout.launchPads.length; i++) {
    const pad = layout.launchPads[i];
    if (Math.hypot(x - pad[0], z - pad[2]) < 2.8) {
      return 0;
    }
  }

  // Keep curved walkways & center square flat
  if (isOnVillagePath(x, z, layout)) return 0;

  const r = Math.hypot(x, z);
  // Subtle snow ripples inside the village plateau
  if (r < VILLAGE_PLATEAU_RADIUS) {
    const drift = fbm2D(x * 0.18, z * 0.18, 2, 421);
    return drift > 0.72 && r > 3.5 ? 0.25 : 0;
  }

  // Outer perimeter rises gently into terraced snowy alpine hills
  const edgeT = Math.min(1, (r - VILLAGE_PLATEAU_RADIUS) / 14);
  const hillNoise = fbm2D(x * 0.09 + 11.4, z * 0.09 - 7.3, 3, 919);
  const rawHeight = edgeT * edgeT * (1.2 + hillNoise * 4.5);

  // Quantize to fine 0.25 voxel steps (matches VOXEL_SIZE)
  return Math.round(rawHeight * 4) / 4;
}
