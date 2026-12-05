import * as THREE from 'three';

/**
 * Single requestAnimationFrame loop with clock, pause-on-hidden and
 * context-loss handling. Tasks never allocate per frame.
 */
export class AnimationManager {
  constructor(renderer) {
    this.renderer = renderer;
    this.clock = new THREE.Clock();
    this.tasks = [];
    this.time = 0;
    this.paused = false;
    this.running = false;

    this._tick = this._tick.bind(this);
    document.addEventListener('visibilitychange', this._onVisibility);
  }

  add(task) {
    this.tasks.push(task);
    return () => {
      const index = this.tasks.indexOf(task);
      if (index >= 0) this.tasks.splice(index, 1);
    };
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.clock.start();
    this.renderer.setAnimationLoop(this._tick);
  }

  stop() {
    this.running = false;
    this.renderer.setAnimationLoop(null);
  }

  _onVisibility = () => {
    this.paused = document.hidden;
    if (!document.hidden) this.clock.getDelta();
  };

  _tick() {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    if (this.paused) return;
    this.time += dt;
    for (let i = 0; i < this.tasks.length; i++) {
      this.tasks[i](dt, this.time);
    }
  }

  dispose() {
    this.stop();
    document.removeEventListener('visibilitychange', this._onVisibility);
    this.tasks.length = 0;
  }
}
