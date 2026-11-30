/* ============================================================
   The Formula Student car under About, in 3D.

   A driverless car, because that is the team Niklas led: no one in the
   cockpit, a LiDAR on the front wing, a stereo camera on the roll hoop and
   the yellow autonomous-system light pulsing "AS Driving". Built here from
   primitives (no CAD, no model file) so it stays an original drawing in the
   site's own palette: gloss-black body, cream edges, red accents.

   Loaded lazily by journey.js on the desktop journey only, and it draws
   only while the canvas is actually on screen.
   ============================================================ */
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js';

const INK = 0xECE5D8;
const RED = 0xC8462F;

/* ---------- geometry helpers ---------- */

/* a superellipse point: n=2 is an ellipse, larger n squares it off */
function se(t, n) {
    const c = Math.cos(t), s = Math.sin(t);
    return [Math.sign(c) * Math.pow(Math.abs(c), 2 / n), Math.sign(s) * Math.pow(Math.abs(s), 2 / n)];
}

/* Sweep superellipse cross-sections along x. Each section is
   {x, w, h, yb (bottom), z (centre), n}. a0..a1 trims the sweep to a strip
   of the circumference (pinstripes); `off` pushes it out from the skin. */
function loft(sections, o = {}) {
    const seg = o.seg || 36;
    const a0 = o.a0 ?? 0, a1 = o.a1 ?? Math.PI * 2;
    const closed = a1 - a0 > Math.PI * 1.999;
    const ring = closed ? seg : seg + 1;
    const off = o.off || 0;
    const pos = [], idx = [];
    for (const s of sections) {
        const hw = s.w / 2 + off, hh = s.h / 2 + off, cy = s.yb + s.h / 2, cz = s.z || 0;
        for (let j = 0; j < ring; j++) {
            const [u, v] = se(a0 + (a1 - a0) * j / seg, s.n || 3);
            pos.push(s.x, cy + v * hh, cz + u * hw);
        }
    }
    const cols = closed ? ring : ring - 1;
    for (let i = 0; i < sections.length - 1; i++) {
        for (let j = 0; j < cols; j++) {
            const a = i * ring + j, b = (i + 1) * ring + j;
            const c = (i + 1) * ring + (j + 1) % ring, d = i * ring + (j + 1) % ring;
            /* sections run nose-to-tail (x decreasing), so wind the other way */
            idx.push(a, c, b, a, d, c);
        }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
}

/* a flat cap over one end section (its own vertices, so the edge stays crisp) */
function cap(s, facing, seg = 36) {
    const hw = s.w / 2, hh = s.h / 2, cy = s.yb + s.h / 2, cz = s.z || 0;
    const pos = [s.x, cy, cz], idx = [];
    for (let j = 0; j < seg; j++) {
        const [u, v] = se(Math.PI * 2 * j / seg, s.n || 3);
        pos.push(s.x, cy + v * hh, cz + u * hw);
    }
    for (let j = 0; j < seg; j++) {
        const p = 1 + j, q = 1 + (j + 1) % seg;
        if (facing > 0) { idx.push(0, q, p); } else { idx.push(0, p, q); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
}

/* the top of a lofted body at (x, z): used to sit the cockpit rim on the skin */
function skinTop(sections, x, z) {
    let i = 0;
    while (i < sections.length - 2 && sections[i + 1].x > x) { i++; }
    const A = sections[i], B = sections[i + 1];
    const t = Math.min(1, Math.max(0, (A.x - x) / (A.x - B.x)));
    const lerp = (k) => A[k] + (B[k] - A[k]) * t;
    const w = lerp('w'), h = lerp('h'), yb = lerp('yb'), n = lerp('n');
    const u = Math.min(1, Math.abs(z) / (w / 2));
    return yb + h / 2 + Math.pow(1 - Math.pow(u, n), 1 / n) * h / 2;
}

/* An inverted cambered airfoil (NACA-ish 6% camber, 11% thick), leading
   edge at the origin, chord running back along -x. Downforce wings are
   upside-down aircraft wings, so the camber bows downward. */
function airfoil(chord, thick = 0.11) {
    const m = 0.06, p = 0.4, N = 14;
    const up = [], lo = [];
    for (let i = 0; i <= N; i++) {
        const x = (1 - Math.cos(Math.PI * i / N)) / 2;
        const yt = 5 * thick * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1015 * x ** 4);
        const yc = x < p ? m / (p * p) * (2 * p * x - x * x) : m / ((1 - p) ** 2) * (1 - 2 * p + 2 * p * x - x * x);
        up.push([x, -yc + yt]);
        lo.push([x, -yc - yt]);
    }
    const pts = [];
    for (let i = N; i >= 0; i--) { pts.push(new THREE.Vector2(-up[i][0] * chord, up[i][1] * chord)); }
    for (let i = 1; i < N; i++) { pts.push(new THREE.Vector2(-lo[i][0] * chord, lo[i][1] * chord)); }
    return new THREE.Shape(pts);
}

/* a wing element spanning z in [z0, z1], leading edge at (x, y), tilted
   so the trailing edge rises by `aoa` degrees */
function wing(chord, z0, z1, x, y, aoa) {
    const g = new THREE.ExtrudeGeometry(airfoil(chord), { depth: z1 - z0, bevelEnabled: false, curveSegments: 1 });
    g.rotateZ(-aoa * Math.PI / 180);
    g.translate(x, y, z0);
    return g;
}

/* a thin plate in the x-y plane from an outline, centred on z */
function plate(points, z, thick) {
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(points.map(p => new THREE.Vector2(p[0], p[1]))),
        { depth: thick, bevelEnabled: false, curveSegments: 6 });
    g.translate(0, 0, z - thick / 2);
    return g;
}

const UP = new THREE.Vector3(0, 1, 0);
function rod(a, b, r, mat) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
    const d = B.clone().sub(A);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), 8, 1), mat);
    m.position.copy(A).add(B).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(UP, d.normalize());
    return m;
}

function tube(points, r, mat, closed = false) {
    const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)), closed);
    return new THREE.Mesh(new THREE.TubeGeometry(curve, closed ? 48 : 32, r, 8, closed), mat);
}

/* ---------- the car ---------- */

function buildCar() {
    const car = new THREE.Group();
    const anim = { wheels: [], lidar: null, assi: null };

    /* Matte throughout, like the planets and the rocket: no clearcoat, no
       metal, faint reflections — the soft lights do the shading. */
    const matte = (color, rough = 0.9, extra = {}) =>
        new THREE.MeshStandardMaterial(Object.assign({ color, roughness: rough, metalness: 0, envMapIntensity: 0.35 }, extra));
    const M = {
        paint: matte(0x2b2833, 0.86),
        carbon: matte(0x211f27, 0.92),
        plate: matte(0x1e1c24, 0.92, { side: THREE.DoubleSide }),
        hole: matte(0x060608, 1, { side: THREE.DoubleSide, envMapIntensity: 0 }),
        red: matte(RED, 0.82),
        ink: matte(INK, 0.8),
        steel: matte(0xc2baab, 0.7),
        rim: matte(0x8f8c93, 0.65, { side: THREE.DoubleSide }),
        rubber: matte(0x17171a, 0.97, { side: THREE.DoubleSide }),
        glass: matte(0x14161c, 0.55),
        assi: matte(0x3a2a08, 0.6, { emissive: 0xffb428, emissiveIntensity: 1.6 }),
        edge: new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity: 0.55 })
    };
    const add = (g, mat, edges) => {
        const mesh = new THREE.Mesh(g, mat);
        car.add(mesh);
        if (edges) { car.add(new THREE.LineSegments(new THREE.EdgesGeometry(g, edges), M.edge)); }
        return mesh;
    };

    /* monocoque, nose to tail */
    const MONO = [
        { x: 1.34, w: 0.05, h: 0.04, yb: 0.215, n: 2.2 },
        { x: 1.27, w: 0.15, h: 0.12, yb: 0.19, n: 2.4 },
        { x: 1.10, w: 0.25, h: 0.21, yb: 0.16, n: 2.6 },
        { x: 0.86, w: 0.33, h: 0.29, yb: 0.13, n: 2.8 },
        { x: 0.60, w: 0.40, h: 0.37, yb: 0.10, n: 3.0 },
        { x: 0.34, w: 0.46, h: 0.43, yb: 0.08, n: 3.4 },
        { x: 0.05, w: 0.50, h: 0.45, yb: 0.07, n: 3.8 },
        { x: -0.30, w: 0.52, h: 0.45, yb: 0.07, n: 3.8 },
        { x: -0.55, w: 0.50, h: 0.42, yb: 0.07, n: 3.4 },
        { x: -0.80, w: 0.42, h: 0.35, yb: 0.08, n: 3.0 },
        { x: -1.00, w: 0.30, h: 0.27, yb: 0.10, n: 2.8 },
        { x: -1.10, w: 0.18, h: 0.18, yb: 0.13, n: 2.6 }
    ];
    add(loft(MONO), M.paint);
    add(cap(MONO[MONO.length - 1], -1), M.carbon, 30);

    /* red pinstripes along both flanks, nose to cockpit */
    const stripe = MONO.slice(0, 7);
    for (const side of [1, -1]) {
        const mid = side > 0 ? 0.32 : Math.PI - 0.32;
        add(loft(stripe, { a0: mid - 0.07, a1: mid + 0.07, seg: 3, off: 0.003 }), M.red);
    }

    /* cockpit: a recessed opening with a rim that hugs the skin */
    const CX = 0.02, RX = 0.30, RZ = 0.185, rimPts = [];
    for (let k = 0; k < 28; k++) {
        const a = Math.PI * 2 * k / 28;
        const x = CX + Math.cos(a) * RX, z = Math.sin(a) * RZ;
        rimPts.push([x, skinTop(MONO, x, z) + 0.006, z]);
    }
    car.add(tube(rimPts, 0.014, M.carbon, true));
    {
        const pos = [CX - 0.04, 0.36, 0], idx = [];
        for (const p of rimPts) { pos.push(p[0], p[1] - 0.004, p[2]); }
        for (let k = 0; k < rimPts.length; k++) { idx.push(0, 1 + k, 1 + (k + 1) % rimPts.length); }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setIndex(idx);
        g.computeVertexNormals();
        add(g, M.hole);
    }
    /* the empty seat's headrest and the wheel nobody is holding */
    add(loft([
        { x: -0.20, w: 0.20, h: 0.08, yb: 0.50, n: 3 },
        { x: -0.24, w: 0.24, h: 0.15, yb: 0.50, n: 3 },
        { x: -0.33, w: 0.24, h: 0.17, yb: 0.49, n: 3 },
        { x: -0.36, w: 0.20, h: 0.12, yb: 0.49, n: 3 }
    ], { seg: 24 }), M.carbon);
    const steer = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.011, 6, 24), M.carbon);
    steer.position.set(0.22, 0.555, 0);
    steer.rotation.set(0, Math.PI / 2, 0.45);
    car.add(steer);

    /* sidepods with dark intakes */
    for (const side of [1, -1]) {
        const SP = [
            { x: 0.24, w: 0.21, h: 0.22, yb: 0.10, z: side * 0.385, n: 4 },
            { x: 0.12, w: 0.24, h: 0.27, yb: 0.085, z: side * 0.39, n: 4 },
            { x: -0.20, w: 0.25, h: 0.28, yb: 0.08, z: side * 0.39, n: 4 },
            { x: -0.46, w: 0.22, h: 0.21, yb: 0.08, z: side * 0.375, n: 3.5 },
            { x: -0.64, w: 0.14, h: 0.11, yb: 0.09, z: side * 0.35, n: 3 }
        ];
        add(loft(SP, { seg: 32 }), M.paint);
        add(cap(SP[0], 1, 32), M.hole, 30);
        add(cap(SP[SP.length - 1], -1, 32), M.carbon);
        /* red line along the pod's upper outer shoulder */
        const a = side > 0 ? 0.55 : Math.PI - 0.55;
        add(loft(SP.slice(0, 4), { a0: a - 0.05, a1: a + 0.05, seg: 2, off: 0.003 }), M.red);
    }

    /* floor and diffuser with strakes */
    {
        const g = new THREE.BoxGeometry(1.42, 0.012, 1.04);
        g.translate(0.01, 0.056, 0);
        add(g, M.carbon, 30);
        const d = new THREE.BoxGeometry(0.48, 0.012, 0.84);
        d.translate(-0.24, 0, 0);
        d.rotateZ(-0.30);
        d.translate(-0.70, 0.056, 0);
        add(d, M.carbon, 30);
        for (const z of [-0.42, -0.14, 0.14, 0.42]) {
            add(plate([[-0.70, 0.06], [-1.16, 0.20], [-1.16, 0.08], [-0.80, 0.06]], z, 0.008), M.carbon, 30);
        }
    }

    /* rear wing: three elements cascading up, red gurney, big endplates */
    const RW = 0.50;
    add(wing(0.36, -RW, RW, -0.96, 0.86, 7), M.carbon, 28);
    add(wing(0.24, -RW, RW, -1.20, 0.98, 24), M.carbon, 28);
    add(wing(0.17, -RW, RW, -1.34, 1.09, 40), M.carbon, 28);
    {
        const g = new THREE.BoxGeometry(0.012, 0.03, RW * 2);
        g.translate(-1.468, 1.215, 0);
        add(g, M.red);
    }
    const EP_R = [[-0.93, 0.76], [-0.94, 1.00], [-1.05, 1.23], [-1.49, 1.23], [-1.49, 0.90], [-1.30, 0.76]];
    for (const side of [1, -1]) { add(plate(EP_R, side * (RW + 0.006), 0.012), M.plate, 25); }
    for (const z of [-0.14, 0.14]) {
        car.add(rod([-0.86, 0.40, z], [-1.06, 0.84, z], 0.016, M.carbon));
    }

    /* front wing: full-span main plane, flaps only outboard of the nose */
    const FW = 0.70;
    add(wing(0.38, -FW, FW, 1.62, 0.078, 3), M.carbon, 28);
    for (const side of [1, -1]) {
        const z0 = side > 0 ? 0.27 : -FW, z1 = side > 0 ? FW : -0.27;
        add(wing(0.22, z0, z1, 1.34, 0.135, 17), M.carbon, 28);
        add(wing(0.15, z0, z1, 1.19, 0.205, 32), M.carbon, 28);
        const g = new THREE.BoxGeometry(0.01, 0.022, z1 - z0);
        g.translate(1.063, 0.296, (z0 + z1) / 2);
        add(g, M.red);
        add(plate([[1.66, 0.04], [1.65, 0.14], [1.42, 0.25], [1.12, 0.32], [1.05, 0.32], [1.05, 0.04]], side * (FW + 0.006), 0.012), M.plate, 25);
    }
    for (const z of [-0.07, 0.07]) {
        car.add(rod([1.18, 0.19, z], [1.36, 0.10, z * 1.3], 0.012, M.carbon));
    }

    /* LiDAR on the front wing, spinning */
    {
        const lidar = new THREE.Group();
        lidar.position.set(1.50, 0.155, 0);
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.09, 28), M.glass);
        const capT = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.054, 0.016, 28), M.ink);
        capT.position.y = 0.045;
        const capB = capT.clone();
        capB.position.y = -0.045;
        const dot = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.03, 0.02), M.red);
        dot.position.set(0.053, 0, 0);
        lidar.add(body, capT, capB, dot);
        car.add(lidar);
        anim.lidar = lidar;
    }

    /* roll hoops, braces, stereo camera and the AS light */
    const hoop = [];
    for (let k = 0; k <= 12; k++) {
        const a = Math.PI * k / 12;
        hoop.push([-0.37 - 0.03 * Math.sin(a), 0.44 + 0.55 * Math.pow(Math.sin(a), 0.6), -Math.cos(a) * 0.21]);
    }
    car.add(tube(hoop, 0.019, M.steel));
    const fhoop = [];
    for (let k = 0; k <= 10; k++) {
        const a = Math.PI * k / 10;
        fhoop.push([0.33, 0.47 + 0.14 * Math.pow(Math.sin(a), 0.7), -Math.cos(a) * 0.19]);
    }
    car.add(tube(fhoop, 0.014, M.steel));
    for (const z of [-0.09, 0.09]) {
        car.add(rod([-0.40, 0.95, z], [-0.82, 0.45, z * 1.5], 0.012, M.steel));
    }
    {
        const cam = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.045, 0.17), M.carbon);
        cam.position.set(-0.37, 1.035, 0);
        car.add(cam);
        for (const z of [-0.055, 0.055]) {
            const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.012, 16), M.glass);
            lens.rotation.z = Math.PI / 2;
            lens.position.set(-0.335, 1.035, z);
            car.add(lens);
            const ring = new THREE.Mesh(new THREE.TorusGeometry(0.017, 0.003, 6, 18), M.ink);
            ring.rotation.y = Math.PI / 2;
            ring.position.set(-0.329, 1.035, z);
            car.add(ring);
        }
        const assi = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.035, 0.07), M.assi);
        assi.position.set(-0.43, 1.03, 0);
        car.add(assi);
        anim.assi = M.assi;
    }

    /* wheels, suspension, calipers */
    const R = 0.23, HW = 0.10, RI = 0.14, RC = 0.045;
    const prof = [];
    prof.push(new THREE.Vector2(RI, -HW + 0.01));
    for (let k = 0; k <= 6; k++) {
        const a = -Math.PI / 2 + (Math.PI / 2) * k / 6;
        prof.push(new THREE.Vector2(R - RC + Math.cos(a) * RC, -HW + RC + Math.sin(a) * RC));
    }
    for (let k = 0; k <= 6; k++) {
        const a = (Math.PI / 2) * k / 6;
        prof.push(new THREE.Vector2(R - RC + Math.cos(a) * RC, HW - RC + Math.sin(a) * RC));
    }
    prof.push(new THREE.Vector2(RI, HW - 0.01));
    const tyreG = new THREE.LatheGeometry(prof, 48);
    tyreG.rotateX(Math.PI / 2);
    const barrelG = new THREE.CylinderGeometry(RI, RI, HW * 1.8, 32, 1, true);
    barrelG.rotateX(Math.PI / 2);
    const stripeG = new THREE.TorusGeometry(0.19, 0.0045, 6, 64);
    const hubG = new THREE.CylinderGeometry(0.03, 0.034, 0.04, 16);
    hubG.rotateX(Math.PI / 2);
    const spokeG = new THREE.BoxGeometry(0.022, 0.11, 0.014);
    spokeG.translate(0, 0.07, 0);
    const caliperG = new THREE.TorusGeometry(0.105, 0.02, 6, 10, 1.0);

    for (const fx of [0.78, -0.78]) {
        for (const side of [1, -1]) {
            const wz = side * 0.62;
            const spin = new THREE.Group();
            spin.position.set(fx, R, wz);
            spin.add(new THREE.Mesh(tyreG, M.rubber));
            spin.add(new THREE.Mesh(barrelG, M.rim));
            const st = new THREE.Mesh(stripeG, M.red);
            st.position.z = side * (HW + 0.002);
            spin.add(st);
            const face = side * (HW * 0.75);
            const hub = new THREE.Mesh(hubG, M.red);
            hub.position.z = face;
            spin.add(hub);
            for (let k = 0; k < 5; k++) {
                const sp = new THREE.Mesh(spokeG, M.rim);
                sp.rotation.z = Math.PI * 2 * k / 5;
                sp.position.z = face;
                spin.add(sp);
            }
            car.add(spin);
            anim.wheels.push(spin);

            const cal = new THREE.Mesh(caliperG, M.red);
            cal.position.set(fx, R, wz - side * 0.03);
            cal.rotation.z = fx > 0 ? 0.35 : 1.9;
            car.add(cal);

            /* double wishbones, push rod, tie rod */
            const cw = fx > 0 ? 0.16 : 0.21;
            const fore = fx > 0 ? 0.17 : 0.18, aft = fx > 0 ? 0.16 : 0.17;
            const s = side;
            car.add(rod([fx + fore, 0.36, s * cw], [fx, 0.34, s * 0.50], 0.009, M.steel));
            car.add(rod([fx - aft, 0.38, s * (cw + 0.03)], [fx, 0.34, s * 0.50], 0.009, M.steel));
            car.add(rod([fx + fore, 0.15, s * (cw - 0.02)], [fx, 0.12, s * 0.51], 0.009, M.steel));
            car.add(rod([fx - aft, 0.13, s * (cw + 0.02)], [fx, 0.12, s * 0.51], 0.009, M.steel));
            car.add(rod([fx, 0.14, s * 0.48], [fx - 0.04 * Math.sign(fx), 0.43, s * (cw + 0.01)], 0.008, M.steel));
            car.add(rod([fx + 0.08, 0.22, s * cw], [fx + 0.08, 0.22, s * 0.50], 0.007, M.steel));
            const up = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.08, 12), M.steel);
            up.rotation.x = Math.PI / 2;
            up.position.set(fx, R, s * 0.50);
            car.add(up);
        }
    }

    return { car, anim };
}

/* a dark studio with three soft boxes, for the paint to reflect: a warm
   overhead, a cool strip behind, and a low ember from where Mars hangs */
function studio(renderer) {
    const s = new THREE.Scene();
    s.add(new THREE.Mesh(new THREE.SphereGeometry(12, 24, 12),
        new THREE.MeshBasicMaterial({ color: 0x07070b, side: THREE.BackSide })));
    const box = (w, h, color, k, x, y, z) => {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
            new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide }));
        m.position.set(x, y, z);
        m.lookAt(0, 0, 0);
        s.add(m);
    };
    box(9, 3.5, 0xfff4e6, 2.6, 0.5, 8, 2.5);
    box(2.2, 7, 0xa9c4ff, 1.8, -7.5, 2, -4);
    box(4, 2.5, 0xff7a4f, 0.9, 7, -1.5, 4);
    box(3, 1.2, 0xffffff, 1.2, -3, 3, 8);
    const pm = new THREE.PMREMGenerator(renderer);
    const tex = pm.fromScene(s, 0.035).texture;
    pm.dispose();
    return tex;
}

/* ---------- mount ---------- */

export function mount(el, opts = {}) {
    const canvas = document.createElement('canvas');
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
    renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.25;

    const scene = new THREE.Scene();
    scene.environment = studio(renderer);
    const key = new THREE.DirectionalLight(0xfff1e0, 2.2);
    key.position.set(2, 4, 3);
    const rim = new THREE.DirectionalLight(0x9fc0ff, 1.8);
    rim.position.set(-3, 2, -4);
    const ember = new THREE.DirectionalLight(0xff6a3d, 0.75);
    ember.position.set(4, -1, 1);
    scene.add(key, rim, ember, new THREE.HemisphereLight(0x5a6078, 0x141016, 0.9));

    const { car, anim } = buildCar();
    car.position.set(-0.08, -0.62, 0);
    const float = new THREE.Group();
    float.add(car);
    float.rotation.order = 'YXZ';
    scene.add(float);

    const camera = new THREE.PerspectiveCamera(26, 1.5, 0.1, 50);
    camera.position.set(0, 1.5, 5.85);
    camera.lookAt(0, 0.02, 0);

    el.appendChild(canvas);

    function size() {
        const w = el.clientWidth || 360, h = el.clientHeight || 240;
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
    }
    size();

    /* weightless: a slow turntable spin with a gentle tumble on top, and a
       nudge of extra spin whenever the journey flies past */
    const BASE = Math.PI * 2 / 24;   /* one turn every 24 s */
    let t = opts.t0 ?? 7.5, yaw = opts.yaw0 ?? 0.55, boost = 0;
    function pose(dt) {
        const v = opts.velocity ? opts.velocity() : 0;
        boost += (Math.min(2.4, v * 0.05) - boost) * Math.min(1, dt * (v > boost ? 3 : 0.6));
        yaw += (BASE + boost) * dt;
        float.rotation.y = yaw;
        float.rotation.z = 0.13 * Math.sin(t * 0.29);          /* pitch */
        float.rotation.x = 0.09 * Math.sin(t * 0.21 + 1.3);    /* roll */
        float.position.y = 0.05 * Math.sin(t * 0.45);
        for (const w of anim.wheels) { w.rotation.z -= dt * 1.4; }
        anim.lidar.rotation.y += dt * 5;
        const pulse = 0.5 + 0.5 * Math.sin(t * Math.PI * 2 * 0.9);
        anim.assi.emissiveIntensity = 0.5 + 2.2 * Math.pow(pulse, 3);
    }

    let raf = 0, last = 0, onScreen = false, pageVisible = !document.hidden, alive = true;
    /* ~30 fps while it only turns (half a degree a frame — plenty), the
       display's own rate while a flight has it spinning fast */
    function frame(now) {
        raf = requestAnimationFrame(frame);
        const gap = (now - last) / 1000 || 0;
        if (gap < (boost > 0.3 ? 0 : 1 / 32)) { return; }
        const dt = Math.min(0.05, gap);
        last = now;
        t += dt;
        pose(dt);
        renderer.render(scene, camera);
    }
    function sync() {
        const run = alive && onScreen && pageVisible;
        if (run && !raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
        if (!run && raf) { cancelAnimationFrame(raf); raf = 0; }
    }

    const io = new IntersectionObserver((es) => {
        onScreen = es[es.length - 1].isIntersecting;
        sync();
    });

    /* Compile the shaders in the background where the driver allows it, so
       the first frame cannot stall a flight that happens to be under way;
       only then draw, fade in, and start watching for the car on screen. */
    function first() {
        if (!alive) { return; }
        pose(0);
        renderer.render(scene, camera);
        el.classList.add('is-ready');
        if (!opts.manual) { io.observe(el); }
    }
    if (renderer.compileAsync && !opts.manual) { renderer.compileAsync(scene, camera).then(first, first); }
    else { first(); }
    const onVis = () => { pageVisible = !document.hidden; sync(); };
    document.addEventListener('visibilitychange', onVis);
    let rt = 0;
    const onResize = () => { clearTimeout(rt); rt = setTimeout(() => { size(); if (!raf) { renderer.render(scene, camera); } }, 150); };
    window.addEventListener('resize', onResize);

    return {
        /* for tests: render one still at time t and yaw */
        still(tt, yy) { t = tt; yaw = yy; pose(0); renderer.render(scene, camera); },
        destroy() {
            alive = false; sync(); io.disconnect();
            document.removeEventListener('visibilitychange', onVis);
            window.removeEventListener('resize', onResize);
            renderer.dispose();
            canvas.remove();
        }
    };
}

/* journey.js adds this module only after it marked the host it wants filled */
const host = document.querySelector('.jp-racecar[data-car="loading"]');
if (host) {
    try {
        mount(host, { velocity: () => (window.journey && window.journey.velocity ? window.journey.velocity() : 0) });
        host.setAttribute('data-car', '3d');
    } catch (e) {
        host.dispatchEvent(new CustomEvent('racecar:fail'));
    }
}
