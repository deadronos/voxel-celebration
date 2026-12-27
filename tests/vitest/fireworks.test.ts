import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  createParticleRingState,
  deactivateParticleAt,
  getExplosionBrightness,
  MAX_EXPLOSION_BRIGHTNESS,
  MIN_EXPLOSION_BRIGHTNESS,
  spawnExplosionParticles,
  spawnTrailParticle,
  type RandomFn,
} from '@/utils/fireworks';

function makeSequenceRng(values: number[], fallback = 0.5): RandomFn {
  let index = 0;
  return () => {
    if (index < values.length) return values[index++];
    return fallback;
  };
}

describe('createParticleRingState', () => {
  it('allocates typed arrays sized to capacity with all slots initialized dead', () => {
    const state = createParticleRingState(16);

    expect(state.capacity).toBe(16);
    expect(state.cursor).toBe(0);
    expect(state.startPosition).toHaveLength(16 * 3);
    expect(state.velocity).toHaveLength(16 * 3);
    expect(state.color).toHaveLength(16 * 3);
    expect(state.startTime).toBeInstanceOf(Float64Array);
    expect(state.startTime).toHaveLength(16);
    expect(state.duration).toHaveLength(16);
    expect(state.baseScale).toHaveLength(16);
    expect(state.activeIndices).toBeInstanceOf(Int32Array);
    expect(state.activeIndices).toHaveLength(16);
    expect(state.activePos).toBeInstanceOf(Int32Array);
    expect(state.activePos).toHaveLength(16);
    expect(state.activePos.every((p) => p === -1)).toBe(true);
    expect(state.activeCount).toBe(0);
    expect(state.startTime.every((t) => t === -1000)).toBe(true);
  });
});

describe('getExplosionBrightness', () => {
  it('preserves max brightness for low-luminance saturated colors and tempers white', () => {
    const red = getExplosionBrightness(new THREE.Color('#ff0000'));
    const blue = getExplosionBrightness(new THREE.Color('#0000ff'));
    const cyan = getExplosionBrightness(new THREE.Color('#00ffff'));
    const white = getExplosionBrightness(new THREE.Color('#ffffff'));

    expect(red).toBeCloseTo(MAX_EXPLOSION_BRIGHTNESS, 5);
    expect(blue).toBeCloseTo(MAX_EXPLOSION_BRIGHTNESS, 5);
    expect(cyan).toBeGreaterThan(white);
    expect(cyan).toBeLessThan(MAX_EXPLOSION_BRIGHTNESS);
    expect(white).toBeCloseTo(MIN_EXPLOSION_BRIGHTNESS, 5);
  });
});

describe('spawnExplosionParticles', () => {
  it('writes deterministic ring particles when shape roll is in (0.4, 0.7]', () => {
    const state = createParticleRingState(200);
    const pos = new THREE.Vector3(1, 2, 3);
    const rand: RandomFn = () => 0.5;

    // Default count = floor(90 + 0.5 * 50) = 115; shapeRoll = 0.5 -> ring
    const written = spawnExplosionParticles(state, pos, '#ff0000', 4.25, { random: rand });

    expect(written).toBe(115);
    expect(state.cursor).toBe(115);

    // First particle written at slot 1
    expect(state.startPosition[3]).toBeCloseTo(1);
    expect(state.startPosition[4]).toBeCloseTo(2);
    expect(state.startPosition[5]).toBeCloseTo(3);

    // Ring velocity with rand=0.5: speed=9, angle=pi -> (-1, 0, 0) * 9 = (-9, 0, 0)
    expect(state.velocity[3]).toBeCloseTo(-9, 5);
    expect(state.velocity[4]).toBeCloseTo(0, 5);
    expect(state.velocity[5]).toBeCloseTo(0, 5);

    // Linear RGB for #ff0000 is (1, 0, 0) scaled by MAX_EXPLOSION_BRIGHTNESS (4.5)
    expect(state.color[3]).toBeCloseTo(MAX_EXPLOSION_BRIGHTNESS, 5);
    expect(state.color[4]).toBeCloseTo(0, 5);
    expect(state.color[5]).toBeCloseTo(0, 5);

    expect(state.duration[1]).toBeCloseTo(1.75, 5);
    expect(state.baseScale[1]).toBeCloseTo(0.21, 5);
    expect(state.startTime[1]).toBeCloseTo(4.25, 5);
  });

  it('generates sphere velocity distribution when shape roll > 0.7', () => {
    const state = createParticleRingState(32);
    const pos = new THREE.Vector3(0, 5, 0);
    // 1st call: shapeRoll = 0.85 -> sphere; subsequent calls cycle varied angles
    const rand = makeSequenceRng([0.85, 0.5, 0.25, 0.5, 0.5, 0.2, 0.5, 0.5], 0.5);

    const written = spawnExplosionParticles(state, pos, '#00ff00', 1.0, {
      random: rand,
      count: 6,
    });

    expect(written).toBe(6);
    for (let slot = 1; slot <= 6; slot++) {
      const vx = state.velocity[slot * 3];
      const vy = state.velocity[slot * 3 + 1];
      const vz = state.velocity[slot * 3 + 2];
      const speed = Math.hypot(vx, vy, vz);
      // speed in [6, 12] * [0.8, 1.2] => [4.8, 14.4]
      expect(speed).toBeGreaterThanOrEqual(4.8);
      expect(speed).toBeLessThanOrEqual(14.4);
    }
  });

  it('generates burst velocity distribution when shape roll <= 0.4', () => {
    const state = createParticleRingState(16);
    const pos = new THREE.Vector3(0, 0, 0);
    // shapeRoll = 0.2 -> burst; speed unused; vx/vy/vz from rand = 0.75 -> (0.25 * 12) = 3
    const rand = makeSequenceRng([0.2, 0.5, 0.75, 0.25, 1.0, 0.5, 0.5, 0.5], 0.5);

    const written = spawnExplosionParticles(state, pos, '#0000ff', 2.0, {
      random: rand,
      count: 1,
    });

    expect(written).toBe(1);
    expect(state.velocity[3]).toBeCloseTo(3, 5);
    expect(state.velocity[4]).toBeCloseTo(-3, 5);
    expect(state.velocity[5]).toBeCloseTo(6, 5);
  });

  it('wraps around the ring buffer without overflowing capacity', () => {
    const state = createParticleRingState(4);
    state.cursor = 2;
    const pos = new THREE.Vector3(7, 8, 9);

    const written = spawnExplosionParticles(state, pos, '#ffffff', 10.0, {
      random: () => 0.5,
      count: 3,
      shape: 'burst',
    });

    expect(written).toBe(3);
    // Writes slots 3, 0, 1
    expect(state.cursor).toBe(1);
    expect(state.startTime[3]).toBe(10.0);
    expect(state.startTime[0]).toBe(10.0);
    expect(state.startTime[1]).toBe(10.0);
    expect(state.startTime[2]).toBe(-1000);
  });

  it('applies subtle HSL hue shift when color jitter roll exceeds 0.8', () => {
    const state = createParticleRingState(8);
    const pos = new THREE.Vector3();
    // shape='burst', 1 particle: speed=0.5, vx=0.5, vy=0.5, vz=0.5, colorRoll=0.95 -> offsetHSL(0.05, 0, 0)
    const rand = makeSequenceRng([0.5, 0.5, 0.5, 0.5, 0.95, 0.5, 0.5]);

    spawnExplosionParticles(state, pos, '#ff0000', 3.0, {
      random: rand,
      count: 1,
      shape: 'burst',
    });

    const expected = new THREE.Color('#ff0000').offsetHSL(0.05, 0, 0);
    const brightness = getExplosionBrightness(new THREE.Color('#ff0000'));
    expect(state.color[3]).toBeCloseTo(expected.r * brightness, 4);
    expect(state.color[4]).toBeCloseTo(expected.g * brightness, 4);
    expect(state.color[5]).toBeCloseTo(expected.b * brightness, 4);
  });

  it('handles zero capacity and zero count gracefully', () => {
    const empty = createParticleRingState(0);
    expect(spawnExplosionParticles(empty, new THREE.Vector3(), '#ff0000', 1)).toBe(0);

    const state = createParticleRingState(8);
    expect(spawnExplosionParticles(state, new THREE.Vector3(), '#ff0000', 1, { count: 0 })).toBe(0);
    expect(state.cursor).toBe(0);
  });
});

describe('spawnTrailParticle', () => {
  it('writes a single downward-drifting HDR trail particle and advances cursor', () => {
    const state = createParticleRingState(4);
    const pos = new THREE.Vector3(2, 6, -1);

    const slot = spawnTrailParticle(state, pos, '#ff0000', 5.5, { random: () => 0.75 });

    expect(slot).toBe(1);
    expect(state.cursor).toBe(1);
    expect(state.startPosition[3]).toBeCloseTo(2);
    expect(state.startPosition[4]).toBeCloseTo(6);
    expect(state.startPosition[5]).toBeCloseTo(-1);

    expect(state.velocity[3]).toBeCloseTo(0.2, 5);
    expect(state.velocity[4]).toBeCloseTo(-1.5, 5);
    expect(state.velocity[5]).toBeCloseTo(0.2, 5);

    expect(state.color[3]).toBeCloseTo(2.2, 5);
    expect(state.color[4]).toBeCloseTo(0, 5);
    expect(state.color[5]).toBeCloseTo(0, 5);

    expect(state.duration[1]).toBeCloseTo(0.7, 5);
    expect(state.baseScale[1]).toBeCloseTo(0.105, 5);
    expect(state.startTime[1]).toBeCloseTo(5.5, 5);
  });

  it('wraps around the ring buffer and returns -1 for zero capacity', () => {
    const state = createParticleRingState(2);
    state.cursor = 1;

    const slot = spawnTrailParticle(state, new THREE.Vector3(), '#00ff00', 2.0, {
      random: () => 0.5,
    });
    expect(slot).toBe(0);
    expect(state.cursor).toBe(0);
    expect(state.startTime[0]).toBe(2.0);

    const empty = createParticleRingState(0);
    expect(spawnTrailParticle(empty, new THREE.Vector3(), '#00ff00', 2.0)).toBe(-1);
  });
});

describe('active index tracking and deactivateParticleAt', () => {
  it('deduplicates active slots when the ring buffer overwrites live particles', () => {
    const state = createParticleRingState(4);
    const pos = new THREE.Vector3(0, 0, 0);

    spawnExplosionParticles(state, pos, '#ff0000', 1.0, {
      random: () => 0.5,
      count: 10,
      shape: 'burst',
    });

    expect(state.activeCount).toBe(4);
    const uniqueSlots = new Set(Array.from(state.activeIndices.slice(0, state.activeCount)));
    expect(uniqueSlots.size).toBe(4);
    for (let slot = 0; slot < 4; slot++) {
      expect(state.activePos[slot]).toBeGreaterThanOrEqual(0);
      expect(state.activePos[slot]).toBeLessThan(4);
      expect(state.activeIndices[state.activePos[slot]]).toBe(slot);
    }
  });

  it('swap-removes middle and last active slots and ignores out-of-bounds indices', () => {
    const state = createParticleRingState(4);
    const pos = new THREE.Vector3();

    // Slots activated in order: 1, 2, 3
    const s0 = spawnTrailParticle(state, pos, '#ff0000', 1.0, { random: () => 0.5 });
    const s1 = spawnTrailParticle(state, pos, '#00ff00', 1.0, { random: () => 0.5 });
    const s2 = spawnTrailParticle(state, pos, '#0000ff', 1.0, { random: () => 0.5 });
    expect([s0, s1, s2]).toEqual([1, 2, 3]);
    expect(state.activeCount).toBe(3);

    // Out-of-bounds calls are no-ops
    deactivateParticleAt(state, -1);
    deactivateParticleAt(state, 3);
    expect(state.activeCount).toBe(3);

    // Remove middle index (1 -> slot 2); last slot (3) swaps into index 1
    deactivateParticleAt(state, 1);
    expect(state.activeCount).toBe(2);
    expect(state.activeIndices[0]).toBe(1);
    expect(state.activeIndices[1]).toBe(3);
    expect(state.activePos[1]).toBe(0);
    expect(state.activePos[3]).toBe(1);
    expect(state.activePos[2]).toBe(-1);
    expect(state.startTime[2]).toBe(-1000);

    // Remove last index (1 -> slot 3)
    deactivateParticleAt(state, 1);
    expect(state.activeCount).toBe(1);
    expect(state.activeIndices[0]).toBe(1);
    expect(state.activePos[1]).toBe(0);
    expect(state.activePos[3]).toBe(-1);
    expect(state.startTime[3]).toBe(-1000);
  });
});
