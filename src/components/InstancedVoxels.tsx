import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FC } from 'react';
import * as THREE from 'three';
import { getSharedBoxGeometry, getVoxelMaterial } from '@/utils/threeCache';

export type VoxelInstance = Readonly<{
  position: readonly [number, number, number];
  color: string;
  scale?: readonly [number, number, number];
}>;

interface InstancedVoxelsProps {
  instances: readonly VoxelInstance[];
  material?: THREE.Material;
  castShadow?: boolean;
  receiveShadow?: boolean;
}

export const InstancedVoxels: FC<InstancedVoxelsProps> = ({
  instances,
  material,
  castShadow = true,
  receiveShadow = true,
}) => {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const tempObject = useMemo(() => new THREE.Object3D(), []);
  const tempColor = useMemo(() => new THREE.Color(), []);

  const sharedGeometry = getSharedBoxGeometry();
  const sharedMaterial = material ?? getVoxelMaterial();
  const [initialMaterial] = useState(() => sharedMaterial);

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

      tempColor.set(inst.color);
      mesh.setColorAt(i, tempColor);
    }

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
  }, [instances, tempColor, tempObject]);

  // Explicitly dispose InstancedMesh GPU buffers when unmounted or recreated due to length change
  // (`dispose={null}` protects sharedGeometry and sharedMaterial from R3F's recursive disposal,
  // while `mesh.dispose()` only disposes instanceMatrix/instanceColor/morphTexture).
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
    ></instancedMesh>
  );
};
