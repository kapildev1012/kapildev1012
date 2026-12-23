/* The rules of the record, shared by the server (SQLite) and the browser store (IndexedDB), so both keep the same promises:
   damage and wear never go down unless a workshop job says so, and only "Create brand new drone" makes a new one. Browser: window.TwinKeeper. */
(function (root, make) { const node = typeof module === 'object' && module.exports, M = make(node ? require('../sim.js') : root.DroneSim, node ? require('./twin.js') : root.DroneTwin); if (node) module.exports = M; else root.TwinKeeper = M; })(typeof self !== 'undefined' ? self : this, function (S, D) {
  const FORMAT = 1, EPS = 1e-9, up = ['flightS', 'onS', 'dist', 'takeoffs', 'landings', 'hard', 'crashes', 'maxAlt', 'maxG', 'maxSpeed', 'flights', 'repairs'];
  // is this saved state complete and sane? Returns '' or what is wrong
  function broken(s) {
    if (!s || s.v !== FORMAT) return 'unknown format'; const t = s.twin, m = s.sim && s.sim.state; if (!t || !t.id || !t.parts || !t.battery || !t.thermal) return 'the drone record is incomplete'; for (const id of D.IDS) if (!t.parts[id] || !t.parts[id].serial) return `${id} is missing`;
    if (!m) return 'the flight state is missing'; for (const k of ['p', 'v', 'q', 'w', 'mw']) if (!Array.isArray(m[k]) || !m[k].every(v => typeof v === 'number' && Number.isFinite(v))) return `the flight state has a bad ${k}`; if (Math.abs(Math.hypot(...m.q) - 1) > 0.01) return 'the attitude is not a rotation'; if (t.thermal.T.some(v => !(v > 50 && v < 2000))) return 'a temperature is impossible'; if (t.battery.cells.some(c => !(c.q >= 0 && c.cap > 0 && c.q <= c.cap * 1.0001))) return 'a battery cell is impossible'; return '';
  }
  // may the state change from a to b without a workshop job? Returns '' or the rule it breaks
  function cheats(a, b) {
    if (!a) return ''; const A = a.twin, B = b.twin; if (A.id !== B.id) return 'this is a different drone'; for (const id of D.IDS) { const p = A.parts[id], q = B.parts[id]; if (p.serial !== q.serial) return `${D.nameOf(id)} was swapped without a job`; for (const k in p.dmg) if ((q.dmg[k] || 0) < p.dmg[k] - EPS) return `${D.nameOf(id)} lost its damage (${k}) without a repair`; if (q.hours < p.hours - 1e-6) return `${D.nameOf(id)} lost operating hours`; }
    for (let i = 0; i < 3; i++) if (B.battery.cells[i].cap > A.battery.cells[i].cap + 1e-7) return `Battery cell ${i + 1} got capacity back`; if (B.battery.ahOut < A.battery.ahOut - 1e-7) return 'the battery lost its history'; for (const k of up) if (B.total[k] < A.total[k] - 1e-6) return `the total "${k}" went down`; if (B.simT < A.simT - 1e-6) return 'the clock went back'; return '';
  }
  const open = st => { const t = D.Twin.load(st.twin); t.map = S.Campus; const s = S.Sim.load(st.sim, t); t.sim = s; return { t, s }; };
  const close = (st, t, s) => ({ ...st, v: FORMAT, sim: s.save(), twin: t.save(), at: new Date().toISOString() });
  // a workshop job on a saved state
  function service(st, key, i, o = {}) { const { t, s } = open(st), bus = []; t.on = e => bus.push(e); const r = t.service(key, i, { ...o, sim: s }); return { record: r, state: r.ok ? close(st, t, s) : st, events: bus }; }
  // stand it up somewhere else. Everything wrong with it stays wrong
  function recover(st, x, y, yaw = 0) { const { t, s } = open(st), bus = []; t.on = e => bus.push(e); if (t.crash) t.crash = t.pend = null; /* the page has already closed its report */ t.endFlight(s); s.place(x, y, yaw); t.down = false; t.offT = 61; t.power0 = 0; t.apply(s); return { state: close({ ...st, app: { ...(st.app || {}), to: null, trip: null, pilot: null, manual: false } }, t, s), events: bus }; }
  // the first drone, or its successor. env: simulator options for where it stands
  function create(o = {}) { const sim = new S.Sim(Object.assign({ site: 'kamand', airframe: 'home', hour: 10, wind: 3, windDir: 180, sensors: true, seed: 1 + Math.floor(Math.random() * 1e6) }, o.sim)), t = D.Twin.create({ ...o, T: sim.air.T, airframe: sim.o.airframe }); t.map = S.Campus; t.attach(sim); return close({ v: FORMAT, app: {}, env: o.env || {} }, t, sim); }
  // time passing while nobody was here
  function elapse(st, seconds, env) { const { t, s } = open(st); if (s.armed && !s.landed) return { state: st, skipped: 'It was in the air, so time stood still' }; t.idle(seconds, { T: s.air.T, p: s.air.p, ...env }); return { state: close(st, t, s) }; }
  const parts = st => { const { t } = open(st); return t.list(); };
  return { FORMAT, broken, cheats, open, service, recover, create, elapse, parts, S, D };
});
