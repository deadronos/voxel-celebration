import * as THREE from 'three';

export type RandomFn = () => number;
export type ExplosionShape = 'burst' | 'sphere' | 'ring';

export const MAX_EXPLOSION_BRIGHTNESS = 4.5;
export const MIN_EXPLOSION_BRIGHTNESS = 2.6;

const TRAIL_BRIGHTNESS = 2.2;
const TWO_PI = Math.PI * 2;

const tempBaseColor = new THREE.Color();
const tempInstColor = new THREE.Color();

export type ParticleRingState = {
  capacity: number;
  cursor: number;
  startPosition: Float32Array;
  velocity: Float32Array;
  color: Float32Array;
  startTime: Float64Array;
  duration: Float32Array;
  baseScale: Float32Array;
  activeIndices: Int32Array;
  activePos: Int32Array;
  activeCount: number;
};

export interface SpawnExplosionOptions {
  random?: RandomFn;
  count?: number;
  shape?: ExplosionShape;
}

export interface SpawnTrailOptions {
  random?: RandomFn;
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
  const count =
    typeof opts?.count === 'number'
      ? Math.max(0, Math.floor(opts.count))
      : Math.floor(90 + rand() * 50);
  if (count === 0) return 0;

  const baseColor = tempBaseColor.set(color);
  const brightness = getExplosionBrightness(baseColor);

  let shape: ExplosionShape;
  if (opts?.shape) {
    shape = opts.shape;
  } else {
    const shapeRoll = rand();
    if (shapeRoll > 0.7) shape = 'sphere';
    else if (shapeRoll > 0.4) shape = 'ring';
    else shape = 'burst';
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
    const speed = 6 + rand() * 6;

    if (shape === 'sphere') {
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
    } else if (shape === 'ring') {
      const angle = rand() * TWO_PI;
      vx = Math.cos(angle);
      vy = (rand() - 0.5) * 0.2;
      vz = Math.sin(angle);
      const s = speed * (0.9 + rand() * 0.2);
      vx *= s;
      vy *= s;
      vz *= s;
    } else {
      vx = (rand() - 0.5) * 12;
      vy = (rand() - 0.5) * 12;
      vz = (rand() - 0.5) * 12;
    }

    state.velocity[o3] = vx;
    state.velocity[o3 + 1] = vy;
    state.velocity[o3 + 2] = vz;

    tempInstColor.copy(baseColor);
    if (rand() > 0.8) tempInstColor.offsetHSL(0.05, 0, 0);
    state.color[o3] = tempInstColor.r * brightness;
    state.color[o3 + 1] = tempInstColor.g * brightness;
    state.color[o3 + 2] = tempInstColor.b * brightness;

    state.duration[cursor] = 1.5 + rand() * 0.5;
    state.baseScale[cursor] = 0.14 + rand() * 0.14;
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
  const baseColor = tempBaseColor.set(color);

  const cursor = (state.cursor + 1) % capacity;
  const o3 = cursor * 3;

  state.startPosition[o3] = position.x;
  state.startPosition[o3 + 1] = position.y;
  state.startPosition[o3 + 2] = position.z;
  state.velocity[o3] = (rand() - 0.5) * 0.8;
  state.velocity[o3 + 1] = -1.5;
  state.velocity[o3 + 2] = (rand() - 0.5) * 0.8;
  state.color[o3] = baseColor.r * TRAIL_BRIGHTNESS;
  state.color[o3 + 1] = baseColor.g * TRAIL_BRIGHTNESS;
  state.color[o3 + 2] = baseColor.b * TRAIL_BRIGHTNESS;
  state.duration[cursor] = 0.4 + rand() * 0.4;
  state.baseScale[cursor] = 0.06 + rand() * 0.06;
  state.startTime[cursor] = spawnTime;
  activateParticleSlot(state, cursor);

  state.cursor = cursor;
  return cursor;
}
