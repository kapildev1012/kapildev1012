/* A LiPo pack, cell by cell: charge counted in ampere-hours, open-circuit curve, instant and slow resistance, temperature, ageing, imbalance and injury.
   Ageing only ever adds up. Charging gives back charge, never health. Browser: window.TwinBattery. */
(function (root, make) { const node = typeof module === 'object' && module.exports, M = make(node ? require('./env.js') : root.TwinEnv); if (node) module.exports = M; else root.TwinBattery = M; })(typeof self !== 'undefined' ? self : this, function (Env) {
  const clamp = Env.clamp, DAY = 86400, OCV = [[0, 3.0], [0.03, 3.32], [0.1, 3.5], [0.2, 3.68], [0.5, 3.8], [0.8, 3.98], [1, 4.2]]; // same curve as the flight model, with the steep end added
  const ocv = s => { s = clamp(s, 0, 1); for (let i = 1; i < OCV.length; i++) if (s <= OCV[i][0]) { const [a, u] = OCV[i - 1], [b, v] = OCV[i]; return u + (v - u) * (s - a) / (b - a); } return 4.2; };
  const socAt = v => { for (let i = 1; i < OCV.length; i++) if (v <= OCV[i][1]) { const [a, u] = OCV[i - 1], [b, w] = OCV[i]; return clamp(a + (b - a) * (v - u) / (w - u), 0, 1); } return 1; };
  class Battery {
    constructor(K, o = {}) { this.K = K; this.ah0 = K['batt.ah']; this.soc0 = o.soc === undefined ? 1 : o.soc; const r = o.rand || (() => 0.5), d = K['batt.spread']; this.cells = [0, 1, 2].map(() => ({ q: 0, cap: this.ah0 * (1 + d * (2 * r() - 1)), r: 1 + 2 * d * (2 * r() - 1), v1: 0, V: 0, T: o.T || 293.15, cal: 0, cyc: 0, res: 0, cut: 0, dr: 0, leak: 1, over: 0 }));
      for (const c of this.cells) { c.cap0 = c.cap; c.q = c.cap * this.soc0; c.V = ocv(this.soc0); } Object.assign(this, { I: 0, V: this.cells.reduce((a, c) => a + c.V, 0), P: 0, wh: 0, ahOut: 0, ahIn: 0, days: 0, tmax: this.cells[0].T, vmin: 4.2, sag: 0, low: this.soc0, charges: 0, deep: 0, avg: 0 }); }
    static load(K, s) { const b = Object.create(Battery.prototype); Object.assign(b, JSON.parse(JSON.stringify(s))); b.K = K; return b; }
    save() { const o = {}; for (const k in this) if (k !== 'K') o[k] = this[k]; return JSON.parse(JSON.stringify(o)); }
    // charge that can really be used: the weakest cell ends the flight, and cold hides part of it
    capNow(c) { return c.cap * clamp(1 - 0.008 * Math.max(0, 293.15 - c.T), 0.35, 1); }
    get soc() { let s = 1; for (const c of this.cells) s = Math.min(s, 1 - (c.cap - c.q) / this.capNow(c)); return clamp(s, 0, 1); }
    get soh() { return Math.min(...this.cells.map(c => c.cap / c.cap0)); } // capacity against the same cell when new
    get cycles() { return this.ahOut / this.ah0; } // equivalent full cycles
    get spread() { const v = this.cells.map(c => c.V); return Math.max(...v) - Math.min(...v); }
    get T() { return Math.max(...this.cells.map(c => c.T)); }
    r0(c) { const cold = Math.max(0, 293.15 - c.T); return this.K['batt.r0'] * c.r * (1 + c.res + c.dr) * (1 + 0.04 * cold); }
    r1(c) { return this.K['batt.r1'] * c.r * (1 + c.res + c.dr) * (1 + 0.04 * Math.max(0, 293.15 - c.T)); }
    get resistance() { return this.cells.reduce((a, c) => a + this.r0(c) + this.r1(c), 0); }
    get usable() { return Math.min(...this.cells.map(c => this.capNow(c))); }
    // draw P watts for dt seconds. Returns the heat in each cell, in joules
    draw(P, dt) {
      let E = 0, R = 0; for (const c of this.cells) { E += ocv(c.q / c.cap) - c.v1; R += this.r0(c); } const disc = E * E - 4 * R * P, I = disc > 0 ? 2 * P / (E + Math.sqrt(disc)) : E / (2 * R); // solves P = V I with V = E - R I
      return this.pass(I, dt);
    }
    // push current I through every cell (charging is negative)
    pass(I, dt) {
      const K = this.K, heat = [0, 0, 0]; let V = 0; for (let i = 0; i < 3; i++) { const c = this.cells[i], r0 = this.r0(c), r1 = this.r1(c); c.v1 += (I * r1 - c.v1) * Math.min(1, dt / K['batt.tau']); heat[i] = (I * I * r0 + c.v1 * c.v1 / r1) * dt; const dq = I * dt / 3600; c.q = clamp(c.q - dq, 0, c.cap); c.V = Math.max(0, ocv(c.q / c.cap) - I * r0 - c.v1); V += c.V; if (I > 0 && c.V < K['batt.vmin']) c.over += dt * (K['batt.vmin'] - c.V); }
      this.I = I; this.V = V; this.P = V * I; if (I > 0) { this.wh += V * I * dt / 3600; this.ahOut += I * dt / 3600; this.avg += (I - this.avg) * Math.min(1, dt / 60); this.sag = Math.max(0, this.cells.reduce((a, c) => a + ocv(c.q / c.cap), 0) - V); this.vmin = Math.min(this.vmin, ...this.cells.map(c => c.V)); } else { this.ahIn -= I * dt / 3600; this.sag = 0; } return heat;
    }
    // ageing over dt seconds: standing time, charge moved, over-discharge. Slow, so call it a few times a second at most
    age(dt, dAh) {
      const K = this.K, days = dt / DAY, C = this.I / this.ah0, s = this.soc; this.days += days; if (this.I > 0.2) this.low = Math.min(this.low, s); const dod = clamp(this.top === undefined ? 1 - this.low : this.top - this.low, 0.02, 1);
      for (const c of this.cells) {
        const v = clamp(ocv(c.q / c.cap), 3, 4.2), a = Math.max(0, K['age.ca'] * v - K['age.cb']) * Math.exp(-K['age.ct'] / c.T); let d = 0; // loss = a t^0.75, continued from where it already is
        if (a > 0) { const t = Math.pow(c.cal / a, 4 / 3) + days, n = a * Math.pow(t, 0.75); d += Math.max(0, n - c.cal); c.cal = Math.max(c.cal, n); }
        if (dAh > 0) { const hot = Math.exp(31700 / 8.314 * (1 / 298.15 - 1 / Math.max(c.T, 278))), b = (K['age.ba'] * (v - 3.667) ** 2 + K['age.bb'] + K['age.bc'] * dod) * (1 + (K['age.cyc'] - 1) * clamp((Math.abs(C) - 1) / 2.6, 0, 4)) * Math.sqrt(clamp(hot, 0.7, 12)), q = dAh * 2.05 / this.ah0, n = Math.sqrt(c.cyc * c.cyc + b * b * q); d += n - c.cyc; c.cyc = n; c.res += K['age.rc'] * dod * q * clamp(hot, 0.7, 12); }
        if (c.over > 0) { d += c.over * 2e-5; c.res += c.over * 4e-5; this.deep += c.over; c.over = 0; }
        const f = c.q / c.cap, q0 = c.q; c.cap = Math.max(0.05 * c.cap0, c.cap - d * c.cap0); c.q = Math.min(c.cap, c.cap * f); // the charge level stays, the tank gets smaller: the lost part takes its charge with it
        c.q = Math.max(0, c.q - c.cap * K['batt.self'] / 30 * days * Math.pow(2, (c.T - 293.15) / 10) * c.leak); c.gone = (c.gone || 0) + q0 - c.q; this.tmax = Math.max(this.tmax, c.T);
      }
    }
    // a blow of a given strength, 0 to 1: lost capacity, more resistance, a leak
    harm(sev, which) { this.cells.forEach((c, i) => { const s = sev * (which === undefined ? [1, 0.7, 0.5][i] : +(i === which)); if (s <= 0) return; const f = c.q / c.cap; c.cut += s * this.K['batt.dent']; c.cap *= 1 - s * this.K['batt.dent'] * (1 + 4 * s * s); c.q = c.cap * f; c.dr += 0.5 * s + 2.5 * s * s; c.leak += 30 * s * s; }); }
    // constant current, then constant voltage, then the balancer. step(heat, dt) moves the temperatures along
    charge(step, to = 1) {
      const K = this.K, bad = this.unsafe(); if (bad) return { ok: false, why: bad }; const T = this.T - 273.15, lo = Math.min(...this.cells.map(c => c.T)) - 273.15; if (lo < K['batt.chgMin']) return { ok: false, why: `The pack is at ${lo.toFixed(0)} °C. Below ${K['batt.chgMin']} °C it must not be charged` }; if (T > K['batt.chgMax']) return { ok: false, why: `The pack is at ${T.toFixed(0)} °C. Let it cool below ${K['batt.chgMax']} °C first` };
      const s0 = this.soc, a0 = this.ahIn; let t = 0, I = this.ah0 * K['batt.chgC']; const dt = 5, goal = K['batt.vmax'];
      while (t < 6 * 3600 && this.cells.some(c => c.q / c.cap < to - 1e-3)) { const top = Math.max(...this.cells.map(c => ocv(c.q / c.cap) + I * this.r0(c) - c.v1)); if (top > goal) { I = Math.max(0, Math.min(I, I * (1 - (top - goal) * 12))); if (I < this.ah0 * 0.05) break; } const h = this.pass(-I, dt); this.age(dt, I * dt / 3600); step(h, dt); t += dt; if (this.T - 273.15 > K['batt.chgMax'] + 5) break; }
      if (to > 0.98) for (const c of this.cells) c.q = c.cap * Math.max(c.q / c.cap, 0.999); this.I = 0; for (const c of this.cells) { c.v1 = 0; c.V = ocv(c.q / c.cap); } this.V = this.cells.reduce((a, c) => a + c.V, 0); this.charges++; this.top = this.low = this.soc; return { ok: true, minutes: Math.round(t / 60) + (to > 0.98 ? 10 : 0), from: s0, to: this.soc, ah: this.ahIn - a0 };
    }
    unsafe() { const w = Math.max(...this.cells.map(c => c.cut)) / this.K['batt.dent']; if (w > 0.55) return 'The pack is dented inside. Charging it could start a fire. Replace it'; if (this.cells.some(c => ocv(c.q / c.cap) < 3.02 && c.q <= 0)) return 'A cell is completely flat. A flat LiPo must not be charged. Replace it'; return ''; }
    // seconds of flight left at the present draw, down to a reserve
    left(reserve = 0.2) { const I = Math.max(this.avg, 1); return Math.max(0, (this.soc - reserve) * this.usable / I * 3600); }
    advice() { const K = this.K, out = [], u = this.unsafe(); if (u) out.push(u); if (this.soh < 0.8) out.push('Less than 80% of the original capacity is left. Retire the pack'); if (this.cells.some(c => c.res + c.dr > 0.6)) out.push('Internal resistance is more than 60% above new: weak in the climb'); if (this.spread > 0.05 && Math.abs(this.I) < 1) out.push(`Cells differ by ${(this.spread * 1000).toFixed(0)} mV. Balance charge it`); if (this.tmax > K['batt.tmax'] + 273.15) out.push('It has been hotter than 60 °C. Check it for swelling'); if (this.deep > 20) out.push('It has been drained below 3.0 V a cell. Expect less capacity'); if (this.soc > 0.95 && this.I === 0 && this.days > 3) out.push('Stored full it ages faster. Keep it near half charge'); return out; }
  }
  return { Battery, ocv, socAt };
});
