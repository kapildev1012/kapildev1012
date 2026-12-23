/* Temperatures: one node for each part that heats up. C dT/dt = made inside - given to the air - passed to its neighbours - radiated + sun.
   Stepped implicitly in each node, so long steps stay stable. Browser: window.TwinThermal. */
(function (root, make) { const node = typeof module === 'object' && module.exports, M = make(node ? require('./env.js') : root.TwinEnv); if (node) module.exports = M; else root.TwinThermal = M; })(typeof self !== 'undefined' ? self : this, function (Env) {
  const NODES = ['MW1', 'MW2', 'MW3', 'MW4', 'MH1', 'MH2', 'MH3', 'MH4', 'ESC1', 'ESC2', 'ESC3', 'ESC4', 'CELL1', 'CELL2', 'CELL3', 'PACK', 'FC', 'IMU', 'GPS', 'CAM', 'REG', 'PDB', 'BEC', 'WIRE'], AT = Object.fromEntries(NODES.map((n, i) => [n, i])), N = NODES.length;
  const LABEL = { MW: 'winding', MH: 'housing' };
  // warning, critical, protection and damage limits in °C. src: where the limit comes from
  const LIMITS = { MW: [90, 115, 130, 200, 'estimate, insulation class B assumed'], MH: [70, 90, 105, 120, 'estimate, magnets'], ESC: [75, 95, 100, 140, 'BLHeli_S protection steps'], CELL: [45, 55, 60, 80, 'LiPo datasheet: 60 °C'], PACK: [45, 55, 60, 80, 'LiPo datasheet: 60 °C'], FC: [70, 80, 85, 105, 'Pixhawk 6C: 85 °C'], IMU: [65, 80, 85, 105, 'ICM-42688-P: 85 °C'], GPS: [70, 80, 85, 105, 'estimate'], CAM: [60, 75, 85, 105, 'estimate'], REG: [85, 110, 125, 150, 'estimate, silicon'], PDB: [80, 100, 120, 150, 'estimate, glass-fibre board'], BEC: [85, 105, 125, 150, 'estimate, silicon'], WIRE: [60, 80, 95, 130, 'estimate, silicone wire and XT60'] };
  const kind = n => n.replace(/\d+$/, ''), limits = n => LIMITS[kind(n)];
  function state(n, C, hurt) { const L = limits(n); return hurt ? 'Permanent thermal damage' : C >= L[2] ? 'Thermal protection' : C >= L[1] ? 'Critical' : C >= L[0] ? 'Warning' : C >= L[0] - 15 ? 'Elevated' : C < 10 ? 'Cold' : 'Normal'; }
  class Thermal {
    constructor(K, T) { this.K = K; this.T = new Array(N).fill(T); this.Q = new Array(N).fill(0); this.peak = new Array(N).fill(T); this.out = 0; this.in = 0; this.sun = 0; }
    static load(K, s) { const t = new Thermal(K, 293); Object.assign(t, JSON.parse(JSON.stringify(s))); t.K = K; return t; }
    save() { return JSON.parse(JSON.stringify({ T: this.T, Q: this.Q, peak: this.peak, out: this.out, in: this.in, sun: this.sun })); }
    get stored() { const c = this.caps(); return this.T.reduce((a, t, i) => a + t * c[i], 0); } // J, against 0 K
    caps() { if (this._c && this._k === this.K) return this._c; const K = this.K, c = new Array(N).fill(0); NODES.forEach((n, i) => { c[i] = K[{ MW: 'c.wind', MH: 'c.house', ESC: 'c.esc', CELL: 'c.cell', PACK: 'c.pack', FC: 'c.fc', IMU: 'c.imu', GPS: 'c.gps', CAM: 'c.cam', REG: 'c.small', PDB: 'c.pdb', BEC: 'c.small', WIRE: 'c.wire' }[kind(n)]]; }); Object.defineProperty(this, '_c', { value: c, configurable: true, writable: true }); Object.defineProperty(this, '_k', { value: this.K, configurable: true, writable: true }); return c; }
    links() { const K = this.K, L = []; for (let i = 0; i < 4; i++) { L.push([i, 4 + i, K['g.wh']]); L.push([4 + i, 8 + i, K['g.ha']]); } L.push([12, 13, K['g.cc']], [13, 14, K['g.cc']], [12, 15, K['g.cp']], [14, 15, K['g.cp']], [15, AT.PDB, K['g.pp']], [AT.FC, AT.IMU, K['g.fi']], [AT.FC, AT.REG, K['g.fr']], [AT.BEC, AT.PDB, 0.1], [AT.WIRE, AT.PDB, 0.2]); return L; }
    /* one step. o: gas, u (air past the body), wash[4] (air down each arm), w[4] (motor speed), sun (W/m²), sky and ground temperature, foul (dust, 1 = clean). this.Q holds joules made since the last step */
    step(dt, o) {
      const K = this.K, c = this.caps(), T = this.T, G = o.gas, Ta = G.T, eps = K['rad.eps'], foul = o.foul || 1, D = K['geo.motorD'], L = K['geo.motorL'], am = Math.PI * D * L, wind = Math.max(0.1, o.u);
      if (!this._l) Object.defineProperty(this, '_l', { value: this.links(), configurable: true, writable: true }); const gain = new Array(N), load = new Array(N).fill(0);
      for (let i = 0; i < N; i++) { gain[i] = this.Q[i] / dt; this.in += this.Q[i]; this.Q[i] = 0; } for (const [a, b, g] of this._l) { gain[a] += g * T[b]; load[a] += g; gain[b] += g * T[a]; load[b] += g; }
      const air = [[4, 4, 0, am, 0.3], [8, 4, 1, K['a.esc'], 0.2]]; let lost = 0; const H = new Array(N).fill(0), A = new Array(N).fill(0), S = new Array(N).fill(0);
      for (let i = 0; i < 4; i++) { const u = Math.hypot(o.wash[i], wind); H[4 + i] = Env.motorFilm(G, D, L, o.w[i], u, T[4 + i] - Ta, K['nu.k']); A[4 + i] = am; S[4 + i] = 0.25; H[8 + i] = Env.film(G, 0.03, 0.6 * u, T[8 + i] - Ta); A[8 + i] = K['a.esc']; S[8 + i] = 0.15; }
      const body = (n, d, a, f, s) => { const i = AT[n]; H[i] = Env.film(G, d, f * wind, T[i] - Ta); A[i] = a; S[i] = s; }; body('PACK', 0.05, K['a.pack'], 0.7, 0.12); body('FC', 0.05, K['a.fc'], 0.5, 0.2); body('GPS', 0.05, K['a.gps'], 1, 0.4); body('CAM', 0.02, K['a.cam'], 1, 0.3); body('REG', 0.01, K['a.small'], 0.2, 0); body('PDB', 0.08, K['a.pdb'], 0.5, 0.05); body('BEC', 0.02, K['a.small'], 0.4, 0); body('WIRE', 0.006, K['a.wire'], 0.6, 0.1);
      const sky = Math.pow(o.sky, 4), gr = Math.pow(o.ground, 4);
      for (let i = 0; i < N; i++) { const hr = A[i] ? eps * Env.SB * 4 * Math.pow(T[i], 3) : 0, ha = H[i] * A[i] * foul, q4 = A[i] ? eps * Env.SB * A[i] * (0.5 * sky + 0.5 * gr) + eps * Env.SB * A[i] * 3 * Math.pow(T[i], 4) : 0, sun = A[i] * S[i] * K['sun.alpha'] * o.sun; const g = gain[i] + ha * Ta + q4 + sun, l = load[i] + ha + hr * A[i], n = (T[i] * c[i] / dt + g) / (c[i] / dt + l); lost += (ha * (n - Ta) + hr * A[i] * n - q4) * dt; this.sun += sun * dt; load[i] = n; }
      // the links use last step's neighbours, so share out the small difference and keep the energy sum exact
      for (const [a, b, g] of this._l) { const qa = g * (T[b] - load[a]), qb = g * (T[a] - load[b]), d = (qa + qb) / 2 * dt; load[a] -= d / c[a]; load[b] -= d / c[b]; }
      for (let i = 0; i < N; i++) { T[i] = load[i]; if (T[i] > this.peak[i]) this.peak[i] = T[i]; } this.out += lost;
    }
  }
  return { Thermal, NODES, AT, LIMITS, LABEL, kind, limits, state };
});
