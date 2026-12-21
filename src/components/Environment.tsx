import { useMemo, memo, type FC } from 'react';
import { InstancedVoxels } from './InstancedVoxels';
import { VoxelModel } from './VoxelModel';
import { getFireworksParticleMaterial, getVoxelMaterial } from '@/utils/threeCache';
import {
  buildBushVoxels,
  buildGroundVoxels,
  buildStreetLightVoxels,
  buildTreeVoxels,
  buildVillageDetailsVoxels,
} from '@/utils/voxelModels';
import { DEFAULT_VILLAGE_LAYOUT, type VillageLayout } from '@/utils/villageLayout';

function positionSeed(position: readonly [number, number, number], offset: number): number {
  const [x, y, z] = position;
  return Math.abs(Math.round(x * 31 + y * 17 + z * 53 + offset)) || offset;
}

const TreeComponent: FC<{
  position: readonly [number, number, number];
  festive?: boolean;
}> = ({ position, festive = false }) => {
  const seed = useMemo(() => positionSeed(position, 7), [position]);
  const heightVoxels = 19 + (seed % 7);

  const { solid, emissive } = useMemo(
    () => buildTreeVoxels({ seed, heightVoxels, festive }),
    [festive, heightVoxels, seed]
  );

  const fairyMaterial = useMemo(() => getFireworksParticleMaterial(), []);

  return (
    <VoxelModel position={position} instances={solid}>
      {emissive.length > 0 ? (
        <InstancedVoxels
          instances={emissive}
          material={fairyMaterial}
          castShadow={false}
          receiveShadow={false}
        />
      ) : null}
    </VoxelModel>
  );
};

export const Tree = memo(TreeComponent);
Tree.displayName = 'Tree';

const StreetLightComponent: FC<{ position: readonly [number, number, number] }> = ({
  position,
}) => {
  const { solid, emissive } = useMemo(() => buildStreetLightVoxels(), []);

  // Warm lantern glow for Bloom
  const fixtureMaterial = getVoxelMaterial({ emissive: '#fffacd', emissiveIntensity: 0.8 });

  return (
    <VoxelModel position={position} instances={solid}>
      <InstancedVoxels
        instances={emissive}
        material={fixtureMaterial}
        castShadow={false}
        receiveShadow={false}
      />
      <pointLight position={[0, 4.1, 0]} intensity={1.6} distance={11} color="#ffdfa0" decay={2} />
    </VoxelModel>
  );
};

export const StreetLight = memo(StreetLightComponent);
StreetLight.displayName = 'StreetLight';

const GroundComponent: FC<{ layout?: VillageLayout }> = ({ layout = DEFAULT_VILLAGE_LAYOUT }) => {
  const { solid } = useMemo(() => buildGroundVoxels(layout), [layout]);
  return <VoxelModel instances={solid} />;
};

export const Ground = memo(GroundComponent);
Ground.displayName = 'Ground';

const BushComponent: FC<{ position: readonly [number, number, number] }> = ({ position }) => {
  const seed = useMemo(() => positionSeed(position, 29), [position]);
  const { solid } = useMemo(() => buildBushVoxels(seed), [seed]);

  return <VoxelModel position={position} instances={solid} />;
};

export const Bush = memo(BushComponent);
Bush.displayName = 'Bush';

const VillageDetailsComponent: FC<{ layout?: VillageLayout }> = ({
  layout = DEFAULT_VILLAGE_LAYOUT,
}) => {
  const { solid, emissive } = useMemo(() => buildVillageDetailsVoxels(layout), [layout]);

  const lanternMaterial = useMemo(() => getFireworksParticleMaterial(), []);

  return (
    <VoxelModel instances={solid}>
      {emissive.length > 0 ? (
        <InstancedVoxels
          instances={emissive}
          material={lanternMaterial}
          castShadow={false}
          receiveShadow={false}
        />
      ) : null}
    </VoxelModel>
  );
};

export const VillageDetails = memo(VillageDetailsComponent);
VillageDetails.displayName = 'VillageDetails';
