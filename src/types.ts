import * as THREE from 'three';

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
}

export interface ExplosionEvent {
  position: THREE.Vector3;
  color: string;
  count: number;
}
