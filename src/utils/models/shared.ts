import { VOXEL_SIZE } from '@/constants';

export const INV_VOXEL = Math.round(1 / VOXEL_SIZE); // 4 voxels per world unit

export function toGrid(worldVal: number): number {
  return Math.round(worldVal * INV_VOXEL);
}

export function positionSeed(position: readonly [number, number, number], offset: number): number {
  const [x, y, z] = position;
  return Math.abs(Math.round(x * 31 + y * 17 + z * 53 + offset)) || offset;
}
