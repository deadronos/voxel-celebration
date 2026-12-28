import { useRef, type FC } from 'react';
import * as THREE from 'three';
import { COLORS, WORLD_OFFSET_Y } from '@/constants';

const CLICK_MAX_DISTANCE_PX = 5;
const CLICK_MAX_DURATION_MS = 500;

interface PointerDownState {
  pointerId: number;
  x: number;
  y: number;
  time: number;
}

interface SceneInteractionProps {
  onShoot: (pos: THREE.Vector3, color: string) => void;
  onFirstInteract?: () => void;
}

const SceneInteraction: FC<SceneInteractionProps> = ({ onShoot, onFirstInteract }) => {
  const pointerDownRef = useRef<PointerDownState | null>(null);

  return (
    <mesh
      position={[0, WORLD_OFFSET_Y, 0]}
      rotation={[-Math.PI / 2, 0, 0]}
      onPointerDown={(event) => {
        if (event.button !== undefined && event.button !== 0) {
          return;
        }

        const x = event.clientX ?? event.nativeEvent?.clientX ?? 0;
        const y = event.clientY ?? event.nativeEvent?.clientY ?? 0;
        const pointerId = event.pointerId ?? event.nativeEvent?.pointerId ?? 0;

        pointerDownRef.current = {
          pointerId,
          x,
          y,
          time: performance.now(),
        };

        onFirstInteract?.();
      }}
      onPointerUp={(event) => {
        const down = pointerDownRef.current;
        pointerDownRef.current = null;

        if (!down) {
          return;
        }

        const pointerId = event.pointerId ?? event.nativeEvent?.pointerId ?? 0;
        if (pointerId !== down.pointerId) {
          return;
        }

        const x = event.clientX ?? event.nativeEvent?.clientX ?? 0;
        const y = event.clientY ?? event.nativeEvent?.clientY ?? 0;
        const elapsed = performance.now() - down.time;

        if (
          Math.hypot(x - down.x, y - down.y) <= CLICK_MAX_DISTANCE_PX &&
          elapsed <= CLICK_MAX_DURATION_MS
        ) {
          // Pick a random festive color
          const color =
            COLORS.fireworksFestive[Math.floor(Math.random() * COLORS.fireworksFestive.length)];
          onShoot(event.point.clone(), color);
        }
      }}
      onPointerCancel={() => {
        pointerDownRef.current = null;
      }}
      onPointerLeave={() => {
        pointerDownRef.current = null;
      }}
    >
      <planeGeometry args={[100, 100]} />
      <meshBasicMaterial transparent opacity={0} depthWrite={false} />
    </mesh>
  );
};

export default SceneInteraction;
