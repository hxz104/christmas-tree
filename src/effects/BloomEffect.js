import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/**
 * Cinematic bloom. Strength is animated per animation phase so the burst can
 * flare and the final tree can settle into a clean, crisp look.
 */
export class BloomEffect {
  constructor(renderer, scene, camera, quality) {
    this.renderer = renderer;
    this.quality = quality;
    this.baseStrength = quality.bloom.strength;
    this.scale = quality.bloom.scale;

    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(scene, camera));

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(1, 1),
      this.baseStrength,
      quality.bloom.radius,
      quality.bloom.threshold
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this._size = { width: 1, height: 1 };
  }

  setSize(width, height) {
    this._size = { width, height };
    this.composer.setSize(width, height);
    // Render the bloom mip chain below full resolution — cheaper, and the
    // softness is what we want anyway.
    this.bloomPass.setSize(
      Math.max(2, Math.round(width * this.scale)),
      Math.max(2, Math.round(height * this.scale))
    );
  }

  setStrength(value) {
    this.bloomPass.strength = value;
  }

  render() {
    this.composer.render();
  }

  dispose() {
    this.composer.dispose?.();
    this.bloomPass.dispose?.();
  }
}
