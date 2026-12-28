import { memo, useEffect, useMemo, useRef, type FC } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { HousePlacement } from '@/utils/villageLayout';
import { getSharedBoxGeometry } from '@/utils/threeCache';

export const PUFFS_PER_CHIMNEY = 8;

export const SmokeMaterial = new THREE.MeshStandardMaterial({
  color: '#c9daf0',
  emissive: '#3e4f6e',
  emissiveIntensity: 0.35,
  roughness: 1,
  metalness: 0,
  transparent: true,
  opacity: 0.52,
  depthWrite: false,
});

type SmokePuffSpec = Readonly<{
  originX: number;
  originY: number;
  originZ: number;
  phase: number;
  cycleDuration: number;
  riseHeight: number;
  baseScale: number;
  swayPhase: number;
  swayAmp: number;
}>;

interface ChimneySmokeProps {
  houses: readonly HousePlacement[];
}

/**
 * Computes the world-space chimney mouth position for a cottage matching
 * House.tsx's rotated chimney offset (width/4, height+2, depth/4).
 */
export function getChimneyTopPosition(house: HousePlacement): readonly [number, number, number] {
  const cosR = Math.cos(house.rotation);
  const sinR = Math.sin(house.rotation);
  const localX = house.width / 4;
  const localZ = house.depth / 4;

  return [
    house.position[0] + localX * cosR + localZ * sinR,
    house.position[1] + house.height + 2.35,
    house.position[2] - localX * sinR + localZ * cosR,
  ];
}

const ChimneySmokeComponent: FC<ChimneySmokeProps> = ({ houses }) => {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const tempObject = useMemo(() => new THREE.Object3D(), []);

  const puffs = useMemo<SmokePuffSpec[]>(() => {
    const specs: SmokePuffSpec[] = [];
    for (let h = 0; h < houses.length; h++) {
      const [ox, oy, oz] = getChimneyTopPosition(houses[h]);
      for (let i = 0; i < PUFFS_PER_CHIMNEY; i++) {
        const seed = h * 31 + i * 17;
        specs.push({
          originX: ox,
          originY: oy,
          originZ: oz,
          phase: i / PUFFS_PER_CHIMNEY + ((h * 0.19) % 1),
          cycleDuration: 4.2 + (seed % 7) * 0.18,
          riseHeight: 3.8 + (seed % 5) * 0.3,
          baseScale: 0.24 + (seed % 4) * 0.045,
          swayPhase: seed * 0.73,
          swayAmp: 0.16 + (seed % 3) * 0.06,
        });
      }
    }
    return specs;
  }, [houses]);

  // Explicitly dispose InstancedMesh GPU buffers on unmount or puff-count change
  // (`dispose={null}` prevents R3F from disposing sharedBoxGeometry/SmokeMaterial, while
  // `mesh.dispose()` only disposes instanceMatrix/instanceColor/morphTexture).
  useEffect(() => {
    const mesh = meshRef.current;
    return () => {
      mesh?.dispose();
    };
  }, [puffs.length]);

  useFrame((state) => {
    const mesh = meshRef.current;
    if (!mesh || puffs.length === 0) return;

    const elapsed = state.clock.getElapsedTime();

    for (let i = 0; i < puffs.length; i++) {
      const p = puffs[i];
      const progress = (elapsed / p.cycleDuration + p.phase) % 1;

      // Smooth fade-in from chimney flue, gentle expansion, then fade-out aloft
      const fadeIn = THREE.MathUtils.clamp(progress / 0.16, 0, 1);
      const fadeOut = THREE.MathUtils.clamp((1 - progress) / 0.28, 0, 1);
      const growth = 0.8 + progress * 1.15;
      const scale = p.baseScale * growth * fadeIn * fadeOut;

      const y = p.originY + progress * p.riseHeight;
      const windDrift = progress * progress * 0.95;
      const swayX = Math.sin(elapsed * 0.8 + p.swayPhase) * p.swayAmp * progress;
      const swayZ = Math.cos(elapsed * 0.65 + p.swayPhase) * p.swayAmp * progress;

      tempObject.position.set(
        p.originX + windDrift + swayX,
        y,
        p.originZ + windDrift * 0.45 + swayZ
      );
      tempObject.rotation.set(
        progress * 0.8 + p.swayPhase * 0.1,
        progress * 1.1 + p.swayPhase * 0.2,
        0
      );
      tempObject.scale.setScalar(scale);
      tempObject.updateMatrix();
      mesh.setMatrixAt(i, tempObject.matrix);
    }

    mesh.instanceMatrix.needsUpdate = true;
  });

  if (puffs.length === 0) return null;

  return (
    <instancedMesh
      ref={meshRef}
      args={[getSharedBoxGeometry(), SmokeMaterial, puffs.length]}
      castShadow={false}
      receiveShadow={false}
      frustumCulled={false}
      dispose={null}
    />
  );
};

export const ChimneySmoke = memo(ChimneySmokeComponent);
ChimneySmoke.displayName = 'ChimneySmoke';
