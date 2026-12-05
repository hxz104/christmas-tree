import * as THREE from 'three';
import { CRYSTAL_VERT, STAR_FRAG, FLARE_VERT, FLARE_FRAG } from '../effects/AuroraShader.js';
import { COLOR } from '../config/colors.js';

const TWO_PI = Math.PI * 2;

/** Symmetric 8-point crystal star silhouette. */
function starShape(points = 8, outer = 1, inner = 0.34) {
  const shape = new THREE.Shape();
  const total = points * 2;
  for (let i = 0; i < total; i++) {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = (i / total) * TWO_PI - Math.PI / 2;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return shape;
}

function bladeGeometry(points, outer, inner, thickness) {
  const shape = starShape(points, outer, inner);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: thickness * 0.42,
    bevelSize: thickness * 0.34,
    bevelSegments: 1,
    curveSegments: 1,
    steps: 1,
  });
  geometry.center();
  // Crisp, faceted crystal shading instead of smooth normals.
  const flat = geometry.toNonIndexed();
  geometry.dispose();
  flat.computeVertexNormals();
  return flat;
}

/**
 * The tree-topper: a faceted crystal star with an 8-ray flare, a warm gold
 * collar and a bright core. Lights up before the rest of the tree.
 */
export class CrystalStar {
  constructor({ detail = 1 } = {}) {
    this.group = new THREE.Group();
    this.inner = new THREE.Group();
    this.group.add(this.inner);
    this.state = { lit: 0, flare: 0, spin: 0 };

    this.materials = [];

    const crystalUniforms = {
      uTime: { value: 0 },
      uLit: { value: 0 },
      uIce: { value: COLOR.ice.clone() },
      uPearl: { value: COLOR.pearl.clone() },
      uGold: { value: COLOR.gold.clone() },
    };
    this.uniforms = crystalUniforms;

    const crystalMaterial = new THREE.ShaderMaterial({
      vertexShader: CRYSTAL_VERT,
      fragmentShader: STAR_FRAG,
      uniforms: crystalUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    this.materials.push(crystalMaterial);

    const mainBlade = new THREE.Mesh(bladeGeometry(8, 0.78, 0.26, 0.09), crystalMaterial);
    mainBlade.renderOrder = 3;

    const crossBlade = new THREE.Mesh(bladeGeometry(8, 0.62, 0.2, 0.075), crystalMaterial);
    crossBlade.rotation.y = Math.PI / 2;
    crossBlade.renderOrder = 3;

    this.inner.add(mainBlade, crossBlade);

    // Bright core — a small octahedron so the star has real volume in 3D.
    const coreGeometry = new THREE.OctahedronGeometry(0.155, 0);
    const coreMaterial = new THREE.MeshBasicMaterial({
      color: COLOR.pearl.clone().lerp(COLOR.ice, 0.35),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.coreMaterial = coreMaterial;
    this.core = new THREE.Mesh(coreGeometry, coreMaterial);
    this.core.renderOrder = 4;
    this.inner.add(this.core);

    // Champagne gold collar where the star meets the tree.
    const goldMaterial = new THREE.MeshBasicMaterial({
      color: COLOR.gold.clone().lerp(COLOR.pearl, 0.4),
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.goldMaterial = goldMaterial;
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.016, 6, 20), goldMaterial);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = -0.28;
    this.inner.add(collar);
    this.collar = collar;

    // Additive flare plane (billboard) — the cinematic lens star.
    this.flareMaterial = new THREE.ShaderMaterial({
      vertexShader: FLARE_VERT,
      fragmentShader: FLARE_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uLit: { value: 0 },
        uInner: { value: COLOR.pearl.clone() },
        uOuter: { value: COLOR.ice.clone() },
      },
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });
    this.flare = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 2.9), this.flareMaterial);
    this.flare.renderOrder = 6;
    this.flare.frustumCulled = false;
    this.group.add(this.flare);

    // Tight inner corona for a hot centre.
    this.coronaMaterial = this.flareMaterial.clone();
    this.coronaMaterial.uniforms = {
      uTime: this.flareMaterial.uniforms.uTime,
      uLit: { value: 0 },
      uInner: { value: COLOR.pearl.clone() },
      uOuter: { value: COLOR.ice.clone() },
    };
    this.corona = new THREE.Mesh(new THREE.PlaneGeometry(1.85, 1.85), this.coronaMaterial);
    this.corona.renderOrder = 7;
    this.corona.frustumCulled = false;
    this.group.add(this.corona);

    // Invisible pick target, generous for touch.
    this.hit = new THREE.Mesh(
      new THREE.SphereGeometry(0.95, 8, 6),
      new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })
    );
    this.hit.renderOrder = -2;
    this.group.add(this.hit);

    this.group.scale.setScalar(detail * 0.9);
    this.detail = detail;
  }

  update(time, camera) {
    const { lit, flare, spin } = this.state;

    this.inner.rotation.y = time * 0.28 + spin;
    this.inner.rotation.z = Math.sin(time * 0.33) * 0.06;
    this.inner.rotation.x = Math.sin(time * 0.21) * 0.04;

    this.uniforms.uTime.value = time;
    this.uniforms.uLit.value = Math.min(1, lit * 0.95 + flare * 0.4);

    this.coreMaterial.opacity = Math.min(1, lit * 1.1 + flare * 0.5);
    this.core.scale.setScalar(0.9 + lit * 0.45 + Math.sin(time * 1.6) * 0.06 + flare * 0.4);
    this.goldMaterial.opacity = lit * 0.95;

    this.flareMaterial.uniforms.uTime.value = time;
    this.flareMaterial.uniforms.uLit.value = lit * (0.5 + flare * 0.85);
    this.coronaMaterial.uniforms.uLit.value = lit * (0.55 + flare * 1.1);

    if (camera) {
      this.flare.quaternion.copy(camera.quaternion);
      this.corona.quaternion.copy(camera.quaternion);
    }

    const breathe = 1 + Math.sin(time * 1.15) * 0.02 * lit;
    this.group.scale.setScalar(this.detail * (0.9 + lit * 0.1) * breathe);
  }

  /** World position of the star centre. */
  getWorldPosition(target = new THREE.Vector3()) {
    return this.group.getWorldPosition(target);
  }

  dispose() {
    this.group.traverse((child) => {
      child.geometry?.dispose();
    });
    this.materials.forEach((material) => material.dispose());
    this.coreMaterial.dispose();
    this.goldMaterial.dispose();
    this.flareMaterial.dispose();
    this.coronaMaterial.dispose();
  }
}
