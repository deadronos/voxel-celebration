import { memo, useCallback, useEffect, useMemo } from 'react';
import { Vector3 } from 'three';

import { Ground, StaticVillageProps } from './components/Environment';
import { IceLake } from './components/IceLake';
import House from './components/House';
import { ChimneySmoke } from './components/ChimneySmoke';
import { LaunchPad } from './components/LaunchPad';
import { WORLD_OFFSET_Y } from './constants';
import { computeVillageKeyLightPositions, generateVillageLayout } from './utils/villageLayout';
import type { AddRocketOptions } from './utils/rocketStore';

type SceneWorldProps = {
  onShootRocket: (startPos: Vector3, color: string, options?: AddRocketOptions) => void;
  seed?: number;
  paused?: boolean;
  reducedMotion?: boolean;
  onWorldReady?: () => void;
};

function SceneWorldComponent({
  onShootRocket,
  seed,
  paused = false,
  reducedMotion = false,
  onWorldReady,
}: SceneWorldProps) {
  const layout = useMemo(() => {
    const chosenSeed = seed ?? Math.floor(Math.random() * 0xffffffff);
    return generateVillageLayout(chosenSeed);
  }, [seed]);

  const keyLightPositions = useMemo(() => computeVillageKeyLightPositions(layout), [layout]);

  useEffect(() => {
    onWorldReady?.();
  }, [layout, onWorldReady]);

  const handleShootFromWorld = useCallback(
    (localPos: Vector3, color: string, options?: AddRocketOptions) => {
      onShootRocket(
        new Vector3(localPos.x, localPos.y + WORLD_OFFSET_Y, localPos.z),
        color,
        options
      );
    },
    [onShootRocket]
  );

  return (
    <group position={[0, WORLD_OFFSET_Y, 0]}>
      {/* Curated warm village key lights (replaces per-instance pointLights for shader performance) */}
      <pointLight
        position={keyLightPositions[0]}
        intensity={6.5}
        distance={24}
        decay={2}
        color="#ffcf86"
        castShadow={false}
      />
      <pointLight
        position={keyLightPositions[1]}
        intensity={4.5}
        distance={20}
        decay={2}
        color="#ffb74d"
        castShadow={false}
      />
      <pointLight
        position={keyLightPositions[2]}
        intensity={4.5}
        distance={20}
        decay={2}
        color="#ffb74d"
        castShadow={false}
      />

      <Ground layout={layout} />
      <IceLake />
      <StaticVillageProps layout={layout} />

      {layout.houses.map((house) => (
        <House
          key={house.key}
          position={house.position}
          onShootRocket={handleShootFromWorld}
          rotation={house.rotation}
          width={house.width}
          height={house.height}
          depth={house.depth}
          paused={paused}
          reducedMotion={reducedMotion}
        />
      ))}

      <ChimneySmoke houses={layout.houses} />

      {layout.launchPads.map((pos, index) => (
        <LaunchPad
          key={`pad-${index}-${pos.join(',')}`}
          position={pos}
          onShootMega={handleShootFromWorld}
        />
      ))}
    </group>
  );
}

export default memo(SceneWorldComponent);
