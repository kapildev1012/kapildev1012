/* The numbers behind the Results tab: the state-space model, step tests, path tests and the flight recorder.
   No drawing here. Works in the browser (window.DroneLab) and in Node.

   Axes as in sim.js: x north, y west, z up; roll right-side-down, pitch nose-down and yaw to the left are positive.
   States  x = [x y z vx vy vz phi theta psi p q r]   m, m/s, rad, rad/s
   Inputs  u = [T Mphi Mtheta Mpsi]                   N, N m
   Outputs y = [x y z phi theta psi] */
(function (root, make) { const node = typeof module === 'object' && module.exports, L = make(node ? require('./sim.js') : root.DroneSim, node ? require('./game/nav.js') : root.CampusNav); if (node) module.exports = L; else root.DroneLab = L; })(typeof self !== 'undefined' ? self : this, function (S, N) {
  const C = S.Campus, DEG = 180 / Math.PI, clamp = S.clamp, wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), CTL = S.Controllers.LIST;
  const STATES = ['x', 'y', 'z', 'vx', 'vy', 'vz', 'phi', 'theta', 'psi', 'p', 'q', 'r'], INPUTS = ['T', 'Mphi', 'Mtheta', 'Mpsi'], OUTPUTS = ['x', 'y', 'z', 'phi', 'theta', 'psi'];
  const euler = q => [Math.atan2(2 * (q[0] * q[1] + q[2] * q[3]), 1 - 2 * (q[1] * q[1] + q[2] * q[2])), Math.asin(clamp(2 * (q[0] * q[2] - q[3] * q[1]), -1, 1)), Math.atan2(2 * (q[0] * q[3] + q[1] * q[2]), 1 - 2 * (q[2] * q[2] + q[3] * q[3]))];
  // the roll and pitch that point the thrust along F at this yaw
  const lean = (F, yaw) => { const n = Math.hypot(...F) || 1, c = Math.cos(yaw), s = Math.sin(yaw), z = F.map(v => v / n); return [Math.asin(clamp(z[0] * s - z[1] * c, -1, 1)), Math.atan2(z[0] * c + z[1] * s, z[2])]; };

  /* ---------- small matrix kit ---------- */
  const zeros = (r, c) => Array.from({ length: r }, () => new Array(c).fill(0)), mul = (A, B) => A.map(r => B[0].map((_, j) => r.reduce((a, v, k) => a + v * B[k][j], 0)));
  function rank(M, tol = 1e-8) { const A = M.map(r => r.slice()), R = A.length, W = A[0].length; for (let j = 0; j < W; j++) { let m = 0; for (let i = 0; i < R; i++) m = Math.max(m, Math.abs(A[i][j])); if (m) for (let i = 0; i < R; i++) A[i][j] /= m; } let k = 0; for (let n = 0; n < R; n++) { let b = tol, bi = -1, bj = -1; for (let i = k; i < R; i++) for (let j = 0; j < W; j++) if (Math.abs(A[i][j]) > b) { b = Math.abs(A[i][j]); bi = i; bj = j; } if (bi < 0) break; [A[k], A[bi]] = [A[bi], A[k]]; for (let i = k + 1; i < R; i++) { const f = A[i][bj] / A[k][bj]; if (f) for (let j = 0; j < W; j++) A[i][j] -= f * A[k][j]; } k++; } return k; }
  // eigenvalues of a small matrix: characteristic polynomial (Faddeev-LeVerrier), then all roots at once (Durand-Kerner)
  function eig(A) { const n = A.length, I = A.map((_, i) => A.map((_, j) => +(i === j))); let M = I, c = [1]; for (let k = 1; k <= n; k++) { const AM = mul(A, M), t = -AM.reduce((s, r, i) => s + r[i], 0) / k; c.push(t); M = AM.map((r, i) => r.map((v, j) => v + (i === j ? t : 0))); }
    let z = Array.from({ length: n }, (_, k) => { const a = 0.4 + 2 * Math.PI * k / n, r = 1 + Math.max(...c.map(Math.abs)) ** (1 / n); return [r * Math.cos(a), r * Math.sin(a)]; }); const cm = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
    for (let it = 0; it < 600; it++) { let d = 0; z = z.map((x, i) => { let p = [1, 0]; for (let k = 1; k <= n; k++) { p = cm(p, x); p[0] += c[k]; } let q = [1, 0]; z.forEach((y, j) => { if (j !== i) q = cm(q, [x[0] - y[0], x[1] - y[1]]); }); const m = q[0] * q[0] + q[1] * q[1] || 1e-30, s = [(p[0] * q[0] + p[1] * q[1]) / m, (p[1] * q[0] - p[0] * q[1]) / m]; d = Math.max(d, Math.hypot(...s)); return [x[0] - s[0], x[1] - s[1]]; }); if (d < 1e-12) break; } return z.map(([a, b]) => [a, Math.abs(b) < 1e-7 ? 0 : b]).sort((a, b) => a[0] - b[0] || a[1] - b[1]); }

  /* ---------- the model, taken from the simulator's own physics at hover ---------- */
  function model(o = {}) {
    const s = new S.Sim({ airframe: o.airframe || 'home', payload: o.payload || 0, hour: o.hour ?? 12 }), f = s.f, g = s.site.g, m = f.mass, air = S.airAt(s.site, s.o.hour, 15), W = m * g, k = f.ct * air.rho * f.A * f.R * f.R, wh = Math.sqrt(W / 4 / k), kq = f.cq / f.ct * f.R, J = [f.Ix, f.Iy, f.Iz];
    // the same equations as Sim.step, written for the twelve states
    function deriv(x, u) {
      const [, , , vx, vy, vz, ph, th, ps, p, q, r] = x, cp = Math.cos(ph), sp = Math.sin(ph), ct = Math.cos(th), st = Math.sin(th), cy = Math.cos(ps), sy = Math.sin(ps), up = [cy * st * cp + sy * sp, sy * st * cp - cy * sp, ct * cp], vc = vx * up[0] + vy * up[1] + vz * up[2], T = u[0] * clamp(1 - vc / (0.2 * wh * f.R), 0.1, 1.5), v = [vx, vy, vz], kd = 0.5 * air.rho * f.cda * Math.hypot(vx, vy, vz), flow = 4 * Math.sqrt(air.rho * f.A * Math.max(0, T) / 8), F = v.map((e, i) => up[i] * T - kd * e - 0.15 * flow * (e - vc * up[i])), d = 0.05 * Math.min(1, air.rho);
      return [vx, vy, vz, F[0] / m, F[1] / m, F[2] / m - g, p + sp * Math.tan(th) * q + cp * Math.tan(th) * r, cp * q - sp * r, (sp * q + cp * r) / ct, (u[1] - (J[2] - J[1]) * q * r) / J[0] - d * p, (u[2] - (J[0] - J[2]) * p * r) / J[1] - d * q, (u[3] - (J[1] - J[0]) * p * q) / J[2] - d * r];
    }
    const x0 = new Array(12).fill(0), u0 = [W, 0, 0, 0], h = 1e-5, tidy = v => Math.abs(v) < 1e-6 ? 0 : v;
    const jac = (n, at) => { const M = zeros(12, n); for (let j = 0; j < n; j++) { const a = at(j, h), b = at(j, -h); for (let i = 0; i < 12; i++) M[i][j] = tidy((a[i] - b[i]) / (2 * h)); } return M; };
    const A = jac(12, (j, e) => { const x = x0.slice(); x[j] += e; return deriv(x, u0); }), B = jac(4, (j, e) => { const u = u0.slice(); u[j] += e; return deriv(x0, u); }), Cm = OUTPUTS.map(n => STATES.map(q => +(q === n))), D = zeros(6, 4);
    // thrust of the four rotors to the four inputs, and back
    const mix = [f.motors.map(() => 1), f.motors.map(q => q.y), f.motors.map(q => -q.x), f.motors.map(q => q.s * kq)], unmix = f.motors.map(q => [1 / 4, q.y / (4 * f.a * f.a), -q.x / (4 * f.a * f.a), q.s / (4 * kq)]);
    let P = B, ctrb = B.map(r => r.slice()); for (let i = 1; i < 12; i++) { P = mul(A, P); ctrb = ctrb.map((r, j) => r.concat(P[j])); } let O = Cm, obsv = Cm.map(r => r.slice()); for (let i = 1; i < 12; i++) { O = mul(O, A); obsv = obsv.concat(O); }
    // LQR with Bryson weights: 1 / (largest value we accept) squared. Roll, pitch, height and yaw do not mix at hover, so each is solved alone
    const okX = [0.6, 0.6, 0.4, 1, 1, 0.8, 0.2, 0.2, 0.4, 2, 2, 1.5], okU = [4, 0.35, 0.35, 0.08], Q = okX.map(v => 1 / (v * v)), R = okU.map(v => 1 / (v * v)), K = zeros(4, 12), blocks = [[0, [2, 5]], [1, [1, 4, 6, 9]], [2, [0, 3, 7, 10]], [3, [8, 11]]], closed = [];
    for (const [j, ix] of blocks) { const a = ix.map(i => ix.map(q => A[i][q])), b = ix.map(i => B[i][j]), kk = S.Controllers.lqr(a, b, ix.map(i => Q[i]), R[j], 0.0005); ix.forEach((i, n) => { K[j][i] = kk[n]; }); closed.push(...eig(a.map((r, i) => r.map((v, n) => v - b[i] * kk[n])))); }
    // without control the matrix can be sorted into triangular form, so its eigenvalues are its diagonal
    return { f, g, m, W, air, k, kq, b: k * kq, wh, tau: f.tau, J, A, B, C: Cm, D, mix, unmix, Q, R, okX, okU, K, open: A.map((r, i) => [r[i], 0]), closed, ctrb: rank(ctrb), obsv: rank(obsv.map((_, i) => obsv[i]).reduce((T, r) => { r.forEach((v, j) => T[j].push(v)); return T; }, Array.from({ length: 12 }, () => []))), deriv, x0, u0, airframe: f.id };
  }
  const rk4 = (F, x, h) => { const a = F(x), b = F(x.map((v, i) => v + h / 2 * a[i])), c = F(x.map((v, i) => v + h / 2 * b[i])), d = F(x.map((v, i) => v + h * c[i])); return x.map((v, i) => v + h / 6 * (a[i] + 2 * b[i] + 2 * c[i] + d[i])); };
  // unit steps on x, y, z and yaw with u = -K (x - target), on the linear model
  function closedStep(M, T = 8, h = 0.005) { const out = { t: [], y: [[], [], [], []], u: [[], [], [], []] }, ix = [0, 1, 2, 8], ref = [1, 1, 1, 0.5236]; for (let c = 0; c < 4; c++) { let x = new Array(12).fill(0); const r = new Array(12).fill(0); r[ix[c]] = ref[c]; const U = x => M.K.map(k => -k.reduce((s, v, i) => s + v * (x[i] - r[i]), 0)), F = x => { const u = U(x); return M.A.map((row, i) => row.reduce((s, v, j) => s + v * x[j], 0) + M.B[i].reduce((s, v, j) => s + v * u[j], 0)); }; for (let n = 0; n * h <= T; n++) { if (n % 4 === 0) { if (!c) out.t.push(n * h); out.y[c].push(c === 3 ? x[8] * DEG : x[ix[c]]); out.u[c].push(U(x)[[2, 1, 0, 3][c]]); } x = rk4(F, x, h); } } return out; }

  /* ---------- a drone already hovering high above the pad ---------- */
  function aloft(o, alt = 40) { const s = new S.Sim(Object.assign({ hour: 12, wind: 0, turb: 0, seed: 7 }, o)), M = s.f; s.p[2] += alt; s.landed = false; s.armed = true; s.armT = -9; s.fs = {}; s.home = [0, 0, s.ter(0, 0) + M.legH]; s.frame = null; s.rc = [1500, 1500, 1500, 1500, 1000, 1000, 1000, 1000]; const w = Math.sqrt(M.mass * s.site.g / 4 / (M.ct * S.airAt(s.site, s.o.hour, alt).rho * M.A * M.R * M.R)); s.mw = [w, w, w, w]; s.cmd = s.mw.slice(); return s; }

  /* ---------- the linear model against the full simulator, with the same small pushes and no autopilot ---------- */
  function checkLinear(M, T = 4) {
    const s = aloft({ airframe: M.airframe, payload: M.m - S.AIRFRAMES[M.airframe].mass }); s.f.cg = [0, 0]; s.o.wind = 0; const z0 = s.p[2], push = t => { const d = (a, w) => t < a || t >= a + 2 * w ? 0 : t < a + w ? 1 : -1; return [2 * d(0.3, 0.5), 0.015 * d(0.6, 0.2), 0.015 * d(1.2, 0.2), 0.012 * d(1.8, 0.3)]; }, k = M.f.ct * S.airAt(s.site, 12, 40).rho * M.f.A * M.f.R * M.f.R;
    s.control = function () { const u = push(this.t), all = [M.W + u[0], u[1], u[2], u[3]]; this.cmd = M.unmix.map(r => Math.sqrt(Math.max(0, r.reduce((a, v, i) => a + v * all[i], 0)) / k)); };
    const out = { t: [], u: [[], [], [], []], sim: STATES.map(() => []), lin: STATES.map(() => []) }; let x = new Array(12).fill(0), v = [0, 0, 0, 0]; const h = s.dt; s.v = [0, 0, 0];
    for (let n = 0; n * h <= T; n++) { if (n % 10 === 0) { const e = euler(s.q), y = [s.p[0], s.p[1], s.p[2] - z0, ...s.v, ...e, ...s.w], u = push(n * h); out.t.push(n * h); u.forEach((q, i) => out.u[i].push(q)); y.forEach((q, i) => { const c = i > 5 ? DEG : 1; out.sim[i].push(q * c); out.lin[i].push(x[i] * c); }); }
      const u = push(n * h); x = rk4(x => M.A.map((r, i) => r.reduce((a, q, j) => a + q * x[j], 0) + M.B[i].reduce((a, q, j) => a + q * v[j], 0)), x, h); v = v.map((q, i) => q + (u[i] - q) * h / M.tau); s.step(); }
    // fit as MATLAB's compare() reports it: 100 (1 - |y - model| / |y - mean y|)
    out.fit = out.sim.map((y, i) => { const m = y.reduce((a, b) => a + b, 0) / y.length; let a = 0, b = 0; y.forEach((q, j) => { a += (q - out.lin[i][j]) ** 2; b += (q - m) ** 2; }); return 100 * (1 - Math.sqrt(a / (b || 1e-12))); }); return out;
  }

  /* ---------- step tests ---------- */
  const AXES = { roll: { name: 'Roll', sym: 'φ', unit: '°', size: 10, u: 'Mφ, N·m' }, pitch: { name: 'Pitch', sym: 'θ', unit: '°', size: 10, u: 'Mθ, N·m' }, yaw: { name: 'Yaw', sym: 'ψ', unit: '°', size: 10, u: 'Mψ, N·m' }, z: { name: 'Height', sym: 'z', unit: ' m', size: 1, u: 'T, N' } };
  // rise 10 to 90 %, settling within 2 %, both counted from where it was just before the step; the error is against the real target
  function stepInfo(t, y, r, t0) { const end = r, i0 = t.findIndex(v => v >= t0); let a = null, b = null, hi = -1e9, set = t0; const y0 = y[Math.max(0, i0 - 1)], cross = (i, c) => { const u = (y[i - 1] - y0) / end, v = (y[i] - y0) / end; return t[i - 1] + (t[i] - t[i - 1]) * clamp((c - u) / (v - u || 1), 0, 1); }; for (let i = Math.max(1, i0); i < t.length; i++) { const k = (y[i] - y0) / end; if (a === null && k >= 0.1) a = cross(i, 0.1); if (b === null && k >= 0.9) b = cross(i, 0.9); hi = Math.max(hi, k); if (Math.abs(k - 1) > 0.02) set = t[i]; } const last = y.slice(-25).reduce((s, v) => s + v, 0) / 25; return { rise: a !== null && b !== null ? b - a : null, over: Math.max(0, (hi - 1) * 100), settle: set < t[t.length - 1] - 0.05 ? set - t0 : null, error: end - last }; }
  // commands a step from a steady hover, in still air with perfect sensors, so only the controller shows
  function step(axis, control, o = {}, T = 6) {
    const s = aloft(Object.assign({}, o, { control })), t0 = 0.5, pre = 6, clock = () => (typeof performance !== 'undefined' ? performance : Date).now(), c0 = clock(); s.mode = axis === 'z' ? 'LOITER' : 'STABILIZE'; s.run(pre); const e0 = euler(s.q), z0 = s.p[2], w0 = s.yawT, out = { axis, control, t: [], ref: [], y: [], u: [] }, a = AXES[axis], n0 = s.n; let on = false;
    while ((s.n - n0) * s.dt <= T + 1e-9) { const t = (s.n - n0) * s.dt; if (!on && t >= t0 - 1e-9) { on = true; if (axis === 'roll') s.rc[0] = 1500 + 500 * a.size / s.f.tilt; if (axis === 'pitch') s.rc[1] = 1500 + 500 * a.size / s.f.tilt; if (axis === 'yaw') s.yawT = wrap(w0 + a.size / DEG); if (axis === 'z') s.lo.z = z0 + a.size; }
      if ((s.n - n0) % 10 === 0) { const e = euler(s.q); out.t.push(t); out.ref.push(on ? a.size : 0); out.y.push(axis === 'roll' ? e[0] * DEG : axis === 'pitch' ? e[1] * DEG : axis === 'yaw' ? wrap(e[2] - w0) * DEG : s.p[2] - z0); out.u.push(axis === 'z' ? s.U[0] : s.U[{ roll: 1, pitch: 2, yaw: 3 }[axis]]); } s.step(); }
    out.ms = (clock() - c0) / ((T + pre) / 50); out.info = stepInfo(out.t, out.y, a.size, t0); return out;
  }
  // through north: from 350 degrees to 10 degrees on the compass, the short way
  function yawWrap(control, o = {}) { const s = aloft(Object.assign({}, o, { control })); s.mode = 'STABILIZE'; const a = 10 / DEG; s.q = [Math.cos(a / 2), 0, 0, Math.sin(a / 2)]; s.yawT = a; s.run(3); const n0 = s.n, out = { t: [], ref: [], y: [], u: [], e: [] }, deg = v => ((-v * DEG) % 360 + 360) % 360; let turned = 0, was = euler(s.q)[2]; while ((s.n - n0) * s.dt <= 4) { const t = (s.n - n0) * s.dt; if (t >= 0.5) s.yawT = -a; const y = euler(s.q)[2]; turned += Math.abs(wrap(y - was)); was = y; if ((s.n - n0) % 10 === 0) { out.t.push(t); out.ref.push(deg(s.yawT)); out.y.push(deg(y)); out.e.push(wrap(s.yawT - y) * DEG); out.u.push(s.U[3]); } s.step(); } out.turned = turned * DEG; return out; }
  // hold a spot in a breeze on real sensors
  function* hover(control, o = {}) { const s = new S.Sim(Object.assign({ hour: 12, wind: 3, windDir: 180, turb: 0.25, seed: 11, sensors: true }, o, { control })), p = S.pilot(); s.mission = [{ cmd: 'TAKEOFF', alt: 12 }]; const r = recorder(); while (s.t < 24 && !s.crashed) { if (s.n % 10 === 0) p(s); s.step(); if (s.n % 4000 === 0) yield; } const t0 = s.t; while (s.t < t0 + 20 && !s.crashed) { if (s.n % 10 === 0) r.add(s, s.t - t0); s.step(); if (s.n % 4000 === 0) yield; } return r; }

  /* ---------- flight recorder: everything at 50 times a second ---------- */
  const CH = ['t', 'x', 'y', 'z', 'vx', 'vy', 'vz', 'phi', 'theta', 'psi', 'p', 'q', 'r', 'xd', 'yd', 'zd', 'phid', 'thetad', 'psid', 'T', 'Mphi', 'Mtheta', 'Mpsi', 'T1', 'T2', 'T3', 'T4', 'n1', 'n2', 'n3', 'n4', 'FTx', 'FTy', 'FTz', 'FDx', 'FDy', 'FDz', 'FWz', 'FNx', 'FNy', 'FNz', 'wind', 'volt', 'amp', 'power', 'soc', 'agl'];
  const UNITS = { t: 's', x: 'm', y: 'm', z: 'm', vx: 'm/s', vy: 'm/s', vz: 'm/s', phi: 'deg', theta: 'deg', psi: 'deg', p: 'deg/s', q: 'deg/s', r: 'deg/s', T: 'N', Mphi: 'N*m', Mtheta: 'N*m', Mpsi: 'N*m' };
  function recorder(cap = 24000) {
    const R = { n: 0, every: 1, skip: 0, cap }; for (const k of CH) R[k] = new Float32Array(cap);
    R.clear = () => { R.n = 0; R.every = 1; R.skip = 0; };
    R.add = (s, t = s.t) => { if (R.skip++ % R.every) return; if (R.n === cap) { for (const k of CH) for (let i = 0; i < cap / 2; i++) R[k][i] = R[k][i * 2]; R.n = cap / 2; R.every *= 2; } // when full, keep every second sample
      const i = R.n++, e = euler(s.q), z0 = s.ter(0, 0) + s.f.legH, g = s.tgt, d = s.Fd ? lean(s.Fd, e[2]) : [NaN, NaN], set = (a, v) => { R[a][i] = v; };
      set('t', t); set('x', s.p[0]); set('y', s.p[1]); set('z', s.p[2] - z0); set('vx', s.v[0]); set('vy', s.v[1]); set('vz', s.v[2]); set('phi', e[0] * DEG); set('theta', e[1] * DEG); set('psi', e[2] * DEG); set('p', s.w[0] * DEG); set('q', s.w[1] * DEG); set('r', s.w[2] * DEG);
      set('xd', g ? g[0] : NaN); set('yd', g ? g[1] : NaN); set('zd', g ? g[2] - z0 : NaN); set('phid', d[0] * DEG); set('thetad', d[1] * DEG); set('psid', s.Fd ? wrap(s.yawT) * DEG : NaN); set('T', s.thrust); set('Mphi', s.M[0]); set('Mtheta', s.M[1]); set('Mpsi', s.M[2]);
      for (let k = 0; k < 4; k++) { set('T' + (k + 1), s.rt[k]); set('n' + (k + 1), s.mw[k] * 9.5493); } ['x', 'y', 'z'].forEach((a, k) => { set('FT' + a, s.FT[k]); set('FD' + a, s.FD[k]); set('FN' + a, s.contact ? NaN : s.FN[k]); }); // touching the ground, the legs push too
      set('FWz', -s.f.mass * s.site.g); set('wind', Math.hypot(s.windNow[0], s.windNow[1])); set('volt', s.batt.V); set('amp', s.batt.I); set('power', s.power || 0); set('soc', s.batt.soc * 100); set('agl', s.agl); };
    R.get = k => R[k].subarray(0, R.n); return R;
  }
  const HEAD = { FTx: 'thrust_x_N', FTy: 'thrust_y_N', FTz: 'thrust_z_N', FDx: 'drag_x_N', FDy: 'drag_y_N', FDz: 'drag_z_N', FWz: 'weight_z_N', FNx: 'net_x_N', FNy: 'net_y_N', FNz: 'net_z_N', n1: 'rpm1', n2: 'rpm2', n3: 'rpm3', n4: 'rpm4', T1: 'T1_N', T2: 'T2_N', T3: 'T3_N', T4: 'T4_N', T: 'T_N', Mphi: 'Mphi_Nm', Mtheta: 'Mtheta_Nm', Mpsi: 'Mpsi_Nm', t: 't_s', wind: 'wind_mps', volt: 'battery_V', amp: 'battery_A', power: 'power_W', soc: 'battery_pct', agl: 'above_ground_m', p: 'p_dps', q: 'q_dps', r: 'r_dps' };
  const csv = R => { const rows = [CH.map(k => HEAD[k] || k + (/^v/.test(k) ? '_mps' : /phi|theta|psi/.test(k) ? '_deg' : '_m')).join()]; for (let i = 0; i < R.n; i++) rows.push(CH.map(k => { const v = R[k][i]; return Number.isFinite(v) ? +v.toPrecision(6) : 'NaN'; }).join()); return rows.join('\n'); };

  /* ---------- path tests ---------- */
  // 1. on the way to the football ground something fails: turn to the nearest clear landing spot and land
  function* divert(control, o = {}) {
    const s = new S.Sim(Object.assign({ hour: 12, wind: 3, windDir: 180, turb: 0.2, seed: 5, param: { FENCE_RADIUS: 900 } }, o, { control })), goal = [178 - C.N0, C.E0 - 288], spots = []; /* clear places on a 14 m grid */ s.rc = [1500, 1500, 1000, 1500, 1500, 1500, 1000, 1000]; s.arm(); s.rc[2] = 1500; s.guide(goal[0], goal[1], 15);
    for (let x = -40; x <= 190; x += 14) for (let y = -290; y <= 40; y += 14) if (N.room(x + C.N0, C.E0 - y, 5)) spots.push([x, y]); const r = recorder(); let sw = null, pick = null;
    while (s.t < 200 && !s.done && !s.crashed) { if (!sw && s.phase === 1 && Math.hypot(s.p[0], s.p[1]) > 130) { sw = { t: s.t, x: s.p[0], y: s.p[1] }; const at = [s.p[0] + s.v[0] * 0.9, s.p[1] + s.v[1] * 0.9]; pick = spots.map(q => [Math.hypot(q[0] - at[0], q[1] - at[1]), q]).sort((a, b) => a[0] - b[0])[0][1]; s.guide(pick[0], pick[1], 15, true); } if (s.n % 10 === 0) r.add(s); s.step(); if (s.n % 4000 === 0) yield; }
    return { r, goal, spots, sw, pick, miss: Math.hypot(s.p[0] - pick[0], s.p[1] - pick[1]), ok: s.done && !s.crashed && !s.damaged, end: s.t };
  }
  // 2. between the buildings: every wall and tree at one flying height becomes a no-go cell, Dijkstra finds the cheapest way, the drone follows it
  const MAZE = { x0: -70, x1: 83, y0: -253, y1: 50, d: 3, z: 14, keep: 4, from: [0, 10], to: [36, -215], speed: 4 };
  function plan(q = MAZE) {
    const W = Math.floor((q.x1 - q.x0) / q.d) + 1, H = Math.floor((q.y1 - q.y0) / q.d) + 1, site = S.SITES.kamand, z0 = site.terrain(0, 0), bad = new Uint8Array(W * H), at = (i, j) => [q.x0 + i * q.d, q.y0 + j * q.d], id = (i, j) => j * W + i;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const [x, y] = at(i, j); if (S.topOver(site, x, y, q.keep) > z0 + q.z - 2) bad[id(i, j)] = 1; }
    // distance to the nearest no-go cell, so the way keeps to the middle of the gaps
    const D = new Float32Array(W * H).fill(99); for (let k = 0; k < W * H; k++) if (bad[k]) D[k] = 0; for (const [a, b, c, dir] of [[0, H, 1, 1], [H - 1, -1, -1, -1]]) for (let j = a; j !== b; j += c) for (let i = dir > 0 ? 0 : W - 1; i >= 0 && i < W; i += dir) for (const [u, v] of [[-1, 0], [0, -1], [-1, -1], [1, -1]]) { const m = i + u * dir, n = j + v * dir; if (m >= 0 && m < W && n >= 0 && n < H) D[id(i, j)] = Math.min(D[id(i, j)], D[id(m, n)] + Math.hypot(u, v)); }
    const cell = p => [Math.round((p[0] - q.x0) / q.d), Math.round((p[1] - q.y0) / q.d)], a = cell(q.from), b = cell(q.to), best = new Float64Array(W * H).fill(Infinity), prev = new Int32Array(W * H).fill(-1), heap = [[0, id(...a)]]; best[id(...a)] = 0; let seen = 0;
    const push = e => { let i = heap.push(e) - 1; while (i) { const p = i - 1 >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } }, pop = () => { const top = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c; } } return top; };
    while (heap.length) { const [c, k] = pop(); if (c > best[k]) continue; seen++; if (k === id(...b)) break; const i = k % W, j = (k - i) / W; for (let u = -1; u < 2; u++) for (let v = -1; v < 2; v++) { if (!u && !v) continue; const m = i + u, n = j + v; if (m < 0 || n < 0 || m >= W || n >= H) continue; const t = id(m, n); if (bad[t]) continue; const w = c + Math.hypot(u, v) * (1 + 6 / (1 + D[t])); if (w < best[t]) { best[t] = w; prev[t] = k; push([w, t]); } } }
    const path = []; for (let k = id(...b); k >= 0; k = prev[k]) path.push(at(k % W, (k - k % W) / W)); path.reverse(); if (best[id(...b)] === Infinity) return { W, H, bad, q, path: [], seen, length: 0 };
    let L = 0; for (let i = 1; i < path.length; i++) L += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]); return { W, H, bad, q, path, seen, length: L };
  }
  function* maze(control, o = {}, P = plan()) {
    const q = P.q, s = aloft(Object.assign({ wind: 2, windDir: 180, turb: 0.2, seed: 9 }, o, { control }), q.z), pts = P.path, run = [0]; for (let i = 1; i < pts.length; i++) run.push(run[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); s.p[0] = pts[0][0]; s.p[1] = pts[0][1]; s.mode = 'LOITER'; s.param.FENCE_RADIUS = 900; s.param.RTL_ALT = 60;
    const r = recorder(), L = run[run.length - 1]; s.preview = t => { const a = pos(d + v * t), b = pos(d + v * t + 0.5), h = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [a[0], a[1], (b[0] - a[0]) / h * v, (b[1] - a[1]) / h * v]; }; /* MPC is told the path ahead */ const pos = d => { d = clamp(d, 0, L); let i = 1; while (i < run.length - 1 && run[i] < d) i++; const u = (d - run[i - 1]) / (run[i] - run[i - 1] || 1), a = pts[i - 1], b = pts[i]; return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, Math.atan2(b[1] - a[1], b[0] - a[0])]; }; let d = 0, v = 0; s.run(3); const t0 = s.t; let near = 99, err = 0, n = 0, worst = 0;
    while (s.t - t0 < L / q.speed + 12 && !s.crashed) { v = Math.min(q.speed, v + 2 * s.dt * 2, Math.sqrt(4 * Math.max(0, L - d))); d += v * s.dt; const c = pos(d), k = pos(d + 0.5), h = Math.hypot(k[0] - c[0], k[1] - c[1]) || 1; s.hold = [c[0], c[1]]; if (s.lo) { s.lo.v = v > 0.05 && L - d > 0.5 ? [(k[0] - c[0]) / h * v, (k[1] - c[1]) / h * v] : [0, 0]; } if (L - d > 6) { const f = pos(d + 6); s.yawT = Math.atan2(f[1] - c[1], f[0] - c[0]); }
      if (s.n % 10 === 0) { r.add(s, s.t - t0); let m = 1e9; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], x = b[0] - a[0], y = b[1] - a[1], u = clamp(((s.p[0] - a[0]) * x + (s.p[1] - a[1]) * y) / (x * x + y * y || 1), 0, 1); m = Math.min(m, Math.hypot(s.p[0] - a[0] - x * u, s.p[1] - a[1] - y * u)); } worst = Math.max(worst, m); err += m * m; n++; if (s.n % 100 === 0) for (let e = 0.5; e < 6; e += 0.5) if (S.topOver(s.site, s.p[0], s.p[1], e) > s.p[2] - 0.3) { near = Math.min(near, e); break; } }
      s.step(); if (s.n % 4000 === 0) yield; }
    return { r, P, L, worst, rms: Math.sqrt(err / n), near, ok: !s.crashed && !s.damaged && Math.hypot(s.p[0] - pts[pts.length - 1][0], s.p[1] - pts[pts.length - 1][1]) < 1.5, time: s.t - t0 };
  }

  /* ---------- the same model as a MATLAB script ---------- */
  function matlab(M) {
    const n = v => Number.isInteger(v) ? String(v) : String(+v.toPrecision(6)), mat = (name, X, note) => `${name} = [ ...\n${X.map(r => '    ' + r.map(v => n(v).padStart(9)).join(' ')).join('; ...\n')}];${note ? ' % ' + note : ''}`, f = M.f;
    return `%% IIT Kamand drone simulator: state-space model at hover
% ${f.name}, ${M.m.toFixed(2)} kg, air ${M.air.rho.toFixed(3)} kg/m^3, from the simulator's own physics
% States  x = [x y z vx vy vz phi theta psi p q r]'   (m, m/s, rad, rad/s; x north, y west, z up)
% Inputs  u = [T Mphi Mtheta Mpsi]' measured from hover (N, N m)
% Outputs y = [x y z phi theta psi]'
clear; clc; close all

%% Parameters
m = ${n(M.m)};  g = ${n(M.g)};              % kg, m/s^2
Ixx = ${n(f.Ix)};  Iyy = ${n(f.Iy)};  Izz = ${n(f.Iz)};   % kg m^2
L = ${n(f.arm)};                         % m, centre to motor
k = ${M.k.toExponential(4)};                    % N/(rad/s)^2, thrust T_i = k*w_i^2
b = ${M.b.toExponential(4)};                    % N m/(rad/s)^2, drag torque
tau = ${n(M.tau)};                       % s, motor time constant
w_hover = sqrt(m*g/(4*k));           % rad/s, about ${Math.round(M.wh * 9.5493)} rpm

%% State-space matrices
${mat('A', M.A)}

${mat('B', M.B)}

${mat('C', M.C)}

D = zeros(6,4);

states  = {'x','y','z','vx','vy','vz','phi','theta','psi','p','q','r'};
inputs  = {'T','Mphi','Mtheta','Mpsi'};
outputs = {'x','y','z','phi','theta','psi'};
sys = ss(A,B,C,D,'StateName',states,'InputName',inputs,'OutputName',outputs)

controllability = rank(ctrb(A,B))    % ${M.ctrb} of 12
observability   = rank(obsv(A,C))    % ${M.obsv} of 12
open_loop_poles = eig(A)

%% Rotor thrusts: [T; Mphi; Mtheta; Mpsi] = Mix*[T1; T2; T3; T4]
% 1 front right, 2 rear left, 3 front left, 4 rear right
${mat('Mix', M.mix)}
T_hover = Mix \\ [m*g; 0; 0; 0]       % N per rotor

%% LQR with Bryson weights: 1/(largest accepted value)^2
Q = diag(1./[${M.okX.map(n).join(' ')}].^2);
R = diag(1./[${M.okU.map(n).join(' ')}].^2);
K = lqr(A,B,Q,R)
sys_cl = ss(A-B*K, B*K, C, D*K);
closed_loop_poles = eig(A-B*K)

%% Graphs of the model
t = 0:0.01:8;  name = {'x, m','y, m','z, m','\\psi, deg'};  ix = [1 2 3 9];  size_ = [1 1 1 pi/6];  gain = [1 1 1 180/pi];  row = [1 2 3 6];
figure('Name','Closed-loop step response','Color','w')
for i = 1:4
    r = zeros(numel(t),12);  r(:,ix(i)) = size_(i);
    y = lsim(sys_cl, r, t);
    subplot(2,2,i);  plot(t, gain(i)*r(:,ix(i)), '--', t, gain(i)*y(:,row(i)), 'LineWidth',1.2);  grid on
    xlabel('Time (s)');  ylabel(name{i});  legend('target','actual','Location','southeast')
end
figure('Name','Poles','Color','w');  plot(real(eig(A)),imag(eig(A)),'x', real(eig(A-B*K)),imag(eig(A-B*K)),'o','LineWidth',1.5,'MarkerSize',8)
grid on;  xlabel('Real part (1/s)');  ylabel('Imaginary part (1/s)');  legend('without control','with LQR','Location','northwest')

%% Graphs of a flight: save the CSV from the simulator next to this file first
if isfile('kamand_flight.csv')
    F = readtable('kamand_flight.csv');  t = F.t_s;
    figure('Name','States','Color','w')
    subplot(2,2,1);  plot(t,[F.x_m F.y_m F.z_m]);              grid on;  title('Position');       ylabel('m');      legend('x','y','z')
    subplot(2,2,2);  plot(t,[F.vx_mps F.vy_mps F.vz_mps]);     grid on;  title('Velocity');       ylabel('m/s');    legend('v_x','v_y','v_z')
    subplot(2,2,3);  plot(t,[F.phi_deg F.theta_deg F.psi_deg]);grid on;  title('Angles');         ylabel('deg');    legend('\\phi','\\theta','\\psi');  xlabel('Time (s)')
    subplot(2,2,4);  plot(t,[F.p_dps F.q_dps F.r_dps]);        grid on;  title('Rotation rates'); ylabel('deg/s');  legend('p','q','r');  xlabel('Time (s)')
    figure('Name','Inputs and rotor thrusts','Color','w')
    subplot(2,2,1);  plot(t,F.T_N);                            grid on;  title('Total thrust T');  ylabel('N')
    subplot(2,2,2);  plot(t,[F.Mphi_Nm F.Mtheta_Nm F.Mpsi_Nm]);grid on;  title('Torques');         ylabel('N m');    legend('M_\\phi','M_\\theta','M_\\psi')
    subplot(2,2,3);  plot(t,[F.T1_N F.T2_N F.T3_N F.T4_N]);    grid on;  title('Rotor thrusts');   ylabel('N');      legend('T_1','T_2','T_3','T_4');  xlabel('Time (s)')
    subplot(2,2,4);  plot(t,[F.thrust_z_N F.drag_z_N F.weight_z_N F.net_z_N]); grid on; title('Vertical forces'); ylabel('N'); legend('thrust','drag','weight','net'); xlabel('Time (s)')
    figure('Name','Path','Color','w');  plot3(F.xd_m,F.yd_m,F.zd_m,'--',F.x_m,F.y_m,F.z_m,'LineWidth',1.2)
    grid on;  axis equal;  xlabel('x north (m)');  ylabel('y west (m)');  zlabel('z (m)');  legend('target','actual')
end
`;
  }
  return { STATES, INPUTS, OUTPUTS, AXES, CH, UNITS, CTL, DEG, euler, lean, model, closedStep, checkLinear, aloft, step, stepInfo, yawWrap, hover, divert, plan, maze, recorder, csv, matlab, eig, rank, MAZE };
});
