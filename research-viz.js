/* ============================================================
   Research visuals: one small 3D world per research area, shown while
   you hover that area on the desktop journey.

   - Cardiac MRI      a heart of 3D Gaussians flowed out of noise, from
                      sparse short-axis slices; each sample another heart
   - Generative AI    a Fisher–KPP glioma growing through a point-cloud
                      brain, and the share of it an MRI would show
   - Tokenization     a latent before and after aligning the tokenizer
                      to a vision encoder: texture becomes anatomy
   - Trustworthy AI   red-team agents breaking a shield to the failure
                      rates measured across 15 language models

   Stylised throughout, no patient data: every number is computed by
   the small model on screen or published.
   Loaded by journey.js after three.js r128, only once Research is near;
   each scene is built on its first hover and draws only while open.
   ============================================================ */
(function () {
'use strict';
if (!window.THREE || window.researchViz) { return; }

const PAL = { ink: 0xede6d8, sage: 0x9db096, gold: 0xd9a857, red: 0xc8462f, blue: 0x6fb3df };
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (id) => document.getElementById('rv-' + id);
let seed = 11;
const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;

function softDot() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.4, 'rgba(255,255,255,.5)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/* a scene that turns under the pointer and draws only while on screen */
const STAGES = {};
function stage(fig, o) {
  const canvas = document.createElement('canvas'); fig.prepend(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(o.fov || 32, 1.5, .05, 60);
  camera.position.set(...o.cam); camera.lookAt(...(o.look || [0, 0, 0]));
  scene.add(new THREE.AmbientLight(0xffffff, .55));
  const sun = new THREE.DirectionalLight(0xffffff, .5); sun.position.set(-3, 4, 3); scene.add(sun);
  const pivot = new THREE.Group(); scene.add(pivot);
  const grad = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255, 255, 255, 255, 255]), 2, 1, THREE.RGBAFormat);
  grad.minFilter = grad.magFilter = THREE.NearestFilter; grad.needsUpdate = true;
  const nud = { x: 0, y: 0, tx: 0, ty: 0 };
  const S = { scene, camera, pivot, renderer, canvas, ndc: new THREE.Vector2(9, 9), over: false, frame: null, click: null,
    nudge: (u, v) => { nud.ty = (u - .5) * 1.3; nud.tx = (v - .5) * .4; },
    toon: (color, x) => new THREE.MeshToonMaterial(Object.assign({ color, gradientMap: grad, side: THREE.DoubleSide }, x || {})) };
  const rot = { x: o.rx || 0, y: o.ry || 0 }, aim = { x: rot.x, y: rot.y };
  let drag = null, idle = 9, onScreen = false, raf = 0, last = 0, t = 0;
  const setNdc = (e) => { const b = canvas.getBoundingClientRect(); S.ndc.set((e.clientX - b.left) / b.width * 2 - 1, -(e.clientY - b.top) / b.height * 2 + 1); };
  canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, d: 0 }; setNdc(e); canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    setNdc(e); S.over = true;
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; drag.d += Math.abs(dx) + Math.abs(dy);
    aim.y += dx * .009; aim.x = Math.max(o.tilt[0], Math.min(o.tilt[1], aim.x + dy * .006)); idle = 0;
  });
  canvas.addEventListener('pointerup', (e) => { if (drag && drag.d < 6 && S.click) { setNdc(e); S.click(); } drag = null; });
  canvas.addEventListener('pointercancel', () => { drag = null; });
  canvas.addEventListener('pointerleave', () => { S.over = false; S.ndc.set(9, 9); });
  const ro = new ResizeObserver(() => { const w = fig.clientWidth, h = fig.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); });
  ro.observe(fig);
  const step = (now) => {
    if (!onScreen) { raf = 0; return; }
    raf = requestAnimationFrame(step);
    const dt = Math.min(.05, (now - last) / 1000 || 0); last = now; t += dt; idle += dt;
    if (!drag && !reduce && idle > 2) aim.y += (o.spin || 0) * dt;
    rot.y += (aim.y - rot.y) * Math.min(1, dt * 7); rot.x += (aim.x - rot.x) * Math.min(1, dt * 7);
    nud.x += (nud.tx - nud.x) * Math.min(1, dt * 4); nud.y += (nud.ty - nud.y) * Math.min(1, dt * 4);
    pivot.rotation.set(rot.x + nud.x, rot.y + nud.y, 0);
    if (S.frame) S.frame(t, dt);
    renderer.render(scene, camera);
  };
  const io = new IntersectionObserver((es) => { onScreen = es[es.length - 1].isIntersecting; if (onScreen && !raf) { last = performance.now(); raf = requestAnimationFrame(step); } });
  io.observe(fig);
  STAGES[fig.id] = S;
  return S;
}

/* shared: distance from a point to a polyline, Perlin noise */
function segDist(x, y, z, L) {
  let best = 9;
  for (let s = 0; s < L.length - 1; s++) {
    const a = L[s], b = L[s + 1], vx = b[0] - a[0], vy = b[1] - a[1], vz = b[2] - a[2];
    let t = ((x - a[0]) * vx + (y - a[1]) * vy + (z - a[2]) * vz) / (vx * vx + vy * vy + vz * vz);
    t = Math.max(0, Math.min(1, t));
    best = Math.min(best, Math.hypot(x - a[0] - t * vx, y - a[1] - t * vy, z - a[2] - t * vz));
  }
  return best;
}
const PERM = new Uint8Array(512);
{ const p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) PERM[i] = p[i & 255]; }
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10), mix = (a, b, t) => a + (b - a) * t;
const gr = (h, x, y, z) => { const u = h < 8 ? x : y, v = h < 4 ? y : (h === 12 || h === 14 ? x : z); return ((h & 1) ? -u : u) + ((h & 2) ? -v : v); };
function noise3(x, y, z) {
  const X = Math.floor(x) & 255, Y = Math.floor(y) & 255, Z = Math.floor(z) & 255;
  x -= Math.floor(x); y -= Math.floor(y); z -= Math.floor(z);
  const u = fade(x), v = fade(y), w = fade(z), P = PERM;
  const A = P[X] + Y, AA = P[A] + Z, AB = P[A + 1] + Z, B = P[X + 1] + Y, BA = P[B] + Z, BB = P[B + 1] + Z;
  return mix(mix(mix(gr(P[AA] & 15, x, y, z), gr(P[BA] & 15, x - 1, y, z), u), mix(gr(P[AB] & 15, x, y - 1, z), gr(P[BB] & 15, x - 1, y - 1, z), u), v),
    mix(mix(gr(P[AA + 1] & 15, x, y, z - 1), gr(P[BA + 1] & 15, x - 1, y, z - 1), u), mix(gr(P[AB + 1] & 15, x, y - 1, z - 1), gr(P[BB + 1] & 15, x - 1, y - 1, z - 1), u), v), w);
}
const gauss = () => { let u = 0; while (!u) u = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rnd()); };

/* ---------- 1 · Cardiac: a heart of 3D Gaussians, flowed out of noise ---------- */
function heart() {
  const S = stage($('fig-heart'), { cam: [0, .6, 4.5], look: [0, .02, 0], spin: .14, ry: -.65, rx: .06, tilt: [-.5, .7] });
  const G = new THREE.Group(); G.rotation.set(.15, 0, .62); G.position.set(.25, .05, 0); S.pivot.add(G);   /* the long axis leans as it does in the chest */
  const LVX = .12;
  const rEpi = (y) => y < -1.1 ? 0 : y > .45 ? .6 * Math.sqrt(Math.max(0, 1 - ((y - .45) / .14) ** 2)) : .64 * Math.pow(1 - (.45 - y) / 1.55, .78);
  const rEndo = (y) => y < -.83 ? 0 : y > .42 ? .38 * Math.sqrt(Math.max(0, 1 - ((y - .42) / .1) ** 2)) : .4 * Math.pow(1 - (.42 - y) / 1.25, .78);
  const inE = (x, y, z, c, r) => ((x - c[0]) / r[0]) ** 2 + ((y - c[1]) / r[1]) ** 2 + ((z - c[2]) / r[2]) ** 2 < 1;
  const AO = [[.06, .4, .08], [.08, .85, .12], [0, 1.08, 0], [-.12, 1.02, -.28], [-.15, .7, -.45]];
  const PA = [[-.24, .38, .3], [-.2, .8, .28], [-.04, .96, .1]];
  const cls = (x, y, z) => {
    const r = Math.hypot(x - LVX, z);
    if (r < rEndo(y)) return 0;
    if (r < rEpi(y)) return 1;
    if (y <= .38 && r > rEpi(y) + .03 && inE(x, y, z, [-.26, -.12, .2], [.5, .62, .44])) return 2;
    if (inE(x, y, z, [.18, .66, -.32], [.3, .22, .26]) || inE(x, y, z, [-.4, .55, -.08], [.28, .26, .28]) || segDist(x, y, z, AO) < .09 || segDist(x, y, z, PA) < .085) return 3;
    return -1;
  };
  const WANT = [190, 470, 190, 174], have = [0, 0, 0, 0], SC = [[.06, .05, .05], [.064, .037, .026], [.058, .04, .034], [.054, .042, .04]];
  const COL = [PAL.red, PAL.sage, PAL.gold, 0x8d8a93].map((h) => new THREE.Color(h)), GREY = new THREE.Color(0x77757d);
  const up = new THREE.Vector3(0, 1, 0), m4 = new THREE.Matrix4(), gs = [];
  for (let guard = 0; gs.length < 1024 && guard < 600000; guard++) {
    const x = -1 + rnd() * 1.9, y = -1.1 + rnd() * 2.35, z = -.85 + rnd() * 1.6, c = cls(x, y, z);
    if (c < 0 || have[c] >= WANT[c]) continue; have[c]++;
    const t = c === 2 ? new THREE.Vector3(-(z - .18), 0, x + .3) : c < 2 ? new THREE.Vector3(-z, 0, x - LVX) : new THREE.Vector3(rnd() - .5, rnd() - .5, rnd() - .5);
    if (t.lengthSq() < 1e-6) t.set(1, 0, 0); t.normalize();
    const u = c < 3 ? up.clone() : new THREE.Vector3(rnd() - .5, rnd() - .5, rnd() - .5).normalize();
    const r = new THREE.Vector3().crossVectors(t, u).normalize(); u.crossVectors(r, t).normalize();
    const k = .8 + rnd() * .45;
    gs.push({ p: new THREE.Vector3(x, y, z), q: new THREE.Quaternion().setFromRotationMatrix(m4.makeBasis(t, u, r)), s: new THREE.Vector3(...SC[c].map((v) => v * k)), c, n: new THREE.Vector3(), nq: new THREE.Quaternion() });
  }
  const mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), S.toon(0xffffff), gs.length);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); G.add(mesh);
  /* four acquired short-axis slices, three withheld between them */
  const PL = [.3, -.05, -.4, -.75];
  const plane = (y, a) => {
    const f = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(1.5, 1.5).rotateX(-Math.PI / 2)), new THREE.LineBasicMaterial({ color: PAL.gold, transparent: true, opacity: a }));
    f.position.set(LVX - .15, y, 0); G.add(f);
    if (a > .3) { const fill = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: PAL.gold, transparent: true, opacity: .045, side: THREE.DoubleSide, depthWrite: false })); fill.position.copy(f.position); G.add(fill); }
  };
  PL.forEach((y) => plane(y, .55)); [.125, -.225, -.575].forEach((y) => plane(y, .13));
  const nearPlane = (y) => { let d = 9, at = 0; for (const p of PL) if (Math.abs(y - p) < d) { d = Math.abs(y - p); at = p; } return [d, at]; };
  let ph = [], sample = 0, mean = false, born = -9;
  const resample = () => {
    sample++; mean = false; $('heart-mean').setAttribute('aria-pressed', false);
    ph = Array.from({ length: 8 }, () => rnd() * 6.3);
    for (const g of gs) { g.n.set(gauss() * .5, gauss() * .5 + .05, gauss() * .5); g.nq.set(rnd() - .5, rnd() - .5, rnd() - .5, rnd() - .5).normalize(); }
    born = performance.now();
  };
  const guide = $('heart-g') || { value: 0 }, out = $('heart-out'), dummy = new THREE.Object3D(), pos = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();
  $('heart-new').onclick = resample;
  $('heart-mean').onclick = () => { mean = !mean; $('heart-mean').setAttribute('aria-pressed', mean); };
  resample();
  let said = '';
  S.frame = () => {
    const age = (performance.now() - born) / 1000, t0 = reduce ? 1 : Math.min(1, age / 2.4), t = t0 < .5 ? 4 * t0 ** 3 : 1 - (-2 * t0 + 2) ** 3 / 2;
    const lam = guide.value / 100;
    gs.forEach((g, i) => {
      const [d, at] = nearPlane(g.p.y), w = Math.min(1, d / .175);
      pos.copy(g.p); sc.copy(g.s);
      if (mean) sc.multiplyScalar(1.3);
      else {
        const A = .085 * w, x = g.p.x, y = g.p.y, z = g.p.z;
        pos.x += A * Math.sin(3.1 * y + ph[0]) * Math.cos(2.3 * z + ph[1]);
        pos.y += A * .6 * Math.sin(2.7 * x + ph[2]);
        pos.z += A * Math.cos(2.9 * x + ph[3]) * Math.sin(2.2 * y + ph[4]);
      }
      if (d < .09 && lam > 0) { pos.y = mix(pos.y, at, lam); sc.y *= 1 - .65 * lam; }
      dummy.position.copy(g.n).lerp(pos, t);
      dummy.quaternion.copy(g.nq).slerp(g.q, t);
      dummy.scale.set(.035, .035, .035).lerp(sc, t);
      dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix);
      col.copy(GREY).lerp(COL[g.c], t); if (mean) col.lerp(GREY, .3);
      mesh.setColorAt(i, col);
    });
    mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true;
    const msg = t < 1 ? 'Flowing from noise to a heart…' : mean ? 'Mean of the samples: the minimum-error estimate, smoother and less detailed.' : `Posterior sample ${sample}: it agrees at the 4 acquired slices and differs between them.` + (lam > .05 ? ' Guidance pulls it onto the slices.' : '');
    if (msg !== said) { said = msg; out.textContent = msg; }
  };
}

/* ---------- 2 · Generative AI: a Fisher–KPP glioma in a point-cloud brain ---------- */
/* signed distance to an ellipsoid (the usual cheap approximation) and a smooth union,
   so the lobes run into each other instead of reading as separate balls */
const sdE = (x, y, z, c, r) => (Math.hypot((x - c[0]) / r[0], (y - c[1]) / r[1], (z - c[2]) / r[2]) - 1) * Math.min(r[0], r[1], r[2]);
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
function tumour() {
  const S = stage($('fig-tumour'), { cam: [4.35, .95, 1.45], look: [0, -.1, -.08], spin: .1, tilt: [-.6, .6] });
  const CX = .42, CZ = -.1;
  /* one hemisphere (x > 0): frontal, parietal, occipital and temporal lobes melted
     together, a flat medial face, the temporal lobe tipped down at the front */
  const TA = -.3, TC = Math.cos(TA), TS = Math.sin(TA);
  const cereb = (x, y, z) => {
    let d = sdE(x, y, z, [.45, .16, .55], [.47, .6, .62]);
    d = smin(d, sdE(x, y, z, [.46, .3, -.2], [.5, .66, .66]), .3);
    d = smin(d, sdE(x, y, z, [.4, .1, -.82], [.42, .5, .5]), .3);
    d = -smin(-d, (y + .3 - .35 * Math.max(0, z - .3)) * .6 + .02, .22);   /* a soft underside, so the temporal lobe hangs free */
    const ty = (y + .4) * TC - (z - .15) * TS, tz = (y + .4) * TS + (z - .15) * TC;
    d = smin(d, sdE(x, ty - .4, tz + .15, [.6, -.4, .15], [.35, .27, .62]), .09);
    return Math.max(d, .03 - x);
  };
  /* the cerebellum: one flattened body under the occipital lobes, notched at the midline */
  const cbel = (x, y, z) => sdE(x, y, z, [0, -.56, -.74], [.58, .25, .36]) + .06 * Math.exp(-((x / .09) ** 2));
  const stem = (x, y, z) => { const t = Math.min(1, Math.max(0, (-.28 - y) / .74)); return Math.hypot(x, z - (-.3 - .2 * t) - .05 * Math.exp(-(((y + .55) / .1) ** 2))) - (.12 - .04 * t + .04 * Math.exp(-(((y + .55) / .1) ** 2))); };
  /* where a ray from a centre leaves a shape, and the shape's normal there */
  const exitAt = (f, c, d) => { let lo = 0, hi = 2.2; for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; if (f(c[0] + d[0] * m, c[1] + d[1] * m, c[2] + d[2] * m) < 0) lo = m; else hi = m; } return lo; };
  const normal = (f, x, y, z) => { const e = .004; const n = new THREE.Vector3(f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)); return n.normalize(); };
  const sylvian = (x, y, z) => x > .5 && z > -.45 && z < .62 && Math.abs(y - (-.16 - .26 * z)) < .055;
  const L = new THREE.Vector3(.75, .6, .35).normalize();
  const bp = [], bc = [];
  const dot = (x, y, z, k) => { bp.push(x, y, z); bc.push(.93 * k, .9 * k, .85 * k); };
  const dir = () => { let x = gauss(), y = gauss(), z = gauss(); const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; };
  const HC = [CX, .08, CZ];
  for (let i = 0; i < 21000; i++) {
    const d = dir(), r = exitAt(cereb, HC, d);
    let x = HC[0] + d[0] * r, y = HC[1] + d[1] * r, z = HC[2] + d[2] * r;
    const nl = normal(cereb, x, y, z);
    const n = noise3(x * 2.7 + 7, y * 2.7, z * 2.7) + .35 * noise3(x * 6, y * 6 + 3, z * 6);
    const an = Math.abs(n), sulcus = an < .1 || sylvian(x, y, z);
    const push = sulcus ? -.035 : .006 * Math.min(1, an / .3);
    x += nl.x * push; y += nl.y * push; z += nl.z * push;
    const lit = Math.max(0, nl.dot(L)), crest = Math.min(1, Math.max(0, (an - .1) / .2));
    const k = (sulcus ? .1 : .5 + .5 * crest) * (.25 + .9 * lit);
    dot(x, y, z, k); dot(-x, y, z, k * (x < .06 ? 1 : .92));
  }
  const CB = [0, -.56, -.74];
  for (let i = 0; i < 6500; i++) {
    const d = dir(), r = exitAt(cbel, CB, d), x = CB[0] + d[0] * r, y = CB[1] + d[1] * r, z = CB[2] + d[2] * r;
    const nl = normal(cbel, x, y, z), fol = Math.sin(y * 75 + 2 * noise3(x * 4, y * 4, z * 4)) > .3;
    dot(x, y, z, (fol ? .28 : .85) * (.25 + .9 * Math.max(0, nl.dot(L) * .6 + nl.y * .4)));
  }
  for (let i = 0; i < 1600; i++) {
    const y = -.28 - rnd() * .74, a = rnd() * 6.3, c = [0, y, -.3 - .2 * (-.28 - y) / .74];
    const r = exitAt(stem, c, [Math.cos(a), 0, Math.sin(a)]);
    dot(Math.cos(a) * r, y, c[2] + Math.sin(a) * r, .3 + .45 * Math.max(0, Math.cos(a) * .7 + Math.sin(a) * .3));
  }
  /* sky-coloured solids just inside the surfaces, so the far side stops showing through */
  const SKY = new THREE.MeshBasicMaterial({ color: 0x07070c, side: THREE.DoubleSide });
  const solid = (f, c, sx, k) => {
    const g = new THREE.SphereGeometry(1, 72, 48), q = g.attributes.position;
    for (let i = 0; i < q.count; i++) { const d = [q.getX(i), q.getY(i), q.getZ(i)], r = exitAt(f, c, d) - k; q.setXYZ(i, sx * (c[0] + d[0] * r), c[1] + d[1] * r, c[2] + d[2] * r); }
    const m = new THREE.Mesh(g, SKY); S.pivot.add(m); return m;
  };
  const shells = [solid(cereb, HC, 1, .025), solid(cereb, HC, -1, .025)];
  solid(cbel, CB, 1, .02);
  { const m = new THREE.Mesh(new THREE.CylinderGeometry(.08, .07, .7, 16), SKY); m.position.set(0, -.64, -.4); m.rotation.x = .27; S.pivot.add(m); }
  const bg = new THREE.BufferGeometry();
  bg.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3)); bg.setAttribute('color', new THREE.Float32BufferAttribute(bc, 3));
  S.pivot.add(new THREE.Points(bg, new THREE.PointsMaterial({ size: .018, vertexColors: true, transparent: true, opacity: .95, depthWrite: false })));
  /* the growth model's grid, inside the cerebrum */
  const insideHemi = (x, y, z, k) => Math.abs(x) > .04 && cereb(Math.abs(x), y, z) < -(1 - k) * .5;
  const callosum = (x, y, z) => Math.abs(x) < .14 && y > -.12 && y < .1 && Math.abs(z) < .6;
  const H = .1, NX = 24, NY = 16, NZ = 29, cells = [], at = new Int32Array(NX * NY * NZ).fill(-1);
  for (let i = 0; i < NX; i++) for (let j = 0; j < NY; j++) for (let k = 0; k < NZ; k++) {
    const x = -1.15 + H * (i + .5), y = -.8 + H * (j + .5), z = -1.4 + H * (k + .5);
    if (!(insideHemi(x, y, z, .93) || callosum(x, y, z))) continue;
    const white = callosum(x, y, z) || (insideHemi(x, y, z, .7) && Math.sin(3.1 * x + 1.7 * y) * Math.cos(2.3 * z - 1.1 * y) + .5 * Math.sin(5 * z + 2 * x) > -.3);
    at[(i * NY + j) * NZ + k] = cells.length; cells.push({ x, y, z, i, j, k, D: white ? .5 : .05 });
  }
  const M = cells.length, D = new Float32Array(M), nb = new Int32Array(M * 6).fill(-1), P = new Float32Array(M * 3);
  cells.forEach((c, m) => {
    D[m] = c.D; P[m * 3] = c.x + (rnd() - .5) * H * .9; P[m * 3 + 1] = c.y + (rnd() - .5) * H * .9; P[m * 3 + 2] = c.z + (rnd() - .5) * H * .9;
    [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].forEach(([a, b, d], q) => {
      const i = c.i + a, j = c.j + b, k = c.k + d;
      if (i >= 0 && j >= 0 && k >= 0 && i < NX && j < NY && k < NZ) nb[m * 6 + q] = at[(i * NY + j) * NZ + k];
    });
  });
  let c = new Float32Array(M), n = new Float32Array(M), snaps = [], month = 0, playing = !reduce, mri = false, last = -1;
  const DT = .12, RHO = .35, SEE = .5;
  function monthStep() {
    for (let s = 0; s < 6; s++) {
      for (let m = 0; m < M; m++) {
        const v = c[m]; let lap = 0;
        for (let q = 0; q < 6; q++) { const o = nb[m * 6 + q]; if (o >= 0) lap += (D[m] + D[o]) * .5 * (c[o] - v); }
        n[m] = v + DT * (lap + RHO * v * (1 - v));
      }
      const t = c; c = n; n = t;
    }
    snaps.push(c.slice());
  }
  const col = new Float32Array(M * 3), tg = new THREE.BufferGeometry();
  tg.setAttribute('position', new THREE.BufferAttribute(P, 3)); tg.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const tum = new THREE.Points(tg, new THREE.PointsMaterial({ size: .21, map: softDot(), vertexColors: true, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending }));
  tum.renderOrder = 4; S.pivot.add(tum);
  const marker = new THREE.Mesh(new THREE.SphereGeometry(.035, 12, 8), S.toon(PAL.gold)); S.pivot.add(marker);
  const range = $('tum-m'), playBtn = $('tum-play'), mriBtn = $('tum-mri'), out = $('tum-out');
  function plant(p) {
    let best = 0, bd = 1e9;
    for (let m = 0; m < M; m++) { const d = (cells[m].x - p.x) ** 2 + (cells[m].y - p.y) ** 2 + (cells[m].z - p.z) ** 2; if (d < bd) { bd = d; best = m; } }
    c.fill(0);
    const b = cells[best];
    cells.forEach((q, m) => { if ((q.i - b.i) ** 2 + (q.j - b.j) ** 2 + (q.k - b.k) ** 2 <= 5) c[m] = 1; });
    snaps = [c.slice()]; month = 0; playing = !reduce; playBtn.setAttribute('aria-pressed', playing); last = -1;
    marker.position.set(b.x, b.y, b.z);
    if (reduce) { while (snaps.length < 15) monthStep(); month = 14; }
  }
  const ray = new THREE.Raycaster();
  S.click = () => {
    ray.setFromCamera(S.ndc, S.camera);
    const hit = ray.intersectObjects(shells)[0]; if (!hit) return;
    const p = S.pivot.worldToLocal(hit.point.clone()), cx = Math.sign(p.x) * CX;
    plant({ x: cx + (p.x - cx) * .7, y: p.y * .7, z: CZ + (p.z - CZ) * .7 });
  };
  playBtn.onclick = () => { playing = !playing; if (playing && month >= 24) month = 0; playBtn.setAttribute('aria-pressed', playing); };
  mriBtn.onclick = () => { mri = !mri; mriBtn.setAttribute('aria-pressed', mri); last = -1; };
  range.oninput = () => { playing = false; playBtn.setAttribute('aria-pressed', false); month = Math.min(+range.value, snaps.length - 1); };
  function paint() {
    if (!(month >= 0)) { month = 0; }
    const a = Math.min(snaps.length - 1, Math.floor(month)), f = Math.min(1, month - a), A = snaps[a], B = snaps[Math.min(a + 1, snaps.length - 1)];
    let tot = 0, vis = 0;
    for (let m = 0; m < M; m++) {
      const v = A[m] + (B[m] - A[m]) * f; tot += v; if (v >= SEE) vis += v;
      let r = 0, g = 0, b = 0;
      if (mri) { if (v >= SEE) { r = .4; g = .14; b = .09; } }
      else if (v > .012) {
        const k = Math.min(1, v / .7), w = .08 + .34 * Math.sqrt(Math.min(1, v));
        r = (.85 * (1 - k) + .8 * k) * w; g = (.62 * (1 - k) + .25 * k) * w; b = (.3 * (1 - k) + .16 * k) * w;
      }
      col[m * 3] = r; col[m * 3 + 1] = g; col[m * 3 + 2] = b;
    }
    tg.attributes.color.needsUpdate = true;
    const share = tot > 0 ? Math.round(100 * vis / tot) : 0;
    out.textContent = `Month ${Math.floor(month)} · the visible lesion holds ${share}% of tumour cells` + (mri ? '; the rest is invisible on the scan' : '');
  }
  plant({ x: .55, y: .2, z: .62 });
  S.frame = (t, dt) => {
    if (snaps.length <= 24) monthStep();
    if (playing) { month = Math.min(month + dt * 2.2, snaps.length - 1); if (month >= 24) { playing = false; playBtn.setAttribute('aria-pressed', false); } range.value = month.toFixed(1); }
    const key = Math.round(month * 20) + (mri ? 1e4 : 0);
    if (key !== last) { last = key; paint(); }
  };
}

/* ---------- 3 · Tokenization: a latent that learns anatomy ---------- */
function align() {
  const S = stage($('fig-tok'), { cam: [0, 2.5, 4.7], look: [0, .38, 0], spin: .12, ry: .5, rx: .02, tilt: [-.5, .5] });
  /* the input: one stained blood cell with a lobed nucleus, as in BloodMNIST */
  const N = 28, region = (u, v) => {
    const dc = Math.hypot(u - .5, v - .52);
    const nuc = Math.hypot(u - .42, v - .47) < .13 || Math.hypot(u - .57, v - .55) < .12 || Math.hypot(u - .47, v - .63) < .085;
    if (dc > .36) return 0; if (nuc) return 2; if (dc > .31) return 3; return 1;
  };
  const one = new THREE.Group(), many = new THREE.Group(); S.pivot.add(one, many); many.visible = false;
  const img = document.createElement('canvas'); img.width = img.height = 112;
  { const g = img.getContext('2d'); g.fillStyle = '#e9dfd3'; g.fillRect(0, 0, 112, 112);
    for (let y = 0; y < 112; y++) for (let x = 0; x < 112; x++) {
      const r = region(x / 112, y / 112), nz = noise3(x * .15, y * .15, 3) * 18;
      const c = r === 0 ? [233, 223, 211] : r === 2 ? [96, 70, 128] : r === 3 ? [196, 150, 170] : [214, 178, 190];
      g.fillStyle = `rgb(${c[0] + nz | 0},${c[1] + nz | 0},${c[2] + nz | 0})`; g.fillRect(x, y, 1, 1);
    } }
  const photo = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 1.05), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(img), side: THREE.DoubleSide }));
  photo.position.set(0, 1.25, 0); photo.rotation.x = -1.05; one.add(photo);
  const frus = []; [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b]) => frus.push(a * .52, 1.25 + b * .26, -b * .455, a, -.02, -b));
  one.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(frus, 3)), new THREE.LineBasicMaterial({ color: PAL.ink, transparent: true, opacity: .18 })));
  /* the 28×28 latent, one column per position: colour = its first three principal components, height = the first */
  const tiles = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), S.toon(0xffffff), N * N); tiles.instanceMatrix.setUsage(THREE.DynamicDrawUsage); one.add(tiles);
  const REG = [0x3b4460, PAL.sage, PAL.red, PAL.gold].map((h) => new THREE.Color(h)), HREG = [.05, .22, .42, .3];
  const TEX = [0x3b4460, PAL.sage, PAL.red, PAL.gold, 0x6fb3df, 0x8d8a93].map((h) => new THREE.Color(h));
  const T = [];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const u = (i + .5) / N, v = (j + .5) / N, r = region(u, v);
    let h = 0, k = 0; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { h += HREG[region(u + a / N, v + b / N)]; k++; }
    const pcs = new THREE.Color().copy(TEX[(i * 3 + j * 5 + ((i + j) & 1) * 2) % 6]).lerp(REG[r], .18);
    T.push({ x: -1 + 2 * u, z: -1 + 2 * v, a: { c: pcs, h: .05 + (((i + j) & 1) ? .22 : .06) + rnd() * .12 }, b: { c: REG[r].clone().offsetHSL(0, 0, (noise3(i * .3, j * .3, 1)) * .06), h: h / k }, d: Math.hypot(u - .5, v - .5) });
  }
  /* many images: six datasets, tangled before alignment, separated after */
  const DS = [PAL.sage, PAL.gold, PAL.red, PAL.ink, 0x6fb3df, 0x9b8bd0].map((h) => new THREE.Color(h));
  const dots = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.034, 1), S.toon(0xffffff), 6 * 110); dots.instanceMatrix.setUsage(THREE.DynamicDrawUsage); many.add(dots);
  const P = [];
  const centres = [...Array(6)].map((_, k) => { const a = k / 6 * Math.PI * 2; return new THREE.Vector3(Math.cos(a) * .85, (k % 2 ? .35 : -.35), Math.sin(a) * .85); });
  for (let k = 0; k < 6; k++) for (let m = 0; m < 110; m++) {
    const a = new THREE.Vector3(gauss() * .55, gauss() * .45, gauss() * .55).addScaledVector(centres[k], .12);
    const b = centres[k].clone().add(new THREE.Vector3(gauss() * .14, gauss() * .14, gauss() * .14));
    P.push({ a, b, k, d: rnd() });
  }
  dots.count = P.length; P.forEach((p, n) => dots.setColorAt(n, DS[p.k])); dots.instanceColor.needsUpdate = true;
  many.add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(2.3, 1.7, 2.3)), new THREE.LineBasicMaterial({ color: PAL.ink, transparent: true, opacity: .12 })));
  const out = $('tok-out'), bA = $('tok-a'), bB = $('tok-b'), vOne = $('tok-one'), vMany = $('tok-many');
  let aligned = false, since = -9, touched = false, seen = 0;
  const say = () => {
    out.textContent = aligned
      ? 'Aligned to a vision encoder: the latent follows the anatomy, and datasets pull apart.'
      : 'Trained only to reconstruct: the latent encodes local texture, checkerboard-like.';
  };
  const set = (al) => { aligned = al; since = performance.now(); bA.setAttribute('aria-pressed', !al); bB.setAttribute('aria-pressed', al); say(); };
  bA.onclick = () => { touched = true; set(false); }; bB.onclick = () => { touched = true; set(true); };
  const hint = $('fig-tok').querySelector('.hint');
  vOne.onclick = () => { hint.textContent = 'Drag to turn · colour = the latent\'s first three principal components'; one.visible = true; many.visible = false; vOne.setAttribute('aria-pressed', true); vMany.setAttribute('aria-pressed', false); };
  vMany.onclick = () => { hint.textContent = 'Drag to turn · one dot per image, coloured by dataset'; one.visible = false; many.visible = true; vOne.setAttribute('aria-pressed', false); vMany.setAttribute('aria-pressed', true); };
  set(false);
  const dummy = new THREE.Object3D(), col = new THREE.Color();
  S.frame = (t, dt) => {
    seen += dt; if (!touched && seen > 1.6 && !aligned) { touched = true; set(true); }
    const age = (performance.now() - since) / 1000;
    const k = (d) => { const x = reduce ? 1 : Math.max(0, Math.min(1, (age - d * .9) / .5)); const e = x * x * (3 - 2 * x); return aligned ? e : 1 - e; };
    if (one.visible) {
      T.forEach((q, n) => {
        const e = k(q.d), h = mix(q.a.h, q.b.h, e);
        dummy.position.set(q.x, h / 2 - .02, q.z); dummy.scale.set(2 / N * .9, h, 2 / N * .9); dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix(); tiles.setMatrixAt(n, dummy.matrix);
        tiles.setColorAt(n, col.copy(q.a.c).lerp(q.b.c, e));
      });
      tiles.instanceMatrix.needsUpdate = true; tiles.instanceColor.needsUpdate = true;
    } else {
      P.forEach((p, n) => { dummy.position.copy(p.a).lerp(p.b, k(p.d * .6)); dummy.scale.setScalar(1); dummy.updateMatrix(); dots.setMatrixAt(n, dummy.matrix); });
      dots.instanceMatrix.needsUpdate = true;
    }
  };
}

/* ---------- 4 · Trustworthy AI: agents breaking a tiled shield ---------- */
function shield() {
  const S = stage($('fig-shield'), { cam: [0, 0, 5.5], look: [0, -.28, 0], spin: 0, ry: -.3, rx: .06, tilt: [-.45, .45] });
  const AX = ['Robustness', 'Privacy', 'Bias', 'Hallucination'], GOAL = [.94, .86, .81, .74];
  const NOTE = ['94% of correct answers broke', '86% of scenarios leaked', '81% of fairness tests flipped', '74% hallucination rate'];
  const s = .12, R = 3.4, tiles = [];
  for (let q = -14; q <= 14; q++) for (let r = -14; r <= 14; r++) {
    const x = s * Math.sqrt(3) * (q + r / 2), y = -s * 1.5 * r;
    if (Math.abs(x) < s * 1.75 || Math.abs(y) < s * .9) continue;
    const top = 1.15 + .12 * Math.cos(x * 1.2), w = 1.3 * (1 - Math.pow(Math.max(0, (-.25 - y) / 1.55), 1.45));
    if (y > top || Math.abs(x) > w) continue;
    tiles.push({ x, y, sec: y > 0 ? (x < 0 ? 0 : 1) : (x < 0 ? 2 : 3), fail: 0, k: 0, tilt: rnd() - .5 });
  }
  const SIZE = [0, 1, 2, 3].map((i) => tiles.filter((t) => t.sec === i).length);
  const geo = new THREE.CylinderGeometry(s * .92, s * .92, .05, 6).rotateX(Math.PI / 2);
  const mesh = new THREE.InstancedMesh(geo, S.toon(0xffffff), tiles.length); S.pivot.add(mesh);
  const OK = [0x9db096, 0xa8b99f, 0x93a78f, 0xb3c2a7].map((h) => new THREE.Color(h)), BAD = new THREE.Color(PAL.red), tmp = new THREE.Color(), dummy = new THREE.Object3D();
  tiles.forEach((t) => { const d = new THREE.Vector3(t.x, t.y, R).normalize(); t.n = d; t.p = d.clone().multiplyScalar(R).sub(new THREE.Vector3(0, 0, R)); });
  const agents = [];
  for (let a = 0; a < 14; a++) {
    const m = new THREE.Mesh(new THREE.ConeGeometry(.04, .13, 4), S.toon(PAL.red)); S.pivot.add(m);
    agents.push({ m, ang: a / 14 * Math.PI * 2, r: 1.85 + rnd() * .35, z: .7 + rnd() * .4, cool: rnd() * 1.5, from: null, to: null, t: 0, ph: 0 });
  }
  const bars = $('sh-bars');
  bars.innerHTML = AX.map((n, i) => `<div class="rv-b" id="rv-bar${i}"><span>${n}</span><div class="rv-track"><div class="rv-fill" id="rv-fill${i}"></div></div><b id="rv-pct${i}">0%</b></div>`).join('');
  let dyn = false, started = false, hover = -1;
  const ray = new THREE.Raycaster();
  const setMode = (d) => {
    dyn = d; $('sh-dyn').setAttribute('aria-pressed', d); $('sh-static').setAttribute('aria-pressed', !d);
    if (!d) { tiles.forEach((t) => { t.fail = 0; t.aimed = false; }); tiles.filter(() => rnd() < .18).forEach((t) => { t.fail = 1; }); agents.forEach((a) => { a.to = null; a.ph = 0; }); }
  };
  $('sh-static').onclick = () => { started = true; setMode(false); };
  $('sh-dyn').onclick = () => { started = true; setMode(false); setMode(true); };
  setMode(false);
  const share = (i, aimed) => { let n = 0, f = 0; for (const t of tiles) if (t.sec === i) { n++; f += t.fail || (aimed && t.aimed) ? 1 : 0; } return f / n; };
  let seen = 0, tick = 0;
  S.frame = (t, dt) => {
    seen += dt; if (!started && seen > 1.2) { started = true; setMode(true); }
    ray.setFromCamera(S.ndc, S.camera);
    const h = S.over ? ray.intersectObject(mesh)[0] : null; hover = h ? tiles[h.instanceId].sec : -1;
    for (const a of agents) {
      a.ang += dt * .35;
      const home = new THREE.Vector3(Math.cos(a.ang) * a.r, Math.sin(a.ang) * a.r * .8, a.z);
      if (dyn && !a.to) {
        a.cool -= dt;
        if (a.cool <= 0) {
          /* aim where the most is still left to break, unless the pointer picks a quarter */
          const gap = [0, 1, 2, 3].map((i) => GOAL[i] - share(i, true) - .5 / SIZE[i]);
          const open = [0, 1, 2, 3].filter((i) => gap[i] > 0);
          if (open.length) {
            let sec = open[0], w = rnd() * open.reduce((a, i) => a + gap[i], 0);
            for (const i of open) { w -= gap[i]; if (w <= 0) { sec = i; break; } }
            if (open.includes(hover) && rnd() < .8) sec = hover;
            const pool = tiles.filter((q) => q.sec === sec && !q.fail && !q.aimed);
            if (pool.length) { a.to = pool[Math.floor(rnd() * pool.length)]; a.to.aimed = true; a.from = a.m.position.clone(); a.t = 0; a.ph = 1; }
          }
          a.cool = .2 + rnd() * .8;
        }
      }
      if (a.to) {
        a.t += dt / (a.ph === 1 ? .45 : .6);
        const target = a.ph === 1 ? a.to.p.clone().add(a.to.n.clone().multiplyScalar(.08)) : home;
        const k = Math.min(1, a.t), e2 = k * k * (3 - 2 * k);
        a.m.position.lerpVectors(a.from, target, e2);
        a.m.lookAt(target); a.m.rotateX(Math.PI / 2);
        if (k >= 1) { if (a.ph === 1) { a.to.fail = 1; a.to.aimed = false; a.ph = 2; a.from = a.m.position.clone(); a.t = 0; } else { a.to = null; a.ph = 0; } }
      } else {
        a.m.position.lerp(home, Math.min(1, dt * 3));
        a.m.lookAt(0, 0, 0); a.m.rotateX(Math.PI / 2);
      }
      a.m.visible = dyn;
    }
    tiles.forEach((q, i) => {
      q.k += (q.fail - q.k) * Math.min(1, dt * 6);
      const lift = q.sec === hover ? .06 : 0;
      dummy.position.copy(q.p).addScaledVector(q.n, lift - .14 * q.k);
      dummy.lookAt(dummy.position.clone().add(q.n)); dummy.rotateX(q.tilt * .5 * q.k); dummy.rotateY(q.tilt * .35 * q.k);
      dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix);
      tmp.copy(OK[q.sec]).lerp(BAD, q.k); if (q.sec === hover) tmp.lerp(new THREE.Color(0xffffff), .15);
      mesh.setColorAt(i, tmp);
    });
    mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true;
    if ((tick += dt) > .1) {
      tick = 0;
      AX.forEach((_, i) => { const v = share(i); $('fill' + i).style.width = (v * 100).toFixed(1) + '%'; $('pct' + i).textContent = Math.round(v * 100) + '%'; $('bar' + i).classList.toggle('on', i === hover); $('bar' + i).title = NOTE[i]; });
    }
  };
}


/* ---------- the hover popover ---------- */
const AREAS = {
  cardiac: { build: heart, html:
    '<div class="rv-fig" id="rv-fig-heart"><span class="hint rv-hint-pin">Drag to turn · gold frames are the acquired slices</span><span class="hint rv-hint-hover">Click the area to explore it</span></div>' +
    '<p class="rv-cap">Sparse short-axis slices in, a heart of 3D Gaussians out, flowed from noise. Each sample is another plausible heart: it agrees with the slices and differs between them.</p>' +
    '<div class="rv-ctl"><button type="button" id="rv-heart-new">New sample</button><button type="button" id="rv-heart-mean" aria-pressed="false">Mean</button></div>' +
    '<output class="rv-read" id="rv-heart-out"></output>' },
  genai: { build: tumour, html:
    '<div class="rv-fig" id="rv-fig-tumour"><span class="hint rv-hint-pin">Drag to turn · click the brain to plant a seed</span><span class="hint rv-hint-hover">Click the area to explore it</span></div>' +
    '<p class="rv-cap">A biophysical growth model spreads a glioblastoma through the brain, fast along white matter. On MRI only the dense core shows.</p>' +
    '<div class="rv-ctl"><button type="button" id="rv-tum-play" aria-pressed="true">Play</button><button type="button" id="rv-tum-mri" aria-pressed="false">What MRI sees</button>' +
    '<label class="rv-range" for="rv-tum-m"><span>Months</span><input type="range" id="rv-tum-m" min="0" max="24" step="0.1" value="0"></label></div>' +
    '<output class="rv-read" id="rv-tum-out"></output>' },
  token: { build: align, html:
    '<div class="rv-fig" id="rv-fig-tok"><span class="hint rv-hint-pin">Drag to turn · colour = the latent\'s first three principal components</span><span class="hint rv-hint-hover">Click the area to explore it</span></div>' +
    '<p class="rv-cap">A tokenizer decides what a generator gets to work with. Aligned to a vision encoder, its latent stops encoding texture and starts following anatomy.</p>' +
    '<div class="rv-ctl"><button type="button" id="rv-tok-a" aria-pressed="true">Before</button><button type="button" id="rv-tok-b" aria-pressed="false">Aligned</button>' +
    '<span class="rv-sep"></span><button type="button" id="rv-tok-one" aria-pressed="true">One image</button><button type="button" id="rv-tok-many" aria-pressed="false">Many images</button></div>' +
    '<output class="rv-read" id="rv-tok-out"></output>' },
  trust: { build: shield, html:
    '<div class="rv-fig" id="rv-fig-shield"><span class="hint rv-hint-pin">Drag to turn · hover a quarter to aim the agents</span><span class="hint rv-hint-hover">Click the area to explore it</span></div>' +
    '<p class="rv-cap">On a static benchmark the shield looks sound. Adversarial agents break each quarter to the failure rate measured across 15 language models.</p>' +
    '<div class="rv-ctl"><button type="button" id="rv-sh-static" aria-pressed="false">Static benchmark</button><button type="button" id="rv-sh-dyn" aria-pressed="true">Dynamic red-teaming</button></div>' +
    '<div class="rv-bars" id="rv-sh-bars"></div>' }
};

function attach(panel) {
  if (!panel || panel.getAttribute('data-viz')) { return; }
  const grid = panel.querySelector('.research-grid');
  const cards = [...panel.querySelectorAll('.research-card')];
  if (!grid || !cards.length) { return; }
  panel.setAttribute('data-viz', '1');
  const FIG = { cardiac: 'rv-fig-heart', genai: 'rv-fig-tumour', token: 'rv-fig-tok', trust: 'rv-fig-shield' };
  const pops = {}, built = {};
  let open = null, pinned = false, tOpen = 0, tClose = 0;
  const keyOf = (card) => Object.keys(AREAS).find((k) => card.classList.contains('research-card-' + k));
  const centreX = (r) => (r.left + r.right) / 2;

  function pop(key) {
    if (pops[key]) { return pops[key]; }
    const el = document.createElement('div');
    el.className = 'rv-pop'; el.setAttribute('data-area', key); el.setAttribute('aria-hidden', 'true');
    el.innerHTML = '<button type="button" class="rv-close" aria-label="Close">&times;</button>' + AREAS[key].html;
    el.querySelector('.rv-close').addEventListener('click', () => close());
    panel.appendChild(el);
    return (pops[key] = el);
  }

  /* the scene covers the opposite column, so the words being read stay in view */
  function place(el, card) {
    const P = panel.getBoundingClientRect(), G = grid.getBoundingClientRect(), C = card.getBoundingClientRect();
    const left = centreX(C) < centreX(G);
    const other = cards.filter((c) => (centreX(c.getBoundingClientRect()) < centreX(G)) !== left).map((c) => c.getBoundingClientRect());
    const L = Math.min(...other.map((r) => r.left)), R = Math.max(...other.map((r) => r.right));
    const h = Math.min(Math.max(G.height + 70, 440), P.bottom - G.top - 16);
    el.style.left = (L - P.left - 12) + 'px';
    el.style.width = (R - L + 24) + 'px';
    el.style.top = (G.top - P.top - 12) + 'px';
    el.style.height = h + 'px';
  }

  function show(card) {
    const key = keyOf(card); if (!key) { return; }
    if (open && open.key === key) { return; }
    if (open) { hideNow(); }
    const el = pop(key);
    place(el, card);
    el.classList.add('is-open'); el.setAttribute('aria-hidden', 'false');
    if (!built[key]) { built[key] = true; try { AREAS[key].build(); } catch (err) { console.error(err); } }
    requestAnimationFrame(() => el.classList.add('is-shown'));
    panel.classList.add('rv-active'); card.classList.add('rv-on');
    open = { key, el, card };
  }

  function hideNow() {
    if (!open) { return; }
    open.el.classList.remove('is-shown', 'is-open', 'is-pinned'); open.el.setAttribute('aria-hidden', 'true');
    open.card.classList.remove('rv-on'); panel.classList.remove('rv-active', 'rv-pinned');
    open = null; pinned = false;
  }

  function close() {
    if (!open) { return; }
    const o = open;
    o.el.classList.remove('is-shown', 'is-pinned');
    o.card.classList.remove('rv-on'); panel.classList.remove('rv-active', 'rv-pinned');
    open = null; pinned = false;
    setTimeout(() => { if (!o.el.classList.contains('is-shown')) { o.el.classList.remove('is-open'); o.el.setAttribute('aria-hidden', 'true'); } }, 260);
  }

  function pin(card) {
    if (!open || open.card !== card) { show(card); }
    if (!open) { return; }
    pinned = true; open.el.classList.add('is-pinned'); panel.classList.add('rv-pinned');
  }

  const hovering = (e) => e.pointerType === 'mouse' && window.journey && window.journey.mode === 'h';
  cards.forEach((card) => {
    card.addEventListener('pointerenter', (e) => {
      if (!hovering(e) || pinned) { return; }
      clearTimeout(tClose); clearTimeout(tOpen);
      tOpen = setTimeout(() => show(card), open ? 0 : 140);
    });
    card.addEventListener('pointerleave', (e) => {
      if (e.pointerType !== 'mouse' || pinned) { return; }
      clearTimeout(tOpen); tClose = setTimeout(close, 220);
    });
    /* moving across the words turns the scene a little */
    card.addEventListener('pointermove', (e) => {
      if (!open || open.card !== card || pinned) { return; }
      const r = card.getBoundingClientRect(), S = STAGES[FIG[open.key]];
      if (S) { S.nudge((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); }
    });
    card.addEventListener('click', () => {
      if (!window.journey || window.journey.mode !== 'h') { return; }
      if (pinned && open && open.card === card) { close(); return; }
      if (pinned) { hideNow(); }
      clearTimeout(tClose); clearTimeout(tOpen);
      pin(card);
    });
  });
  document.addEventListener('pointerdown', (e) => {
    if (!pinned || !open) { return; }
    if (open.el.contains(e.target) || open.card.contains(e.target)) { return; }
    close();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { close(); } });
  document.addEventListener('journey:arrive', (e) => { if (!e.detail || e.detail.id !== 'research') { hideNow(); } });
  document.addEventListener('journey:modechange', hideNow);
  addEventListener('resize', () => { if (open) { place(open.el, open.card); } });
}

window.researchViz = { attach };
})();
