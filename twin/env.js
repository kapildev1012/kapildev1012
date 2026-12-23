/* The surroundings, for cooling, drag and ageing: gas properties, sun, ground temperature and the kinds of ground.
   Earth and Mars have their own numbers and share only the equations. Browser: window.TwinEnv. */
(function (root, make) { const node = typeof module === 'object' && module.exports, M = make(); if (node) module.exports = M; else root.TwinEnv = M; })(typeof self !== 'undefined' ? self : this, function () {
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v, SB = 5.670374e-8, C0 = 273.15;
  const WORLDS = {
    // Sutherland's law for viscosity, conductivity from the Prandtl number, both for the local gas
    earth: { name: 'Earth', g: 9.79, M: 0.028964, cp: 1005, Pr: 0.71, mu0: 1.716e-5, T0: 273.15, S: 110.4, sun: 1361, lat: 31.775, clear: 0.75, elev: 1054 },
    mars: { name: 'Mars', g: 3.71, M: 0.04334, cp: 790, Pr: 0.76, mu0: 1.37e-5, T0: 273.15, S: 222, sun: 589, lat: 18.4, clear: 0.65, elev: -2600 }
  };
  // properties of the gas at temperature T (K) and pressure p (Pa); rh: relative humidity, 0 to 1, Earth only
  function gas(world, T, p, rh = 0) {
    const w = WORLDS[world], R = 8.314462, mu = w.mu0 * Math.pow(T / w.T0, 1.5) * (w.T0 + w.S) / (T + w.S);
    const pv = rh ? rh * 611.2 * Math.exp(17.62 * (T - C0) / (T - C0 + 243.12)) : 0, rho = ((p - pv) * w.M + pv * 0.018016) / (R * T); // damp air is lighter
    return { T, p, rho, mu, nu: mu / rho, k: mu * w.cp / w.Pr, Pr: w.Pr, g: w.g };
  }
  // heat transfer, W/m²K, for a body of size d in wind u, a few degrees dT warmer than the gas: forced and natural convection together
  function film(G, d, u, dT) {
    const Re = Math.abs(u) * d / G.nu, Nf = Re < 1e-3 ? 0 : (Re < 1000 ? 0.51 * Math.pow(Re, 0.5) : 0.26 * Math.pow(Re, 0.6)) * Math.pow(G.Pr, 0.37), Ra = G.g * Math.abs(dT) / G.T * d * d * d / (G.nu * G.nu) * G.Pr, Nn = 0.36 + 0.52 * Math.pow(Ra, 0.25);
    return Math.cbrt(Nf ** 3 + Nn ** 3) * G.k / d;
  }
  // a spinning motor in its propeller's stream (Aerospace 2024); never less than a plain cylinder
  function motorFilm(G, D, L, w, u, dT, k0) { const Re = u * D / G.nu, Rw = w * D * D / (4 * G.nu), nu = Re > 1 && Rw > 1 ? k0 * Math.pow(D / L, 1.56) * Math.pow(Rw, 0.66) * Math.pow(Re, 0.39) : 0; return Math.max(nu * G.k / D, film(G, D, u, dT)); }
  // clear-sky sunlight on flat ground, W/m²: day of the year, local hour, cloud 0 to 1
  function sunlight(world, day, hour, cloud = 0) { const w = WORLDS[world], dec = 23.45 * Math.PI / 180 * Math.sin(2 * Math.PI * (284 + day) / 365), la = w.lat * Math.PI / 180, s = Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos((hour - 12) * Math.PI / 12); return s <= 0 ? 0 : w.sun * Math.pow(w.clear, 1 / Math.max(0.1, s)) * s * (1 - 0.75 * Math.pow(cloud, 3.4)); }
  // ground: k contact stiffness N/m, e bounce, mu friction, hard: share of a blade's energy it takes in one strike, dust raised, wet
  const GROUND = {
    concrete: { name: 'Concrete', k: 4e6, e: 0.25, mu: 0.6, hard: 1, dust: 0.1 }, asphalt: { name: 'Asphalt', k: 2.5e6, e: 0.22, mu: 0.7, hard: 1, dust: 0.1 }, roof: { name: 'Roof', k: 2e6, e: 0.22, mu: 0.6, hard: 1, dust: 0.05 },
    grass: { name: 'Grass', k: 28000, e: 0.1, mu: 0.45, hard: 0.08, dust: 0.25 }, soil: { name: 'Soil', k: 60000, e: 0.08, mu: 0.55, hard: 0.35, dust: 1 }, rock: { name: 'Rock', k: 6e6, e: 0.3, mu: 0.65, hard: 1.1, dust: 0.2 },
    sand: { name: 'Sand', k: 14000, e: 0.03, mu: 0.5, hard: 0.4, dust: 1.6 }, water: { name: 'Water', k: 9000, e: 0, mu: 0.1, hard: 0.25, dust: 0, wet: true }, mars: { name: 'Martian soil', k: 45000, e: 0.08, mu: 0.6, hard: 0.4, dust: 2 },
    building: { name: 'Building', k: 4e6, e: 0.2, mu: 0.5, hard: 1, dust: 0 }, trunk: { name: 'Tree trunk', k: 8e5, e: 0.15, mu: 0.6, hard: 0.9, dust: 0 }, branches: { name: 'Branches', k: 400, e: 0.02, mu: 0.4, hard: 0.04, dust: 0.05 }
  };
  // what lies at a place on the campus: Campus from campus.js
  function groundAt(C, x, y, z) {
    if (!C) return 'soil'; const n = x + C.N0, e = C.E0 - y; if (z !== undefined && C.roofOver(x, y, 0) > C.terrain(x, y) + 1 && z > C.roofOver(x, y, 0) - 1.2) return 'roof';
    const near = (L, w) => { for (let i = 1; i < L.length; i++) { const a = L[i - 1], b = L[i], dx = b[0] - a[0], dy = b[1] - a[1], t = clamp(((n - a[0]) * dx + (e - a[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1); if (Math.hypot(a[0] + t * dx - n, a[1] + t * dy - e) < w) return true; } return false; };
    if (near(C.uhl, C.HW)) return 'water'; if (near(C.river, 4)) return 'water'; if (near(C.river, 9) || near(C.uhl, C.HW + 8)) return 'rock';
    const r = C.nearRoad(n, e, 8); if (r && r.d < C.widths[r.li] / 2) return C.ROADS[r.li][0] === 'path' ? 'concrete' : 'asphalt'; if (Math.hypot(x, y) < 14) return 'concrete'; // the Village Square is paved
    for (const l of C.LAWNS) { let c = false; const R = l.ring; for (let i = 0, j = R.length - 1; i < R.length; j = i++) if ((R[i][1] > e) !== (R[j][1] > e) && n < (R[j][0] - R[i][0]) * (e - R[i][1]) / (R[j][1] - R[i][1]) + R[i][0]) c = !c; if (c) return l.kind === 'court' ? 'concrete' : 'grass'; }
    return C.wood(n, e) > 0.5 ? 'soil' : 'grass';
  }
  return { WORLDS, GROUND, SB, C0, gas, film, motorFilm, sunlight, groundAt, clamp };
});
