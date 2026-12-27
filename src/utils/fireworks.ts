import * as THREE from 'three';
import type { ExplosionShape, RocketTier } from '@/types';

export type { ExplosionShape, RocketTier } from '@/types';

export type RandomFn = () => number;

export const FIREWORKS_GRAVITY = 9.8 * 0.8;
export const MAX_EXPLOSION_BRIGHTNESS = 4.5;
export const MIN_EXPLOSION_BRIGHTNESS = 2.6;

const TRAIL_BRIGHTNESS = 2.2;
const MEGA_TRAIL_BRIGHTNESS = TRAIL_BRIGHTNESS * 1.4;
const TWO_PI = Math.PI * 2;
const DRAG_EPSILON = 1e-4;

const tempBaseColor = new THREE.Color();
const tempSecondaryColor = new THREE.Color();
const tempInstColor = new THREE.Color();
const tempWillowTint = new THREE.Color('#ffbe55');
const tempSparkleTint = new THREE.Color('#fff6e0');
const tempRingRight = new THREE.Vector3();
const tempRingUp = new THREE.Vector3();
const tempRingForward = new THREE.Vector3();
const tempEuler = new THREE.Euler();

export type ParticleRingState = {
  capacity: number;
  cursor: number;
  startPosition: Float32Array;
  velocity: Float32Array;
  color: Float32Array;
  startTime: Float64Array;
  duration: Float32Array;
  baseScale: Float32Array;
  drag: Float32Array;
  gravityScale: Float32Array;
  twinkle: Float32Array;
  activeIndices: Int32Array;
  activePos: Int32Array;
  activeCount: number;
};

export interface SpawnExplosionOptions {
  random?: RandomFn;
  count?: number;
  shape?: ExplosionShape;
  secondaryColor?: string;
  tier?: RocketTier;
}

export interface SpawnTrailOptions {
  random?: RandomFn;
  isMega?: boolean;
}

export function createParticleRingState(capacity: number): ParticleRingState {
  const startTime = new Float64Array(capacity);
  startTime.fill(-1000);
  const activeIndices = new Int32Array(capacity);
  const activePos = new Int32Array(capacity);
  activePos.fill(-1);
  return {
    capacity,
    cursor: 0,
    startPosition: new Float32Array(capacity * 3),
    velocity: new Float32Array(capacity * 3),
    color: new Float32Array(capacity * 3),
    startTime,
    duration: new Float32Array(capacity),
    baseScale: new Float32Array(capacity),
    drag: new Float32Array(capacity),
    gravityScale: new Float32Array(capacity),
    twinkle: new Float32Array(capacity),
    activeIndices,
    activePos,
    activeCount: 0,
  };
}

function activateParticleSlot(state: ParticleRingState, slot: number): void {
  if (state.activePos[slot] !== -1) return;
  const pos = state.activeCount++;
  state.activeIndices[pos] = slot;
  state.activePos[slot] = pos;
}

export function deactivateParticleAt(state: ParticleRingState, activeIdx: number): void {
  if (activeIdx < 0 || activeIdx >= state.activeCount) return;
  const lastIdx = state.activeCount - 1;
  const removedSlot = state.activeIndices[activeIdx];
  if (activeIdx !== lastIdx) {
    const movedSlot = state.activeIndices[lastIdx];
    state.activeIndices[activeIdx] = movedSlot;
    state.activePos[movedSlot] = activeIdx;
  }
  state.activePos[removedSlot] = -1;
  state.startTime[removedSlot] = -1000;
  state.activeCount = lastIdx;
}

/**
 * Closed-form displacement multiplier for linear aerodynamic drag:
 * integral from 0 to age of exp(-drag * s) ds.
 */
export function integrateDragFactor(age: number, drag: number): number {
  return drag <= DRAG_EPSILON ? age : (1 - Math.exp(-drag * age)) / drag;
}

/**
 * Computes closed-form particle displacement under linear aerodynamic drag
 * and scaled constant gravity with zero heap allocations.
 */
export function computeParticleDisplacement(
  vx: number,
  vy: number,
  vz: number,
  age: number,
  drag: number,
  gravityScale: number,
  out: THREE.Vector3
): THREE.Vector3 {
  const d = integrateDragFactor(age, drag);
  const gTerm = drag <= DRAG_EPSILON ? 0.5 * age * age : (age - d) / drag;
  return out.set(vx * d, vy * d - FIREWORKS_GRAVITY * gravityScale * gTerm, vz * d);
}

/**
 * Applies ignition white-core flash, peak HDR hue retention, thermal ember
 * cooling fade (blue -> green -> red), and optional deterministic strobe shimmer.
 */
export function applyCoolingColor(
  baseR: number,
  baseG: number,
  baseB: number,
  progress: number,
  age: number,
  slot: number,
  twinkle: number,
  outColor: THREE.Color
): THREE.Color {
  if (!Number.isFinite(progress) || progress >= 1) {
    return outColor.setRGB(0, 0, 0, THREE.LinearSRGBColorSpace);
  }

  let r = baseR;
  let g = baseG;
  let b = baseB;

  if (progress < 0.12) {
    const flash = 1 - Math.max(progress, 0) / 0.12;
    const boost = 1 + 0.3 * flash;
    const peak = Math.max(baseR, baseG, baseB);
    r = baseR * boost + peak * 0.12 * flash;
    g = baseG * boost + peak * 0.18 * flash;
    b = baseB * boost + peak * 0.22 * flash;
  } else if (progress >= 0.55) {
    const t = Math.min(Math.max((progress - 0.55) / 0.45, 0), 1);
    const rem = 1 - t;
    r = baseR * Math.pow(rem, 1.6);
    g = baseG * Math.pow(rem, 2.0);
    b = baseB * Math.pow(rem, 2.5);
  }

  if (twinkle > 0) {
    const phase = Math.sin(age * 28 + slot * 1.73);
    let mod: number;
    if (progress > 0.3) {
      mod = 1 - twinkle * 0.65 + (phase * 0.5 + 0.5) * twinkle * 1.05;
    } else {
      mod = 1 + phase * twinkle * 0.35;
    }
    const safeMod = Number.isFinite(mod) && mod > 0 ? mod : 0;
    r *= safeMod;
    g *= safeMod;
    b *= safeMod;
  }

  r = Number.isFinite(r) && r > 0 ? r : 0;
  g = Number.isFinite(g) && g > 0 ? g : 0;
  b = Number.isFinite(b) && b > 0 ? b : 0;

  return outColor.setRGB(r, g, b, THREE.LinearSRGBColorSpace);
}

/**
 * Selects a festive New Year's shell shape weighted by rocket tier.
 */
export function pickShellShape(random: RandomFn, tier?: RocketTier): ExplosionShape {
  const roll = random();
  if (tier === 'mega') {
    if (roll < 0.35) return 'double-ring';
    if (roll < 0.65) return 'willow';
    if (roll < 0.85) return 'strobe';
    return 'peony';
  }
  if (roll < 0.35) return 'peony';
  if (roll < 0.55) return 'ring';
  if (roll < 0.75) return 'willow';
  if (roll < 0.85) return 'double-ring';
  return 'strobe';
}

/**
 * Scales HDR explosion brightness by relative luminance so vibrant saturated
 * bursts keep strong bloom pop while high-luminance / white bursts stay crisp
 * without blowing out into a washed-out blob over the greeting overlay.
 */
export function getExplosionBrightness(color: THREE.Color): number {
  const luminance = 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;
  const t = THREE.MathUtils.clamp((luminance - 0.55) / 0.45, 0, 1);
  return THREE.MathUtils.lerp(MAX_EXPLOSION_BRIGHTNESS, MIN_EXPLOSION_BRIGHTNESS, t * t);
}

export function spawnExplosionParticles(
  state: ParticleRingState,
  position: THREE.Vector3,
  color: string,
  spawnTime: number,
  opts?: SpawnExplosionOptions
): number {
  const { capacity } = state;
  if (capacity <= 0) return 0;

  const rand: RandomFn = opts?.random ?? Math.random;
  const isMega = opts?.tier === 'mega';
  const count =
    typeof opts?.count === 'number'
      ? Math.max(0, Math.floor(opts.count))
      : isMega
        ? Math.floor(200 + rand() * 70)
        : Math.floor(90 + rand() * 50);
  if (count === 0) return 0;

  const baseColor = tempBaseColor.set(color);
  const brightness = getExplosionBrightness(baseColor);

  const secondaryColor = tempSecondaryColor.set(opts?.secondaryColor ?? '#ffd166');
  const secondaryBrightness = getExplosionBrightness(secondaryColor);

  let shape: ExplosionShape;
  if (opts?.shape) {
    shape = opts.shape;
  } else {
    const shapeRoll = rand();
    if (shapeRoll > 0.7) shape = 'sphere';
    else if (shapeRoll > 0.4) shape = 'ring';
    else shape = 'burst';
  }

  // Precompute a tilted 3D orthonormal basis once for double-ring shells (zero alloc)
  let outerCount = count;
  if (shape === 'double-ring') {
    outerCount = Math.round(count * 0.6);
    tempEuler.set((rand() - 0.5) * 1.1, rand() * TWO_PI, (rand() - 0.5) * 1.1);
    tempRingRight.set(1, 0, 0).applyEuler(tempEuler);
    tempRingUp.set(0, 1, 0).applyEuler(tempEuler);
    tempRingForward.set(0, 0, 1).applyEuler(tempEuler);
  }

  let cursor = state.cursor;
  const px = position.x;
  const py = position.y;
  const pz = position.z;

  for (let i = 0; i < count; i++) {
    cursor = (cursor + 1) % capacity;
    const o3 = cursor * 3;

    state.startPosition[o3] = px;
    state.startPosition[o3 + 1] = py;
    state.startPosition[o3 + 2] = pz;

    let vx = 0;
    let vy = 0;
    let vz = 0;
    let drag = 1.6;
    let gravityScale = 1.0;
    let twinkle = 0;
    let duration = 0;
    let baseScale = 0;
    let isLegacyShape = false;
    let activeBaseColor = baseColor;
    let activeBrightness = brightness;

    if (shape === 'sphere') {
      const speed = 6 + rand() * 6;
      const theta = rand() * TWO_PI;
      const phi = Math.acos(2 * rand() - 1);
      const sinPhi = Math.sin(phi);
      vx = sinPhi * Math.cos(theta);
      vy = sinPhi * Math.sin(theta);
      vz = Math.cos(phi);
      const s = speed * (0.8 + rand() * 0.4);
      vx *= s;
      vy *= s;
      vz *= s;
      isLegacyShape = true;
    } else if (shape === 'ring') {
      const speed = 6 + rand() * 6;
      const angle = rand() * TWO_PI;
      vx = Math.cos(angle);
      vy = (rand() - 0.5) * 0.2;
      vz = Math.sin(angle);
      const s = speed * (0.9 + rand() * 0.2);
      vx *= s;
      vy *= s;
      vz *= s;
      isLegacyShape = true;
    } else if (shape === 'peony') {
      const theta = rand() * TWO_PI;
      const phi = Math.acos(2 * rand() - 1);
      const sinPhi = Math.sin(phi);
      const s = (isMega ? 10.5 : 8.2) + rand() * 3.8;
      vx = sinPhi * Math.cos(theta) * s;
      vy = sinPhi * Math.sin(theta) * s;
      vz = Math.cos(phi) * s;
      drag = 1.65;
      gravityScale = 0.75;
      twinkle = 0;
      duration = (isMega ? 1.85 : 1.55) + rand() * 0.45;
      baseScale = (isMega ? 0.18 : 0.15) + rand() * 0.13;
    } else if (shape === 'willow') {
      const theta = rand() * TWO_PI;
      const phi = Math.acos(2 * rand() - 1);
      const sinPhi = Math.sin(phi);
      const s = (isMega ? 8.5 : 6.8) + rand() * 3.5;
      vx = sinPhi * Math.cos(theta) * s;
      vy = sinPhi * Math.sin(theta) * s;
      vz = Math.cos(phi) * s;
      drag = 0.95;
      gravityScale = 0.42;
      twinkle = 0.25;
      duration = (isMega ? 2.5 : 2.1) + rand() * (isMega ? 0.7 : 0.65);
      baseScale = (isMega ? 0.16 : 0.13) + rand() * 0.11;
    } else if (shape === 'double-ring') {
      const isOuter = i < outerCount;
      const ringCount = isOuter ? outerCount : count - outerCount;
      const ringIdx = isOuter ? i : i - outerCount;
      const angle = (ringIdx / Math.max(ringCount, 1)) * TWO_PI + (rand() - 0.5) * 0.12;
      const ca = Math.cos(angle);
      const sa = Math.sin(angle);
      const jitter = (rand() - 0.5) * 0.14;
      const s = isOuter
        ? (isMega ? 11.5 : 9.2) + rand() * 1.4
        : (isMega ? 6.2 : 5.0) + rand() * 1.0;

      vx = (tempRingRight.x * ca + tempRingForward.x * sa + tempRingUp.x * jitter) * s;
      vy = (tempRingRight.y * ca + tempRingForward.y * sa + tempRingUp.y * jitter) * s;
      vz = (tempRingRight.z * ca + tempRingForward.z * sa + tempRingUp.z * jitter) * s;

      if (!isOuter) {
        activeBaseColor = secondaryColor;
        activeBrightness = secondaryBrightness;
      }

      drag = 1.55;
      gravityScale = 0.6;
      twinkle = 0.15;
      duration = (isMega ? 1.95 : 1.65) + rand() * 0.45;
      baseScale = (isOuter ? 0.16 : 0.14) + (isMega ? 0.03 : 0) + rand() * 0.1;
    } else if (shape === 'strobe') {
      const theta = rand() * TWO_PI;
      const phi = Math.acos(2 * rand() - 1);
      const sinPhi = Math.sin(phi);
      const s = (isMega ? 11.0 : 8.8) + rand() * 4.2;
      vx = sinPhi * Math.cos(theta) * s;
      vy = sinPhi * Math.sin(theta) * s;
      vz = Math.cos(phi) * s;
      drag = 2.0;
      gravityScale = 0.5;
      twinkle = 1.0;
      duration = 1.8 + rand() * 0.55;
      baseScale = (isMega ? 0.17 : 0.14) + rand() * 0.12;
    } else {
      // Preserve exact legacy 'burst' RNG call count: speed roll first, then vx/vy/vz
      void (6 + rand() * 6);
      vx = (rand() - 0.5) * 12;
      vy = (rand() - 0.5) * 12;
      vz = (rand() - 0.5) * 12;
      isLegacyShape = true;
    }

    state.velocity[o3] = vx;
    state.velocity[o3 + 1] = vy;
    state.velocity[o3 + 2] = vz;

    tempInstColor.copy(activeBaseColor);
    if (shape === 'willow') {
      tempInstColor.lerp(tempWillowTint, 0.45);
    } else if (shape === 'strobe' && rand() > 0.72) {
      tempInstColor.lerp(tempSparkleTint, 0.55);
    } else if (rand() > 0.8) {
      tempInstColor.offsetHSL(0.05, 0, 0);
    }

    state.color[o3] = tempInstColor.r * activeBrightness;
    state.color[o3 + 1] = tempInstColor.g * activeBrightness;
    state.color[o3 + 2] = tempInstColor.b * activeBrightness;

    if (isLegacyShape) {
      duration = 1.5 + rand() * 0.5;
      baseScale = 0.14 + rand() * 0.14;
    }

    state.duration[cursor] = duration;
    state.baseScale[cursor] = baseScale;
    state.drag[cursor] = drag;
    state.gravityScale[cursor] = gravityScale;
    state.twinkle[cursor] = twinkle;
    state.startTime[cursor] = spawnTime;
    activateParticleSlot(state, cursor);
  }

  state.cursor = cursor;
  return count;
}

export function spawnTrailParticle(
  state: ParticleRingState,
  position: THREE.Vector3,
  color: string,
  spawnTime: number,
  opts?: SpawnTrailOptions
): number {
  const { capacity } = state;
  if (capacity <= 0) return -1;

  const rand: RandomFn = opts?.random ?? Math.random;
  const isMega = opts?.isMega === true;
  const baseColor = tempBaseColor.set(color);
  const brightness = isMega ? MEGA_TRAIL_BRIGHTNESS : TRAIL_BRIGHTNESS;

  const cursor = (state.cursor + 1) % capacity;
  const o3 = cursor * 3;

  state.startPosition[o3] = position.x;
  state.startPosition[o3 + 1] = position.y;
  state.startPosition[o3 + 2] = position.z;
  state.velocity[o3] = (rand() - 0.5) * 0.8;
  state.velocity[o3 + 1] = -1.5;
  state.velocity[o3 + 2] = (rand() - 0.5) * 0.8;
  state.color[o3] = baseColor.r * brightness;
  state.color[o3 + 1] = baseColor.g * brightness;
  state.color[o3 + 2] = baseColor.b * brightness;
  state.duration[cursor] = 0.4 + rand() * 0.4;
  state.baseScale[cursor] = isMega ? 0.09 + rand() * 0.08 : 0.06 + rand() * 0.06;
  state.drag[cursor] = 1.2;
  state.gravityScale[cursor] = 1.0;
  state.twinkle[cursor] = 0;
  state.startTime[cursor] = spawnTime;
  activateParticleSlot(state, cursor);

  state.cursor = cursor;
  return cursor;
}
