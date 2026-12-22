import { memo, useMemo } from 'react';
import type { Vector3 } from 'three';

import { Ground, Tree, StreetLight, Bush, VillageDetails } from './components/Environment';
import { IceLake } from './components/IceLake';
import House from './components/House';
import { ChimneySmoke } from './components/ChimneySmoke';
import { LaunchPad } from './components/LaunchPad';
import { generateVillageLayout } from './utils/villageLayout';

type SceneWorldProps = {
  onShootRocket: (startPos: Vector3, color: string) => void;
  seed?: number;
};

function SceneWorldComponent({ onShootRocket, seed }: SceneWorldProps) {
  const layout = useMemo(() => {
    const chosenSeed = seed ?? Math.floor(Math.random() * 0xffffffff);
    return generateVillageLayout(chosenSeed);
  }, [seed]);

  return (
    <group position={[0, -2, 0]}>
      {/* Curated warm village key lights (replaces per-instance pointLights for shader performance) */}
      <pointLight
        position={[layout.squareCenter[0], 4.5, layout.squareCenter[1]]}
        intensity={6.5}
        distance={24}
        decay={2}
        color="#ffcf86"
        castShadow={false}
      />
      <pointLight
        position={[-8.5, 4.0, -5.5]}
        intensity={4.5}
        distance={20}
        decay={2}
        color="#ffb74d"
        castShadow={false}
      />
      <pointLight
        position={[8.5, 4.0, -5.5]}
        intensity={4.5}
        distance={20}
        decay={2}
        color="#ffb74d"
        castShadow={false}
      />

      <Ground layout={layout} />
      <IceLake />
      <VillageDetails layout={layout} />

      {layout.houses.map((house) => (
        <House
          key={house.key}
          position={house.position}
          onShootRocket={onShootRocket}
          rotation={house.rotation}
          width={house.width}
          height={house.height}
          depth={house.depth}
        />
      ))}

      <ChimneySmoke houses={layout.houses} />

      {layout.streetLights.map((pos, index) => (
        <StreetLight key={`light-${index}-${pos.join(',')}`} position={pos} />
      ))}

      {layout.trees.map((tree) => (
        <Tree key={tree.key} position={tree.position} festive={tree.festive} />
      ))}

      {layout.launchPads.map((pos, index) => (
        <LaunchPad
          key={`pad-${index}-${pos.join(',')}`}
          position={pos}
          onShootMega={onShootRocket}
        />
      ))}

      {layout.bushes.map((pos, index) => (
        <Bush key={`bush-${index}-${pos.join(',')}`} position={pos} />
      ))}
    </group>
  );
}

export default memo(SceneWorldComponent);
