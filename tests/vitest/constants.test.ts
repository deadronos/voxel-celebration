import { describe, expect, it } from 'vitest';
import {
  COLORS,
  HOUSE_CONFIG,
  LAKE_CENTER_X,
  LAKE_CENTER_Z,
  LAKE_RADIUS_X,
  LAKE_RADIUS_Z,
  LAKE_SURFACE_Y,
  VOXEL_SIZE,
} from '@/constants';

describe('constants', () => {
  it('exposes a fireworks palette', () => {
    expect(Array.isArray(COLORS.fireworks)).toBe(true);
    expect(COLORS.fireworks.length).toBeGreaterThan(0);
    expect(COLORS.fireworks).toContain('#ff0000');
  });

  it('exposes festive and mega firework palettes', () => {
    expect(COLORS.fireworksFestive.length).toBeGreaterThan(0);
    expect(COLORS.fireworksFestive).toContain('#ff0044');
    expect(COLORS.megaFireworks.length).toBeGreaterThan(0);
    for (const pair of COLORS.megaFireworks) {
      expect(pair).toHaveLength(2);
      expect(pair[0]).toMatch(/^#[0-9a-f]{6}$/i);
      expect(pair[1]).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it('exposes a warm lantern palette', () => {
    expect(Array.isArray(COLORS.lanternPalette)).toBe(true);
    expect(COLORS.lanternPalette.length).toBeGreaterThanOrEqual(4);
  });

  it('exposes lake geometry constants', () => {
    expect(LAKE_CENTER_X).toBe(0);
    expect(LAKE_CENTER_Z).toBe(16.5);
    expect(LAKE_RADIUS_X).toBe(9.2);
    expect(LAKE_RADIUS_Z).toBe(4.9);
    expect(LAKE_SURFACE_Y).toBe(-0.32);
  });

  it('exposes house config and voxel size', () => {
    expect(HOUSE_CONFIG.width).toBeGreaterThan(0);
    expect(HOUSE_CONFIG.height).toBeGreaterThan(0);
    expect(HOUSE_CONFIG.depth).toBeGreaterThan(0);
    expect(VOXEL_SIZE).toBeGreaterThan(0);
  });
});
