/* Photographs: which named places are really in the picture.
   Works in the browser (window.CampusPhotos) and in Node. */
(function (root, make) { const node = typeof module === 'object' && module.exports, g = k => root[k], M = node ? make(require('../campus.js'), require('./nav.js')) : make(g('Campus'), g('CampusNav')); if (node) module.exports = M; else root.CampusPhotos = M; })(typeof self !== 'undefined' ? self : this, function (C, N) {
  const clamp = N.clamp, place = n => N.PLACES.find(p => p.name === n);
  const droneAt = s => ({ n: s.p[0] + C.N0, e: C.E0 - s.p[1], z: s.p[2] });

  // cam: { n, e, z, f: [north, east, up] unit vector, fov (vertical, degrees), aspect }
  const TARGETS = N.PLACES.filter(p => !/village|bridge/i.test(p.kind)).map(p => { const q = N.building(p.n, p.e, 30), b = q && q.b; return { name: p.name, n: b ? b.n : p.n, e: b ? b.e : p.e, z: b ? b.base - C.Z0 + b.h * 0.6 : C.ground(p.n, p.e), r: b ? b.r0 : 15, group: b && b.group, b }; });
  function inPhoto(cam) { const out = [], half = cam.fov * Math.PI / 360, wide = Math.atan(Math.tan(half) * cam.aspect); for (const t of TARGETS) { const d = [t.n - cam.n, t.e - cam.e, t.z - cam.z], L = Math.hypot(...d); if (L > 260 || L < 4) continue; const dot = (d[0] * cam.f[0] + d[1] * cam.f[1] + d[2] * cam.f[2]) / L; if (dot <= 0) continue; const flat = Math.hypot(cam.f[0], cam.f[1]) || 1e-6, side = Math.abs((d[0] * cam.f[1] - d[1] * cam.f[0]) / flat), ahead = L * dot, up = Math.abs(d[2] - cam.f[2] * ahead) / Math.max(0.3, flat); if (Math.atan2(side, ahead) > wide * 0.85 || Math.atan2(up, ahead) > half * 0.95) continue;
      let clear = true; const stop = Math.max(0, 1 - (t.r + 2) / L); for (let k = 1; k < 30 && clear; k++) { const u = k / 30 * stop, n = cam.n + d[0] * u, e = cam.e + d[1] * u, z = cam.z + d[2] * u; if (C.ground(n, e) > z) clear = false; for (const i of C.around(n, e)) { const b = C.BUILDINGS[i]; if (b === t.b || b.group !== undefined && b.group === t.group) continue; if (C.distTo(b.ring, n, e) < 0 && z < C.roofAt(b, n, e)) clear = false; } } if (clear) out.push({ name: t.name, d: L, off: Math.acos(clamp(dot, -1, 1)) }); } return out.sort((a, b) => a.off - b.off); }
  return { inPhoto, droneAt, place, TARGETS };
});
