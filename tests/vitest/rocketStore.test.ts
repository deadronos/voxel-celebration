import { beforeEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { rocketStore } from '@/utils/rocketStore';

describe('rocketStore', () => {
  beforeEach(() => {
    rocketStore.clear();
  });

  it('generates non-empty unique IDs for each added rocket', () => {
    for (let i = 0; i < 20; i++) {
      rocketStore.addRocket(new THREE.Vector3(i, 0, 0), '#ffffff');
    }

    const rockets = rocketStore.getRockets();
    expect(rockets).toHaveLength(20);
    const ids = rockets.map((r) => r.id);
    for (const id of ids) {
      expect(id.length).toBeGreaterThan(0);
      expect(id.length).toBeLessThanOrEqual(9);
      expect(id).toMatch(/^[a-z0-9]+$/);
    }
    expect(new Set(ids).size).toBe(20);
  });
});
