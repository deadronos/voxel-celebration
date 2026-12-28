import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FC } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getFireworksParticleMaterial, getSharedBoxGeometry } from '@/utils/threeCache';
import type { VoxelInstance } from './InstancedVoxels';

interface TwinklingVoxelsProps {
  instances: readonly VoxelInstance[];
  material?: THREE.Material;
  castShadow?: boolean;
  receiveShadow?: boolean;
}

export const TwinklingVoxels: FC<TwinklingVoxelsProps> = ({
  instances,
  material,
  castShadow = false,
  receiveShadow = false,
}) => {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const tempObject = useMemo(() => new THREE.Object3D(), []);
  const tempColor = useMemo(() => new THREE.Color(), []);

  const sharedGeometry = getSharedBoxGeometry();
  const sharedMaterial = material ?? getFireworksParticleMaterial();
  const [initialMaterial] = useState(() => sharedMaterial);

  const { baseColors, phases, speeds } = useMemo(() => {
    const count = instances.length;
    const colors = new Float32Array(count * 3);
    const phaseArr = new Float32Array(count);
    const speedArr = new Float32Array(count);
    const scratch = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const inst = instances[i];
      scratch.set(inst.color);
      const o3 = i * 3;
      colors[o3] = scratch.r;
      colors[o3 + 1] = scratch.g;
      colors[o3 + 2] = scratch.b;

      const hash = Math.abs(
        Math.sin(inst.position[0] * 12.9898 + inst.position[1] * 78.233 + inst.position[2] * 37.719)
      );
      phaseArr[i] = (hash * 43758.5453) % (Math.PI * 2);
      speedArr[i] = 1.6 + ((hash * 19.31) % 2.4);
    }

    return { baseColors: colors, phases: phaseArr, speeds: speedArr };
  }, [instances]);

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;

    mesh.count = instances.length;
    mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);

    for (let i = 0; i < instances.length; i++) {
      const inst = instances[i];
      tempObject.position.set(inst.position[0], inst.position[1], inst.position[2]);

      if (inst.scale) {
        tempObject.scale.set(inst.scale[0], inst.scale[1], inst.scale[2]);
      } else {
        tempObject.scale.set(1, 1, 1);
      }

      tempObject.updateMatrix();
      mesh.setMatrixAt(i, tempObject.matrix);

      const o3 = i * 3;
      tempColor.setRGB(
        baseColors[o3],
        baseColors[o3 + 1],
        baseColors[o3 + 2],
        THREE.LinearSRGBColorSpace
      );
      mesh.setColorAt(i, tempColor);
    }

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) {
      mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
      mesh.instanceColor.needsUpdate = true;
    }

    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
  }, [baseColors, instances, tempColor, tempObject]);

  useFrame((state) => {
    if (instances.length === 0 || (typeof document !== 'undefined' && document.hidden)) return;
    const mesh = meshRef.current;
    if (!mesh || !mesh.instanceColor) return;

    const t = state.clock.getElapsedTime();
    for (let i = 0; i < instances.length; i++) {
      const o3 = i * 3;
      const phase = phases[i];
      const speed = speeds[i];
      const brightness =
        0.84 + 0.22 * Math.sin(t * speed + phase) + 0.08 * Math.sin(t * speed * 2.3 + phase * 1.7);

      tempColor.setRGB(
        baseColors[o3] * brightness,
        baseColors[o3 + 1] * brightness,
        baseColors[o3 + 2] * brightness,
        THREE.LinearSRGBColorSpace
      );
      mesh.setColorAt(i, tempColor);
    }

    mesh.instanceColor.needsUpdate = true;
  });

  // Explicitly dispose InstancedMesh GPU buffers when unmounted or recreated due to length change
  // (`dispose={null}` protects sharedGeometry and sharedMaterial from R3F's recursive disposal).
  useEffect(() => {
    const mesh = meshRef.current;
    return () => {
      mesh?.dispose();
    };
  }, [instances.length]);

  if (instances.length === 0) return null;

  return (
    <instancedMesh
      ref={meshRef}
      args={[sharedGeometry, initialMaterial, instances.length]}
      material={sharedMaterial}
      castShadow={castShadow}
      receiveShadow={receiveShadow}
      dispose={null}
    />
  );
};
