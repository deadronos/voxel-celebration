import { useMemo, type FC, useState } from 'react';
import * as THREE from 'three';
import { VoxelModel } from './VoxelModel';
import { InstancedVoxels } from './InstancedVoxels';
import { getVoxelMaterial } from '@/utils/threeCache';
import { buildLaunchPadVoxels } from '@/utils/voxelModels';
import { pickShellShape } from '@/utils/fireworks';
import type { AddRocketOptions } from '@/utils/rocketStore';

interface LaunchPadProps {
  position: readonly [number, number, number];
  onShootMega: (pos: THREE.Vector3, color: string, options?: AddRocketOptions) => void;
}

const MEGA_PALETTES: ReadonlyArray<readonly [string, string]> = [
  ['#ff3300', '#ffd166'],
  ['#ff00ff', '#00ffff'],
  ['#ffff00', '#ff3366'],
  ['#00ffff', '#ffffff'],
  ['#ffffff', '#ffd166'],
];

export const LaunchPad: FC<LaunchPadProps> = ({ position, onShootMega }) => {
  const [hovered, setHovered] = useState(false);
  const [x, y, z] = position;

  const { solid, emissive } = useMemo(() => buildLaunchPadVoxels(false), []);

  const idleBeaconMaterial = useMemo(
    () =>
      getVoxelMaterial({
        color: '#000000',
        emissive: '#ffaa33',
        emissiveIntensity: 1.1,
        toneMapped: false,
      }),
    []
  );

  const hoverBeaconMaterial = useMemo(
    () =>
      getVoxelMaterial({
        color: '#000000',
        emissive: '#00ffff',
        emissiveIntensity: 2.2,
        toneMapped: false,
      }),
    []
  );

  return (
    <group position={[x, y, z]}>
      <VoxelModel
        instances={solid}
        onPointerOver={() => setHovered(true)}
        onPointerOut={() => setHovered(false)}
        onClick={(e) => {
          e.stopPropagation();
          const [color, secondaryColor] =
            MEGA_PALETTES[Math.floor(Math.random() * MEGA_PALETTES.length)];
          const shape = pickShellShape(Math.random, 'mega');
          // Launch from the tube position
          onShootMega(new THREE.Vector3(x, y + 1.8, z), color, {
            tier: 'mega',
            shape,
            secondaryColor,
          });
        }}
      >
        {emissive.length > 0 ? (
          <InstancedVoxels
            instances={emissive}
            material={hovered ? hoverBeaconMaterial : idleBeaconMaterial}
            castShadow={false}
            receiveShadow={false}
          />
        ) : null}
      </VoxelModel>
    </group>
  );
};
