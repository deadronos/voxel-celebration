import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';

const lanternPositions: Array<readonly [number, number, number]> = [];

vi.mock('@/components/SkyLantern', () => ({
  SkyLantern: ({ position }: { position: readonly [number, number, number] }) => {
    lanternPositions.push(position);
    return <div data-testid="lantern" />;
  },
}));

import SceneLanterns, { SKY_LANTERNS } from '@/SceneLanterns';

describe('SceneLanterns', () => {
  it('renders without crashing - happy path', () => {
    const { container } = render(<SceneLanterns />);
    expect(container.querySelector('group')).toBeTruthy();
  });

  it('renders 8 lanterns at varied positions and altitudes', () => {
    lanternPositions.length = 0;

    render(<SceneLanterns />);

    const unique = Array.from(new Set(lanternPositions.map((p) => p.join(',')))).sort();
    const expected = SKY_LANTERNS.map((p) => p.join(',')).sort();
    expect(unique).toHaveLength(8);
    expect(unique).toEqual(expected);
  });

  it('starts every lantern cleanly above cottage roofs (y >= 9)', () => {
    expect(SKY_LANTERNS.every(([, y]) => y >= 9)).toBe(true);
  });
});
