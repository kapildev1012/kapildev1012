/* IIT Kamand drone simulator: physics, weather, battery, damage, autopilot. No dependencies.
   Works in the browser (window.DroneSim) and in Node (require('./sim.js')).
   campus.js holds the real North Campus; controllers.js holds the flight controllers you can choose from.

   World frame: x north, y west, z up (metres). Body frame: x forward, y left, z up.
   Positive pitch = nose down = accelerate forward. Positive roll = right side down. */
(function (root, make) {
  const node = typeof module === 'object' && module.exports, S = make(node ? require('./campus.js') : root.Campus, node ? require('./controllers.js') : root.Controllers, node ? require('./sensors.js') : root.Sensors);
  if (node) module.exports = S; else root.DroneSim = S;
})(typeof self !== 'undefined' ? self : this, function (Campus, Controllers, Sensors) {
  const PI = Math.PI, RGAS = 8314.46;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

  /* ---------- places ---------- */
  const SITES = {
    // IIT Mandi North Campus: the Village Square is 1,054 m up. Standard-atmosphere pressure; temperatures are a typical spread.
    kamand: { name: 'IIT Mandi, Kamand', body: 'Earth', g: 9.79, mol: 28.96, gamma: 1.4, H: 8500, p0: 89290, Tmin: 279, Tmax: 295, elev: 1, gps: true, alt: 40 },
    earth: { name: 'Earth, sea level', body: 'Earth', g: 9.81, mol: 28.96, gamma: 1.4, H: 8500, p0: 101325, Tmin: 283, Tmax: 293, elev: 0, gps: true }
  };
  function airAt(site, hour, h) {
    const T = (site.Tmin + site.Tmax) / 2 + (site.Tmax - site.Tmin) / 2 * Math.cos((hour - 14) / 24 * 2 * PI);
    const p = site.p0 * Math.exp(-h / site.H), R = RGAS / site.mol;
    return { T, p, rho: p / (R * T), a: Math.sqrt(site.gamma * R * T) };
  }

  /* ---------- aircraft ---------- */
  const AIRFRAMES = {
    // The quad from the Pixhawk 6C guide: 1.199 kg, 450 mm, MT2213 935KV, 10 inch props, 3S 5000 mAh.
    f450: { name: 'F450 from the guide', mass: 1.199, Ix: 0.015, Iy: 0.015, Iz: 0.027, arm: 0.225, legH: 0.12, legR: 0.14, R: 0.127, ct: 0.0126, fm: 0.6,
      kv: 97.9, rm: 0.2, i0: 0.5, tau: 0.03, mach: 1, cells: 3, ah: 5, rint: 0.02, heater: 0, avionics: 5, cda: 0.03, cg: [0, 0], loss: 1.35, // ESC, wiring and real-prop losses, set so 1.2 kg hovers near the guide's 15 A
      kAtt: 5, kRate: 16, kYaw: 2, kVel: 1.6, kPos: 0.8, tilt: 30, vmax: 6, climb: 1.5 }
  };
  // The same quad finished to 1.5 kg: light skids, spare weight for a small camera, and a parachute.
  AIRFRAMES.home = Object.assign({}, AIRFRAMES.f450, { name: '1.5 kg home build', mass: 1.5, Ix: 0.019, Iy: 0.019, Iz: 0.034, legH: 0.17, legR: 0.15, cda: 0.04, cg: [0.004, 0.003], // battery never sits perfectly centred
    // parachute logic and settings as in ArduCopter 4.7: CHUTE_ALT_MIN, CHUTE_CRT_SINK, 30 degrees off target for 1 s
    chute: { dia: 1.2, cd: 1.3, altMin: 10, sink: 8, inflate: 0.9 } });
  for (const k in AIRFRAMES) {
    const f = AIRFRAMES[k], a = f.arm / Math.SQRT2;
    f.id = k; f.A = PI * f.R * f.R; f.cq = Math.pow(f.ct, 1.5) / (Math.SQRT2 * f.fm); f.a = a;
    // Order and spin from the guide: 1 front-right CCW, 2 rear-left CCW, 3 front-left CW, 4 rear-right CW
    f.motors = [{ x: a, y: -a, s: -1 }, { x: -a, y: a, s: -1 }, { x: a, y: a, s: 1 }, { x: -a, y: -a, s: 1 }];
  }

  // Thrust (N) and torque (N m) of one rotor at speed w (rad/s) with axial inflow vc (m/s, + = climbing)
  function rotor(f, air, w, vc) {
    const tip = w * f.R, q = air.rho * f.A * tip * tip, M = tip / air.a, over = Math.max(0, M - 0.75);
    const T = f.ct * q * clamp(1 - (vc || 0) / (0.2 * tip + 1e-3), 0.1, 1.5) * Math.max(0.2, 1 - 2.5 * over);
    return { T, Q: f.cq * q * f.R * (1 + 6 * over), M };
  }
  // Fastest steady speed: motor voltage balance V = Rm (Q kv + I0) + w / kv, then the tip Mach limit
  function maxSpeed(f, air, V, kr = 1, kq = 1, ki = 1) { // kr, kq, ki: winding resistance, propeller drag and friction against a new part
    const c = f.cq * kq * air.rho * f.A * Math.pow(f.R, 3) * f.kv * f.rm * kr, b = 1 / f.kv, v = Math.max(0, V - f.i0 * ki * f.rm * kr);
    const w = c > 1e-12 ? (-b + Math.sqrt(b * b + 4 * c * v)) / (2 * c) : v / b;
    return Math.min(w, f.mach * air.a / f.R);
  }
  function thrustToWeight(f, air, g, V) {
    return 4 * rotor(f, air, maxSpeed(f, air, V || f.cells * 3.7), 0).T / (f.mass * g);
  }
  const OCV = [[0, 3.2], [0.1, 3.5], [0.2, 3.68], [0.5, 3.8], [0.8, 3.98], [1, 4.2]];
  function cellVolts(s) {
    for (let i = 1; i < OCV.length; i++) if (s <= OCV[i][0]) { const [a, u] = OCV[i - 1], [b, v] = OCV[i]; return u + (v - u) * (s - a) / (b - a); }
    return 4.2;
  }

  /* Kamand: the real North Campus from campus.js */
  const TREES = Campus.TREES, CELL = 12, GRID = new Map(); TREES.forEach(t => { const k = Math.floor(t.x / CELL) + ',' + Math.floor(t.y / CELL); (GRID.get(k) || GRID.set(k, []).get(k)).push(t); });
  function treesNear(x, y, f) { const i = Math.floor(x / CELL), j = Math.floor(y / CELL); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const L = GRID.get((i + a) + ',' + (j + b)); if (L) for (const t of L) if (f(t)) return t; } return null; }
  // Canopy radius at height z; nothing at all below the roots or above the tip
  const canopy = (t, z) => { const u = (z - t.z) / t.h; return u < 0 || u > 1 ? -1e9 : u < t.c ? 0.22 : t.r * Math.pow(1 - (u - t.c) / (1 - t.c), 0.7) + 0.1; };
  // What a rotor of radius R at a point would touch: 'branches', 'trunk', 'building' or null
  function obstacle(x, y, z, R) {
    if (Campus.buildingAt(x, y, z, R)) return 'building';
    const t = treesNear(x, y, t => Math.hypot(t.x - x, t.y - y) < canopy(t, z) + R); return t ? (Math.hypot(t.x - x, t.y - y) < 0.22 + R * 0.5 ? 'trunk' : 'branches') : null;
  }
  SITES.kamand.terrain = Campus.terrain; SITES.kamand.obstacle = obstacle; SITES.kamand.roof = (x, y) => Campus.roofOver(x, y, 0); SITES.earth.terrain = () => 0; // a flat field at sea level, used by the tests

  // Fly the route on paper: smallest gap to ground, trees and buildings, and the height that would clear them by 5 m
  const topOver = (site, x, y, m = 2) => { let h = site.terrain(x, y); if (site.obstacle) { treesNear(x, y, t => { if (Math.hypot(t.x - x, t.y - y) < t.r + m - 0.5) h = Math.max(h, t.z + t.h); }); h = Math.max(h, Campus.roofOver(x, y, m)); } return h; }; // m: how far to the side still counts
  // height above home that clears everything on the straight line from a to home by 8 m
  function homeAlt(site, a, home = [0, 0]) { const L = Math.hypot(a[0] - home[0], a[1] - home[1]), n = Math.ceil(L / 3) || 1, z0 = site.terrain(home[0], home[1]); let h = -1e9; for (let i = 0; i < n; i++) h = Math.max(h, topOver(site, home[0] + (a[0] - home[0]) * i / n, home[1] + (a[1] - home[1]) * i / n)); return Math.ceil(h - z0 + 8); }
  // the same for every point of a route, so that a failsafe anywhere on it comes home clear of the hill
  function returnAlt(site, mission) { const s = mission[0] && mission[0].from || [0, 0]; let p = s, h = site.alt || PARAMS.RTL_ALT; for (const m of mission) if (m.cmd === 'WP') { const n = Math.max(1, Math.ceil(Math.hypot(m.x - p[0], m.y - p[1]) / 40)); for (let i = 1; i <= n; i++) h = Math.max(h, homeAlt(site, [p[0] + (m.x - p[0]) * i / n, p[1] + (m.y - p[1]) * i / n], s)); p = [m.x, m.y]; } return h; }
  function checkRoute(site, mission) {
    const s0 = mission[0] && mission[0].from || [0, 0]; let p = s0, alt = 10, gap = 1e9, where = 0, need = 0, leg = 0; const T = site.terrain, z0 = T(0, 0), top = (x, y) => topOver(site, x, y);
    const run = (q, a) => { leg++; const L = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(1, Math.ceil(L)); for (let i = 0; i <= n; i++) { const x = p[0] + (q[0] - p[0]) * i / n, y = p[1] + (q[1] - p[1]) * i / n, t = top(x, y) - z0, g = a - t; need = Math.max(need, t + 5); if (Math.hypot(x - s0[0], y - s0[1]) > 3 && g < gap) { gap = g; where = leg; } } p = q; };
    for (const m of mission) { if (m.cmd === 'TAKEOFF') alt = m.alt + T(s0[0], s0[1]) - z0; if (m.cmd === 'WP') { if (m.agl) { leg++; p = [m.x, m.y]; alt = top(m.x, m.y) - z0 + m.agl; if (m.agl < gap) { gap = m.agl; where = leg; } } else { alt = m.alt; run([m.x, m.y], alt); } } } if (leg && mission[mission.length - 1].cmd !== 'LAND') run([0, 0], Math.max(alt, 15));
    return { gap: leg ? gap : 1e9, leg: where, need: Math.ceil(need) };
  }

  /* ---------- small maths ---------- */
  const qmul = (a, b) => [a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3], a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
    a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1], a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]];
  function rot(q, v) { // body -> world
    const [w, x, y, z] = q, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
    return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
  }
  const inv = q => [q[0], -q[1], -q[2], -q[3]];
  const yawOf = q => Math.atan2(2 * (q[0] * q[3] + q[1] * q[2]), 1 - 2 * (q[2] * q[2] + q[3] * q[3]));
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = v => { const n = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / n, v[1] / n, v[2] / n]; };
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  function attitudeFor(f, yaw) { // attitude whose "up" points along force f, with the given yaw
    const z = unit(f), y = unit(cross(z, [Math.cos(yaw), Math.sin(yaw), 0])), x = cross(y, z);
    const t = x[0] + y[1] + z[2]; let q;
    if (t > 0) { const s = Math.sqrt(t + 1) * 2; q = [s / 4, (y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s]; }
    else if (x[0] > y[1] && x[0] > z[2]) { const s = Math.sqrt(1 + x[0] - y[1] - z[2]) * 2; q = [(y[2] - z[1]) / s, s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s]; }
    else if (y[1] > z[2]) { const s = Math.sqrt(1 + y[1] - x[0] - z[2]) * 2; q = [(z[0] - x[2]) / s, (y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s]; }
    else { const s = Math.sqrt(1 + z[2] - x[0] - y[1]) * 2; q = [(x[1] - y[0]) / s, (z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4]; }
    return q;
  }
  function rng(seed) { let a = seed >>> 0; const f = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; f.get = () => a; f.set = v => { a = v; }; return f; }

  // North to South: from the Village Square over the ridge, down the stream's valley and onto the South Campus ground.
  // Heights are measured from the Village Square, which lies about 60 m above the South Campus, so the last ones are negative.
  const at = (n, e, alt) => ({ cmd: 'WP', x: n - Campus.N0, y: Campus.E0 - e, alt }), PAD = Campus.SOUTH_PAD;
  const CROSSING = [{ cmd: 'TAKEOFF', alt: 45 }, at(-120, -190, 68), at(-330, -480, 68), at(-560, -760, 5), at(PAD[0], PAD[1], -25), { cmd: 'LAND' }], SOUTH = [PAD[0] - Campus.N0, Campus.E0 - PAD[1]];
  // South to North: the same way back, higher at first because this time the valley climbs. "from" is where it takes off
  const RETURNING = [{ cmd: 'TAKEOFF', alt: 60, from: SOUTH }, at(-560, -760, 30), at(-330, -480, 68), at(-120, -190, 68), at(Campus.N0, Campus.E0, 45), { cmd: 'LAND' }];
  // out to the SCEE sign, a closer look from 32 m, and home again
  const sceeRoute = key => { const w = Campus.sceeSpot(key).long, p = (d, up) => at(w.n + w.on * d, w.e + w.oe * d, Math.round(w.z + up)); return [{ cmd: 'TAKEOFF', alt: 45 }, p(95, 12), p(32, 5), p(80, 12), { cmd: 'RTL' }]; };
  // the smallest fence that holds a route: 300 m as usual, wider only for a longer flight
  const fenceFor = ms => Math.max(300, Math.ceil((Math.max(0, ...(ms[0] && ms[0].from ? [Math.hypot(...ms[0].from)] : []), ...ms.filter(m => m.cmd === 'WP').map(m => Math.hypot(m.x, m.y))) + 60) / 100) * 100);
  const SQUARE = [{ cmd: 'TAKEOFF', alt: 10 }, { cmd: 'WP', x: 30, y: 0, alt: 10 }, { cmd: 'WP', x: 30, y: -30, alt: 10 }, { cmd: 'WP', x: 0, y: -30, alt: 10 }, { cmd: 'RTL' }];
  // Parameter names and values from the guide; ARMING_SKIPCHK replaces ARMING_CHECK in ArduCopter 4.7
  const PARAMS = { ARMING_RUDDER: 2, ARMING_SKIPCHK: 0, FLTMODE_CH: 6, FLTMODE1: 'STABILIZE', FLTMODE2: 'STABILIZE', FLTMODE3: 'STABILIZE', FLTMODE4: 'AUTO', FLTMODE5: 'STABILIZE', FLTMODE6: 'RTL', FS_THR_ENABLE: 1, FS_THR_VALUE: 975, RTL_ALT: 15, FENCE_RADIUS: 300 };

  // Scripted pilot with a FlySky-style transmitter: rudder arm, SwC to Auto, throttle up.
  function pilot(events) {
    let stage = 0, fired = {};
    const run = s => {
      if (stage === 0 && s.t > 0.5) { s.rc[2] = 1000; s.rc[3] = 2000; stage = 1; }
      if (stage === 1 && s.armed) { s.rc[3] = 1500; s.rc[5] = 1500; stage = 2; }
      if (stage === 2 && s.mode === 'AUTO') { s.rc[2] = 1500; stage = 3; }
      if (stage === 3 && s.damaged && s.health.every(h => h > 0) && s.t - s.hurtT > 2 && s.rc[5] !== 2000 && !(s.opt && s.opt.stay)) { s.rc[5] = 2000; s.say('Pilot sees damage and switches to RTL'); }
      if (stage === 3) (events || []).forEach((e, i) => { if (!fired[i] && e.when(s)) { fired[i] = 1; e.do(s); } });
    };
    run.get = () => ({ stage, fired }); run.set = o => { stage = o.stage; fired = o.fired; }; return run;
  }

  /* ---------- simulator ---------- */
  const WHERE = ['front right', 'rear left', 'front left', 'rear right'];
  // plain JSON loses NaN, infinity, minus zero and undefined; these two keep them
  const SKIP = new Set(['site', 'ter', 'f', 'law', 'nav', 'rand', 'air', 'twin', 'fx', 'preview', 'tfLeg']);
  const freeze = v => v === undefined ? { $: 'u' } : typeof v === 'number' ? Number.isFinite(v) ? Object.is(v, -0) ? { $: '-0' } : v : { $: String(v) } : v === null || typeof v !== 'object' ? v : Array.isArray(v) || ArrayBuffer.isView(v) ? Array.from(v, freeze) : Object.fromEntries(Object.entries(v).filter(e => typeof e[1] !== 'function').map(([k, x]) => [k, freeze(x)]));
  const thaw = v => v === null || typeof v !== 'object' ? v : Array.isArray(v) ? v.map(thaw) : '$' in v ? v.$ === 'u' ? undefined : +v.$ : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, thaw(x)]));
  class Sim {
    constructor(o) {
      o = Object.assign({ site: 'kamand', airframe: 'home', hour: 12, wind: 0, windDir: 0, turb: 0.2, seed: 1, soc: 1, payload: 0, ground: true, control: 'pid', rain: 0, sensors: false }, o);
      this.o = o; this.site = SITES[o.site]; this.ter = this.site.terrain; this.param = Object.assign({}, PARAMS, this.site.alt ? { RTL_ALT: this.site.alt } : {}, o.param); this.rand = rng(o.seed);
      const f = this.f = Object.assign({}, AIRFRAMES[o.airframe]); f.mass += o.payload;
      this.leanCap = PI / 2; this.full = false; this.strain = 0; this.t = 0; this.dt = 0.002; this.n = 0; this.err2 = 0; this.errN = 0; this.setControl(o.control);
      const at = o.start || [0, 0]; this.p = [at[0], at[1], this.ter(at[0], at[1]) + f.legH]; this.v = [0, 0, 0]; this.q = [1, 0, 0, 0]; this.w = [0, 0, 0];
      this.mw = [0, 0, 0, 0]; this.cmd = [0, 0, 0, 0]; this.dead = [false, false, false, false]; this.health = [1, 1, 1, 1]; this.trim = [0, 0, 0]; this.chute = null; this.loss = 0; this.sinkT = 0;
      this.air = airAt(this.site, o.hour, this.p[2]);
      this.batt = { soc: o.soc, T: f.heater || this.air.T, V: 0, I: 0, wh: 0 }; this.batt.V = f.cells * cellVolts(o.soc);
      this.gust = [0, 0, 0]; this.windNow = [0, 0, 0];
      this.rc = [1500, 1500, 1000, 1500, 1000, 1000, 1000, 1000]; this.radio = true; this.vision = true; this.compass = 0; /* degrees off */ this.lost = false; this.jam = false; // compass error, position given up, parachute jammed
      this.mode = 'STABILIZE'; this.armed = false; this.crashed = false; this.landed = true; this.done = false;
      this.mission = SQUARE.map(m => Object.assign({}, m)); this.wp = 0; this.leg = null; this.reached = [];
      this.bias = [0, 0, 0]; this.rand(); this.home = null; this.int = [0, 0, 0]; this.hold = null; this.yawT = 0;
      this.nav = o.sensors && this.site.gps && Sensors ? new Sensors.Sensors(this, rng(o.seed * 7 + 3)) : null; this.wide = this.nav ? 6 : 2; /* keep further from walls and trees than GPS can be wrong */ this.rt = [0, 0, 0, 0]; this.FT = [0, 0, 0]; this.FD = [0, 0, 0]; this.FN = [0, 0, 0]; this.M = [0, 0, 0]; this.U = [0, 0, 0, 0]; this.tgt = null; this.log = []; this.msgs = []; this.thrust = 0; this.sw = 0; this.maxAlt = 0; this.dist = 0; this.maxTilt = 0; this.maxMach = 0; this.maxDev = 0;
      this.twin = null; this.fx = null; this.amps = [0, 0, 0, 0]; this.touch = [0, 0, 0, 0, 0, 0, 0, 0]; this.jolt = 0; // twin: the lasting record of one drone (twin/twin.js); fx: what its wear and damage do to the physics
    }
    // swap the flight controller, even in the air
    setControl(id) { this.law = Controllers.make(id, this.f, this.site.g); this.o.control = this.law.id; this.int = [0, 0, 0]; this.trim = [0, 0, 0]; }
    get trackError() { return this.errN ? Math.sqrt(this.err2 / this.errN) : 0; }
    say(m) { this.msgs.push({ t: this.t, m }); }
    said(s) { return this.msgs.some(x => x.m.includes(s)); }
    get alt() { return this.p[2] - this.f.legH - this.ter(0, 0); }
    get agl() { return this.p[2] - this.f.legH - this.ter(this.p[0], this.p[1]); }
    get tilt() { const q = this.q; return Math.acos(clamp(1 - 2 * (q[1] * q[1] + q[2] * q[2]), -1, 1)) * 180 / PI; }
    get heading() { return ((-yawOf(this.q) * 180 / PI) % 360 + 360) % 360; }
    get twr() { return thrustToWeight(this.f, this.air, this.site.g, this.batt.V); }
    get homeError() { return Math.hypot(this.p[0], this.p[1]); }

    /* weather */
    windAt(x, y, z) {
      const o = this.o, h = Math.max(0.05, z - this.ter(x, y)), k = Math.max(0, Math.log(h / 0.01) / Math.log(1000)); // log wind profile, reference 10 m
      const a = o.windDir * PI / 180, w = [Math.cos(a) * o.wind * k + this.gust[0] * k, Math.sin(a) * o.wind * k + this.gust[1] * k, this.gust[2] * k];
      return w;
    }

    /* damage: 1 = good, 0.7 = chipped (30% of its lift gone), 0 = propeller gone; dead = the motor has stopped */
    get worn() { return this.twin ? 0.97 : 1; } // a few hours of wear is not damage
    get damaged() { return this.health.filter((h, i) => h < this.worn || this.dead[i]).length; }
    get flyable() { return this.health.every((h, i) => h > 0 && !this.dead[i]); }
    // set one rotor to 'ok', 'chip', 'gone' or 'stop', on the ground or in the air
    setRotor(i, k, left = 0.7) { if (this.twin) return this.twin.setRotor(this, i, k, left); const was = this.rotorState(i); this.dead[i] = k === 'stop'; this.health[i] = k === 'chip' ? left : k === 'gone' ? 0 : 1; if (k !== 'ok') this.hurtT = this.t; this.say(k === 'ok' ? `${was === 'stop' ? 'Motor' : 'Propeller'} ${i + 1} repaired` : k === 'stop' ? `Motor ${i + 1} stopped (${WHERE[i]})` : `Propeller ${i + 1} ${k === 'chip' ? `chipped, ${Math.round((1 - left) * 100)}% of its lift lost` : 'broken off'} (${WHERE[i]})`); }
    rotorState(i) { return this.dead[i] ? 'stop' : this.health[i] === 0 ? 'gone' : this.health[i] < this.worn ? 'chip' : 'ok'; }
    hurt(i, h, why) { if (this.twin || h >= this.health[i]) return; this.health[i] = h; this.hurtT = this.t; this.say(`Propeller ${i + 1} ${h ? 'chipped' : 'broken off'}${why ? ': ' + why : ''}. Damage ${this.damaged} of 4`); }
    damage(n, h) { [0, 2, 1, 3].slice(0, n).forEach(i => this.hurt(i, h)); } // front pair first, as in a tree strike
    repair() { if (this.twin) return; this.health = [1, 1, 1, 1]; this.dead = [false, false, false, false]; }

    /* checks before arming; each string is a reason not to fly */
    prearm() {
      const e = [];
      if (this.crashed) e.push('Aircraft has crashed');
      if (this.rc[2] > 1050) e.push('Throttle is not down');
      if (!this.radio) e.push('No radio signal');
      if (!this.vision) e.push('No position: GPS is not working');
      if (this.damaged) e.push(this.damaged > 1 ? `${this.damaged} rotors are damaged` : `${this.dead.some(Boolean) ? 'motor' : 'propeller'} ${1 + this.health.findIndex((h, i) => h < this.worn || this.dead[i])} is damaged`); if (Math.abs(this.compass) > 20) e.push('the compass does not agree with the GPS');
      if (this.batt.soc < 0.3) e.push(this.twin ? `Battery at ${Math.round(this.batt.soc * 100)}%, it needs 30%. Recharge it` : 'Battery below 30%');
      if (this.tilt > 15) e.push('Aircraft is not level');
      if (this.twin) e.push(...this.twin.prearm(this)); const k = this.twr; if (k < 1.2) e.push(`Rotors can lift only ${Math.round(k * 100)}% of the weight in this air`);
      if (this.site.g && this.o.wind > 25) e.push('Wind above 25 m/s'); if (this.nav && !this.nav.ok) e.push(`GPS: ${this.nav.n} satellites, HDOP ${this.nav.hdop.toFixed(1)}. Move into the open`);
      return e;
    }
    arm() {
      if (this.armed) return true;
      const e = this.param.ARMING_SKIPCHK ? [] : this.prearm();
      if (e.length) { e.forEach(m => this.say('PreArm: ' + m)); return false; }
      this.armed = true; this.armT = this.t; this.done = false; this.wp = 0; this.leg = null; this.reached = []; this.int = [0, 0, 0]; this.trim = [0, 0, 0]; this.loss = this.sinkT = 0; this.home = this.est().p; this.frame = this.homeError > 30 ? [0, 0, this.ter(0, 0) + this.f.legH] : null; this.yawT = yawOf(this.q);
      if (this.twin) this.twin.armed(this); this.fs = {}; this.lost = false; this.tf = undefined; this.say('Arming motors'); return true;
    }
    disarm(why) { if (!this.armed) return; this.armed = false; this.cmd = [0, 0, 0, 0]; this.say('Disarming motors' + (why ? ': ' + why : '')); }
    setMode(m, why) {
      if (this.mode === m) return true;
      if (!this.vision && m !== 'STABILIZE' && m !== 'LAND') { this.say(`Mode change to ${m} failed: requires position`); return false; }
      this.mode = m; this.leg = null; this.phase = 0; this.hold = null; this.say(`Mode ${m}` + (why ? ': ' + why : '')); return true;
    }
    // fly to a point and stay agl metres above whatever is there. Can be called again at any moment, also in full flight
    guide(x, y, agl = 15, land = false) { if (!this.setMode('GUIDED', 'fly to the point you picked')) return false; this.goal = { x, y, agl, land, there: false }; this.phase = 0; this.leg = null; this.hold = null; this.tf = undefined; this.up = null; return true; }
    est() { // what the autopilot believes: truth plus GPS wander and noise
      if (this.nav) return { p: this.nav.p.slice(), v: this.nav.v.slice() }; const r = this.rand, n = 0.01, e = this.batt && [this.p[0] + this.bias[0] + (r() - 0.5) * n, this.p[1] + this.bias[1] + (r() - 0.5) * n, this.p[2] + (r() - 0.5) * n];
      return { p: e, v: [this.v[0] + (r() - 0.5) * 0.04, this.v[1] + (r() - 0.5) * 0.04, this.v[2] + (r() - 0.5) * 0.04] };
    }

    /* autopilot, 250 Hz */
    control(dt) {
      const f = this.f, rc = this.rc, P = this.param, g = this.site.g, E = this.est(), U = this.U; this.quiet = this.landed || Math.hypot(E.v[0], E.v[1]) > 1 || Math.abs(E.v[2]) > 0.3 ? 0 : (this.quiet || 0) + dt; /* seconds of standing still: P and PD stop a little off target and get no closer */ this.tgt = this.Fd = null; U[0] = U[1] = U[2] = U[3] = 0; // tgt, Fd, U: what it wants, kept for the graphs
      // flight mode switch (SwC on channel 6), ArduCopter PWM bands
      const sw = rc[5] < 1231 ? 1 : rc[5] < 1361 ? 2 : rc[5] < 1491 ? 3 : rc[5] < 1621 ? 4 : rc[5] < 1750 ? 5 : 6;
      if (this.radio && sw !== this.sw) { if (this.sw) this.setMode(P['FLTMODE' + sw]); this.sw = sw; }
      const thr = this.radio ? rc[2] : 950;
      // rudder arming: throttle down, yaw full right 2 s to arm, full left 2 s to disarm on the ground
      if (P.ARMING_RUDDER && thr >= 975 && thr < 1050 && Math.abs(rc[3] - 1500) > 400) {
        this.rud = (this.rud || 0) + dt;
        if (this.rud > 2) { this.rud = -1; if (rc[3] > 1500) this.arm(); else if (this.landed) this.disarm('rudder'); }
      } else this.rud = 0;
      if (this.fx && this.fx.cut && this.armed) this.disarm(this.fx.cut);
      if (!this.armed) { this.cmd = [0, 0, 0, 0]; return; }

      // failsafes
      const S = this.fs;
      S.r = P.FS_THR_ENABLE && thr < P.FS_THR_VALUE ? (S.r || 0) + dt : 0;
      if (S.r > 0.5 && !S.radio) { S.radio = 1; if (this.landed) return this.disarm('radio lost on the ground'); this.setMode(this.vision ? 'RTL' : 'LAND', 'radio failsafe'); }
      if (!this.vision && !S.nav && this.mode !== 'STABILIZE') { S.nav = 1; this.setMode('LAND', 'position lost'); }
      if (this.lost && this.mode !== 'LAND' && this.mode !== 'STABILIZE') this.setMode('LAND', 'compass error, coming straight down');
      if (this.agl > 2) S.flew = 1; S.gnd = S.flew && this.contact >= 2 && this.mode !== 'LAND' && this.mode !== 'STABILIZE' && !(this.mode === 'RTL' && this.phase === 3) && !(this.mode === 'LOITER' && rc[2] < 1450) ? (S.gnd || 0) + dt : 0; if (S.gnd > 1.5) { S.gnd = 0; this.setMode('LAND', 'too weak to stay up, it is on the ground'); }
      if (this.batt.soc < 0.25 && !S.b1) { S.b1 = 1; if (this.mode !== 'LAND') this.setMode('RTL', 'battery low'); }
      if (this.batt.soc < 0.1 && !S.b2) { S.b2 = 1; this.setMode('LAND', 'battery critical'); }
      if (this.homeError > P.FENCE_RADIUS && !S.fence) { S.fence = 1; this.setMode('RTL', 'fence'); }
      if (this.t - this.armT < 1.5) { this.cmd = this.cmd.map(() => 0.12 * maxSpeed(f, this.air, this.batt.V)); return; } // spool up

      const H = this.home, hz = H[2], Tmax = rotor(f, this.air, maxSpeed(f, this.air, this.batt.V), 0).T * 4, W = f.mass * g; this.lift = Tmax; // what the motors can give right now, for the controller that plans ahead
      const sx = clamp((rc[1] - 1500) / 500, -1, 1), sy = clamp((rc[0] - 1500) / 500, -1, 1), sz = clamp((thr - 1500) / 500, -1, 1), syaw = clamp((rc[3] - 1500) / 500, -1, 1);
      const yaw = yawOf(this.q), tiltMax = f.tilt * PI / 180; let F, idle = false;
      if (this.mode === 'STABILIZE') {
        const u = clamp((thr - 1000) / 1000, 0, 1), T = u < 0.5 ? 2 * u * W : W + (2 * u - 1) * Math.max(0, Tmax - W);
        this.yawT = wrap(this.yawT - syaw * 0.8 * dt); if (u < 0.05) { idle = this.landed; this.yawT = yaw; }
        const c = Math.cos(yaw), s = Math.sin(yaw), px = Math.tan(sx * tiltMax), py = -Math.tan(sy * tiltMax);
        F = [px * c - py * s, px * s + py * c, 1]; const n = Math.hypot(...F); F = F.map(k => k / n * T); this.int = [0, 0, 0];
      } else {
        // position modes: work out a target position and velocity
        let tp = null, tv = [0, 0, 0], ta = [0, 0, 0], tz = 0, vzOnly = null; const vmax = f.vmax;
        const goto = (x, y, alt, agl) => { // trapezoidal speed profile along a straight leg
          if (!this.leg || this.leg.x !== x || this.leg.y !== y) {
            const a = this.leg ? [this.leg.x, this.leg.y] : [E.p[0], E.p[1]], L = Math.hypot(x - a[0], y - a[1]);
            this.leg = { x, y, a, L, s: 0, v: 0, d: L > 0.01 ? [(x - a[0]) / L, (y - a[1]) / L] : [0, 0] };
            if (L > 5) this.yawT = Math.atan2(this.leg.d[1], this.leg.d[0]);
          }
          const l = this.leg, acc = g * Math.tan(tiltMax) * 0.35, rem = l.L - l.s;
          const v0 = l.v; l.v = Math.min(l.v + acc * dt, vmax, Math.sqrt(2 * acc * Math.max(0, rem))); const af = clamp((l.v - v0) / dt, -acc, acc); ta = [l.d[0] * af, l.d[1] * af, 0]; l.s = Math.min(l.L, l.s + l.v * dt);
          tp = [l.a[0] + l.d[0] * l.s, l.a[1] + l.d[1] * l.s]; tv = [l.d[0] * l.v, l.d[1] * l.v, 0];
          const gx = E.p[0], gy = E.p[1], floor = this.ter(gx + l.d[0] * 4, gy + l.d[1] * 4) + f.legH + 3; tz = Math.max(hz + alt, floor);
          if (agl) { // terrain following: stay this far above ground, trees and roofs, looking far enough ahead to climb in time
            if (this.n % 40 === 0 || this.tfLeg !== l) { this.tfLeg = l; let h = -1e9; for (let s = 0; s <= 90 && s <= rem + 6; s += 5) h = Math.max(h, topOver(this.site, gx + l.d[0] * s, gy + l.d[1] * s, this.wide) - s * 0.8 * f.climb / vmax); this.tfTop = h; }
            if (this.tf === undefined) this.tf = E.p[2]; const aim = this.tfTop + agl + f.legH; this.tf += clamp(aim - this.tf, -f.climb * 0.8 * dt, f.climb * dt); tz = this.tf; if (aim - E.p[2] > Math.min(4, agl * 0.4)) l.v = Math.min(l.v, 1.2); } // too low for what is ahead: slow down and climb first
          if (l.L > 1) this.maxDev = Math.max(this.maxDev, Math.abs((gx - l.a[0]) * -l.d[1] + (gy - l.a[1]) * l.d[0]));
          return rem < 0.05 && (Math.hypot(x - gx, y - gy) < 0.8 && Math.abs(tz - E.p[2]) < 0.8 || (l.late = (l.late || 0) + dt) > 5 && Math.hypot(x - gx, y - gy, tz - E.p[2]) < 7); // P and PD stop a little off target in wind: near enough
        };
        const landHere = (x, y) => {
          tp = [x, y]; vzOnly = this.agl > 4 ? -f.climb : -0.5;
          // one foot down and no longer sinking counts as touchdown: in wind the aircraft arrives leaning
          if (this.contact >= 1 && this.v[2] > -0.25) S.td = (S.td || 0) + dt; else S.td = Math.max(0, (S.td || 0) - 0.5 * dt);
          if (S.td > 0.2) idle = true; if (S.td > 1.2) { this.done = true; this.disarm('landed'); }
        };
        const m = this.mode;
        if (m === 'AUTO') {
          const it = this.mission[this.wp], next = () => { this.reached.push(this.wp); this.say('Reached command #' + (this.wp + 1)); this.wp++; };
          if (this.landed && thr < 1050) idle = true; // like ArduCopter: Auto takes off only once the throttle is raised
          else if (!it) this.setMode('LOITER', 'mission complete');
          else if (it.cmd === 'TAKEOFF') { if (!this.hold) { this.hold = [E.p[0], E.p[1]]; this.say(`Takeoff to ${Math.round(it.alt)} m`); } tp = this.hold; tz = hz + it.alt; if (tz - E.p[2] < (this.quiet > 2 ? 4 : 0.4)) { this.leg = { x: tp[0], y: tp[1] }; next(); } }
          else if (it.cmd === 'WP') { const O = this.frame || H; if (goto(O[0] + it.x, O[1] + it.y, it.agl ? 0 : it.alt + O[2] - hz, it.agl)) next(); }
          else this.setMode(it.cmd, 'mission');
        } else if (m === 'RTL') {
          const alt = this.rtlAlt = this.phase ? this.rtlAlt : Math.max(P.RTL_ALT, E.p[2] - hz);
          if (this.phase === 0) { if (this.landed) idle = true; else { this.hold = this.hold || [E.p[0], E.p[1]]; tp = this.hold; tz = hz + alt; if (tz - E.p[2] < (this.quiet > 2 ? 4 : 0.5)) { this.phase = 1; this.leg = null; } } }
          if (this.phase === 1) { // over home but too weak to climb back to the return height: land now rather than wear the battery down
            const there = goto(H[0], H[1], alt), weak = this.strain > 4 && Math.hypot(H[0] - E.p[0], H[1] - E.p[1]) < 3 && !(this.leg.L - this.leg.s > 0.05);
            if (there || weak) { if (!there) { this.say('Not enough lift to hold height: landing'); this.phase = 3; } else { this.phase = 2; S.w = this.t; } }
          }
          if (this.phase === 2) { tp = [H[0], H[1]]; tz = hz + alt; if (this.t - S.w > 1.5) this.phase = 3; }
          if (this.phase === 3) landHere(H[0], H[1]);
        } else if (m === 'GUIDED') {
          const q = this.goal, dx = q.x - E.p[0], dy = q.y - E.p[1], L = Math.hypot(dx, dy), d = L > 0.3 ? [dx / L, dy / L] : [0, 0];
          if (this.phase === 0) { // straight up first, until everything on the way ahead can be cleared
            if (!this.hold) { const k = this.landed ? 0 : 0.9; this.hold = [E.p[0] + E.v[0] * k, E.p[1] + E.v[1] * k]; let h = -1e9; for (let s = 0; s <= 90 && s <= L + 6; s += 3) h = Math.max(h, topOver(this.site, E.p[0] + d[0] * s, E.p[1] + d[1] * s, this.wide) - Math.max(0, s - 4) * 0.7 * f.climb / vmax); this.up = h + Math.max(3, q.agl * 0.6) + f.legH; }
            if (E.p[2] > this.up - (this.quiet > 2 ? 3 : 0.4) && !this.landed) { this.phase = 1; this.tf = E.p[2]; this.leg = { x: q.x, y: q.y, a: [E.p[0], E.p[1]], L, s: 0, v: clamp(E.v[0] * d[0] + E.v[1] * d[1], 0, vmax), d }; if (L > 5) this.yawT = Math.atan2(d[1], d[0]); }
            else { tp = this.hold; tz = Math.max(this.up, E.p[2] - 0.2); }
          }
          if (this.phase === 1 && goto(q.x, q.y, 0, q.agl) && !q.there) { q.there = true; this.say(q.land ? 'Arrived, landing' : 'Arrived, holding position'); if (q.land) this.setMode('LAND', 'arrived'); }
        } else if (m === 'LAND') {
          this.hold = this.hold || [E.p[0], E.p[1]]; landHere(...this.hold);
        } else { // LOITER: sticks command speed, centred sticks hold position
          const c = Math.cos(yaw), s = Math.sin(yaw), vx = sx * vmax, vy = -sy * vmax;
          const L = this.lo = this.hold ? this.lo : { v: [0, 0], z: E.p[2] }; this.hold = this.hold || [E.p[0], E.p[1]];
          const want = [vx * c - vy * s, vx * s + vy * c], acc = g * Math.tan(tiltMax) * 0.5 * dt;
          for (let i = 0; i < 2; i++) { L.v[i] += clamp(want[i] - L.v[i], -acc, acc); this.hold[i] += L.v[i] * dt; this.hold[i] = clamp(this.hold[i], E.p[i] - 3, E.p[i] + 3); }
          const cz = Math.abs(sz) < 0.08 ? 0 : sz * (sz > 0 ? 2 : 1.5); if (this.landed && cz <= 0) idle = true;
          L.z = clamp(L.z + cz * dt, E.p[2] - 1.5, E.p[2] + 1.5); this.yawT = wrap(this.yawT - syaw * 0.8 * dt);
          tp = this.hold; tv = [L.v[0], L.v[1], cz]; tz = L.z;
          if (this.contact >= 3 && cz < 0) { S.td = (S.td || 0) + dt; if (S.td > 1.5) { this.done = true; this.disarm('landed'); } } else S.td = 0;
        }
        if (this.mode !== m && !tp) { tp = [E.p[0], E.p[1]]; tz = E.p[2]; }
        if (idle || !tp) { this.cmd = this.cmd.map(() => 0.12 * maxSpeed(f, this.air, this.batt.V)); this.int = [0, 0, 0]; return; }
        this.tgt = [tp[0], tp[1], vzOnly === null ? tz : NaN];
        if (!this.landed && vzOnly === null) { this.err2 += (tp[0] - this.p[0]) ** 2 + (tp[1] - this.p[1]) ** 2; this.errN++; } // tracking error against the moving target
        // when the motors run out of lift: high up, keep the lean and trade some height for position; close to roofs and trees, ease the lean to hold height (ArduCopter eases it at any height)
        F = this.law.force(this, { E, tp, tv, ta, tz, vzOnly, yaw, tiltMax: Math.min(tiltMax, this.leanCap), blind: !this.vision || this.lost }, dt);
        const off = this.compass + (this.fx ? this.fx.mag : 0); if (off) { const a = off * PI / 180, c = Math.cos(a), s = Math.sin(a), x = F[0], y = F[1]; F[0] = x * c - y * s; F[1] = x * s + y * c; // it leans in the wrong direction, so it circles instead of holding still
          S.cp = !this.lost && vzOnly === null && Math.hypot(tp[0] - E.p[0], tp[1] - E.p[1]) > 5 ? (S.cp || 0) + dt : 0; if (S.cp > 1.5 && Math.abs(off) > 25) { this.lost = true; this.setMode('LAND', 'compass error, coming straight down'); } }
        const need = Math.max(F[2] / (0.8 * Tmax), this.full && E.v[2] < -0.6 && (vzOnly === null || E.v[2] < vzOnly - 0.6) ? 1 : 0), low = tiltMax - (tiltMax - PI / 18) * clamp((30 - this.agl) / 12, 0, 1), want = Math.max(low, Math.min(tiltMax * 1.2, Math.acos(clamp(need, 0, 1)))); this.leanCap += (want - this.leanCap) * dt / 0.5;
      }
      if (idle) { this.cmd = this.cmd.map(() => 0.12 * maxSpeed(f, this.air, this.batt.V)); return; }

      // attitude -> rates -> torques
      const X = this.fx, qe = X && (X.att[0] || X.att[1]) ? qmul(this.q, [1, X.att[0] / 2, X.att[1] / 2, 0]) : this.q; // a shifted IMU makes it believe a slightly wrong attitude
      let e = qmul(inv(qe), attitudeFor(F, yaw + clamp(wrap(this.yawT - yaw), -0.5, 0.5))); if (e[0] < 0) e = e.map(k => -k);
      this.Fd = F; const [tx, ty, tq, T0] = this.law.torque(this, { F, e, yaw, stick: this.mode === 'STABILIZE' }, dt);
      if (f.chute && this.chuteCheck(dt, 2 * Math.acos(clamp(Math.hypot(e[0], e[3]), -1, 1)))) return;
      // mixer: roll and pitch first, then lift, then yaw
      const T1 = Tmax / 4, lo = 0.04 * T1, up = rot(this.q, [0, 0, 1]), T = clamp(T0 !== undefined ? T0 : F[0] * up[0] + F[1] * up[1] + F[2] * up[2], 0.1 * Tmax, Tmax), kq = f.cq / f.ct * f.R;
      let r = f.motors.map(m => (tx * m.y - ty * m.x) / (4 * f.a * f.a)); const mr = Math.max(...r.map(Math.abs)), cap = 0.45 * T1; if (mr > cap) r = r.map(k => k * cap / mr);
      const y = clamp(tq / (4 * kq), -0.18 * T1, 0.18 * T1); let out = f.motors.map((m, i) => T / 4 + r[i] + y * m.s);
      const hi = Math.max(...out) - T1; if (hi > 0) out = out.map(k => k - hi); this.full = hi > 0 || T >= Tmax * 0.98; this.strain = clamp(this.strain + (this.full ? dt : -0.5 * dt), 0, 10);
      U[0] = T; U[1] = tx; U[2] = ty; U[3] = tq;
      this.cmd = out.map(k => Math.sqrt(clamp(k, lo, T1) / (f.ct * this.air.rho * f.A)) / f.R);
    }

    // ArduCopter's parachute_check: 30 degrees off target while falling, or sinking too fast, for 1 s, starting above the minimum height
    chuteCheck(dt, err) {
      const c = this.f.chute, z = this.p[2] - this.home[2]; if (this.landed || this.chute) return false;
      if (!this.loss && z < c.altMin) return false;
      this.sinkT = this.v[2] < -c.sink ? this.sinkT + dt : 0;
      if (err > PI / 6) { if (!this.loss) this.lossZ = z; else if (z >= this.lossZ) { this.loss = 0; return false; } this.loss += dt; } else this.loss = Math.max(0, this.loss - dt);
      if (this.loss < 1 && this.sinkT < 1) return false;
      if (this.jam || this.fx && this.fx.jam) { if (!this.jammed) { this.jammed = true; this.say('Parachute: jammed, it did not open'); } return false; }
      this.chute = { t: this.t, open: 0, z: this.alt, after: this.t - (this.hurtT || this.t) }; this.say('Parachute: Released'); if (this.twin) this.twin.deployed(this); this.disarm('parachute'); return true;
    }

    /* one physics step */
    step() {
      const dt = this.dt, f = this.f, o = this.o, g = this.site.g, p = this.p, v = this.v, r = this.rand;
      this.air = airAt(this.site, o.hour, Math.max(0, this.alt));
      if (this.n % 5 === 0) { // gusts: correlated random wind, about 2.5 s memory
        const k = 5 * dt / 2.5, s = o.turb * o.wind * Math.sqrt(2 * k) * Math.sqrt(3);
        for (let i = 0; i < 3; i++) this.gust[i] += -this.gust[i] * k + s * (i === 2 ? 0.4 : 1) * (r() * 2 - 1);
        this.windNow = this.windAt(p[0], p[1], p[2]);
      }
      if (this.n % 2 === 0) { if (this.nav) this.nav.step(2 * dt); this.control(2 * dt); }
      const wi = this.windNow, rel = [v[0] - wi[0], v[1] - wi[1], v[2] - wi[2]], up = rot(this.q, [0, 0, 1]), vc = rel[0] * up[0] + rel[1] * up[1] + rel[2] * up[2];
      const agl = Math.max(this.agl + f.legH, f.R * 0.4), ge = Math.min(1.25, 1 / (1 - Math.pow(f.R / (4 * agl), 2)));

      // motors, rotors
      const X = this.fx, av = X ? f.avionics * X.on + X.extra : f.avionics, wmax = maxSpeed(f, this.air, this.batt.V), cg = f.cg || [0, 0], wet = 1 + 0.0005 * o.rain; let T = 0, tx = 0, ty = 0, tz = 0, P = av, flow = 0, sx = 0, sy = 0; const rt = this.rt; this.mach = 0;
      for (let i = 0; i < 4; i++) {
        const m = f.motors[i], c = this.dead[i] ? 0 : Math.min(this.cmd[i], X ? maxSpeed(f, this.air, this.batt.V * X.lim[i], X.rm[i], X.cq[i], X.fr[i]) : wmax); this.mw[i] += (c - this.mw[i]) * dt / (this.dead[i] ? 0.3 : f.tau);
        const hp = this.health[i], R = rotor(f, this.air, this.mw[i], vc), t = R.T * ge * hp; R.Q *= (X ? X.cq[i] : hp) * wet; rt[i] = t;
        if (X && X.dir[i]) { const d = X.dir[i], q = X.hub[i], fx = d[0] * t, fy = d[1] * t, fz = d[2] * t, rx = q[0] - cg[0], ry = q[1] - cg[1]; T += fz; sx += fx; sy += fy; tx += ry * fz - q[2] * fy; ty += q[2] * fx - rx * fz; tz += rx * fy - ry * fx + m.s * R.Q; } // a bent arm points its thrust sideways
        else { T += t; tx += (m.y - cg[1]) * t; ty -= (m.x - cg[0]) * t; tz += m.s * R.Q; } this.mach = Math.max(this.mach, R.M);
        const A = R.Q * f.kv + (this.mw[i] > 1 ? f.i0 * (X ? X.fr[i] : 1) : 0); this.amps[i] = this.dead[i] ? 0 : A; if (!this.dead[i]) P += R.Q * this.mw[i] + A * A * f.rm * (X ? X.rm[i] : 1); flow += Math.sqrt(this.air.rho * f.A * t / 2);
      }
      P = av + (P - av) * (f.loss || 1); this.thrust = T; this.power = P;
      // forces: weight, thrust, body drag, momentum drag of air drawn through the rotors (0.15 of ideal, typical for open rotors)
      const sp = Math.hypot(...rel), kd = 0.5 * this.air.rho * f.cda * sp, F = [0, 0, -f.mass * g];
      const FT = this.FT, FD = this.FD, M = [tx, ty, tz]; const side = sx || sy ? rot(this.q, [sx, sy, 0]) : null; for (let i = 0; i < 3; i++) { FT[i] = up[i] * T + (side ? side[i] : 0); FD[i] = -kd * rel[i] - 0.15 * flow * (rel[i] - vc * up[i]); F[i] += FT[i] + FD[i]; } this.M[0] = tx; this.M[1] = ty; this.M[2] = tz; // from the rotors alone
      if (this.chute) { // canopy fills in about a second and pulls on a short harness above the body
        const C = f.chute, c = this.chute; c.open = clamp((this.t - c.t - 0.25) / C.inflate, 0, 1); const A = PI / 4 * C.dia * C.dia * c.open * c.open, k = 0.5 * this.air.rho * C.cd * A * sp, q = rel.map(e => -k * e), b = rot(inv(this.q), q), mb = cross([0, 0, 0.18], b);
        for (let i = 0; i < 3; i++) { F[i] += q[i]; M[i] += mb[i] - 0.02 * c.open * this.w[i]; }
      }
      if (this.site.obstacle && this.n % 10 === 0 && !this.landed) for (let i = 0; i < 4; i++) { // rotors touching trees or walls
        const a = rot(this.q, [f.motors[i].x, f.motors[i].y, 0.05]), hit = this.site.obstacle(p[0] + a[0], p[1] + a[1], p[2] + a[2], f.R * 0.9); if (!hit) continue;
        if (this.twin) this.twin.strike(this, i, hit, a); else if (this.mw[i] > 40) { if (hit !== 'branches' || Math.hypot(...v) > 2.5) this.hurt(i, 0, 'hit ' + (hit === 'building' ? 'a building' : hit === 'trunk' ? 'a tree trunk' : 'branches at speed')); else if (this.t - (this.brush || -9) > 0.6) { this.brush = this.t; this.hurt(i, this.health[i] < 1 ? 0 : 0.7, 'brushed a tree'); } }
        const k = hit === 'branches' ? 0.12 : 0.5; for (let j = 0; j < 3; j++) v[j] *= 1 - k; if (hit !== 'branches') this.struck = 1;
      }

      // ground contact at the feet and rotor hubs
      this.contact = 0;
      if (o.ground && this.agl < f.arm + 0.6) {
        const k = f.mass * 400, c = 1.1 * Math.sqrt(k * f.mass); this.jolt = 0;
        if (this.twin && this.n % 5 === 0 && !this.landed) this.twin.tips(this);
        for (let i = 0; i < 8; i++) {
          const m = f.motors[i % 4], b = i < 4 ? [Math.sign(m.x) * f.legR, Math.sign(m.y) * f.legR, -f.legH * (X ? X.leg[i] : 1)] : X ? [m.x * X.reach[i - 4], m.y * X.reach[i - 4], 0.08] : [m.x, m.y, 0.08], a = rot(this.q, b), x = p[0] + a[0], y = p[1] + a[1], d = this.ter(x, y) - p[2] - a[2];
          if (d <= 0) { if (this.touch[i] && d < -0.02) this.touch[i] = 0; continue; } if (i < 4) this.contact++;
          const s = rot(this.q, cross(this.w, b)), vx = v[0] + s[0], vy = v[1] + s[1], vz = v[2] + s[2]; if (this.twin && !this.touch[i]) { this.touch[i] = 1; if (this.t > 0.5) this.twin.ground(this, i, b, [vx, vy, vz], x, y); }
          if (!this.crashed && !(this.landed && this.t < 0.5) && (vz < (this.chute && this.chute.open > 0.9 ? -6.5 : -2.5) || i > 3 && !this.chute && this.mw.some(q => q > 5))) { this.crashed = true; this.say(i > 3 ? 'Crash: rotor hit the ground' : `Crash: hit the ground at ${(-vz).toFixed(1)} m/s`); this.disarm('crash'); this.hit = -vz; }
          const N = Math.max(0, k * d - c * vz), vt = Math.hypot(vx, vy), fr = Math.min((this.twin ? this.twin.mu : 0.7) * N, c * vt) / (vt + 1e-6), q = [-fr * vx, -fr * vy, N]; this.jolt += N;
          for (let j = 0; j < 3; j++) F[j] += q[j]; const mb = cross(b, rot(inv(this.q), q)); for (let j = 0; j < 3; j++) M[j] += mb[j];
        }
      }
      if (this.contact >= 3 && Math.abs(v[2]) < 0.3) { if (!this.landed && T < f.mass * g * 0.9) this.landed = true; } else if (this.contact === 0 && this.agl > 0.05) this.landed = false;

      if (this.chute && this.contact && !this.done && !this.crashed) { this.done = true; this.hit = -v[2]; this.say(`Down under the parachute at ${(-v[2]).toFixed(1)} m/s`); }

      for (let i = 0; i < 3; i++) this.FN[i] = F[i]; // net force
      // integrate
      for (let i = 0; i < 3; i++) { const a = F[i] / f.mass; p[i] += v[i] * dt + 0.5 * a * dt * dt; v[i] += a * dt; }
      const w = this.w, I = [f.Ix, f.Iy, f.Iz], gy = cross(w, [I[0] * w[0], I[1] * w[1], I[2] * w[2]]);
      for (let i = 0; i < 3; i++) w[i] += ((M[i] - gy[i]) / I[i] - 0.05 * w[i] * Math.min(1, this.air.rho)) * dt;
      const an = Math.hypot(...w) * dt; if (an > 1e-9) { const s = Math.sin(an / 2) / an * dt; this.q = qmul(this.q, [Math.cos(an / 2), w[0] * s, w[1] * s, w[2] * s]); const n = Math.hypot(...this.q); this.q = this.q.map(k => k / n); }

      // battery: resistance rises and capacity falls when cold
      if (this.twin) this.twin.power(this, dt, P); else {
      const B = this.batt, C = B.T - 273.15, cold = Math.max(0, 20 - C); B.I = P / Math.max(1, B.V);
      B.V = Math.max(f.cells * 2.5, f.cells * cellVolts(B.soc) - B.I * f.rint * (1 + 0.04 * cold)); B.wh += P * dt / 3600;
      B.soc = Math.max(0, B.soc - B.I * dt / 3600 / (f.ah * clamp(1 - 0.008 * cold, 0.35, 1)));
      if (!f.heater) B.T += (B.I * B.I * f.rint * (1 + 0.04 * cold) - 0.15 * (B.T - this.air.T)) / 350 * dt; }

      // navigation error: GPS wanders within about a metre
      const vh = Math.hypot(v[0], v[1]); if (this.armed) this.dist += vh * dt;
      { const k = dt / 30; for (let i = 0; i < 2; i++) this.bias[i] += -this.bias[i] * k + 0.6 * Math.sqrt(2 * k) * (r() * 2 - 1); }

      this.maxAlt = Math.max(this.maxAlt, this.alt); if (!this.landed) this.maxTilt = Math.max(this.maxTilt, this.tilt); this.maxMach = Math.max(this.maxMach, this.mach);
      if (this.n % 50 === 0) { this.log.push({ t: this.t, x: p[0], y: p[1], alt: this.alt, v: vh, soc: this.batt.soc, P, mode: this.mode, tilt: this.tilt }); if (this.log.length > 9000) this.log.shift(); }
      this.n++; this.t = this.n * dt; if (this.twin) this.twin.tick(this, dt);
    }
    /* ---------- saving a flight ---------- */
    // everything needed to go on from here as if nothing had happened: motion, motors, controller memory, estimator, weather and random numbers
    save() { const o = {}; for (const k of Object.keys(this)) if (!SKIP.has(k)) o[k] = this[k]; o.log = this.log.slice(-600); o.msgs = this.msgs.slice(-120); o.tfSame = !!this.leg && this.tfLeg === this.leg; return { v: 1, state: freeze(o), rand: this.rand.get(), law: freeze(this.law.get()), nav: this.nav ? this.nav.get() : null, mass: this.f.mass }; }
    static load(d, twin) { const st = thaw(d.state), s = new Sim(st.o); Object.assign(s, st); s.f.mass = d.mass; const id = st.o.control; s.law = Controllers.make(id, s.f, s.site.g); s.law.set(thaw(d.law)); if (s.nav && d.nav) s.nav.set(d.nav); s.rand.set(d.rand); s.tfLeg = st.tfSame ? s.leg : null; delete s.tfSame; s.air = airAt(s.site, s.o.hour, Math.max(0, s.alt)); if (twin) twin.attach(s, true); return s; }
    // stand it level at a place, switched off. Nothing about its condition changes
    place(x, y, yaw = 0) { this.disarm('moved'); this.p = [x, y, Math.max(this.ter(x, y), this.site.roof && this.onRoof ? this.site.roof(x, y) : -1e9) + this.f.legH * (this.fx ? Math.max(...this.fx.leg) : 1)]; this.v = [0, 0, 0]; this.w = [0, 0, 0]; this.q = [Math.cos(yaw / 2), 0, 0, Math.sin(yaw / 2)]; this.mw = [0, 0, 0, 0]; this.cmd = [0, 0, 0, 0]; this.rt = [0, 0, 0, 0]; this.amps = [0, 0, 0, 0]; this.crashed = this.done = false; this.landed = true; this.chute = null; this.jammed = false; this.loss = this.sinkT = 0; this.hit = 0; this.struck = 0; this.touch = [1, 1, 1, 1, 0, 0, 0, 0]; this.mission = []; this.wp = 0; this.leg = this.hold = this.goal = null; this.home = null; this.fs = {}; this.lost = false; this.mode = 'STABILIZE'; this.bias = [0, 0, 0]; this.log = []; this.setControl(this.o.control); if (this.nav) { this.nav.p = this.p.slice(); this.nav.v = [0, 0, 0]; this.nav.vp = [0, 0, 0]; this.nav.gps = this.p.slice(0, 2); } return this; }
    run(s) { const n = Math.round(s / this.dt); for (let i = 0; i < n; i++) this.step(); return this; }
    until(fn, limit) { const n = Math.round(limit / this.dt); for (let i = 0; i < n; i++) { this.step(); if (i % 10 === 0 && fn(this)) return true; } return false; }
  }

  return { topOver, Sim, SITES, AIRFRAMES, Campus, Controllers, TREES, checkRoute, treesNear, PARAMS, SQUARE, CROSSING, RETURNING, SOUTH, sceeRoute, fenceFor, homeAlt, returnAlt, airAt, rotor, maxSpeed, thrustToWeight, cellVolts, rot, clamp, pilot, freeze, thaw, hashSeed: n => rng(n)() };
});
