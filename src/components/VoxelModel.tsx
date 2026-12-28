import { type FC, type ReactNode } from 'react';
import { InstancedVoxels, type VoxelInstance } from './InstancedVoxels';

import { type ThreeEvent } from '@react-three/fiber';

interface VoxelModelProps {
  position?: readonly [number, number, number];
  instances: readonly VoxelInstance[];
  castShadow?: boolean;
  receiveShadow?: boolean;
  children?: ReactNode;
  onClick?: (e: ThreeEvent<MouseEvent>) => void;
  onPointerOver?: (e: ThreeEvent<PointerEvent>) => void;
  onPointerOut?: (e: ThreeEvent<PointerEvent>) => void;
  onPointerUp?: (e: ThreeEvent<PointerEvent>) => void;
}

export const VoxelModel: FC<VoxelModelProps> = ({
  position = [0, 0, 0],
  instances,
  castShadow,
  receiveShadow,
  children,
  onClick,
  onPointerOver,
  onPointerOut,
  onPointerUp,
}) => {
  return (
    <group
      position={position}
      onClick={onClick}
      onPointerOver={onPointerOver}
      onPointerOut={onPointerOut}
      onPointerUp={onPointerUp}
    >
      <InstancedVoxels
        instances={instances}
        castShadow={castShadow}
        receiveShadow={receiveShadow}
      />
      {children}
    </group>
  );
};
