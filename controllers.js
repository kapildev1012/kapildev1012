/* Flight controllers for the simulator. No dependencies. Each one turns the same target (position, velocity, height, yaw)
   into a force and torques; the mixer, failsafes and parachute logic around them are shared, so comparisons are fair.

   Linear      pid   cascaded P/PI loops, the way ArduPilot and most hobby flight controllers work
               lqr   linear-quadratic regulator: gains from solving the Riccati equation for the hover model
   Nonlinear   geo   geometric control on SO(3), after Lee, Leok and McClamroch (2010)
               smc   sliding mode with a smoothed switching term
   Learning    nn    neural network trained offline in this simulator (weights in policy.js)
               ada   geometric control plus a small network that learns the unknown push during the flight */
(function (root, make) {
  const node = typeof module === 'object' && module.exports, C = make(node ? (() => { try { return require('./policy.js'); } catch (e) { return null; } })() : root.Policy);
  if (node) module.exports = C; else root.Controllers = C;
})(typeof self !== 'undefined' ? self : this, function (Policy) {
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v, PI = Math.PI;
  const LIST = [
    { id: 'pid', kind: 'linear', name: 'PID', note: 'Cascaded P and PI loops, like ArduPilot. Simple, and what your real F450 will run.' },
    { id: 'lqr', kind: 'linear', name: 'LQR', note: 'One optimal gain matrix, solved from the hover model of the chosen aircraft.' },
    { id: 'geo', kind: 'nonlinear', name: 'Geometric', note: 'Works on the full 3D rotation, so it stays correct at steep angles where linear models stop holding.' },
    { id: 'smc', kind: 'nonlinear', name: 'Sliding mode', note: 'Pushes hard back to a chosen surface. Shrugs off wind and weight changes, but works the motors more.' },
    { id: 'nn', kind: 'learning', name: 'Neural net', note: 'A small network trained in this simulator turns errors straight into thrust and torque. If it leans too far, the geometric law takes over.' },
    { id: 'ada', kind: 'learning', name: 'Adaptive', note: 'Learns in flight: it starts knowing nothing about the wind, then learns the push on this aircraft while it flies.' }
  ];

  /* ---------- small matrix helpers for the Riccati solver ---------- */
  const mul = (A, B) => A.map(r => B[0].map((_, j) => r.reduce((s, v, k) => s + v * B[k][j], 0))), tr = A => A[0].map((_, j) => A.map(r => r[j])), add = (A, B, k = 1) => A.map((r, i) => r.map((v, j) => v + k * B[i][j]));
  // Continuous LQR for one input, by iterating the discrete Riccati equation at a fine step until it settles
  function lqr(A, b, q, r, h) {
    const n = A.length, I = A.map((_, i) => A.map((_, j) => +(i === j))), Ah = add(I, A.map(x => x.map(v => v * h))), A2 = add(Ah, mul(A, A).map(x => x.map(v => v * h * h / 2))), B = add(b.map(v => [v * h]), mul(A, b.map(v => [v])).map(x => [x[0] * h * h / 2])), Q = A.map((_, i) => A.map((_, j) => i === j ? q[i] * h : 0));
    let P = Q, K = null;
    for (let it = 0; it < 20000; it++) { const PB = mul(P, B), S = r * h + mul(tr(B), PB)[0][0]; K = mul(tr(PB), A2)[0].map(v => v / S); const C = add(A2, mul(B, [K]), -1), N = add(add(Q, mul(tr(C), mul(P, C))), K.map((ki, i) => K.map(kj => ki * kj * r * h))); let d = 0, m = 0; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { d = Math.max(d, Math.abs(N[i][j] - P[i][j])); m = Math.max(m, Math.abs(N[i][j])); } P = N; if (d < 1e-10 * m) break; }
    return K;
  }

  /* ---------- shared pieces ---------- */
  const cap = (a, g, tiltMax, s) => { const h = Math.hypot(a[0], a[1]), c = Math.tan(tiltMax) * (g + a[2]); if (s) s.cut = h > c ? [a[0] / h, a[1] / h] : null; if (h > c) { a[0] *= c / h; a[1] *= c / h; } return a; }; // the tilt limit holds even while descending
  const lift = (s, inc) => s.full && inc > 0 ? 0 : inc; // the height integrator may not wind up while the motors are already at full power
  const free = (s, i, inc) => !s.landed && !(s.cut && s.cut[i] * inc > 0); // anti-windup: at the lean limit, the integrator may only unwind
  const climbRate = (f, c) => c.vzOnly !== null ? c.vzOnly : c.tv[2] + clamp(1.1 * (c.tz - c.E.p[2]), -f.climb, f.climb);
  const eR = e => { const k = 2 * e[0]; return [k * e[1], k * e[2], k * e[3]]; }; // half of vee(R'Rd - Rd'R), from the error quaternion

  const GUARD = { over: 8 * PI / 180, off: 29 * PI / 180, t: 0.5, latch: 2 }; // the network's backup takes over at this much lean past the limit, or this lean error, and stays this long after the lean is back inside. After `latch` seconds in total it keeps control for the rest of the flight

  const LAWS = {
    pid(f, g) {
      return {
        force(s, c, dt) {
          const { E, tp, tv, tiltMax } = c, I = s.int, a = [0, 0, 0], lim = g * Math.tan(tiltMax);
          if (!c.blind) for (let i = 0; i < 2; i++) {
            const vd = tv[i] + clamp(f.kPos * (tp[i] - E.p[i]), -f.vmax, f.vmax), e = vd - E.v[i];
            if (free(s, i, e)) I[i] = clamp(I[i] + e * f.kVel * 0.25 * dt, -lim * 0.8, lim * 0.8); a[i] = f.kVel * e + I[i];
          } else I[0] = I[1] = 0; // no position: stay level and descend
          const ez = climbRate(f, c) - E.v[2]; I[2] = clamp(I[2] + lift(s, ez) * 0.8 * dt, -g * 0.4, g * 0.4); a[2] = clamp(2.5 * ez + I[2], -g * 0.6, g * 1.5);
          cap(a, g, tiltMax, s); return [a[0] * f.mass, a[1] * f.mass, (g + a[2]) * f.mass];
        },
        torque(s, c, dt) {
          const e = c.e, w = s.w, rx = clamp(2 * f.kAtt * e[1], -3, 3), ry = clamp(2 * f.kAtt * e[2], -3, 3), rz = clamp(2 * f.kYaw * e[3], -0.8, 0.8);
          const tr = s.trim, ki = f.kRate * f.kRate * 0.22; // slow trim so a weak propeller does not leave the aircraft leaning
          if (!s.landed) { tr[0] = clamp(tr[0] + (rx - w[0]) * ki * dt, -ki * 0.6, ki * 0.6); tr[1] = clamp(tr[1] + (ry - w[1]) * ki * dt, -ki * 0.6, ki * 0.6); } else tr[0] = tr[1] = 0;
          return [f.Ix * (f.kRate * (rx - w[0]) + tr[0]), f.Iy * (f.kRate * (ry - w[1]) + tr[1]), f.Iz * f.kRate * 0.4 * (rz - w[2])];
        }
      };
    },

    /* Hover model per axis: integral of error, position, speed, tilt, tilt rate. Weights by Bryson's rule: one over the largest value we accept, squared. */
    lqr(f, g) {
      const u = f.lqr, sq = x => 1 / (x * x), A = [[0, 1, 0, 0, 0], [0, 0, 1, 0, 0], [0, 0, 0, g, 0], [0, 0, 0, 0, 1], [0, 0, 0, 0, 0]];
      const K = lqr(A, [0, 0, 0, 0, 1], [sq(u.i), sq(u.p), sq(u.v), sq(u.a), sq(u.w)], sq(u.u), 0.01), Z = lqr([[0, 1, 0], [0, 0, 1], [0, 0, 0]], [0, 0, 1], [sq(u.i), sq(u.p * 0.7), sq(u.v)], sq(g * 0.35), 0.01), Y = lqr([[0, 1], [0, 0]], [0, 1], [sq(0.35), sq(0.8)], sq(f.kYaw * f.kRate * 0.12), 0.01);
      const kp = K[1] / K[3] * g, kv = K[2] / K[3] * g, ki = K[0] / K[3] * g; // the same gains, written as a tilt command so the tilt limit can hold
      return {
        K, Z, Y,
        force(s, c, dt) {
          const { E, tp, tv, ta, tiltMax } = c, I = s.int, a = [0, 0, 0], lim = g * Math.tan(tiltMax), pm = 0.9 * f.vmax * kv / kp;
          if (!c.blind) for (let i = 0; i < 2; i++) { const ep = clamp(tp[i] - E.p[i], -pm, pm); if (free(s, i, ep)) I[i] = clamp(I[i] + ki * ep * dt, -lim * 0.8, lim * 0.8); a[i] = ta[i] + I[i] + kp * ep + kv * (tv[i] - E.v[i]); } else I[0] = I[1] = 0;
          const zs = c.vzOnly !== null, hz = f.climb * Z[2] / Z[1], ez = zs ? 0 : clamp(c.tz - E.p[2], -hz, hz), vz = zs ? c.vzOnly : tv[2]; I[2] = clamp(I[2] + lift(s, zs ? Z[1] * 0.5 * (vz - E.v[2]) : Z[0] * ez) * dt, -g * 0.4, g * 0.4); a[2] = clamp(I[2] + Z[1] * ez + Z[2] * (vz - E.v[2]), -g * 0.6, g * 1.5);
          cap(a, g, tiltMax, s); return [a[0] * f.mass, a[1] * f.mass, (g + a[2]) * f.mass];
        },
        torque(s, c, dt) {
          const e = c.e, w = s.w, tr = s.trim, ki = K[3] * 0.9, ex = clamp(2 * e[1], -0.7, 0.7), ey = clamp(2 * e[2], -0.7, 0.7);
          if (!s.landed) { const m = f.kRate * f.kRate * 0.13; tr[0] = clamp(tr[0] + ex * ki * dt, -m, m); tr[1] = clamp(tr[1] + ey * ki * dt, -m, m); } else tr[0] = tr[1] = 0;
          return [f.Ix * (K[3] * ex - K[4] * w[0] + tr[0]), f.Iy * (K[3] * ey - K[4] * w[1] + tr[1]), f.Iz * (Y[0] * 2 * e[3] - Y[1] * w[2])];
        }
      };
    },

    geo(f, g, opt) {
      const wp = f.geo.p, ww = f.geo.a, kx = wp * wp, kv = 1.9 * wp, ki = opt && opt.learn ? 0 : kx * wp * 0.22, kR = ww * ww, kW = 1.7 * ww; let Fl = null, wd = [0, 0];
      const net = opt && opt.learn ? learner(f, g) : null;
      return {
        net,
        force(s, c, dt) {
          const { E, tp, tv, ta, tiltMax } = c, I = s.int, a = [0, 0, 0], lim = g * Math.tan(tiltMax), pm = f.vmax * kv / kx * 0.9, es = [0, 0, 0];
          if (!c.blind) for (let i = 0; i < 2; i++) { const ep = clamp(tp[i] - E.p[i], -pm, pm), ev = tv[i] - E.v[i]; es[i] = ev + 0.6 * wp * ep; if (free(s, i, ep)) I[i] = clamp(I[i] + ki * ep * dt, -lim * 0.8, lim * 0.8); a[i] = ta[i] + kx * ep + kv * ev + I[i]; } else I[0] = I[1] = 0;
          const ez = climbRate(f, c) - E.v[2]; es[2] = ez; if (!net) I[2] = clamp(I[2] + lift(s, ez) * 0.9 * dt, -g * 0.4, g * 0.4); a[2] = clamp(2.8 * ez + I[2], -g * 0.6, g * 1.5);
          if (net) { const d = net.push(E.v, es.map((v, i) => i === 2 ? (s.full && v > 0 ? 0 : v) : s.cut && s.cut[i] * v > 0 ? 0 : v), dt, s.landed || c.blind); for (let i = 0; i < 3; i++) a[i] += d[i]; I[0] = d[0]; I[1] = d[1]; I[2] = d[2]; if (c.blind) a[0] = a[1] = 0; a[2] = clamp(a[2], -g * 0.6, g * 1.5); }
          cap(a, g, tiltMax, s); return [a[0] * f.mass, a[1] * f.mass, (g + a[2]) * f.mass];
        },
        torque(s, c, dt) {
          const e = c.e, R = eR(e), w = s.w, tr = s.trim, J = [f.Ix, f.Iy, f.Iz];
          // desired body rate, from how fast the wanted thrust direction is turning (filtered)
          const n = Math.hypot(...c.F), z = c.F.map(k => k / n); let rd = [0, 0]; if (Fl) { const d = z.map((k, i) => (k - Fl[i]) / dt), b = unrot(s.q, d); rd = [clamp(-b[1], -2, 2), clamp(b[0], -2, 2)]; } Fl = z; const k = dt * ww * 0.8; wd[0] += (rd[0] - wd[0]) * k; wd[1] += (rd[1] - wd[1]) * k; const we = [wd[0] - w[0], wd[1] - w[1]];
          if (!s.landed) { const m = f.kRate * f.kRate * 0.13; for (let i = 0; i < 2; i++) tr[i] = clamp(tr[i] + (we[i] + 0.45 * ww * R[i]) * kR * 0.32 * dt, -m, m); } else tr[0] = tr[1] = 0;
          const gy = [(J[2] - J[1]) * w[1] * w[2], (J[0] - J[2]) * w[2] * w[0]]; // cancels the gyroscopic term exactly
          return [J[0] * (kR * R[0] + kW * we[0] + tr[0]) + gy[0], J[1] * (kR * R[1] + kW * we[1] + tr[1]) + gy[1], J[2] * f.kRate * 0.4 * (clamp(f.kYaw * R[2], -0.8, 0.8) - w[2])];
        }
      };
    },

    smc(f, g) {
      const lam = f.geo.p * 0.75, k = 1.15 * f.geo.p, eta = g * 0.1, phi = 0.55, La = f.geo.a * 0.62, ka = f.geo.a * 0.95, ea = f.kRate * f.kRate * 0.055, pa = 0.6;
      return {
        force(s, c, dt) {
          const { E, tp, tv, ta, tiltMax } = c, I = s.int, a = [0, 0, 0], lim = g * Math.tan(tiltMax), pm = f.vmax / lam * 0.9;
          if (!c.blind) for (let i = 0; i < 2; i++) { const ep = clamp(tp[i] - E.p[i], -pm, pm), ev = tv[i] - E.v[i], S = ev + lam * ep; if (free(s, i, S)) I[i] = clamp(I[i] + 0.35 * k * S * dt, -lim * 0.8, lim * 0.8); a[i] = ta[i] + lam * ev + k * S + eta * Math.tanh(S / phi) + I[i]; } else I[0] = I[1] = 0;
          const S = climbRate(f, c) - E.v[2]; I[2] = clamp(I[2] + lift(s, S) * 0.8 * dt, -g * 0.4, g * 0.4); a[2] = clamp(2.2 * S + eta * Math.tanh(S / 0.4) + I[2], -g * 0.6, g * 1.5);
          cap(a, g, tiltMax, s); return [a[0] * f.mass, a[1] * f.mass, (g + a[2]) * f.mass];
        },
        torque(s, c, dt) {
          const R = eR(c.e), w = s.w, tr = s.trim, J = [f.Ix, f.Iy, f.Iz], o = [0, 0], gy = [(J[2] - J[1]) * w[1] * w[2], (J[0] - J[2]) * w[2] * w[0]], m = f.kRate * f.kRate * 0.13;
          for (let i = 0; i < 2; i++) { const S = -w[i] + La * R[i]; if (!s.landed) tr[i] = clamp(tr[i] + S * f.geo.a * f.geo.a * 0.3 * dt, -m, m); else tr[i] = 0; o[i] = J[i] * (-La * w[i] + ka * S + ea * Math.tanh(S / pa) + tr[i]) + gy[i]; }
          return [o[0], o[1], J[2] * f.kRate * 0.4 * (clamp(f.kYaw * R[2], -0.8, 0.8) - w[2])];
        }
      };
    },

    ada: (f, g) => LAWS.geo(f, g, { learn: true }),

    /* The network sees 18 scaled numbers and gives thrust and three angular accelerations. Scaling by each aircraft's own speed of response lets one network fly all of them. */
    nn(f, g) {
      let c0 = null, hold = 0; // hold: seconds the backup law still has control
      return {
        force(s, c, dt) { c0 = c; const { E, tp, tv } = c, I = s.int, lim = g * Math.tan(c.tiltMax); if (!c.blind) for (let i = 0; i < 2; i++) { if (free(s, i, tp[i] - E.p[i])) I[i] = clamp(I[i] + f.geo.p ** 3 * 0.22 * clamp(tp[i] - E.p[i], -3, 3) * dt, -lim * 0.8, lim * 0.8); } else I[0] = I[1] = 0; I[2] = clamp(I[2] + lift(s, climbRate(f, c) - E.v[2]) * 0.9 * dt, -g * 0.4, g * 0.4); return target(f, g, s, c); },
        torque(s, c, dt) { const o = observe(f, g, s, c0, c, dt); let y = Policy ? forward(Policy, o) : [0, 0, 0, 0]; const R2 = f.geo.a * f.geo.a; if (s.tap) y = s.tap(o, y, teach(f, g, s, c, o));
          else { // safety guard: a network gives no guarantees, so if it leans well past the limit, the geometric law flies until the lean is back inside
            const over = Math.acos(clamp(unup(s.q)[2], -1, 1)) - (c0 ? c0.tiltMax : f.tilt * PI / 180), off = 2 * Math.hypot(c.e[1], c.e[2]);
            if (over > GUARD.over || off > GUARD.off) hold = GUARD.t; else if (hold > 0 && over > 0) hold = GUARD.t; else hold = Math.max(0, hold - dt);
            if (hold > 0 || s.guarded > GUARD.latch) { y = teach(f, g, s, c, o); if (!s.guarded) s.say('Neural net leaned too far: backup law has control'); s.guarded = (s.guarded || 0) + dt; }
          }
          if (c.stick) c0 = null; return [f.Ix * y[1] * R2, f.Iy * y[2] * R2, f.Iz * y[3] * f.kRate * 0.4, c.stick ? undefined : f.mass * g * (1 + y[0])]; }
      };
    }
  };
  function unrot(q, v) { const w = q[0], x = -q[1], y = -q[2], z = -q[3], tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]); return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx]; }

  // Where the same law without a network would point the thrust: used only to watch the attitude for the parachute, never to fly
  function target(f, g, s, c) { const kx = f.geo.p ** 2, kv = 1.9 * f.geo.p, pm = f.vmax * kv / kx * 0.9, a = [0, 0, 0], I = s.int; if (!c.blind) for (let i = 0; i < 2; i++) a[i] = c.ta[i] + kx * clamp(c.tp[i] - c.E.p[i], -pm, pm) + kv * (c.tv[i] - c.E.v[i]) + I[i]; a[2] = clamp(2.8 * (climbRate(f, c) - c.E.v[2]) + I[2], -g * 0.6, g * 1.5); cap(a, g, c.tiltMax); return [a[0] * f.mass, a[1] * f.mass, (g + a[2]) * f.mass]; }
  function observe(f, g, s, p, c, dt) {
    const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw), yawed = (x, y) => [x * cy + y * sy, -x * sy + y * cy], kx = f.geo.p ** 2, kv = 1.9 * f.geo.p, up = unup(s.q), tilt = yawed(up[0], up[1]), T = Math.tan(f.tilt * PI / 180), o = new Array(18).fill(0), tr = s.trim, m = f.kRate * f.kRate * 0.13;
    if (p && !c.stick) { const pm = f.vmax * kv / kx * 0.9, e = p.blind ? [0, 0] : yawed(clamp(p.tp[0] - p.E.p[0], -pm, pm), clamp(p.tp[1] - p.E.p[1], -pm, pm)), v = p.blind ? [0, 0] : yawed(p.tv[0] - p.E.v[0], p.tv[1] - p.E.v[1]), a = p.blind ? [0, 0] : yawed(p.ta[0], p.ta[1]), I = yawed(s.int[0], s.int[1]); o[0] = kx * e[0] / g; o[1] = kx * e[1] / g; o[2] = kv * v[0] / g; o[3] = kv * v[1] / g; o[4] = a[0] / g; o[5] = a[1] / g; o[6] = I[0] / g; o[7] = I[1] / g; o[8] = 2.8 * (climbRate(f, p) - p.E.v[2]) / g; o[9] = s.int[2] / g; }
    else { const F = yawed(c.F[0], c.F[1]); o[4] = F[0] / Math.max(1e-6, c.F[2]); o[5] = F[1] / Math.max(1e-6, c.F[2]); }
    const we = [s.w[0], s.w[1]]; o[10] = tilt[0]; o[11] = tilt[1]; o[12] = we[0] / f.geo.a; o[13] = we[1] / f.geo.a;
    // torque trim: slowly integrates the attitude error, so a chipped propeller can be held level
    const R = eR(c.e); if (!s.landed) for (let i = 0; i < 2; i++) tr[i] = clamp(tr[i] + (-we[i] + 0.45 * f.geo.a * R[i]) * f.geo.a ** 2 * 0.32 * dt, -m, m); else tr[0] = tr[1] = 0;
    o[14] = tr[0] / f.geo.a ** 2; o[15] = tr[1] / f.geo.a ** 2; o[16] = clamp(f.kYaw * R[2], -0.8, 0.8); o[17] = s.w[2];
    s.obs = o; return o;
  }
  // what the geometric controller would do from the same view (used by the trainer only)
  function teach(f, g, s, c, o) { const R = eR(c.e), u = unup(s.q), F = c.F; return [(F[0] * u[0] + F[1] * u[1] + F[2] * u[2]) / (f.mass * g) - 1, R[0] - 1.7 * o[12] + o[14], R[1] - 1.7 * o[13] + o[15], o[16] - o[17]]; }
  const unup = q => [2 * (q[1] * q[3] + q[0] * q[2]), 2 * (q[2] * q[3] - q[0] * q[1]), 1 - 2 * (q[1] * q[1] + q[2] * q[2])];
  function forward(P, x) { let h = x.map((v, i) => clamp(v * P.scale[i], -4, 4)); const L = P.layers.length; for (let l = 0; l < L; l++) { const { w, b } = P.layers[l], n = b.length, m = h.length, o = new Array(n); for (let i = 0; i < n; i++) { let s = b[i]; for (let j = 0; j < m; j++) s += w[i * m + j] * h[j]; o[i] = l < L - 1 ? Math.tanh(s) : s; } h = o; } return h.map((v, i) => v * P.out[i]); }

  /* A one-hidden-layer network with fixed random hidden units. Only its output weights learn, by a standard adaptive law
     (error times normalised activation, with slow forgetting, paused where the aircraft is already at a limit), so it converges to whatever keeps pushing the aircraft off course. */
  function learner(f, g) {
    const H = 14, r = i => { const x = Math.sin(i * 127.1 + 11.7) * 43758.5453; return (x - Math.floor(x)) * 2 - 1; }, V = Array.from({ length: H }, (_, h) => [r(h * 4) * 0.45, r(h * 4 + 1) * 0.45, r(h * 4 + 2) * 0.6, r(h * 4 + 3)]), W = [0, 1, 2].map(() => new Float64Array(H + 1)), rate = f.geo.p * f.geo.p * 0.9, lim = g * 0.42;
    return { W, push(v, e, dt, hold) { const x = new Array(H + 1); let n = 1; x[H] = 1; for (let h = 0; h < H; h++) { const q = V[h]; x[h] = Math.tanh(q[0] * v[0] + q[1] * v[1] + q[2] * v[2] + q[3]) * 0.6; n += x[h] * x[h]; } n = Math.sqrt(1 + n); for (let h = 0; h <= H; h++) x[h] /= n; const o = [0, 0, 0]; for (let i = 0; i < 3; i++) { const w = W[i]; for (let h = 0; h <= H; h++) { if (!hold) w[h] += (rate * (i === 2 ? 1.6 : 1) * e[i] * x[h] - 0.004 * w[h]) * dt; o[i] += w[h] * x[h]; } o[i] = clamp(o[i], -lim, lim); } return o; }, get size() { return Math.hypot(...W.map(w => Math.hypot(...w))); } };
  }

  // Response speeds per aircraft for the newer controllers (rad/s for geo; accepted sizes of each error for lqr)
  const TUNE = { home: { geo: { p: 1.25, a: 9.5 }, lqr: { i: 0.9, p: 0.55, v: 0.9, a: 0.22, w: 2.2, u: 28 } }, f450: { geo: { p: 1.25, a: 9.5 }, lqr: { i: 0.9, p: 0.55, v: 0.9, a: 0.22, w: 2.2, u: 28 } } };
  function make(id, f, g) { const k = LAWS[id] ? id : 'pid'; Object.assign(f, TUNE[f.id]); const law = LAWS[k](f, g); law.id = k; return law; }
  return { LIST, TUNE, GUARD, setPolicy: p => { Policy = p; }, make, lqr, observe, target, forward, get trained() { return !!Policy; } };
});
