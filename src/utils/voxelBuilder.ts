import type { VoxelInstance } from '@/components/InstancedVoxels';

export type VoxelCell = Readonly<{
  color: string;
  emissive?: boolean;
}>;

export type VoxelBuildResult = Readonly<{
  solid: readonly VoxelInstance[];
  emissive: readonly VoxelInstance[];
}>;

export type VoxelGridOptions = Readonly<{
  /** Scale of each voxel cube in world units. */
  voxelSize: number;
  /** Optional non-uniform scale override per voxel (e.g. terrain). */
  scaleOverride?: readonly [number, number, number];
  /** Offset added to every output instance position in world units. */
  offset?: readonly [number, number, number];
  /** Drop solid voxels completely surrounded on all 6 cardinal sides by solid voxels. */
  cullHidden?: boolean;
  /** Darken solid voxels slightly based on neighboring occupancy for crisp crevice contrast. */
  ambientOcclusion?: boolean;
  /** Strength of crevice darkening when ambientOcclusion is true (0..1). */
  aoStrength?: number;
}>;

export type Rng = () => number;

/**
 * Deterministic mulberry32 PRNG so voxel detail is rich yet reproducible.
 */
export function createRng(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Fast deterministic integer hash returning [0, 1).
 */
export function hash2D(ix: number, iz: number, seed = 1337): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

/**
 * Smooth 2D value noise in [0, 1].
 */
export function valueNoise2D(x: number, z: number, seed = 1337): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = smoothstep(x - ix);
  const fz = smoothstep(z - iz);

  const a = hash2D(ix, iz, seed);
  const b = hash2D(ix + 1, iz, seed);
  const c = hash2D(ix, iz + 1, seed);
  const d = hash2D(ix + 1, iz + 1, seed);

  const top = a + (b - a) * fx;
  const bottom = c + (d - c) * fx;
  return top + (bottom - top) * fz;
}

/**
 * Multi-octave fractal Brownian motion in [0, 1].
 */
export function fbm2D(x: number, z: number, octaves = 3, seed = 1337): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let maxAmp = 0;

  for (let i = 0; i < octaves; i++) {
    sum += valueNoise2D(x * freq, z * freq, seed + i * 97) * amp;
    maxAmp += amp;
    amp *= 0.5;
    freq *= 2;
  }

  return maxAmp > 0 ? sum / maxAmp : 0;
}

/**
 * Parse a 6-digit hex color string into [r, g, b] in 0..255.
 */
function parseHex(hex: string): [number, number, number] {
  const normalized = hex.startsWith('#') ? hex.slice(1) : hex;
  if (normalized.length === 3) {
    return [
      parseInt(normalized[0] + normalized[0], 16),
      parseInt(normalized[1] + normalized[1], 16),
      parseInt(normalized[2] + normalized[2], 16),
    ];
  }
  const num = parseInt(normalized, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function toHex(r: number, g: number, b: number): string {
  const clampByte = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    clampByte(r).toString(16).padStart(2, '0') +
    clampByte(g).toString(16).padStart(2, '0') +
    clampByte(b).toString(16).padStart(2, '0')
  );
}

/**
 * Multiply a hex color brightness by factor (e.g. 0.85 to darken, 1.08 to lighten).
 */
export function shadeColor(hex: string, factor: number): string {
  const [r, g, b] = parseHex(hex);
  return toHex(r * factor, g * factor, b * factor);
}

/**
 * Apply subtle brightness jitter to a hex color using a deterministic RNG.
 */
export function jitterColor(hex: string, amount: number, rng: Rng): string {
  const delta = (rng() * 2 - 1) * amount;
  return shadeColor(hex, 1 + delta);
}

/**
 * Pick an element from a non-empty readonly array using a deterministic RNG.
 */
export function pick<T>(items: readonly T[], rng: Rng): T {
  return items[Math.floor(rng() * items.length) % items.length];
}

const CARDINAL_OFFSETS: ReadonlyArray<readonly [number, number, number]> = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];

const AO_OFFSETS: ReadonlyArray<readonly [number, number, number]> = [
  [1, 1, 0],
  [-1, 1, 0],
  [0, 1, 1],
  [0, 1, -1],
  [1, 0, 1],
  [-1, 0, 1],
  [1, 0, -1],
  [-1, 0, -1],
  [0, 1, 0],
];

const AXIS_BIAS = 2048;
const AXIS_STRIDE = 4096;
const AXIS_STRIDE_SQ = AXIS_STRIDE * AXIS_STRIDE;
const MIN_COORD = -AXIS_BIAS;
const MAX_COORD = AXIS_STRIDE - AXIS_BIAS - 1;

function keyOf(x: number, y: number, z: number): number {
  if (
    !Number.isInteger(x) ||
    !Number.isInteger(y) ||
    !Number.isInteger(z) ||
    x < MIN_COORD ||
    x > MAX_COORD ||
    y < MIN_COORD ||
    y > MAX_COORD ||
    z < MIN_COORD ||
    z > MAX_COORD
  ) {
    throw new RangeError(
      `VoxelGrid coordinate (${x}, ${y}, ${z}) out of range [${MIN_COORD}, ${MAX_COORD}]`
    );
  }
  return (x + AXIS_BIAS) * AXIS_STRIDE_SQ + (y + AXIS_BIAS) * AXIS_STRIDE + (z + AXIS_BIAS);
}

/**
 * Sparse integer-coordinate voxel grid supporting box fills, hidden-voxel culling,
 * optional crevice ambient occlusion, and splitting into solid + emissive instance lists.
 */
export class VoxelGrid {
  private readonly cells = new Map<number, VoxelCell>();

  get size(): number {
    return this.cells.size;
  }

  set(x: number, y: number, z: number, color: string, emissive = false): this {
    this.cells.set(keyOf(Math.round(x), Math.round(y), Math.round(z)), { color, emissive });
    return this;
  }

  get(x: number, y: number, z: number): VoxelCell | undefined {
    return this.cells.get(keyOf(Math.round(x), Math.round(y), Math.round(z)));
  }

  has(x: number, y: number, z: number): boolean {
    return this.cells.has(keyOf(Math.round(x), Math.round(y), Math.round(z)));
  }

  hasSolid(x: number, y: number, z: number): boolean {
    const cell = this.get(x, y, z);
    return cell !== undefined && !cell.emissive;
  }

  private hasSolidInt(x: number, y: number, z: number): boolean {
    if (
      x < MIN_COORD ||
      x > MAX_COORD ||
      y < MIN_COORD ||
      y > MAX_COORD ||
      z < MIN_COORD ||
      z > MAX_COORD
    ) {
      return false;
    }
    const cell = this.cells.get(
      (x + AXIS_BIAS) * AXIS_STRIDE_SQ + (y + AXIS_BIAS) * AXIS_STRIDE + (z + AXIS_BIAS)
    );
    return cell !== undefined && !cell.emissive;
  }

  remove(x: number, y: number, z: number): this {
    this.cells.delete(keyOf(Math.round(x), Math.round(y), Math.round(z)));
    return this;
  }

  fillBox(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    colorOrFn: string | ((x: number, y: number, z: number) => string),
    emissive = false
  ): this {
    const minX = Math.min(Math.round(x0), Math.round(x1));
    const maxX = Math.max(Math.round(x0), Math.round(x1));
    const minY = Math.min(Math.round(y0), Math.round(y1));
    const maxY = Math.max(Math.round(y0), Math.round(y1));
    const minZ = Math.min(Math.round(z0), Math.round(z1));
    const maxZ = Math.max(Math.round(z0), Math.round(z1));

    // Validate bounds up front so NaN/Infinity fail fast and out-of-range boxes don't partially mutate cells.
    keyOf(minX, minY, minZ);
    keyOf(maxX, maxY, maxZ);

    for (let x = minX; x <= maxX; x++) {
      for (let y = minY; y <= maxY; y++) {
        for (let z = minZ; z <= maxZ; z++) {
          const color = typeof colorOrFn === 'function' ? colorOrFn(x, y, z) : colorOrFn;
          this.cells.set(keyOf(x, y, z), { color, emissive });
        }
      }
    }
    return this;
  }

  toInstances(options: VoxelGridOptions): VoxelBuildResult {
    const {
      voxelSize,
      scaleOverride,
      offset = [0, 0, 0],
      cullHidden = true,
      ambientOcclusion = false,
      aoStrength = 0.22,
    } = options;

    const scale: readonly [number, number, number] = scaleOverride ?? [
      voxelSize,
      voxelSize,
      voxelSize,
    ];
    const [ox, oy, oz] = offset;

    const solid: VoxelInstance[] = [];
    const emissive: VoxelInstance[] = [];

    for (const [key, cell] of this.cells) {
      const z = (key % AXIS_STRIDE) - AXIS_BIAS;
      const xy = Math.floor(key / AXIS_STRIDE);
      const y = (xy % AXIS_STRIDE) - AXIS_BIAS;
      const x = Math.floor(xy / AXIS_STRIDE) - AXIS_BIAS;

      if (cell.emissive) {
        emissive.push({
          position: [x * voxelSize + ox, y * voxelSize + oy, z * voxelSize + oz],
          color: cell.color,
          scale,
        });
        continue;
      }

      if (cullHidden) {
        let occluded = true;
        for (let i = 0; i < CARDINAL_OFFSETS.length; i++) {
          const [dx, dy, dz] = CARDINAL_OFFSETS[i];
          if (!this.hasSolidInt(x + dx, y + dy, z + dz)) {
            occluded = false;
            break;
          }
        }
        if (occluded) continue;
      }

      let finalColor = cell.color;
      if (ambientOcclusion) {
        let occupied = 0;
        for (let i = 0; i < AO_OFFSETS.length; i++) {
          const [dx, dy, dz] = AO_OFFSETS[i];
          if (this.hasSolidInt(x + dx, y + dy, z + dz)) {
            occupied++;
          }
        }
        const ratio = occupied / AO_OFFSETS.length;
        // Subtle crevice darkening while keeping sunlit/open surfaces crisp.
        const factor = 1 - ratio * aoStrength;
        if (ratio > 0) {
          finalColor = shadeColor(cell.color, factor);
        }
      }

      solid.push({
        position: [x * voxelSize + ox, y * voxelSize + oy, z * voxelSize + oz],
        color: finalColor,
        scale,
      });
    }

    return { solid, emissive };
  }
}
