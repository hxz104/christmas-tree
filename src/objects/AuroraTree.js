import * as THREE from 'three';
import { RIBBON_VERT, RIBBON_FRAG } from '../effects/AuroraShader.js';
import { rgb, particleTint } from '../config/colors.js';
import { CrystalStar } from './CrystalStar.js';

const TWO_PI = Math.PI * 2;

export const TREE = {
  baseY: 0,
  height: 9.4,
  radius: 3.3,
};

const TOP_Y = TREE.baseY + TREE.height;

/** Silhouette of the tree: sharp elegant apex, naturally expanding base. */
export function treeProfile(t) {
  const clamped = THREE.MathUtils.clamp(t, 0, 1);
  const body = Math.pow(1 - clamped, 1.04);
  const organic = 1 + 0.03 * Math.sin(clamped * Math.PI * 4.6 + 0.7);
  return TREE.radius * body * organic;
}

function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ------------------------------------------------------------------ *
 * Merged ribbon buffer — every wireframe line and aurora band shares one
 * geometry and one material, so the whole tree is a single draw call.
 * ------------------------------------------------------------------ */
class RibbonBuffer {
  constructor() {
    this.positions = [];
    this.u = [];
    this.v = [];
    this.speed = [];
    this.seed = [];
    this.bright = [];
    this.colorA = [];
    this.colorB = [];
    this.indices = [];
    this.vertexCount = 0;
  }

  addStrip(points, options) {
    const {
      width,
      twistTurns = 0.6,
      twistPhase = 0,
      speed = 1,
      bright = 1,
      seed = Math.random(),
      colorA = 'aurora',
      colorB = 'ice',
    } = options;

    const count = points.length;
    const startVertex = this.vertexCount;
    const tangent = new THREE.Vector3();
    const radial = new THREE.Vector3();
    const side = new THREE.Vector3();
    const perp = new THREE.Vector3();
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const [ar, ag, ab] = rgb(colorA, 1);
    const [br, bg, bb] = rgb(colorB, 1);

    for (let i = 0; i < count; i++) {
      const u = count > 1 ? i / (count - 1) : 0;
      const point = points[i];

      const prev = points[Math.max(0, i - 1)];
      const next = points[Math.min(count - 1, i + 1)];
      tangent.subVectors(next, prev);
      if (tangent.lengthSq() < 1e-9) tangent.set(0, 1, 0);
      tangent.normalize();

      radial.set(point.x, 0, point.z);
      if (radial.lengthSq() < 1e-6) radial.set(1, 0, 0);
      radial.normalize();

      side.crossVectors(tangent, radial);
      if (side.lengthSq() < 1e-6) side.set(0, 1, 0);
      side.normalize();
      perp.crossVectors(tangent, side).normalize();

      const twist = twistPhase + u * TWO_PI * twistTurns;
      const cosT = Math.cos(twist);
      const sinT = Math.sin(twist);
      a.copy(side).multiplyScalar(cosT).addScaledVector(perp, sinT);

      const halfWidth = width(u) * 0.5;
      b.copy(point).addScaledVector(a, halfWidth);
      this._pushVertex(b, u, 1, speed, seed, bright, ar, ag, ab, br, bg, bb);
      b.copy(point).addScaledVector(a, -halfWidth);
      this._pushVertex(b, u, -1, speed, seed, bright, ar, ag, ab, br, bg, bb);
    }

    for (let i = 0; i < count - 1; i++) {
      const base = startVertex + i * 2;
      this.indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }

    this.vertexCount += count * 2;
  }

  _pushVertex(p, u, v, speed, seed, bright, ar, ag, ab, br, bg, bb) {
    this.positions.push(p.x, p.y, p.z);
    this.u.push(u);
    this.v.push(v);
    this.speed.push(speed);
    this.seed.push(seed);
    this.bright.push(bright);
    this.colorA.push(ar, ag, ab);
    this.colorB.push(br, bg, bb);
  }

  build() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('aU', new THREE.Float32BufferAttribute(this.u, 1));
    geometry.setAttribute('aV', new THREE.Float32BufferAttribute(this.v, 1));
    geometry.setAttribute('aSpeed', new THREE.Float32BufferAttribute(this.speed, 1));
    geometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(this.seed, 1));
    geometry.setAttribute('aBright', new THREE.Float32BufferAttribute(this.bright, 1));
    geometry.setAttribute('aColorA', new THREE.Float32BufferAttribute(this.colorA, 3));
    geometry.setAttribute('aColorB', new THREE.Float32BufferAttribute(this.colorB, 3));
    geometry.setIndex(this.indices);
    geometry.computeBoundingSphere();
    return geometry;
  }
}

/**
 * Aurora Wireframe Christmas Tree.
 * Three layers share one shader: contour wireframe, aurora spiral ribbons and
 * (via ParticleSystem) the stardust that lives inside and around it.
 */
export class AuroraTree {
  constructor({ quality, seed = 20261225 }) {
    this.quality = quality;
    this.group = new THREE.Group();
    this.rand = seededRandom(seed);

    this.state = {
      progress: 0,
      wave: -0.25,
      waveStrength: 0,
      opacity: 1,
      lift: 0,
    };

    this.flowSamples = [];
    this._buildRibbons(quality);

    this.star = new CrystalStar({ detail: quality.starDetail });
    this.star.group.position.set(0, TOP_Y + 0.34, 0);
    this.group.add(this.star.group);

    this.uniforms.uProgress.value = this.state.progress;
  }

  _buildRibbons(quality) {
    const buffer = new RibbonBuffer();
    const rand = this.rand;

    // ---- layer 1 · main aurora helices -------------------------------
    const mainRibbons = [
      { turns: 2.15, phase: 0.4, width: 0.24, flare: 1.0, twist: 0.55, colorA: 'aurora', colorB: 'glacial', speed: 1.0 },
      { turns: 2.7, phase: 2.1, width: 0.2, flare: 1.045, twist: -0.75, colorA: 'glacial', colorB: 'ice', speed: 1.35 },
      { turns: 3.25, phase: 4.0, width: 0.16, flare: 0.99, twist: 0.95, colorA: 'aurora', colorB: 'pearl', speed: 0.85 },
      { turns: 2.42, phase: 5.3, width: 0.22, flare: 1.06, twist: -0.5, colorA: 'aurora', colorB: 'ice', speed: 1.15 },
      { turns: 3.6, phase: 1.2, width: 0.13, flare: 0.97, twist: 1.2, colorA: 'deepOcean', colorB: 'glacial', speed: 1.5 },
      { turns: 1.85, phase: 3.3, width: 0.26, flare: 1.015, twist: 0.35, colorA: 'aurora', colorB: 'glacial', speed: 0.7 },
      { turns: 4.1, phase: 2.7, width: 0.11, flare: 1.03, twist: 1.05, colorA: 'glacial', colorB: 'pearl', speed: 1.6 },
    ];

    for (const config of mainRibbons) {
      const points = this._helixPoints({
        turns: config.turns,
        phase: config.phase,
        flare: config.flare,
        count: quality.ribbonSamples,
        from: 0.015,
        to: 0.995,
        wobble: 0.025,
      });


      buffer.addStrip(points, {
        width: (u) => config.width * (0.2 + 1.05 * Math.pow(1 - u, 0.85)),
        twistTurns: config.twist,
        twistPhase: rand() * TWO_PI,
        speed: config.speed,
        bright: 1.0,
        seed: rand(),
        colorA: config.colorA,
        colorB: config.colorB,
      });

      // sampling for the "flowing along the ribbon" particle family
      for (let i = 2; i < points.length - 2; i += 4) {
        this.flowSamples.push({ p: points[i], tangent: null, _i: i, _pts: points });
      }
    }

    // resolve tangents for flow samples now (points stay referenced)
    for (const sample of this.flowSamples) {
      const pts = sample._pts;
      const i = sample._i;
      sample.tangent = new THREE.Vector3()
        .subVectors(pts[i + 1], pts[i - 1])
        .normalize();
      delete sample._pts;
      delete sample._i;
    }

    // ---- layer 2 · fine secondary threads ----------------------------
    const threadCount = quality.threadCount;
    for (let i = 0; i < threadCount; i++) {
      const turns = 3.8 + rand() * 2.6;
      const points = this._helixPoints({
        turns,
        phase: rand() * TWO_PI,
        flare: 0.97 + rand() * 0.1,
        count: Math.round(quality.ribbonSamples * 0.62),
        from: 0.02 + rand() * 0.06,
        to: 0.93 + rand() * 0.06,
        wobble: 0.03 + rand() * 0.05,
      });
      buffer.addStrip(points, {
        width: () => 0.016 + rand() * 0.02,
        twistTurns: 0.2 + rand() * 0.5,
        twistPhase: rand() * TWO_PI,
        speed: 1.4 + rand() * 1.8,
        bright: 0.68,
        seed: rand(),
        colorA: rand() < 0.5 ? 'aurora' : 'glacial',
        colorB: 'pearl',
      });
    }

    // ---- layer 3 · tier "skirt" branches -----------------------------
    const tiers = quality.tierCount;
    const branches = quality.branchesPerTier;
    for (let tier = 0; tier < tiers; tier++) {
      const tk = 0.16 + 0.78 * (tier / Math.max(1, tiers - 1));
      const yTop = TREE.baseY + TREE.height * tk;
      const outer = treeProfile(tk) * (1.03 + rand() * 0.06);
      const branchCount = Math.round(branches * (0.7 + 0.5 * (1 - tk)));

      for (let j = 0; j < branchCount; j++) {
        const angle = (j / branchCount) * TWO_PI + tier * 0.43 + rand() * 0.22;
        const droop = 0.2 + rand() * 0.16;
        const steps = 18;
        const points = [];
        for (let s = 0; s < steps; s++) {
          const u = s / (steps - 1);
          const r = outer * (0.12 + 0.9 * Math.pow(u, 0.82));
          const y = yTop - droop * Math.pow(u, 1.5) + 0.05 * Math.sin(u * 5.0 + angle);
          const a = angle + 0.3 * u;
          points.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
        }
        buffer.addStrip(points, {
          width: (u) => 0.034 * (1 - u * 0.55),
          twistTurns: 0.15,
          twistPhase: rand() * TWO_PI,
          speed: 0.5 + rand() * 0.4,
          bright: 0.62,
          seed: rand(),
          colorA: 'aurora',
          colorB: 'ice',
        });
      }
    }

    // ---- layer 4 · vertical contour meridians ------------------------
    const meridians = 9;
    for (let m = 0; m < meridians; m++) {
      const baseAngle = (m / meridians) * TWO_PI + 0.3;
      const tilt = (rand() - 0.5) * 0.5;
      const count = Math.round(quality.ribbonSamples * 0.85);
      const points = [];
      for (let i = 0; i < count; i++) {
        const t = i / (count - 1);
        const r = treeProfile(t) * (0.995 + 0.02 * Math.sin(t * 9.0 + m));
        const angle = baseAngle + 0.16 * Math.sin(t * 5.2 + m * 1.7) + tilt * t;
        points.push(
          new THREE.Vector3(Math.cos(angle) * r, TREE.baseY + TREE.height * t, Math.sin(angle) * r)
        );
      }
      buffer.addStrip(points, {
        width: () => 0.015,
        twistTurns: 0,
        twistPhase: 0,
        speed: 0.45,
        bright: 0.4,
        seed: rand(),
        colorA: 'aurora',
        colorB: 'glacial',
      });
    }

    // ---- layer 5 · wide orbit arcs -----------------------------------
    const arcs = 3;
    for (let i = 0; i < arcs; i++) {
      const t = 0.14 + i * 0.24;
      const y = TREE.baseY + TREE.height * t;
      const radius = treeProfile(t) * (0.99 + (i % 2) * 0.04);
      const count = 150;
      const points = [];
      for (let s = 0; s <= count; s++) {
        const a = (s / count) * TWO_PI;
        points.push(
          new THREE.Vector3(
            Math.cos(a) * radius,
            y + Math.sin(a * 2.0 + i) * 0.12,
            Math.sin(a) * radius
          )
        );
      }
      buffer.addStrip(points, {
        width: () => 0.02,
        twistTurns: 0,
        twistPhase: 0,
        speed: 0.6 + i * 0.12,
        bright: 0.34,
        seed: rand(),
        colorA: 'aurora',
        colorB: 'glacial',
      });
    }

    this.uniforms = {
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uWave: { value: -0.25 },
      uOpacity: { value: 1 },
      uWaveStrength: { value: 0 },
    };

    this.material = new THREE.ShaderMaterial({
      vertexShader: RIBBON_VERT,
      fragmentShader: RIBBON_FRAG,
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false,
    });

    this.geometry = buffer.build();
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.group.add(this.mesh);
  }

  _helixPoints({ turns, phase, flare, count, from, to, wobble }) {
    const points = [];
    for (let i = 0; i < count; i++) {
      const u = i / (count - 1);
      const t = from + (to - from) * u;
      const y = TREE.baseY + TREE.height * t;
      const angle =
        phase + u * TWO_PI * turns + 0.16 * Math.sin(u * Math.PI * 2.6 + phase);
      const radius =
        treeProfile(t) * flare +
        wobble * Math.sin(u * 11.0 + phase * 1.7) * (0.35 + 0.65 * (treeProfile(t) / TREE.radius));
      points.push(
        new THREE.Vector3(
          Math.cos(angle) * radius,
          y + 0.1 * Math.sin(u * 6.4 + phase),
          Math.sin(angle) * radius
        )
      );
    }
    return points;
  }

  /** One stardust particle description, consumed by ParticleSystem. */
  sampleParticle(rand) {
    const roll = rand();
    let position;
    let type;
    let flowDir = new THREE.Vector3();
    let size = 0.007 + Math.pow(rand(), 3.4) * 0.04;

    if (roll < 0.3 && this.flowSamples.length) {
      const sample = this.flowSamples[(rand() * this.flowSamples.length) | 0];
      position = sample.p.clone();
      position.x += (rand() - 0.5) * 0.07;
      position.y += (rand() - 0.5) * 0.06;
      position.z += (rand() - 0.5) * 0.07;
      flowDir.copy(sample.tangent);
      type = 2;
      size *= 0.9;
    } else if (roll < 0.8) {
      const t = Math.pow(rand(), 0.82);
      const y = TREE.baseY + TREE.height * t;
      const radiusMax = treeProfile(t) * (0.94 + rand() * 0.16);
      const radius = radiusMax * (0.34 + 0.66 * Math.pow(rand(), 0.24));
      const angle = rand() * TWO_PI;
      position = new THREE.Vector3(
        Math.cos(angle) * radius,
        y + (rand() - 0.5) * 0.16,
        Math.sin(angle) * radius
      );
      type = rand() < 0.55 ? 0 : 1;
    } else if (roll < 0.92) {
      const t = Math.pow(rand(), 0.9);
      const y = TREE.baseY + TREE.height * t;
      const radius = treeProfile(t) * (0.86 + rand() * 0.22);
      const angle = rand() * TWO_PI;
      position = new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
      type = 3;
      size *= 0.85;
    } else {
      const t = Math.pow(rand(), 0.72);
      const y = TREE.baseY + TREE.height * t;
      const radius = treeProfile(t) * (1.04 + rand() * 0.2);
      const angle = rand() * TWO_PI;
      position = new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
      type = 4;
      size *= 0.8;
    }

    const tintA = particleTint(rand);
    const tintB = rand() < 0.12 ? 'gold' : rand() < 0.55 ? 'pearl' : 'ice';

    return {
      position,
      colorA: rgb(tintA, 1),
      colorB: rgb(tintB, 1),
      size,
      type,
      flowDir,
      speed: 0.6 + rand() * 1.4,
      phase: rand(),
      seed: rand(),
      twinkle: Math.pow(rand(), 2.2),
    };
  }

  setProgress(value) {
    this.state.progress = value;
    this.uniforms.uProgress.value = value;
  }

  setWave(value, strength) {
    this.state.wave = value;
    this.state.waveStrength = strength;
    this.uniforms.uWave.value = value;
    this.uniforms.uWaveStrength.value = strength;
  }

  update(dt, time, camera) {
    const state = this.state;
    this.uniforms.uTime.value = time;
    this.uniforms.uOpacity.value = state.opacity;
    this.uniforms.uProgress.value = state.progress;
    this.uniforms.uWave.value = state.wave;
    this.uniforms.uWaveStrength.value = state.waveStrength;
    this.star.update(time, camera);
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
    this.star.dispose();
  }
}
