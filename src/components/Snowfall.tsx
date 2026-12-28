import { useEffect, useMemo, useRef, type FC } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

const SNOW_COUNT = 3000;
const RANGE = 60; // Spread of snow
const REDUCED_MOTION_SCALE = 0.35;

const vertexShader = `
  uniform float time;
  uniform float uPixelRatio;
  uniform float uMotionScale;
  attribute float speed;
  attribute float aSize;
  varying float vOpacity;
  varying float vAngle;

  void main() {
    vec3 pos = position;
    float scaledTime = time * uMotionScale;

    // Vertical motion
    float yOffset = mod(scaledTime * speed, 32.0);
    pos.y -= yOffset;
    if (pos.y < -2.0) pos.y += 32.0;

    // Enhanced swirl/sway motion
    float swirl = scaledTime * 0.4;
    pos.x += sin(swirl + pos.y * 0.2) * 1.5;
    pos.z += cos(swirl * 0.8 + pos.x * 0.2) * 1.5;

    // Additional micro-jitter
    pos.x += sin(scaledTime * 2.0 + float(gl_VertexID)) * 0.1;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    // Crisp fine voxel snowflake size scaled by device pixel ratio
    gl_PointSize = clamp(aSize * (280.0 / -mvPosition.z) * uPixelRatio, 1.5 * uPixelRatio, 6.0 * uPixelRatio);

    // Gentle tumble angle per flake
    vAngle = scaledTime * (0.6 + speed * 0.4) + float(gl_VertexID);

    // Fade out near bottom
    vOpacity = smoothstep(-2.0, 0.0, pos.y);
  }
`;

const fragmentShader = `
  varying float vOpacity;
  varying float vAngle;

  void main() {
    // Crisp rotated square (voxel snowflake) matching the finer voxel world
    vec2 centered = gl_PointCoord - 0.5;
    float s = sin(vAngle);
    float c = cos(vAngle);
    vec2 rotated = vec2(
      centered.x * c - centered.y * s,
      centered.x * s + centered.y * c
    );
    if (abs(rotated.x) > 0.36 || abs(rotated.y) > 0.36) discard;

    gl_FragColor = vec4(0.92, 0.97, 1.0, 0.82 * vOpacity);
  }
`;

interface SnowfallProps {
  reducedMotion?: boolean;
}

export const Snowfall: FC<SnowfallProps> = ({ reducedMotion = false }) => {
  const materialRef = useRef<THREE.ShaderMaterial>(null);

  // Create initial positions and speeds
  const [positions, speeds, sizes] = useMemo(() => {
    const pos = new Float32Array(SNOW_COUNT * 3);
    const spd = new Float32Array(SNOW_COUNT);
    const sz = new Float32Array(SNOW_COUNT);

    for (let i = 0; i < SNOW_COUNT; i++) {
      pos[i * 3] = (Math.random() - 0.5) * RANGE;
      pos[i * 3 + 1] = Math.random() * 30;
      pos[i * 3 + 2] = (Math.random() - 0.5) * RANGE;

      spd[i] = 0.8 + Math.random() * 1.5;
      sz[i] = 0.07 + Math.random() * 0.13;
    }
    return [pos, spd, sz];
  }, []);

  const uniforms = useMemo(
    () => ({
      time: { value: 0 },
      uPixelRatio: { value: 1 },
      uMotionScale: { value: 1.0 },
    }),
    []
  );

  useEffect(() => {
    if (materialRef.current) {
      materialRef.current.uniforms.uMotionScale.value = reducedMotion ? REDUCED_MOTION_SCALE : 1.0;
    }
  }, [reducedMotion]);

  useFrame((state) => {
    if (materialRef.current) {
      materialRef.current.uniforms.time.value = state.clock.getElapsedTime();
      materialRef.current.uniforms.uMotionScale.value = reducedMotion ? REDUCED_MOTION_SCALE : 1.0;
      const rawDpr = state.gl?.getPixelRatio?.();
      materialRef.current.uniforms.uPixelRatio.value =
        typeof rawDpr === 'number' && Number.isFinite(rawDpr) && rawDpr > 0 ? rawDpr : 1;
    }
  });

  return (
    <points>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-speed" args={[speeds, 1]} />
        <bufferAttribute attach="attributes-aSize" args={[sizes, 1]} />
      </bufferGeometry>
      <shaderMaterial
        ref={materialRef}
        vertexShader={vertexShader}
        fragmentShader={fragmentShader}
        transparent
        depthWrite={false}
        uniforms={uniforms}
      />
    </points>
  );
};
