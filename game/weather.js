/* Weather that the picture, the road and the drone all share. Works in the browser (window.CampusWeather) and in Node.
   cover 0..1 how much sky is cloud; gloom 0..1 how dark the cloud is; rain mm per hour; haze and mist: fog everywhere, and fog lying in the valley;
   wind m/s at 10 m and gust (turbulence) are typical values for that weather, picked for this page, and you can still move the wind slider afterwards. */
(function (root, make) { const node = typeof module === 'object' && module.exports, W = make(); if (node) module.exports = W; else root.CampusWeather = W; })(typeof self !== 'undefined' ? self : this, function () {
  const P = (name, cover, gloom, rain, haze, mist, wind, gust, note, hour) => ({ name, cover, gloom, rain, haze, mist, wind, gust, note, hour });
  const KINDS = {
    sunny: P('Sunny', 0.22, 0, 0, 0, 0, 3, 0.2, 'Light wind. Good flying weather.'),
    cloudy: P('Cloudy', 0.78, 0.25, 0, 0.12, 0, 5, 0.22, 'Grey sky, a steady breeze.'),
    rain: P('Rain', 0.95, 0.5, 5, 0.35, 0.15, 7, 0.26, 'Moderate rain, 5 mm an hour. Wet roads are slippery. The real F450 is not waterproof: don’t fly it in this.'),
    storm: P('Heavy rain', 1, 0.85, 35, 0.8, 0.2, 10, 0.3, 'Monsoon rain, 35 mm an hour, with strong gusts. 10 m/s is about the most the 1.5 kg drone can hold against.'),
    fog: P('Fog', 0.9, 0.2, 0, 5.5, 1, 1, 0.12, 'You can see about 150 m. The drone still knows where it is by GPS, but you would lose sight of it.'),
    mist: P('Morning mist', 0.3, 0, 0, 0.25, 3, 1, 0.1, 'Mist lies in the valley and the hills stand clear above it.', 7),
    night: P('Clear night', 0.15, 0, 0, 0, 0.1, 2, 0.15, 'Lamps, lit windows and stars.', 21.5)
  };
  const KEYS = ['cover', 'gloom', 'rain', 'haze', 'mist'];
  class Weather {
    constructor(id = 'sunny') { this.id = KINDS[id] ? id : 'sunny'; this.now = Object.fromEntries(KEYS.map(k => [k, KINDS[this.id][k]])); this.wet = this.now.rain > 0.2 ? 1 : 0; }
    set(id) { if (KINDS[id]) this.id = id; return KINDS[this.id]; }
    // clouds, rain and fog move over a few seconds; roads get wet in half a minute and dry in several
    step(dt) { const t = KINDS[this.id], k = 1 - Math.exp(-dt / 3.5); for (const q of KEYS) this.now[q] += (t[q] - this.now[q]) * k; const r = this.now.rain; this.wet = Math.max(0, Math.min(1, this.wet + (r > 0.3 ? dt / 25 * Math.min(1.5, 0.5 + r / 10) : -dt / 150))); return this.now; }
    // how far you can see, in metres: where fog takes 95% of the contrast
    get sight() { const w = this.now; return 3 / (0.00016 + 0.0033 * w.haze + 0.0012 * Math.min(1, w.mist)); }
  }
  return { KINDS, Weather };
});
