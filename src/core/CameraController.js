import * as THREE from 'three';
import gsap from 'gsap';

const DEG = Math.PI / 180;

/**
 * Spherical orbit camera with critically damped follow.
 * GSAP only ever writes to `desired` — the damping layer keeps every
 * camera move smooth, even after a resize or a pinch gesture.
 */
export class CameraController {
  constructor(camera, { minRadius = 3.2, maxRadius = 42 } = {}) {
    this.camera = camera;
    this.minRadius = minRadius;
    this.maxRadius = maxRadius;

    this.target = new THREE.Vector3(0, 0.6, 0);
    this.desired = {
      theta: -0.18,
      phi: 1.46,
      radius: 6.4,
      target: new THREE.Vector3(0, 0.6, 0),
    };
    this.current = {
      theta: -0.18,
      phi: 1.46,
      radius: 6.4,
      target: new THREE.Vector3(0, 0.6, 0),
    };

    this.autoRotate = true;
    this.autoSpeed = 0.05; // rad / second — intentionally very slow
    this.idle = 10;
    this.shake = 0;
    this.userDistanceScale = 1;
    this._shakeTime = 0;
    this._tween = null;
  }

  /** Animate (or snap) to an explicit pose. */
  moveTo({ radius, theta, phi, targetY, duration = 1.4, delay = 0, ease = 'power2.inOut' }) {
    const nextRadius = THREE.MathUtils.clamp(
      radius !== undefined ? radius : this.desired.radius,
      this.minRadius,
      this.maxRadius
    );
    const nextTheta = theta !== undefined ? theta : this.desired.theta;
    const nextPhi = phi !== undefined ? phi : this.desired.phi;
    const nextTargetY = targetY !== undefined ? targetY : this.desired.target.y;

    this._tween?.kill();
    this._targetTween?.kill();

    if (!duration) {
      this.desired.radius = nextRadius;
      this.desired.theta = nextTheta;
      this.desired.phi = nextPhi;
      this.desired.target.y = nextTargetY;
      return;
    }

    this._tween = gsap.to(this.desired, {
      radius: nextRadius,
      theta: nextTheta,
      phi: nextPhi,
      duration,
      delay,
      ease,
      overwrite: 'auto',
    });
    this._targetTween = gsap.to(this.desired.target, {
      y: nextTargetY,
      duration,
      delay,
      ease,
      overwrite: 'auto',
    });
  }

  /** Fit a vertical artwork of `height` and `radius` inside the viewport. */
  fitRadius({ height, radius, padding = 1.14 }) {
    const vFov = this.camera.fov * DEG;
    const aspect = this.camera.aspect || 1;
    const dV = (height * 0.5 * padding) / Math.tan(vFov / 2);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
    const dH = (radius * padding) / Math.tan(hFov / 2);
    return Math.min(this.maxRadius, Math.max(this.minRadius, Math.max(dV, dH)));
  }

  snapTo({ radius, theta, phi, targetY }) {
    if (radius !== undefined) this.desired.radius = radius;
    if (theta !== undefined) this.desired.theta = theta;
    if (phi !== undefined) this.desired.phi = phi;
    if (targetY !== undefined) this.desired.target.y = targetY;
    this.current.radius = this.desired.radius;
    this.current.theta = this.desired.theta;
    this.current.phi = this.desired.phi;
    this.current.target.copy(this.desired.target);
    this._apply();
  }

  /** Animate (or snap) to a framing. Target radius is derived from the fit. */
  frame({ height, radius, padding = 1.14, theta, phi, targetY, duration = 1.6, delay = 0 }) {
    const fit = this.fitRadius({ height, radius, padding });
    const state = {
      radius: fit,
      theta: theta !== undefined ? theta : this.desired.theta,
      phi: phi !== undefined ? phi : this.desired.phi,
      targetY: targetY !== undefined ? targetY : this.desired.target.y,
    };

    this._tween?.kill();
    this._targetTween?.kill();

    if (!duration) {
      this.desired.radius = state.radius;
      this.desired.theta = state.theta;
      this.desired.phi = state.phi;
      this.desired.target.y = state.targetY;
      return;
    }

    this._tween = gsap.to(this.desired, {
      radius: state.radius,
      theta: state.theta,
      phi: state.phi,
      duration,
      delay,
      ease: 'power2.inOut',
      overwrite: 'auto',
    });
    this._targetTween = gsap.to(this.desired.target, {
      y: state.targetY,
      duration,
      delay,
      ease: 'power2.inOut',
      overwrite: 'auto',
    });
  }

  /** Current fit radius for the active framing (used on resize). */
  rotateBy(dxPx, dyPx) {
    const k = 0.0042;
    this.desired.theta -= dxPx * k;
    this.desired.phi = THREE.MathUtils.clamp(this.desired.phi - dyPx * k * 0.85, 0.55, 1.62);
    this.idle = 0;
  }

  zoomBy(ratio) {
    this.desired.radius = THREE.MathUtils.clamp(
      this.desired.radius * ratio,
      this.minRadius,
      this.maxRadius
    );
    this.idle = 0;
  }

  addShake(amount) {
    this.shake = Math.max(this.shake, amount);
  }

  update(dt) {
    this.idle += dt;

    if (this.autoRotate && this.idle > 2.6) {
      this.desired.theta += this.autoSpeed * dt;
    }

    const damp = 1 - Math.exp(-dt * 4.6);
    this.current.theta += (this.desired.theta - this.current.theta) * damp;
    this.current.phi += (this.desired.phi - this.current.phi) * damp;
    this.current.radius += (this.desired.radius - this.current.radius) * damp;
    this.current.target.lerp(this.desired.target, damp);

    this.shake *= Math.exp(-dt * 3.4);
    this._shakeTime += dt;

    this._apply();
  }

  _apply() {
    const { theta, phi, radius, target } = this.current;
    const sinPhi = Math.sin(phi);
    const x = target.x + radius * sinPhi * Math.sin(theta);
    const y = target.y + radius * Math.cos(phi);
    const z = target.z + radius * sinPhi * Math.cos(theta);

    const s = this.shake;
    const t = this._shakeTime;
    this.camera.position.set(
      x + Math.sin(t * 41.0) * 0.07 * s,
      y + Math.sin(t * 33.0 + 1.7) * 0.055 * s,
      z + Math.cos(t * 37.0 + 0.6) * 0.07 * s
    );
    this.camera.lookAt(target);
  }
}
