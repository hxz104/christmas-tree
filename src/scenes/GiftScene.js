import * as THREE from 'three';
import { GiftBox } from '../objects/GiftBox.js';
import { STARFIELD_VERT, STARFIELD_FRAG } from '../effects/AuroraShader.js';
import { rgb } from '../config/colors.js';

/**
 * Scene 01 — the magic gift.
 * The crystal box plus a faint halo of ice motes drifting around it.
 */
export class GiftScene {
  constructor(scene, quality) {
    this.quality = quality;
    this.box = new GiftBox({ quality });
    scene.add(this.box.group);
    this._buildMotes(scene);
  }

  _buildMotes(scene) {
    const count = this.quality.mobile ? 90 : 150;
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const colors = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      const radius = 1.5 + Math.pow(Math.random(), 1.5) * 2.4;
      const angle = Math.random() * Math.PI * 2;
      positions[i * 3] = Math.cos(angle) * radius;
      positions[i * 3 + 1] = 0.62 + (Math.random() - 0.5) * 2.6;
      positions[i * 3 + 2] = Math.sin(angle) * radius;
      sizes[i] = 0.8 + Math.random() * 1.8;
      phases[i] = Math.random();
      const [r, g, b] = rgb(Math.random() < 0.7 ? 'ice' : 'glacial', 1);
      colors[i * 3] = r;
      colors[i * 3 + 1] = g;
      colors[i * 3 + 2] = b;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));

    this.motesMaterial = new THREE.ShaderMaterial({
      vertexShader: STARFIELD_VERT,
      fragmentShader: STARFIELD_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0.55 },
        uPixelRatio: { value: 1 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });

    this.motes = new THREE.Points(geometry, this.motesMaterial);
    this.motes.frustumCulled = false;
    this.motes.renderOrder = -3;
    scene.add(this.motes);
  }

  setMotesPixelRatio(pixelRatio) {
    this.motesMaterial.uniforms.uPixelRatio.value = pixelRatio;
  }

  update(dt, time, camera) {
    this.box.update(time, camera);
    this.motesMaterial.uniforms.uTime.value = time;
    this.motes.rotation.y = time * 0.045;
    this.motesMaterial.uniforms.uOpacity.value = 0.5 * this.box.state.boxOpacity;
  }

  dispose() {
    this.box.dispose();
    this.motes.geometry.dispose();
    this.motesMaterial.dispose();
  }
}
