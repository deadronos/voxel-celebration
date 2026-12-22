import { useMemo, useRef, useState, memo, type FC } from 'react';
import { useFrame } from '@react-three/fiber';
import { InstancedVoxels } from './InstancedVoxels';
import * as THREE from 'three';
import { COLORS } from '../constants';
import { buildSkyLanternVoxels } from '@/utils/voxelModels';
import { getFireworksParticleMaterial } from '@/utils/threeCache';

interface SkyLanternProps {
  position: readonly [number, number, number];
  color?: string;
}

const SkyLanternComponent: FC<SkyLanternProps> = ({ position, color }) => {
  const [randomColor] = useState(
    () => color ?? COLORS.fireworks[Math.floor(Math.random() * COLORS.fireworks.length)]
  );
  const groupRef = useRef<THREE.Group>(null);
  // Store initial X/Z to drift around them
  const [initialPos] = useState(new THREE.Vector3(...position));

  // Random offsets to ensure lanterns don't move in perfect sync
  const [randomOffset] = useState(Math.random() * 100);
  const speed = 0.5 + Math.random() * 0.5;

  const { solid, emissive } = useMemo(() => buildSkyLanternVoxels(randomColor), [randomColor]);
  const glowMaterial = useMemo(() => getFireworksParticleMaterial(), []);

  useFrame((state, delta) => {
    if (!groupRef.current) return;

    const time = state.clock.elapsedTime + randomOffset;

    // Continuous Upward movement
    groupRef.current.position.y += speed * delta;

    // Reset to bottom if it goes too high (looping effect)
    if (groupRef.current.position.y > 40) {
      groupRef.current.position.y = -5;
    }

    // Generic organic drift (noise-like)
    const driftX = Math.sin(time * 0.3) * 1.5 + Math.cos(time * 0.7) * 0.5;
    const driftZ = Math.cos(time * 0.2) * 1.5 + Math.sin(time * 0.5) * 0.5;

    groupRef.current.position.x = initialPos.x + driftX;
    groupRef.current.position.z = initialPos.z + driftZ;

    // Better: Sway/Tilt as if caught in wind
    // When moving X, tilt Z. When moving Z, tilt X.
    groupRef.current.rotation.z = Math.cos(time * 0.5) * 0.15; // Rocking left/right
    groupRef.current.rotation.x = Math.sin(time * 0.3) * 0.15; // Rocking forward/back
  });

  return (
    <group ref={groupRef} position={position}>
      {/* Bamboo frame & vent rim */}
      <InstancedVoxels instances={solid} castShadow={false} receiveShadow={false} />
      {/* Glowing translucent-style paper shell & inner flame core */}
      <InstancedVoxels
        instances={emissive}
        material={glowMaterial}
        castShadow={false}
        receiveShadow={false}
      />
    </group>
  );
};

export const SkyLantern = memo(SkyLanternComponent);
SkyLantern.displayName = 'SkyLantern';
