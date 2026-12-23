/* Compare mode: every controller flies the same task from the same saved moment, each on its own copy of the drone, damage and all.
   Nothing here can reach the real one: it works on copies made from JSON and has no way to save. Browser: window.Compare. */
(function (root, make) { const node = typeof module === 'object' && module.exports, M = make(node ? require('../sim.js') : root.DroneSim, node ? require('../twin/twin.js') : root.DroneTwin); if (node) module.exports = M; else root.Compare = M; })(typeof self !== 'undefined' ? self : this, function (S, D) {
  // up to a clear height, a 24 m square, then a hover. alt: metres above the start
  const task = (s, alt) => { const o = [s.p[0] - 0, s.p[1] - 0], P = [[24, 0], [24, -24], [0, -24], [0, 0]]; return [{ cmd: 'TAKEOFF', alt, from: o }, ...P.map(q => ({ cmd: 'WP', x: q[0] + o[0], y: q[1] + o[1], alt }))]; };
  const clear = (s, f) => { let h = -1e9; for (let x = -6; x <= 30; x += 3) for (let y = -30; y <= 6; y += 3) h = Math.max(h, S.topOver(s.site, s.p[0] + x, s.p[1] + y, 3)); return Math.max(12, Math.ceil(h - s.ter(s.p[0], s.p[1]) + 8)); };
  // state: a save from the keeper. Yields after each controller, so the page can breathe
  function* run(state, ids, o = {}) {
    const text = JSON.stringify({ sim: state.sim, twin: state.twin }), out = [];
    for (const id of ids) {
      const c = JSON.parse(text), t = D.Twin.load(c.twin); t.map = S.Campus; t.on = null; const s = S.Sim.load(c.sim, t); s.setControl(id); s.say = m => { s.msgs.push({ t: s.t, m }); }; const air = s.armed && !s.landed, t0 = s.t, wh0 = t.battery.wh, log = { t: [], miss: [], z: [] }, crash0 = t.total.crashes, h0 = t.overall; let sum = 0, n = 0, sat = 0, tilt = 0, vib = 0, hot = 0, start = null, over = 0, ok = true;
      s.param.ARMING_SKIPCHK = -1; s.param.FENCE_RADIUS = 5000; const alt = o.alt || clear(s); let pilot = null; if (!air) { if (s.crashed || s.chute) { out.push({ id, ok: false, why: 'It lies on its side. Stand it up first' }); yield out; continue; } s.mission = task(s, alt); s.wp = 0; s.mode = 'STABILIZE'; s.sw = 0; s.rc = [1500, 1500, 1000, 1500, 1000, 1000, 1000, 1000]; s.armT = undefined; s.done = false; s.fs = {}; pilot = S.pilot(); s.opt = { stay: true }; }
      const limit = (o.seconds || (air ? 20 : 75)) / s.dt; let hold = 0;
      for (let i = 0; i < limit; i++) { if (pilot && s.n % 10 === 0) pilot(s); s.step(); if (s.crashed || s.chute) { ok = false; break; } if (i % 25 === 0 && s.armed && !s.landed && s.tgt) { if (start === null && (air || s.wp > 0)) start = s.t; if (start !== null) { const e = Math.hypot(s.p[0] - s.tgt[0], s.p[1] - s.tgt[1], Number.isFinite(s.tgt[2]) ? s.p[2] - s.tgt[2] : 0); sum += e * e; n++; over = Math.max(over, e); if (s.full) sat++; tilt = Math.max(tilt, s.tilt); vib = Math.max(vib, t.vib); if (i % 50 === 0) { log.t.push(s.t - start); log.miss.push(e); log.z.push(s.p[2]); } } } if (!air && s.reached.length >= 5 && (hold += s.dt) > 5) break; if (s.done) break; }
      hot = Math.max(...t.thermal.T.slice(0, 4)) - 273.15; const landed = !air && s.reached.length < 5 && ok; out.push({ id, ok: ok && !landed, why: s.crashed ? 'Crashed' : s.chute ? 'Parachute' : landed ? 'Gave up: ' + (s.msgs.filter(m => /LAND|RTL|PreArm|Disarm/.test(m.m)).slice(-1)[0] || { m: 'did not finish' }).m.replace(/Mode |PreArm: /, '') : '', miss: n ? Math.sqrt(sum / n) : null, worst: over, tilt, vib, wh: t.battery.wh - wh0, seconds: s.t - t0, limit: n ? sat / n : 0, hot, health: t.overall - h0, crashes: t.total.crashes - crash0, log }); yield out;
    }
    return out;
  }
  return { run };
});
