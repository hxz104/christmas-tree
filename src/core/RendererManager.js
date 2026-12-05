import * as THREE from 'three';

/**
 * Owns the WebGL renderer, DPR policy and resize plumbing.
 * Everything else reacts to `onResize` callbacks.
 */
export class RendererManager {
  constructor(container, quality) {
    this.container = container;
    this.quality = quality;
    this.listeners = new Set();
    this.size = { width: 1, height: 1, pixelRatio: 1 };
    this._frame = 0;
    this.contextLost = false;

    this.renderer = new THREE.WebGLRenderer({
      antialias: quality.antialias,
      alpha: false,
      stencil: false,
      powerPreference: 'high-performance',
      failIfMajorPerformanceCaveat: false,
    });

    this.renderer.setClearColor(0x030a17, 1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.autoClear = true;

    const canvas = this.renderer.domElement;
    canvas.setAttribute('aria-hidden', 'false');
    container.appendChild(canvas);

    this.canvas = canvas;
    this._onWindowResize = () => this.requestResize();
    window.addEventListener('resize', this._onWindowResize);
    window.addEventListener('orientationchange', this._onWindowResize);

    if (typeof ResizeObserver !== 'undefined') {
      this._ro = new ResizeObserver(() => this.requestResize());
      this._ro.observe(container);
    }

    canvas.addEventListener('webglcontextlost', this._onContextLost, false);
    canvas.addEventListener('webglcontextrestored', this._onContextRestored, false);

    this.resizeNow();
  }

  _onContextLost = (event) => {
    event.preventDefault();
    this.contextLost = true;
  };

  _onContextRestored = () => {
    this.contextLost = false;
    this.resizeNow();
  };

  onResize(fn) {
    this.listeners.add(fn);
    fn({ ...this.size });
    return () => this.listeners.delete(fn);
  }

  requestResize() {
    if (this._frame) return;
    this._frame = requestAnimationFrame(() => {
      this._frame = 0;
      this.resizeNow();
    });
  }

  resizeNow() {
    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);
    const rawDpr = window.devicePixelRatio || 1;
    const pixelRatio = Math.min(rawDpr, this.quality.dprCap);

    this.size = { width, height, pixelRatio };
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height, false);

    for (const fn of this.listeners) fn({ ...this.size });
  }

  get drawingBufferHeight() {
    return Math.round(this.size.height * this.size.pixelRatio);
  }

  dispose() {
    window.removeEventListener('resize', this._onWindowResize);
    window.removeEventListener('orientationchange', this._onWindowResize);
    if (this._ro) this._ro.disconnect();
    this.canvas.removeEventListener('webglcontextlost', this._onContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this._onContextRestored);
    this.renderer.dispose();
    this.renderer.forceContextLoss?.();
    this.canvas.remove();
  }
}
