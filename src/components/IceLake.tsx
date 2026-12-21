import { memo, useMemo, type FC } from 'react';
import { useThree } from '@react-three/fiber';
import { MeshReflectorMaterial } from '@react-three/drei';
import { LAKE_CENTER_X, LAKE_CENTER_Z, LAKE_SURFACE_Y } from '@/utils/terrain';

const MIN_REFLECT_RESOLUTION = 256;
const MAX_REFLECT_RESOLUTION = 512;
const BASE_REFLECT_RESOLUTION = 256;

const IceLakeComponent: FC = () => {
  const dpr = useThree((state) => state.viewport.dpr);

  const reflectorResolution = useMemo(() => {
    const scaled = Math.round(BASE_REFLECT_RESOLUTION * Math.min(dpr, 2));
    return Math.min(MAX_REFLECT_RESOLUTION, Math.max(MIN_REFLECT_RESOLUTION, scaled));
  }, [dpr]);

  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[LAKE_CENTER_X, LAKE_SURFACE_Y, LAKE_CENTER_Z]}>
      <planeGeometry args={[28, 18]} />
      <MeshReflectorMaterial
        blur={[160, 48]}
        resolution={reflectorResolution}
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
