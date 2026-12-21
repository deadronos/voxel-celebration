import { memo } from 'react';
import type { Vector3 } from 'three';

import { Ground, Tree, StreetLight, Bush, VillageDetails } from './components/Environment';
import { IceLake } from './components/IceLake';
import House from './components/House';
import { LaunchPad } from './components/LaunchPad';

const HOUSES: ReadonlyArray<
  Readonly<{
    key: string;
    position: readonly [number, number, number];
    rotation?: number;
    width?: number;
    height?: number;
    depth?: number;
  }>
> = [
  { key: 'house-1', position: [-8, 0, -8], rotation: Math.PI / 4, width: 5, height: 4, depth: 5 },
  { key: 'house-2', position: [8, 0, -8], rotation: -Math.PI / 4, width: 4, height: 3, depth: 6 },
  { key: 'house-3', position: [-8, 0, 8], rotation: Math.PI * 0.75, width: 3, height: 5, depth: 3 },
  { key: 'house-4', position: [8, 0, 8], rotation: -Math.PI * 0.75, width: 6, height: 3, depth: 4 },
  { key: 'house-5', position: [0, 0, -12], width: 4, height: 3, depth: 4 },
];

const STREET_LIGHTS: ReadonlyArray<readonly [number, number, number]> = [
  [0, 0, 0],
  [-10, 0, 0],
  [10, 0, 0],
  [0, 0, 10],
  [0, 0, -5],
];

const TREES: ReadonlyArray<
  Readonly<{
    position: readonly [number, number, number];
    festive?: boolean;
  }>
> = [
  { position: [-5, 0, 5], festive: true },
  { position: [5, 0, 5], festive: true },
  { position: [-5, 0, -5], festive: true },
  { position: [5, 0, -5], festive: true },
  { position: [-12, 0, 0] },
  { position: [12, 0, 0] },
];

const LAUNCH_PADS: ReadonlyArray<readonly [number, number, number]> = [
  [-15, 0, -15],
  [15, 0, -15],
  [-15, 0, 15],
  [15, 0, 15],
];

const BUSHES: ReadonlyArray<readonly [number, number, number]> = [
  [-3, 0, 3],
  [3, 0, -3],
  [-6, 0, 0],
  [6, 0, 0],
  [0, 0, 6],
  [0, 0, -6],
];

type SceneWorldProps = {
  onShootRocket: (startPos: Vector3, color: string) => void;
};

function SceneWorldComponent({ onShootRocket }: SceneWorldProps) {
  return (
    <group position={[0, -2, 0]}>
      <Ground />
      <IceLake />
      <VillageDetails />

      {HOUSES.map((house) => (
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

      {STREET_LIGHTS.map((pos) => (
        <StreetLight key={pos.join(',')} position={pos} />
      ))}

      {TREES.map((tree) => (
        <Tree key={tree.position.join(',')} position={tree.position} festive={tree.festive} />
      ))}

      {LAUNCH_PADS.map((pos) => (
        <LaunchPad key={pos.join(',')} position={pos} onShootMega={onShootRocket} />
      ))}

      {BUSHES.map((pos) => (
        <Bush key={pos.join(',')} position={pos} />
      ))}
    </group>
  );
}

export default memo(SceneWorldComponent);
