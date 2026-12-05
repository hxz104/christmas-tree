import * as THREE from 'three';

/**
 * Pointer Events based input for mouse + touch.
 * One finger drags (orbit), two fingers pinch (zoom), a short, small movement
 * counts as a tap. `touch-action: none` lives only on the canvas, so page
 * scrolling elsewhere is untouched.
 */
export class InputController {
  constructor(domElement, { onRotate, onZoom, onTap, onFirstInteract } = {}) {
    this.el = domElement;
    this.onRotate = onRotate || (() => {});
    this.onZoom = onZoom || (() => {});
    this.onTap = onTap || (() => {});
    this.onFirstInteract = onFirstInteract || (() => {});

    this.pointers = new Map();
    this.dragging = false;
    this.moved = 0;
    this.startedAt = 0;
    this.startPoint = { x: 0, y: 0 };
    this.pinchDistance = 0;
    this.multiTouch = false;
    this.enabled = true;
    this.threshold = 9;

    this._bind();
  }

  _bind() {
    this.el.addEventListener('pointerdown', this._onDown, { passive: true });
    this.el.addEventListener('pointermove', this._onMove, { passive: false });
    this.el.addEventListener('pointerup', this._onUp, { passive: true });
    this.el.addEventListener('pointercancel', this._onCancel, { passive: true });
    this.el.addEventListener('pointerleave', this._onCancel, { passive: true });
    this.el.addEventListener('wheel', this._onWheel, { passive: false });
    this.el.addEventListener('contextmenu', this._prevent);
    this.el.addEventListener('gesturestart', this._prevent);
  }

  _prevent = (event) => event.preventDefault();

  _onDown = (event) => {
    if (!this.enabled) return;
    this.onFirstInteract();
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (this.pointers.size === 1) {
      this.startPoint = { x: event.clientX, y: event.clientY };
      this.moved = 0;
      this.dragging = false;
      this.multiTouch = false;
      this.startedAt = performance.now();
    } else {
      this.multiTouch = true;
      this.dragging = true;
      this.pinchDistance = this._pointerDistance();
    }
  };

  _onMove = (event) => {
    if (!this.enabled) return;
    const previous = this.pointers.get(event.pointerId);
    if (!previous) return;
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (this.pointers.size === 1) {
      const dx = event.clientX - previous.x;
      const dy = event.clientY - previous.y;
      this.moved += Math.hypot(dx, dy);
      if (!this.dragging && this.moved > this.threshold) this.dragging = true;
      if (this.dragging) {
        event.preventDefault();
        this.onRotate(dx, dy);
      }
    } else if (this.pointers.size >= 2) {
      const distance = this._pointerDistance();
      if (this.pinchDistance > 0 && distance > 0) {
        const ratio = this.pinchDistance / distance;
        if (Number.isFinite(ratio) && Math.abs(ratio - 1) > 0.001) {
          this.onZoom(THREE.MathUtils.clamp(ratio, 0.85, 1.18));
        }
      }
      this.pinchDistance = distance;
      this.moved += 12;
      event.preventDefault();
    }
  };

  _onUp = (event) => {
    const existed = this.pointers.delete(event.pointerId);
    if (!existed) return;

    if (this.pointers.size === 0) {
      const duration = performance.now() - this.startedAt;
      const isTap = !this.dragging && !this.multiTouch && this.moved <= this.threshold && duration < 620;
      if (isTap) {
        const rect = this.el.getBoundingClientRect();
        this.onTap(
          ((event.clientX - rect.left) / rect.width) * 2 - 1,
          -((event.clientY - rect.top) / rect.height) * 2 + 1
        );
      }
      this.dragging = false;
      this.multiTouch = false;
      this.pinchDistance = 0;
      this.moved = 0;
    } else {
      this.pinchDistance = this._pointerDistance();
    }
  };

  _onCancel = (event) => {
    this.pointers.delete(event.pointerId);
    if (this.pointers.size === 0) {
      this.dragging = false;
      this.multiTouch = false;
      this.pinchDistance = 0;
      this.moved = 0;
    }
  };

  _onWheel = (event) => {
    if (!this.enabled) return;
    event.preventDefault();
    this.onZoom(event.deltaY > 0 ? 1.055 : 0.947);
  };

  _pointerDistance() {
    const values = [...this.pointers.values()];
    if (values.length < 2) return 0;
    return Math.hypot(values[0].x - values[1].x, values[0].y - values[1].y);
  }

  dispose() {
    this.el.removeEventListener('pointerdown', this._onDown);
    this.el.removeEventListener('pointermove', this._onMove);
    this.el.removeEventListener('pointerup', this._onUp);
    this.el.removeEventListener('pointercancel', this._onCancel);
    this.el.removeEventListener('pointerleave', this._onCancel);
    this.el.removeEventListener('wheel', this._onWheel);
    this.el.removeEventListener('contextmenu', this._prevent);
    this.el.removeEventListener('gesturestart', this._prevent);
  }
}
