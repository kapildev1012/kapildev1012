/* What the autopilot really gets: a GPS, a barometer, an accelerometer and a compass, each with its own errors, blended into one estimate.
   Works in the browser (window.Sensors) and in Node. Used by sim.js when the option "sensors" is on.

   GPS: Holybro M10, 2.0 m CEP in the open (1.70 m per axis), 5 fixes a second. Most of it is an offset that changes over 15 minutes (air and orbits),
   the rest wanders within a minute (reflections), so a short flight lands closer to its start than the CEP suggests.
   The error grows with HDOP, worked out from the satellites that are not hidden by the hills and buildings around the drone.
   Barometer: 0.12 m of noise and a slow drift. Accelerometer: vibration noise and a small constant bias.
   Blending: a third-order complementary filter (position, speed, accelerometer bias), the simple relative of ArduPilot's EKF3.
   Not modelled: attitude errors (the controllers see the true attitude), GPS delay and compass interference. */
(function (root, make) { const node = typeof module === 'object' && module.exports, S = make(); if (node) module.exports = S; else root.Sensors = S; })(typeof self !== 'undefined' ? self : this, function () {
  const PI = Math.PI, CEP = 2.0, AXIS = CEP / 1.1774, OPEN = 0.7; // HDOP of an open sky with four constellations
  const REACH = [4, 8, 14, 22, 35, 55, 90, 150, 250, 420, 700, 1200, 2000], SECT = 16;
  class Sensors {
    constructor(sim, rand) {
      const g = () => { const u = Math.max(1e-9, rand()), v = rand(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * PI * v); }; this.g = g; this.rand = rand; this.sim = sim;
      this.sats = Array.from({ length: 32 }, () => ({ az: rand() * 2 * PI, el: Math.asin(0.09 + 0.91 * rand()), w: (rand() - 0.5) * 2.4e-4 })); this.hz = new Array(SECT).fill(0); this.k = 0; this.t = 0; this.tg = 0; this.tb = 0; this.ts = 0;
      this.bias = [g() * 0.05, g() * 0.05, g() * 0.06]; this.wander = [g(), g()]; this.quick = [g(), g()]; this.drift = 0; this.vp = sim.v.slice(); for (let i = 0; i < SECT; i++) this.look(i); this.fix();
      this.e = [0, 1].map(i => (this.wander[i] * 0.87 + this.quick[i] * 0.5) * this.sigma); this.p = [sim.p[0] + this.e[0], sim.p[1] + this.e[1], sim.p[2]]; this.v = [0, 0, 0]; this.b = [0, 0, 0]; this.gps = this.p.slice(0, 2); this.baro = sim.air.p; this.imu = [0, 0, sim.site.g]; this.head = sim.heading;
    }
    // height of the skyline in one direction
    look(i) { const s = this.sim, a = (i + 0.5) / SECT * 2 * PI, c = Math.cos(a), d = Math.sin(a), z = s.p[2] + 0.15; let h = 0; for (const r of REACH) { const x = s.p[0] + c * r, y = s.p[1] + d * r; let t = s.ter(x, y); if (s.site.roof && r < 160) t = Math.max(t, s.site.roof(x, y)); h = Math.max(h, (t - z) / r); } this.hz[i] = Math.atan(h); }
    // satellites in view and the geometry they give
    fix() {
      const N = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]; let n = 0, low = 0; for (const s of this.sats) { const up = Math.max(0.175, this.hz[Math.floor(((s.az / (2 * PI)) % 1 + 1) % 1 * SECT)]); if (s.el < up) { if (s.el > 0.175) low++; continue; } n++; const u = [Math.cos(s.el) * Math.cos(s.az), Math.cos(s.el) * Math.sin(s.az), Math.sin(s.el), 1], w = Math.sin(s.el); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) N[i][j] += u[i] * u[j] * (0.3 + 0.7 * w); }
      this.n = n; this.hidden = low; let hdop = 99; if (n >= 4) { const A = N.map((r, i) => r.concat([0, 1, 2, 3].map(j => +(i === j)))); let ok = true; for (let i = 0; i < 4 && ok; i++) { let p = i; for (let r = i + 1; r < 4; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r; if (Math.abs(A[p][i]) < 1e-6) { ok = false; break; } [A[i], A[p]] = [A[p], A[i]]; const d = A[i][i]; for (let c = 0; c < 8; c++) A[i][c] /= d; for (let r = 0; r < 4; r++) if (r !== i) { const f = A[r][i]; for (let c = 0; c < 8; c++) A[r][c] -= f * A[i][c]; } } if (ok) hdop = Math.sqrt(A[0][4] + A[1][5]); }
      this.hdop = Math.min(99, hdop); this.sigma = (this.sim.fx ? this.sim.fx.gps : 1) * Math.min(12, AXIS * Math.max(0.6, this.hdop / OPEN) * (1 + 0.6 * low / Math.max(1, n + low))); this.ok = n >= 6 && this.hdop < 4;
    }
    step(dt) {
      const s = this.sim, g = this.g; this.t += dt;
      if (this.t >= this.ts) { this.ts += 1 / 8; this.look(this.k = (this.k + 1) % SECT); if (this.k % 8 === 0) { for (const q of this.sats) q.az += q.w; this.fix(); } }
      const X = s.fx, shake = (s.armed ? 0.35 : 0.01) + (X ? X.shake : 0), a = [0, 1, 2].map(i => (s.v[i] - this.vp[i]) / dt + this.bias[i] + g() * shake); this.vp = s.v.slice(); this.imu = [a[0], a[1], a[2] + s.site.g];
      for (let i = 0; i < 3; i++) { this.v[i] += (a[i] - this.b[i]) * dt; this.p[i] += this.v[i] * dt; }
      if (this.t >= this.tg) { this.tg += 0.2; const T = 0.2, q = T / 900, q2 = T / 60, tau = 2.2; if (s.vision) for (let i = 0; i < 2; i++) { this.wander[i] += -this.wander[i] * q + g() * Math.sqrt(2 * q); this.quick[i] += -this.quick[i] * q2 + g() * Math.sqrt(2 * q2); this.e[i] += ((this.wander[i] * 0.87 + this.quick[i] * 0.5) * this.sigma - this.e[i]) * 0.08; this.gps[i] = s.p[i] + this.e[i] + g() * 0.12; const y = this.gps[i] - this.p[i], vy = s.v[i] + g() * 0.08 - this.v[i]; this.p[i] += 3 / tau * T * y; this.v[i] += 3 / (tau * tau) * T * y * 0.5 + 0.35 * vy; this.b[i] -= (1 / (tau * tau * tau) * T * y * 0.5 + 0.03 * vy); } }
      if (this.t >= this.tb) { this.tb += 0.02; const T = 0.02, tau = 1.6; this.drift += g() * 0.0016 - this.drift * 2e-5; const h = s.p[2] + this.drift + g() * 0.12, y = h - this.p[2]; this.baro = s.air.p + g() * 1.4 - this.drift * s.air.rho * s.site.g; this.p[2] += 3 / tau * T * y; this.v[2] += 3 / (tau * tau) * T * y; this.b[2] -= 1 / (tau * tau * tau) * T * y; this.head = ((s.heading + g() * 0.6) % 360 + 360) % 360; }
      for (let i = 0; i < 3; i++) this.b[i] = Math.max(-0.6, Math.min(0.6, this.b[i]));
    }
    // everything it remembers, for saving a flight
    get() { const o = { rand: this.rand.get() }; for (const k of Object.keys(this)) if (!['g', 'sim', 'rand'].includes(k)) o[k] = JSON.parse(JSON.stringify(this[k])); return o; }
    set(o) { for (const k in o) if (k === 'rand') this.rand.set(o.rand); else this[k] = o[k]; }
    get error() { const s = this.sim; return Math.hypot(this.p[0] - s.p[0], this.p[1] - s.p[1]); }
  }
  return { Sensors, CEP };
});
