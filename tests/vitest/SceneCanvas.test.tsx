import React from 'react';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { rocketStore, type AddRocketOptions } from '@/utils/rocketStore';
import { RocketData } from '@/types';
import { act } from 'react';

const { sceneWorldPropsHistory, mockShadowMap } = vi.hoisted(() => ({
  sceneWorldPropsHistory: [] as Array<{
    onShootRocket: (pos: THREE.Vector3, color: string, options?: AddRocketOptions) => void;
    paused?: boolean;
    onWorldReady?: () => void;
  }>,
  mockShadowMap: { autoUpdate: true, needsUpdate: false },
}));

// SceneCanvas's children are normally rendered by the R3F reconciler (not into the DOM).
// For focused unit tests, mock R3F's Canvas/useThree so the scene JSX renders in the DOM,
// enabling interaction and event dispatch (e.g., WebGL context lost).
vi.mock('@react-three/fiber', async () => {
  const ReactModule: typeof React = await import('react');

  type ThreeState = {
    gl: {
      domElement: HTMLCanvasElement | null;
      shadowMap: { autoUpdate: boolean; needsUpdate: boolean };
    };
  };
  const ThreeContext = ReactModule.createContext<ThreeState>({
    gl: { domElement: null, shadowMap: mockShadowMap },
  });

  const Canvas = ({ children }: { children?: React.ReactNode }) => {
    const hostRef = ReactModule.useRef<HTMLDivElement | null>(null);
    const domElement = ReactModule.useMemo(() => document.createElement('canvas'), []);

    ReactModule.useLayoutEffect(() => {
      hostRef.current?.appendChild(domElement);
      return () => {
        domElement.remove();
      };
    }, [domElement]);

    return (
      <ThreeContext.Provider value={{ gl: { domElement, shadowMap: mockShadowMap } }}>
        <div>
          <div ref={hostRef} />
          {children}
        </div>
      </ThreeContext.Provider>
    );
  };

  const useThree = <T,>(selector?: (state: ThreeState) => T): T => {
    const state = ReactModule.useContext(ThreeContext);
    return selector ? selector(state) : (state as unknown as T);
  };

  return { Canvas, useThree };
});

// Keep SceneCanvas tests scoped to SceneCanvas behavior: stub out the scene's child modules.
vi.mock('../../src/components/DynamicResScaler', () => ({ DynamicResScaler: () => null }));

vi.mock('../../src/SceneWorld', () => ({
  default: (props: {
    onShootRocket: (pos: THREE.Vector3, color: string, options?: AddRocketOptions) => void;
    paused?: boolean;
    onWorldReady?: () => void;
  }) => {
    sceneWorldPropsHistory.push(props);
    return (
      <div data-testid="scene-world" data-paused={String(Boolean(props.paused))}>
        <button
          type="button"
          onClick={() => {
            props.onShootRocket(new THREE.Vector3(1, 2, 3), '#ff00ff');
          }}
        >
          Shoot
        </button>
        <button
          type="button"
          onClick={() => {
            props.onShootRocket(new THREE.Vector3(0, 1, 0), '#ff3300', {
              tier: 'mega',
              shape: 'double-ring',
              secondaryColor: '#00ffff',
            });
          }}
        >
          ShootMega
        </button>
        <button
          type="button"
          onClick={() => {
            props.onWorldReady?.();
          }}
        >
          WorldReady
        </button>
      </div>
    );
  },
}));

vi.mock('../../src/SceneAtmosphere', () => ({
  default: () => <div data-testid="scene-atmosphere" />,
}));
vi.mock('../../src/SceneLanterns', () => ({ default: () => <div data-testid="scene-lanterns" /> }));
vi.mock('../../src/ScenePostProcessing', () => ({
  default: () => <div data-testid="scene-post" />,
}));
vi.mock('../../src/SceneControls', () => ({ default: () => <div data-testid="scene-controls" /> }));
vi.mock('../../src/components/SceneInteraction', () => ({
  default: () => <div data-testid="scene-interaction" />,
}));

vi.mock('../../src/components/FireworksManager', () => {
  return {
    FireworksManager: () => {
      const [rockets, setRockets] = React.useState<RocketData[]>([]);
      React.useEffect(() => {
        return rocketStore.subscribe(setRockets);
      }, []);
      return (
        <div data-testid="fireworks">
          <div data-testid="rocket-count">{rockets.length}</div>
          <button
            type="button"
            onClick={() => {
              const first = rockets[0];
              if (first) rocketStore.removeRocket(first.id);
            }}
          >
            Remove
          </button>
          {rockets.map((r) => (
            <div key={r.id} data-testid="rocket">
              {r.targetHeight}
            </div>
          ))}
        </div>
      );
    },
  };
});

import SceneCanvas, { scheduleIdle } from '@/SceneCanvas';

const setIdleCallbackCapture = (callbacks: Array<() => void>) => {
  let nextHandle = 1;
  (
    window as Window & { requestIdleCallback?: typeof window.requestIdleCallback }
  ).requestIdleCallback = vi.fn((cb: IdleRequestCallback) => {
    callbacks.push(cb as unknown as () => void);
    return nextHandle++;
  });
  (window as Window & { cancelIdleCallback?: (handle: number) => void }).cancelIdleCallback =
    vi.fn();
};

const unsetIdleCallback = () => {
  Reflect.deleteProperty(window, 'requestIdleCallback');
  Reflect.deleteProperty(window, 'cancelIdleCallback');
};

const flushMicrotasks = async (rounds = 5) => {
  for (let i = 0; i < rounds; i++) {
    await Promise.resolve();
  }
};

describe('scheduleIdle', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('waits for delay before scheduling requestIdleCallback with capped timeout', () => {
    vi.useFakeTimers();
    const callbacks: Array<() => void> = [];
    setIdleCallbackCapture(callbacks);
    const task = vi.fn();

    scheduleIdle(task, 1000);

    vi.advanceTimersByTime(999);
    expect(window.requestIdleCallback).not.toHaveBeenCalled();
    expect(task).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(window.requestIdleCallback).toHaveBeenCalledTimes(1);
    expect(window.requestIdleCallback).toHaveBeenCalledWith(expect.any(Function), { timeout: 300 });
    expect(task).not.toHaveBeenCalled();

    callbacks[0]();
    expect(task).toHaveBeenCalledTimes(1);
  });

  it('cancels before delay without calling requestIdleCallback or callback', () => {
    vi.useFakeTimers();
    const callbacks: Array<() => void> = [];
    setIdleCallbackCapture(callbacks);
    const task = vi.fn();

    const cancel = scheduleIdle(task, 500);
    vi.advanceTimersByTime(200);
    cancel();
    vi.advanceTimersByTime(500);

    expect(window.requestIdleCallback).not.toHaveBeenCalled();
    expect(window.cancelIdleCallback).not.toHaveBeenCalled();
    expect(task).not.toHaveBeenCalled();
  });

  it('cancels after delay by calling cancelIdleCallback with the returned handle and guarding callback', () => {
    vi.useFakeTimers();
    const callbacks: Array<() => void> = [];
    setIdleCallbackCapture(callbacks);
    const task = vi.fn();

    const cancel = scheduleIdle(task, 200);
    vi.advanceTimersByTime(200);
    expect(callbacks).toHaveLength(1);

    cancel();
    expect(window.cancelIdleCallback).toHaveBeenCalledWith(1);

    // Even if browser invokes callback after cancel, guard prevents execution
    callbacks[0]();
    expect(task).not.toHaveBeenCalled();
  });
});

describe('SceneCanvas', () => {
  beforeEach(() => {
    sceneWorldPropsHistory.length = 0;
    mockShadowMap.autoUpdate = true;
    mockShadowMap.needsUpdate = false;
    rocketStore.getRockets().forEach((r) => rocketStore.removeRocket(r.id));
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
  });

  it('schedules staged loading work via staggered setTimeout then requestIdleCallback', () => {
    vi.useFakeTimers();
    const callbacks: Array<() => void> = [];
    setIdleCallbackCapture(callbacks);

    render(<SceneCanvas />);

    // Nothing scheduled immediately on mount before delays elapse
    expect(window.requestIdleCallback).not.toHaveBeenCalled();

    // Prefetch fires at 100ms (index 0)
    vi.advanceTimersByTime(100);
    expect(window.requestIdleCallback).toHaveBeenCalledTimes(1);
    expect(callbacks).toHaveLength(1);

    // Staged hydration callbacks fire at 400, 700, 1000, 1300, 1600ms (indices 1..5)
    vi.advanceTimersByTime(1500);
    expect(window.requestIdleCallback).toHaveBeenCalledTimes(6);
    expect(callbacks).toHaveLength(6);
  });

  it('falls back to setTimeout scheduling when requestIdleCallback is unavailable', () => {
    unsetIdleCallback();
    const setTimeoutSpy = vi
      .spyOn(window, 'setTimeout')
      .mockImplementation(
        ((_handler: TimerHandler, _timeout?: number, ..._args: unknown[]) =>
          1) as unknown as typeof window.setTimeout
      );
    const clearTimeoutSpy = vi.spyOn(window, 'clearTimeout');

    const { unmount } = render(<SceneCanvas />);

    expect(setTimeoutSpy).toHaveBeenCalled();

    unmount();

    expect(clearTimeoutSpy).toHaveBeenCalled();
  });

  it('renders a WebGL canvas', () => {
    const callbacks: Array<() => void> = [];
    setIdleCallbackCapture(callbacks);
    const { container } = render(<SceneCanvas />);

    expect(container.querySelector('canvas')).toBeTruthy();
  });

  it('shows and hides an overlay when the WebGL context is lost/restored and pauses heavy effects', async () => {
    vi.useFakeTimers();
    const callbacks: Array<() => void> = [];
    setIdleCallbackCapture(callbacks);

    const { container, queryByText, queryByTestId, getByRole } = render(<SceneCanvas />);
    const canvas = container.querySelector('canvas');
    if (!canvas) throw new Error('Expected a canvas element');

    expect(queryByText(/WebGL context lost/i)).toBeNull();

    // Advance delays to queue prefetch (0) + staged modules (1..5), then hydrate staged modules.
    act(() => {
      vi.advanceTimersByTime(1600);
    });
    expect(callbacks).toHaveLength(6);

    vi.useRealTimers();
    await act(async () => {
      callbacks.slice(1).forEach((cb) => cb());
      await flushMicrotasks();
    });

    await waitFor(() => {
      expect(queryByTestId('scene-post')).toBeTruthy();
      expect(queryByTestId('fireworks')).toBeTruthy();
      expect(queryByTestId('scene-world')).toHaveAttribute('data-paused', 'false');
    });

    // Queue an active rocket before context loss; it must be cleared on loss and stay gone on restore
    act(() => {
      rocketStore.addRocket(new THREE.Vector3(0, 0, 0), '#ff0000');
    });
    expect(rocketStore.getRockets()).toHaveLength(1);

    fireEvent(canvas, new Event('webglcontextlost', { cancelable: true, bubbles: true }));

    await waitFor(() => {
      expect(queryByText(/WebGL context lost/i)).toBeTruthy();
      expect(getByRole('button', { name: /Reload/i })).toBeTruthy();
      expect(queryByTestId('scene-post')).toBeNull();
      expect(queryByTestId('fireworks')).toBeNull();
      expect(queryByTestId('scene-world')).toHaveAttribute('data-paused', 'true');
      expect(rocketStore.getRockets()).toHaveLength(0);
    });

    // Suppress rocket launches while context is lost
    const lostShoot = sceneWorldPropsHistory[sceneWorldPropsHistory.length - 1].onShootRocket;
    act(() => {
      lostShoot(new THREE.Vector3(1, 2, 3), '#00ffff');
    });
    expect(rocketStore.getRockets()).toHaveLength(0);

    // Keep onShootRocket referentially stable across hydration and contextLost transitions
    expect(sceneWorldPropsHistory.length).toBeGreaterThanOrEqual(2);
    const firstCallback = sceneWorldPropsHistory[0].onShootRocket;
    expect(sceneWorldPropsHistory.every((p) => p.onShootRocket === firstCallback)).toBe(true);

    fireEvent(canvas, new Event('webglcontextrestored', { bubbles: true }));

    await waitFor(() => {
      expect(queryByText(/WebGL context lost/i)).toBeNull();
      expect(queryByTestId('scene-post')).toBeTruthy();
      expect(queryByTestId('fireworks')).toBeTruthy();
      expect(queryByTestId('scene-world')).toHaveAttribute('data-paused', 'false');
    });
    expect(queryByTestId('rocket-count')).toHaveTextContent('0');
  });

  it('adds and removes rockets (happy path + remove-on-empty edge case) and suppresses when hidden', async () => {
    vi.useFakeTimers();
    const callbacks: Array<() => void> = [];
    setIdleCallbackCapture(callbacks);
    vi.spyOn(Math, 'random').mockReturnValueOnce(0.123).mockReturnValueOnce(0);

    const { getByRole, getByTestId, queryAllByTestId } = render(<SceneCanvas />);

    act(() => {
      vi.advanceTimersByTime(1600);
    });
    expect(callbacks).toHaveLength(6);

    vi.useRealTimers();
    // Enable staged features (indices 1..5) without executing the prefetch callback (index 0).
    await act(async () => {
      callbacks.slice(1).forEach((cb) => cb());
      await flushMicrotasks();
    });

    await waitFor(() => {
      expect(getByTestId('scene-world')).toBeTruthy();
      expect(getByTestId('fireworks')).toBeTruthy();
    });

    // Edge case: removing with no rockets should be a no-op.
    getByRole('button', { name: 'Remove' }).click();
    expect(getByTestId('rocket-count')).toHaveTextContent('0');

    // Suppress rocket launch when document is hidden
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    await act(async () => {
      getByRole('button', { name: 'Shoot' }).click();
    });
    expect(getByTestId('rocket-count')).toHaveTextContent('0');

    // Happy path: add a rocket when visible.
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    await act(async () => {
      getByRole('button', { name: 'Shoot' }).click();
    });

    await waitFor(() => {
      expect(getByTestId('rocket-count')).toHaveTextContent('1');
    });
    expect(queryAllByTestId('rocket')).toHaveLength(1);
    expect(queryAllByTestId('rocket')[0]).toHaveTextContent('8');

    // Happy path: remove the rocket.
    await act(async () => {
      getByRole('button', { name: 'Remove' }).click();
    });

    await waitFor(() => {
      expect(getByTestId('rocket-count')).toHaveTextContent('0');
    });
  });

  it('prefetches lazy modules in idle time', async () => {
    vi.useFakeTimers();
    const callbacks: Array<() => void> = [];
    setIdleCallbackCapture(callbacks);

    render(<SceneCanvas />);

    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(callbacks).toHaveLength(1);

    // Index 0 is the prefetch callback scheduled at 100ms in the second useEffect.
    await act(async () => {
      callbacks[0]?.();
      // Let any microtasks from dynamic imports flush.
      await Promise.resolve();
    });
  });

  it('disables shadow autoUpdate on mount, bakes on world ready and restore, and keeps onWorldReady stable', async () => {
    vi.useFakeTimers();
    const callbacks: Array<() => void> = [];
    setIdleCallbackCapture(callbacks);

    const { container, getByRole, queryByTestId } = render(<SceneCanvas />);
    const canvas = container.querySelector('canvas');
    if (!canvas) throw new Error('Expected a canvas element');

    // Disables continuous shadow re-baking on mount without triggering an early bake
    expect(mockShadowMap.autoUpdate).toBe(false);
    expect(mockShadowMap.needsUpdate).toBe(false);

    // Hydrate staged modules (SceneWorld mounts, but hasn't fired onWorldReady yet)
    act(() => {
      vi.advanceTimersByTime(1600);
    });
    vi.useRealTimers();
    await act(async () => {
      callbacks.slice(1).forEach((cb) => cb());
      await flushMicrotasks();
    });

    await waitFor(() => {
      expect(queryByTestId('scene-world')).toBeTruthy();
    });
    expect(mockShadowMap.needsUpdate).toBe(false);

    // Firing onWorldReady triggers a single shadow map bake
    await act(async () => {
      getByRole('button', { name: 'WorldReady' }).click();
    });
    expect(mockShadowMap.autoUpdate).toBe(false);
    expect(mockShadowMap.needsUpdate).toBe(true);

    // Simulate WebGL consuming the bake, then another layout update re-bakes
    mockShadowMap.needsUpdate = false;
    await act(async () => {
      getByRole('button', { name: 'WorldReady' }).click();
    });
    expect(mockShadowMap.needsUpdate).toBe(true);

    // Losing context must not schedule a bake
    mockShadowMap.needsUpdate = false;
    fireEvent(canvas, new Event('webglcontextlost', { cancelable: true, bubbles: true }));
    await waitFor(() => {
      expect(queryByTestId('scene-world')).toHaveAttribute('data-paused', 'true');
    });
    expect(mockShadowMap.needsUpdate).toBe(false);

    // Restoring context re-bakes the static shadow map once
    fireEvent(canvas, new Event('webglcontextrestored', { bubbles: true }));
    await waitFor(() => {
      expect(queryByTestId('scene-world')).toHaveAttribute('data-paused', 'false');
    });
    expect(mockShadowMap.autoUpdate).toBe(false);
    expect(mockShadowMap.needsUpdate).toBe(true);

    // onWorldReady must stay referentially stable across renders/transitions
    expect(sceneWorldPropsHistory.length).toBeGreaterThanOrEqual(2);
    const firstReady = sceneWorldPropsHistory[0].onWorldReady;
    expect(typeof firstReady).toBe('function');
    expect(sceneWorldPropsHistory.every((p) => p.onWorldReady === firstReady)).toBe(true);
  });

  it('bakes shadows after context restoration if onWorldReady fired while context was lost', async () => {
    vi.useFakeTimers();
    const callbacks: Array<() => void> = [];
    setIdleCallbackCapture(callbacks);

    const { container, getByRole, queryByTestId } = render(<SceneCanvas />);
    const canvas = container.querySelector('canvas');
    if (!canvas) throw new Error('Expected a canvas element');

    act(() => {
      vi.advanceTimersByTime(1600);
    });
    vi.useRealTimers();
    await act(async () => {
      callbacks.slice(1).forEach((cb) => cb());
      await flushMicrotasks();
    });

    await waitFor(() => {
      expect(queryByTestId('scene-world')).toBeTruthy();
    });

    // Lose context BEFORE initial onWorldReady fires
    fireEvent(canvas, new Event('webglcontextlost', { cancelable: true, bubbles: true }));
    await waitFor(() => {
      expect(queryByTestId('scene-world')).toHaveAttribute('data-paused', 'true');
    });

    // onWorldReady during context loss must not trigger a bake while shadows are disabled
    await act(async () => {
      getByRole('button', { name: 'WorldReady' }).click();
    });
    expect(mockShadowMap.needsUpdate).toBe(false);

    // Restoring context re-enables shadows and immediately triggers the deferred bake
    fireEvent(canvas, new Event('webglcontextrestored', { bubbles: true }));
    await waitFor(() => {
      expect(queryByTestId('scene-world')).toHaveAttribute('data-paused', 'false');
    });
    expect(mockShadowMap.autoUpdate).toBe(false);
    expect(mockShadowMap.needsUpdate).toBe(true);
  });

  it('launches a 3-rocket staggered fan salvo for mega shots and cancels pending timers on context loss or unmount', async () => {
    vi.useFakeTimers();
    const callbacks: Array<() => void> = [];
    setIdleCallbackCapture(callbacks);

    const { container, unmount } = render(<SceneCanvas />);
    const canvas = container.querySelector('canvas');
    if (!canvas) throw new Error('Expected a canvas element');

    act(() => {
      vi.advanceTimersByTime(1600);
    });
    await act(async () => {
      callbacks.slice(1).forEach((cb) => cb());
      await flushMicrotasks();
    });

    const shoot = sceneWorldPropsHistory[sceneWorldPropsHistory.length - 1].onShootRocket;

    // Trigger mega salvo
    act(() => {
      shoot(new THREE.Vector3(0, 1, 0), '#ff3300', {
        tier: 'mega',
        shape: 'double-ring',
        secondaryColor: '#00ffff',
      });
    });

    // t=0ms: hero shell immediately launched
    expect(rocketStore.getRockets()).toHaveLength(1);
    expect(rocketStore.getRockets()[0].tier).toBe('mega');
    expect(rocketStore.getRockets()[0].driftX).toBe(0);
    expect(rocketStore.getRockets()[0].driftZ).toBe(0);

    // t=140ms: left companion shell
    act(() => {
      vi.advanceTimersByTime(140);
    });
    expect(rocketStore.getRockets()).toHaveLength(2);
    expect(rocketStore.getRockets()[1].driftX).toBeCloseTo(-2.2, 5);
    expect(rocketStore.getRockets()[1].driftZ).toBeCloseTo(-0.4, 5);

    // t=280ms: right companion shell
    act(() => {
      vi.advanceTimersByTime(140);
    });
    expect(rocketStore.getRockets()).toHaveLength(3);
    expect(rocketStore.getRockets()[2].driftX).toBeCloseTo(2.2, 5);
    expect(rocketStore.getRockets()[2].driftZ).toBeCloseTo(0.4, 5);

    // Cancel pending salvo timers on webglcontextlost
    rocketStore.clear();
    act(() => {
      shoot(new THREE.Vector3(0, 1, 0), '#ff3300', { tier: 'mega' });
    });
    expect(rocketStore.getRockets()).toHaveLength(1);

    fireEvent(canvas, new Event('webglcontextlost', { cancelable: true, bubbles: true }));
    expect(rocketStore.getRockets()).toHaveLength(0);

    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(rocketStore.getRockets()).toHaveLength(0);

    // Restore context, fire another salvo, and verify unmount cancels pending timers
    fireEvent(canvas, new Event('webglcontextrestored', { bubbles: true }));
    const mutablePos = new THREE.Vector3(3, 4, 5);
    act(() => {
      shoot(mutablePos, '#ff3300', { tier: 'mega' });
      // Mutating caller's Vector3 after launch must not move companion spawns
      mutablePos.set(999, 999, 999);
    });
    expect(rocketStore.getRockets()).toHaveLength(1);
    expect(rocketStore.getRockets()[0].position.x).toBe(3);

    act(() => {
      vi.advanceTimersByTime(140);
    });
    expect(rocketStore.getRockets()).toHaveLength(2);
    expect(rocketStore.getRockets()[1].position.x).toBe(3);
    expect(rocketStore.getRockets()[1].position.y).toBe(4);
    expect(rocketStore.getRockets()[1].position.z).toBe(5);

    // Flipping document.hidden before the right companion timer fires skips spawning it
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    act(() => {
      vi.advanceTimersByTime(140);
    });
    expect(rocketStore.getRockets()).toHaveLength(2);

    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    rocketStore.clear();
    act(() => {
      shoot(new THREE.Vector3(0, 1, 0), '#ff3300', { tier: 'mega' });
    });
    expect(rocketStore.getRockets()).toHaveLength(1);
    rocketStore.clear();

    unmount();
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(rocketStore.getRockets()).toHaveLength(0);
  });

  it('wraps canvas in role="img", reveals on world ready, and keeps context-lost alert outside role="img"', async () => {
    vi.useFakeTimers();
    const callbacks: Array<() => void> = [];
    setIdleCallbackCapture(callbacks);

    const { container, getByRole, queryByRole } = render(<SceneCanvas />);
    const canvasWrapper = getByRole('img', {
      name: /Interactive 3D voxel New Year winter village/i,
    });
    expect(canvasWrapper.className).toContain('opacity-0');
    expect(canvasWrapper.querySelector('canvas')).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(1600);
    });
    vi.useRealTimers();
    await act(async () => {
      callbacks.slice(1).forEach((cb) => cb());
      await flushMicrotasks();
    });

    await waitFor(() => {
      expect(getByRole('button', { name: 'WorldReady' })).toBeTruthy();
    });
    await act(async () => {
      getByRole('button', { name: 'WorldReady' }).click();
    });
    expect(canvasWrapper.className).toContain('opacity-100');

    const canvas = container.querySelector('canvas')!;
    fireEvent(canvas, new Event('webglcontextlost', { cancelable: true, bubbles: true }));
    await waitFor(() => {
      const alert = queryByRole('alert');
      expect(alert).toBeTruthy();
      expect(canvasWrapper.contains(alert)).toBe(false);
    });
  });

  it('launches a single rocket on launchSignal and a staggered finale volley on finaleSignal', async () => {
    vi.useFakeTimers();
    const callbacks: Array<() => void> = [];
    setIdleCallbackCapture(callbacks);

    const { rerender } = render(<SceneCanvas launchSignal={0} finaleSignal={0} />);
    expect(rocketStore.getRockets()).toHaveLength(0);

    // launchSignal increment shoots 1 rocket
    rerender(<SceneCanvas launchSignal={1} finaleSignal={0} />);
    expect(rocketStore.getRockets()).toHaveLength(1);

    rocketStore.clear();

    // finaleSignal increment schedules 5 fan + 3 mega = 8 rockets over ~1.2s
    rerender(<SceneCanvas launchSignal={1} finaleSignal={1} />);
    expect(rocketStore.getRockets().length).toBeGreaterThanOrEqual(1);

    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(rocketStore.getRockets()).toHaveLength(8);
    expect(rocketStore.getRockets().filter((r) => r.tier === 'mega')).toHaveLength(3);
  });
});
