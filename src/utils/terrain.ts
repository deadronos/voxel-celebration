import { fbm2D } from './voxelBuilder';

export const LAKE_CENTER_X = 0;
export const LAKE_CENTER_Z = 16.5;
export const LAKE_RADIUS_X = 9.2;
export const LAKE_RADIUS_Z = 4.9;
export const LAKE_SURFACE_Y = -0.32;

const VILLAGE_PLATEAU_RADIUS = 17.5;

const HOUSE_PADS: ReadonlyArray<readonly [number, number, number]> = [
  [-8, -8, 4.4],
  [8, -8, 4.6],
  [-8, 8, 3.8],
  [8, 8, 4.8],
  [0, -12, 4.0],
];

const LAUNCH_PAD_LOCATIONS: ReadonlyArray<readonly [number, number, number]> = [
  [-15, -15, 2.8],
  [15, -15, 2.8],
  [-15, 15, 2.8],
  [15, 15, 2.8],
];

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
 * Distance to the cobblestone village plaza and radiating walkways.
 */
export function isOnVillagePath(x: number, z: number): boolean {
  const r = Math.hypot(x, z);
  // Central cobblestone square
  if (r < 2.65) return true;

  // Main cross paths (x ≈ 0 or z ≈ 0) connecting square, street lights, and pier
  if (Math.abs(x) < 1.15 && z > -10.5 && z < 11.8) return true;
  if (Math.abs(z) < 1.15 && Math.abs(x) < 11.2) return true;

  // Diagonal stepping paths to the four corner cottages
  const d1 = Math.abs(x - z) * Math.SQRT1_2;
  const d2 = Math.abs(x + z) * Math.SQRT1_2;
  if (r >= 2.2 && r <= 9.8 && (d1 < 0.85 || d2 < 0.85)) return true;

  return false;
}

/**
 * Deterministic terrain surface height (top of ground block) in world units.
 * Keeps the village plateau, house footprints, and launch pads level at y = 0
 * while carving the frozen lake basin below LAKE_SURFACE_Y and raising gentle
 * snowy hills around the perimeter.
 */
export function getTerrainHeight(x: number, z: number): number {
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

  // Keep house pads and launch pads dead level at y = 0
  for (let i = 0; i < HOUSE_PADS.length; i++) {
    const [px, pz, pr] = HOUSE_PADS[i];
    if (Math.hypot(x - px, z - pz) < pr) return 0;
  }
  for (let i = 0; i < LAUNCH_PAD_LOCATIONS.length; i++) {
    const [px, pz, pr] = LAUNCH_PAD_LOCATIONS[i];
    if (Math.hypot(x - px, z - pz) < pr) return 0;
  }

  // Keep walkways & center square flat
  if (isOnVillagePath(x, z)) return 0;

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
