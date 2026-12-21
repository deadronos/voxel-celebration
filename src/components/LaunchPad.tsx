import { useMemo, type FC, useState } from 'react';
import * as THREE from 'three';
import { VoxelModel } from './VoxelModel';
import { InstancedVoxels } from './InstancedVoxels';
import { getVoxelMaterial } from '@/utils/threeCache';
import { buildLaunchPadVoxels } from '@/utils/voxelModels';

interface LaunchPadProps {
  position: readonly [number, number, number];
  onShootMega: (pos: THREE.Vector3, color: string) => void;
}

const MEGA_COLORS = ['#ff3300', '#ff00ff', '#ffff00', '#00ffff', '#ffffff'];

export const LaunchPad: FC<LaunchPadProps> = ({ position, onShootMega }) => {
  const [hovered, setHovered] = useState(false);
  const [x, y, z] = position;

  const { solid, emissive } = useMemo(() => buildLaunchPadVoxels(hovered), [hovered]);

  const beaconMaterial = getVoxelMaterial({
    emissive: hovered ? '#00ffff' : '#ffaa33',
    emissiveIntensity: hovered ? 2.2 : 1.1,
    toneMapped: false,
  });

  return (
    <group position={[x, y, z]}>
      <VoxelModel
        instances={solid}
        onPointerOver={() => setHovered(true)}
        onPointerOut={() => setHovered(false)}
        onClick={(e) => {
          e.stopPropagation();
          const color = MEGA_COLORS[Math.floor(Math.random() * MEGA_COLORS.length)];
          // Launch from the tube position
          onShootMega(new THREE.Vector3(x, y + 1.8, z), color);
        }}
      >
        {emissive.length > 0 ? (
          <InstancedVoxels
            instances={emissive}
            material={beaconMaterial}
            castShadow={false}
            receiveShadow={false}
          />
        ) : null}
      </VoxelModel>

      {/* Platform beacon light */}
      <pointLight
        position={[0, 1.4, 0]}
        intensity={hovered ? 5 : 2}
        distance={6}
        color={hovered ? '#00ffff' : '#ffaa00'}
        decay={2}
      />
    </group>
  );
};
