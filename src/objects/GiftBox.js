import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { CRYSTAL_VERT, CRYSTAL_FRAG, METAL_FRAG, FLARE_VERT, FLARE_FRAG } from '../effects/AuroraShader.js';
import { COLOR } from '../config/colors.js';
import { LightTrail } from '../effects/LightTrail.js';

const BODY = { w: 1.55, h: 1.02, d: 1.55 };
const LID = { w: 1.68, h: 0.3, d: 1.68 };
const LID_Y = 0.66;

/**
 * The glacier-blue crystal gift box.
 * All motion is expressed through `this.state`, so a single GSAP timeline can
 * choreograph the opening without touching the object graph.
 */
export class GiftBox {
  constructor({ quality = { starDetail: 1 } } = {}) {
    this.group = new THREE.Group();
    this.group.position.set(0, 0.62, 0);
    this.baseY = 0.62;
    this.baseYaw = 0.35;
    this.quality = quality;

    this.state = {
      energy: 0.42,
      shake: 0,
      spin: 0,
      ribbonSpread: 0,
      ribbonOpacity: 1,
      lidLift: 0,
      lidTilt: 0,
      lidSpin: 0,
      lidOpacity: 1,
      boxOpacity: 1,
      column: 0,
      columnOpacity: 0,
      glow: 0.42,
      scale: 1,
    };

    this.sideRibbons = [];
    this.lidRibbons = [];

    this._buildMaterials();
    this._buildBody();
    this._buildLid();
    this._buildRibbons();
    this._buildGold();
    this._buildInnerLight();
    this._buildHitArea();
  }

  _buildMaterials() {
    this.baseUniforms = {
      uTime: { value: 0 },
      uEnergy: { value: this.state.energy },
      uOpacity: { value: 1 },
      uCrystal: { value: 0 },
      uDeep: { value: COLOR.deepOcean.clone() },
      uAurora: { value: COLOR.aurora.clone() },
      uIce: { value: COLOR.ice.clone() },
      uPearl: { value: COLOR.pearl.clone() },
      uGold: { value: COLOR.gold.clone() },
    };
    this.lidUniforms = {
      ...this.baseUniforms,
      uOpacity: { value: 1 },
    };

    const makeCrystal = (uniforms) =>
      new THREE.ShaderMaterial({
        vertexShader: CRYSTAL_VERT,
        fragmentShader: CRYSTAL_FRAG,
        uniforms,
        transparent: true,
        depthWrite: true,
        side: THREE.FrontSide,
        blending: THREE.NormalBlending,
      });

    this.baseMaterial = makeCrystal(this.baseUniforms);
    this.lidMaterial = makeCrystal(this.lidUniforms);

    const makeMetal = (color, highlight, opacity = 1) =>
      new THREE.ShaderMaterial({
        vertexShader: CRYSTAL_VERT,
        fragmentShader: METAL_FRAG,
        uniforms: {
          uTime: { value: 0 },
          uOpacity: { value: opacity },
          uColor: { value: new THREE.Color(color) },
          uHighlight: { value: new THREE.Color(highlight) },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.NormalBlending,
      });

    this.silverMaterial = makeMetal(0xc2d9ef, 0xffffff);
    this.goldMaterial = makeMetal(0xe6c583, 0xfff4d8);
  }

  _buildBody() {
    const geometry = new RoundedBoxGeometry(BODY.w, BODY.h, BODY.d, 4, 0.06);
    this.bodyMesh = new THREE.Mesh(geometry, this.baseMaterial);
    this.bodyMesh.renderOrder = 3;
    this.group.add(this.bodyMesh);
  }

  _buildLid() {
    this.lidGroup = new THREE.Group();
    this.lidGroup.position.y = LID_Y;
    this.group.add(this.lidGroup);

    const geometry = new RoundedBoxGeometry(LID.w, LID.h, LID.d, 4, 0.055);
    this.lidMesh = new THREE.Mesh(geometry, this.lidMaterial);
    this.lidMesh.renderOrder = 3;
    this.lidGroup.add(this.lidMesh);
  }

  _addRibbonPlate(target, size, position, options = {}) {
    const geometry = new THREE.BoxGeometry(size[0], size[1], size[2]);
    const mesh = new THREE.Mesh(geometry, this.silverMaterial);
    mesh.position.set(position[0], position[1], position[2]);
    mesh.renderOrder = 4;
    target.add(mesh);

    if (options.spreadDir) {
      this.sideRibbons.push({
        mesh,
        base: mesh.position.clone(),
        dir: new THREE.Vector3(...options.spreadDir),
        axis: new THREE.Vector3(...(options.spinAxis || [0, 0, 1])).normalize(),
        angle: options.spinAngle || 0.4,
      });
    }
    return mesh;
  }

  _buildRibbons() {
    const half = BODY.w / 2;
    const ribbonWidth = 0.15;
    const thickness = 0.022;

    // vertical bands hugging the four faces of the base
    this._addRibbonPlate(this.group, [ribbonWidth, BODY.h + 0.02, thickness], [0, 0, half + 0.008], {
      spreadDir: [0, 0, 1],
      spinAxis: [1, 0, 0],
      spinAngle: -0.55,
    });
    this._addRibbonPlate(this.group, [ribbonWidth, BODY.h + 0.02, thickness], [0, 0, -half - 0.008], {
      spreadDir: [0, 0, -1],
      spinAxis: [1, 0, 0],
      spinAngle: 0.55,
    });
    this._addRibbonPlate(this.group, [thickness, BODY.h + 0.02, ribbonWidth], [half + 0.008, 0, 0], {
      spreadDir: [1, 0, 0],
      spinAxis: [0, 0, 1],
      spinAngle: 0.5,
    });
    this._addRibbonPlate(this.group, [thickness, BODY.h + 0.02, ribbonWidth], [-half - 0.008, 0, 0], {
      spreadDir: [-1, 0, 0],
      spinAxis: [0, 0, 1],
      spinAngle: -0.5,
    });

    // bands crossing the top of the lid
    const lidTop = LID.h / 2 + 0.012;
    this._addRibbonPlate(this.lidGroup, [ribbonWidth, thickness, LID.d + 0.02], [0, lidTop, 0]);
    this._addRibbonPlate(this.lidGroup, [LID.w + 0.02, thickness, ribbonWidth], [0, lidTop + 0.001, 0]);

    // simple elegant bow
    const bowArc = new THREE.TorusGeometry(0.17, 0.026, 8, 24, Math.PI * 1.15);
    const left = new THREE.Mesh(bowArc, this.silverMaterial);
    left.position.set(-0.15, lidTop + 0.082, 0);
    left.rotation.set(Math.PI / 2, 0, 0.62);
    left.renderOrder = 5;

    const right = new THREE.Mesh(bowArc, this.silverMaterial);
    right.position.set(0.15, lidTop + 0.082, 0);
    right.rotation.set(Math.PI / 2, 0, Math.PI - 0.62);
    right.renderOrder = 5;

    this.lidGroup.add(left, right);
    this.lidRibbons.push(left, right);
  }

  _buildGold() {
    const y = -LID.h / 2 + 0.006;
    const offset = LID.w / 2 - 0.004;
    const t = 0.028;

    const trim = [
      { size: [LID.w - 0.02, 0.016, t], pos: [0, y, offset] },
      { size: [LID.w - 0.02, 0.016, t], pos: [0, y, -offset] },
      { size: [t, 0.016, LID.w - 0.02], pos: [offset, y, 0] },
      { size: [t, 0.016, LID.w - 0.02], pos: [-offset, y, 0] },
    ];

    for (const piece of trim) {
      const geometry = new THREE.BoxGeometry(...piece.size);
      const mesh = new THREE.Mesh(geometry, this.goldMaterial);
      mesh.position.set(...piece.pos);
      mesh.renderOrder = 4;
      this.lidGroup.add(mesh);
    }

    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 10), this.goldMaterial);
    knot.position.set(0, LID.h / 2 + 0.095, 0);
    knot.renderOrder = 6;
    this.lidGroup.add(knot);
  }

  _buildInnerLight() {
    this.glowMaterial = new THREE.ShaderMaterial({
      vertexShader: FLARE_VERT,
      fragmentShader: FLARE_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uLit: { value: 0.3 },
        uInner: { value: COLOR.pearl.clone() },
        uOuter: { value: COLOR.glacial.clone() },
      },
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });

    this.glow = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.8), this.glowMaterial);
    this.glow.position.y = -0.04;
    this.glow.renderOrder = 1;
    this.glow.frustumCulled = false;
    this.group.add(this.glow);

    this.innerLight = new THREE.PointLight(0x8fe6ff, 2.4, 5, 2);
    this.innerLight.position.set(0, 0.24, 0);
    this.group.add(this.innerLight);

    this.beam = new LightTrail({ height: 12, radiusBottom: 0.46, radiusTop: 0.12 });
    this.beam.mesh.position.y = 0.36;
    this.group.add(this.beam.mesh);
  }

  _buildHitArea() {
    this.hit = new THREE.Mesh(
      new THREE.BoxGeometry(2.15, 1.95, 2.15),
      new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })
    );
    this.hit.position.y = 0.28;
    this.group.add(this.hit);
  }

  update(time, camera) {
    const s = this.state;

    this.group.position.y = this.baseY + Math.sin(time * 0.82) * 0.062;
    this.group.rotation.y = this.baseYaw + time * 0.13 + s.spin;
    this.group.rotation.z = Math.sin(time * 0.63) * 0.014;
    this.group.position.x = Math.sin(time * 47.0) * 0.045 * s.shake;
    this.group.position.z = Math.cos(time * 53.0) * 0.045 * s.shake;
    this.group.rotation.z += Math.sin(time * 41.0) * 0.03 * s.shake;
    this.group.scale.setScalar(s.scale);

    // lid
    this.lidGroup.position.y = LID_Y + s.lidLift;
    this.lidGroup.rotation.z = s.lidTilt * 0.55;
    this.lidGroup.rotation.x = s.lidTilt * 0.32;
    this.lidGroup.rotation.y = s.lidSpin;

    // ribbons loosening outward
    for (const piece of this.sideRibbons) {
      piece.mesh.position.copy(piece.base).addScaledVector(piece.dir, s.ribbonSpread * 1.25);
      piece.mesh.quaternion.setFromAxisAngle(piece.axis, piece.angle * s.ribbonSpread);
    }

    // shader state
    this.baseUniforms.uTime.value = time;
    this.lidUniforms.uTime.value = time;
    this.baseUniforms.uEnergy.value = s.energy;
    this.lidUniforms.uEnergy.value = s.energy;
    this.baseUniforms.uOpacity.value = s.boxOpacity;
    this.lidUniforms.uOpacity.value = s.lidOpacity;

    this.silverMaterial.uniforms.uTime.value = time;
    this.goldMaterial.uniforms.uTime.value = time;
    this.silverMaterial.uniforms.uOpacity.value = s.ribbonOpacity;
    this.goldMaterial.uniforms.uOpacity.value = Math.min(s.lidOpacity, s.ribbonOpacity);

    // inner light
    this.glowMaterial.uniforms.uTime.value = time;
    this.glowMaterial.uniforms.uLit.value = s.glow * (0.18 + s.energy * 0.3);
    this.glow.scale.setScalar(1 + s.energy * 0.3);
    if (camera) this.glow.quaternion.copy(camera.quaternion);
    this.innerLight.intensity = 0.6 + s.energy * 2.0;

    // light column
    this.beam.state.reveal = s.column;
    this.beam.state.opacity = s.columnOpacity;
    this.beam.update(time);
  }

  getCenter(target = new THREE.Vector3()) {
    return this.group.getWorldPosition(target);
  }

  dispose() {
    this.group.traverse((child) => {
      child.geometry?.dispose();
    });
    this.baseMaterial.dispose();
    this.lidMaterial.dispose();
    this.silverMaterial.dispose();
    this.goldMaterial.dispose();
    this.glowMaterial.dispose();
    this.beam.dispose();
  }
}
