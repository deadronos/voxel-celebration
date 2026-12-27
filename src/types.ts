import * as THREE from 'three';

export type ExplosionShape =
  'burst' | 'sphere' | 'ring' | 'peony' | 'willow' | 'double-ring' | 'strobe';

export type RocketTier = 'standard' | 'mega';

export interface Position {
  x: number;
  y: number;
  z: number;
}

export interface RocketData {
  id: string;
  position: THREE.Vector3;
  color: string;
  targetHeight: number;
  tier?: RocketTier;
  shape?: ExplosionShape;
  secondaryColor?: string;
  driftX?: number;
  driftZ?: number;
}

export interface ExplosionEvent {
  position: THREE.Vector3;
  color: string;
  count: number;
}
