import * as THREE from 'three';
import { AuroraTree, TREE } from '../objects/AuroraTree.js';
import { ParticleSystem } from '../effects/ParticleSystem.js';

/**
 * Scene 02 — the aurora wireframe tree: ribbons, stardust and the crystal star.
 */
export class AuroraTreeScene {
  constructor(scene, quality, giftCenter) {
    this.quality = quality;

    this.tree = new AuroraTree({ quality });
    scene.add(this.tree.group);

    this.particles = new ParticleSystem({
      count: quality.particles,
      tree: this.tree,
      origin: giftCenter.clone(),
      quality,
    });
    scene.add(this.particles.points);

    this.bounds = {
      height: TREE.height + 1.9,
      radius: TREE.radius * 1.14,
    };
  }

  update(dt, time, camera) {
    this.tree.update(dt, time, camera);
    this.particles.update(time);
  }

  dispose() {
    this.tree.dispose();
    this.particles.dispose();
  }
}
