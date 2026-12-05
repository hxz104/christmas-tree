import * as THREE from 'three';
import gsap from 'gsap';

import './styles/main.css';

import { detectQuality } from './config/quality.js';
import { RendererManager } from './core/RendererManager.js';
import { SceneManager } from './core/SceneManager.js';
import { CameraController } from './core/CameraController.js';
import { InputController } from './core/InputController.js';
import { AnimationManager } from './core/AnimationManager.js';
import { AudioEngine } from './core/AudioEngine.js';
import { BloomEffect } from './effects/BloomEffect.js';
import { GiftScene } from './scenes/GiftScene.js';
import { AuroraTreeScene } from './scenes/AuroraTreeScene.js';
import { TREE } from './objects/AuroraTree.js';

const GIFT_CENTER = new THREE.Vector3(0, 0.62, 0);

function supportsWebGL2() {
  try {
    const canvas = document.createElement('canvas');
    return !!(window.WebGL2RenderingContext && canvas.getContext('webgl2'));
  } catch {
    return false;
  }
}

class AuroraChristmas {
  constructor() {
    this.container = document.getElementById('stage');
    this.ui = {
      hint: document.getElementById('hint'),
      brand: document.getElementById('brand'),
      sound: document.getElementById('soundToggle'),
      loader: document.getElementById('loader'),
      loaderBar: document.getElementById('loaderBar'),
      fallback: document.getElementById('fallback'),
    };

    this.stage = 'boot';
    this.opened = false;
    this.starPulsing = false;
    this.timeline = null;
    this.bloomState = { mult: 0.95 };
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
  }

  init() {
    if (!supportsWebGL2()) {
      this.ui.loader.classList.add('is-done');
      this.ui.fallback.hidden = false;
      return;
    }

    this.quality = detectQuality();
    this.rendererManager = new RendererManager(this.container, this.quality);
    this.sceneManager = new SceneManager(this.rendererManager.renderer, this.quality);

    const { width, height } = this.rendererManager.size;
    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 220);
    this.camera.position.set(0, 1.1, 6);

    this.cameraController = new CameraController(this.camera, { minRadius: 3.2, maxRadius: 40 });
    this.bloom = new BloomEffect(
      this.rendererManager.renderer,
      this.sceneManager.scene,
      this.camera,
      this.quality
    );

    this.giftScene = new GiftScene(this.sceneManager.scene, this.quality);
    this.treeScene = new AuroraTreeScene(this.sceneManager.scene, this.quality, GIFT_CENTER);

    this.audio = new AudioEngine();

    this.input = new InputController(this.rendererManager.canvas, {
      onRotate: (dx, dy) => this.cameraController.rotateBy(dx, dy),
      onZoom: (ratio) => this.cameraController.zoomBy(ratio),
      onTap: (x, y) => this._onTap(x, y),
    });

    this.animation = new AnimationManager(this.rendererManager.renderer);
    this.animation.add((dt, time) => this._update(dt, time));

    this._registerResize();
    this._bindUI();

    this._applyFraming(this._giftPose(), 0);

    // Pre-compile shaders so the first interactive frame is smooth.
    this.rendererManager.renderer.compile(this.sceneManager.scene, this.camera);
    this.animation.start();

    this.ui.loaderBar.style.width = '100%';
    window.setTimeout(() => {
      this.ui.loader.classList.add('is-done');
      this.ui.hint.classList.add('is-visible');
      this.stage = 'idle';
      this._applyDevHooks();
    }, 620);
  }

  /** Dev-only shortcuts for visual QA: ?final or ?open=1&seek=7 */
  _applyDevHooks() {
    if (!import.meta.env.DEV) return;
    const params = new URLSearchParams(window.location.search);

    if (params.has('final')) {
      this.ui.hint.classList.add('is-hidden');
      this.opened = true;
      this.giftScene.box.state.boxOpacity = 0;
      this.giftScene.box.state.lidOpacity = 0;
      this.giftScene.box.state.ribbonOpacity = 0;
      this.giftScene.box.state.columnOpacity = 0;
      this.giftScene.box.state.scale = 0.8;
      this.treeScene.particles.uniforms.uOpacity.value = 0.95;
      this.treeScene.particles.uniforms.uBurst.value = 1;
      this.treeScene.particles.uniforms.uForm.value = 1;
      this.treeScene.tree.state.progress = 1;
      this.treeScene.tree.state.wave = 0.6;
      this.treeScene.tree.state.waveStrength = 0;
      this.treeScene.tree.star.state.lit = 1;
      this.treeScene.tree.star.state.flare = 0.35;
      this._finish();
      const pose = this._treePose();
      this.cameraController.snapTo({ ...pose });
      return;
    }

    if (params.has('open')) {
      window.setTimeout(() => {
        this._openGift();
        const seek = Number(params.get('seek'));
        if (Number.isFinite(seek) && seek > 0 && this.timeline) {
          this.timeline.pause(seek);
        }
      }, 700);
    }
  }

  /* ------------------------------ framing ------------------------------ */

  _giftPose() {
    const halfFov = (this.camera.fov * Math.PI) / 360;
    const halfHFov = Math.atan(Math.tan(halfFov) * (this.camera.aspect || 1));
    const distance = THREE.MathUtils.clamp(2.05 / Math.tan(halfHFov), 4.3, 7.6);
    return { radius: distance, theta: -0.22, phi: 1.43, targetY: 0.62 };
  }

  _treePose() {
    const radius = this.cameraController.fitRadius({
      height: TREE.height + 1.6,
      radius: TREE.radius * 1.2,
      padding: 1.2,
    });
    return { radius, theta: -0.06, phi: 1.4, targetY: TREE.height * 0.52 };
  }

  _applyFraming(pose, duration) {
    this.cameraController.moveTo({ ...pose, duration });
  }

  _registerResize() {
    this.rendererManager.onResize(({ width, height, pixelRatio }) => {
      const aspect = width / height;
      this.camera.aspect = aspect;
      this.camera.fov = aspect < 0.92 ? 54 : 42;
      this.camera.updateProjectionMatrix();

      this.bloom.setSize(width, height);
      this.treeScene.particles.updateSize(height * pixelRatio, this.camera.fov);
      this.sceneManager.resize(width, height, pixelRatio);
      this.giftScene.setMotesPixelRatio(pixelRatio);

      if (this.stage === 'idle') {
        this._applyFraming(this._giftPose(), 0.3);
      } else if (this.stage === 'final') {
        this._applyFraming(this._treePose(), 0.6);
      }
    });
  }

  _bindUI() {
    this.ui.sound.addEventListener('click', async () => {
      const enabled = await this.audio.toggle();
      this.ui.sound.classList.toggle('is-on', enabled);
      this.ui.sound.setAttribute('aria-pressed', enabled ? 'true' : 'false');
    });

    window.addEventListener('pagehide', () => this._dispose(), { once: true });
  }

  /* ----------------------------- interaction --------------------------- */

  _onTap(x, y) {
    this.pointer.set(x, y);

    if (this.stage === 'idle') {
      this.raycaster.setFromCamera(this.pointer, this.camera);
      if (this.raycaster.intersectObject(this.giftScene.box.hit, false).length) {
        this._openGift();
      }
      return;
    }

    if (this.stage === 'final') {
      this.raycaster.setFromCamera(this.pointer, this.camera);
      if (this.raycaster.intersectObject(this.treeScene.tree.star.hit, false).length) {
        this._pulseStar();
      }
    }
  }

  _openGift() {
    if (this.opened) return;
    this.opened = true;
    this.stage = 'opening';
    this.ui.hint.classList.add('is-hidden');
    this.cameraController.autoRotate = false;
    this.audio.open();
    this._buildTimeline();
  }

  _buildTimeline() {
    const box = this.giftScene.box;
    const state = box.state;
    const tree = this.treeScene.tree;
    const star = tree.star.state;
    const particles = this.treeScene.particles;
    const camera = this.cameraController;

    const tl = gsap.timeline({ defaults: { ease: 'power2.out' } });
    this.timeline = tl;

    /* 1 · the box charges up and trembles */
    tl.to(state, { energy: 1.05, duration: 0.85, ease: 'power2.in' }, 0);
    tl.to(this.bloomState, { mult: 1.18, duration: 0.8 }, 0);
    tl.to(state, { shake: 1, duration: 0.34, ease: 'sine.inOut' }, 0.04);
    tl.to(state, { shake: 0, duration: 0.55, ease: 'sine.out' }, 0.44);
    tl.call(() => camera.addShake(0.62), null, 0.28);

    /* 2 · the silver ribbon loosens and drifts away */
    tl.to(state, { ribbonSpread: 1, duration: 1.5, ease: 'power2.inOut' }, 0.6);
    tl.to(state, { ribbonOpacity: 0, duration: 1.05, ease: 'power1.in' }, 0.82);
    tl.to(state, { glow: 1.0, energy: 1.9, duration: 1.4 }, 0.6);
    tl.to(camera.desired, { radius: 5.3, duration: 2.4, ease: 'power2.inOut' }, 0.4);

    /* 3 · the lid rises */
    tl.to(state, { lidLift: 1.32, duration: 1.8, ease: 'power2.inOut' }, 1.15);
    tl.to(state, { lidTilt: 0.5, lidSpin: 0.9, duration: 2.0, ease: 'power1.inOut' }, 1.15);
    tl.to(state, { lidOpacity: 0, duration: 1.35, ease: 'power1.in' }, 1.95);
    tl.to(camera.desired.target, { y: 1.25, duration: 2.6, ease: 'power2.inOut' }, 1.15);

    /* 4 · a column of light bursts upward */
    tl.to(state, { column: 1, duration: 0.9, ease: 'power3.out' }, 2.3);
    tl.to(state, { columnOpacity: 1, duration: 0.26 }, 2.3);
    tl.to(state, { columnOpacity: 0, duration: 1.1, ease: 'power2.in' }, 3.4);
    tl.call(() => camera.addShake(0.45), null, 2.34);
    tl.to(this.bloomState, { mult: 1.5, duration: 0.5 }, 2.3);

    /* 5 · stardust explodes out of the box */
    tl.to(particles.uniforms.uOpacity, { value: 0.95, duration: 0.4 }, 3.15);
    tl.to(particles.uniforms.uBurst, { value: 1, duration: 1.2, ease: 'power3.out' }, 3.15);
    tl.call(() => this.audio.burst(), null, 3.2);
    tl.to(state, { boxOpacity: 0, duration: 1.2, ease: 'power1.inOut' }, 3.75);
    tl.to(state, { scale: 0.8, duration: 1.8, ease: 'power1.inOut' }, 3.75);

    /* 6 · the camera rises with the particles */
    const treePose = this._treePose();
    tl.to(camera.desired, { radius: treePose.radius, theta: treePose.theta, duration: 4.8, ease: 'power2.inOut' }, 3.7);
    tl.to(camera.desired.target, { y: treePose.targetY, duration: 4.8, ease: 'power2.inOut' }, 3.7);

    /* 7 · the particles curve into the tree, the wireframe draws itself */
    tl.to(particles.uniforms.uForm, { value: 1, duration: 4.4, ease: 'power1.inOut' }, 4.1);
    tl.to(this.bloomState, { mult: 1.14, duration: 2.4 }, 4.0);
    tl.to(tree.state, { progress: 1, duration: 3.6, ease: 'power2.out' }, 4.7);

    /* 8 · the crystal star lights up */
    tl.to(star, { lit: 1, duration: 1.6, ease: 'power2.out' }, 8.55);
    tl.to(star, { flare: 0.6, duration: 0.9, ease: 'power1.out' }, 8.8);
    tl.call(() => this.audio.star(1), null, 8.6);
    tl.to(this.bloomState, { mult: 1.26, duration: 0.55 }, 8.5);
    tl.to(this.bloomState, { mult: 1.0, duration: 1.8 }, 9.1);
    tl.to(star, { flare: 0.26, duration: 1.6, ease: 'power1.inOut' }, 9.7);

    /* 9 · a wave of light travels down every ribbon */
    const wave = { t: 0 };
    tl.to(
      wave,
      {
        t: 1,
        duration: 2.1,
        ease: 'power1.inOut',
        onStart: () => {
          tree.state.waveStrength = 1.0;
        },
        onUpdate: () => {
          tree.state.wave = -0.15 + wave.t * 1.4;
          particles.uniforms.uWaveY.value = THREE.MathUtils.lerp(
            TREE.height + 0.8,
            TREE.baseY - 0.9,
            wave.t
          );
        },
        onComplete: () => {
          tree.state.waveStrength = 0;
          particles.uniforms.uWaveY.value = 999;
        },
      },
      9.15
    );

    tl.call(() => this._finish(), null, 11.4);
  }

  _finish() {
    this.stage = 'final';
    this.cameraController.autoRotate = true;
    this.cameraController.idle = 0;
    this.ui.brand.classList.add('is-visible');
    // Re-fit for the current viewport so the tree is always complete.
    this._applyFraming(this._treePose(), 0.9);
  }

  _pulseStar() {
    if (this.starPulsing || this.stage !== 'final') return;
    this.starPulsing = true;

    const tree = this.treeScene.tree;
    const particles = this.treeScene.particles;
    const wave = { t: 0 };

    gsap.to(wave, {
      t: 1,
      duration: 2.4,
      ease: 'power1.inOut',
      onStart: () => {
        tree.state.waveStrength = 0.85;
      },
      onUpdate: () => {
        tree.state.wave = -0.15 + wave.t * 1.4;
        particles.uniforms.uWaveY.value = THREE.MathUtils.lerp(
          TREE.height + 0.8,
          TREE.baseY - 0.9,
          wave.t
        );
      },
      onComplete: () => {
        tree.state.waveStrength = 0;
        particles.uniforms.uWaveY.value = 999;
        this.starPulsing = false;
      },
    });

    gsap.fromTo(
      tree.star.state,
      { flare: 0.3 },
      { flare: 1.25, duration: 0.55, yoyo: true, repeat: 1, ease: 'sine.inOut' }
    );
    gsap.fromTo(
      this.bloomState,
      { mult: 1.0 },
      { mult: 1.24, duration: 0.6, yoyo: true, repeat: 1, ease: 'sine.inOut' }
    );

    this.audio.star(0.7);
  }

  _update(dt, time) {
    this.sceneManager.update(dt, time);
    this.giftScene.update(dt, time, this.camera);
    this.treeScene.update(dt, time, this.camera);
    this.cameraController.update(dt);
    this.bloom.setStrength(this.quality.bloom.strength * this.bloomState.mult);
    this.bloom.render();
  }

  _dispose() {
    this.timeline?.kill();
    this.animation?.dispose();
    this.input?.dispose();
    this.audio?.dispose();
    this.giftScene?.dispose();
    this.treeScene?.dispose();
    this.bloom?.dispose();
    this.sceneManager?.dispose();
    this.rendererManager?.dispose();
  }
}

const app = new AuroraChristmas();
app.init();

if (import.meta.hot) {
  import.meta.hot.dispose(() => app._dispose());
}
