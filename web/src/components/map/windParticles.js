// Animated wind for the Radar & Cams map: thousands of short-lived particles
// drift with the current wind and leave fading trails, the way Windy and Apple
// Weather draw it. The wind comes from /api/wind/grid (u/v in m/s on a small
// lat/lon grid over the view); between grid points it is blended bilinearly.
import L from 'leaflet';

import { sampleWind, windColor } from './windField.js';

export { WIND_LEGEND } from './windField.js';

/**
 * A Leaflet layer with a canvas the size of the map. setGrid(g) gives it wind;
 * still: true draws one set of streaks and stops (Less motion).
 */
export const WindParticles = L.Layer.extend({
  initialize(options = {}) {
    L.setOptions(this, options);
    this.grid = null;
    this.particles = [];
    this.frame = null;
  },

  onAdd(map) {
    this.map = map;
    this.canvas = L.DomUtil.create('canvas', 'wind-particles');
    Object.assign(this.canvas.style, { position: 'absolute', pointerEvents: 'none', zIndex: 410 });
    map.getPanes().overlayPane.appendChild(this.canvas);
    map.on('movestart', this.pause, this);
    map.on('moveend', this.reset, this);
    map.on('resize', this.reset, this);
    this.reset();
  },

  onRemove(map) {
    this.pause();
    map.off('movestart', this.pause, this);
    map.off('moveend', this.reset, this);
    map.off('resize', this.reset, this);
    this.canvas.remove();
    this.canvas = null;
  },

  setGrid(g) {
    this.grid = g;
    if (this.map) this.reset();
  },

  pause() {
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = null;
    if (this.canvas) this.canvas.getContext('2d')?.clearRect(0, 0, this.canvas.width, this.canvas.height);
  },

  reset() {
    if (!this.map || !this.canvas) return;
    this.pause();
    const size = this.map.getSize();
    this.canvas.width = size.x;
    this.canvas.height = size.y;
    L.DomUtil.setPosition(this.canvas, this.map.containerPointToLayerPoint([0, 0]));
    if (!this.grid) return;
    const count = Math.min(4000, Math.round((size.x * size.y) / 450));
    this.particles = Array.from({ length: count }, () => this.spawn(size, true));
    if (this.options.still) {
      this.drawStill();
      return;
    }
    const tick = () => {
      this.step();
      this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  },

  spawn(size, randomAge = false) {
    return { x: Math.random() * size.x, y: Math.random() * size.y, age: randomAge ? Math.floor(Math.random() * 80) : 0, life: 50 + Math.floor(Math.random() * 60) };
  },

  // Screen velocity at a pixel, in pixels per frame. A 10 m/s wind moves about 1.2 px.
  velocity(x, y) {
    const ll = this.map.containerPointToLatLng([x, y]);
    const w = sampleWind(this.grid, ll.lat, ll.lng);
    if (!w) return null;
    const k = this.options.speed ?? 0.12;
    return { dx: w[0] * k, dy: -w[1] * k, speed: Math.hypot(w[0], w[1]) };
  },

  step() {
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    const size = this.map.getSize();
    // Fade the old trails.
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = 'rgba(0, 0, 0, 0.92)';
    ctx.fillRect(0, 0, size.x, size.y);
    ctx.globalCompositeOperation = 'source-over';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      const v = p.age < p.life ? this.velocity(p.x, p.y) : null;
      if (!v) {
        this.particles[i] = this.spawn(size);
        continue;
      }
      const nx = p.x + v.dx;
      const ny = p.y + v.dy;
      ctx.strokeStyle = windColor(v.speed);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(nx, ny);
      ctx.stroke();
      p.x = nx;
      p.y = ny;
      p.age++;
      if (nx < 0 || ny < 0 || nx > size.x || ny > size.y) this.particles[i] = this.spawn(size);
    }
  },

  // Less motion: short still streaks showing which way the wind blows.
  drawStill() {
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    ctx.lineWidth = 1.4;
    for (const p of this.particles.slice(0, Math.round(this.particles.length / 3))) {
      let { x, y } = p;
      const v0 = this.velocity(x, y);
      if (!v0) continue;
      ctx.strokeStyle = windColor(v0.speed);
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let k = 0; k < 14; k++) {
        const v = this.velocity(x, y);
        if (!v) break;
        x += v.dx;
        y += v.dy;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  },
});
