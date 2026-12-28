import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { DEFAULT_CAMERA_POSITION, DEFAULT_CAMERA_TARGET } from '@/constants';

const { setPositionSpy, setTargetSpy, updateSpy } = vi.hoisted(() => ({
  setPositionSpy: vi.fn(),
  setTargetSpy: vi.fn(),
  updateSpy: vi.fn(),
}));

let lastOrbitControlsProps: Record<string, unknown> | undefined;
vi.mock('@react-three/drei', () => ({
  OrbitControls: React.forwardRef(function MockOrbitControls(
    props: Record<string, unknown>,
    ref: React.ForwardedRef<unknown>
  ) {
    lastOrbitControlsProps = props;
    React.useImperativeHandle(ref, () => ({
      object: { position: { set: setPositionSpy } },
      target: { set: setTargetSpy },
      update: updateSpy,
    }));
    return <div data-testid="orbit-controls" />;
  }),
}));

import SceneControls from '@/SceneControls';

describe('SceneControls', () => {
  it('renders without crashing - happy path', () => {
    const { getByTestId } = render(<SceneControls />);
    expect(getByTestId('orbit-controls')).toBeTruthy();
  });

  it('passes expected OrbitControls props', () => {
    const onInteract = vi.fn();
    render(<SceneControls autoRotate={false} onInteract={onInteract} />);

    expect(lastOrbitControlsProps).toBeDefined();
    expect(lastOrbitControlsProps?.minDistance).toBe(8);
    expect(lastOrbitControlsProps?.maxDistance).toBe(44);
    expect(lastOrbitControlsProps?.autoRotate).toBe(false);
    expect(lastOrbitControlsProps?.autoRotateSpeed).toBe(0.3);
    expect(lastOrbitControlsProps?.onStart).toBe(onInteract);

    const maxPolarAngle = lastOrbitControlsProps?.maxPolarAngle as number;
    expect(maxPolarAngle).toBeCloseTo(Math.PI / 2 - 0.1, 6);
  });

  it('resets camera position and target when resetSignal increments', () => {
    setPositionSpy.mockClear();
    setTargetSpy.mockClear();
    updateSpy.mockClear();

    const { rerender } = render(<SceneControls resetSignal={0} />);
    expect(setPositionSpy).not.toHaveBeenCalled();

    rerender(<SceneControls resetSignal={1} />);
    expect(setPositionSpy).toHaveBeenCalledWith(...DEFAULT_CAMERA_POSITION);
    expect(setTargetSpy).toHaveBeenCalledWith(...DEFAULT_CAMERA_TARGET);
    expect(updateSpy).toHaveBeenCalledTimes(1);

    // Same signal does not reset again
    rerender(<SceneControls resetSignal={1} />);
    expect(updateSpy).toHaveBeenCalledTimes(1);
  });
});
