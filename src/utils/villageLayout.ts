import { createRng, type Rng } from './voxelBuilder';

export type Vec3 = readonly [number, number, number];

export type HousePlacement = Readonly<{
  key: string;
  position: Vec3;
  rotation: number;
  width: number;
  height: number;
  depth: number;
  padRadius: number;
}>;

export type TreePlacement = Readonly<{
  key: string;
  position: Vec3;
  festive: boolean;
}>;

export type VillageLayout = Readonly<{
  seed: number;
  squareCenter: readonly [number, number];
  pierX: number;
  houses: readonly HousePlacement[];
  streetLights: readonly Vec3[];
  trees: readonly TreePlacement[];
  launchPads: readonly Vec3[];
  bushes: readonly Vec3[];
}>;

const LAKE_CENTER_X = 0;
const LAKE_CENTER_Z = 16.5;
const LAKE_RADIUS_X = 9.2;
const LAKE_RADIUS_Z = 4.9;

function roughLakeDistance(x: number, z: number): number {
  return Math.hypot((x - LAKE_CENTER_X) / LAKE_RADIUS_X, (z - LAKE_CENTER_Z) / LAKE_RADIUS_Z);
}

function dist2D(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(ax - bx, az - bz);
}

function distToSegment2D(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  if (lenSq < 1e-6) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq));
  return Math.hypot(px - (ax + abx * t), pz - (az + abz * t));
}

function round2(n: number): number {
  return Number(n.toFixed(2));
}

function range(rng: Rng, min: number, max: number): number {
  return min + rng() * (max - min);
}

function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

function pickClearPoint(
  rng: Rng,
  sampler: () => readonly [number, number],
  isValid: (x: number, z: number) => boolean,
  fallback: readonly [number, number],
  maxAttempts = 140
): readonly [number, number] {
  for (let i = 0; i < maxAttempts; i++) {
    const [x, z] = sampler();
    if (isValid(x, z)) return [x, z];
  }
  return fallback;
}

const HOUSE_ARCHETYPES: ReadonlyArray<Readonly<{ width: number; height: number; depth: number }>> =
  [
    { width: 5, height: 4, depth: 5 },
    { width: 4, height: 3, depth: 6 },
    { width: 3, height: 5, depth: 3 },
    { width: 6, height: 3, depth: 4 },
    { width: 4, height: 3, depth: 4 },
  ];

/**
 * Generates an organic, collision-free miniature winter village layout
 * around the central cobblestone square and foreground frozen pond.
 */
export function generateVillageLayout(seed = 20261222): VillageLayout {
  const rng = createRng(seed);

  // Subtle organic offset for the village square and pier
  const squareCenter: readonly [number, number] = [range(rng, -0.8, 0.8), range(rng, -1.2, 0.4)];
  const pierX = range(rng, -2.0, 2.0);

  const houses: HousePlacement[] = [];
  // Spread 5 cottages organically across angular sectors around the square/backside
  const sectorStarts = [-Math.PI * 0.96, -Math.PI * 0.62, -Math.PI * 0.34, -0.02, Math.PI * 0.72];
  const fallbackHouses: ReadonlyArray<readonly [number, number]> = [
    [-9.5, -4.5],
    [-4.2, -11.5],
    [4.6, -11.0],
    [10.2, -3.5],
    [-8.5, 6.2],
  ];

  // Shuffle archetypes with Fisher-Yates so heights/shapes vary identically across JS engines
  const archetypes = shuffle(HOUSE_ARCHETYPES, rng);

  // One house naturally sits in the eastern foreground/midground while staying clear of the lake
  const sectorAngles = [...sectorStarts];
  const swapTarget = rng() > 0.5 ? 0 : 3;
  if (rng() > 0.45) {
    // Occasional mirror bias so cottages cluster organically left/right
    sectorAngles[4] = swapTarget === 0 ? Math.PI * 0.14 : Math.PI * 0.84;
  }

  for (let i = 0; i < 5; i++) {
    const spec = archetypes[i];
    const padRadius = Math.hypot(spec.width, spec.depth) * 0.5 + 0.85;
    const baseAngle = sectorAngles[i] + range(rng, -0.18, 0.18);

    const isHouseClear = (x: number, z: number) => {
      if (Math.hypot(x, z) > 16.4) return false;
      if (roughLakeDistance(x, z) < 1.48) return false;
      // Keep breathing room behind the wooden shoreline fence and snowmen
      if (Math.abs(x) < 9.0 && z + padRadius > 10.2) return false;
      // Keep clear view corridor straight from pier to square
      if (z > 4 && z < 13 && Math.abs(x - pierX) < 3.4) return false;
      return houses.every(
        (other) =>
          dist2D(x, z, other.position[0], other.position[2]) >= padRadius + other.padRadius + 0.45
      );
    };

    const sectorCandidate = pickClearPoint(
      rng,
      () => {
        const a = baseAngle + range(rng, -0.35, 0.35);
        const r = range(rng, 7.6, 13.6);
        return [squareCenter[0] + Math.cos(a) * r, squareCenter[1] + Math.sin(a) * r];
      },
      isHouseClear,
      [Number.NaN, Number.NaN],
      160
    );

    const findGridClearHouse = (): readonly [number, number] => {
      for (let r = 6.5; r <= 16.2; r += 0.5) {
        for (let k = 0; k < 48; k++) {
          const a = -Math.PI + (k / 48) * Math.PI * 2;
          const cx = squareCenter[0] + Math.cos(a) * r;
          const cz = squareCenter[1] + Math.sin(a) * r;
          if (isHouseClear(cx, cz)) return [cx, cz];
        }
      }
      return fallbackHouses[i];
    };

    const [hx, hz] = Number.isFinite(sectorCandidate[0])
      ? sectorCandidate
      : (() => {
          const wideCandidate = pickClearPoint(
            rng,
            () => {
              const a = range(rng, -Math.PI, Math.PI);
              const r = range(rng, 7.0, 15.6);
              return [squareCenter[0] + Math.cos(a) * r, squareCenter[1] + Math.sin(a) * r];
            },
            isHouseClear,
            [Number.NaN, Number.NaN],
            260
          );
          return Number.isFinite(wideCandidate[0]) ? wideCandidate : findGridClearHouse();
        })();

    // Orient each cottage roughly toward the village square / pond with organic yaw wobble
    const focusX = squareCenter[0] + range(rng, -2.5, 2.5);
    const focusZ = hz > 4 ? LAKE_CENTER_Z - 3 : squareCenter[1] + range(rng, -1.5, 2.5);
    const yawToFocus = Math.atan2(focusX - hx, focusZ - hz);
    const rotation = yawToFocus + range(rng, -0.28, 0.28);

    houses.push({
      key: `house-${i + 1}`,
      position: [Number(hx.toFixed(2)), 0, Number(hz.toFixed(2))],
      rotation: Number(rotation.toFixed(3)),
      width: spec.width,
      height: spec.height,
      depth: spec.depth,
      padRadius: Number(padRadius.toFixed(2)),
    });
  }

  // Helper checks
  const clearOfHouses = (x: number, z: number, margin: number) =>
    houses.every((h) => dist2D(x, z, h.position[0], h.position[2]) >= h.padRadius + margin - 0.5);

  // Place 4 firework launch pads organically around the village outskirts
  const launchPads: Vec3[] = [];
  const padSectors = [-Math.PI * 0.78, -Math.PI * 0.22, Math.PI * 0.88, Math.PI * 0.12];
  const padFallbacks: ReadonlyArray<readonly [number, number]> = [
    [-14.5, -13.5],
    [14.5, -13.5],
    [-14.5, 13.5],
    [14.5, 13.5],
  ];

  for (let i = 0; i < 4; i++) {
    const baseAngle = padSectors[i];
    const [px, pz] = pickClearPoint(
      rng,
      () => {
        const a = baseAngle + range(rng, -0.28, 0.28);
        const r = range(rng, 14.5, 18.2);
        return [Math.cos(a) * r, Math.sin(a) * r];
      },
      (x, z) => {
        if (Math.hypot(x, z) > 19.5) return false;
        if (roughLakeDistance(x, z) < 1.32) return false;
        if (!clearOfHouses(x, z, 3.0)) return false;
        return launchPads.every((other) => dist2D(x, z, other[0], other[2]) >= 8.0);
      },
      padFallbacks[i]
    );

    launchPads.push([Number(px.toFixed(2)), 0, Number(pz.toFixed(2))]);
  }

  const clearOfPads = (x: number, z: number, margin: number) =>
    launchPads.every((p) => dist2D(x, z, p[0], p[2]) >= margin);

  // Place 5 street lights: one anchoring the plaza + four scattered along paths & lakefront
  const streetLights: Vec3[] = [
    [Number(squareCenter[0].toFixed(2)), 0, Number(squareCenter[1].toFixed(2))],
  ];
  const lightTargets: ReadonlyArray<readonly [number, number]> = [
    [pierX + (rng() > 0.5 ? 2.2 : -2.2), 9.6],
    [houses[0].position[0] * 0.62, houses[0].position[2] * 0.62],
    [houses[2].position[0] * 0.65, houses[2].position[2] * 0.65],
    [houses[4].position[0] * 0.58, houses[4].position[2] * 0.58],
  ];

  for (let i = 0; i < 4; i++) {
    const [tx, tz] = lightTargets[i];
    const [lx, lz] = pickClearPoint(
      rng,
      () => [tx + range(rng, -2.5, 2.5), tz + range(rng, -2.5, 2.5)],
      (x, z) => {
        if (Math.hypot(x, z) > 14.5) return false;
        if (roughLakeDistance(x, z) < 1.2) return false;
        if (!clearOfHouses(x, z, 1.3)) return false;
        if (!clearOfPads(x, z, 3.0)) return false;
        return streetLights.every((other) => dist2D(x, z, other[0], other[2]) >= 4.2);
      },
      [tx, tz]
    );
    streetLights.push([Number(lx.toFixed(2)), 0, Number(lz.toFixed(2))]);
  }

  // Place 6 hero conifer trees (4 festive near village interior, 2 outer natural pines)
  const trees: TreePlacement[] = [];
  for (let i = 0; i < 6; i++) {
    const festive = i < 4;
    const minR = festive ? 5.4 : 9.8;
    const maxR = festive ? 13.5 : 16.2;
    const fallback: readonly [number, number] = [
      Math.cos((i / 6) * Math.PI * 2) * (festive ? 7.5 : 13.0),
      Math.sin((i / 6) * Math.PI * 2) * (festive ? 6.5 : 10.5) - 2,
    ];

    const isTreeClear = (
      x: number,
      z: number,
      minTreeDist: number,
      houseMargin: number,
      lightDist: number
    ) => {
      if (Math.hypot(x, z) > 16.5) return false;
      if (roughLakeDistance(x, z) < 1.28) return false;
      if (dist2D(x, z, squareCenter[0], squareCenter[1]) < 5.2) return false;
      if (distToSegment2D(x, z, pierX, 11.4, squareCenter[0], squareCenter[1]) < 3.4) return false;
      if (!clearOfHouses(x, z, houseMargin)) return false;
      if (!clearOfPads(x, z, 3.8)) return false;
      if (streetLights.some((l) => dist2D(x, z, l[0], l[2]) < lightDist)) return false;
      return trees.every((t) => dist2D(x, z, t.position[0], t.position[2]) >= minTreeDist);
    };

    const isStrictTreeClear = (x: number, z: number) => isTreeClear(x, z, 4.8, 2.2, 2.6);

    const findRingClearTree = (
      minTreeDist: number,
      houseMargin: number,
      lightDist: number
    ): readonly [number, number] => {
      for (let r = 5.4; r <= 16.4; r += 0.5) {
        for (let k = 0; k < 64; k++) {
          const a = -Math.PI + (k / 64) * Math.PI * 2;
          const cx = squareCenter[0] + Math.cos(a) * r;
          const cz = squareCenter[1] + Math.sin(a) * r;
          if (isTreeClear(cx, cz, minTreeDist, houseMargin, lightDist)) return [cx, cz];
        }
      }
      return [Number.NaN, Number.NaN];
    };

    const primary = pickClearPoint(
      rng,
      () => {
        const a = range(rng, 0, Math.PI * 2);
        const r = range(rng, minR, maxR);
        return [squareCenter[0] + Math.cos(a) * r, squareCenter[1] + Math.sin(a) * r];
      },
      isStrictTreeClear,
      [Number.NaN, Number.NaN],
      240
    );

    let [tx, tz] = primary;
    if (!Number.isFinite(tx)) {
      [tx, tz] = pickClearPoint(
        rng,
        () => {
          const a = range(rng, 0, Math.PI * 2);
          const r = range(rng, 5.2, 16.4);
          return [squareCenter[0] + Math.cos(a) * r, squareCenter[1] + Math.sin(a) * r];
        },
        isStrictTreeClear,
        [Number.NaN, Number.NaN],
        240
      );
    }
    if (!Number.isFinite(tx)) {
      [tx, tz] = findRingClearTree(4.8, 2.2, 2.6);
    }
    if (!Number.isFinite(tx)) {
      [tx, tz] = findRingClearTree(4.2, 1.8, 2.2);
    }
    if (!Number.isFinite(tx)) {
      [tx, tz] = fallback;
    }

    trees.push({
      key: `tree-${i + 1}`,
      position: [Number(tx.toFixed(2)), 0, Number(tz.toFixed(2))],
      festive,
    });
  }

  // Place 6 snow-dusted bushes tucked organically around cottage corners & paths
  const bushes: Vec3[] = [];
  for (let i = 0; i < 6; i++) {
    const anchor = houses[i % houses.length];
    const [bx, bz] = pickClearPoint(
      rng,
      () => {
        const a = range(rng, 0, Math.PI * 2);
        const r = anchor.padRadius + range(rng, 0.2, 2.4);
        return [anchor.position[0] + Math.cos(a) * r, anchor.position[2] + Math.sin(a) * r];
      },
      (x, z) => {
        if (Math.hypot(x, z) > 16.0) return false;
        if (roughLakeDistance(x, z) < 1.18) return false;
        if (dist2D(x, z, squareCenter[0], squareCenter[1]) < 2.4) return false;
        if (!clearOfHouses(x, z, 0.4)) return false;
        if (!clearOfPads(x, z, 2.8)) return false;
        if (trees.some((t) => dist2D(x, z, t.position[0], t.position[2]) < 1.8)) return false;
        if (streetLights.some((l) => dist2D(x, z, l[0], l[2]) < 1.5)) return false;
        return bushes.every((b) => dist2D(x, z, b[0], b[2]) >= 2.1);
      },
      [anchor.position[0] * 0.72, anchor.position[2] * 0.72]
    );
    bushes.push([Number(bx.toFixed(2)), 0, Number(bz.toFixed(2))]);
  }

  return {
    seed,
    squareCenter,
    pierX: Number(pierX.toFixed(2)),
    houses,
    streetLights,
    trees,
    launchPads,
    bushes,
  };
}

/**
 * Computes 3 deterministic warm village key-light positions anchored to the plaza
 * and the weighted left/right centroids of cottages and outer street lamps.
 */
export function computeVillageKeyLightPositions(
  layout: VillageLayout
): readonly [Vec3, Vec3, Vec3] {
  const [rawSx, rawSz] = layout.squareCenter;
  const sx = Number.isFinite(rawSx) ? rawSx : 0;
  const sz = Number.isFinite(rawSz) ? rawSz : 0;
  const plazaLight: Vec3 = [sx, 4.5, sz];

  let leftW = 0;
  let leftX = 0;
  let leftZ = 0;
  let rightW = 0;
  let rightX = 0;
  let rightZ = 0;

  const accumulate = (x: number, z: number, weight: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    if (dist2D(x, z, sx, sz) < 0.01) return;
    if (x < sx) {
      leftW += weight;
      leftX += x * weight;
      leftZ += z * weight;
    } else {
      rightW += weight;
      rightX += x * weight;
      rightZ += z * weight;
    }
  };

  for (let i = 0; i < layout.houses.length; i++) {
    const [hx, , hz] = layout.houses[i].position;
    accumulate(hx, hz, 2.0);
  }
  for (let i = 1; i < layout.streetLights.length; i++) {
    const [lx, , lz] = layout.streetLights[i];
    accumulate(lx, lz, 1.0);
  }

  let leftLight: Vec3 =
    leftW > 0 ? [round2(leftX / leftW), 4.0, round2(leftZ / leftW)] : [-8.5, 4.0, -5.5];
  let rightLight: Vec3 =
    rightW > 0 ? [round2(rightX / rightW), 4.0, round2(rightZ / rightW)] : [8.5, 4.0, -5.5];

  if (dist2D(leftLight[0], leftLight[2], sx, sz) < 0.5) {
    leftLight = [round2(sx - 8.5), 4.0, round2(sz - 5.5)];
  }
  if (
    dist2D(rightLight[0], rightLight[2], sx, sz) < 0.5 ||
    dist2D(rightLight[0], rightLight[2], leftLight[0], leftLight[2]) < 0.5
  ) {
    rightLight = [round2(sx + 8.5), 4.0, round2(sz - 5.5)];
  }

  return [plazaLight, leftLight, rightLight];
}

/**
 * Deterministic default layout used by tests and fallback renders.
 */
export const DEFAULT_VILLAGE_LAYOUT: VillageLayout = generateVillageLayout(20261222);
