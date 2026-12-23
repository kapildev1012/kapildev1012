/* What is drawn to steer the drone: the ring under the pointer, the target, the way there, the mission light, and the rain. */
function makeMarks(THREE, h) {
  const { root, still } = h, group = new THREE.Group(), o = new THREE.Object3D(), P = (p, v = new THREE.Vector3()) => v.set(-p[1], p[2], -p[0]), v0 = new THREE.Vector3(); root.add(group);
  const flat = (geo, color, opacity) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthTest: false, depthWrite: false, side: THREE.DoubleSide, fog: false })); m.visible = false; m.renderOrder = 6; m.userData.flat = true; group.add(m); return m; };
  const ring = new THREE.RingGeometry(0.78, 1, 48).rotateX(-Math.PI / 2), dot = new THREE.CircleGeometry(0.16, 20).rotateX(-Math.PI / 2);
  const hover = flat(ring, '#ffffff', 0.85), hoverDot = flat(dot, '#ffffff', 0.85), goal = flat(ring, '#ff8a3d', 0.95), goalDot = flat(dot, '#ff8a3d', 0.95), wave = flat(ring, '#ff8a3d', 0.5);
  const fade = (() => { const c = document.createElement('canvas'); c.width = 4; c.height = 64; const g = c.getContext('2d'), a = g.createLinearGradient(0, 0, 0, 64); a.addColorStop(0, 'rgba(255,255,255,0)'); a.addColorStop(1, 'rgba(255,255,255,.75)'); g.fillStyle = a; g.fillRect(0, 0, 4, 64); return new THREE.CanvasTexture(c); })();
  const light = () => { const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 20, 1, true), new THREE.MeshBasicMaterial({ map: fade, color: '#ff8a3d', transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false })); m.visible = false; m.renderOrder = 5; m.userData.flat = true; group.add(m); return m; }, beam = light(), task = light();
  const N = 60, way = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 7), new THREE.MeshBasicMaterial({ color: '#ff8a3d', fog: false }), N); way.count = 0; way.frustumCulled = false; way.userData.flat = true; group.add(way);

  /* rain: short streaks in a box that travels with the camera */
  const RN = 5200, rg = new THREE.BufferGeometry(), rp = new Float32Array(RN * 6), re = new Float32Array(RN * 2); for (let i = 0; i < RN; i++) { const a = [Math.random(), Math.random(), Math.random()]; rp.set(a, i * 6); rp.set(a, i * 6 + 3); re[i * 2 + 1] = 1; } rg.setAttribute('position', new THREE.BufferAttribute(rp, 3)); rg.setAttribute('end', new THREE.BufferAttribute(re, 1));
  const rU = { t: { value: 0 }, c: { value: new THREE.Vector3() }, v: { value: new THREE.Vector3(0, -8, 0) }, a: { value: 0 }, k: { value: new THREE.Color() } }, rain = new THREE.LineSegments(rg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, uniforms: rU, vertexShader: 'attribute float end;uniform float t;uniform vec3 c,v;varying float f;void main(){vec3 B=vec3(26.,18.,26.),p=mod(position*B+v*t*(.85+.3*position.x)-c,B)-B*.5+c+v*end*.032;f=(1.-end*.75)*smoothstep(.6,2.5,distance(p,c))*(1.-smoothstep(9.,13.,distance(p,c)));gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}', fragmentShader: 'uniform float a;uniform vec3 k;varying float f;void main(){gl_FragColor=vec4(k,a*f);\n#include <colorspace_fragment>\n}' })); rain.frustumCulled = false; rain.visible = false; rain.userData.flat = true; group.add(rain);

  const lay = (m, p, r, lift = 0.12) => { m.visible = true; P(p, m.position).y += lift; m.scale.setScalar(r); }, size = (p, eye) => Math.max(0.9, P(p, v0).distanceTo(eye) * 0.016);
  const shine = (m, p, r, eye, H) => { const d = P(p, v0).distanceTo(eye), w = Math.max(r, d * 0.0045); H *= Math.max(1, d / 170); m.visible = true; m.position.copy(v0).y += H / 2; m.scale.set(w, H, w); m.material.opacity = Math.min(0.5, d / 110 + 0.06); };
  /* g: { hover: [x, y, z], goal: { p, done }, path: [[x, y, z]], task: [x, y, z], rain, wind: [x, y], night, share, eye } in the simulator's metres */
  function update(g, dt, now) {
    const e = g.eye; hover.visible = hoverDot.visible = goal.visible = goalDot.visible = wave.visible = beam.visible = task.visible = false;
    if (g.hover) { const r = size(g.hover, e); lay(hover, g.hover, r); lay(hoverDot, g.hover, r); }
    if (g.goal) { const r = size(g.goal.p, e) * 1.25; lay(goal, g.goal.p, r); lay(goalDot, g.goal.p, r); if (!g.goal.done) shine(beam, g.goal.p, 0.35, e, 24); if (!still && !g.goal.done) { const k = now * 0.8 % 1; lay(wave, g.goal.p, r * (1 + k * 1.3)); wave.material.opacity = 0.55 * (1 - k); } }
    if (g.task) shine(task, g.task, 1.6, e, 40);
    let k = 0; for (const p of g.path || []) { if (k >= N) break; P(p, o.position); o.scale.setScalar(Math.max(0.09, o.position.distanceTo(e) * 0.0028)); o.updateMatrix(); way.setMatrixAt(k++, o.matrix); } way.count = k; way.visible = k > 0; way.instanceMatrix.needsUpdate = true;
    rain.visible = g.rain > 0.15; if (rain.visible) { rU.t.value = now % 500; rU.c.value.copy(e); rU.v.value.set(-(g.wind[1] || 0) * 0.8, -7.5, -(g.wind[0] || 0) * 0.8); rU.a.value = Math.min(0.5, 0.12 + g.rain * 0.012); rg.setDrawRange(0, 2 * Math.round(Math.min(1, 0.25 + g.rain / 40) * RN)); const l = 0.16 + 0.62 * (1 - g.night); rU.k.value.setRGB(l * 0.95, l, l * 1.06); }
  }
  return { update, group };
}
