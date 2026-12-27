import { SkyLantern } from './components/SkyLantern';
import { WORLD_OFFSET_Y } from './constants';

export const SKY_LANTERNS: ReadonlyArray<readonly [number, number, number]> = [
  [-5, 5, -5],
  [5, 8, 2],
  [0, 12, 8],
  [-11, 16, 4],
  [12, 19, -7],
  [-8, 24, -12],
  [9, 3, 11],
  [2, 28, -14],
];

export default function SceneLanterns() {
  return (
    <group position={[0, WORLD_OFFSET_Y, 0]}>
      {SKY_LANTERNS.map((pos) => (
        <SkyLantern key={pos.join(',')} position={pos} />
      ))}
    </group>
  );
}
