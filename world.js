/* 3D view of the simulator (three.js). Simulator x north, y west, z up -> three.js (-y, z, -x). */
// tx: photo textures by name (may be empty: then everything falls back to code-made ones). fx: post-processing classes.
function makeWorld(THREE, canvas, S, tx = {}, fx = null) {
  // Height fog for every material: thick in the valley floor, thin above, like the haze in real mountains
  THREE.ShaderChunk.fog_pars_vertex = 'varying vec3 vFogW;varying float vFogDepth;';
  THREE.ShaderChunk.fog_vertex = 'vFogDepth=-mvPosition.z;vFogW=transpose(mat3(viewMatrix))*(mvPosition.xyz-viewMatrix[3].xyz);';
  THREE.ShaderChunk.fog_pars_fragment = 'uniform vec3 fogColor;uniform float fogDensity;varying vec3 vFogW;varying float vFogDepth;';
  // fogDensity carries two numbers, because three.js passes only one: the whole part is 100 x the mist lying in the valley, the fraction is 40 x the haze everywhere
  THREE.ShaderChunk.fog_fragment = 'vec3 fD=vFogW-cameraPosition;float fL=length(fD),fY=fD.y/420.,fA=fract(fogDensity)*.025*fL*exp(-max(cameraPosition.y,0.)/420.)*(abs(fY)<.001?1.:(1.-exp(-fY))/fY),fM=floor(fogDensity)*.01;if(fM>0.){float a=max(cameraPosition.y+34.,0.),b=max(vFogW.y+34.,0.),k=abs(b-a)<.05?exp(-a/17.):17.*(exp(-a/17.)-exp(-b/17.))/(b-a);fA+=fM*.0052*fL*k;}gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,1.-exp(-fA));';

  let th = -0.42, ph = 0.2, dist = 4.6, sceeT = 0, sceeZ = 1, sceeKey = 'south';
  const V = (x, y, z) => new THREE.Vector3(-y, z, -x), D = Math.PI / 180, rnd = i => S.hashSeed(i + 40);
  const gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  gl.shadowMap.enabled = true; gl.shadowMap.autoUpdate = false; gl.shadowMap.type = THREE.PCFSoftShadowMap; gl.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(52, 1, 0.05, 6000); scene.fog = new THREE.FogExp2(0xffffff, 0.001);
  const sun = new THREE.DirectionalLight(0xffffff, 3), sky = new THREE.HemisphereLight(0xffffff, 0x884422, 1); sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096); Object.assign(sun.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 1, far: 260 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target, sky);

  /* sky */
  const skyU = { t: { value: 0 }, sun: { value: new THREE.Vector3(0, 1, 0) }, cover: { value: 0.22 }, gloom: { value: 0 }, haze: { value: 0 } };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(5000, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
    vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 d;uniform vec3 sun;uniform float t,cover,gloom,haze;
      float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);vec4 k=fract(sin(vec4(dot(i,vec2(127.1,311.7)),dot(i+vec2(1,0),vec2(127.1,311.7)),dot(i+vec2(0,1),vec2(127.1,311.7)),dot(i+1.,vec2(127.1,311.7))))*43758.5);return mix(mix(k.x,k.y,f.x),mix(k.z,k.w,f.x),f.y);}
      float fb(vec2 p){float a=.5,s=0.;for(int i=0;i<6;i++){s+=a*n2(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.1;a*=.5;}return s;}
      float h(vec3 p){return fract(sin(dot(floor(p),vec3(12.98,78.23,37.72)))*43758.5);}
      void main(){vec3 n=normalize(d);float e=sun.y,day=smoothstep(-.14,.22,e),low=1.-smoothstep(.06,.5,e),up=pow(max(n.y,0.),.5),g=max(dot(n,sun),0.);
      vec3 hz=vec3(.62,.76,.90),ze=vec3(.12,.30,.66);
      up=1.-exp(-max(n.y,0.)*3.2);
      vec3 c=mix(hz,ze,up)*(.012+.988*day);
      vec3 halo=vec3(1.,.62,.32);
      c=mix(c,halo*(.25+.75*day),(pow(g,7.)*.62+pow(g,60.)*.35)*low*day);
      c+=vec3(1.,.86,.7)*pow(g,24.)*.25*(1.-low)*day;
      c+=vec3(1.,.97,.92)*smoothstep(.99985,.99995,g)*9.*(1.-smoothstep(.6,.9,cover))*smoothstep(-.03,.02,e);
      c+=vec3(step(.9975,h(n*190.)))*(1.-day)*max(n.y,0.)*(1.-haze);
      if(n.y>.01){vec2 q=n.xz/(n.y+.16)*1.15+vec2(t*.004,0.);float f=fb(q+.5*fb(q*1.7)),f2=fb(q+sun.xz*.12+.5*fb(q*1.7)),lo=mix(.56,.02,smoothstep(.1,1.,cover)),a=smoothstep(lo,lo+.28,f)*smoothstep(.02,.22-.16*cover,n.y);vec3 lit=mix(vec3(.62,.67,.74),vec3(1.12,1.08,1.02),clamp(.55+(f-f2)*5.,0.,1.))*(.02+.98*day);lit=mix(lit,vec3(1.15,.68,.42)*day,low*.6*(1.-cover*.7));lit=mix(lit,mix(vec3(.36,.39,.43),vec3(.235,.26,.29),smoothstep(.55,.85,gloom))*(.72+.75*f)*(.02+.98*day),max(gloom,smoothstep(.6,1.,cover)*.45));c=mix(c,lit,a*mix(.88,.99,cover));}
      c=mix(c,vec3(.66,.77,.88)*(.012+.988*day)*(1.-.58*gloom),clamp(haze*exp(-max(n.y,0.)*3.5),0.,1.));
      gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` }));
  dome.frustumCulled = false; dome.userData.flat = true; scene.add(dome);

  // soft surroundings for metal, glass and water to reflect
  const surround = (hz, ze, g1, g2) => { const es = new THREE.Scene(), v = a => `vec3(${a.join()})`; es.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying vec3 d;void main(){vec3 n=normalize(d);vec3 c=n.y>0.?mix(${v(hz)},${v(ze)},sqrt(n.y)):mix(${v(g1)},${v(g2)},-n.y);c+=vec3(5.,4.4,3.6)*pow(max(dot(n,normalize(vec3(-.6,.6,.5))),0.),40.);gl_FragColor=vec4(c,1.);}` }))); const pm = new THREE.PMREMGenerator(gl), t = pm.fromScene(es, 0.02).texture; pm.dispose(); return t; };
  const ENV = surround(['.78', '.86', '.95'], ['.25', '.42', '.75'], ['.30', '.34', '.20'], ['.10', '.13', '.07']);

  /* textures made in code */
  function tex(n, draw) { const c = document.createElement('canvas'); c.width = c.height = n; draw(c.getContext('2d'), n); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; }
  const N = 256, grain = new Float32Array(N * N); // tileable gravel height map
  { const put = (x, y, v) => { grain[((y % N + N) % N) * N + (x % N + N) % N] += v; }; let k = 0; for (let i = 0; i < N * N; i++) grain[i] = rnd(i) * 0.22;
    for (let i = 0; i < 1500; i++) { const x = rnd(k++ + 9e5) * N | 0, y = rnd(k++ + 9e5) * N | 0, r = 1 + Math.pow(rnd(k++ + 9e5), 5) * 7, h = 0.3 + rnd(k++ + 9e5) * 0.5; for (let a = -r | 0; a <= r; a++) for (let b = -r | 0; b <= r; b++) { const q = (a * a + b * b) / (r * r); if (q < 1) put(x + a, y + b, h * Math.sqrt(1 - q)); } } }
  const px = f => (c, n) => { const im = c.createImageData(n, n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const v = f(x, y), i = (y * n + x) * 4; im.data[i] = v[0]; im.data[i + 1] = v[1]; im.data[i + 2] = v[2]; im.data[i + 3] = 255; } c.putImageData(im, 0, 0); };
  const G = (x, y) => grain[((y + N) % N) * N + (x + N) % N];
  const map = tex(N, px((x, y) => { const v = 178 + G(x, y) * 62; return [v, v * 0.985, v * 0.965]; })); map.colorSpace = THREE.SRGBColorSpace;
  const nrm = tex(N, px((x, y) => { const a = (G(x - 1, y) - G(x + 1, y)) * 1.3, b = (G(x, y + 1) - G(x, y - 1)) * 1.3, l = Math.hypot(a, b, 1); return [127 + 127 * a / l, 127 + 127 * b / l, 127 + 127 / l]; }));
  const puff = tex(64, (c, n) => { const g = c.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2); g.addColorStop(0, 'rgba(255,255,255,.9)'); g.addColorStop(0.4, 'rgba(255,255,255,.4)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, n, n); });

  /* photo ground: three textures blended by per-vertex weights, sampled at two scales so tiling does not show, rock projected on steep faces */
  const flat = c => { const t = new THREE.DataTexture(new Uint8Array(c), 1, 1); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; }, photo = !!tx.grass;
  function land(a, b, c, sizes, bump) {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.97 });
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, { tA: { value: a }, tB: { value: b }, tC: { value: c }, sz: { value: new THREE.Vector3(...sizes) } });
      s.vertexShader = 'attribute vec3 blend;varying vec3 vB,vP;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvB=blend;vP=position;');
      s.fragmentShader = `uniform sampler2D tA,tB,tC;uniform vec3 sz;varying vec3 vB,vP;float gL;
        vec3 two(sampler2D t,vec2 u,float far){vec3 a=texture2D(t,u).rgb,b=texture2D(t,mat2(.8,.6,-.6,.8)*u*.137).rgb;return mix(a*(.55+b*1.5),b*1.12,far);}\n` + s.fragmentShader
        .replace('#include <color_fragment>', `float far=smoothstep(25.,420.,vFogDepth);vec3 gN=abs(normalize(cross(dFdx(vP),dFdy(vP))));vec2 ru=gN.y>.72?vP.xz:gN.x>gN.z?vP.zy:vP.xy;
          vec3 w=vB/max(.001,vB.x+vB.y+vB.z),A=two(tA,vP.xz/sz.x,far),B=two(tB,vP.xz/sz.y,far*.7),C=two(tC,ru/sz.z,far);
          vec3 hh=w+.55*w*vec3(dot(A,vec3(.33)),dot(B,vec3(.33)),dot(C,vec3(.33)));float top=max(hh.x,max(hh.y,hh.z))-.22;hh=max(hh-top,0.);hh/=hh.x+hh.y+hh.z;
          vec3 g=A*hh.x+B*hh.y+C*hh.z;gL=dot(g,vec3(.33));diffuseColor.rgb*=g*vColor;`)
        .replace('#include <normal_fragment_maps>', `{float k=${bump}/(1.+vFogDepth*.05);vec2 dH=vec2(dFdx(gL),dFdy(gL))*k;vec3 p1=dFdx(-vViewPosition),p2=dFdy(-vViewPosition),r1=cross(p2,normal),r2=cross(normal,p1);float dt=dot(p1,r1);normal=normalize(abs(dt)*normal-sign(dt)*(dH.x*r1+dH.y*r2));}`);
    };
    return m;
  }

  /* terrain: one polar mesh, fine near the pad and coarse at the horizon */
  const kam = new THREE.Group(), ter = S.SITES.kamand.terrain; scene.add(kam);
  function buildGround(group, ter, paint, mat) {
    const A = 400, R = 330, pos = [], uv = [], col = [], mix = [], w = [1, 0, 0], idx = [], c = new THREE.Color();
    for (let i = 0; i <= R; i++) { const r = 55 * (Math.exp(i / R * Math.log(3600 / 55 + 1)) - 1); for (let j = 0; j <= A; j++) {
      const a = j / A * 2 * Math.PI, x = Math.cos(a) * r, y = Math.sin(a) * r, h = ter(x, y), e = Math.max(0.6, r * 0.01), sl = Math.hypot(ter(x + e, y) - h, ter(x, y + e) - h) / e;
      const p = V(x, y, h); pos.push(p.x, p.y, p.z); uv.push(p.x / 5.5, p.z / 5.5);
      paint(c, x, y, h, sl, w); col.push(c.r, c.g, c.b); mix.push(w[0], w[1], w[2]);
      if (i < R && j < A) { const q = i * (A + 1) + j; idx.push(q, q + A + 1, q + 1, q + 1, q + A + 1, q + A + 2); } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('blend', new THREE.Float32BufferAttribute(mix, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat || new THREE.MeshStandardMaterial({ vertexColors: true, map, normalMap: nrm, normalScale: new THREE.Vector2(0.9, 0.9), roughness: 1 })); m.receiveShadow = true; group.add(m); return m;
  }
  /* materials */
  const M = (color, roughness = 0.6, metalness = 0, extra) => new THREE.MeshStandardMaterial(Object.assign({ color, roughness, metalness }, extra));
  const carbon = M('#17181b', 0.45, 0.3), silver = M('#c9ccd0', 0.35, 0.85), foil = M('#d79a3a', 0.32, 0.9, { flatShading: true }), white = M('#e8e4dc', 0.7), dark = M('#24272c', 0.5, 0.2), glass = M('#05070a', 0.08, 0.6), red = M('#b8322a', 0.5);
  const cells = tex(128, (c, n) => { c.fillStyle = '#16264f'; c.fillRect(0, 0, n, n); c.strokeStyle = '#8fa3c8'; c.lineWidth = 2; for (let i = 0; i <= 4; i++) { c.beginPath(); c.moveTo(i * n / 4, 0); c.lineTo(i * n / 4, n); c.moveTo(0, i * n / 4); c.lineTo(n, i * n / 4); c.stroke(); } }); cells.colorSpace = THREE.SRGBColorSpace;
  const solar = new THREE.MeshStandardMaterial({ map: cells, roughness: 0.25, metalness: 0.4 });
  const add = (g, geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.copy(V(x, y, z)); m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };
  function rod(g, a, b, r, mat, r2) { const p = V(...a), q = V(...b), l = p.distanceTo(q), m = new THREE.Mesh(new THREE.CylinderGeometry(r2 || r, r, l, 12), mat); m.position.copy(p).add(q).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), q.clone().sub(p).normalize()); m.castShadow = true; g.add(m); return m; }
  const box = (x, y, z) => new THREE.BoxGeometry(y, z, x);

  /* landing pad */
    { const c2 = tex(512, (c, n) => { const h = n / 2, ring = (r, w, col) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.arc(h, h, r, 0, 7); c.stroke(); }; c.fillStyle = '#d9571c'; c.beginPath(); c.arc(h, h, h, 0, 7); c.fill(); ring(h * 0.95, 14, '#2b2d31'); ring(h * 0.72, 12, '#f2efe8'); c.strokeStyle = '#f2efe8'; c.lineWidth = 26; c.beginPath(); c.moveTo(h * 0.72, h * 0.62); c.lineTo(h * 0.72, h * 1.38); c.moveTo(h * 1.28, h * 0.62); c.lineTo(h * 1.28, h * 1.38); c.moveTo(h * 0.72, h); c.lineTo(h * 1.28, h); c.stroke(); for (let i = 0; i < 5000; i++) { c.fillStyle = `rgba(${rnd(i) < 0.5 ? '60,40,20' : '255,240,220'},.07)`; c.fillRect(rnd(i + 1e4) * n, rnd(i + 2e4) * n, 3, 3); } }); c2.colorSpace = THREE.SRGBColorSpace;
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.63, 0.012, 64), [M('#26282c', 0.9), new THREE.MeshStandardMaterial({ map: c2, roughness: 0.75, normalMap: nrm, normalScale: new THREE.Vector2(0.15, 0.15) }), M('#26282c', 0.9)]); m.position.y = 0.004; m.rotation.y = 0.3; m.receiveShadow = true; m.castShadow = true; kam.add(m); }

  /* IIT Mandi, Kamand: pine valley, river, campus blocks */
  function merge(parts) { // [geometry, colour, matrix] -> one geometry with vertex colours
    const pos = [], nor = [], col = [], c = new THREE.Color(); for (const [g0, color, m] of parts) { const g = g0.index ? g0.toNonIndexed() : g0; if (m) g.applyMatrix4(m); g.computeVertexNormals(); c.set(color); const P = g.attributes.position, Q = g.attributes.normal; for (let i = 0; i < P.count; i++) { pos.push(P.getX(i), P.getY(i), P.getZ(i)); nor.push(Q.getX(i), Q.getY(i), Q.getZ(i)); col.push(c.r, c.g, c.b); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g; }
  const at = (x, y, z, sx = 1, sy = sx, sz = sx, ry = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(sx, sy, sz));
  function treeShape(pine, v) { // unit height and unit canopy radius
    const parts = [[new THREE.CylinderGeometry(0.035, 0.1, 1, 7), pine ? '#6b4a35' : '#4d3a2c', at(0, 0.5, 0)]], G = pine ? ['#4f6b2f', '#5d7a37', '#456029'] : ['#2f4d33', '#395a3a', '#28442d'];
    if (pine) for (let i = 0; i < 11; i++) { const u = 0.52 + i * 0.043, a = i * 2.4 + v, k = (1 - (u - 0.5) * 1.75) * 0.62; parts.push([new THREE.IcosahedronGeometry(1, 1), G[i % 3], at(Math.cos(a) * k, u, Math.sin(a) * k, 0.5 - i * 0.021, 0.052, 0.5 - i * 0.021, a)]); }
    else for (let i = 0; i < 8; i++) { const u = i / 8; parts.push([new THREE.ConeGeometry(1 - u * 0.86, 0.2, 9, 1, true), G[i % 3], at(0, 0.2 + u * 0.82, 0, 1, 1, 1, i * 0.7 + v)]); }
    return merge(parts);
  }
  /* photo trees: the sheet holds three trees in equal cells. Upright cards give the silhouette, tilted crown cards fill the view from above. */
  const CELLS = [{ a: 0.5, crown: 0.6 }, { a: 0.5, crown: 0.62 }, { a: 0.5, crown: 0.42 }];
  function treeCards(cell, near) {
    const pos = [], nor = [], uv = [], col = [], cq = [], idx = [], w = CELLS[cell].a, u0 = cell / 3, q = (P, U, shade, tilted) => { const b = pos.length / 3; P.forEach((p, i) => { pos.push(...p); const n = new THREE.Vector3(p[0] * 1.3, 0.3 + Math.max(0, p[1] - 0.2) * 0.75, p[2] * 1.3).normalize(); nor.push(n.x, n.y, n.z); uv.push(u0 + U[i][0] / 3, U[i][1]); cq.push(tilted ? (i === 1 || i === 2 ? 1 : -1) : 0, tilted ? (i > 1 ? 1 : -1) : 0); const s = shade * (0.7 + 0.3 * Math.min(1, Math.max(0, (p[1] - 0.1) / 0.8))); col.push(s, s, s); }); idx.push(b, b + 1, b + 2, b, b + 2, b + 3); };
    const N = near ? 4 : 2; for (let k = 0; k < N; k++) { const a = k * Math.PI / N + 0.3, x = Math.cos(a) * w / 2, z = Math.sin(a) * w / 2, f = k % 2; q([[-x, 0, -z], [x, 0, z], [x, 1, z], [-x, 1, -z]], f ? [[0.99, 0.004], [0.01, 0.004], [0.01, 0.998], [0.99, 0.998]] : [[0.01, 0.004], [0.99, 0.004], [0.99, 0.998], [0.01, 0.998]], 1); }
    if (near) for (let k = 0; k < 6; k++) { const t = k / 5, y = CELLS[cell].crown + t * (0.9 - CELLS[cell].crown), rr = w * (cell === 2 ? 0.36 * (1 - t * 0.85) : 0.42 * (1 - 0.5 * t)), a = k * 1.9, tilt = 0.35, c = Math.cos(a), n = Math.sin(a), P = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [(i * c - j * n) * rr, y + (i * 0.6 + j * 0.4) * rr * tilt * (k % 2 ? 1 : -1), (i * n + j * c) * rr]); q(P, [[0.12, 0.62], [0.88, 0.62], [0.88, 0.97], [0.12, 0.97]], 0.92, true); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('cq', new THREE.Float32BufferAttribute(cq, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); return g;
  }
  const wind = { t: { value: 0 }, u: { value: new THREE.Vector3(1, 0, 0) }, d: { value: new THREE.Vector2() }, p: { value: new THREE.Vector4(0, 99, 0, 0) } }, CUT = `{vec3 fn=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));if(abs(dot(fn,normalize(vViewPosition)))<.16+.12*fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5))discard;vec2 ts=vMapUv*vec2(textureSize(map,0));float lod=.5*log2(max(dot(dFdx(ts),dFdx(ts)),dot(dFdy(ts),dFdy(ts)))),mip=max(0.,lod),mag=clamp(-lod*.6,0.,1.)*step(diffuseColor.r,diffuseColor.g*1.02);if(mag>0.){float ndl=.6*nz(vec2(ts.x*1.5+ts.y*.35,ts.y*.22))+.4*nz(vec2(ts.x*3.1-ts.y*.7,ts.y*.4)+9.);diffuseColor.a+=(ndl-.62)*1.7*mag;diffuseColor.rgb*=1.+(ndl-.5)*1.1*mag;}diffuseColor.a*=1.-smoothstep(.62,.98,length(vCq));diffuseColor.a*=1.+mip*.16;if(diffuseColor.a<.5)discard;diffuseColor.a=1.;}`;
  // Trees lean with the wind's pressure (speed squared) and rock at their own slow natural rate, about 0.3 Hz for a 15 m pine;
  // a 3 m/s breeze moves the tip a few centimetres, 10 m/s about half a metre. Gusts travel downwind across the forest.
  const SWAY = { tree: `{vec3 o=instanceMatrix[3].xyz;float H=length(instanceMatrix[1].xyz),y=max(position.y,0.);vec2 q=o.xz-wD;float g=.5+.27*sin(q.x*.085+q.y*.05)+.23*sin(q.x*.037-q.y*.066+1.7),U=wU.z,push=min(.00042*U*U*(.35+1.1*g),.055),w=28.3/H,ph=o.x*1.7+o.z*2.3;
      vec2 dd=wU.xy*(push*(1.+(.2+.3*g)*sin(wT*w+ph)))+vec2(-wU.y,wU.x)*push*.3*sin(wT*w*.83+ph*1.3);vec3 ow=vec3(dd.x,-.5*dot(dd,dd),dd.y)*pow(y,1.7);transformed+=transpose(mat3(instanceMatrix))*ow/H;}`,
    grass: `{vec3 o=instanceMatrix[3].xyz;float H=length(instanceMatrix[1].xyz),y=max(position.y,0.);vec2 q=o.xz-wD,rr=o.xz-wP.xz;float g=.5+.3*sin(q.x*.9+q.y*.5)+.2*sin(q.x*.37-q.y*.66),ph=o.x*7.+o.z*11.,l=min(.05*wU.z*(.4+g),.7),d=length(rr)+.01,s=wP.w*exp(-d*d/5.)*(1.+.25*sin(wT*19.+ph));vec2 dd=wU.xy*l*(1.+.18*sin(wT*4.2+ph))+rr/d*min(s,1.1);vec3 ow=vec3(dd.x,-.45*dot(dd,dd),dd.y)*y*y;transformed+=transpose(mat3(instanceMatrix))*ow/H;}` };
  const sway = (s, k) => { Object.assign(s.uniforms, { wT: wind.t, wU: wind.u, wD: wind.d, wP: wind.p }); s.vertexShader = 'uniform float wT;uniform vec3 wU;uniform vec2 wD;uniform vec4 wP;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + SWAY[k]); };
  function leafMaterial() {
    const m = new THREE.MeshStandardMaterial({ map: tx.trees, vertexColors: true, side: THREE.DoubleSide, roughness: 0.9, alphaTest: 0.42 });
    m.onBeforeCompile = s => { sway(s, 'tree'); s.vertexShader = 'attribute vec2 cq;varying vec2 vCq;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvCq=cq;'); s.fragmentShader = 'varying vec2 vCq;float nz(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);vec4 k=fract(sin(vec4(dot(i,vec2(12.9,78.2)),dot(i+vec2(1,0),vec2(12.9,78.2)),dot(i+vec2(0,1),vec2(12.9,78.2)),dot(i+1.,vec2(12.9,78.2))))*43758.5);return mix(mix(k.x,k.y,f.x),mix(k.z,k.w,f.x),f.y);}\n' + s.fragmentShader.replace('#include <map_fragment>', 'diffuseColor*=texture2D(map,vMapUv,-1.1);').replace('#include <alphatest_fragment>', CUT).replace('#include <normal_fragment_begin>', 'float faceDirection=1.;vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n#if NUM_DIR_LIGHTS>0\n{float bk=pow(max(dot(normalize(-vViewPosition),directionalLights[0].direction),0.),3.);reflectedLight.directDiffuse+=diffuseColor.rgb*vec3(1.1,1.15,.5)*directionalLights[0].color*bk*.09;}\n#endif'); }; return m;
  }
  let campus = null; const marks = makeMarks(THREE, { root: scene, still: matchMedia('(prefers-reduced-motion:reduce)').matches });
  const buildCampus = () => { campus = makeCampus3D(THREE, S, { root: kam, V, rnd, tex, nrm, puff, land, flat, treeCards, leafMaterial, treeShape, sway, wind, tx, photo }); campus.signs.place(sceeKey); };
  const shadowHalf = 72; Object.assign(sun.shadow.camera, { left: -72, right: 72, top: 72, bottom: -72 }); sun.shadow.camera.updateProjectionMatrix(); scene.environment = ENV; th = -0.3; ph = 0.19;

  /* aircraft */
  function blade(R, c0, c1, tw0, tw1) { // tapered, twisted two-sided blade along +x
    const n = 16, pos = [], idx = []; for (let i = 0; i <= n; i++) { const t = i / n, r = R * (0.06 + 0.94 * t), c = (t < 0.35 ? c0 * (0.45 + 0.55 * t / 0.35) : c0 + (c1 - c0) * (t - 0.35) / 0.65) * (t > 0.97 ? 0.6 : 1), a = (tw0 + (tw1 - tw0) * t) * D; for (const [q, h] of [[-0.35, 0], [0, 0.07], [0.65, 0]]) pos.push(r, Math.sin(a) * -q * c + h * c, q * c); if (i < n) for (let k = 0; k < 2; k++) { const b = i * 3 + k; idx.push(b, b + 1, b + 3, b + 1, b + 4, b + 3); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
  }
  const rbox = (x, y, z, r) => { const w = y / 2, h = x / 2, q = Math.min(r, w * 0.95, h * 0.95), b = Math.min(0.0022, z * 0.3), a = new THREE.Shape(); a.moveTo(-w + q, -h); a.lineTo(w - q, -h); a.quadraticCurveTo(w, -h, w, -h + q); a.lineTo(w, h - q); a.quadraticCurveTo(w, h, w - q, h); a.lineTo(-w + q, h); a.quadraticCurveTo(-w, h, -w, h - q); a.lineTo(-w, -h + q); a.quadraticCurveTo(-w, -h, -w + q, -h); const g = new THREE.ExtrudeGeometry(a, { depth: z - 2 * b, bevelThickness: b, bevelSize: b * 0.8, bevelOffset: -b * 0.8, bevelSegments: 3, curveSegments: 8 }); g.translate(0, 0, -(z - 2 * b) / 2); g.rotateX(-Math.PI / 2); return g; };
  const armShape = (() => { const a = new THREE.Shape(); a.moveTo(0.05, -0.019); a.lineTo(0.205, -0.0125); a.absarc(0.225, 0, 0.0185, -2.2, 2.2); a.lineTo(0.05, 0.019); for (let i = 0; i < 6; i++) { const x = 0.068 + i * 0.0225, w = 0.0135 - i * 0.0009, up = i % 2 ? 1 : -1, h = new THREE.Path(); h.moveTo(x, -w * up); h.lineTo(x + 0.034, -w * up * 0.95); h.lineTo(x + 0.017, w * up * 0.72); a.holes.push(h); } return new THREE.ExtrudeGeometry(a, { depth: 0.011, bevelThickness: 0.0012, bevelSize: 0.001, bevelSegments: 2, curveSegments: 16 }); })();
  const label = tex(256, (c, n) => { c.fillStyle = '#1b1d22'; c.fillRect(0, 0, n, n); c.fillStyle = '#e7c21c'; c.fillRect(0, n * 0.36, n, n * 0.3); c.fillStyle = '#15171b'; c.font = '700 46px sans-serif'; c.textAlign = 'center'; c.fillText('5000 mAh  3S', n / 2, n * 0.565); }); label.colorSpace = THREE.SRGBColorSpace; label.repeat.set(9, 9); label.offset.set(0.5, 0.5);
  const batt = M('#22252b', 0.45), strap = M('#0f1012', 0.95), wireR = M('#b4201c', 0.5), tube = M('#e2601a', 0.42);
  let craft = null; const canopy = new THREE.Group(); canopy.visible = false; scene.add(canopy);
  { const g = new THREE.SphereGeometry(1, 32, 8, 0, Math.PI * 2, 0, 1.25), n = g.attributes.position.count, col = []; for (let i = 0; i < n; i++) { const c = new THREE.Color(Math.floor((i % 33) / 4) % 2 ? '#f6f1e6' : '#ee6a1f'); col.push(c.r, c.g, c.b); } g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.8 })); m.position.y = 0.75; m.castShadow = true; const pts = []; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; pts.push(new THREE.Vector3(0, -1.1, 0), new THREE.Vector3(Math.cos(a) * 0.95, 1.06, Math.sin(a) * 0.95)); } canopy.add(m, new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: '#efe8da' }))); }
  const spin = tex(256, (c, n) => { const h = n / 2, im = c.createImageData(n, n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const a = Math.atan2(y - h, x - h), r = Math.hypot(x - h, y - h) / h, k = 0.45 + 0.55 * Math.pow(Math.abs(Math.cos(a)), 6), i = (y * n + x) * 4; im.data[i] = im.data[i + 1] = im.data[i + 2] = 255; im.data[i + 3] = 255 * k * (0.5 + 0.5 * r); } c.putImageData(im, 0, 0); });
  /* The drone, built so that each part can break by itself. Three groups matter: arms[i] (arm, motor, propeller; bends at its root), legs[0 left, 1 right] and cam.
     userData.node names the heat node a mesh shows when the heat view is on. */
  const crackTex = seed => tex(128, (c, n) => { c.clearRect(0, 0, n, n); let k = seed; const r = () => (k = (k * 16807) % 2147483647) / 2147483647; c.lineCap = 'round'; for (let j = 0; j < 4; j++) { let x = n * (0.25 + 0.5 * r()), y = 0; c.strokeStyle = 'rgba(6,6,8,.95)'; c.lineWidth = j ? 2.5 : 6; c.beginPath(); c.moveTo(x, y); while (y < n) { x += (r() - 0.5) * n * 0.22; y += n * (0.06 + r() * 0.09); c.lineTo(x, y); } c.stroke(); } }), scratchTex = tex(256, (c, n) => { c.clearRect(0, 0, n, n); let k = 77; const r = () => (k = (k * 16807) % 2147483647) / 2147483647; for (let j = 0; j < 46; j++) { const x = r() * n, y = r() * n, a = r() * 6.3, L = n * (0.05 + 0.22 * r()); c.strokeStyle = `rgba(${200 + 40 * r() | 0},${200 + 40 * r() | 0},205,${0.25 + 0.6 * r()})`; c.lineWidth = 0.6 + 1.6 * r(); c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L); c.stroke(); } });
  // a blade cut short with a ragged end. keep: how much of its length is left
  function cutBlade(R, keep) { const g = blade(R, 0.027, 0.012, 24, 8), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const row = i % 3, end = R * keep * [1, 0.93, 1.05][row]; if (p.getX(i) > end) p.setX(i, end); } p.needsUpdate = true; g.computeVertexNormals(); return g; }
  function setAircraft(id) {
    if (craft) scene.remove(craft.g); const f = S.AIRFRAMES[id], g = new THREE.Group(), rotors = [], arms = [], decals = [], legs = [new THREE.Group(), new THREE.Group()], camG = new THREE.Group(), node = (m, n) => { m.userData.node = n; return m; }, decal = (to, w, h, x, y, z, map, kind, yaw = 0) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map, transparent: true, opacity: 0, roughness: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })); m.rotation.set(-Math.PI / 2, 0, yaw); m.position.copy(V(x, y, z)); m.visible = false; m.userData.flat = true; to.add(m); decals.push({ m, kind }); return m; }; let lid = null, lens = null;
      const plate = (z, a, b) => node(add(g, rbox(a, b, 0.0025, 0.018), carbon, 0, 0, z), 'PDB'); plate(0.02, 0.15, 0.1); plate(-0.02, 0.165, 0.115); for (const x of [-0.055, 0.055]) for (const y of [-0.036, 0.036]) rod(g, [x, y, -0.02], [x, y, 0.02], 0.0032, silver);
      node(add(g, rbox(0.138, 0.044, 0.034, 0.005), batt, -0.004, 0, -0.041), 'PACK'); for (const x of [-0.04, 0.03]) add(g, rbox(0.018, 0.049, 0.039, 0.006), strap, x, 0, -0.041);
      node(add(g, rbox(0.085, 0.044, 0.016, 0.004), white, 0.002, 0, 0.034), 'FC'); node(add(g, rbox(0.05, 0.026, 0.002, 0.003), dark, 0.002, 0, 0.043), 'REG'); node(add(g, rbox(0.05, 0.026, 0.01, 0.002), dark, -0.045, 0.036, 0.028), 'BEC');
      const mast = new THREE.Group(); mast.position.copy(V(-0.068, 0, 0.02)); g.add(mast); rod(mast, [0, 0, 0], [0, 0, 0.105], 0.003, carbon); node(add(mast, new THREE.CylinderGeometry(0.027, 0.029, 0.012, 40), dark, 0, 0, 0.11), 'GPS'); node(add(mast, new THREE.SphereGeometry(0.026, 32, 10, 0, 6.3, 0, 0.9), dark, 0, 0, 0.101), 'GPS'); rod(g, [-0.075, 0.035, 0.025], [-0.12, 0.05, 0.13], 0.0022, dark);
      for (const [y, c] of [[0.007, wireR], [-0.007, dark]]) { const cv = new THREE.CatmullRomCurve3([V(-0.07, y, -0.035), V(-0.105, y, -0.03), V(-0.1, y * 0.6, 0.0), V(-0.06, y * 0.5, 0.012)]), t = node(new THREE.Mesh(new THREE.TubeGeometry(cv, 20, 0.0022, 7), c), 'WIRE'); t.castShadow = true; g.add(t); }
      for (const [k, q] of legs.entries()) { q.position.copy(V(0, (k ? -1 : 1) * 0.045, -0.02)); g.add(q); }
      if (id === 'home') { add(g, new THREE.CylinderGeometry(0.036, 0.036, 0.1, 40), tube, 0.028, 0, 0.095); lid = add(g, new THREE.CylinderGeometry(0.0375, 0.0375, 0.012, 40), white, 0.028, 0, 0.15); add(g, new THREE.CylinderGeometry(0.0375, 0.0375, 0.006, 40), dark, 0.028, 0, 0.05); add(g, rbox(0.022, 0.012, 0.022, 0.002), dark, 0.028, 0.044, 0.135);
        camG.position.copy(V(0.08, 0, -0.018)); g.add(camG); node(add(camG, rbox(0.03, 0.036, 0.03, 0.006), dark, 0.015, 0, 0), 'CAM'); lens = node(add(camG, new THREE.CylinderGeometry(0.01, 0.011, 0.014, 28), glass, 0.035, 0, 0), 'CAM'); lens.rotation.x = Math.PI / 2;
        legs.forEach((q, k) => { const y = (k ? -1 : 1), o = [0, -y * 0.045, 0.02]; const at = (x, yy, z) => [x + o[0], yy + o[1], z + o[2]]; rod(q, at(0.17, y * f.legR, -f.legH + 0.008), at(-0.17, y * f.legR, -f.legH + 0.008), 0.0055, carbon); for (const x of [-0.17, 0.17]) add(q, new THREE.SphereGeometry(0.0085, 14, 10), dark, ...at(x, y * f.legR, -f.legH + 0.008)); }); }
    f.motors.forEach((m, i) => {
      const am = i % 3 === 0 ? red : i === 2 ? red : white, up = 0.01, L = Math.hypot(m.x, m.y), rx = m.x / L, ry = m.y / L, root = V(rx * 0.06, ry * 0.06, 0), A = new THREE.Group(), a = new THREE.Group(), stub = new THREE.Group(); A.position.copy(root); a.position.copy(root).negate(); A.add(a); g.add(A); stub.visible = false; g.add(stub);
      { const q = new THREE.Mesh(armShape, am), yaw = Math.atan2(m.y, m.x); q.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(Math.cos(yaw), Math.sin(yaw), 0), V(-Math.sin(yaw), Math.cos(yaw), 0), new THREE.Vector3(0, 1, 0))); q.position.copy(V(0, 0, -0.008)); q.castShadow = q.receiveShadow = true; a.add(q);
        const e = node(add(a, rbox(0.052, 0.024, 0.009, 0.003), dark, m.x * 0.55, m.y * 0.55, -0.014), 'ESC' + (i + 1)); e.rotation.y = yaw; for (const k of [-1, 0, 1]) { const n = [-Math.sin(yaw) * k * 0.004, Math.cos(yaw) * k * 0.004]; rod(a, [m.x * 0.66 + n[0], m.y * 0.66 + n[1], -0.012], [m.x * 0.95 + n[0], m.y * 0.95 + n[1], 0.006], 0.0013, k ? dark : wireR); } add(a, new THREE.CylinderGeometry(0.0145, 0.0145, 0.005, 28), dark, m.x, m.y, 0.0068);
        // the crack across the arm, and what is left when it tears off: a ragged stump with loose wires
        decal(a, 0.05, 0.034, rx * 0.105, ry * 0.105, 0.0056, crackTex(11 + i * 97), 'crack' + i, yaw + Math.PI); add(stub, rbox(0.05, 0.036, 0.011, 0.004), am, rx * 0.075, ry * 0.075, -0.002).rotation.y = yaw; [-1, 0, 1].forEach(k => { const cv = new THREE.CatmullRomCurve3([V(rx * 0.09 - ry * k * 0.006, ry * 0.09 + rx * k * 0.006, -0.008), V(rx * 0.125 - ry * k * 0.014, ry * 0.125 + rx * k * 0.014, -0.02), V(rx * 0.14 - ry * k * 0.02, ry * 0.14 + rx * k * 0.02, -0.05 - k * 0.008)]); stub.add(new THREE.Mesh(new THREE.TubeGeometry(cv, 12, 0.0015, 6), k ? dark : wireR)); }); }
      const can = node(add(a, new THREE.CylinderGeometry(0.014, 0.014, 0.026, 20), silver, m.x, m.y, up + 0.01), 'MH' + (i + 1));
      const sx = Math.sign(m.x), sy = Math.sign(m.y), leg = id === 'home' ? legs[sy > 0 ? 0 : 1] : a, off = id === 'home' ? [0, -(sy > 0 ? 1 : -1) * 0.045, 0.02] : [0, 0, 0], mv = q => q.map((v, k) => v + off[k]); rod(leg, mv(id === 'home' ? [sx * 0.06, sy * 0.045, -0.02] : [m.x * 0.85, m.y * 0.85, 0]), mv([sx * f.legR, sy * f.legR, -f.legH + 0.01]), 0.007, am, 0.005); add(leg, new THREE.SphereGeometry(0.009, 14, 10), dark, ...mv([sx * f.legR, sy * f.legR, -f.legH + 0.008]));
      const h = new THREE.Group(); h.position.copy(V(m.x, m.y, up + 0.03)); const bm = new THREE.MeshStandardMaterial({ color: '#2b2d31', roughness: 0.4, side: THREE.DoubleSide, transparent: true }), whole = blade(f.R, 0.027, 0.012, 24, 8), bl = []; for (let k = 0; k < 2; k++) { const b = new THREE.Mesh(whole, bm); bl.push(b); b.rotation.y = k * Math.PI; b.scale.z = m.s < 0 ? 1 : -1; b.castShadow = true; h.add(b); }
      const disc = new THREE.Mesh(new THREE.RingGeometry(f.R * 0.08, f.R, 48), new THREE.MeshBasicMaterial({ color: '#1c1a19', map: spin, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })); disc.rotation.x = -Math.PI / 2; h.add(disc);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.007, 0.014, 14), silver); h.add(cap); a.add(h); rotors.push({ h, disc, bm, bl, whole, can, s: m.s, cut: '' }); arms.push({ A, a, stub, rx, ry });
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.006, 8, 6), new THREE.MeshBasicMaterial({ color: m.x > 0 ? '#eaf6ff' : '#ff3b2e' })); led.position.copy(V(m.x * 0.9, m.y * 0.9, -0.012)); a.add(led);
    });
    decal(g, 0.13, 0.085, 0, 0, 0.0216, crackTex(5), 'plates'); decal(g, 0.15, 0.1, 0, 0, 0.0219, scratchTex, 'scratch'); if (id === 'home') decal(g, 0.082, 0.04, 0.002, 0, 0.0425, scratchTex, 'scratch');
    // its own copies of the shared materials, so dust on the drone does not dust the campus
    const own = new Map(); g.traverse(m => { if (!m.isMesh || m.userData.flat || m.material.isMeshBasicMaterial || rotors.some(r => r.bm === m.material)) return; if (!own.has(m.material)) { const c = m.material.clone(); c.userData = { base: c.color.clone(), rough: c.roughness }; own.set(m.material, c); } m.material = own.get(m.material); m.userData.own = m.material; });
    scene.add(g); craft = { g, rotors, f, arms, legs, camG, mast, decals, lid, lens, own: [...own.values()], heat: new Map() }; dist = 2.6; lookKey = ''; if (lastLook) wear(lastLook); if (heatNow) heat(heatNow);
  }
  /* what the record says is wrong, made visible. L: { props: [{ chip, broken, bend }], arms: [{ crack, up, twist, gone }], gear: [{ bent, broken }], plates, cam: { tilt, lens }, mast, dust, scratch, chuteUsed, debris, vib } */
  let lastLook = null, lookKey = '', heatNow = null, junk = new THREE.Group(), junkN = -1; scene.add(junk); const DUST = new THREE.Color('#a58c66'), junkMat = new THREE.MeshStandardMaterial({ color: '#2b2d31', roughness: 0.6, side: THREE.DoubleSide }), junkArm = new THREE.MeshStandardMaterial({ color: '#c8352b', roughness: 0.6 });
  function wear(L) {
    lastLook = L; const key = JSON.stringify([L.props, L.arms, L.gear, L.plates, L.cam, L.mast, Math.round(L.dust * 40), Math.round(L.scratch * 30), L.chuteUsed]); if (key !== lookKey && craft) {
      lookKey = key; craft.rotors.forEach((r, i) => { const p = L.props[i], c = p.broken ? 'x' : p.chip > 0.02 ? p.chip.toFixed(2) : '', set = (b, geo) => { if (b.geometry !== r.whole && b.geometry !== geo) b.geometry.dispose(); b.geometry = geo; }; if (c !== r.cut) { r.cut = c; const R = craft.f.R; set(r.bl[0], !c ? r.whole : cutBlade(R, p.broken ? 0.3 : Math.max(0.35, Math.cbrt(Math.max(0.04, 1 - 1.8 * p.chip))))); set(r.bl[1], !c ? r.whole : cutBlade(R, p.broken ? 0.2 : 1 - 0.12 * p.chip)); } r.bl.forEach((b, k) => { b.rotation.z = (k ? 0.4 : 1) * -0.5 * (p.bend || 0); }); r.gone = p.broken; });
      craft.arms.forEach((a, i) => { const q = L.arms[i]; a.A.visible = !q.gone; a.stub.visible = !!q.gone; const x = V(a.ry, -a.rx, 0), y = V(a.rx, a.ry, 0); a.A.quaternion.setFromAxisAngle(x, q.up || 0).multiply(new THREE.Quaternion().setFromAxisAngle(y, q.twist || 0)); });
      craft.legs.forEach((q, k) => { const w = L.gear[k]; q.visible = !w.broken; q.rotation.set(0, 0, (k ? 1 : -1) * 0.75 * (w.bent || 0)); }); craft.camG.rotation.x = (L.cam.tilt || 0) * D; craft.mast.rotation.z = (L.mast || 0) * 0.9; if (craft.lid) craft.lid.visible = !L.chuteUsed;
      for (const d of craft.decals) { const v = d.kind === 'plates' ? L.plates : d.kind === 'scratch' ? L.scratch : L.arms[+d.kind.slice(5)].crack; d.m.visible = v > 0.02; d.m.material.opacity = Math.min(1, 0.25 + v); } for (const m of craft.own) { m.color.copy(m.userData.base).lerp(DUST, Math.min(0.75, L.dust * 0.8)); m.roughness = m.userData.rough + (0.95 - m.userData.rough) * Math.min(1, L.dust * 1.2); }
    }
    if (L.debris.length !== junkN) { junkN = L.debris.length; junk.clear(); for (const d of L.debris) { const x = d.p[0], y = d.p[1], roof = S.Campus.roofOver(x, y, 0), gz = ter(x, y), z = roof > gz + 1 && d.z && d.z > roof - 1 ? roof : gz, m = new THREE.Mesh(d.kind === 'blade' ? rbox(d.len || 0.08, 0.02, 0.003, 0.002) : d.kind === 'skid' ? new THREE.CylinderGeometry(0.0055, 0.0055, 0.3, 10) : armShape, d.kind === 'arm' ? junkArm : junkMat); m.position.copy(V(x, y, z + 0.012)); if (d.kind === 'blade') m.rotation.y = d.yaw || 0; else if (d.kind === 'skid') m.rotation.set(Math.PI / 2, 0, d.yaw || 0); else m.rotation.set(-Math.PI / 2, 0, d.yaw || 0); m.castShadow = true; junk.add(m); } }
  }
  // the heat view: every part in the colour of its temperature, everything else grey. t: { node: colour } or null for the normal view
  const heatGrey = new THREE.MeshStandardMaterial({ color: '#5b6067', roughness: 0.9 });
  function heat(t) { heatNow = t; if (!craft) return; craft.g.traverse(m => { if (!m.userData.own) return; if (!t) { m.material = m.userData.own; return; } const n = m.userData.node; if (!n || !t[n]) { m.material = heatGrey; return; } let q = craft.heat.get(n); if (!q) craft.heat.set(n, q = new THREE.MeshStandardMaterial({ roughness: 0.7, emissiveIntensity: 0.55 })); q.color.set(t[n]); q.emissive.set(t[n]); m.material = q; }); }

  /* damage you can see: blades that fly off, and smoke from a stopped motor or a wreck */
  const bits = Array.from({ length: 10 }, () => { const m = new THREE.Mesh(rbox(0.1, 0.02, 0.003, 0.002), new THREE.MeshStandardMaterial({ color: '#2b2d31', roughness: 0.5 })); m.visible = false; m.castShadow = true; scene.add(m); return { m, life: 0, v: new THREE.Vector3(), w: new THREE.Vector3() }; }), smoke = Array.from({ length: 46 }, () => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, color: '#4a4a4c', transparent: true, opacity: 0, depthWrite: false })); m.visible = false; m.userData.flat = true; scene.add(m); return { m, life: 0, v: new THREE.Vector3() }; }), hpWas = [1, 1, 1, 1], stopT = [0, 0, 0, 0]; let bi = 0, si = 0, fume = 0;
  const hub = (s, i) => { const a = S.rot(s.q, [craft.f.motors[i].x, craft.f.motors[i].y, 0.05]); return V(s.p[0] + a[0], s.p[1] + a[1], s.p[2] + a[2]); };
  function wreck(s, dt) {
    for (let i = 0; i < 4; i++) { if (hpWas[i] > 0 && s.health[i] === 0) for (let k = 0; k < 2; k++) { const b = bits[bi++ % bits.length], a = Math.random() * 6.28, u = 3 + Math.random() * 5; b.m.position.copy(hub(s, i)); b.v.set(-s.v[1] + Math.cos(a) * u, s.v[2] + 1 + Math.random() * 3, -s.v[0] + Math.sin(a) * u); b.w.set(Math.random() * 20, Math.random() * 30, Math.random() * 20); b.life = 9; b.m.visible = true; } hpWas[i] = s.health[i]; stopT[i] = s.dead[i] ? stopT[i] + dt : 0; }
    for (const b of bits) { if (!b.m.visible) continue; b.life -= dt; if (b.life <= 0) { b.m.visible = false; continue; } const p = b.m.position, g0 = ter(-p.z, -p.x) + 0.01; if (p.y > g0) { b.v.y -= 9.8 * dt; b.v.multiplyScalar(1 - dt * 0.5); p.addScaledVector(b.v, dt); b.m.rotation.x += b.w.x * dt; b.m.rotation.y += b.w.y * dt; b.m.rotation.z += b.w.z * dt; } else { p.y = g0; b.m.rotation.x = b.m.rotation.z = 0; } }
    if ((fume += dt) > 0.07) { fume = 0; const from = []; for (let i = 0; i < 4; i++) if (stopT[i] > 0 && stopT[i] < 14) from.push(i); if (s.crashed && s.t < 1e9 && (crashT += 0.07) < 12) from.push(0); if (!s.crashed) crashT = 0; for (const i of from) { const q = smoke[si++ % smoke.length]; q.m.position.copy(hub(s, i)); q.v.set((Math.random() - 0.5) * 0.3 - s.windNow[1] * 0.5, 0.5 + Math.random() * 0.4, (Math.random() - 0.5) * 0.3 - s.windNow[0] * 0.5); q.life = 1; q.m.visible = true; } }
    for (const q of smoke) { if (!q.m.visible) continue; q.life -= dt / 2.2; if (q.life <= 0) { q.m.visible = false; continue; } q.m.position.addScaledVector(q.v, dt); q.m.scale.setScalar(0.12 + (1 - q.life) * 0.9); q.m.material.opacity = 0.42 * Math.min(1, q.life * 1.6); }
  }
  let crashT = 0;

  /* route, track, blown dust */
  const route = new THREE.Group(); scene.add(route);
  function setMission(ms) {
    route.clear(); const [fx, fy] = ms[0] && ms[0].from || [0, 0], fz = ter(fx, fy), pts = [V(fx, fy, fz + 0.1)]; let alt = 10; const lm = new THREE.LineDashedMaterial({ color: '#bfe4ff', dashSize: 0.8, gapSize: 0.6, transparent: true, opacity: 0.75 });
    ms.forEach(m => { if (m.cmd === 'TAKEOFF') { alt = m.alt + fz; pts.push(V(fx, fy, alt)); } if (m.cmd === 'WP') { const z = Math.max(m.alt, ter(m.x, m.y) + 3), p = V(m.x, m.y, z); pts.push(p); const r = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.018, 8, 64), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.75 })); r.position.copy(p); r.rotation.x = Math.PI / 2; route.add(r); const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([p, V(m.x, m.y, ter(m.x, m.y))]), new THREE.LineBasicMaterial({ color: '#bfe4ff', transparent: true, opacity: 0.4 })); route.add(l); } });
    const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lm); l.computeLineDistances(); route.add(l);
  }
  const TN = 4000, tg = new THREE.BufferGeometry(), ta = new THREE.BufferAttribute(new Float32Array(TN * 3), 3); tg.setAttribute('position', ta); tg.setDrawRange(0, 0);
  const track = new THREE.Line(tg, new THREE.LineBasicMaterial({ color: '#2f9be0' })); track.frustumCulled = false; scene.add(track); let tn = 0; const last = new THREE.Vector3(1e9, 0, 0);
  const clearTrack = () => { chase = true; tn = 0; tg.setDrawRange(0, 0); last.set(1e9, 0, 0); };
  function cloud(n, size, op) { const g = new THREE.BufferGeometry(), a = new THREE.BufferAttribute(new Float32Array(n * 3).fill(-999), 3); g.setAttribute('position', a); const m = new THREE.Points(g, new THREE.PointsMaterial({ map: puff, size, transparent: true, opacity: op, depthWrite: false, color: '#cdbfa2' })); m.frustumCulled = false; scene.add(m); return { a, m, n }; }
  const kick = cloud(260, 0.7, 0.16), kv = Array.from({ length: 260 }, () => ({ life: 0, v: new THREE.Vector3() }));

  /* camera */
  let mode = 'follow', ki = 0; const look = new THREE.Vector3(0, 0.5, 0), want = new THREE.Vector3();
  let chase = true; // the camera swings round behind the drone until you drag the view
  let drag = null, outside = false, moved = false; canvas.addEventListener('pointerdown', e => { if (outside) return; moved = false; drag = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => { if (!drag) return; if (!moved) { if (Math.hypot(e.clientX - drag[0], e.clientY - drag[1]) < 6) return; moved = true; chase = false; } /* a click is not a drag */ if (mode === 'scee') sceeT = Math.max(-1.1, Math.min(1.1, sceeT - (e.clientX - drag[0]) * 0.004)); else th -= (e.clientX - drag[0]) * 0.006; ph = Math.min(1.45, Math.max(-0.12, ph + (e.clientY - drag[1]) * 0.005)); drag = [e.clientX, e.clientY]; });
  for (const k of ['pointerup', 'pointercancel']) canvas.addEventListener(k, () => { drag = null; });
  canvas.addEventListener('wheel', e => { e.preventDefault(); if (outside) return; zoom(Math.exp(e.deltaY * 0.001)); }, { passive: false });
  const zoom = k => { if (mode === 'scee') { sceeZ = Math.min(2.2, Math.max(0.35, sceeZ * k)); return; } dist = Math.min(60, Math.max(0.8, dist * k)); };

  /* picture quality: 2 best, 1 balanced, 0 fast. Balanced drops to fast by itself on slow machines. */
  let quality = 1, comp = null, parts = {}, slow = 0;
  const GRADE = { uniforms: { tDiffuse: { value: null }, t: { value: 0 }, warm: { value: 0 } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec2 u;uniform sampler2D tDiffuse;uniform float t,warm;float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233))+t)*43758.5453);}
      void main(){vec3 c=texture2D(tDiffuse,u).rgb;float l=dot(c,vec3(.299,.587,.114));c=mix(vec3(l),c,1.06);c=mix(c,c*c*(3.-2.*c),.32);c*=mix(vec3(.985,1.,1.03),vec3(1.035,1.,.955),smoothstep(.1,.85,l));vec2 q=u-.5;c*=1.-dot(q,q)*.42;c+=(h(u*vec2(1920.,1080.))-.5)*.018;gl_FragColor=vec4(c,1.);}` };
  function pipeline() {
    if (comp) { comp.dispose(); comp = null; } W = 0; if (!fx || !quality) return;
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: quality > 1 && devicePixelRatio > 1.4 ? 2 : 4 /* a sharp screen needs less smoothing */ }); comp = new fx.EffectComposer(gl, rt); comp.addPass(new fx.RenderPass(scene, cam));
    if (quality > 1) { const a = new fx.GTAOPass(scene, cam, 4, 4); a.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.4, thickness: 1, scale: 1.1, samples: 8 }); a.blendIntensity = 0.85; const full = a.setSize; a.setSize = (x, y) => full.call(a, Math.ceil(x / 2), Math.ceil(y / 2)); // corner shading at half size: it is soft anyway, and this is most of its cost
      // cut-out leaves, soft shadows, grass, water and the sky would be drawn as solid sheets here, so leave them out
      const draw = a.render; a.render = function (...v) { const off = []; const hide = a._overrideVisibility, show = a._restoreVisibility; a._overrideVisibility = function () { hide.call(a); scene.traverse(q => { if (q.visible && q.userData.flat) { off.push(q); q.visible = false; } }); }; a._restoreVisibility = function () { show.call(a); off.forEach(q => { q.visible = true; }); off.length = 0; }; try { draw.apply(a, v); } finally { delete a._overrideVisibility; delete a._restoreVisibility; } }; comp.addPass(a); }
    comp.addPass(new fx.UnrealBloomPass(new THREE.Vector2(4, 4), 0.16, 0.7, 0.92)); comp.addPass(new fx.OutputPass()); parts.grade = new fx.ShaderPass(GRADE); comp.addPass(parts.grade);
  }
  function setQuality(q) { quality = q; slow = 0; turn = 0; const n = [1024, 2048, 3072][q]; if (sun.shadow.mapSize.x !== n) { sun.shadow.mapSize.set(n, n); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } } pipeline(); }

  let W = 0, H = 0, turn = 0, res = 1, tilt = -12.4; gl.info.autoReset = false; const chuteUp = new THREE.Vector3(0, 1, 0);
  // g (optional) comes from the open-world part: { cam: { p, look, fov }, focus: [x, y, z], w: weather, scene: what to draw }
  function render(s, dt, now, g) {
    const w = canvas.clientWidth, h = canvas.clientHeight; gl.info.reset(); if (w !== W || h !== H) { W = w; H = h; const pr = Math.min(devicePixelRatio || 1, [1, 1.5, 2][quality], Math.max(1, Math.sqrt(2.4e6 / (w * h)))) * res; /* at most 2.4 million pixels */ gl.setPixelRatio(pr); gl.setSize(w, h, false); if (comp) { comp.setPixelRatio(pr); comp.setSize(w, h); } cam.aspect = w / Math.max(1, h); cam.updateProjectionMatrix(); }
    gl.shadowMap.needsUpdate = turn++ % 3 === 0 || turn < 5; // shadows are redrawn every third frame
    // sun, sky and haze
    const a = (s.o.hour - 6) / 24 * 2 * Math.PI, el = Math.sin(a), sd = new THREE.Vector3(Math.cos(a) * 0.9, el, 0.42).normalize(), day = THREE.MathUtils.smoothstep(sd.y, -0.14, 0.22), low = 1 - THREE.MathUtils.smoothstep(sd.y, 0.06, 0.5);
    const w0 = g && g.w || { cover: 0.22, gloom: 0, haze: 0, mist: 0, rain: 0, wet: 0 }, dim = 1 - 0.9 * THREE.MathUtils.smoothstep(w0.cover, 0.68, 0.97), thick = Math.min(1, w0.haze / 3);
    skyU.sun.value.copy(sd); skyU.cover.value = w0.cover; skyU.gloom.value = w0.gloom; skyU.haze.value = Math.min(1, w0.haze * 0.4 + w0.mist * 0.12);
    const fc = [0.66, 0.77, 0.88], fk = 0.012 + 0.988 * day; const fg = 1 - 0.58 * w0.gloom, pale = 0.82 * thick; scene.fog.color.setRGB((fc[0] + (0.78 - fc[0]) * pale) * fk * fg, (fc[1] + (0.8 - fc[1]) * pale) * fk * fg, (fc[2] + (0.82 - fc[2]) * pale) * fk * fg); const den = 0.00016 + 0.0033 * w0.haze; scene.fog.density = Math.min(0.999, den * 40) + Math.round(w0.mist * 100);
    sun.intensity = 3.7 * THREE.MathUtils.smoothstep(sd.y, -0.02, 0.25) * dim; sun.color.set('#fff4e2').lerp(new THREE.Color('#ffb070'), low);
    sky.intensity = 0.2 + 0.2 * (1 - day) + 0.75 * day * (1 + 0.75 * (1 - dim)) * (1 - 0.5 * w0.gloom); scene.environmentIntensity = 0.03 + 0.62 * day; sky.color.set('#bcd6f5'); sky.groundColor.set('#7a4528'); sky.color.lerp(new THREE.Color('#c9ced3'), 1 - dim); scene.environmentIntensity *= 1 - 0.35 * w0.gloom; gl.toneMappingExposure = 0.98 + 0.95 * (1 - day);
    // aircraft
    const p = V(...s.p); craft.g.position.copy(p); craft.g.quaternion.set(-s.q[2], s.q[3], -s.q[1], s.q[0]);
    const wm = craft.f.mach * 240 / craft.f.R; craft.rotors.forEach((r, i) => { const k = Math.min(1, s.mw[i] / (wm * 0.35)); r.h.rotation.y -= r.s * Math.min(s.mw[i], 23) * dt; const hp = s.health[i]; r.disc.material.opacity = hp ? 0.3 * k : 0; r.disc.scale.setScalar(hp < 1 ? 0.8 : 1); r.bm.opacity = 1 - 0.62 * k; if (!lastLook) { r.bl[0].visible = r.bl[1].visible = hp > 0; r.bl[0].scale.x = hp < 1 ? 0.62 : 1; } });
    if (s.shaking > 1.5 && dt > 0) { const a = Math.min(0.006, s.shaking * 0.00016); craft.g.position.x += (Math.random() - 0.5) * a; craft.g.position.y += (Math.random() - 0.5) * a; craft.g.position.z += (Math.random() - 0.5) * a; } // a few times larger than life, or nobody would see it
    wreck(s, dt);
    if (s.chute) { const c = s.chute, w = s.windNow, u = V(w[0] - s.v[0], w[1] - s.v[1], w[2] - s.v[2]), op = Math.max(0.12, c.open), R = s.f.chute.dia / 2; if (u.length() < 0.4 || s.contact) u.set(0.5, 0.35, 0.2); u.normalize(); canopy.visible = s.t - c.t > 0.2; canopy.scale.set(R * op, R * 1.35, R * op); chuteUp.lerp(u, 0.2).normalize(); canopy.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), chuteUp); canopy.position.copy(p).addScaledVector(chuteUp, R * 1.55); } else { canopy.visible = false; chuteUp.set(0, 1, 0); }
    skyU.t.value = now; if (campus) { const f = craft.f, down = s.landed && s.thrust < 1 ? 0 : s.thrust / (f.mass * s.site.g); wind.p.value.set(p.x, p.y, p.z, down * 1.5 * Math.exp(-Math.max(0, s.agl) / 1.6)); campus.update(s, dt, now, sd, day, sun.target.position, shadowHalf, w0); }
    if (p.distanceTo(last) > 0.25 && !s.landed && tn < TN) { ta.setXYZ(tn++, p.x, p.y, p.z); ta.needsUpdate = true; tg.setDrawRange(0, tn); last.copy(p); }
    { // move the shadow window in whole texels, so shadow edges stay still while the drone flies
      const L = sd.y > 0.02 ? sd : new THREE.Vector3(0.3, 1, 0.2).normalize(), a = new THREE.Vector3(0, 1, 0).cross(L).normalize(), b = L.clone().cross(a), px = 2 * shadowHalf / sun.shadow.mapSize.x, sg = mode === 'scee' && campus ? campus.signs.view().long : null, t = g && g.focus ? V(...g.focus) : sg ? V(sg.n - S.Campus.N0, S.Campus.E0 - sg.e, sg.z - 6) : p.clone().setY(p.y - s.agl * 0.5), A = Math.round(t.dot(a) / px) * px, B = Math.round(t.dot(b) / px) * px; sun.target.position.copy(a.multiplyScalar(A)).addScaledVector(b, B).addScaledVector(L, t.dot(L)); }
    sun.position.copy(sun.target.position).addScaledVector(sd.y > 0.02 ? sd : new THREE.Vector3(0.3, 1, 0.2), 120);
    // dust raised by the rotors
    const down = s.armed && s.agl < 3.5 ? Math.min(1, s.thrust / (s.f.mass * s.site.g)) * (1 - s.agl / 3.5) : 0, gy = p.y - s.agl - s.f.legH;
    for (let n = 0; n < Math.round(down * 5); n++) { const i = ki++ % kick.n, q = Math.random() * 6.28, r = craft.f.arm + craft.f.R * Math.random(); kick.a.setXYZ(i, p.x + Math.cos(q) * r, gy + 0.05, p.z + Math.sin(q) * r); kv[i].life = 1.6; kv[i].v.set(Math.cos(q) * (2 + Math.random() * 2), 0.3 + Math.random() * 0.6, Math.sin(q) * (2 + Math.random() * 2)); }
    const wd = V(...s.windNow); for (let i = 0; i < kick.n; i++) { const k = kv[i]; if (k.life > 0) { k.life -= dt; k.v.multiplyScalar(1 - dt * 1.2); k.v.addScaledVector(wd, dt * 0.4); kick.a.setXYZ(i, kick.a.getX(i) + k.v.x * dt, kick.a.getY(i) + k.v.y * dt, kick.a.getZ(i) + k.v.z * dt); } else kick.a.setY(i, -999); } kick.a.needsUpdate = true;
    // camera
    const cd = Math.max(dt, 1 / 60), sm = 1 - Math.exp(-cd * 6); cam.up.set(0, 1, 0); craft.g.visible = true; cam.fov = 52;
    if (g && g.cam) { const q = g.cam; cam.position.copy(V(...q.p)); cam.lookAt(V(...q.look)); cam.fov = q.fov || 60; look.copy(p); }
    else if (mode === 'onboard') { const tl = tilt * Math.PI / 180, f = S.rot(s.q, [Math.cos(tl), 0, Math.sin(tl)]), u = S.rot(s.q, [0, 0, 1]), o = S.rot(s.q, [0.1, 0, 0.03]); cam.position.copy(V(s.p[0] + o[0], s.p[1] + o[1], s.p[2] + o[2])); cam.up.copy(V(...u)); cam.lookAt(cam.position.clone().add(V(...f))); cam.fov = 78; look.copy(p); }
    else if (mode === 'ground') { look.lerp(p, sm); cam.position.copy(V(-5.5, -6.5, ter(-5.5, -6.5) + 1.7)); cam.lookAt(look); cam.fov = Math.max(8, Math.min(52, 2 * Math.atan(4.2 / cam.position.distanceTo(p)) / D)); }
    else if (mode === 'scee' && campus) { const w = campus.signs.view().long, t = V(w.n - S.Campus.N0, S.Campus.E0 - w.e, w.z), q = Math.atan2(w.oe, -w.on) + Math.sin(now * 0.16) * 0.3 + sceeT, d = Math.min(80, 34 * w.k * Math.max(1, 1.25 / cam.aspect) * sceeZ); cam.position.set(t.x + Math.sin(q) * d, t.y + 8, t.z + Math.cos(q) * d); cam.lookAt(t.x, t.y - 0.6, t.z); look.copy(p); }
    else { const sp = Math.hypot(s.v[0], s.v[1]); if (chase && sp > 1.5 && !s.landed) { const w2 = Math.atan2(s.v[1], s.v[0]), d = Math.atan2(Math.sin(w2 - th), Math.cos(w2 - th)), k = 1 - Math.exp(-dt * 0.8); th += Math.max(-0.6 * dt, Math.min(0.6 * dt, d * k)); ph += (0.34 - ph) * k * 0.5; }
      if (look.distanceTo(p) > 8) look.copy(p); look.lerp(p, 1 - Math.exp(-cd * 12)); want.set(Math.sin(th) * Math.cos(ph), Math.sin(ph), Math.cos(th) * Math.cos(ph)).multiplyScalar(dist).add(look); const g0 = ter(-want.z, -want.x) + 0.25; if (want.y < g0) want.y = g0; if (campus) { const rf = S.Campus.roofOver(-want.z, -want.x, 0.6) + 0.6; if (want.y < rf && p.y > rf - 6) want.y = rf; } cam.position.copy(want); cam.lookAt(look); }
    if (g && g.marks) { g.marks.eye = cam.position; g.marks.night = campus ? campus.nightU.value : 0; g.marks.wind = s.windNow; marks.update(g.marks, dt, now); }
    cam.updateProjectionMatrix(); dome.position.copy(cam.position); if (campus) campus.lod(cam.position); if (comp) { parts.grade.uniforms.t.value = now % 10; comp.render(); } else gl.render(scene, cam);
  }
  // still picture from any point (used for checking the scenery)
  function shot(from, to, fov) { gl.shadowMap.needsUpdate = true; cam.up.set(0, 1, 0); cam.position.set(...from); cam.lookAt(...to); cam.fov = fov || 52; cam.updateProjectionMatrix(); dome.position.copy(cam.position); if (campus) campus.lod(cam.position); if (comp) comp.render(); else gl.render(scene, cam); return canvas.toDataURL('image/jpeg', 0.9); }
  const eye = () => { const d = new THREE.Vector3(); cam.getWorldDirection(d); return { n: S.Campus.N0 - cam.position.z, e: S.Campus.E0 + cam.position.x, z: cam.position.y, f: [-d.z, d.x, d.y], fov: cam.fov, aspect: cam.aspect }; };
  // the line of sight through a point of the picture, in the simulator's metres
  const ray = (cx, cy) => { const r = canvas.getBoundingClientRect(), v = new THREE.Vector3((cx - r.left) / r.width * 2 - 1, 1 - (cy - r.top) / r.height * 2, 0.5).unproject(cam).sub(cam.position).normalize(), o = cam.position; return { o: [-o.z, -o.x, o.y], d: [-v.z, -v.x, v.y] }; };
  const snap = () => { if (comp) comp.render(); else gl.render(scene, cam); const k = Math.min(1, 640 / canvas.width), c = document.createElement('canvas'); c.width = Math.round(canvas.width * k); c.height = Math.round(canvas.height * k); c.getContext('2d').drawImage(canvas, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.82); };
  buildCampus();
  return { scene, eye, ray, snap, set planned(v) { route.visible = v; }, set outside(v) { outside = v; }, get outside() { return outside; }, shot, render, setQuality, get quality() { return quality; }, get res() { return res; }, set res(v) { res = Math.min(1, Math.max(0.55, v)); W = 0; }, get tilt() { return tilt; }, set tilt(v) { tilt = Math.min(10, Math.max(-85, v)); }, setAircraft, wear, heat, get heatOn() { return !!heatNow; }, setMission, clearTrack, zoom, setCamera: m => { mode = m; sceeT = 0; sceeZ = 1; }, placeScee: k => { sceeKey = k; if (campus) campus.signs.place(k); }, get camera() { return mode; }, info: gl.info };
}
