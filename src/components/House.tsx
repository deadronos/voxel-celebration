import { useMemo, useEffect, memo, type FC } from 'react';
import { InstancedVoxels } from './InstancedVoxels';
import { COLORS } from '../constants';
import * as THREE from 'three';
import { getFireworksParticleMaterial } from '@/utils/threeCache';
import { buildHouseVoxels } from '@/utils/voxelModels';

interface HouseProps {
  position: readonly [number, number, number];
  onShootRocket: (startPos: THREE.Vector3, color: string) => void;
  rotation?: number;
  width?: number;
  height?: number;
  depth?: number;
}

const yAxis = new THREE.Vector3(0, 1, 0);

const House: FC<HouseProps> = ({
  position,
  onShootRocket,
  rotation = 0,
  width = 4,
  height = 3,
  depth = 4,
}) => {
  const [x, y, z] = position;

  const litWindows = useMemo(() => Array.from({ length: 3 }, () => Math.random() > 0.3), []);
  const seed = useMemo(
    () => Math.abs(Math.round(x * 37 + z * 59 + width * 13 + depth * 7)) || 101,
    [depth, width, x, z]
  );

  const litWindowMaterial = useMemo(() => getFireworksParticleMaterial(), []);

  const { solid: solidInstances, emissive: litWindowInstances } = useMemo(
    () => buildHouseVoxels({ width, height, depth, litWindows, seed }),
    [depth, height, litWindows, seed, width]
  );

  useEffect(() => {
    let timeoutId: ReturnType<typeof setTimeout>;

    const scheduleNext = () => {
      // Random delay between 5 and 15 seconds
      const delay = (Math.random() * 10 + 5) * 1000;

      timeoutId = setTimeout(() => {
        // Shoot!
        const randomColor = COLORS.fireworks[Math.floor(Math.random() * COLORS.fireworks.length)];

        // Calculate launch position from chimney
        // Chimney local position relative to group origin: [width/4, height + 2, depth/4]
        // We need to rotate this offset by the house rotation
        const offset = new THREE.Vector3(width / 4, height + 2, depth / 4);
        offset.applyAxisAngle(yAxis, rotation);

        const launchPos = new THREE.Vector3(x, y, z).add(offset);

        onShootRocket(launchPos, randomColor);

        // Schedule next shot
        scheduleNext();
      }, delay);
    };

    scheduleNext();

    return () => clearTimeout(timeoutId);
  }, [depth, height, onShootRocket, rotation, width, x, y, z]);

  return (
    <group position={[x, y, z]} rotation={[0, rotation, 0]}>
      <InstancedVoxels instances={solidInstances} />
      {litWindowInstances.length > 0 ? (
        <InstancedVoxels
          instances={litWindowInstances}
          material={litWindowMaterial}
          castShadow={false}
          receiveShadow={false}
        />
      ) : null}

      {/* Ambient glow from house if windows are lit */}
      {litWindows.some((isLit) => isLit) && (
        <pointLight
          position={[0, height / 2, depth / 2 + 0.6]}
          intensity={3.0}
          distance={9}
          decay={2}
          color="#ffb74d"
          castShadow={false}
        />
      )}
    </group>
  );
};

export default memo(House);
