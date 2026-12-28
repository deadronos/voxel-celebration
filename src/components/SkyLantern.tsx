import { useMemo, useRef, useState, memo, type FC } from 'react';
import { useFrame } from '@react-three/fiber';
import { InstancedVoxels } from './InstancedVoxels';
import * as THREE from 'three';
import { COLORS, MAX_FRAME_DELTA } from '../constants';
import { createRng } from '@/utils/voxelBuilder';
import { buildSkyLanternVoxels, positionSeed } from '@/utils/voxelModels';
import { getFireworksParticleMaterial } from '@/utils/threeCache';

interface SkyLanternProps {
  position: readonly [number, number, number];
  color?: string;
}

export const MIN_Y = 7;
export const FADE_IN_END_Y = 10;
export const FADE_OUT_START_Y = 34;
export const MAX_Y = 40;

export function computeLanternScale(y: number): number {
  if (y < FADE_IN_END_Y) {
    return THREE.MathUtils.clamp((y - MIN_Y) / (FADE_IN_END_Y - MIN_Y), 0, 1);
  }
  if (y > FADE_OUT_START_Y) {
    return THREE.MathUtils.clamp((MAX_Y - y) / (MAX_Y - FADE_OUT_START_Y), 0, 1);
  }
  return 1;
}

const SkyLanternComponent: FC<SkyLanternProps> = ({ position, color }) => {
  const [x, y, z] = position;
  const { lanternColor, randomOffset, speed } = useMemo(() => {
    const rng = createRng(positionSeed([x, y, z], 41));
    const derivedColor =
      color ?? COLORS.lanternPalette[Math.floor(rng() * COLORS.lanternPalette.length)];
    const offset = rng() * 100;
    const ascentSpeed = 0.5 + rng() * 0.5;
    return { lanternColor: derivedColor, randomOffset: offset, speed: ascentSpeed };
  }, [color, x, y, z]);
  const groupRef = useRef<THREE.Group>(null);
  // Store initial X/Z to drift around them
  const [initialPos] = useState(() => new THREE.Vector3(x, y, z));

  const { solid, emissive } = useMemo(() => buildSkyLanternVoxels(lanternColor), [lanternColor]);
  const glowMaterial = useMemo(() => getFireworksParticleMaterial(), []);

  useFrame((state, delta) => {
    if (!groupRef.current) return;

    const time = state.clock.elapsedTime + randomOffset;
    const dt = Math.min(Math.max(delta, 0), MAX_FRAME_DELTA);

    // Continuous Upward movement
    groupRef.current.position.y += speed * dt;

    // Reset to bottom if it goes too high (looping effect)
    if (groupRef.current.position.y > MAX_Y) {
      groupRef.current.position.y = MIN_Y;
    }

    // Smoothly scale-fade near bottom/top respawn bounds so looping is seamless
    groupRef.current.scale.setScalar(computeLanternScale(groupRef.current.position.y));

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
