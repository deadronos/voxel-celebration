import { useLayoutEffect, useRef, useMemo, useEffect, type FC } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { MAX_FRAME_DELTA } from '@/constants';
import { rocketStore } from '@/utils/rocketStore';
import { stepRocketPosition } from '@/utils/rocket';
import {
  createParticleRingState,
  getExplosionBrightness,
  spawnExplosionParticles,
  spawnTrailParticle,
  type ParticleRingState,
} from '@/utils/fireworks';
import { getSharedBoxGeometry, getVoxelMaterial } from '@/utils/threeCache';

export { getExplosionBrightness };

const MAX_PARTICLES = 8000;
const MAX_ROCKETS = 256;
const MAX_LIGHTS = 4;
const GRAVITY = 9.8 * 0.8;

/**
 * Fireworks particles are simulated on the CPU (positions, scale and HDR
 * colors) and written into the instanced mesh matrices/colors each frame.
 * Only live particles are drawn (`mesh.count`), so the draw stays tiny and
 * behaves consistently across browsers — including Safari/WebKit, which
 * dropped the previous GPU-driven custom shader when rendering through the
 * post-processing composer.
 */
const ParticleMaterial = new THREE.MeshBasicMaterial({
  color: 0xffffff,
  toneMapped: false,
});

const RocketMaterial = getVoxelMaterial({
  emissive: '#ffffff',
  emissiveIntensity: 2,
});

export const FireworksManager: FC = () => {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const rocketMeshRef = useRef<THREE.InstancedMesh>(null);
  const lightRefs = useRef<(THREE.PointLight | null)[]>([]);
  const simTimeRef = useRef(0);
  const hasLiveParticlesRef = useRef(false);
  const hadActiveRocketsRef = useRef(false);

  // Track visual Y positions to avoid mutating props directly
  const yPositionsRef = useRef<Map<string, number>>(new Map());

  // CPU-side particle state (ring buffer)
  const particleStateRef = useRef<ParticleRingState>(createParticleRingState(MAX_PARTICLES));

  const tempRocket = useMemo(() => new THREE.Object3D(), []);
  const tempParticle = useMemo(() => new THREE.Object3D(), []);
  const tempColor = useMemo(() => new THREE.Color(), []);
  const tempExplosionPos = useMemo(() => new THREE.Vector3(), []);

  // Initialize the particle mesh to all-dead state
  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;

    mesh.count = 0;
    const identity = new THREE.Matrix4();
    for (let i = 0; i < MAX_PARTICLES; i++) {
      mesh.setMatrixAt(i, identity);
    }
    mesh.instanceMatrix.needsUpdate = true;

    const state = particleStateRef.current;
    state.startTime.fill(-1000);
  }, []);

  // Explicitly dispose InstancedMesh GPU buffers on unmount
  // (`dispose={null}` protects shared geometry/materials; `mesh.dispose()` only frees instance buffers).
  useEffect(() => {
    const particleMesh = meshRef.current;
    const rocketMesh = rocketMeshRef.current;
    return () => {
      particleMesh?.dispose();
      rocketMesh?.dispose();
    };
  }, []);

  const addExplosion = (position: THREE.Vector3, color: string) => {
    spawnExplosionParticles(particleStateRef.current, position, color, simTimeRef.current);
    hasLiveParticlesRef.current = true;
  };

  const addTrailParticle = (position: THREE.Vector3, color: string) => {
    spawnTrailParticle(particleStateRef.current, position, color, simTimeRef.current);
    hasLiveParticlesRef.current = true;
  };

  useFrame((state, delta) => {
    if (typeof document !== 'undefined' && document.hidden) return;

    const uTime = state.clock.getElapsedTime();
    simTimeRef.current = uTime;

    const rocketMesh = rocketMeshRef.current;
    const particleMesh = meshRef.current;
    if (!rocketMesh || !particleMesh) return;

    const rockets = rocketStore.getRockets();
    const dt = Math.min(Math.max(delta, 0), MAX_FRAME_DELTA);

    // Safety: cap rocket count to buffer size
    const activeCount = Math.min(rockets.length, MAX_ROCKETS);

    // Short-circuit completely when idle (no rockets, no live particles, and cleanup already flushed)
    if (activeCount === 0 && !hadActiveRocketsRef.current && !hasLiveParticlesRef.current) {
      return;
    }

    if (activeCount > 0 || hadActiveRocketsRef.current) {
      rocketMesh.count = activeCount;

      // Process rockets
      for (let i = 0; i < activeCount; i++) {
        const rocket = rockets[i];

        // Get or initialize current Y
        let currentY = yPositionsRef.current.get(rocket.id);
        if (currentY === undefined) {
          currentY = rocket.position.y;
          yPositionsRef.current.set(rocket.id, currentY);
        }

        const { newY, exploded } = stepRocketPosition(currentY, 15, dt, rocket.targetHeight);
        tempRocket.position.set(rocket.position.x, newY, rocket.position.z);
        if (!exploded) addTrailParticle(tempRocket.position, rocket.color);
        yPositionsRef.current.set(rocket.id, newY);

        // Update Matrix
        tempRocket.position.set(rocket.position.x, newY, rocket.position.z);
        tempRocket.scale.set(0.24, 0.56, 0.24);
        tempRocket.updateMatrix();
        rocketMesh.setMatrixAt(i, tempRocket.matrix);

        // Update Color
        tempColor.set(rocket.color);
        rocketMesh.setColorAt(i, tempColor);

        // Sync point lights (limited pool)
        if (i < MAX_LIGHTS) {
          const light = lightRefs.current[i];
          if (light) {
            light.position.set(rocket.position.x, newY, rocket.position.z);
            light.color.set(rocket.color);
            light.intensity = 15;
          }
        }

        if (exploded) {
          tempExplosionPos.set(rocket.position.x, newY, rocket.position.z);
          addExplosion(tempExplosionPos, rocket.color);
          yPositionsRef.current.delete(rocket.id);
          rocketStore.removeRocket(rocket.id);
        }
      }

      // Hide remaining lights
      for (let i = activeCount; i < MAX_LIGHTS; i++) {
        const light = lightRefs.current[i];
        if (light) light.intensity = 0;
      }

      rocketMesh.instanceMatrix.needsUpdate = true;
      if (rocketMesh.instanceColor) rocketMesh.instanceColor.needsUpdate = true;

      // Cleanup stale entries in yPositionsRef
      if (activeCount === 0 && yPositionsRef.current.size > 0) {
        yPositionsRef.current.clear();
      }

      hadActiveRocketsRef.current = activeCount > 0;
    }

    if (hasLiveParticlesRef.current) {
      // Compact live particles into the instanced draw and update matrices/colors
      const particle = particleStateRef.current;
      let write = 0;
      for (let i = 0; i < MAX_PARTICLES; i++) {
        const startTime = particle.startTime[i];
        if (startTime < 0) continue;

        const age = uTime - startTime;
        const duration = particle.duration[i];
        if (age < 0 || age > duration) continue;

        const progress = age / duration;
        const scale = particle.baseScale[i] * (1 - progress);

        const px = particle.startPosition[i * 3] + particle.velocity[i * 3] * age;
        const py =
          particle.startPosition[i * 3 + 1] +
          particle.velocity[i * 3 + 1] * age -
          0.5 * GRAVITY * age * age;
        const pz = particle.startPosition[i * 3 + 2] + particle.velocity[i * 3 + 2] * age;

        tempParticle.position.set(px, py, pz);
        tempParticle.scale.set(scale, scale, scale);
        tempParticle.updateMatrix();
        particleMesh.setMatrixAt(write, tempParticle.matrix);

        tempColor.setRGB(
          particle.color[i * 3],
          particle.color[i * 3 + 1],
          particle.color[i * 3 + 2],
          THREE.LinearSRGBColorSpace
        );
        particleMesh.setColorAt(write, tempColor);
        write++;
      }

      particleMesh.count = write;
      particleMesh.instanceMatrix.needsUpdate = true;
      if (particleMesh.instanceColor) particleMesh.instanceColor.needsUpdate = true;

      hasLiveParticlesRef.current = write > 0;
    }
  });

  return (
    <>
      <instancedMesh
        ref={meshRef}
        args={[getSharedBoxGeometry(), ParticleMaterial, MAX_PARTICLES]}
        frustumCulled={false}
        dispose={null}
      />
      <instancedMesh
        ref={rocketMeshRef}
        args={[getSharedBoxGeometry(), RocketMaterial, MAX_ROCKETS]}
        frustumCulled={false}
        dispose={null}
      />
      {Array.from({ length: MAX_LIGHTS }).map((_, i) => (
        <pointLight
          key={i}
          ref={(el) => {
            lightRefs.current[i] = el;
          }}
          distance={10}
          decay={2}
          intensity={0}
        />
      ))}
    </>
  );
};
