import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  applyCoolingColor,
  computeParticleDisplacement,
  createParticleRingState,
  deactivateParticleAt,
  FIREWORKS_GRAVITY,
  getExplosionBrightness,
  integrateDragFactor,
  MAX_EXPLOSION_BRIGHTNESS,
  MIN_EXPLOSION_BRIGHTNESS,
  pickShellShape,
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
    expect(state.drag).toBeInstanceOf(Float32Array);
    expect(state.drag).toHaveLength(16);
    expect(state.gravityScale).toBeInstanceOf(Float32Array);
    expect(state.gravityScale).toHaveLength(16);
    expect(state.twinkle).toBeInstanceOf(Float32Array);
    expect(state.twinkle).toHaveLength(16);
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

describe('aerodynamic drag physics', () => {
  it('integrateDragFactor matches ballistic limit at zero/negative drag and exponential decay for positive drag', () => {
    expect(integrateDragFactor(1.5, 0)).toBeCloseTo(1.5, 6);
    expect(integrateDragFactor(1.5, -2.0)).toBeCloseTo(1.5, 6);
    expect(integrateDragFactor(1.5, 1e-5)).toBeCloseTo(1.5, 6);
    expect(integrateDragFactor(1.0, 2.0)).toBeCloseTo((1 - Math.exp(-2)) / 2, 6);
    expect(integrateDragFactor(0, 2.0)).toBe(0);
  });

  it('computeParticleDisplacement reduces to exact ballistic motion at zero drag and decelerates with drag', () => {
    const out = new THREE.Vector3();

    computeParticleDisplacement(10, 5, -4, 1.0, 0, 1.0, out);
    expect(out.x).toBeCloseTo(10, 6);
    expect(out.y).toBeCloseTo(5 - 0.5 * FIREWORKS_GRAVITY, 6);
    expect(out.z).toBeCloseTo(-4, 6);

    const dragged = new THREE.Vector3();
    computeParticleDisplacement(10, 5, -4, 1.0, 1.5, 0.5, dragged);
    const d = (1 - Math.exp(-1.5)) / 1.5;
    const gTerm = (1.0 - d) / 1.5;
    expect(dragged.x).toBeCloseTo(10 * d, 6);
    expect(dragged.y).toBeCloseTo(5 * d - FIREWORKS_GRAVITY * 0.5 * gTerm, 6);
    expect(dragged.z).toBeCloseTo(-4 * d, 6);
    // Horizontal travel is strictly shorter under aerodynamic drag
    expect(dragged.x).toBeLessThan(out.x);
  });
});

describe('applyCoolingColor', () => {
  it('applies hot ignition flash, holds saturated peak hue, cools blue->green->red to exact zero', () => {
    const out = new THREE.Color();

    // Ignition flash at progress = 0 lifts peak > base and adds white-core G/B
    applyCoolingColor(4.0, 0.5, 0.5, 0, 0, 1, 0, out);
    expect(out.r).toBeGreaterThan(4.0);
    expect(out.g).toBeGreaterThan(0.5);
    expect(out.b).toBeGreaterThan(0.5);

    // Peak hue window holds exact stored HDR color
    applyCoolingColor(4.0, 2.0, 1.0, 0.3, 0.5, 1, 0, out);
    expect(out.r).toBeCloseTo(4.0, 5);
    expect(out.g).toBeCloseTo(2.0, 5);
    expect(out.b).toBeCloseTo(1.0, 5);

    // Cooling window fades blue fastest, then green, letting red linger as warm ember
    applyCoolingColor(4.0, 4.0, 4.0, 0.8, 1.2, 1, 0, out);
    expect(out.r).toBeGreaterThan(out.g);
    expect(out.g).toBeGreaterThan(out.b);
    expect(out.b).toBeGreaterThan(0);

    // Exact zero at progress >= 1
    applyCoolingColor(4.0, 4.0, 4.0, 1.0, 2.0, 1, 1.0, out);
    expect(out.r).toBe(0);
    expect(out.g).toBe(0);
    expect(out.b).toBe(0);
  });

  it('applies deterministic shimmer when twinkle > 0', () => {
    const a = new THREE.Color();
    const b = new THREE.Color();

    applyCoolingColor(3.0, 3.0, 3.0, 0.5, 0.4, 2, 1.0, a);
    applyCoolingColor(3.0, 3.0, 3.0, 0.5, 0.4 + Math.PI / 28, 2, 1.0, b);
    expect(a.r).not.toBeCloseTo(b.r, 3);
  });

  it('clamps out-of-range twinkle, negative RGB, and NaN progress without producing negative or NaN values', () => {
    const out = new THREE.Color();

    // High twinkle that would drive raw mod < 0 must clamp to >= 0
    applyCoolingColor(3.0, 2.0, 1.0, 0.5, (Math.PI * 1.5) / 28 - (2 * 1.73) / 28, 2, 3.0, out);
    expect(out.r).toBeGreaterThanOrEqual(0);
    expect(out.g).toBeGreaterThanOrEqual(0);
    expect(out.b).toBeGreaterThanOrEqual(0);
    expect(Number.isFinite(out.r) && Number.isFinite(out.g) && Number.isFinite(out.b)).toBe(true);

    // Negative base RGB clamps to 0
    applyCoolingColor(-2.0, -0.5, 1.0, 0.3, 0.4, 0, 0, out);
    expect(out.r).toBe(0);
    expect(out.g).toBe(0);
    expect(out.b).toBeCloseTo(1.0, 5);

    // NaN progress yields exact zero
    applyCoolingColor(3.0, 3.0, 3.0, Number.NaN, 0.5, 0, 0, out);
    expect(out.r).toBe(0);
    expect(out.g).toBe(0);
    expect(out.b).toBe(0);
  });
});

describe('pickShellShape and festive shell types', () => {
  it('selects weighted shapes for standard and mega tiers', () => {
    expect(pickShellShape(() => 0.1)).toBe('peony');
    expect(pickShellShape(() => 0.4)).toBe('ring');
    expect(pickShellShape(() => 0.6)).toBe('willow');
    expect(pickShellShape(() => 0.8)).toBe('double-ring');
    expect(pickShellShape(() => 0.9)).toBe('strobe');

    expect(pickShellShape(() => 0.1, 'mega')).toBe('double-ring');
    expect(pickShellShape(() => 0.5, 'mega')).toBe('willow');
    expect(pickShellShape(() => 0.75, 'mega')).toBe('strobe');
    expect(pickShellShape(() => 0.95, 'mega')).toBe('peony');
  });

  it('spawns peony, willow, double-ring, strobe, and mega particle counts with expected physics params', () => {
    const state = createParticleRingState(1000);
    const origin = new THREE.Vector3(0, 10, 0);

    spawnExplosionParticles(state, origin, '#ff3366', 1.0, {
      shape: 'peony',
      count: 10,
      random: () => 0.5,
    });
    expect(state.drag[1]).toBeCloseTo(1.65, 5);
    expect(state.gravityScale[1]).toBeCloseTo(0.75, 5);
    expect(state.twinkle[1]).toBe(0);

    spawnExplosionParticles(state, origin, '#ffaa00', 1.0, {
      shape: 'willow',
      count: 10,
      random: () => 0.5,
    });
    const willowSlot = 11;
    expect(state.drag[willowSlot]).toBeCloseTo(0.95, 5);
    expect(state.gravityScale[willowSlot]).toBeCloseTo(0.42, 5);
    expect(state.twinkle[willowSlot]).toBeCloseTo(0.25, 5);
    expect(state.duration[willowSlot]).toBeGreaterThanOrEqual(2.1);
    expect(state.duration[willowSlot]).toBeLessThanOrEqual(2.75);

    spawnExplosionParticles(state, origin, '#ff0000', 1.0, {
      shape: 'double-ring',
      secondaryColor: '#00ffff',
      count: 10,
      random: () => 0.5,
    });
    // Outer ring (6 slots: 21..26) vs inner ring (4 slots: 27..30)
    const outerSpeed = Math.hypot(
      state.velocity[21 * 3],
      state.velocity[21 * 3 + 1],
      state.velocity[21 * 3 + 2]
    );
    const innerSpeed = Math.hypot(
      state.velocity[27 * 3],
      state.velocity[27 * 3 + 1],
      state.velocity[27 * 3 + 2]
    );
    expect(outerSpeed).toBeGreaterThan(innerSpeed);
    expect(state.color[21 * 3]).toBeGreaterThan(state.color[21 * 3 + 2]); // red outer
    expect(state.color[27 * 3 + 2]).toBeGreaterThan(state.color[27 * 3]); // cyan inner

    spawnExplosionParticles(state, origin, '#ffffff', 1.0, {
      shape: 'strobe',
      count: 10,
      random: () => 0.5,
    });
    const strobeSlot = 31;
    expect(state.drag[strobeSlot]).toBeCloseTo(2.0, 5);
    expect(state.gravityScale[strobeSlot]).toBeCloseTo(0.5, 5);
    expect(state.twinkle[strobeSlot]).toBe(1.0);
    expect(state.duration[strobeSlot]).toBeGreaterThanOrEqual(1.8);
    expect(state.duration[strobeSlot]).toBeLessThanOrEqual(2.35);

    // Mega default count is in [200, 269]
    const megaWritten = spawnExplosionParticles(state, origin, '#ff00ff', 2.0, {
      tier: 'mega',
      shape: 'willow',
      random: () => 0.5,
    });
    expect(megaWritten).toBe(235);
    expect(state.duration[state.cursor]).toBeGreaterThanOrEqual(2.5);
    expect(state.duration[state.cursor]).toBeLessThanOrEqual(3.2);

    // Mega trail particles are larger, brighter, and carry drag/gravity defaults
    const trailSlot = spawnTrailParticle(state, origin, '#ff0000', 3.0, {
      isMega: true,
      random: () => 0.5,
    });
    expect(state.drag[trailSlot]).toBeCloseTo(1.2, 5);
    expect(state.gravityScale[trailSlot]).toBeCloseTo(1.0, 5);
    expect(state.twinkle[trailSlot]).toBe(0);
    expect(state.color[trailSlot * 3]).toBeCloseTo(2.2 * 1.4, 5);
    expect(state.baseScale[trailSlot]).toBeCloseTo(0.13, 5);
  });
});
