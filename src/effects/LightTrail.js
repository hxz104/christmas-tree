import * as THREE from 'three';
import { BEAM_VERT, BEAM_FRAG } from './AuroraShader.js';
import { COLOR } from '../config/colors.js';

/**
 * A vertical column of light. Used for the energy that bursts out of the gift
 * box; also reusable for any vertical aurora accent.
 */
export class LightTrail {
  constructor({ height = 11, radiusBottom = 0.5, radiusTop = 0.14, segments = 28 } = {}) {
    const geometry = new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments, 14, true);
    geometry.translate(0, height * 0.5, 0);

    this.material = new THREE.ShaderMaterial({
      vertexShader: BEAM_VERT,
      fragmentShader: BEAM_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
        uInner: { value: COLOR.pearl.clone() },
        uOuter: { value: COLOR.glacial.clone() },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    this.geometry = geometry;
    this.mesh = new THREE.Mesh(geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;

    this.state = { reveal: 0, opacity: 0 };
  }

  update(time) {
    const { reveal, opacity } = this.state;
    this.mesh.visible = opacity > 0.002 && reveal > 0.002;
    if (!this.mesh.visible) return;
    this.material.uniforms.uTime.value = time;
    this.material.uniforms.uOpacity.value = opacity;
    this.mesh.scale.set(1 - 0.35 * reveal, Math.max(0.001, reveal), 1 - 0.35 * reveal);
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}
