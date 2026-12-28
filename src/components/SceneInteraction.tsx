import { type FC } from 'react';
import * as THREE from 'three';
import { COLORS, WORLD_OFFSET_Y } from '@/constants';

interface SceneInteractionProps {
  onShoot: (pos: THREE.Vector3, color: string) => void;
}

const SceneInteraction: FC<SceneInteractionProps> = ({ onShoot }) => {
  return (
    <mesh
      position={[0, WORLD_OFFSET_Y, 0]}
      rotation={[-Math.PI / 2, 0, 0]}
      onPointerDown={(event) => {
        event.stopPropagation();

        // Pick a random festive color
        const color =
          COLORS.fireworksFestive[Math.floor(Math.random() * COLORS.fireworksFestive.length)];
        onShoot(event.point.clone(), color);
      }}
    >
      <planeGeometry args={[100, 100]} />
      <meshBasicMaterial transparent opacity={0} depthWrite={false} />
    </mesh>
  );
};

export default SceneInteraction;
