import { useLayoutEffect, useRef, useMemo, useEffect, type FC } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { MAX_FRAME_DELTA } from '@/constants';
import { rocketStore } from '@/utils/rocketStore';
import { stepRocketPosition } from '@/utils/rocket';
import {
  applyCoolingColor,
  computeParticleDisplacement,
  createParticleRingState,
  deactivateParticleAt,
  getExplosionBrightness,
  pickShellShape,
  spawnExplosionParticles,
  spawnTrailParticle,
  type ExplosionShape,
  type ParticleRingState,
} from '@/utils/fireworks';
import {
  getFireworksParticleMaterial,
  getSharedBoxGeometry,
  getVoxelMaterial,
} from '@/utils/threeCache';

export { getExplosionBrightness };

const MAX_PARTICLES = 8000;
const MAX_ROCKETS = 256;
const MAX_LIGHTS = 4;
const STANDARD_ROCKET_SPEED = 15;
const MEGA_ROCKET_SPEED = 17.5;
const TRAIL_INTERVAL = 0.025;
const MAX_TRAIL_SPAWNS_PER_FRAME = 3;

const STANDARD_FLASH_PEAK = 28;
const STANDARD_FLASH_DURATION = 0.65;
const MEGA_FLASH_PEAK = 36;
const MEGA_FLASH_DURATION = 0.9;

interface RocketFlightState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  trailAccumulator: number;
}

interface FlashSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  r: number;
  g: number;
  b: number;
  startTime: number;
  duration: number;
  peakIntensity: number;
}

function createFlashPool(): FlashSlot[] {
  return Array.from({ length: MAX_LIGHTS }, () => ({
    active: false,
    x: 0,
    y: 0,
    z: 0,
    r: 1,
    g: 1,
    b: 1,
    startTime: 0,
    duration: STANDARD_FLASH_DURATION,
    peakIntensity: STANDARD_FLASH_PEAK,
  }));
}

const RocketMaterial = getVoxelMaterial({
  emissive: '#ffffff',
  emissiveIntensity: 2,
});

const REDUCED_MOTION_FLASH_SCALE = 0.35;

export interface FireworksManagerProps {
  reducedMotion?: boolean;
  onDetonate?: (worldX: number, isMega: boolean, shape: ExplosionShape) => void;
}

export const FireworksManager: FC<FireworksManagerProps> = ({
  reducedMotion = false,
  onDetonate,
}) => {
  const reducedMotionRef = useRef(reducedMotion);
  const onDetonateRef = useRef(onDetonate);

  useEffect(() => {
    reducedMotionRef.current = reducedMotion;
  }, [reducedMotion]);

  useEffect(() => {
    onDetonateRef.current = onDetonate;
  }, [onDetonate]);

  const particleMaterial = useMemo(() => getFireworksParticleMaterial(), []);
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const rocketMeshRef = useRef<THREE.InstancedMesh>(null);
  const lightRefs = useRef<(THREE.PointLight | null)[]>([]);
  const simTimeRef = useRef(0);
  const hasLiveParticlesRef = useRef(false);
  const hadActiveRocketsRef = useRef(false);
  const hasActiveFlashesRef = useRef(false);
  const hadActiveFlashesRef = useRef(false);

  // Track visual flight states (position, drift, trail accumulator) without mutating rocket props
  const flightStatesRef = useRef<Map<string, RocketFlightState>>(new Map());

  // Fixed pre-allocated pool of decaying explosion flash point lights
  const flashPoolRef = useRef<FlashSlot[]>(createFlashPool());

  // CPU-side particle state (ring buffer)
  const particleStateRef = useRef<ParticleRingState>(createParticleRingState(MAX_PARTICLES));

  const tempRocket = useMemo(() => new THREE.Object3D(), []);
  const tempParticle = useMemo(() => new THREE.Object3D(), []);
  const tempColor = useMemo(() => new THREE.Color(), []);
  const tempExplosionPos = useMemo(() => new THREE.Vector3(), []);
  const tempDisp = useMemo(() => new THREE.Vector3(), []);
  const activeRocketIds = useMemo(() => new Set<string>(), []);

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
    state.activeCount = 0;
    state.activePos.fill(-1);
  }, []);

  // Explicitly dispose InstancedMesh GPU buffers on unmount
  // (`dispose={null}` protects shared geometry/materials; `mesh.dispose()` only frees instance buffers).
  useEffect(() => {
    const particleMesh = meshRef.current;
    const rocketMesh = rocketMeshRef.current;
    const flightStates = flightStatesRef.current;
    return () => {
      flightStates.clear();
      particleMesh?.dispose();
      rocketMesh?.dispose();
    };
  }, []);

  const triggerFlash = (position: THREE.Vector3, color: string, isMega: boolean, time: number) => {
    const pool = flashPoolRef.current;
    let targetIdx = -1;
    let oldestIdx = 0;
    let oldestStart = Infinity;

    for (let i = 0; i < pool.length; i++) {
      const slot = pool[i];
      if (!slot.active) {
        targetIdx = i;
        break;
      }
      if (slot.startTime < oldestStart) {
        oldestStart = slot.startTime;
        oldestIdx = i;
      }
    }

    const slot = pool[targetIdx !== -1 ? targetIdx : oldestIdx];
    tempColor.set(color);
    slot.active = true;
    slot.x = position.x;
    slot.y = position.y;
    slot.z = position.z;
    slot.r = tempColor.r;
    slot.g = tempColor.g;
    slot.b = tempColor.b;
    slot.startTime = time;
    slot.duration = isMega ? MEGA_FLASH_DURATION : STANDARD_FLASH_DURATION;
    const basePeak = isMega ? MEGA_FLASH_PEAK : STANDARD_FLASH_PEAK;
    slot.peakIntensity = reducedMotionRef.current
      ? basePeak * REDUCED_MOTION_FLASH_SCALE
      : basePeak;
    hasActiveFlashesRef.current = true;
  };

  const addTrailParticle = (position: THREE.Vector3, color: string, isMega: boolean) => {
    spawnTrailParticle(particleStateRef.current, position, color, simTimeRef.current, { isMega });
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
    const activeRocketCount = Math.min(rockets.length, MAX_ROCKETS);

    // Short-circuit completely when idle (no rockets, no live particles, no active flashes, and cleanup flushed)
    if (
      activeRocketCount === 0 &&
      !hadActiveRocketsRef.current &&
      !hasLiveParticlesRef.current &&
      !hasActiveFlashesRef.current &&
      !hadActiveFlashesRef.current
    ) {
      return;
    }

    if (activeRocketCount > 0 || hadActiveRocketsRef.current) {
      rocketMesh.count = activeRocketCount;

      // Process rockets
      for (let i = 0; i < activeRocketCount; i++) {
        const rocket = rockets[i];
        const isMega = rocket.tier === 'mega';
        const speed = isMega ? MEGA_ROCKET_SPEED : STANDARD_ROCKET_SPEED;

        let flight = flightStatesRef.current.get(rocket.id);
        if (flight === undefined) {
          flight = {
            x: rocket.position.x,
            y: rocket.position.y,
            z: rocket.position.z,
            vx: rocket.driftX ?? 0,
            vz: rocket.driftZ ?? 0,
            trailAccumulator: 0,
          };
          flightStatesRef.current.set(rocket.id, flight);
        }

        const { newY, exploded } = stepRocketPosition(flight.y, speed, dt, rocket.targetHeight);
        flight.x += flight.vx * dt;
        flight.y = newY;
        flight.z += flight.vz * dt;

        tempRocket.position.set(flight.x, newY, flight.z);
        tempRocket.rotation.set(Math.atan2(flight.vz, speed), 0, -Math.atan2(flight.vx, speed));
        tempRocket.scale.set(isMega ? 0.3 : 0.24, isMega ? 0.7 : 0.56, isMega ? 0.3 : 0.24);
        tempRocket.updateMatrix();
        rocketMesh.setMatrixAt(i, tempRocket.matrix);

        // Time-accumulator trails with per-frame cap
        if (!exploded) {
          flight.trailAccumulator += dt;
          let spawns = 0;
          while (flight.trailAccumulator >= TRAIL_INTERVAL && spawns < MAX_TRAIL_SPAWNS_PER_FRAME) {
            flight.trailAccumulator -= TRAIL_INTERVAL;
            addTrailParticle(tempRocket.position, rocket.color, isMega);
            spawns++;
          }
          if (flight.trailAccumulator >= TRAIL_INTERVAL) {
            flight.trailAccumulator %= TRAIL_INTERVAL;
          }
        }

        // Update Color
        tempColor.set(rocket.color);
        rocketMesh.setColorAt(i, tempColor);

        if (exploded) {
          tempExplosionPos.set(flight.x, newY, flight.z);
          const shape = rocket.shape ?? pickShellShape(Math.random, rocket.tier);
          spawnExplosionParticles(
            particleStateRef.current,
            tempExplosionPos,
            rocket.color,
            simTimeRef.current,
            {
              shape,
              tier: rocket.tier,
              secondaryColor: rocket.secondaryColor,
            }
          );
          hasLiveParticlesRef.current = true;
          triggerFlash(tempExplosionPos, rocket.color, isMega, simTimeRef.current);
          onDetonateRef.current?.(tempExplosionPos.x, isMega, shape);
          flightStatesRef.current.delete(rocket.id);
          rocketStore.removeRocket(rocket.id);
        }
      }

      rocketMesh.instanceMatrix.needsUpdate = true;
      if (rocketMesh.instanceColor) rocketMesh.instanceColor.needsUpdate = true;

      // Cleanup stale entries in flightStatesRef (including externally removed rockets)
      if (activeRocketCount === 0 && flightStatesRef.current.size > 0) {
        flightStatesRef.current.clear();
      } else if (flightStatesRef.current.size > activeRocketCount) {
        activeRocketIds.clear();
        for (let i = 0; i < activeRocketCount; i++) {
          activeRocketIds.add(rockets[i].id);
        }
        flightStatesRef.current.forEach((_state, id) => {
          if (!activeRocketIds.has(id)) {
            flightStatesRef.current.delete(id);
          }
        });
      }

      hadActiveRocketsRef.current = activeRocketCount > 0;
    }

    // Update decaying explosion flash lights
    if (hasActiveFlashesRef.current || hadActiveFlashesRef.current) {
      const pool = flashPoolRef.current;
      let anyActive = false;

      for (let i = 0; i < MAX_LIGHTS; i++) {
        const slot = pool[i];
        const light = lightRefs.current[i];

        if (!slot.active) {
          if (light) light.intensity = 0;
          continue;
        }

        const age = uTime - slot.startTime;
        if (age < 0) {
          anyActive = true;
          if (light) light.intensity = 0;
          continue;
        }

        const t = age / slot.duration;

        if (t >= 1) {
          slot.active = false;
          if (light) light.intensity = 0;
          continue;
        }

        anyActive = true;
        if (light) {
          light.position.set(slot.x, slot.y, slot.z);
          light.color.setRGB(slot.r, slot.g, slot.b, THREE.LinearSRGBColorSpace);
          light.intensity = slot.peakIntensity * Math.exp(-5.0 * t) * (1 - t);
        }
      }

      hadActiveFlashesRef.current = hasActiveFlashesRef.current;
      hasActiveFlashesRef.current = anyActive;
    }

    if (hasLiveParticlesRef.current) {
      // Compact live particles into the instanced draw and update matrices/colors
      const particle = particleStateRef.current;
      let write = 0;
      let idx = 0;
      while (idx < particle.activeCount) {
        const slot = particle.activeIndices[idx];
        const startTime = particle.startTime[slot];
        const age = uTime - startTime;
        const duration = particle.duration[slot];

        if (startTime < 0 || age > duration) {
          deactivateParticleAt(particle, idx);
          continue;
        }

        if (age < 0) {
          idx++;
          continue;
        }

        const progress = age / duration;
        // Fuller scale curve: holds crisp size through peak before tapering smoothly to 0
        let scaleCurve: number;
        if (progress < 0.12) {
          scaleCurve = 0.85 + 0.25 * (progress / 0.12);
        } else if (progress < 0.55) {
          scaleCurve = 1.1 - 0.15 * ((progress - 0.12) / 0.43);
        } else {
          scaleCurve = 0.95 * Math.pow(1 - (progress - 0.55) / 0.45, 0.85);
        }
        const scale = particle.baseScale[slot] * scaleCurve;
        const o3 = slot * 3;

        computeParticleDisplacement(
          particle.velocity[o3],
          particle.velocity[o3 + 1],
          particle.velocity[o3 + 2],
          age,
          particle.drag[slot],
          particle.gravityScale[slot],
          tempDisp
        );

        tempParticle.position.set(
          particle.startPosition[o3] + tempDisp.x,
          particle.startPosition[o3 + 1] + tempDisp.y,
          particle.startPosition[o3 + 2] + tempDisp.z
        );
        tempParticle.scale.set(scale, scale, scale);
        tempParticle.updateMatrix();
        particleMesh.setMatrixAt(write, tempParticle.matrix);

        applyCoolingColor(
          particle.color[o3],
          particle.color[o3 + 1],
          particle.color[o3 + 2],
          progress,
          age,
          slot,
          particle.twinkle[slot],
          tempColor
        );
        particleMesh.setColorAt(write, tempColor);
        write++;
        idx++;
      }

      particleMesh.count = write;
      particleMesh.instanceMatrix.needsUpdate = true;
      if (particleMesh.instanceColor) particleMesh.instanceColor.needsUpdate = true;

      hasLiveParticlesRef.current = particle.activeCount > 0;
    }
  });

  return (
    <>
      <instancedMesh
        ref={meshRef}
        args={[getSharedBoxGeometry(), particleMaterial, MAX_PARTICLES]}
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
          distance={28}
          decay={2}
          intensity={0}
        />
      ))}
    </>
  );
};
