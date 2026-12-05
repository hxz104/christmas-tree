import * as THREE from 'three';
import {
  SKY_VERT,
  SKY_FRAG,
  STARFIELD_VERT,
  STARFIELD_FRAG,
  CURTAIN_VERT,
  CURTAIN_FRAG,
} from '../effects/AuroraShader.js';
import { COLOR, particleTint, rgb } from '../config/colors.js';

/**
 * The whole environment is deliberately minimal: a navy gradient dome, a soft
 * halo, faint aurora veils, a handful of far stars and drifting ice dust.
 * No mountains, no forest, no second tree.
 */
export class SceneManager {
  constructor(renderer, quality) {
    this.quality = quality;
    this.scene = new THREE.Scene();
    this.uniformsToResize = [];

    this._buildSky();
    this._buildStarfield();
    this._buildCurtains();
    this._buildAmbientDust();
  }

  _buildSky() {
    const geometry = new THREE.SphereGeometry(90, 40, 24);
    this.skyMaterial = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      uniforms: {
        uTop: { value: COLOR.deepOcean.clone().multiplyScalar(0.55) },
        uBottom: { value: COLOR.midnight.clone().multiplyScalar(0.42) },
        uHalo: { value: COLOR.aurora.clone() },
        uHaloStrength: { value: 0.46 },
        uTime: { value: 0 },
      },
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });

    this.sky = new THREE.Mesh(geometry, this.skyMaterial);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -10;
    this.scene.add(this.sky);
  }

  _buildStarfield() {
    const count = 900;
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const colors = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      const radius = 34 + Math.random() * 22;
      const theta = Math.random() * Math.PI * 2;
      const cosPhi = Math.random() * 1.7 - 0.7;
      const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));

      positions[i * 3] = radius * sinPhi * Math.cos(theta);
      positions[i * 3 + 1] = radius * cosPhi;
      positions[i * 3 + 2] = radius * sinPhi * Math.sin(theta);

      sizes[i] = 0.7 + Math.pow(Math.random(), 3) * 2.6;
      phases[i] = Math.random();
      const tint = particleTint(Math.random);
      const [r, g, b] = rgb(tint, 1);
      colors[i * 3] = r;
      colors[i * 3 + 1] = g;
      colors[i * 3 + 2] = b;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));

    this.starMaterial = new THREE.ShaderMaterial({
      vertexShader: STARFIELD_VERT,
      fragmentShader: STARFIELD_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0.85 },
        uPixelRatio: { value: 1 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });

    this.stars = new THREE.Points(geometry, this.starMaterial);
    this.stars.frustumCulled = false;
    this.stars.renderOrder = -8;
    this.uniformsToResize.push(this.starMaterial.uniforms.uPixelRatio);
    this.scene.add(this.stars);
  }

  _buildCurtains() {
    const geometry = new THREE.PlaneGeometry(96, 30, 1, 1);
    this.curtains = [];

    const configs = [
      { x: -10, y: 12, z: -40, opacity: 0.09, a: 'glacial', b: 'aurora' },
      { x: 14, y: 16, z: -46, opacity: 0.06, a: 'aurora', b: 'ice' },
    ];

    for (const config of configs) {
      const material = new THREE.ShaderMaterial({
        vertexShader: CURTAIN_VERT,
        fragmentShader: CURTAIN_FRAG,
        uniforms: {
          uTime: { value: 0 },
          uOpacity: { value: config.opacity },
          uColA: { value: COLOR[config.a].clone().multiplyScalar(0.7) },
          uColB: { value: COLOR[config.b].clone().multiplyScalar(0.5) },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        fog: false,
      });

      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(config.x, config.y, config.z);
      mesh.frustumCulled = false;
      mesh.renderOrder = -6;
      this.curtains.push(mesh);
      this.scene.add(mesh);
    }
  }

  _buildAmbientDust() {
    const count = this.quality.mobile ? 220 : 340;
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const colors = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      const radius = 3 + Math.random() * 13;
      const angle = Math.random() * Math.PI * 2;
      positions[i * 3] = Math.cos(angle) * radius;
      positions[i * 3 + 1] = -2 + Math.random() * 19;
      positions[i * 3 + 2] = Math.sin(angle) * radius;

      sizes[i] = 0.7 + Math.random() * 1.7;
      phases[i] = Math.random();
      const [r, g, b] = rgb(Math.random() < 0.6 ? 'ice' : 'glacial', 1);
      colors[i * 3] = r;
      colors[i * 3 + 1] = g;
      colors[i * 3 + 2] = b;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));

    this.dustMaterial = new THREE.ShaderMaterial({
      vertexShader: STARFIELD_VERT,
      fragmentShader: STARFIELD_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0.5 },
        uPixelRatio: { value: 1 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });

    this.dust = new THREE.Points(geometry, this.dustMaterial);
    this.dust.frustumCulled = false;
    this.dust.renderOrder = -4;
    this.uniformsToResize.push(this.dustMaterial.uniforms.uPixelRatio);
    this.scene.add(this.dust);
  }

  resize(width, height, pixelRatio) {
    for (const uniform of this.uniformsToResize) uniform.value = pixelRatio;
  }

  update(dt, time) {
    this.skyMaterial.uniforms.uTime.value = time;
    this.starMaterial.uniforms.uTime.value = time;
    this.dustMaterial.uniforms.uTime.value = time;
    for (const curtain of this.curtains) curtain.material.uniforms.uTime.value = time;

    this.dust.rotation.y = time * 0.008;
    this.stars.rotation.y = time * 0.0022;
  }

  dispose() {
    this.scene.traverse((child) => {
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        const materials = Array.isArray(child.material) ? child.material : [child.material];
        materials.forEach((material) => material.dispose?.());
      }
    });
  }
}
