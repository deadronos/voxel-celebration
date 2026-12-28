import React from 'react';
import { describe, expect, it } from 'vitest';
import ReactThreeTestRenderer from '@react-three/test-renderer';
import { AuroraSky } from '@/components/AuroraSky';
import type { Mesh, ShaderMaterial, SphereGeometry } from 'three';

describe('AuroraSky', () => {
  it('creates a mesh with expected sphere tessellation, ShaderMaterial, and uniforms', async () => {
    const renderer = await ReactThreeTestRenderer.create(<AuroraSky />);

    const mesh = renderer.scene.findByType('Mesh');
    const meshObj = mesh.instance as unknown as Mesh;
    const geometry = meshObj.geometry as unknown as SphereGeometry;
    expect(geometry.parameters).toMatchObject({
      radius: 1,
      widthSegments: 32,
      heightSegments: 24,
    });
    const material = meshObj.material as unknown as ShaderMaterial & {
      uniforms?: Record<string, { value: unknown }>;
    };

    expect(material.uniforms).toBeTruthy();
    expect(material.uniforms?.uTime).toBeTruthy();
    expect(material.uniforms?.uColor1).toBeTruthy();
    expect(material.uniforms?.uColor2).toBeTruthy();
    expect(material.uniforms?.uColor3).toBeTruthy();

    await renderer.unmount();
  });

  it('updates uTime on frame advances', async () => {
    const renderer = await ReactThreeTestRenderer.create(<AuroraSky />);
    const mesh = renderer.scene.findByType('Mesh');
    const meshObj = mesh.instance as unknown as Mesh;
    const material = meshObj.material as unknown as ShaderMaterial & {
      uniforms: { uTime: { value: number } };
    };

    material.uniforms.uTime.value = 123;

    await ReactThreeTestRenderer.act(async () => {
      await renderer.advanceFrames(2, 0.5);
    });

    expect(material.uniforms.uTime.value).not.toBe(123);
    await renderer.unmount();
  });

  it('samples seamless 3D direction-based noise instead of seam-prone vUv.x', async () => {
    const renderer = await ReactThreeTestRenderer.create(<AuroraSky />);
    const mesh = renderer.scene.findByType('Mesh');
    const meshObj = mesh.instance as unknown as Mesh;
    const material = meshObj.material as unknown as ShaderMaterial;

    expect(material.fragmentShader).toContain('normalize(vPosition)');
    expect(material.fragmentShader).toContain('snoise(vec3');
    expect(material.fragmentShader).toContain('smoothstep(0.36, 0.62, elevation)');
    expect(material.fragmentShader).not.toContain('vUv.x');
    expect(material.fragmentShader).not.toContain('vUv *');

    await renderer.unmount();
  });
});
