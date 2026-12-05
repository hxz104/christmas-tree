import * as THREE from 'three';
import { DUST_VERT, DUST_FRAG } from './AuroraShader.js';

/**
 * One BufferGeometry + one draw call for all stardust.
 * Every particle stores its birth point, burst vector, tree target and colour,
 * so the gift -> tree transformation is pure GPU interpolation.
 */
export class ParticleSystem {
  constructor({ count, tree, origin, quality, seed = 7 }) {
    this.count = count;
    this.tree = tree;

    const positions = new Float32Array(count * 3);
    const starts = new Float32Array(count * 3);
    const bursts = new Float32Array(count * 3);
    const targets = new Float32Array(count * 3);
    const colorsA = new Float32Array(count * 3);
    const colorsB = new Float32Array(count * 3);
    const flowDirs = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const seeds = new Float32Array(count);
    const types = new Float32Array(count);
    const speeds = new Float32Array(count);
    const twinkles = new Float32Array(count);

    let state = seed >>> 0;
    const rand = () => {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

    const direction = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      const sample = tree.sampleParticle(rand);
      const i3 = i * 3;

      targets[i3] = sample.position.x;
      targets[i3 + 1] = sample.position.y;
      targets[i3 + 2] = sample.position.z;

      // Birth: a small cloud inside the gift box.
      const birthRadius = 0.26 * Math.cbrt(rand());
      const birthTheta = rand() * Math.PI * 2;
      const birthPhi = Math.acos(rand() * 2 - 1);
      starts[i3] = origin.x + Math.sin(birthPhi) * Math.cos(birthTheta) * birthRadius;
      starts[i3 + 1] = origin.y + Math.cos(birthPhi) * birthRadius * 0.8;
      starts[i3 + 2] = origin.z + Math.sin(birthPhi) * Math.sin(birthTheta) * birthRadius;

      // Burst: random direction biased upward, with a few long shots.
      if (rand() < 0.62) {
        direction.set(rand() * 1.6 - 0.8, rand() * 1.3 - 0.05, rand() * 1.6 - 0.8);
      } else {
        direction.set(rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1);
      }
      direction.normalize().multiplyScalar(0.9 + Math.pow(rand(), 1.5) * 3.2);
      bursts[i3] = direction.x;
      bursts[i3 + 1] = direction.y;
      bursts[i3 + 2] = direction.z;

      colorsA[i3] = sample.colorA[0];
      colorsA[i3 + 1] = sample.colorA[1];
      colorsA[i3 + 2] = sample.colorA[2];
      colorsB[i3] = sample.colorB[0];
      colorsB[i3 + 1] = sample.colorB[1];
      colorsB[i3 + 2] = sample.colorB[2];

      flowDirs[i3] = sample.flowDir.x;
      flowDirs[i3 + 1] = sample.flowDir.y;
      flowDirs[i3 + 2] = sample.flowDir.z;

      sizes[i] = sample.size;
      phases[i] = sample.phase;
      seeds[i] = sample.seed;
      types[i] = sample.type;
      speeds[i] = sample.speed;
      twinkles[i] = sample.twinkle;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aStart', new THREE.BufferAttribute(starts, 3));
    geometry.setAttribute('aBurst', new THREE.BufferAttribute(bursts, 3));
    geometry.setAttribute('aTarget', new THREE.BufferAttribute(targets, 3));
    geometry.setAttribute('aColorA', new THREE.BufferAttribute(colorsA, 3));
    geometry.setAttribute('aColorB', new THREE.BufferAttribute(colorsB, 3));
    geometry.setAttribute('aFlowDir', new THREE.BufferAttribute(flowDirs, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    geometry.setAttribute('aType', new THREE.BufferAttribute(types, 1));
    geometry.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    geometry.setAttribute('aTwinkle', new THREE.BufferAttribute(twinkles, 1));
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 4, 0), 16);

    this.uniforms = {
      uTime: { value: 0 },
      uBurst: { value: 0 },
      uForm: { value: 0 },
      uOpacity: { value: 0 },
      uProjScale: { value: 1400 },
      uSizeScale: { value: quality.mobile ? 0.72 : 0.85 },
      uWaveY: { value: 999 },
    };

    this.material = new THREE.ShaderMaterial({
      vertexShader: DUST_VERT,
      fragmentShader: DUST_FRAG,
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      fog: false,
    });

    this.geometry = geometry;
    this.points = new THREE.Points(geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 2;
  }

  setBurst(value) {
    this.uniforms.uBurst.value = value;
  }

  setForm(value) {
    this.uniforms.uForm.value = value;
  }

  setOpacity(value) {
    this.uniforms.uOpacity.value = value;
  }

  setWaveY(value) {
    this.uniforms.uWaveY.value = value;
  }

  updateSize(heightPx, fovDegrees) {
    const scale = heightPx / (2 * Math.tan(THREE.MathUtils.degToRad(fovDegrees) / 2));
    this.uniforms.uProjScale.value = scale;
  }

  update(time) {
    this.uniforms.uTime.value = time;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}
