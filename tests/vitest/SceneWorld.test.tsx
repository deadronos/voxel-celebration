import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { Vector3 } from 'three';
import { WORLD_OFFSET_Y } from '@/constants';

import {
  computeVillageKeyLightPositions,
  generateVillageLayout,
  type VillageLayout,
} from '@/utils/villageLayout';

const houseProps: Array<Record<string, unknown>> = [];
const launchPadProps: Array<Record<string, unknown>> = [];
const staticVillagePropsCalls: Array<{ layout?: VillageLayout }> = [];
const chimneySmokeProps: Array<Record<string, unknown>> = [];
let groundRendered = 0;

vi.mock('@/components/Environment', () => ({
  Ground: () => {
    groundRendered++;
    return <div data-testid="ground" />;
  },
  StaticVillageProps: (props: { layout?: VillageLayout }) => {
    staticVillagePropsCalls.push(props);
    return <div data-testid="static-village-props" />;
  },
}));

vi.mock('@/components/House', () => ({
  default: (props: Record<string, unknown>) => {
    houseProps.push(props);
    return <div data-testid="house" />;
  },
}));

vi.mock('@/components/ChimneySmoke', () => ({
  ChimneySmoke: (props: Record<string, unknown>) => {
    chimneySmokeProps.push(props);
    return <div data-testid="chimney-smoke" />;
  },
}));

vi.mock('@/components/IceLake', () => ({
  IceLake: () => <div data-testid="icelake" />,
}));

vi.mock('@/components/LaunchPad', () => ({
  LaunchPad: (props: Record<string, unknown>) => {
    launchPadProps.push(props);
    return <div data-testid="launchpad" />;
  },
}));

import SceneWorld from '@/SceneWorld';

describe('SceneWorld', () => {
  const mockOnShootRocket = vi.fn();

  it('renders without crashing - happy path', () => {
    const { container } = render(<SceneWorld onShootRocket={mockOnShootRocket} />);
    expect(container.querySelector('group')).toBeTruthy();
  });

  it('renders expected counts and wires translated onShootRocket into houses and launch pads', () => {
    houseProps.length = 0;
    launchPadProps.length = 0;
    staticVillagePropsCalls.length = 0;
    chimneySmokeProps.length = 0;
    groundRendered = 0;

    const callback = vi.fn();
    const { container } = render(<SceneWorld onShootRocket={callback} />);

    // Group wrapper exists at WORLD_OFFSET_Y
    const group = container.querySelector('group');
    expect(group).toBeTruthy();
    expect(group?.getAttribute('position')).toBe(`0,${WORLD_OFFSET_Y},0`);

    expect(groundRendered).toBeGreaterThanOrEqual(1);
    expect(staticVillagePropsCalls).toHaveLength(1);
    const layout = staticVillagePropsCalls[0].layout;
    expect(layout).toBeDefined();

    const uniqHousePos = new Set(houseProps.map((p) => (p.position as number[]).join(',')));
    const uniqLightPos = new Set(layout!.streetLights.map((pos) => pos.join(',')));
    const uniqTreePos = new Set(layout!.trees.map((tree) => tree.position.join(',')));
    const uniqBushPos = new Set(layout!.bushes.map((pos) => pos.join(',')));

    expect(uniqHousePos.size).toBe(5);
    expect(uniqLightPos.size).toBe(5);
    expect(uniqTreePos.size).toBe(6);
    expect(uniqBushPos.size).toBe(6);
    expect(launchPadProps.length).toBeGreaterThanOrEqual(1);

    // Curated village key lights replace per-instance pointLights
    expect(container.querySelectorAll('pointlight')).toHaveLength(3);

    const houseCallback = houseProps[0].onShootRocket as (
      pos: Vector3,
      color: string,
      options?: { tier?: string; shape?: string; secondaryColor?: string }
    ) => void;
    expect(typeof houseCallback).toBe('function');
    expect(houseCallback).not.toBe(callback);
    expect(houseProps.every((p) => p.onShootRocket === houseCallback)).toBe(true);
    expect(launchPadProps.every((p) => p.onShootMega === houseCallback)).toBe(true);
    expect(houseProps.every((p) => p.paused === false)).toBe(true);

    // Calling the translated adapter offsets Y by WORLD_OFFSET_Y without mutating input
    const localPos = new Vector3(3, 7, -4);
    houseCallback(localPos, '#ff00ff');
    expect(callback).toHaveBeenCalledTimes(1);
    const [worldPos, color, opts] = callback.mock.calls[0] as [Vector3, string, unknown];
    expect(worldPos).not.toBe(localPos);
    expect(worldPos.x).toBe(3);
    expect(worldPos.y).toBe(7 + WORLD_OFFSET_Y);
    expect(worldPos.z).toBe(-4);
    expect(color).toBe('#ff00ff');
    expect(opts).toBeUndefined();
    // Original local Vector3 must remain unmutated
    expect(localPos.y).toBe(7);

    // Optional 3rd options argument is forwarded untouched
    const megaOptions = { tier: 'mega', shape: 'double-ring', secondaryColor: '#00ffff' };
    houseCallback(localPos, '#ff3300', megaOptions);
    expect(callback).toHaveBeenCalledTimes(2);
    expect(callback.mock.calls[1][2]).toBe(megaOptions);

    expect(chimneySmokeProps).toHaveLength(1);
    expect((chimneySmokeProps[0].houses as unknown[]).length).toBe(5);
  });

  it('forwards paused prop to all House instances', () => {
    houseProps.length = 0;

    render(<SceneWorld onShootRocket={mockOnShootRocket} paused />);

    expect(houseProps).toHaveLength(5);
    expect(houseProps.every((p) => p.paused === true)).toBe(true);
  });

  it('invokes onWorldReady on mount and seed change, but not when only paused toggles', () => {
    const onWorldReady = vi.fn();
    const { rerender } = render(
      <SceneWorld
        onShootRocket={mockOnShootRocket}
        seed={101}
        paused={false}
        onWorldReady={onWorldReady}
      />
    );
    expect(onWorldReady).toHaveBeenCalledTimes(1);

    rerender(
      <SceneWorld
        onShootRocket={mockOnShootRocket}
        seed={101}
        paused={true}
        onWorldReady={onWorldReady}
      />
    );
    expect(onWorldReady).toHaveBeenCalledTimes(1);

    rerender(
      <SceneWorld
        onShootRocket={mockOnShootRocket}
        seed={202}
        paused={true}
        onWorldReady={onWorldReady}
      />
    );
    expect(onWorldReady).toHaveBeenCalledTimes(2);
  });

  it('positions the 3 key pointLights using computeVillageKeyLightPositions(layout) and shifts on seed change', () => {
    const parsePos = (el: Element) => el.getAttribute('position')?.split(',').map(Number);

    const { container, rerender } = render(
      <SceneWorld onShootRocket={mockOnShootRocket} seed={101} />
    );
    const expected101 = computeVillageKeyLightPositions(generateVillageLayout(101));
    const positions101 = Array.from(container.querySelectorAll('pointlight')).map(parsePos);
    expect(positions101).toEqual(expected101.map((p) => [...p]));

    rerender(<SceneWorld onShootRocket={mockOnShootRocket} seed={202} />);
    const expected202 = computeVillageKeyLightPositions(generateVillageLayout(202));
    const positions202 = Array.from(container.querySelectorAll('pointlight')).map(parsePos);
    expect(positions202).toEqual(expected202.map((p) => [...p]));
    expect(positions202).not.toEqual(positions101);
  });
});
