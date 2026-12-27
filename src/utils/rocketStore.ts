import * as THREE from 'three';
import type { ExplosionShape, RocketData, RocketTier } from '../types';

export interface AddRocketOptions {
  targetHeight?: number;
  tier?: RocketTier;
  shape?: ExplosionShape;
  secondaryColor?: string;
  driftX?: number;
  driftZ?: number;
}

type Listener = (rockets: RocketData[]) => void;

class RocketStore {
  private rockets: RocketData[] = [];
  private listeners: Set<Listener> = new Set();

  getRockets(): RocketData[] {
    return this.rockets;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    // Emit initial value
    listener(this.rockets);
    return () => this.listeners.delete(listener);
  }

  addRocket(position: THREE.Vector3, color: string, options?: AddRocketOptions) {
    const id = Math.random().toString(36).substr(2, 9);
    const targetHeight =
      options?.targetHeight ??
      (options?.tier === 'mega' ? 12 + Math.random() * 6 : 8 + Math.random() * 7);
    const driftX = options?.driftX ?? (Math.random() - 0.5) * 1.4;
    const driftZ = options?.driftZ ?? (Math.random() - 0.5) * 1.4;

    const rocket: RocketData = {
      id,
      position,
      color,
      targetHeight,
      ...(options?.tier !== undefined ? { tier: options.tier } : {}),
      ...(options?.shape !== undefined ? { shape: options.shape } : {}),
      ...(options?.secondaryColor !== undefined ? { secondaryColor: options.secondaryColor } : {}),
      driftX,
      driftZ,
    };

    this.rockets = [...this.rockets, rocket];
    this.notify();
  }

  removeRocket(id: string) {
    this.rockets = this.rockets.filter((r) => r.id !== id);
    this.notify();
  }

  clear() {
    if (this.rockets.length === 0) return;
    this.rockets = [];
    this.notify();
  }

  private notify() {
    this.listeners.forEach((l) => l(this.rockets));
  }
}

export const rocketStore = new RocketStore();
