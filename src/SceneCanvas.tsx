import { Suspense, useCallback, useEffect, useRef, useState, lazy } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { Vector3 } from 'three';

import { DynamicResScaler } from './components/DynamicResScaler';
import { COLORS, DEFAULT_CAMERA_POSITION, WORLD_OFFSET_Y } from './constants';
import { pickShellShape, type ExplosionShape } from './utils/fireworks';
import { rocketStore, type AddRocketOptions } from './utils/rocketStore';
import { soundEngine } from './utils/soundEngine';

const SceneWorld = lazy(() => import('./SceneWorld'));
const SceneAtmosphere = lazy(() => import('./SceneAtmosphere'));
const SceneLanterns = lazy(() => import('./SceneLanterns'));
const ScenePostProcessing = lazy(() => import('./ScenePostProcessing'));
const SceneControls = lazy(() => import('./SceneControls'));
const FireworksManager = lazy(() =>
  import('./components/FireworksManager').then((module) => ({ default: module.FireworksManager }))
);
const SceneInteraction = lazy(() => import('./components/SceneInteraction'));

type IdleDeadline = { timeRemaining: () => number; didTimeout: boolean };
type IdleCallbackHandle = number;
type IdleWindow = Window & {
  requestIdleCallback?: (
    callback: (deadline: IdleDeadline) => void,
    options?: { timeout: number }
  ) => IdleCallbackHandle;
  cancelIdleCallback?: (handle: IdleCallbackHandle) => void;
};

const IDLE_DEADLINE_MS = 300;

export const scheduleIdle = (callback: () => void, delay: number): (() => void) => {
  if (typeof window === 'undefined') {
    callback();
    return () => {};
  }

  const win = window as IdleWindow;
  let idleHandle: IdleCallbackHandle | undefined;
  let cancelled = false;

  const timerHandle = window.setTimeout(() => {
    if (cancelled) return;
    if (win.requestIdleCallback) {
      idleHandle = win.requestIdleCallback(
        () => {
          if (!cancelled) callback();
        },
        { timeout: Math.min(delay, IDLE_DEADLINE_MS) }
      );
    } else {
      callback();
    }
  }, delay);

  return () => {
    cancelled = true;
    window.clearTimeout(timerHandle);
    if (idleHandle !== undefined) {
      win.cancelIdleCallback?.(idleHandle);
    }
  };
};

function FirstPaintGround() {
  return (
    <mesh position={[0, WORLD_OFFSET_Y - 0.5, 0]} receiveShadow>
      <boxGeometry args={[80, 1, 80]} />
      <meshStandardMaterial color="#151d33" />
    </mesh>
  );
}

function WebGLContextListener({ onChange }: { onChange: (lost: boolean) => void }) {
  const gl = useThree((state) => state.gl);

  useEffect(() => {
    const canvas = gl.domElement;

    const handleLost = (event: Event) => {
      event.preventDefault();
      onChange(true);
    };

    const handleRestored = () => {
      onChange(false);
    };

    canvas.addEventListener('webglcontextlost', handleLost, { passive: false });
    canvas.addEventListener('webglcontextrestored', handleRestored);

    return () => {
      canvas.removeEventListener('webglcontextlost', handleLost);
      canvas.removeEventListener('webglcontextrestored', handleRestored);
    };
  }, [gl, onChange]);

  return null;
}

function ShadowMapController({
  enableShadows,
  bakeVersion,
}: {
  enableShadows: boolean;
  bakeVersion: number;
}) {
  const gl = useThree((state) => state.gl);

  useEffect(() => {
    gl.shadowMap.autoUpdate = false;
  }, [gl]);

  useEffect(() => {
    if (enableShadows && bakeVersion > 0) {
      gl.shadowMap.autoUpdate = false;
      gl.shadowMap.needsUpdate = true;
    }
  }, [gl, enableShadows, bakeVersion]);

  return null;
}

type SceneProps = {
  enableWorld: boolean;
  enableAtmosphere: boolean;
  enableLanterns: boolean;
  enableFireworks: boolean;
  enablePostProcessing: boolean;
  contextLost: boolean;
  seed?: number;
  autoRotate: boolean;
  reducedMotion: boolean;
  cameraResetSignal: number;
  finaleSignal: number;
  launchSignal: number;
  onWorldReady: () => void;
  onFirstInteract?: () => void;
};

function Scene({
  enableWorld,
  enableAtmosphere,
  enableLanterns,
  enableFireworks,
  enablePostProcessing,
  contextLost,
  seed,
  autoRotate,
  reducedMotion,
  cameraResetSignal,
  finaleSignal,
  launchSignal,
  onWorldReady,
  onFirstInteract,
}: SceneProps) {
  const enableShadows = enableWorld && !contextLost;
  const contextLostRef = useRef(contextLost);
  const salvoTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const onWorldReadyRef = useRef(onWorldReady);
  const lastHandledLaunchRef = useRef(launchSignal);
  const lastHandledFinaleRef = useRef(finaleSignal);
  const [shadowBakeVersion, setShadowBakeVersion] = useState(0);

  useEffect(() => {
    onWorldReadyRef.current = onWorldReady;
  }, [onWorldReady]);

  const clearSalvoTimers = useCallback(() => {
    salvoTimersRef.current.forEach((timerId) => clearTimeout(timerId));
    salvoTimersRef.current.clear();
  }, []);

  useEffect(() => {
    return () => {
      clearSalvoTimers();
    };
  }, [clearSalvoTimers]);

  useEffect(() => {
    contextLostRef.current = contextLost;
    if (contextLost) {
      clearSalvoTimers();
      rocketStore.clear();
    }
  }, [clearSalvoTimers, contextLost]);

  const handleWorldReady = useCallback(() => {
    setShadowBakeVersion((v) => v + 1);
    onWorldReadyRef.current();
  }, []);

  const handleDetonate = useCallback((worldX: number, isMega: boolean, shape: ExplosionShape) => {
    soundEngine.playBurst(worldX, isMega, shape);
  }, []);

  const handleShootRocket = useCallback(
    (pos: Vector3, color: string, options?: AddRocketOptions) => {
      if (contextLostRef.current || (typeof document !== 'undefined' && document.hidden)) return;

      if (options?.tier === 'mega') {
        const origin = pos.clone();
        const secondaryColor = options.secondaryColor ?? '#00ffff';
        const heroShape = options.shape ?? 'double-ring';

        // t = 0ms: center mega hero shell
        soundEngine.playLaunch(origin.x, true);
        rocketStore.addRocket(origin, color, {
          ...options,
          tier: 'mega',
          shape: heroShape,
          secondaryColor,
          driftX: 0,
          driftZ: 0,
          targetHeight: options.targetHeight ?? 15 + Math.random() * 2,
        });

        const scheduleCompanion = (delayMs: number, spawn: () => void) => {
          const timerId = setTimeout(() => {
            salvoTimersRef.current.delete(timerId);
            if (contextLostRef.current || (typeof document !== 'undefined' && document.hidden)) {
              return;
            }
            spawn();
          }, delayMs);
          salvoTimersRef.current.add(timerId);
        };

        // t = 140ms: left companion mega shell
        scheduleCompanion(140, () => {
          soundEngine.playLaunch(origin.x, true);
          rocketStore.addRocket(origin.clone(), secondaryColor, {
            tier: 'mega',
            shape: Math.random() > 0.5 ? 'strobe' : 'peony',
            secondaryColor: color,
            driftX: -2.2,
            driftZ: -0.4,
            targetHeight: 12.5 + Math.random() * 2,
          });
        });

        // t = 280ms: right companion mega shell
        scheduleCompanion(280, () => {
          soundEngine.playLaunch(origin.x, true);
          rocketStore.addRocket(origin.clone(), '#ffd166', {
            tier: 'mega',
            shape: Math.random() > 0.5 ? 'willow' : 'strobe',
            secondaryColor: color,
            driftX: 2.2,
            driftZ: 0.4,
            targetHeight: 12.5 + Math.random() * 2,
          });
        });

        return;
      }

      soundEngine.playLaunch(pos.x, false);
      rocketStore.addRocket(pos, color, options);
    },
    []
  );

  // Keyboard / HUD single rocket launch trigger
  useEffect(() => {
    if (launchSignal <= lastHandledLaunchRef.current) {
      return;
    }
    lastHandledLaunchRef.current = launchSignal;

    const x = (Math.random() - 0.5) * 20;
    const z = (Math.random() - 0.5) * 12;
    const color =
      COLORS.fireworksFestive[Math.floor(Math.random() * COLORS.fireworksFestive.length)];
    handleShootRocket(new Vector3(x, WORLD_OFFSET_Y, z), color);
  }, [handleShootRocket, launchSignal]);

  // Grand finale staggered volley fanning across [-10, 10] culminating in 2-3 center mega shells
  useEffect(() => {
    if (finaleSignal <= lastHandledFinaleRef.current) {
      return;
    }
    lastHandledFinaleRef.current = finaleSignal;

    if (contextLostRef.current || (typeof document !== 'undefined' && document.hidden)) {
      return;
    }

    const fanShells = 5;
    const megaShells = 3;

    const scheduleShell = (delayMs: number, spawn: () => void) => {
      if (delayMs === 0) {
        spawn();
        return;
      }
      const timerId = setTimeout(() => {
        salvoTimersRef.current.delete(timerId);
        if (contextLostRef.current || (typeof document !== 'undefined' && document.hidden)) {
          return;
        }
        spawn();
      }, delayMs);
      salvoTimersRef.current.add(timerId);
    };

    for (let i = 0; i < fanShells; i++) {
      const t = fanShells > 1 ? i / (fanShells - 1) : 0.5;
      const x = -10 + t * 20;
      const z = (Math.random() - 0.5) * 6;
      const color = COLORS.fireworksFestive[i % COLORS.fireworksFestive.length];
      const delayMs = i * 140;
      scheduleShell(delayMs, () => {
        handleShootRocket(new Vector3(x, WORLD_OFFSET_Y, z), color, {
          shape: pickShellShape(Math.random),
          targetHeight: 10.5 + Math.random() * 3.5,
        });
      });
    }

    for (let i = 0; i < megaShells; i++) {
      const [color, secondaryColor] = COLORS.megaFireworks[i % COLORS.megaFireworks.length];
      const x = (i - 1) * 3.2;
      const z = (i - 1) * 0.5;
      const delayMs = 760 + i * 200;
      scheduleShell(delayMs, () => {
        soundEngine.playLaunch(x, true);
        rocketStore.addRocket(new Vector3(x, WORLD_OFFSET_Y, z), color, {
          tier: 'mega',
          shape: pickShellShape(Math.random, 'mega'),
          secondaryColor,
          driftX: (i - 1) * 1.1,
          driftZ: 0,
          targetHeight: 13.5 + Math.random() * 2.5,
        });
      });
    }
  }, [finaleSignal, handleShootRocket]);

  return (
    <>
      <ShadowMapController enableShadows={enableShadows} bakeVersion={shadowBakeVersion} />
      <color attach="background" args={['#050510']} />

      {!contextLost && <DynamicResScaler />}

      <fog attach="fog" args={['#060716', 26, 58]} />

      <ambientLight intensity={0.55} color="#4e5d99" />
      <hemisphereLight intensity={0.72} groundColor="#141e38" color="#8498e8" />
      <directionalLight
        position={[14, 24, 16]}
        intensity={1.15}
        color="#c6d6ff"
        castShadow={enableShadows}
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-26}
        shadow-camera-right={26}
        shadow-camera-top={26}
        shadow-camera-bottom={-26}
        shadow-camera-near={1}
        shadow-camera-far={70}
        shadow-bias={-0.0005}
      />
      <directionalLight position={[-16, 14, 18]} intensity={0.48} color="#8ea8ff" />

      <spotLight
        position={[-20, 30, -20]}
        intensity={3.5}
        color="#44e0ff"
        angle={0.85}
        penumbra={0.6}
        castShadow={false}
      />

      {!enableWorld && <FirstPaintGround />}

      {enableWorld && (
        <Suspense fallback={null}>
          <SceneInteraction onShoot={handleShootRocket} onFirstInteract={onFirstInteract} />
          <SceneWorld
            onShootRocket={handleShootRocket}
            seed={seed}
            paused={contextLost}
            reducedMotion={reducedMotion}
            onWorldReady={handleWorldReady}
          />
        </Suspense>
      )}

      {!contextLost && enableAtmosphere && (
        <Suspense fallback={null}>
          <SceneAtmosphere reducedMotion={reducedMotion} />
        </Suspense>
      )}

      {!contextLost && enableLanterns && (
        <Suspense fallback={null}>
          <SceneLanterns />
        </Suspense>
      )}

      {!contextLost && enableFireworks && (
        <Suspense fallback={null}>
          <FireworksManager reducedMotion={reducedMotion} onDetonate={handleDetonate} />
        </Suspense>
      )}

      {enableWorld && (
        <Suspense fallback={null}>
          <SceneControls
            autoRotate={autoRotate}
            resetSignal={cameraResetSignal}
            onInteract={onFirstInteract}
          />
        </Suspense>
      )}

      {!contextLost && enablePostProcessing && (
        <Suspense fallback={null}>
          <ScenePostProcessing />
        </Suspense>
      )}
    </>
  );
}

export interface SceneCanvasProps {
  seed?: number;
  autoRotate?: boolean;
  reducedMotion?: boolean;
  cameraResetSignal?: number;
  finaleSignal?: number;
  launchSignal?: number;
  onWorldReady?: () => void;
  onFirstInteract?: () => void;
}

export default function SceneCanvas({
  seed,
  autoRotate = true,
  reducedMotion = false,
  cameraResetSignal = 0,
  finaleSignal = 0,
  launchSignal = 0,
  onWorldReady,
  onFirstInteract,
}: SceneCanvasProps) {
  const [enableWorld, setEnableWorld] = useState(false);
  const [enableAtmosphere, setEnableAtmosphere] = useState(false);
  const [enableLanterns, setEnableLanterns] = useState(false);
  const [enableFireworks, setEnableFireworks] = useState(false);
  const [enablePostProcessing, setEnablePostProcessing] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [isWorldReady, setIsWorldReady] = useState(false);

  const onWorldReadyPropRef = useRef(onWorldReady);
  useEffect(() => {
    onWorldReadyPropRef.current = onWorldReady;
  }, [onWorldReady]);

  const handleWorldReady = useCallback(() => {
    setIsWorldReady(true);
    onWorldReadyPropRef.current?.();
  }, []);

  useEffect(() => {
    const cleanup = [
      scheduleIdle(() => setEnableWorld(true), 400),
      scheduleIdle(() => setEnableAtmosphere(true), 700),
      scheduleIdle(() => setEnableLanterns(true), 1000),
      scheduleIdle(() => setEnableFireworks(true), 1300),
      scheduleIdle(() => setEnablePostProcessing(true), 1600),
    ];

    return () => {
      cleanup.forEach((cancel) => cancel());
    };
  }, []);

  useEffect(() => {
    // Start prefetching immediately (next idle tick) so resources are ready
    const cancelPrefetch = scheduleIdle(() => {
      void import('./SceneWorld');
      void import('./SceneAtmosphere');
      void import('./SceneLanterns');
      void import('./ScenePostProcessing');
      void import('./components/FireworksManager');
      void import('./SceneControls');
      void import('./components/SceneInteraction');
    }, 100);

    return cancelPrefetch;
  }, []);

  const revealClass = reducedMotion
    ? 'transition-none'
    : 'transition-opacity duration-500 ease-out';

  return (
    <div className="w-full h-full relative">
      <div
        role="img"
        aria-label="Interactive 3D voxel New Year winter village with fireworks, sky lanterns, and frozen lake"
        className={`w-full h-full ${revealClass} ${isWorldReady ? 'opacity-100' : 'opacity-0'}`}
      >
        <Canvas
          // three >=0.185 deprecated PCFSoftShadowMap (it now falls back to hard
          // PCF shadows); VSM keeps the soft shadow look this scene was built with.
          shadows="variance"
          dpr={1}
          camera={{ position: [...DEFAULT_CAMERA_POSITION], fov: 42 }}
          gl={{
            powerPreference: 'high-performance',
            antialias: true,
          }}
        >
          <WebGLContextListener onChange={setContextLost} />
          <Scene
            enableWorld={enableWorld}
            enableAtmosphere={enableAtmosphere}
            enableLanterns={enableLanterns}
            enableFireworks={enableFireworks}
            enablePostProcessing={enablePostProcessing}
            contextLost={contextLost}
            seed={seed}
            autoRotate={autoRotate}
            reducedMotion={reducedMotion}
            cameraResetSignal={cameraResetSignal}
            finaleSignal={finaleSignal}
            launchSignal={launchSignal}
            onWorldReady={handleWorldReady}
            onFirstInteract={onFirstInteract}
          />
        </Canvas>
      </div>

      {contextLost && (
        <div
          role="alert"
          aria-live="assertive"
          className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 bg-[#050510]/85 text-blue-100 text-sm tracking-[0.25em] uppercase px-6 text-center"
        >
          <p>WebGL context lost. Please reload the page.</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-4 py-2 rounded border border-blue-200/40 bg-blue-950/60 hover:bg-blue-900/70 text-xs tracking-[0.2em] uppercase transition-colors cursor-pointer"
          >
            Reload
          </button>
        </div>
      )}
    </div>
  );
}
