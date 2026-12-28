import { describe, expect, it, vi } from 'vitest';
import ReactThreeTestRenderer from '@react-three/test-renderer';
import type { BufferGeometry, Points, ShaderMaterial } from 'three';
import { Snowfall } from '@/components/Snowfall';

describe('Snowfall', () => {
  it('creates a Points with geometry attributes (happy path)', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);

    const renderer = await ReactThreeTestRenderer.create(<Snowfall />);

    const pointsNode = renderer.scene.findByType('Points');
    const points = pointsNode.instance as unknown as Points;
    const geometry = points.geometry as unknown as BufferGeometry;

    expect(geometry.getAttribute('position')).toBeTruthy();
    expect(geometry.getAttribute('speed')).toBeTruthy();
    expect(geometry.getAttribute('aSize')).toBeTruthy();

    await renderer.unmount();
  });

  it('updates the shader time uniform and syncs uPixelRatio with fallback to 1 (range removed)', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.25);

    const renderer = await ReactThreeTestRenderer.create(<Snowfall />);
    const pointsNode = renderer.scene.findByType('Points');
    const points = pointsNode.instance as unknown as Points;
    const material = points.material as unknown as ShaderMaterial & {
      uniforms: { time: { value: number }; uPixelRatio: { value: number }; range?: unknown };
      vertexShader: string;
    };

    expect(material.uniforms.range).toBeUndefined();
    expect(material.vertexShader).not.toContain('uniform float range;');
    expect(material.uniforms.uPixelRatio).toBeDefined();
    expect(material.vertexShader).toContain('uniform float uPixelRatio;');

    material.uniforms.time.value = 123;
    material.uniforms.uPixelRatio.value = 3;

    await ReactThreeTestRenderer.act(async () => {
      await renderer.advanceFrames(2, 0.5);
    });

    expect(material.uniforms.time.value).not.toBe(123);
    // In headless test renderer without a valid positive getPixelRatio(), falls back to 1
    expect(material.uniforms.uPixelRatio.value).toBe(1);
    await renderer.unmount();
  });

  it('exposes uMotionScale uniform set to 1.0 normally and 0.35 when reducedMotion is true', async () => {
    const renderer = await ReactThreeTestRenderer.create(<Snowfall />);
    const points = renderer.scene.findByType('Points').instance as unknown as Points;
    const material = points.material as unknown as ShaderMaterial & {
      uniforms: { uMotionScale: { value: number } };
      vertexShader: string;
    };

    expect(material.vertexShader).toContain('uniform float uMotionScale;');
    expect(material.uniforms.uMotionScale.value).toBeCloseTo(1.0, 5);
    await renderer.unmount();

    const reducedRenderer = await ReactThreeTestRenderer.create(<Snowfall reducedMotion />);
    const reducedPoints = reducedRenderer.scene.findByType('Points').instance as unknown as Points;
    const reducedMaterial = reducedPoints.material as unknown as ShaderMaterial & {
      uniforms: { uMotionScale: { value: number } };
    };
    expect(reducedMaterial.uniforms.uMotionScale.value).toBeCloseTo(0.35, 5);
    await reducedRenderer.unmount();
  });
});
