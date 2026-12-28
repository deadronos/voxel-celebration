import { useMemo, memo, type FC } from 'react';
import { InstancedVoxels } from './InstancedVoxels';
import { TwinklingVoxels } from './TwinklingVoxels';
import { VoxelModel } from './VoxelModel';
import { getFireworksParticleMaterial, getVoxelMaterial } from '@/utils/threeCache';
import {
  buildBushVoxels,
  buildGroundVoxels,
  buildStaticVillagePropsVoxels,
  buildStreetLightVoxels,
  buildTreeVoxels,
  buildVillageDetailsVoxels,
  positionSeed,
} from '@/utils/voxelModels';
import { DEFAULT_VILLAGE_LAYOUT, type VillageLayout } from '@/utils/villageLayout';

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

export const STREET_LAMP_MATERIAL_OPTIONS = {
  color: '#000000',
  emissive: '#ffeb99',
  emissiveIntensity: 1.65,
  toneMapped: false,
} as const;

const StreetLightComponent: FC<{ position: readonly [number, number, number] }> = ({
  position,
}) => {
  const { solid, emissive } = useMemo(() => buildStreetLightVoxels(), []);

  // Warm lantern glow for Bloom
  const fixtureMaterial = useMemo(() => getVoxelMaterial(STREET_LAMP_MATERIAL_OPTIONS), []);

  return (
    <VoxelModel position={position} instances={solid}>
      <InstancedVoxels
        instances={emissive}
        material={fixtureMaterial}
        castShadow={false}
        receiveShadow={false}
      />
    </VoxelModel>
  );
};

export const StreetLight = memo(StreetLightComponent);
StreetLight.displayName = 'StreetLight';

const GroundComponent: FC<{ layout?: VillageLayout }> = ({ layout = DEFAULT_VILLAGE_LAYOUT }) => {
  const { solid } = useMemo(() => buildGroundVoxels(layout), [layout]);
  return <VoxelModel instances={solid} castShadow={false} receiveShadow={true} />;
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

const StaticVillagePropsComponent: FC<{ layout?: VillageLayout }> = ({
  layout = DEFAULT_VILLAGE_LAYOUT,
}) => {
  const { solid, glowEmissive, lampEmissive } = useMemo(
    () => buildStaticVillagePropsVoxels(layout),
    [layout]
  );

  const glowMaterial = useMemo(() => getFireworksParticleMaterial(), []);
  const lampMaterial = useMemo(() => getVoxelMaterial(STREET_LAMP_MATERIAL_OPTIONS), []);

  return (
    <>
      <InstancedVoxels instances={solid} />
      {glowEmissive.length > 0 ? (
        <TwinklingVoxels
          instances={glowEmissive}
          material={glowMaterial}
          castShadow={false}
          receiveShadow={false}
        />
      ) : null}
      {lampEmissive.length > 0 ? (
        <InstancedVoxels
          instances={lampEmissive}
          material={lampMaterial}
          castShadow={false}
          receiveShadow={false}
        />
      ) : null}
    </>
  );
};

export const StaticVillageProps = memo(StaticVillagePropsComponent);
StaticVillageProps.displayName = 'StaticVillageProps';
