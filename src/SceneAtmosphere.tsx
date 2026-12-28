import { Cloud, Stars } from '@react-three/drei';

import { AuroraSky } from './components/AuroraSky';
import { Snowfall } from './components/Snowfall';

interface SceneAtmosphereProps {
  reducedMotion?: boolean;
}

export default function SceneAtmosphere({ reducedMotion = false }: SceneAtmosphereProps) {
  return (
    <>
      <AuroraSky />
      <Snowfall reducedMotion={reducedMotion} />
      <Stars
        radius={100}
        depth={60}
        count={8000}
        factor={6}
        saturation={0.9}
        fade
        speed={reducedMotion ? 0.4 : 2}
      />
      <Cloud
        opacity={0.4}
        speed={reducedMotion ? 0.05 : 0.2}
        bounds={[40, 6, 4]}
        segments={30}
        position={[0, 25, -20]}
        color="#221133"
      />
    </>
  );
}
