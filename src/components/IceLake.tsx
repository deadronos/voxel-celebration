import { memo, type FC } from 'react';
import { MeshReflectorMaterial } from '@react-three/drei';
import { LAKE_CENTER_X, LAKE_CENTER_Z, LAKE_SURFACE_Y } from '@/utils/terrain';

/**
 * Fixed planar reflection resolution.
 * `@react-three/drei`'s `MeshReflectorMaterial` allocates 4 HalfFloat render targets,
 * a DepthTexture, a BlurPass ConvolutionMaterial, and a BufferGeometry inside `useMemo`
 * keyed on `resolution` without disposing previous instances. Keeping `resolution`
 * constant prevents unbounded GPU VRAM leaks when `DynamicResScaler` adjusts DPR.
 */
export const LAKE_REFLECT_RESOLUTION = 256;

const IceLakeComponent: FC = () => {
  return (
    <mesh
      rotation={[-Math.PI / 2, 0, 0]}
      position={[LAKE_CENTER_X, LAKE_SURFACE_Y, LAKE_CENTER_Z]}
      scale={[11.2, 6.2, 1]}
    >
      <circleGeometry args={[1, 48]} />
      <MeshReflectorMaterial
        blur={[160, 48]}
        resolution={LAKE_REFLECT_RESOLUTION}
        mixBlur={0.9}
        mixStrength={26}
        roughness={0.09}
        depthScale={1}
        minDepthThreshold={0.4}
        maxDepthThreshold={1.4}
        color="#1a304c"
        metalness={0.55}
        mirror={0.88}
      />
    </mesh>
  );
};

export const IceLake = memo(IceLakeComponent);
