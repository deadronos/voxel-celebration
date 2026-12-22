import React from 'react';
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';

const observedResolutions: number[] = [];

vi.mock('@react-three/drei', () => ({
  MeshReflectorMaterial: (props: { resolution?: number }) => {
    if (typeof props.resolution === 'number') observedResolutions.push(props.resolution);
    return <div data-testid="mesh-reflector" data-resolution={props.resolution} />;
  },
}));

import { IceLake, LAKE_REFLECT_RESOLUTION } from '@/components/IceLake';

describe('IceLake', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('uses a fixed reflector resolution to prevent MeshReflectorMaterial FBO leaks across DPR changes', () => {
    observedResolutions.length = 0;

    const { getByTestId, rerender } = render(<IceLake />);
    rerender(<IceLake />);
    rerender(<IceLake />);

    expect(getByTestId('mesh-reflector')).toHaveAttribute(
      'data-resolution',
      String(LAKE_REFLECT_RESOLUTION)
    );
    expect(LAKE_REFLECT_RESOLUTION).toBe(256);
    expect(new Set(observedResolutions).size).toBe(1);
  });
});
