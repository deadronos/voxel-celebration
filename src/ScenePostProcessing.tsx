import { Bloom, EffectComposer } from '@react-three/postprocessing';

export default function ScenePostProcessing() {
  return (
    <EffectComposer enableNormalPass={false} multisampling={0}>
      <Bloom luminanceThreshold={0.88} mipmapBlur intensity={1.35} radius={0.45} />
    </EffectComposer>
  );
}
