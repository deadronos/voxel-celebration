import { SkyLantern } from './components/SkyLantern';
import { WORLD_OFFSET_Y } from './constants';

export const SKY_LANTERNS: ReadonlyArray<readonly [number, number, number]> = [
  [-5, 9, -5],
  [5, 11, 2],
  [0, 14, 8],
  [-11, 17, 4],
  [12, 20, -7],
  [-8, 24, -12],
  [9, 10, 11],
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
