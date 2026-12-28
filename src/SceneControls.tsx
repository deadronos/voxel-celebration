import { useEffect, useRef, type ComponentRef } from 'react';
import { OrbitControls } from '@react-three/drei';
import { DEFAULT_CAMERA_POSITION, DEFAULT_CAMERA_TARGET } from '@/constants';

interface SceneControlsProps {
  autoRotate?: boolean;
  resetSignal?: number;
  onInteract?: () => void;
}

export default function SceneControls({
  autoRotate = true,
  resetSignal = 0,
  onInteract,
}: SceneControlsProps) {
  const controlsRef = useRef<ComponentRef<typeof OrbitControls> | null>(null);
  const lastResetRef = useRef(resetSignal);

  useEffect(() => {
    if (resetSignal <= lastResetRef.current) {
      return;
    }
    lastResetRef.current = resetSignal;

    const controls = controlsRef.current;
    if (!controls) {
      return;
    }

    controls.object.position.set(...DEFAULT_CAMERA_POSITION);
    controls.target.set(...DEFAULT_CAMERA_TARGET);
    controls.update();
  }, [resetSignal]);

  return (
    <OrbitControls
      ref={controlsRef}
      maxPolarAngle={Math.PI / 2 - 0.1}
      minDistance={8}
      maxDistance={44}
      autoRotate={autoRotate}
      autoRotateSpeed={0.3}
      onStart={onInteract}
    />
  );
}
