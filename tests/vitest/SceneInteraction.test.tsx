import { afterEach, describe, expect, it, vi } from 'vitest';
import ReactThreeTestRenderer from '@react-three/test-renderer';
import { Vector3, type Mesh } from 'three';

import SceneInteraction from '@/components/SceneInteraction';

type PointerEventLike = {
  button?: number;
  pointerId?: number;
  clientX?: number;
  clientY?: number;
  point: Vector3;
  stopPropagation: () => void;
};

describe('SceneInteraction', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders a raycastable ground plane at the scene floor', async () => {
    const renderer = await ReactThreeTestRenderer.create(<SceneInteraction onShoot={() => {}} />);

    const meshNode = renderer.scene.find((node) => {
      const instance = node.instance as Mesh | null | undefined;
      return !!instance && instance.isMesh;
    });

    const mesh = meshNode.instance as Mesh;

    expect(mesh.visible).not.toBe(false);
    expect(mesh.position.y).toBe(-2);
    expect(mesh.rotation.x).toBeCloseTo(-Math.PI / 2);

    await renderer.unmount();
  });

  it('fires onShoot on short click without stopping pointerdown propagation and calls onFirstInteract', async () => {
    let now = 100;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const onShoot = vi.fn();
    const onFirstInteract = vi.fn();

    const renderer = await ReactThreeTestRenderer.create(
      <SceneInteraction onShoot={onShoot} onFirstInteract={onFirstInteract} />
    );

    const meshNode = renderer.scene.find((node) => {
      const instance = node.instance as Mesh | null | undefined;
      return !!instance && instance.isMesh;
    });

    const stopPropagation = vi.fn();
    const point = new Vector3(3, -2, 4);

    (meshNode.props.onPointerDown as (e: PointerEventLike) => void)({
      button: 0,
      pointerId: 1,
      clientX: 100,
      clientY: 200,
      point,
      stopPropagation,
    });

    expect(stopPropagation).not.toHaveBeenCalled();
    expect(onFirstInteract).toHaveBeenCalledTimes(1);
    expect(onShoot).not.toHaveBeenCalled();

    now = 250;
    (meshNode.props.onPointerUp as (e: PointerEventLike) => void)({
      button: 0,
      pointerId: 1,
      clientX: 103,
      clientY: 204, // distance = hypot(3, 4) = 5 (within threshold)
      point,
      stopPropagation,
    });

    expect(onShoot).toHaveBeenCalledTimes(1);
    expect(onShoot.mock.calls[0][0]).toEqual(point);

    await renderer.unmount();
  });

  it('ignores drags, long presses, non-primary buttons, mismatched pointers, and cancelled/left pointers', async () => {
    let now = 100;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const onShoot = vi.fn();

    const renderer = await ReactThreeTestRenderer.create(<SceneInteraction onShoot={onShoot} />);
    const meshNode = renderer.scene.find((node) => {
      const instance = node.instance as Mesh | null | undefined;
      return !!instance && instance.isMesh;
    });
    const down = meshNode.props.onPointerDown as (e: PointerEventLike) => void;
    const up = meshNode.props.onPointerUp as (e: PointerEventLike) => void;
    const cancel = meshNode.props.onPointerCancel as () => void;
    const leave = meshNode.props.onPointerLeave as () => void;
    const stopPropagation = vi.fn();
    const point = new Vector3(0, -2, 0);

    // Drag > 5px
    down({ button: 0, pointerId: 1, clientX: 0, clientY: 0, point, stopPropagation });
    now = 200;
    up({ button: 0, pointerId: 1, clientX: 6, clientY: 0, point, stopPropagation });
    expect(onShoot).not.toHaveBeenCalled();

    // Long press > 500ms
    now = 300;
    down({ button: 0, pointerId: 2, clientX: 0, clientY: 0, point, stopPropagation });
    now = 900;
    up({ button: 0, pointerId: 2, clientX: 0, clientY: 0, point, stopPropagation });
    expect(onShoot).not.toHaveBeenCalled();

    // Non-primary button
    now = 1000;
    down({ button: 2, pointerId: 3, clientX: 0, clientY: 0, point, stopPropagation });
    now = 1100;
    up({ button: 2, pointerId: 3, clientX: 0, clientY: 0, point, stopPropagation });
    expect(onShoot).not.toHaveBeenCalled();

    // Mismatched pointerId
    now = 1200;
    down({ button: 0, pointerId: 4, clientX: 0, clientY: 0, point, stopPropagation });
    now = 1300;
    up({ button: 0, pointerId: 5, clientX: 0, clientY: 0, point, stopPropagation });
    expect(onShoot).not.toHaveBeenCalled();

    // Cancelled pointer
    now = 1400;
    down({ button: 0, pointerId: 6, clientX: 0, clientY: 0, point, stopPropagation });
    cancel();
    now = 1500;
    up({ button: 0, pointerId: 6, clientX: 0, clientY: 0, point, stopPropagation });
    expect(onShoot).not.toHaveBeenCalled();

    // Left pointer
    now = 1600;
    down({ button: 0, pointerId: 7, clientX: 0, clientY: 0, point, stopPropagation });
    leave();
    now = 1700;
    up({ button: 0, pointerId: 7, clientX: 0, clientY: 0, point, stopPropagation });
    expect(onShoot).not.toHaveBeenCalled();

    await renderer.unmount();
  });
});
