import { useMemo, useEffect, memo, type FC } from 'react';
import { useFrame } from '@react-three/fiber';
import { InstancedVoxels } from './InstancedVoxels';
import { COLORS } from '../constants';
import * as THREE from 'three';
import { getFireworksParticleMaterial } from '@/utils/threeCache';
import { createRng } from '@/utils/voxelBuilder';
import { buildHouseVoxels } from '@/utils/voxelModels';

interface HouseProps {
  position: readonly [number, number, number];
  onShootRocket: (startPos: THREE.Vector3, color: string) => void;
  rotation?: number;
  width?: number;
  height?: number;
  depth?: number;
  paused?: boolean;
  reducedMotion?: boolean;
}

const yAxis = new THREE.Vector3(0, 1, 0);

const House: FC<HouseProps> = ({
  position,
  onShootRocket,
  rotation = 0,
  width = 4,
  height = 3,
  depth = 4,
  paused = false,
  reducedMotion = false,
}) => {
  const [x, y, z] = position;

  const seed = useMemo(
    () => Math.abs(Math.round(x * 37 + z * 59 + width * 13 + depth * 7)) || 101,
    [depth, width, x, z]
  );
  const litWindows = useMemo(() => {
    const rng = createRng(seed ^ 0x2f6e);
    return Array.from({ length: 3 }, () => rng() > 0.3);
  }, [seed]);

  const { solid: solidInstances, emissive: litWindowInstances } = useMemo(
    () => buildHouseVoxels({ width, height, depth, litWindows, seed }),
    [depth, height, litWindows, seed, width]
  );

  const litWindowMaterial = useMemo(
    () => (litWindowInstances.length > 0 ? getFireworksParticleMaterial().clone() : null),
    [litWindowInstances.length]
  );

  useEffect(() => {
    return () => {
      litWindowMaterial?.dispose();
    };
  }, [litWindowMaterial]);

  useFrame((state) => {
    if (
      paused ||
      !litWindowMaterial ||
      litWindowInstances.length === 0 ||
      (typeof document !== 'undefined' && document.hidden)
    ) {
      return;
    }
    const t = state.clock.getElapsedTime();
    const flickerScale = reducedMotion ? 0.35 : 1;
    const f =
      0.92 +
      flickerScale * (0.07 * Math.sin(t * 2.3 + seed) + 0.04 * Math.sin(t * 5.7 + seed * 1.9));
    litWindowMaterial.color.setRGB(f, f * 0.96, f * 0.88, THREE.LinearSRGBColorSpace);
  });

  useEffect(() => {
    if (paused) return;

    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;

    const clearTimer = () => {
      if (timeoutId !== undefined) {
        clearTimeout(timeoutId);
        timeoutId = undefined;
      }
    };

    const scheduleNext = () => {
      if (cancelled || paused || (typeof document !== 'undefined' && document.hidden)) {
        return;
      }

      // Random delay between 5 and 15 seconds (scaled 2.5x when reducedMotion is enabled)
      const delay = (Math.random() * 10 + 5) * 1000 * (reducedMotion ? 2.5 : 1);

      timeoutId = setTimeout(() => {
        timeoutId = undefined;
        if (cancelled || paused || (typeof document !== 'undefined' && document.hidden)) {
          return;
        }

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

    const handleVisibilityChange = () => {
      if (document.hidden) {
        clearTimer();
      } else {
        clearTimer();
        scheduleNext();
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    scheduleNext();

    return () => {
      cancelled = true;
      clearTimer();
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };
  }, [depth, height, onShootRocket, paused, reducedMotion, rotation, width, x, y, z]);

  return (
    <group position={[x, y, z]} rotation={[0, rotation, 0]}>
      <InstancedVoxels instances={solidInstances} />
      {litWindowInstances.length > 0 && litWindowMaterial ? (
        <InstancedVoxels
          instances={litWindowInstances}
          material={litWindowMaterial}
          castShadow={false}
          receiveShadow={false}
        />
      ) : null}
    </group>
  );
};

export default memo(House);
