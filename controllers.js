/* Flight controllers for the simulator. No dependencies. Each turns the same target (position, speed, height, yaw)
   into a force and torques; the mixer, failsafes and parachute around them are shared, so comparisons are fair.

   p, pd, pid   loops inside loops, as in ArduPilot: position sets speed, speed sets lean, lean sets rotation rate, rate sets torque.
                P uses only the proportional terms, PD adds the derivative terms, PID adds the integral terms as well.
   mpc          model predictive control: every 20 ms it predicts the next 2 s and picks the pushes that fit the target best
                without passing the lean, thrust and torque limits. Lean and yaw are predicted the same way over a shorter time. */
(function (root, make) { const node = typeof module === 'object' && module.exports, C = make(); if (node) module.exports = C; else root.Controllers = C; })(typeof self !== 'undefined' ? self : this, function () {
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const LIST = [
    { id: 'p', name: 'P', long: 'Proportional', note: 'Pushes back in proportion to the error. Wind or a chipped propeller leaves it hanging a little off target.' },
    { id: 'pd', name: 'PD', long: 'Adds damping', note: 'P plus a derivative term that brakes early, so the gains can be higher. Quicker and calmer than P, but still hangs off target in wind.' },
    { id: 'pid', name: 'PID', long: 'Adds memory', note: 'PD plus an integral that adds up the error until it is gone. This is what a real Pixhawk runs.' },
    { id: 'mpc', name: 'MPC', long: 'Looks ahead', note: 'Predicts the next 2 seconds with a model of the drone and the wind, and plans pushes that stay inside its limits.' }
  ];

  /* ---------- matrix helpers ---------- */
  const mul = (A, B) => A.map(r => B[0].map((_, j) => r.reduce((s, v, k) => s + v * B[k][j], 0))), tr = A => A[0].map((_, j) => A.map(r => r[j])), add = (A, B, k = 1) => A.map((r, i) => r.map((v, j) => v + k * B[i][j])), eye = n => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => +(i === j)));
  function inverse(M) { const n = M.length, A = M.map((r, i) => r.concat(eye(n)[i])); for (let i = 0; i < n; i++) { let p = i; for (let k = i + 1; k < n; k++) if (Math.abs(A[k][i]) > Math.abs(A[p][i])) p = k; [A[i], A[p]] = [A[p], A[i]]; const d = A[i][i]; for (let j = 0; j < 2 * n; j++) A[i][j] /= d; for (let k = 0; k < n; k++) if (k !== i) { const f = A[k][i]; if (f) for (let j = 0; j < 2 * n; j++) A[k][j] -= f * A[i][j]; } } return A.map(r => r.slice(n)); }
  // continuous LQR for one input, by iterating the discrete Riccati equation at a fine step until it settles (used by the State space tab)
  function lqr(A, b, q, r, h) {
    const n = A.length, Ah = add(eye(n), A.map(x => x.map(v => v * h))), A2 = add(Ah, mul(A, A).map(x => x.map(v => v * h * h / 2))), B = add(b.map(v => [v * h]), mul(A, b.map(v => [v])).map(x => [x[0] * h * h / 2])), Q = A.map((_, i) => A.map((_, j) => i === j ? q[i] * h : 0)); let P = Q, K = null;
    for (let it = 0; it < 20000; it++) { const PB = mul(P, B), S = r * h + mul(tr(B), PB)[0][0]; K = mul(tr(PB), A2)[0].map(v => v / S); const C = add(A2, mul(B, [K]), -1), N = add(add(Q, mul(tr(C), mul(P, C))), K.map((ki, i) => K.map(kj => ki * kj * r * h))); let d = 0, m = 0; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { d = Math.max(d, Math.abs(N[i][j] - P[i][j])); m = Math.max(m, Math.abs(N[i][j])); } P = N; if (d < 1e-10 * m) break; }
    return K;
  }

  /* ---------- shared pieces ---------- */
  const cap = (a, g, tiltMax, s) => { const h = Math.hypot(a[0], a[1]), c = Math.tan(tiltMax) * (g + a[2]); if (s) s.cut = h > c ? [a[0] / h, a[1] / h] : null; if (h > c) { a[0] *= c / h; a[1] *= c / h; } return a; }; // the lean limit holds even while descending
  const lift = (s, inc) => s.full && inc > 0 ? 0 : inc, free = (s, i, inc) => !s.landed && !(s.cut && s.cut[i] * inc > 0); // integrals may not wind up against the motors' limit or the lean limit
  const climbRate = (f, c) => c.vzOnly !== null ? c.vzOnly : c.tv[2] + clamp(1.1 * (c.tz - c.E.p[2]), -f.climb, f.climb);

  /* ---------- P, PD and PID ---------- */
  function cascade(f, g, D, I) {
    const kp = f.kPos * (D ? 1.2 : 1), kv = f.kVel * (D ? 1.35 : 1), ka = f.kAtt * (D ? 1.3 : 1), kr = f.kRate * (D ? 1.35 : 1), kz = D ? 3.2 : 2.5, dv = D ? 0.22 : 0, dr = D ? 0.4 : 0; let v0 = null, w0 = null; const av = [0, 0, 0], aw = [0, 0];
    return {
      get: () => ({ v0, w0, av: av.slice(), aw: aw.slice() }), set(o) { v0 = o.v0; w0 = o.w0; o.av.forEach((v, i) => { av[i] = v; }); o.aw.forEach((v, i) => { aw[i] = v; }); }, // everything it remembers, for saving a flight
      gains: { kp, kv, ka, kr, kz, dv, dr, i: I },
      force(s, c, dt) {
        const { E, tp, tv, ta, tiltMax } = c, S = s.int, a = [0, 0, 0], lim = g * Math.tan(tiltMax); if (D) { if (v0) for (let i = 0; i < 3; i++) av[i] += ((E.v[i] - v0[i]) / dt - av[i]) * dt * 5; v0 = E.v.slice(); }
        if (!c.blind) for (let i = 0; i < 2; i++) { const e = tv[i] + clamp(kp * (tp[i] - E.p[i]), -f.vmax, f.vmax) - E.v[i]; if (I && free(s, i, e)) S[i] = clamp(S[i] + e * kv * 0.25 * dt, -lim * 0.8, lim * 0.8); a[i] = kv * e + S[i] + dv * (ta[i] - av[i]); } else S[0] = S[1] = 0; // no position: stay level and descend
        const ez = climbRate(f, c) - E.v[2]; if (I) S[2] = clamp(S[2] + lift(s, ez) * 0.8 * dt, -g * 0.4, g * 0.4); a[2] = clamp(kz * ez + S[2] - dv * av[2], -g * 0.6, g * 1.5);
        cap(a, g, tiltMax, s); return [a[0] * f.mass, a[1] * f.mass, (g + a[2]) * f.mass];
      },
      torque(s, c, dt) {
        const e = c.e, w = s.w, r = [clamp(2 * ka * e[1], -3, 3), clamp(2 * ka * e[2], -3, 3)], rz = clamp(2 * f.kYaw * (D ? 1.35 : 1) * e[3], -0.8, 0.8), t = s.trim, ki = f.kRate * f.kRate * 0.22, o = [0, 0]; if (D) { if (w0) for (let i = 0; i < 2; i++) aw[i] += ((w[i] - w0[i]) / dt - aw[i]) * dt * 60; w0 = [w[0], w[1]]; }
        for (let i = 0; i < 2; i++) { t[i] = I && !s.landed ? clamp(t[i] + (r[i] - w[i]) * ki * dt, -ki * 0.6, ki * 0.6) : 0; o[i] = kr * (r[i] - w[i]) + t[i] - dr * aw[i]; } // the slow integral keeps a weak propeller from leaving it leaning
        if (I) t[2] = s.landed ? 0 : clamp(t[2] + (rz - w[2]) * 6 * dt, -1, 1); return [f.Ix * o[0], f.Iy * o[1], f.Iz * (f.kRate * 0.4 * (rz - w[2]) + (I ? t[2] : 0))];
      }
    };
  }

  /* ---------- MPC ---------- */
  /* One axis: x' = A x + b u + e d. Finds u0..uN-1 that keep x near its future targets with small, smooth pushes, between lo and hi.
     Without a limit in the way the answer is one matrix product; with one, an accelerated projected-gradient search refines it. */
  function horizon(Ac, bc, ec, q, r, s, h, N) {
    const n = Ac.length, sub = 20, hh = h / sub; let A = eye(n), B = bc.map(() => 0), E = ec.map(() => 0); const M = add(eye(n), Ac.map(x => x.map(v => v * hh))); for (let i = 0; i < sub; i++) { A = mul(M, A); B = mul(M, B.map(v => [v])).map((v, j) => v[0] + bc[j] * hh); E = mul(M, E.map(v => [v])).map((v, j) => v[0] + ec[j] * hh); }
    const Phi = [], Psi = [], Gam = []; let P = eye(n), e = ec.map(() => 0); const G = [B]; for (let k = 1; k < N; k++) G.push(mul(A, G[k - 1].map(v => [v])).map(v => v[0])); for (let k = 0; k < N; k++) { P = mul(A, P); e = mul(A, e.map(v => [v])).map((v, j) => v[0] + E[j]); for (let i = 0; i < n; i++) { Phi.push(P[i]); Psi.push(e[i]); Gam.push(Array.from({ length: N }, (_, j) => j <= k ? G[k - j][i] : 0)); } }
    const W = Phi.map((_, i) => q[i % n]), H = zeros(N); for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { let v = 0; for (let k = 0; k < W.length; k++) v += Gam[k][i] * W[k] * Gam[k][j]; if (i === j) v += r + s * (i < N - 1 ? 2 : 1); if (Math.abs(i - j) === 1) v -= s; H[i][j] = v; }
    const Hi = inverse(H), GW = tr(Gam).map(r2 => r2.map((v, k) => v * W[k])); let L = 0; for (const x of H) L = Math.max(L, x.reduce((a, v) => a + Math.abs(v), 0)); const U = new Float64Array(N), F = new Float64Array(N), Y = new Float64Array(N), V = new Float64Array(N), R = new Float64Array(n * N);
    return { N, h, U, hits: 0, solve(x, d, ref, last, lo, hi) { // ref[k][i]: target of state i after k + 1 steps
      for (let k = 0; k < N; k++) for (let i = 0; i < n; i++) { const m = k * n + i; let v = Psi[m] * d - ref[k][i]; for (let j = 0; j < n; j++) v += Phi[m][j] * x[j]; R[m] = v; } for (let i = 0; i < N; i++) { let v = i ? 0 : -s * last; const row = GW[i]; for (let k = i * n; k < R.length; k++) v += row[k] * R[k]; F[i] = v; }
      let out = false; for (let i = 0; i < N; i++) { let v = 0; for (let j = 0; j < N; j++) v -= Hi[i][j] * F[j]; U[i] = v; if (v < lo || v > hi) out = true; } if (!out) return U[0];
      this.hits++; for (let i = 0; i < N; i++) Y[i] = U[i] = clamp(U[i], lo, hi); let t = 1; for (let it = 0; it < 40; it++) { let ch = 0; for (let i = 0; i < N; i++) { let v = F[i]; for (let j = 0; j < N; j++) v += H[i][j] * Y[j]; V[i] = clamp(Y[i] - v / L, lo, hi); } const t2 = (1 + Math.sqrt(1 + 4 * t * t)) / 2, m = (t - 1) / t2; for (let i = 0; i < N; i++) { ch = Math.max(ch, Math.abs(V[i] - U[i])); Y[i] = V[i] + m * (V[i] - U[i]); U[i] = V[i]; } t = t2; if (ch < 1e-3 * (hi - lo)) break; } return U[0]; } };
  }
  const zeros = n => Array.from({ length: n }, () => new Array(n).fill(0));
  function mpc(f, g) {
    const lag = 0.17, cx = 0.125, cz = 0.66, H = 0.1, N = 20, mot = f.tau, yawMax = 2.4; // time constants of the lean, air drag, inflow, and the plan's step
    const X = horizon([[0, 1, 0], [0, -cx, 1], [0, 0, -1 / lag]], [0, 0, 1 / lag], [0, 1, 0], [5, 1.4, 0], 0.02, 0.35, H, N), Z = horizon([[0, 1], [0, -cz]], [0, 1], [0, 1], [14, 3], 0.02, 0.08, H, N), T = horizon([[0, 1, 0], [0, 0, 1], [0, 0, -1 / mot]], [0, 0, 1 / mot], [0, 1, 0], [420, 1.2, 0], 0.0006, 0.0025, 0.012, 20), Y = horizon([[0, 1], [0, 0]], [0, 1], [0, 1], [60, 9], 0.6, 0.6, 0.06, 20);
    const obs = () => ({ v: null, d: 0 }), ox = obs(), oy = obs(), oz = obs(), oa = [obs(), obs()], u = [0, 0, 0], act = [0, 0], al = [0, 0]; let next = 0, uy = 0; const rx = Array.from({ length: N }, () => [0, 0, 0]), ry = Array.from({ length: N }, () => [0, 0, 0]), rz = Array.from({ length: N }, () => [0, 0]), ra = Array.from({ length: 20 }, () => [0, 0, 0]), rw = Array.from({ length: 20 }, () => [0, 0]);
    // learns the steady push that the model does not explain: wind, a weak propeller, an off-centre battery
    const learn = (o, v, a, dt, k, hold, max) => { if (o.v === null || hold) { o.v = v; if (hold) o.d *= 1 - Math.min(1, dt); return o.d; } const e = v - o.v; o.v += dt * (a + o.d + 2 * k * e); o.d = clamp(o.d + dt * k * k * e, -max, max); return o.d; };
    // where the target will be: along the leg with the autopilot's own speed-up and braking, along a given path, or straight on
    function ahead(s, c, tan) { const l = s.leg, { tp, tv } = c; if (s.preview) { for (let k = 0; k < N; k++) { const q = s.preview((k + 1) * H); rx[k][0] = q[0]; ry[k][0] = q[1]; rx[k][1] = q[2]; ry[k][1] = q[3]; } return; }
      if (l && l.d && l.L > 0.01 && Math.abs(l.a[0] + l.d[0] * l.s - tp[0]) + Math.abs(l.a[1] + l.d[1] * l.s - tp[1]) < 1e-6) { const acc = g * tan * 0.35; let q = l.s, v = l.v; for (let k = 0; k < N; k++) { v = Math.min(v + acc * H, f.vmax, Math.sqrt(2 * acc * Math.max(0, l.L - q))); q = Math.min(l.L, q + v * H); rx[k][0] = l.a[0] + l.d[0] * q; ry[k][0] = l.a[1] + l.d[1] * q; rx[k][1] = l.d[0] * v; ry[k][1] = l.d[1] * v; } return; }
      for (let k = 0; k < N; k++) { const t = (k + 1) * H; rx[k][0] = tp[0] + tv[0] * t; ry[k][0] = tp[1] + tv[1] * t; rx[k][1] = tv[0]; ry[k][1] = tv[1]; } }
    return {
      get: () => ({ ox: { ...ox }, oy: { ...oy }, oz: { ...oz }, oa: oa.map(o => ({ ...o })), u: u.slice(), act: act.slice(), al: al.slice(), next, uy }), set(o) { Object.assign(ox, o.ox); Object.assign(oy, o.oy); Object.assign(oz, o.oz); o.oa.forEach((v, i) => Object.assign(oa[i], v)); [[u, o.u], [act, o.act], [al, o.al]].forEach(([a, b]) => b.forEach((v, i) => { a[i] = v; })); next = o.next; uy = o.uy; },
      horizons: { X, Z, T, Y }, push: () => [ox.d, oy.d, oz.d],
      force(s, c, dt) {
        const { E } = c, tan = Math.tan(c.tiltMax), q = s.q, uz = 1 - 2 * (q[1] * q[1] + q[2] * q[2]), ax = g * 2 * (q[1] * q[3] + q[0] * q[2]) / Math.max(0.5, uz), ay = g * 2 * (q[2] * q[3] - q[0] * q[1]) / Math.max(0.5, uz), hold = s.landed || c.blind;
        learn(ox, E.v[0], ax - cx * E.v[0], dt, 1.5, hold, 6); learn(oy, E.v[1], ay - cx * E.v[1], dt, 1.5, hold, 6); learn(oz, E.v[2], u[2] - cz * E.v[2], dt, 1.6, s.landed || s.full, 5);
        if ((next -= dt) <= 0) { next = 0.02; const lim = g * tan, room = Math.max(0.2, (s.lift || 2 * f.mass * g) / f.mass - g); if (c.blind) u[0] = u[1] = 0; else { ahead(s, c, Math.tan(f.tilt * Math.PI / 180)); for (let k = 0; k < N; k++) { const gx = rx[k][0] - E.p[0], gy = ry[k][0] - E.p[1], G = Math.hypot(gx, gy), most = 2 + 1.2 * f.vmax * (k + 1) * H; if (G > most) { rx[k][0] = E.p[0] + gx / G * most; ry[k][0] = E.p[1] + gy / G * most; rx[k][1] = gx / G * f.vmax; ry[k][1] = gy / G * f.vmax; } } /* left behind by the wind: catch up at full speed, not in one jump */ u[0] = X.solve([E.p[0], E.v[0], ax], ox.d, rx, u[0], -lim, lim); u[1] = X.solve([E.p[1], E.v[1], ay], oy.d, ry, u[1], -lim, lim); }
          for (let k = 0; k < N; k++) { const t = (k + 1) * H; if (c.vzOnly !== null) { rz[k][0] = E.p[2] + c.vzOnly * t; rz[k][1] = c.vzOnly; } else { const d = clamp(c.tz - E.p[2], -f.climb * t, f.climb * t); rz[k][0] = E.p[2] + d; rz[k][1] = Math.abs(d) >= f.climb * t - 1e-9 ? Math.sign(d) * f.climb : 0; } } u[2] = Z.solve([E.p[2], E.v[2]], oz.d, rz, u[2], -g * 0.6, room); }
        const k = (g + u[2]) / Math.max(g * 0.5, g + u[2] + oz.d), a = [u[0] * k, u[1] * k, u[2]]; /* wind through the rotors costs lift: lean by the angle that gives the planned push, not by the raw force */ cap(a, g, c.tiltMax, s); return [a[0] * f.mass, a[1] * f.mass, (g + a[2]) * f.mass];
      },
      torque(s, c, dt) {
        const w = s.w, J = [f.Ix, f.Iy], o = [0, 0], top = Math.min(110, 0.45 * (s.lift || 2 * f.mass * g) * f.a / f.Ix); // the mixer keeps this much of each motor for roll and pitch
        for (let i = 0; i < 2; i++) { const d = learn(oa[i], w[i], al[i], dt, 9, s.landed, 40), aim = clamp(2 * c.e[i + 1], -0.6, 0.6); for (const p of ra) p[0] = aim; act[i] = T.solve([0, w[i], al[i]], d, ra, act[i], -top, top); al[i] += (act[i] - al[i]) * dt / mot; o[i] = J[i] * act[i]; }
        for (const p of rw) p[0] = clamp(2 * c.e[3], -0.5, 0.5); uy = Y.solve([0, w[2]], 0, rw, uy, -yawMax, yawMax); return [o[0], o[1], f.Iz * uy];
      }
    };
  }

  const LAWS = { p: (f, g) => cascade(f, g, false, false), pd: (f, g) => cascade(f, g, true, false), pid: (f, g) => cascade(f, g, true, true), mpc };
  function make(id, f, g) { if (!LAWS[id] && API.more && API.more.has(id)) return API.more.make(id, f, g); /* only while the compare mode has them loaded */ const k = LAWS[id] ? id : 'pid', law = LAWS[k](f, g); law.id = k; return law; }
  const API = { LIST, make, lqr, horizon, inverse, more: null }; return API;
});
