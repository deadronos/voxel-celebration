import { useEffect, useMemo, type FC, useState } from 'react';
import * as THREE from 'three';
import { VoxelModel } from './VoxelModel';
import { InstancedVoxels } from './InstancedVoxels';
import { COLORS } from '@/constants';
import { getVoxelMaterial } from '@/utils/threeCache';
import { buildLaunchPadVoxels } from '@/utils/voxelModels';
import { pickShellShape } from '@/utils/fireworks';
import type { AddRocketOptions } from '@/utils/rocketStore';

let activeHoverCount = 0;

interface LaunchPadProps {
  position: readonly [number, number, number];
  onShootMega: (pos: THREE.Vector3, color: string, options?: AddRocketOptions) => void;
}

export const LaunchPad: FC<LaunchPadProps> = ({ position, onShootMega }) => {
  const [hovered, setHovered] = useState(false);
  const [x, y, z] = position;

  useEffect(() => {
    if (!hovered || typeof document === 'undefined') {
      return;
    }

    activeHoverCount += 1;
    document.body.style.cursor = 'pointer';

    return () => {
      activeHoverCount = Math.max(0, activeHoverCount - 1);
      if (activeHoverCount === 0) {
        document.body.style.cursor = '';
      }
    };
  }, [hovered]);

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
        onPointerUp={(e) => {
          e.stopPropagation();
        }}
        onClick={(e) => {
          e.stopPropagation();
          if (e.delta !== undefined && e.delta > 5) {
            return;
          }
          const [color, secondaryColor] =
            COLORS.megaFireworks[Math.floor(Math.random() * COLORS.megaFireworks.length)];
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
