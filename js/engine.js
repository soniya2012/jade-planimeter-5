import { LOOP } from './config.js';

/**
 * Responsive requestAnimationFrame game loop with DPR-aware canvas resizing.
 */
export class Engine {
  constructor(canvas, { onUpdate, onRender, onResize } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onUpdate = onUpdate || (() => {});
    this.onRender = onRender || (() => {});
    this.onResize = onResize || (() => {});

    this.width = 0;
    this.height = 0;
    this.dpr = 1;
    this.running = false;
    this.rafId = 0;
    this.lastTime = 0;

    this.handleFrame = this.handleFrame.bind(this);
    this.handleResize = this.handleResize.bind(this);

    this.resizeObserver = new ResizeObserver(this.handleResize);
    this.resizeObserver.observe(this.canvas);
    window.addEventListener('resize', this.handleResize);

    this.handleResize();
  }

  handleResize() {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.floor(rect.width));
    const height = Math.max(1, Math.floor(rect.height));

    if (width === this.width && height === this.height && dpr === this.dpr) {
      return;
    }

    this.width = width;
    this.height = height;
    this.dpr = dpr;

    this.canvas.width = Math.floor(width * dpr);
    this.canvas.height = Math.floor(height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    this.onResize(width, height, dpr);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.handleFrame);
  }

  stop() {
    this.running = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  destroy() {
    this.stop();
    this.resizeObserver.disconnect();
    window.removeEventListener('resize', this.handleResize);
  }

  handleFrame(now) {
    if (!this.running) return;

    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0), LOOP.maxDt);

    this.onUpdate(dt, now / 1000);
    this.onRender(this.ctx, this.width, this.height, dt);

    this.rafId = requestAnimationFrame(this.handleFrame);
  }
}
