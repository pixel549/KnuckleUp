/* KNUCKLE UP 3D — vertical slice: "The Bathroom"
   Two fingers. One fingerboard. An enormous bathroom. */
'use strict';
(function () {
const T3 = THREE;
const TAU = Math.PI * 2;
const STACK_ANGLE = 70 * Math.PI / 180; // land within 20deg of fully sideways and you stack
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const sgn = v => v < 0 ? -1 : 1;
const rand = (a, b) => a + Math.random() * (b - a);
const fmt = n => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const ease = t => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const wrapA = a => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };

/* ================= canvases ================= */
const glc = document.getElementById('gl'), hud = document.getElementById('hud'), ctx = hud.getContext('2d');
let W = 0, H = 0, DPR = 1, UI = 1, MIN = 1;
const renderer = new T3.WebGLRenderer({ canvas: glc, antialias: true, powerPreference: 'high-performance' });
renderer.setClearColor(0x2b1d4a);
function resize() {
  W = window.innerWidth; H = window.innerHeight; MIN = Math.min(W, H);
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(W, H, false); glc.style.width = W + 'px'; glc.style.height = H + 'px';
  hud.width = Math.round(W * DPR); hud.height = Math.round(H * DPR); hud.style.width = W + 'px'; hud.style.height = H + 'px';
  UI = clamp(Math.min(W / 800, H / 400), 0.7, 1.6);
  if (camera) { camera.aspect = W / H; camera.updateProjectionMatrix(); }
}
let camera = null;

/* ================= tuning ================= */
const G = 12;               // gravity (board lengths / s^2)
const GROUND_DRAG_BASE = 0.28, GROUND_DRAG_QUAD = 0.0055, SIDE_DRIFT_DAMP = 2.2, RAIL_DRAG = 0.35;
const KICK = 2.6, KICK_MAX_SPD = 11, FLOW_MAX = 7, FLOW_GAP = 0.65;   // rapid swipes build 'flow' = bigger kicks + a higher speed cap
const POP_MIN = 3.4, POP_MAX = 9.2, CHARGE_T = 0.8;                  // tap = little hop, full hold = big air
const popV = c => POP_MIN + (POP_MAX - POP_MIN) * clamp(c, 0, 1);
const FOCUS_CD = 4, FOCUS_WIN = 0.06, FOCUS_REAL = 3.4, FOCUS_PERF = 0.22; // FOCUS_PERF: release window (s) right after the charge ring fills              // focus: release-on-beat slow-mo (cooldown s, half-window s, target real-time air s)
const RUN_TIME = 120, COMBO_GRACE = 1.2;
let gameMode = 'timed';
const ROOM_X = 62, ROOM_Z = 46;

/* ================= level heightfield ================= */
// every shape returns a height or -Infinity; the world height is the max (floor = 0)
const shapes = [];
let activeLevel = 0, BUILD_LVL = 0, OX = 0, OZ = 0, activeShapes = shapes;
const levelBounds = () => LEVELS[activeLevel].bounds;
const inLevelBounds = (x,z,margin=0) => { const b=levelBounds(); return x>=b[0]-margin&&x<=b[1]+margin&&z>=b[2]-margin&&z<=b[3]+margin; };
function addShape(s) { s.lvl = BUILD_LVL; shapes.push(s); return s; }
function box(x0, x1, z0, z1, h, opts) { const s = Object.assign({ kind: 'box', x0, x1, z0, z1, h }, opts || {}); s.fn = (x, z) => (x >= x0 && x <= x1 && z >= z0 && z <= z1) ? h : -Infinity; return addShape(s); }
// ramp along x: dir +1 rises toward +x, -1 rises toward -x. f(d) where d = distance from the low end
function rampX(xa, xb, z0, z1, dir, f, opts) {
  const L = xb - xa, s = Object.assign({ kind: 'ramp', xa, xb, z0, z1, dir, f, L }, opts || {});
  s.fn = (x, z) => { if (x < xa || x > xb || z < z0 || z > z1) return -Infinity; const d = dir > 0 ? x - xa : xb - x; return f(d); };
  if (s.vert) s.vertAt = (x, z) => dir > 0 ? [1, 0, xb - x, xb, z] : [-1, 0, x - xa, xa, z];
  return addShape(s);
}
// ramp along z: dir +1 rises toward +z
function rampZ(za, zb, x0, x1, dir, f, opts) {
  const L = zb - za, s = Object.assign({ kind: 'rampz', za, zb, x0, x1, dir, f, L }, opts || {});
  s.fn = (x, z) => { if (z < za || z > zb || x < x0 || x > x1) return -Infinity; const d = dir > 0 ? z - za : zb - z; return f(d); };
  if (s.vert) s.vertAt = (x, z) => dir > 0 ? [0, 1, zb - z, x, zb] : [0, -1, z - za, x, za];
  return addShape(s);
}
function hInfo(x, z) {
  if (!inLevelBounds(x,z)) return [0,null];
  let h = 0, sh = null;
  for (let i = 0; i < activeShapes.length; i++) { const v = activeShapes[i].fn(x, z); if (v > h) { h = v; sh = activeShapes[i]; } }
  return [h, sh];
}
function Hgt(x, z) { if (!inLevelBounds(x,z)) return 0; let h = 0; for (let i = 0; i < activeShapes.length; i++) { const v = activeShapes[i].fn(x, z); if (v > h) h = v; } return h; }
function grad(x, z) { const e = 0.04; return [(Hgt(x + e, z) - Hgt(x - e, z)) / (2 * e), (Hgt(x, z + e) - Hgt(x, z - e)) / (2 * e)]; }

// --- layout (x: -60..60, z: -45..45) ---
const START = { x: -51, z: 35, fa: Math.PI / 2 };
const HAMPER = box(-57, -44, 28, 42, 8, { name: 'Hamper' });
const HILL = rampX(-44, -14, 30, 40, -1, d => 8 * (1 - Math.cos(Math.PI * d / 30)) / 2, { name: 'Towel Hill' });
const KICKER = rampX(-8, -3, 31, 39, 1, d => 2.0 * Math.pow(d / 5, 2), { name: 'Toothpaste' });
const QPR = 5, QPH = 4.2, QPD = Math.sqrt(2 * QPR * QPH - QPH * QPH), QPf = d => QPR - Math.sqrt(Math.max(0, QPR * QPR - Math.min(d, QPD) * Math.min(d, QPD)));
const QP_R = rampX(41.75 - QPD, 41.75, -40, 20, 1, QPf, { vert: 1, name: 'Bath Mat' });
const TUB = box(41.75, 60, -44, 20, 4.2, { name: 'Bathtub' });
const QP_L = rampX(-41.75, -41.75 + QPD, -40, 0, -1, QPf, { vert: -1, name: 'Vanity' });
const VANITY = box(-60, -41.75, -44, 0, 4.2, { name: 'Vanity' });
const FUN_UP = rampX(10, 16, -5, 5, 1, d => 2.2 * (0.5 - 0.5 * Math.cos(Math.PI * d / 6)), { name: 'Tissue Box' });
const FUN = box(16, 24, -5, 5, 2.2, { name: 'Tissue Box' });
const FUN_DN = rampX(24, 30, -5, 5, -1, d => 2.2 * (0.5 - 0.5 * Math.cos(Math.PI * d / 6)), { name: 'Tissue Box' });
// Upper transfer line: a broad launch ramp, deck and return to the bathtub rim.
const UPRAMP = rampX(30, 40, -14, -2, 1, d => 6.5 * d / 10, { name: 'Upper Transfer' });
const UPPER = box(40, 50, -14, -2, 6.5, { name: 'Upper Deck' });
const DOWNRAMP = rampX(50, 60, -14, -2, -1, d => 4.2 + 2.3 * d / 10, { name: 'Tub Transfer' });
const HUMP = rampX(-19, -11, -24, -16, 1, d => 2.6 * Math.pow(Math.sin(Math.PI * d / 8), 2), { name: 'Loo Roll' });
const COUNTER_UP=rampX(-14,-7,-38,-30,1,d=>3.8*d/7,{name:'Counter Transfer'}), COUNTER=box(-7,8,-38,-30,3.8,{name:'Countertop'});
const SHOWER_UP=rampX(34,43,-40,-32,1,d=>4.8*d/9,{name:'Shower Lip Transfer'}), SHOWER_LIP=box(43,60,-40,-32,4.8,{name:'Shower Lip'});
const SHOWER_STEP=rampX(43,49,-31,-25,1,d=>2.8*d/6,{name:'Shower Step'}), SHOWER_DECK=box(49,60,-31,-25,2.8,{name:'Shower Deck'});
const BATH_SHELF_UP=rampX(-43,-35,-15,-5,1,d=>2.8*d/8,{name:'Vanity Shelf Transfer'}), BATH_SHELF=box(-35,-24,-15,-5,2.8,{name:'Vanity Shelf'}), BATH_SHELF_DN=rampX(-24,-16,-15,-5,-1,d=>2.8*d/8,{name:'Vanity Shelf Return'});
const TOWEL_UP=rampX(-6,2,12,20,1,d=>2.2*d/8,{name:'Folded Towel Rise'}), TOWEL_DECK=box(2,10,12,20,2.2,{name:'Folded Towels'}), TOWEL_DN=rampX(10,18,12,20,-1,d=>2.2*d/8,{name:'Folded Towel Drop'});
const BATHMAT_UP=rampX(28,36,12,22,1,d=>3*d/8,{name:'Bath Mat Transfer'}), BATHMAT_DECK=box(36,44,12,22,3,{name:'Bath Mat Deck'}), BATHMAT_DN=rampX(44,52,12,22,-1,d=>3*d/8,{name:'Bath Mat Return'});
const SOAP_UP=rampX(-30,-22,5,13,1,d=>1.8*d/8,{name:'Soap Box Rise'}), SOAP_DECK=box(-22,-14,5,13,1.8,{name:'Soap Box'}), SOAP_DN=rampX(-14,-6,5,13,-1,d=>1.8*d/8,{name:'Soap Box Return'});
const STOOL_UP=rampX(22,28,-23,-15,1,d=>2.5*d/6,{name:'Bath Stool Rise'}), STOOL_DECK=box(28,36,-23,-15,2.5,{name:'Bath Stool'}), STOOL_DN=rampX(36,42,-23,-15,-1,d=>2.5*d/6,{name:'Bath Stool Return'});



const LEVELS = [
 {name:'Bathroom',hook:'The tutorial room: learn kicks, airs and rails.',bounds:[-62,62,-46,46],start:{x:-51,z:35,fa:Math.PI/2},color:0xefe6d8,word:'HANDY'},
];
const TOILET = box(30, 40, 33, 44, 5.7, { name: 'Toilet' });
const CISTERN = box(31, 39, 40, 44, 9, { name: 'Cistern' });
const SOAP = box(-31, -29, -1, 1, 0.22, { name: 'Soap', soap: 1 });
const RAILS = [
  { name: 'Toothbrush', a: [2, 0.55, 26], b: [18, 0.55, 26] },
  { name: 'Shower Rail', a: [44, 9.2, -34], b: [58, 9.2, -34] },
  { name: 'Tissue Rail', a: [16.6, 2.75, 0], b: [23.4, 2.75, 0] },
  { name: 'Upper Deck Rail', a: [41, 7.05, -8], b: [49, 7.05, -8] },
  { name: 'Towel Rail', a: [-40, 1.15, -30], b: [-24, 1.15, -30] },
  { name: 'Vanity Shelf Rail', a: [-33, 3.5, -10], b: [-26, 3.5, -10] },
  { name: 'Towel Stack Rail', a: [3, 2.9, 16], b: [9, 2.9, 16] },
  { name: 'Bath Mat Rail', a: [37, 3.7, 17], b: [40, 3.7, 17] },
  { name: 'Soap Box Rail', a: [-21, 2.5, 9], b: [-15, 2.5, 9] },
  { name: 'Bath Stool Rail', a: [29, 3.2, -19], b: [35, 3.2, -19] },


];
function finishRail(r) { if (r.lvl === undefined) r.lvl = BUILD_LVL; r.d = [r.b[0] - r.a[0], r.b[1] - r.a[1], r.b[2] - r.a[2]]; r.len = Math.hypot(...r.d); r.u = r.d.map(v => v / r.len); return r; }
for (const r of RAILS) finishRail(r);
const LETTERS0 = [['H', 6, 4.6, 35], ['A', 39.5, 6.3, -10], ['N', 20, 4.6, 0], ['D', -39.5, 6.3, -20], ['Y', -15, 4.8, -20]];
LEVELS[0].letters = LETTERS0;
let LETTERS = LETTERS0;
const WALL_RIDE_SURFACES = [
{name:'Tiled Wall',axis:'x',value:-60,lo:-44,hi:0,y0:4,y1:30,grip:0.82,color:'#7cff6b'},
{name:'Tiled Wall',axis:'z',value:45,lo:-35,hi:25,y0:4,y1:30,grip:0.78,color:'#7cff6b'},
{name:'Shower Glass',axis:'x',value:52,lo:-40,hi:-22,y0:3,y1:25,grip:0.48,color:'#3df5ff'},
{name:'Vanity Side',axis:'x',value:-41.75,lo:-44,hi:0,y0:4.2,y1:18,grip:0.72,color:'#b8a6ff'},
{name:'Tub Side',axis:'x',value:41.75,lo:-40,hi:20,y0:4.2,y1:17,grip:0.66,color:'#b8a6ff'}];
const GAPS = [
  { name: 'Toothpaste Launch', from: KICKER, toX: [8, 60], pts: 400 },
  { name: 'Box Jump', from: FUN_UP, toX: [24.5, 60], pts: 600 },
  { name: 'Over The Roll', from: HUMP, toX: [-10.5, 60], pts: 300 },
];
const goalsV2 = L => [['s1', 'High Score: 10,000'], ['s2', 'Pro Score: 30,000'], ['handy', 'Collect ' + L.word.split('').join('-')], ['secret', 'Find both secrets'], ['track', 'Ride an anti-grav track to the end'], ['rail', 'Grind any rail'], ['spin', 'Land a 540'], ['c6', 'Land a 6-trick combo']];
const GOALS0 = [['s1', 'High Score: 10,000'], ['s2', 'Pro Score: 30,000'], ['s3', 'Sick Score: 75,000'], ['handy', 'Collect H-A-N-D-Y'],
  ['show', 'Land a showcase stunt'], ['rail', 'Grind the Toothbrush'], ['spin', 'Land a 540'], ['c6', 'Land a 6-trick combo']];

/* ================= trick tree ================= */
// prompt kinds: quad (screen quarter), dot (small target), chase (hammer a racing dot), swipe (L/R), trace (draw a shape)
const Q = (q, to) => ({ kind: 'quad', q, to });
const Dt = (x, y, r, to) => ({ kind: 'dot', x, y, r, to });
const C = (hits, to) => ({ kind: 'chase', hits, to });
const Sw = (dir, to) => ({ kind: 'swipe', dir, to });
const Tr = (shape, to) => ({ kind: 'trace', shape, to });
const TREE = {
  root: { next: [Q('TL', 'kf1'), Q('TR', 'hf1'), Q('BL', 'sv1'), Q('BR', 'gr1')] },
  kf1: { name: 'Kickflip', pts: 100, anim: 'kf', dur: 0.36, next: [Q('TL', 'kf2'), Dt(0.13, 0.5, 0.07, 'vkf'), Q('BR', 'kfh')] },
  kf2: { name: 'Double Kickflip', pts: 250, anim: 'kf', dur: 0.33, next: [Q('TL', 'kf3')] },
  kf3: { name: 'Triple Kickflip', pts: 550, anim: 'kf', dur: 0.32 },
  kfh: { name: 'Kickflip Nose Hook', pts: 300, anim: 'gr', dur: 0.42 },
  vkf: { name: 'Varial Kickflip', pts: 300, anim: 'vkf', dur: 0.4, next: [C(5, 'hurr')] },
  hurr: { name: 'HARDFLIP HURRICANE', pts: 2000, anim: 'hurr', dur: 0.55, show: 1 },
  hf1: { name: 'Heelflip', pts: 100, anim: 'hf', dur: 0.36, next: [Q('TR', 'hf2'), Dt(0.12, 0.45, 0.07, 'laser'), Sw('L', 'inw')] },
  hf2: { name: 'Double Heelflip', pts: 250, anim: 'hf', dur: 0.33, next: [Q('TR', 'hf3')] },
  hf3: { name: 'Triple Heelflip', pts: 600, anim: 'hf', dur: 0.32 },
  laser: { name: 'Laser Flip', pts: 400, anim: 'laser', dur: 0.42, next: [C(6, 'lshow')] },
  lshow: { name: 'LASER SHOW', pts: 2200, anim: 'lshow', dur: 0.55, show: 1 },
  inw: { name: 'Inward Heelflip', pts: 350, anim: 'inw', dur: 0.4, next: [Dt(0.86, 0.8, 0.06, 'ra')] },
  ra: { name: 'Hand of Ra', pts: 500, anim: 'ra', dur: 0.36, next: [Tr('tri', 'pyr')] },
  pyr: { name: 'PYRAMID SCHEME', pts: 3000, anim: 'pyr', dur: 0.55, show: 1 },
  sv1: { name: 'Pop Shove-It', pts: 100, anim: 'sv', dur: 0.32, next: [Q('BL', 'sv2'), Dt(0.5, 0.17, 0.07, 'big')] },
  sv2: { name: '360 Shove-It', pts: 250, anim: 'sv', dur: 0.3, next: [Q('BL', 'sv3')] },
  sv3: { name: '540 Shove-It', pts: 550, anim: 'sv', dur: 0.3 },
  big: { name: 'Bigspin', pts: 350, anim: 'big', dur: 0.4, next: [Tr('circ', 'wheel')] },
  wheel: { name: 'BIG WHEEL', pts: 2000, anim: 'wheel', dur: 0.55, show: 1 },
  gr1: { name: 'Nose Hook', pts: 120, anim: 'gr', dur: 0.4, next: [Q('BR', 'gr2'), Dt(0.2, 0.22, 0.065, 'guns')] },
  gr2: { name: 'Stalefinger', pts: 280, anim: 'gr2', dur: 0.44 },
  guns: { name: 'Finger Guns', pts: 400, anim: 'guns', dur: 0.44, next: [C(5, 'draw')] },
  draw: { name: 'QUICKDRAW', pts: 1900, anim: 'draw', dur: 0.55, show: 1 },
};
const SHOW_POSE = { hurr: 'horns', lshow: 'peace', pyr: 'point', wheel: 'thumbs', draw: 'gun' };
const SHAPES = {
  tri: [[0.5, 0.3], [0.66, 0.8], [0.34, 0.8], [0.5, 0.3]],
  circ: (() => { const p = []; for (let i = 0; i <= 6; i++) { const a = -Math.PI / 2 + i * TAU / 6; p.push([0.5 + 0.17 * Math.cos(a) * H0(), 0.48 + 0.3 * Math.sin(a)]); } return p; })(),
};
function H0() { return 0.56; } // circle is drawn in a screen-aspect-ish ellipse; corrected at draw time
// pose channels: roll (kickflip axis), yaw (shove), pitch, lift (board rise), tips (fingers pull up), curlF/curlB (hooks), splay (guns), tri (Ra)
const ANIM = {
  kf: p => ({ roll: TAU * p, tips: Math.sin(Math.PI * p) }),
  hf: p => ({ roll: -TAU * p, tips: Math.sin(Math.PI * p) }),
  vkf: p => ({ roll: TAU * p, yaw: Math.PI * p, tips: Math.sin(Math.PI * p) }),
  laser: p => ({ roll: -TAU * p, yaw: -TAU * p, tips: Math.sin(Math.PI * p) }),
  inw: p => ({ roll: -TAU * p, yaw: Math.PI * p, tips: Math.sin(Math.PI * p) }),
  sv: p => ({ yaw: Math.PI * p, tips: 0.6 * Math.sin(Math.PI * p) }),
  big: p => ({ yaw: TAU * p, tips: 0.8 * Math.sin(Math.PI * p) }),
  gr: p => { const k = Math.sin(Math.PI * p); return { pitch: -0.45 * k, lift: 0.18 * k, curlF: k }; },
  gr2: p => { const k = Math.sin(Math.PI * p); return { lift: 0.24 * k, curlF: k, curlB: k }; },
  guns: p => { const k = Math.sin(Math.PI * p); return { splay: k, roll: 0.3 * Math.sin(TAU * 2 * p) * k, lift: -0.05 * k }; },
  ra: p => { const k = Math.sin(Math.PI * p); return { tri: k, roll: Math.PI * 2 * p, tips: 0.4 * k }; },
  hurr: p => ({ roll: 3 * TAU * p, yaw: TAU * p, tips: Math.sin(Math.PI * p), lift: 0.15 * Math.sin(Math.PI * p), ext: 1 }),
  lshow: p => ({ roll: -2 * TAU * p, yaw: -2 * TAU * p, tips: Math.sin(Math.PI * p), lift: 0.15 * Math.sin(Math.PI * p), ext: 1 }),
  pyr: p => ({ pitch: TAU * p, roll: TAU * p, tri: Math.sin(Math.PI * p), lift: 0.2 * Math.sin(Math.PI * p), ext: 1 }),
  wheel: p => ({ pitch: TAU * p, yaw: Math.PI * p, tips: Math.sin(Math.PI * p), lift: 0.2 * Math.sin(Math.PI * p), ext: 1 }),
  draw: p => ({ yaw: 2 * TAU * p, roll: TAU * p, splay: Math.sin(Math.PI * p), ext: 1 }),
  windup: p => ({ roll: TAU * 2 * p, tips: 1, lift: 0.1, ext: 0.7 }),
  trace: p => ({ yaw: 0.4 * Math.sin(TAU * p), roll: 0.25 * Math.sin(TAU * 2 * p), tips: 0.7, lift: 0.1, ext: 0.8 }),
};

/* ================= scene ================= */
const scene = new T3.Scene();
scene.fog = new T3.Fog(0x3b2a5e, 110, 340);
camera = new T3.PerspectiveCamera(66, 1, 0.08, 700);
resize(); window.addEventListener('resize', resize);
scene.add(new T3.HemisphereLight(0xfff2e0, 0x6a4f9a, 0.75));
const sun = new T3.DirectionalLight(0xffffff, 0.75); sun.position.set(-30, 60, 20); scene.add(sun);
// toon ramp
const grad3 = new T3.DataTexture(new Uint8Array([90, 90, 90, 255, 175, 175, 175, 255, 255, 255, 255, 255]), 3, 1, T3.RGBAFormat);
grad3.minFilter = grad3.magFilter = T3.NearestFilter; grad3.needsUpdate = true;
const toon = (color, map) => new T3.MeshToonMaterial({ color, gradientMap: grad3, map: map || null });
// inverted-hull outlines with smoothed normals so sharp boxes don't crack
const outlineMats = {};
function outlineMat(th) {
  if (outlineMats[th]) return outlineMats[th];
  const m = new T3.MeshBasicMaterial({ color: 0x1a0f24, side: T3.BackSide });
  m.customProgramCacheKey = () => 'outline' + th;
  m.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position + normal * ' + th.toFixed(4) + ';'); };
  return (outlineMats[th] = m);
}
function smoothNormalsGeo(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  const pos = g.attributes.position, n = pos.count, map = new Map(), acc = [];
  g.computeVertexNormals(); const nor = g.attributes.normal;
  for (let i = 0; i < n; i++) {
    const k = Math.round(pos.getX(i) * 200) + ',' + Math.round(pos.getY(i) * 200) + ',' + Math.round(pos.getZ(i) * 200);
    let a = map.get(k); if (!a) { a = [0, 0, 0]; map.set(k, a); } a[0] += nor.getX(i); a[1] += nor.getY(i); a[2] += nor.getZ(i); acc.push(a);
  }
  for (let i = 0; i < n; i++) { const a = acc[i], l = Math.hypot(a[0], a[1], a[2]) || 1; nor.setXYZ(i, a[0] / l, a[1] / l, a[2] / l); }
  return g;
}
function mesh(geo, mat, th, parent) {
  const m = new T3.Mesh(geo, mat);
  if (th) m.add(new T3.Mesh(smoothNormalsGeo(geo), outlineMat(th)));
  if (!parent) m.userData.lvl = BUILD_LVL;
  (parent || scene).add(m); return m;
}
// canvas textures
function canvasTex(w, h, draw, rx, ry) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new T3.CanvasTexture(c); t.wrapS = t.wrapT = T3.RepeatWrapping; t.repeat.set(rx || 1, ry || 1); t.anisotropy = 4; return t;
}
const texFloor = canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#efe6d8'; g.fillRect(0, 0, w, h); g.fillStyle = '#2b2440'; g.fillRect(0, 0, 64, 64); g.fillRect(64, 64, 64, 64); g.strokeStyle = '#0003'; g.lineWidth = 3; g.strokeRect(0, 0, w, h); }, 30, 22.5);
const texWall = canvasTex(256, 128, (g, w, h) => {
  g.fillStyle = '#5fd0c4'; g.fillRect(0, 0, w, h); g.strokeStyle = '#1d5d66'; g.lineWidth = 4;
  for (let r = 0; r < 4; r++) { const y = r * 32, off = (r % 2) * 32; g.strokeRect(-2, y, w + 4, 32); for (let x = off; x < w + 64; x += 64) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 32); g.stroke(); } g.fillStyle = '#ffffff22'; for (let x = off; x < w; x += 64) g.fillRect(x + 6, y + 20, 22, 5); g.fillStyle = '#5fd0c4'; }
}, 30, 8);
const texStripe = (a, b, n) => canvasTex(64, 64, (g, w, h) => { g.fillStyle = a; g.fillRect(0, 0, w, h); g.fillStyle = b; for (let i = 0; i < n; i++) g.fillRect(0, i * h / n, w, h / n / 2); }, 1, 1);
const texWicker = canvasTex(64, 64, (g, w, h) => { g.fillStyle = '#c98b4b'; g.fillRect(0, 0, w, h); g.strokeStyle = '#8b5a2b'; g.lineWidth = 5; for (let i = -64; i < 128; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 64, 64); g.moveTo(i + 64, 0); g.lineTo(i, 64); g.stroke(); } }, 4, 3);
const texTissue = canvasTex(128, 64, (g, w, h) => { g.fillStyle = '#7a5cff'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffd23f'; for (let x = 0; x < w; x += 32) for (let y = 0; y < h; y += 32) { g.beginPath(); g.arc(x + 16, y + 16, 7, 0, TAU); g.fill(); } }, 2, 1);

// room
const floorM = mesh(new T3.PlaneGeometry(ROOM_X * 2, ROOM_Z * 2), toon(0xffffff, texFloor)); floorM.rotation.x = -Math.PI / 2;
// Bathroom tiled wainscot, coloured grout and trim around the complete room.
const tileBandMat = toon(0xd8eee9, texWall), tileTrimMat = toon(0x7ebdbd);
for (const [x,z,ry,len] of [[0,-ROOM_Z+0.18,0,ROOM_X*2],[0,ROOM_Z-0.18,Math.PI,ROOM_X*2],[-ROOM_X+0.18,0,Math.PI/2,ROOM_Z*2],[ROOM_X-0.18,0,-Math.PI/2,ROOM_Z*2]]) { const band=mesh(new T3.BoxGeometry(len,13,0.34),tileBandMat,0.04); band.position.set(x,7.1,z); band.rotation.y=ry; const trim=mesh(new T3.BoxGeometry(len,0.45,0.42),tileTrimMat,0.03); trim.position.set(x,13.7,z); trim.rotation.y=ry; }
const wallMat = toon(0xffffff, texWall);
for (const [x, z, ry, len] of [[0, -ROOM_Z, 0, ROOM_X * 2], [0, ROOM_Z, Math.PI, ROOM_X * 2], [-ROOM_X, 0, Math.PI / 2, ROOM_Z * 2], [ROOM_X, 0, -Math.PI / 2, ROOM_Z * 2]]) {
  const w = mesh(new T3.PlaneGeometry(len, 60), wallMat); w.position.set(x, 30, z); w.rotation.y = ry;
  const sk = mesh(new T3.BoxGeometry(len, 1.2, 0.6), toon(0xe8f7f2)); sk.position.set(x, 0.6, z); sk.rotation.y = ry;
}
const ceil = mesh(new T3.PlaneGeometry(ROOM_X * 2, ROOM_Z * 2), new T3.MeshBasicMaterial({ color: 0xf3efe6 })); ceil.rotation.x = Math.PI / 2; ceil.position.y = 90;
// window light on the back wall
{ const wf = mesh(new T3.BoxGeometry(10.8, 8.8, 0.6), toon(0xbfe8ff), 0.12); wf.position.set(-10, 22, ROOM_Z - 0.2);
  const sky = canvasTex(64, 64, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#ffcf7a'); gr.addColorStop(1, '#ff7aa8'); g.fillStyle = gr; g.fillRect(0, 0, w, h); g.fillStyle = '#1a0f24'; g.fillRect(30, 0, 4, h); g.fillRect(0, 30, w, 4); });
  const wp = mesh(new T3.PlaneGeometry(10, 8), new T3.MeshBasicMaterial({ map: sky })); wp.position.set(-10, 22, ROOM_Z - 0.55); wp.rotation.y = Math.PI; const frame=mesh(new T3.BoxGeometry(10.8,8.8,0.45),toon(0xffffff),0.08); frame.position.set(-10,22,ROOM_Z-0.8); }
const ROOM_ENV_OBJECTS = new Set(scene.children);
// ramp meshes from their profiles
function rampMesh(s, mat, th, steps) {
  const sh = new T3.Shape(); sh.moveTo(0, 0); const n = steps || 24;
  for (let i = 0; i <= n; i++) { const d = s.L * i / n; sh.lineTo(d, Math.max(0.001, s.f(d))); }
  sh.lineTo(s.L, 0); sh.lineTo(0, 0);
  const geo = new T3.ExtrudeGeometry(sh, { depth: s.z1 - s.z0, bevelEnabled: false, curveSegments: 2 });
  const m = mesh(geo, mat, th);
  if (s.dir > 0) m.position.set(s.xa, 0, s.z0); else { m.rotation.y = Math.PI; m.position.set(s.xb, 0, s.z1); }
  return m;
}
var aoTex = null, aoMat = null;
function aoDecal(x0, x1, z0, z1, pad) { // soft contact shadow so boxes sit on the floor instead of floating
  if (!aoTex) { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 64, 64); g.filter = 'blur(7px)'; g.fillStyle = '#fff'; g.fillRect(14, 14, 36, 36); aoTex = new T3.CanvasTexture(c); aoMat = new T3.MeshBasicMaterial({ map: aoTex, color: 0x000000, transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }); aoMat.alphaMap = aoTex; aoMat.map = null; }
  pad = pad || 1.4; const w = x1 - x0 + pad * 2, d = z1 - z0 + pad * 2, k = 64 / 36;
  const m = new T3.Mesh(new T3.PlaneGeometry(w * 1, d * 1), aoMat); m.rotation.x = -Math.PI / 2; m.position.set((x0 + x1) / 2, 0.03, (z0 + z1) / 2); m.scale.set(1, 1, 1); m.userData.lvl = BUILD_LVL; m.userData.ghostOK = true; m.renderOrder = 1; scene.add(m);
  // the texture's dark core covers the middle 36/64 of the quad, so stretch the quad so the core matches the footprint plus a little bleed
  m.geometry = new T3.PlaneGeometry((x1 - x0) * k + pad, (z1 - z0) * k + pad); return m;
}
function boxMesh(s, mat, th) { const m = mesh(new T3.BoxGeometry(s.x1 - s.x0, s.h, s.z1 - s.z0), mat, th); m.position.set((s.x0 + s.x1) / 2, s.h / 2, (s.z0 + s.z1) / 2); if (!s.noAO && s.h > 0.25 && BUILD_LVL > 0) aoDecal(s.x0, s.x1, s.z0, s.z1, 0.6); return m; }
const towelTex = texStripe('#ff8c42', '#ffd23f', 8); towelTex.repeat.set(6, 1);
boxMesh(HAMPER, toon(0xffffff, texWicker), 0.12);
{ const lid = mesh(new T3.BoxGeometry(13.6, 0.5, 14.6), toon(0xa86a35), 0.1); lid.position.set(-50.5, 7.76, 35); }
rampMesh(HILL, toon(0xffffff, towelTex), 0.12, 40);
{ const tp = rampMesh(KICKER, toon(0xffffff), 0.08, 16); const cap = mesh(new T3.CylinderGeometry(0.9, 0.9, 1.2, 16), toon(0x3d7dff), 0.06); cap.rotation.z = Math.PI / 2; cap.position.set(-2.4, 0.9, 35);
  const st = mesh(new T3.BoxGeometry(3, 0.05, 8.02), toon(0xff3d5a)); st.position.set(-5.2, 0.7, 35); st.rotation.z = 0.33; }
const matMat = toon(0xffffff, texStripe('#7a5cff', '#b8a6ff', 6));
rampMesh(QP_R, matMat, 0.12, 24); rampMesh(QP_L, matMat, 0.12, 24);
{ const t = boxMesh(TUB, toon(0xfbfdff), 0.14); const rim = mesh(new T3.BoxGeometry(18.6, 0.6, 64.6), toon(0xeaf2fa), 0.1); rim.position.set(50.9, 3.95, -12);
  const duck = new T3.Group(); duck.userData.ghostOK = true; scene.add(duck); duck.position.set(44, 4.7, 5);
  mesh(new T3.SphereGeometry(1.1, 16, 12), toon(0xffd23f), 0.08, duck).scale.set(1.3, 0.9, 1);
  const hd = mesh(new T3.SphereGeometry(0.7, 16, 12), toon(0xffd23f), 0.08, duck); hd.position.set(-0.9, 1.0, 0);
  const bk = mesh(new T3.ConeGeometry(0.3, 0.7, 10), toon(0xff8c42), 0.05, duck); bk.rotation.z = Math.PI / 2; bk.position.set(-1.7, 0.9, 0);
  duck.rotation.y = 0.6;
  const curtain = mesh(new T3.BoxGeometry(0.4, 24, 30), toon(0xff6fa3), 0.12); curtain.position.set(58, 16, 2);
  const rod = mesh(new T3.CylinderGeometry(0.3, 0.3, 64, 10), toon(0xc9d6e3), 0.06); rod.rotation.x = Math.PI / 2; rod.position.set(56, 28, -12); }
boxMesh(VANITY, toon(0x8a5cf6), 0.14);
{ const top = mesh(new T3.BoxGeometry(18.8, 0.6, 44.6), toon(0xefe9ff), 0.1); top.position.set(-50.9, 3.95, -22);
  const tap = mesh(new T3.CylinderGeometry(0.5, 0.5, 3, 10), toon(0xc9d6e3), 0.06); tap.position.set(-57, 6.2, -22);
  const mir = mesh(new T3.BoxGeometry(0.5, 16, 30), toon(0xa5c9d8), 0.12); mir.position.set(-59.6, 16, -22); }
const tissueMat = toon(0xffffff, texTissue);
rampMesh(FUN_UP, toon(0xb8a6ff), 0.1, 12); boxMesh(FUN, tissueMat, 0.12); rampMesh(FUN_DN, toon(0xb8a6ff), 0.1, 12);
rampMesh(UPRAMP, toon(0xff8c42), 0.12, 24); boxMesh(UPPER, toon(0xffd23f), 0.14); rampMesh(DOWNRAMP, toon(0xb8a6ff), 0.12, 24);
{ const tis = mesh(new T3.ConeGeometry(1.2, 2.2, 6), toon(0xffffff), 0.06); tis.position.set(18, 3.2, 3.2); }
rampMesh(HUMP, toon(0xfffaf0), 0.1, 24);
rampMesh(COUNTER_UP,toon(0xff8c42),0.1,18);boxMesh(COUNTER,toon(0x8a5cf6),0.14);
rampMesh(SHOWER_UP,toon(0x3df5ff),0.1,20);boxMesh(SHOWER_LIP,toon(0x8fb9b4),0.14);
rampMesh(SHOWER_STEP,toon(0xb8a6ff),0.1,14);boxMesh(SHOWER_DECK,toon(0x8fb9b4),0.14);
rampMesh(BATH_SHELF_UP,toon(0x8a5cf6),0.1,16);boxMesh(BATH_SHELF,toon(0xb8a6ff),0.12);rampMesh(BATH_SHELF_DN,toon(0xb8a6ff),0.1,16);
rampMesh(TOWEL_UP,toon(0xff8c42),0.1,16);boxMesh(TOWEL_DECK,toon(0xffd23f),0.12);rampMesh(TOWEL_DN,toon(0xffd23f),0.1,16);
rampMesh(BATHMAT_UP,toon(0x3df5ff),0.1,16);boxMesh(BATHMAT_DECK,toon(0x8fb9b4),0.12);rampMesh(BATHMAT_DN,toon(0x8fb9b4),0.1,16);
rampMesh(SOAP_UP,toon(0xff3d7f),0.1,16);boxMesh(SOAP_DECK,toon(0xffc8dd),0.12);rampMesh(SOAP_DN,toon(0xffc8dd),0.1,16);
rampMesh(STOOL_UP,toon(0x7a5cff),0.1,14);boxMesh(STOOL_DECK,toon(0x8fb9b4),0.12);rampMesh(STOOL_DN,toon(0x8fb9b4),0.1,14);

// Bathroom set dressing: fill the room with useful landmarks without blocking the line.
{ const boxProp=(x,z,w,h,d,color,y=h/2)=>{const m=mesh(new T3.BoxGeometry(w,h,d),toon(color),0.08);m.position.set(x,y,z);if(Math.abs(y-h/2)<0.01&&h>0.4)box(x-w/2,x+w/2,z-d/2,z+d/2,h,{name:'Bathroom Prop'});else m.userData.ghostOK=true;return m;};
  boxProp(-34,29,9,6,8,0x9b6d4b);boxProp(-34,24,9,0.45,8,0xd8b68a,6.2);
  boxProp(-27,29,6,4,5,0x704b35);boxProp(-26,26,5,0.3,4,0x9b6d4b,4.2);
  boxProp(41,27,8,5,7,0x8fb9b4);boxProp(41,23,8,0.35,7,0xeaf5f1,5.2);
  const bucket=mesh(new T3.CylinderGeometry(3.2,3.8,4.8,14),toon(0x3d7dff),0.08);bucket.position.set(23,2.4,33);box(20.4,25.6,30.4,35.6,4.8,{name:'Bucket'});
  const mop=mesh(new T3.CylinderGeometry(0.22,0.22,13,8),toon(0x9b6d4b),0.04);mop.position.set(27,6.5,34);mop.userData.ghostOK=true;mop.rotation.z=-0.22;
  for(let i=0;i<4;i++){const tile=boxProp(-13+i*4,-2,3.4,0.25,3.4,[0xff3d7f,0x3df5ff,0xffd23f,0x7a5cff][i],0.13);tile.rotation.y=0.2*i;}
  const towelBar=mesh(new T3.CylinderGeometry(0.2,0.2,11,8),toon(0xc9d6e3),0.04);towelBar.rotation.z=Math.PI/2;towelBar.position.set(-37,8,-31);
  for(let i=0;i<3;i++){const towel=mesh(new T3.BoxGeometry(3.4,5.5,0.35),toon([0xff8c42,0x7a5cff,0x3df5ff][i]),0.05);towel.position.set(-33+i*3.6,5.2,-31);}
  const mirror=mesh(new T3.BoxGeometry(12,8,0.25),toon(0xbfe8ff),0.08);mirror.position.set(20,17,-44.7);
  const frame=mesh(new T3.BoxGeometry(13,9,0.45),toon(0x8a5cf6),0.05);frame.position.set(20,17,-44.9);
}
{ const roll = mesh(new T3.CylinderGeometry(1.2, 1.2, 8.6, 20), toon(0xfffaf0), 0.08); roll.rotation.x = Math.PI / 2; roll.position.set(-15, 1.2, -20);
  const core = mesh(new T3.CylinderGeometry(0.5, 0.5, 8.7, 14), toon(0xd4a373)); core.rotation.x = Math.PI / 2; core.position.set(-15, 1.2, -20); }
boxMesh(TOILET, toon(0xfbfdff), 0.14); boxMesh(CISTERN, toon(0xeef4fa), 0.14);
{ const bowl = mesh(new T3.CylinderGeometry(5, 4, 1.2, 24), toon(0xfbfdff), 0.1); bowl.position.set(35, 5.1, 37);
  const seat = mesh(new T3.TorusGeometry(4, 0.5, 8, 24), toon(0xffffff), 0.06); seat.rotation.x = Math.PI / 2; seat.position.set(35, 5.5, 37);
  const btn = mesh(new T3.CylinderGeometry(0.8, 0.8, 0.3, 14), toon(0x9fb3c8), 0.05); btn.position.set(35, 9.15, 42); }
boxMesh(SOAP, toon(0xffc8dd), 0.05);
// Complete the bathroom read with a basin, storage, entry door, shower fittings and rug.
{ const basin=mesh(new T3.SphereGeometry(1,20,12),toon(0xfafcff),0.06); basin.scale.set(4.1,0.75,6.2); basin.position.set(-51.8,4.55,-22); basin.userData.ghostOK = true; const drain=mesh(new T3.CylinderGeometry(0.55,0.55,0.12,16),toon(0x9fb3c8)); drain.position.set(-51.8,4.1,-22); const faucet=mesh(new T3.TorusGeometry(1.2,0.22,8,16,Math.PI),toon(0xc9d6e3),0.04); faucet.rotation.z=Math.PI; faucet.position.set(-56.5,6.5,-22); }
{ const cab=mesh(new T3.BoxGeometry(14,8,1.3),toon(0x8fb9b4),0.08); cab.position.set(10,22,ROOM_Z-1.1); for(const x of [6.5,13.5]){const door=mesh(new T3.BoxGeometry(6.3,7.2,0.16),toon(0xeaf5f1),0.04);door.position.set(x,22,ROOM_Z-0.25);const knob=mesh(new T3.SphereGeometry(0.28,10,8),toon(0xffd23f));knob.position.set(x+2.2,22,ROOM_Z-0.08);} }
{ const door=mesh(new T3.BoxGeometry(11,23,0.7),toon(0xb98762),0.1);door.position.set(49,11.5,ROOM_Z-0.45);const panel=mesh(new T3.BoxGeometry(8.5,18,0.18),toon(0xd5b08b),0.04);panel.position.set(49,11.5,ROOM_Z-0.02);const handle=mesh(new T3.SphereGeometry(0.45,12,10),toon(0xffd23f));handle.position.set(45.5,11.5,ROOM_Z+0.15); }
{ const pipe=mesh(new T3.CylinderGeometry(0.18,0.18,10,10),toon(0xc9d6e3),0.04);pipe.position.set(56,28,-34);const head=mesh(new T3.CylinderGeometry(1.3,1.3,0.5,16),toon(0xc9d6e3),0.04);head.position.set(56,33,-34);head.rotation.x=Math.PI/8;const spray=mesh(new T3.ConeGeometry(2.1,3.2,12,1,true),new T3.MeshBasicMaterial({color:0x9deaff,transparent:true,opacity:0.18,side:T3.DoubleSide,depthWrite:false}),0.01);spray.position.set(56,29.8,-34);const glass=mesh(new T3.BoxGeometry(0.18,25,18),new T3.MeshBasicMaterial({color:0xbfe8ff,transparent:true,opacity:0.22,depthWrite:false}),0.03);glass.position.set(52,13,-31); }
{ const edge=mesh(new T3.BoxGeometry(18,0.08,12),toon(0xff3d7f),0.03);edge.position.set(0,0.06,17);const rug=mesh(new T3.BoxGeometry(17,0.12,11),toon(0x7a5cff),0.05);rug.position.set(0,0.08,17); }
{ const bottle=(x,z,col)=>{const b=mesh(new T3.CylinderGeometry(0.7,0.9,2.4,10),toon(col),0.04);b.position.set(x,5.8,z);const cap=mesh(new T3.CylinderGeometry(0.35,0.35,0.5,10),toon(0xffffff));cap.position.set(x,7.25,z);}; bottle(-46,-16,0x3df5ff);bottle(-45,-24,0xff8c42);bottle(-54,-26,0xff3d7f); }
// rails
const _railHi = toon(0xffd23f), _railLo = toon(0xdfe8f1), _railLeg = toon(0xc9d6e3), _railCap = toon(0xff3d7f);
function railMesh(r) {
  const th = r.th || 0.13, m = mesh(new T3.CylinderGeometry(th, th, r.len, 10), r.mat || (r.name === 'Toothbrush' ? toon(0x3df5ff) : r.lvl ? _railHi : _railLo), 0.05);
  m.position.set((r.a[0] + r.b[0]) / 2, (r.a[1] + r.b[1]) / 2, (r.a[2] + r.b[2]) / 2);
  m.quaternion.setFromUnitVectors(new T3.Vector3(0, 1, 0), new T3.Vector3(...r.u)); r.mesh = m; m.userData.ghostOK = true;
  if (!r.noLegs && r.name !== 'Tissue Rail') for (const e of [r.a, r.b]) { const lo = r.legTo || 0, hgt = e[1] - lo; if (hgt < 0.15) continue; const leg = mesh(new T3.CylinderGeometry(0.1, 0.1, hgt, 8), _railLeg, 0.04); leg.position.set(e[0], lo + hgt / 2, e[2]); }
  if (r.name === 'Toothbrush') { const head = mesh(new T3.BoxGeometry(2, 0.6, 0.5), toon(0xffffff), 0.05); head.position.set(r.b[0] + 1, r.b[1] + 0.2, r.b[2]); }
  return m;
}
for (const r of RAILS) railMesh(r);
// letters
function letterTex(ch) { return canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#ff3d7f'; g.beginPath(); g.arc(64, 64, 58, 0, TAU); g.fill(); g.lineWidth = 8; g.strokeStyle = '#1a0f24'; g.stroke(); g.strokeStyle = '#ffd23f'; g.lineWidth = 5; g.beginPath(); g.arc(64, 64, 46, 0, TAU); g.stroke(); g.font = '78px Bangers, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 8; g.strokeStyle = '#1a0f24'; g.strokeText(ch, 64, 70); g.fillStyle = '#fff'; g.fillText(ch, 64, 70); }); }
let letterSprites = [];
function buildLetters() {
  for (const s of letterSprites) scene.remove(s);
  letterSprites = LETTERS.map(([c, x, y, z]) => { const sp = new T3.Sprite(new T3.SpriteMaterial({ map: letterTex(c), depthTest: true })); sp.scale.set(1.8, 1.8, 1); sp.position.set(x, y, z); sp.userData.always = true; scene.add(sp); return sp; });
}

/* ================= v2 level kit =================
   Shared verbs (see docs/LEVEL_DESIGN_V2.md): yellow = grind, cyan chevrons = one-way anti-grav track,
   green chevrons = wall ride, orange arrows = boost, ring pad = launch, red = danger, sparkle = secret.
   Build code works in level-local coordinates; OX/OZ shift everything into the level's own patch of the world. */
const TRACKS = [], BOOSTS = [], LAUNCHERS = [], PORTALS = [], TURRETS = [], BUMPERS = [], SECRETS = [], HAZARDS = [], MOVERS = [];
for (const w of WALL_RIDE_SURFACES) w.lvl = 0;
const ACT = { tracks: [], walls: [], boosts: [], launchers: [], portals: [], turrets: [], bumpers: [], secrets: [], hazards: [], movers: [], rails: [] };
function beginLevel(def, ox, oz) {
  BUILD_LVL = LEVELS.length; OX = ox; OZ = oz; def.lvl = BUILD_LVL;
  def.bounds = [def.b[0] + ox, def.b[1] + ox, def.b[2] + oz, def.b[3] + oz];
  def.start = { x: def.s[0] + ox, z: def.s[1] + oz, fa: def.s[2] };
  LEVELS.push(def); return def;
}
function endLevel() { BUILD_LVL = 0; OX = 0; OZ = 0; }
// surface profiles (d = distance from the low end)
const linF = (h, L, h0 = 0) => d => h0 + (h - h0) * d / L;
const cosF = (h, L, h0 = 0) => d => h0 + (h - h0) * (0.5 - 0.5 * Math.cos(Math.PI * clamp(d / L, 0, 1)));
const qpF = (L, D) => { const R = (L * L + D * D) / (2 * D); return d => R - Math.sqrt(Math.max(0, R * R - Math.min(d, L) * Math.min(d, L))); };
// local-coordinate builders
const lB = (x0, x1, z0, z1, h, o) => box(x0 + OX, x1 + OX, z0 + OZ, z1 + OZ, h, o);
const lRX = (xa, xb, z0, z1, dir, f, o) => rampX(xa + OX, xb + OX, z0 + OZ, z1 + OZ, dir, f, o);
const lRZ = (za, zb, x0, x1, dir, f, o) => rampZ(za + OZ, zb + OZ, x0 + OX, x1 + OX, dir, f, o);
// quarter pipes: dir = which way the wall rises; xLip/zLip = where the coping is. vert = launch straight up at the lip.
function lQPX(xLip, z0, z1, dir, L, D, o) { const f = qpF(L, D); o = Object.assign({ vert: D / L > 0.7 ? 1 : 0 }, o); return dir > 0 ? lRX(xLip - L, xLip, z0, z1, 1, f, o) : lRX(xLip, xLip + L, z0, z1, -1, f, o); }
function lQPZ(zLip, x0, x1, dir, L, D, o) { const f = qpF(L, D); o = Object.assign({ vert: D / L > 0.7 ? 1 : 0 }, o); return dir > 0 ? lRZ(zLip - L, zLip, x0, x1, 1, f, o) : lRZ(zLip, zLip + L, x0, x1, -1, f, o); }
function lBowl(cx, cz, rIn, rOut, D, x0, x1, z0, z1, o) {
  cx += OX; cz += OZ; x0 += OX; x1 += OX; z0 += OZ; z1 += OZ; const f = qpF(rOut - rIn, D);
  const s = Object.assign({ kind: 'bowl', cx, cz, rIn, rOut, D, x0, x1, z0, z1, vert: 1 }, o || {});
  s.fn = (x, z) => { if (x < x0 || x > x1 || z < z0 || z > z1) return -Infinity; const r = Math.hypot(x - cx, z - cz); if (r < rIn) return -Infinity; return r >= rOut ? D : f(r - rIn); };
  s.vertAt = (x, z) => { const dx = x - cx, dz = z - cz, r = Math.hypot(dx, dz) || 1; return [dx / r, dz / r, rOut - r, cx + dx / r * rOut, cz + dz / r * rOut]; };
  return addShape(s);
}
function lMound(cx, cz, r, h, pr, o) {
  cx += OX; cz += OZ; pr = pr || 0; const s = Object.assign({ kind: 'mound', cx, cz, r, h }, o || {});
  s.fn = (x, z) => { const d = Math.hypot(x - cx, z - cz); if (d >= r) return -Infinity; if (d <= pr) return h; const k = Math.cos(Math.PI / 2 * (d - pr) / (r - pr)); return h * k * k; };
  return addShape(s);
}
// smooth roller along a polyline (snake coils, dunes, cables)
function lTube(pts, R, h, o) {
  pts = pts.map(p => [p[0] + OX, p[1] + OZ]); let bx0 = 1e9, bx1 = -1e9, bz0 = 1e9, bz1 = -1e9;
  for (const p of pts) { bx0 = Math.min(bx0, p[0] - R); bx1 = Math.max(bx1, p[0] + R); bz0 = Math.min(bz0, p[1] - R); bz1 = Math.max(bz1, p[1] + R); }
  const s = Object.assign({ kind: 'tube', pts, R, h }, o || {});
  s.fn = (x, z) => {
    if (x < bx0 || x > bx1 || z < bz0 || z > bz1) return -Infinity; let best = R;
    for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], ex = b[0] - a[0], ez = b[1] - a[1], l2 = ex * ex + ez * ez || 1, t = clamp(((x - a[0]) * ex + (z - a[1]) * ez) / l2, 0, 1), d = Math.hypot(x - a[0] - ex * t, z - a[1] - ez * t); if (d < best) best = d; }
    if (best >= R) return -Infinity; const k = Math.cos(Math.PI / 2 * best / R); return h * k * k;
  };
  return addShape(s);
}
const lDyn = fn => addShape({ kind: 'dyn', fn });
// meshes
function rampMeshZ(s, mat, th, steps) {
  const sh = new T3.Shape(); sh.moveTo(0, 0); const n = steps || 24;
  for (let i = 0; i <= n; i++) { const d = s.L * i / n; sh.lineTo(d, Math.max(0.001, s.f(d))); }
  sh.lineTo(s.L, 0); sh.lineTo(0, 0);
  const m = mesh(new T3.ExtrudeGeometry(sh, { depth: s.x1 - s.x0, bevelEnabled: false, curveSegments: 2 }), mat, th);
  if (s.dir > 0) { m.rotation.y = -Math.PI / 2; m.position.set(s.x1, 0, s.za); } else { m.rotation.y = Math.PI / 2; m.position.set(s.x0, 0, s.zb); }
  return m;
}
const rampAny = (s, mat, th, steps) => s.kind === 'rampz' ? rampMeshZ(s, mat, th, steps) : rampMesh(s, mat, th, steps);
// heightfield-sampled surface for curved shapes (bowls, mounds, coils)
function surfMesh(s, x0, x1, z0, z1, res, mat) {
  x0 += OX; x1 += OX; z0 += OZ; z1 += OZ; const nx = Math.max(2, Math.round((x1 - x0) / res)), nz = Math.max(2, Math.round((z1 - z0) / res));
  const g = new T3.PlaneGeometry(x1 - x0, z1 - z0, nx, nz); g.rotateX(-Math.PI / 2); g.translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
  const pos = g.attributes.position; for (let i = 0; i < pos.count; i++) { const v = s.fn(pos.getX(i), pos.getZ(i)); pos.setY(i, Number.isFinite(v) ? Math.max(0.015, v) : 0.015); }
  g.computeVertexNormals(); return mesh(g, mat, 0);
}
function sideSkirts(x0, x1, z0, z1, h, mat) { // vertical walls around a raised square deck
  x0 += OX; x1 += OX; z0 += OZ; z1 += OZ;
  for (const [x, z, w, d] of [[(x0 + x1) / 2, z0, x1 - x0, 0.3], [(x0 + x1) / 2, z1, x1 - x0, 0.3], [x0, (z0 + z1) / 2, 0.3, z1 - z0], [x1, (z0 + z1) / 2, 0.3, z1 - z0]]) { const m = mesh(new T3.BoxGeometry(w, h, d), mat, 0.06); m.position.set(x, h / 2, z); }
}
// props at local coordinates
function prop(geo, mat, x, y, z, rx, ry, rz, th, parent) { const m = mesh(geo, typeof mat === 'number' ? toon(mat) : mat, th === undefined ? 0.06 : th, parent); m.position.set(x + (parent ? 0 : OX), y, z + (parent ? 0 : OZ)); m.rotation.set(rx || 0, ry || 0, rz || 0); return m; }
function group(x, y, z) { const g = new T3.Group(); g.position.set(x + OX, y, z + OZ); g.userData.lvl = BUILD_LVL; scene.add(g); return g; }
// rails (local coords). railPath links segments so a grind flows from one into the next (curves, loops, kinks).
function lRail(name, a, b, o) { const r = finishRail(Object.assign({ name, a: [a[0] + OX, a[1], a[2] + OZ], b: [b[0] + OX, b[1], b[2] + OZ], lvl: BUILD_LVL }, o || {})); RAILS.push(r); railMesh(r); return r; }
function lRailPath(name, pts, o) {
  o = o || {}; const segs = [];
  for (let i = 1; i < pts.length; i++) segs.push(lRail(name, pts[i - 1], pts[i], Object.assign({ noLegs: true }, o)));
  for (let i = 0; i < segs.length; i++) { segs[i].next = segs[i + 1] || (o.closed ? segs[0] : null); segs[i].prev = segs[i - 1] || (o.closed ? segs[segs.length - 1] : null); }
  if (o.posts) for (let i = 0; i < pts.length; i += o.posts) { const p = pts[i], lo = o.legTo || 0, hh = p[1] - lo; if (hh > 0.2) prop(new T3.CylinderGeometry(0.1, 0.1, hh, 8), _railLeg, p[0], lo + hh / 2, p[2], 0, 0, 0, 0.04); }
  for (const r of [segs[0].a, segs[segs.length - 1].b]) if (!o.closed) { const cap = mesh(new T3.SphereGeometry(0.2, 10, 8), _railCap, 0.03); cap.position.set(...r); cap.userData.ghostOK = true; }
  return segs;
}
// one-way anti-gravity tracks: a ribbon with a centreline, an "up" (surface normal) and scrolling chevrons
const trackTex = canvasTex(64, 64, (g, w, h) => { g.fillStyle = '#12a9c9'; g.fillRect(0, 0, w, h); g.fillStyle = '#3df5ff'; g.fillRect(6, 0, w - 12, h); g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(32, 8); g.lineTo(54, 34); g.lineTo(44, 34); g.lineTo(32, 20); g.lineTo(20, 34); g.lineTo(10, 34); g.closePath(); g.fill(); g.fillStyle = '#1a0f24'; g.fillRect(0, 0, 4, h); g.fillRect(w - 4, 0, 4, h); }, 1, 1);
const trackMat = new T3.MeshBasicMaterial({ map: trackTex, side: T3.DoubleSide });
function lTrack(name, n, fn, o) {
  o = o || {}; const P = [], U = [], T = [], R = [], Ls = [0];
  for (let i = 0; i <= n; i++) { const q = fn(i / n); P.push(new T3.Vector3(q[0] + OX, q[1], q[2] + OZ)); U.push(new T3.Vector3(q[3], q[4], q[5]).normalize()); }
  for (let i = 0; i <= n; i++) {
    const t = new T3.Vector3().subVectors(P[Math.min(i + 1, n)], P[Math.max(i - 1, 0)]).normalize(); T.push(t);
    U[i].addScaledVector(t, -U[i].dot(t)).normalize(); R.push(new T3.Vector3().crossVectors(t, U[i]).normalize());
    if (i) Ls.push(Ls[i - 1] + P[i].distanceTo(P[i - 1]));
  }
  if (o.closed) { for (let i = 0; i <= n; i++) { T[i].subVectors(P[(i + 1) % n], P[(i - 1 + n) % n]).normalize(); U[i].addScaledVector(T[i], -U[i].dot(T[i])).normalize(); R[i].crossVectors(T[i], U[i]).normalize(); } }
  const w = o.w || 2.6, k = { name, n, P, U, T, R, Ls, len: Ls[n], w, speed: o.speed || 11, lvl: BUILD_LVL, exitPop: o.exitPop === undefined ? 1.5 : o.exitPop, guard: o.guard !== false, closed: !!o.closed };
  const bb = [1e9, -1e9, 1e9, -1e9, 1e9, -1e9]; for (const p of P) { bb[0] = Math.min(bb[0], p.x); bb[1] = Math.max(bb[1], p.x); bb[2] = Math.min(bb[2], p.y); bb[3] = Math.max(bb[3], p.y); bb[4] = Math.min(bb[4], p.z); bb[5] = Math.max(bb[5], p.z); }
  k.bb = bb.map((v, i) => v + (i % 2 ? 2 : -2));
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= n; i++) { for (const sd of [-1, 1]) { const v = P[i].clone().addScaledVector(R[i], sd * w / 2).addScaledVector(U[i], 0.04); pos.push(v.x, v.y, v.z); uv.push(sd < 0 ? 0 : 1, Ls[i] / 2.4); } if (i) { const a = (i - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
  const geo = new T3.BufferGeometry(); geo.setAttribute('position', new T3.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new T3.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
  const m = new T3.Mesh(geo, trackMat); m.userData.lvl = BUILD_LVL; scene.add(m);
  if (k.guard) for (const sd of [-1, 1]) { const pts = []; for (let i = 0; i <= n; i++) pts.push(P[i].clone().addScaledVector(R[i], sd * (w / 2 + 0.05)).addScaledVector(U[i], 0.22)); const gm = new T3.Mesh(new T3.TubeGeometry(new T3.CatmullRomCurve3(pts, !!o.closed), n * 2, 0.11, 6, !!o.closed), _railHi); gm.userData.lvl = BUILD_LVL; gm.userData.ghostOK = true; scene.add(gm); }
  // underside struts so it reads as a built thing, not a floating decal
  if (o.struts) for (let i = 0; i <= n; i += o.struts) { const p = P[i]; if (p.y > 1 && Math.abs(U[i].y) > 0.6) prop(new T3.CylinderGeometry(0.12, 0.12, p.y, 6), 0x2b6f86, p.x - OX, p.y / 2, p.z - OZ, 0, 0, 0, 0.03); }
  TRACKS.push(k); return k;
}
function trackFrame(k, s, out) {
  s = clamp(s, 0, k.len); let i = clamp(k.hint || 0, 0, k.n - 1);
  while (i > 0 && k.Ls[i] > s) i--; while (i < k.n - 1 && k.Ls[i + 1] < s) i++; k.hint = i;
  const f = clamp((s - k.Ls[i]) / Math.max(1e-6, k.Ls[i + 1] - k.Ls[i]), 0, 1);
  out.p.lerpVectors(k.P[i], k.P[i + 1], f); out.t.lerpVectors(k.T[i], k.T[i + 1], f).normalize(); out.u.lerpVectors(k.U[i], k.U[i + 1], f);
  out.u.addScaledVector(out.t, -out.u.dot(out.t)).normalize(); out.r.crossVectors(out.t, out.u).normalize(); return out;
}
const TF = { p: new T3.Vector3(), t: new T3.Vector3(), u: new T3.Vector3(), r: new T3.Vector3() };
// boost strips, launch plates, portals, turrets, bumpers, secrets
const boostTex = canvasTex(64, 64, (g, w, h) => { g.fillStyle = '#ff8c42'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffd23f'; g.beginPath(); g.moveTo(32, 6); g.lineTo(58, 36); g.lineTo(44, 36); g.lineTo(32, 22); g.lineTo(20, 36); g.lineTo(6, 36); g.closePath(); g.fill(); g.fillStyle = '#1a0f24'; g.fillRect(0, 0, 3, h); g.fillRect(w - 3, 0, 3, h); }, 1, 1);
const boostMat = new T3.MeshBasicMaterial({ map: boostTex });
function stripMesh(mat, cx, cz, wid, len, head, y) { // arrows point along heading
  const g = new T3.PlaneGeometry(wid, len); g.rotateX(-Math.PI / 2); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i), uv.getY(i) * len / 2.4);
  const m = new T3.Mesh(g, mat); m.rotation.y = head + Math.PI; m.position.set(cx + OX, y || 0.03, cz + OZ); m.userData.lvl = BUILD_LVL; scene.add(m); return m;
}
function lBoost(x0, x1, z0, z1, head, speed, y) {
  const alongX = Math.abs(Math.sin(head)) > 0.7, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  stripMesh(boostMat, cx, cz, alongX ? z1 - z0 : x1 - x0, alongX ? x1 - x0 : z1 - z0, head, (y || 0) + 0.04);
  BOOSTS.push({ lvl: BUILD_LVL, x0: x0 + OX, x1: x1 + OX, z0: z0 + OZ, z1: z1 + OZ, head, speed: speed || 16 });
}
function lLaunch(x, z, r, tx, ty, tz, tf, o) {
  o = o || {}; const L = { lvl: BUILD_LVL, x: x + OX, z: z + OZ, r, tx: tx + OX, ty, tz: tz + OZ, tf, cd: 0, name: o.name || 'Launch Plate', mesh: null };
  const y = o.y || 0, ring = prop(new T3.TorusGeometry(r * 0.85, 0.18, 8, 24), o.col || 0xffd23f, x, y + 0.12, z, Math.PI / 2, 0, 0, 0.03);
  L.mesh = prop(new T3.CylinderGeometry(r * 0.75, r * 0.85, 0.22, 24), o.base || 0x3d7dff, x, y + 0.11, z, 0, 0, 0, 0.04);
  const ar = prop(new T3.ConeGeometry(0.45, 1.1, 4), o.col || 0xffd23f, x, y + 0.35, z, 0, 0, 0, 0.02); const hd = Math.atan2(tx - x, tz - z); ar.rotation.set(Math.PI / 2, 0, 0); ar.rotation.order = 'YXZ'; ar.rotation.y = hd;
  L.ring = ring; LAUNCHERS.push(L); return L;
}
const swirlTex = c => canvasTex(128, 128, (g, w, h) => { const gr = g.createRadialGradient(64, 64, 4, 64, 64, 64); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.35, c); gr.addColorStop(1, '#1a0f24'); g.fillStyle = gr; g.fillRect(0, 0, w, h); g.strokeStyle = '#ffffff88'; g.lineWidth = 4; for (let i = 0; i < 4; i++) { g.beginPath(); for (let a = 0; a < 5; a += 0.1) { const r = a * 11, an = a + i * Math.PI / 2; g.lineTo(64 + Math.cos(an) * r, 64 + Math.sin(an) * r); } g.stroke(); } });
function portalEnd(e, col, hex) {
  const r = 1.9, n = [Math.sin(e[3]), Math.cos(e[3])], ring = prop(new T3.TorusGeometry(r, 0.28, 10, 28), hex, e[0], e[1] + r + 0.05, e[2], 0, e[3], 0, 0.04);
  const disc = new T3.Mesh(new T3.CircleGeometry(r * 0.95, 28), new T3.MeshBasicMaterial({ map: swirlTex(col), side: T3.DoubleSide, transparent: true, opacity: 0.9 }));
  ring.userData.ghostOK = true; disc.position.set(e[0] + OX, e[1] + r + 0.05, e[2] + OZ); disc.rotation.y = e[3]; disc.userData.lvl = BUILD_LVL; scene.add(disc);
  return { x: e[0] + OX, y: e[1], z: e[2] + OZ, h: e[3], n, r, disc, ring };
}
function lPortal(a, b, o) { const P = { lvl: BUILD_LVL, a: portalEnd(a, '#3d9dff', 0x3d9dff), b: portalEnd(b, '#ff8c42', 0xff8c42), cd: 0, name: (o && o.name) || 'Portal' }; PORTALS.push(P); return P; }
function lTurret(x, y, z, yaw0, sweep, spd, range, half) {
  const g = group(x, y, z), head = new T3.Group(); g.add(head); head.position.y = 2.4; g.userData.ghostOK = true;
  for (let i = 0; i < 3; i++) { const a = i * TAU / 3, leg = mesh(new T3.CylinderGeometry(0.12, 0.12, 2.8, 6), toon(0x39415c), 0.03, g); leg.position.set(Math.sin(a) * 0.9, 1.1, Math.cos(a) * 0.9); leg.rotation.set(Math.cos(a) * 0.35, 0, -Math.sin(a) * 0.35); }
  mesh(new T3.BoxGeometry(1.5, 1.1, 1.8), toon(0xeef2f7), 0.05, head); const lens = mesh(new T3.SphereGeometry(0.32, 12, 10), new T3.MeshBasicMaterial({ color: 0xff2040 }), 0.03, head); lens.position.z = 0.92;
  for (const sx of [-0.85, 0.85]) { const fin = mesh(new T3.BoxGeometry(0.18, 0.9, 1.3), toon(0x39415c), 0.03, head); fin.position.x = sx; }
  const cg = new T3.ConeGeometry(range * Math.tan(half), range, 24, 1, true); cg.rotateX(-Math.PI / 2); cg.translate(0, 0, range / 2);
  const cone = new T3.Mesh(cg, new T3.MeshBasicMaterial({ color: 0xff2040, transparent: true, opacity: 0.13, side: T3.DoubleSide, depthWrite: false })); head.add(cone); cone.position.z = 0.9;
  const beam = new T3.Mesh(new T3.CylinderGeometry(0.05, 0.05, 1, 6), new T3.MeshBasicMaterial({ color: 0xff2040 })); beam.visible = false; beam.userData.lvl = BUILD_LVL; scene.add(beam);
  const t = { lvl: BUILD_LVL, x: x + OX, y: y + 2.4, z: z + OZ, yaw0, sweep, spd, range, half, yaw: yaw0, head, cone, lens, beam, expo: 0 };
  TURRETS.push(t); return t;
}
function lBumper(x, z, r, h, col, y) {
  y = y || 0; const g = group(x, y, z), body = mesh(new T3.CylinderGeometry(r, r * 1.1, h, 24), toon(col), 0.06, g); body.position.y = h / 2;
  const cap = mesh(new T3.CylinderGeometry(r * 1.15, r * 1.15, 0.4, 24), toon(0xffffff), 0.05, g); cap.position.y = h + 0.2;
  const ring = mesh(new T3.TorusGeometry(r * 1.05, 0.2, 8, 24), new T3.MeshBasicMaterial({ color: 0xffd23f }), 0, g); ring.rotation.x = Math.PI / 2; ring.position.y = h * 0.55;
  g.userData.ghostOK = true; const B = { lvl: BUILD_LVL, x: x + OX, z: z + OZ, y, r, h, g, lit: 0 }; BUMPERS.push(B); return B;
}
const sparkleTex = canvasTex(64, 64, (g, w, h) => { const gr = g.createRadialGradient(32, 32, 1, 32, 32, 30); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.3, '#fff6a8aa'); gr.addColorStop(1, '#fff6a800'); g.fillStyle = gr; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.fillRect(30, 2, 4, 60); g.fillRect(2, 30, 60, 4); });
function lSecret(name, x, y, z, r) {
  const sp = new T3.Sprite(new T3.SpriteMaterial({ map: sparkleTex, transparent: true, depthWrite: false })); sp.position.set(x + OX, y, z + OZ); sp.scale.set(1.2, 1.2, 1); sp.userData.lvl = BUILD_LVL; scene.add(sp);
  const s = { lvl: BUILD_LVL, name, x: x + OX, y, z: z + OZ, r: r || 3, sp }; SECRETS.push(s); return s;
}
// green chevron wall-ride panels (axis-aligned walls). value/lo/hi are local; normal side is decided on contact.
const wallTex = canvasTex(64, 64, (g, w, h) => { g.fillStyle = '#1f6b3a'; g.fillRect(0, 0, w, h); g.strokeStyle = '#7cff6b'; g.lineWidth = 7; for (const y of [10, 42]) { g.beginPath(); g.moveTo(6, y + 16); g.lineTo(32, y); g.lineTo(58, y + 16); g.stroke(); } }, 1, 1);
function lWall(name, axis, value, lo, hi, y0, y1, grip, faces) {
  const off = axis === 'x' ? OX : OZ, offL = axis === 'x' ? OZ : OX;
  const s = { name, axis, value: value + off, lo: lo + offL, hi: hi + offL, y0, y1, grip: grip || 0.85, color: '#7cff6b', lvl: BUILD_LVL };
  WALL_RIDE_SURFACES.push(s);
  for (const f of (faces || [1, -1])) { // decal on each requested face
    const len = hi - lo, ht = y1 - y0, g = new T3.PlaneGeometry(len, ht); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * len / 4, uv.getY(i) * ht / 4);
    const m = new T3.Mesh(g, new T3.MeshBasicMaterial({ map: wallTex, transparent: true, opacity: 0.85 })); m.userData.lvl = BUILD_LVL; scene.add(m);
    if (axis === 'x') { m.position.set(s.value + f * 0.06, (y0 + y1) / 2, (s.lo + s.hi) / 2); m.rotation.y = f > 0 ? Math.PI / 2 : -Math.PI / 2; }
    else { m.position.set((s.lo + s.hi) / 2, (y0 + y1) / 2, s.value + f * 0.06); m.rotation.y = f > 0 ? 0 : Math.PI; }
  }
  return s;
}
const lMover = fn => { MOVERS.push({ lvl: BUILD_LVL, fn }); };
const lHazard = h => { h.lvl = BUILD_LVL; HAZARDS.push(h); return h; };
// a rail that moves with something (alien trays). setOffset(dx,dy,dz) each frame.
function movingRail(r) { r.base = [r.a.slice(), r.b.slice()]; r.mpos = r.mesh.position.clone(); r.setOffset = (dx, dy, dz) => { for (let i = 0; i < 3; i++) { const o = [dx, dy, dz][i]; r.a[i] = r.base[0][i] + o; r.b[i] = r.base[1][i] + o; } r.mesh.position.set(r.mpos.x + dx, r.mpos.y + dy, r.mpos.z + dz); }; return r; }
// perimeter shell: tall solid walls just inside the bounds (visual) + optional ceiling
function shell(def, wallMat, h, ceilCol) {
  const b = def.b, w = b[1] - b[0], d = b[3] - b[2], cx = (b[0] + b[1]) / 2, cz = (b[2] + b[3]) / 2;
  for (const [x, z, ry, len] of [[cx, b[2], 0, w], [cx, b[3], Math.PI, w], [b[0], cz, Math.PI / 2, d], [b[1], cz, -Math.PI / 2, d]]) { const m = prop(new T3.PlaneGeometry(len, h), wallMat, x, h / 2, z, 0, ry, 0, 0); }
  if (ceilCol !== undefined) prop(new T3.PlaneGeometry(w, d), new T3.MeshBasicMaterial({ color: ceilCol }), cx, h, cz, Math.PI / 2, 0, 0, 0);
}

/* ================= v2 levels =================
   Each builder: beginLevel(def, ox, oz) → shapes / meshes / rails / tracks in local coords → endLevel(def).
   Design notes for every map live in docs/LEVEL_DESIGN_V2.md. */
const labelTex = (text, bg, fg, w, h, font) => canvasTex(w || 256, h || 64, (g, W_, H_) => { g.fillStyle = bg; g.fillRect(0, 0, W_, H_); g.strokeStyle = '#1a0f24'; g.lineWidth = 6; g.strokeRect(3, 3, W_ - 6, H_ - 6); g.font = (font || Math.round(H_ * 0.62) + 'px Bangers, sans-serif'); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = fg; g.fillText(text, W_ / 2, H_ / 2 + 2); });
const noiseTex = (base, dots, n, rx, ry, extra) => canvasTex(128, 128, (g, w, h) => { g.fillStyle = base; g.fillRect(0, 0, w, h); for (let i = 0; i < n; i++) { g.fillStyle = dots[i % dots.length]; g.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 3, 2 + Math.random() * 3); } if (extra) extra(g, w, h); }, rx, ry);
function finishLetters(def) { def.letters = def.word.split('').map((c, i) => [c, def.L[i][0] + def.ox, def.L[i][1], def.L[i][2] + def.oz]); }
function levelDef(def, ox, oz) { def.ox = ox; def.oz = oz; return beginLevel(def, ox, oz); }
function closeLevel(def) { finishLetters(def); endLevel(); }

/* ---------- 1. DECK PARK: a real skatepark, honestly built ---------- */
{
  const def = levelDef({ name: 'Deck Park', hook: 'Real park, deck scale: bowl, halfpipe, spine, stairs, loop.', b: [-72, 72, -56, 56], s: [-60, -4, Math.PI / 2], color: 0xa9adb3, sky: 0x86c5f4, fog: 0xbfe3ff, fogNear: 140, fogFar: 420, word: 'DECKS' }, 400, 0);
  const conc = noiseTex('#c4c8cd', ['#b3b8be', '#d6d9dd', '#a9aeb5'], 500, 1, 1, (g, w, h) => { g.strokeStyle = '#8e949c'; g.lineWidth = 2; g.strokeRect(0, 0, w, h); });
  const concM = toon(0xffffff, conc), concDark = toon(0x9da3ab, conc), poolM = toon(0x9fd8f0, conc), steel = toon(0x5d6b7a);
  prop(new T3.PlaneGeometry(144, 112), toon(0xffffff, canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#b4b9bf'; g.fillRect(0, 0, w, h); for (let i = 0; i < 2600; i++) { g.fillStyle = ['#a6acb3', '#c3c7cc', '#9ea4ab', '#cdd0d4'][i % 4]; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 1 + Math.random() * 3); }
    for (let i = 0; i < 5; i++) { const gr = g.createRadialGradient(0, 0, 2, 0, 0, 40); gr.addColorStop(0, 'rgba(70,74,82,0.28)'); gr.addColorStop(1, 'rgba(70,74,82,0)'); g.save(); g.translate(Math.random() * w, Math.random() * h); g.scale(1.6, 0.8); g.fillStyle = gr; g.fillRect(-40, -40, 80, 80); g.restore(); }
    g.strokeStyle = '#7d838b'; g.lineWidth = 3; g.strokeRect(0, 0, w, h); g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke();
    g.strokeStyle = 'rgba(90,95,102,0.5)'; g.lineWidth = 1; g.beginPath(); g.moveTo(40, 30); g.lineTo(58, 52); g.lineTo(52, 75); g.moveTo(180, 150); g.lineTo(196, 170); g.stroke(); }, 9, 7)), 0, 0.01, 0, -Math.PI / 2, 0, 0, 0).material.color.set(0xa4a9b0);
  // plaza: manual pad + low ledges (all ollie-able, coping on every edge)
  const pad = lB(-6, 6, -3, 3, 0.3, { name: 'Manual Pad' }); boxMesh(pad, concDark, 0.05); lRail('Manual Pad Coping', [-6, 0.34, 3], [6, 0.34, 3], { noLegs: true, th: 0.09 });
  for (const [x0, x1, z0, z1] of [[-16, -9, 7, 9], [10, 17, -11, -9]]) { const L = lB(x0, x1, z0, z1, 1.0, { name: 'Ledge' }); boxMesh(L, concDark, 0.06); lRail('Ledge Coping', [x0, 1.05, (z0 + z1) / 2], [x1, 1.05, (z0 + z1) / 2], { noLegs: true, th: 0.1 }); }
  // bowl (north-west): pool with full coping loop; entry from a south ramp and an east bank
  const bowl = lBowl(-46, 32, 6, 12, 5, -68, -24, 12, 52, { name: 'Bowl' }); surfMesh(bowl, -68, -24, 12, 52, 0.8, poolM); sideSkirts(-68, -24, 12, 52, 5, concDark);
  const cop = []; for (let i = 0; i <= 32; i++) { const a = i / 32 * TAU; cop.push([-46 + Math.cos(a) * 12.15, 5.07, 32 + Math.sin(a) * 12.15]); } lRailPath('Bowl Coping', cop.slice(0, 32), { closed: true });
  rampAny(lRZ(2, 12, -42, -30, 1, linF(5, 10), { name: 'Bowl Ramp' }), concM, 0.08); rampAny(lRX(-24, -14, 18, 46, -1, linF(5, 10), { name: 'Bowl Bank' }), concM, 0.08);
  // halfpipe (north-east): two vert walls facing each other, coping both sides, access ramp to the west deck
  for (const [lip, dir, d0, d1] of [[24, -1, 18, 24], [64, 1, 64, 70]]) { rampAny(lQPX(lip, 22, 50, dir, 6, 5, { name: 'Halfpipe' }), concM, 0.1, 24); boxMesh(lB(d0, d1, 22, 50, 5, { name: 'Halfpipe Deck' }), concDark, 0.1); lRail('Halfpipe Coping', [lip, 5.07, 22], [lip, 5.07, 50], { noLegs: true }); }
  rampAny(lRZ(12, 22, 18, 24, 1, linF(5, 10), { name: 'Deck Ramp' }), concM, 0.08);
  // pyramid funbox (south-east) with a top rail
  boxMesh(lB(34, 46, -36, -24, 2.4, { name: 'Funbox' }), concDark, 0.1);
  rampAny(lRX(28, 34, -36, -24, 1, linF(2.4, 6)), concM, 0.08); rampAny(lRX(46, 52, -36, -24, -1, linF(2.4, 6)), concM, 0.08);
  rampAny(lRZ(-42, -36, 34, 46, 1, linF(2.4, 6)), concM, 0.08); rampAny(lRZ(-24, -18, 34, 46, -1, linF(2.4, 6)), concM, 0.08);
  lRail('Funbox Rail', [36, 2.85, -30], [44, 2.85, -30], { legTo: 2.4 });
  // spine: two mellow transitions back to back with coping on the peak
  rampAny(lRX(56, 62, -50, -14, 1, cosF(3.2, 6)), concM, 0.1, 20); rampAny(lRX(62, 68, -50, -14, -1, cosF(3.2, 6)), concM, 0.1, 20); lRail('Spine Coping', [62, 3.27, -50], [62, 3.27, -14], { noLegs: true });
  // street (south-west): planter platform, bank up, three-step stair set, long handrail
  boxMesh(lB(-68, -44, -52, -32, 3.2, { name: 'Planter' }), concDark, 0.1); rampAny(lRX(-44, -34, -52, -38, -1, linF(3.2, 10)), concM, 0.08);
  [[-32, -29, 2.4], [-29, -26, 1.6], [-26, -23, 0.8]].forEach(([z0, z1, h]) => boxMesh(lB(-64, -50, z0, z1, h, { name: 'Stairs' }), concM, 0.06));
  lRail('Handrail', [-49, 4.2, -33], [-49, 1.0, -21], { legTo: 0 }); lRail('Planter Ledge', [-66, 3.65, -50], [-46, 3.65, -50], { legTo: 3.2 });
  // big vert wall (south) + the deck behind it (secret: only the Flow Rail reaches it)
  rampAny(lQPZ(-50, -18, 30, -1, 9, 8.5, { name: 'Vert Wall' }), concM, 0.12, 30); boxMesh(lB(-18, 30, -56, -50, 8.5, { name: 'Vert Deck' }), concDark, 0.1);
  lRail('Vert Coping', [-18, 8.57, -50], [30, 8.57, -50], { noLegs: true });
  lRailPath('Flow Rail', [[8, 1.0, -17], [8, 2.4, -24], [8, 4.4, -32], [8, 6.8, -40], [8, 9.3, -47], [8, 9.3, -53]], { posts: 1 });
  // Sponsor Loop: a full vertical loop beside the plaza (anti-grav, one-way +x)
  lTrack('Sponsor Loop', 120, t => {
    if (t < 0.15) { const k = t / 0.15; return [18 + 12 * k, 0, 0, 0, 1, 0]; }
    if (t < 0.85) { const a = (t - 0.15) / 0.7 * TAU; return [30 + 7 * Math.sin(a), 7 - 7 * Math.cos(a), 4 * (t - 0.15) / 0.7, -Math.sin(a), Math.cos(a), 0]; }
    const k = (t - 0.85) / 0.15; return [30 + 16 * k, 0, 4, 0, 1, 0];
  }, { w: 2.6, speed: 12 });
  // Billboard Climb → secret rooftop
  boxMesh(lB(-10, 10, 42, 54, 16, { name: 'Billboard' }), toon(0x39415c), 0.12);
  prop(new T3.PlaneGeometry(19, 9), new T3.MeshBasicMaterial({ map: labelTex('DECK PARK', '#ff3d7f', '#ffd23f', 512, 240) }), 0, 11, 41.9, 0, Math.PI, 0, 0);
  lTrack('Billboard Climb', 120, t => {
    if (t < 0.35) { const k = t / 0.35; return [0, 0, 20 + 17 * k, 0, 1, 0]; }
    if (t < 0.5) { const p = (t - 0.35) / 0.15 * Math.PI / 2; return [0, 5 - 5 * Math.cos(p), 37 + 5 * Math.sin(p) - 0.02, 0, Math.cos(p), -Math.sin(p)]; }
    if (t < 0.8) { const k = (t - 0.5) / 0.3; return [0, 5 + 10 * k, 41.98, 0, 0, -1]; }
    if (t < 0.88) { const p = (t - 0.8) / 0.08 * Math.PI / 2; return [0, 15 + Math.sin(p), 43 - Math.cos(p), 0, Math.sin(p), -Math.cos(p)]; }
    const k = (t - 0.88) / 0.12; return [0, 16, 43 + 4 * k, 0, 1, 0];
  }, { w: 2.6, speed: 12 });
  lRail('Billboard Edge', [-9, 16.45, 52], [9, 16.45, 52], { legTo: 16 });
  // chain-link fence wall rides
  lWall('Fence', 'z', 55.4, -20, 16, 0.5, 9, 0.85, [-1]); lWall('Fence', 'x', 71.4, -12, 20, 0.5, 9, 0.85, [-1]);
  const fence = canvasTex(64, 64, (g, w, h) => { g.strokeStyle = '#8b96a3'; g.lineWidth = 3; for (let i = -64; i < 128; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 64, 64); g.moveTo(i + 64, 0); g.lineTo(i, 64); g.stroke(); } }, 36, 3);
  shell(def, new T3.MeshBasicMaterial({ map: fence, transparent: true, side: T3.DoubleSide }), 12);
  for (let i = 0; i < 14; i++) { const x = -70 + i * 10.8; prop(new T3.CylinderGeometry(0.25, 0.25, 12, 6), steel, x, 6, 56, 0, 0, 0, 0.03); prop(new T3.CylinderGeometry(0.25, 0.25, 12, 6), steel, x, 6, -56, 0, 0, 0, 0.03); }
  for (let i = 0; i < 9; i++) { const x = -68 + i * 17; for (const z of [64, -64]) { prop(new T3.CylinderGeometry(0.6, 0.8, 6, 8), 0x7a5133, x, 3, z, 0, 0, 0, 0.04); prop(new T3.SphereGeometry(5, 10, 8), [0x4dbb6c, 0x3a9c57, 0x7cdb78][i % 3], x, 9, z, 0, 0, 0, 0.06); } }
  for (const [x, z] of [[-20, -16], [22, 16], [-20, 16]]) { prop(new T3.CylinderGeometry(0.2, 0.2, 14, 6), steel, x, 7, z, 0, 0, 0, 0.03); prop(new T3.BoxGeometry(2.4, 0.6, 1.2), 0xfff3b0, x, 14.2, z, 0, 0, 0, 0.03); }
  lSecret('Billboard Roof', 0, 16.9, 49, 4); lSecret('Vert Deck', 6, 9.4, -53, 3.5);
  def.L = [[-46, 7.6, 44.6], [25.2, 9.4, 36], [30, 13.4, 2], [62, 4.8, -32], [-49, 3.0, -27]];
  closeLevel(def);
}

/* ---------- 2. MOTHERSHIP: you are the specimen ---------- */
{
  const def = levelDef({ name: 'Mothership', hook: 'Radial ring ship. Grind the aliens. Climb the hull.', b: [-66, 66, -66, 66], s: [0, -45, Math.PI / 2], color: 0x2a2440, sky: 0x07040f, fog: 0x1c1233, fogNear: 90, fogFar: 300, word: 'PROBE' }, 700, 0);
  const ox = OX, oz = OZ;
  const hull = canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#3b3358'; g.fillRect(0, 0, w, h); g.strokeStyle = '#231d36'; g.lineWidth = 4; g.strokeRect(2, 2, 60, 60); g.strokeRect(66, 2, 60, 124); g.strokeRect(2, 66, 60, 60); g.fillStyle = '#54e6b2'; g.fillRect(10, 54, 30, 3); g.fillRect(74, 20, 3, 40); }, 24, 4);
  const floorT = canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#2f2849'; g.fillRect(0, 0, w, h); g.strokeStyle = '#4a3f72'; g.lineWidth = 3; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.beginPath(); for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; g.lineTo(16 + i * 32 + Math.cos(a) * 13, 16 + j * 32 + Math.sin(a) * 13); } g.closePath(); g.stroke(); } }, 30, 30);
  prop(new T3.PlaneGeometry(132, 132), toon(0xffffff, floorT), 0, 0.01, 0, -Math.PI / 2, 0, 0, 0);
  // perimeter: banked ring you can ride forever, a deck, then the hull wall (24 tall)
  var OX_M = OX, OZ_M = OZ;
  const ringF = qpF(8, 6), ring = addShape({ kind: 'ring', fn: (x, z) => { const r = Math.hypot(x - OX_M, z - OZ_M); if (r < 52) return -Infinity; if (r < 60) return ringF(r - 52); if (r < 64) return 6; return 24; } });
  const prof = []; for (let i = 0; i <= 16; i++) { const r = 52 + 8 * i / 16; prof.push(new T3.Vector2(r, ringF(r - 52))); } prof.push(new T3.Vector2(64, 6), new T3.Vector2(64, 24), new T3.Vector2(66.5, 24));
  const lathe = mesh(new T3.LatheGeometry(prof, 96), toon(0xffffff, hull), 0); lathe.position.set(OX, 0, OZ); lathe.material.side = T3.DoubleSide;
  const glowRing = prop(new T3.TorusGeometry(52.2, 0.18, 6, 96), new T3.MeshBasicMaterial({ color: 0x54e6b2 }), 0, 0.15, 0, Math.PI / 2, 0, 0, 0);
  prop(new T3.SphereGeometry(70, 32, 16, 0, TAU, 0, Math.PI / 2), new T3.MeshBasicMaterial({ color: 0x120b22, side: T3.BackSide }), 0, 24, 0, 0, 0, 0, 0);
  // central saucer dais with a ring rail around its plateau
  const dais = lMound(0, 0, 18, 3.2, 9, { name: 'Dais' }); const dprof = [new T3.Vector2(0.02, 3.2)]; for (let i = 0; i <= 14; i++) { const r = 9 + 9 * i / 14; dprof.push(new T3.Vector2(r, Math.max(0.02, dais.fn(r + OX, OZ)))); }
  const dm = mesh(new T3.LatheGeometry(dprof, 64), toon(0x6650a4), 0.06); dm.position.set(OX, 0, OZ); dm.material.side = T3.DoubleSide;
  const dr = []; for (let i = 0; i < 28; i++) { const a = i / 28 * TAU; dr.push([Math.cos(a) * 9.3, 3.26, Math.sin(a) * 9.3]); } lRailPath('Dais Ring', dr, { closed: true });
  const holo = prop(new T3.IcosahedronGeometry(3, 1), new T3.MeshBasicMaterial({ color: 0x54e6b2, wireframe: true }), 0, 9, 0, 0, 0, 0, 0);
  prop(new T3.CylinderGeometry(3.5, 0.6, 5.2, 24, 1, true), new T3.MeshBasicMaterial({ color: 0x54e6b2, transparent: true, opacity: 0.12, side: T3.DoubleSide, depthWrite: false }), 0, 6, 0, 0, 0, 0, 0);
  lMover((dt, t) => { holo.rotation.y = t * 0.6; holo.rotation.x = t * 0.25; holo.position.y = 9 + Math.sin(t * 1.4) * 0.4; });
  // four boost spokes into the dais
  lBoost(22, 36, -2, 2, -Math.PI / 2, 18); lBoost(-36, -22, -2, 2, Math.PI / 2, 18); lBoost(-2, 2, 22, 36, Math.PI, 18); lBoost(-2, 2, -36, -22, 0, 18);
  // lab stations: operating tables (with a ramp end + edge rail) and specimen tubes
  const metal = toon(0x8a98a8), glass = new T3.MeshBasicMaterial({ color: 0x7ce7ff, transparent: true, opacity: 0.25, depthWrite: false });
  const tube = (x, z, h, blob) => { lB(x - 1.9, x + 1.9, z - 1.9, z + 1.9, h, { name: 'Specimen Tube' }); prop(new T3.CylinderGeometry(2.0, 2.0, 0.8, 20), metal, x, 0.4, z); prop(new T3.CylinderGeometry(2.0, 2.0, 0.8, 20), metal, x, h - 0.4, z); prop(new T3.CylinderGeometry(1.9, 1.9, h - 1.6, 20, 1, true), glass, x, h / 2, z, 0, 0, 0, 0); prop(new T3.CylinderGeometry(1.7, 1.7, h - 2.4, 16), new T3.MeshBasicMaterial({ color: 0x3ddc84, transparent: true, opacity: 0.45 }), x, h / 2 - 0.3, z, 0, 0, 0, 0); const b = prop(new T3.SphereGeometry(0.9, 12, 10), blob, x, h / 2, z, 0, 0, 0, 0.04); lMover((dt, t) => { b.position.y = h / 2 + Math.sin(t * 0.9 + x) * 1.2; b.rotation.y = t; }); };
  for (const [cx, cz, ry] of [[21, 21, 0], [-21, 21, 1], [-21, -21, 0], [21, -21, 1]]) {
    const alongX = !ry, x0 = alongX ? cx - 5 : cx - 2.5, x1 = alongX ? cx + 5 : cx + 2.5, z0 = alongX ? cz - 2.5 : cz - 5, z1 = alongX ? cz + 2.5 : cz + 5;
    boxMesh(lB(x0, x1, z0, z1, 1.8, { name: 'Operating Table' }), metal, 0.08);
    if (alongX) { rampAny(lRX(x0 - 4, x0, z0, z1, 1, linF(1.8, 4)), toon(0x6c7a8a), 0.06); lRail('Table Edge', [x0, 1.85, z1], [x1, 1.85, z1], { noLegs: true }); }
    else { rampAny(lRZ(z0 - 4, z0, x0, x1, 1, linF(1.8, 4)), toon(0x6c7a8a), 0.06); lRail('Table Edge', [x1, 1.85, z0], [x1, 1.85, z1], { noLegs: true }); }
    prop(new T3.BoxGeometry(alongX ? 9.6 : 0.4, 0.15, alongX ? 0.4 : 9.6), 0x54e6b2, cx, 1.9, cz, 0, 0, 0, 0);
    tube(cx + (alongX ? 0 : 6) * Math.sign(cx), cz + (alongX ? 6 : 0) * Math.sign(cz), 9, toon(0xff7bd5));
  }
  tube(49, 0, 12, toon(0xffd23f)); // the tall one: secret on top, reached off Grek's fin
  // giant aliens: they side-step along chords facing the dais; tray + dorsal fin are moving rails, planted feet collide
  const ALIENS = [{ name: 'Zorp', a: [-24, -40], b: [24, -40], f: [0, 1], per: 22 }, { name: 'Grek', a: [40, -24], b: [40, 24], f: [-1, 0], per: 26 }, { name: 'Vuul', a: [24, 40], b: [-24, 40], f: [0, -1], per: 20 }];
  const suit = toon(0x8f86b8), suitD = toon(0x5d557f), skinA = toon(0x9be7a0), piping = toon(0xffb347), eye = new T3.MeshBasicMaterial({ color: 0x0a0612 });
  for (const A of ALIENS) {
    const sx = A.b[0] - A.a[0], sz = A.b[1] - A.a[1], sl = Math.hypot(sx, sz), s = [sx / sl, sz / sl], f = A.f, mid = [(A.a[0] + A.b[0]) / 2, (A.a[1] + A.b[1]) / 2];
    const g = group(mid[0], 0, mid[1]); g.rotation.y = Math.atan2(f[0], f[1]); g.userData.ghostOK = true;
    const legs = [];
    for (const side of [-1, 1]) { const hip = new T3.Group(); g.add(hip); hip.position.set(side * 1.7, 8.5, 0); mesh(new T3.BoxGeometry(1.4, 4.6, 1.6), suit, 0.08, hip).position.y = -2.3; const knee = new T3.Group(); hip.add(knee); knee.position.y = -4.6; mesh(new T3.BoxGeometry(1.1, 4.2, 1.3), suitD, 0.08, knee).position.y = -2.1; const foot = mesh(new T3.BoxGeometry(1.8, 0.9, 3), suitD, 0.08, knee); foot.position.set(0, -4.2, 0.5); const pipe = mesh(new T3.BoxGeometry(0.2, 3.6, 0.2), piping, 0, knee); pipe.position.set(0, -2, 0.75); legs.push({ hip, knee, side }); }
    const torso = mesh(new T3.CylinderGeometry(2.6, 1.8, 6.5, 6), suit, 0.1, g); torso.position.y = 11.5;
    mesh(new T3.BoxGeometry(6.6, 0.6, 2.2), piping, 0.04, g).position.y = 14.4;
    const head = new T3.Group(); g.add(head); head.position.y = 16.6; const hm = mesh(new T3.SphereGeometry(2, 18, 14), skinA, 0.08, head); hm.scale.set(1, 1.35, 1);
    for (const ex of [-0.8, 0.8]) { const e = mesh(new T3.SphereGeometry(0.7, 12, 10), eye, 0, head); e.position.set(ex, 0.3, 1.55); e.scale.set(1, 1.5, 0.5); e.rotation.z = ex * 0.4; }
    const arms = []; for (const side of [-1, 1]) { const sh = new T3.Group(); g.add(sh); sh.position.set(side * 3, 13.8, 0); const up = mesh(new T3.BoxGeometry(0.9, 6, 0.9), suit, 0.06, sh); up.position.set(0, -3, 0.6); up.rotation.x = -0.25; const fo = mesh(new T3.BoxGeometry(0.75, 5.6, 0.75), skinA, 0.06, sh); fo.position.set(0, -7.6, 2.0); fo.rotation.x = -0.55; arms.push(sh); }
    const tray = mesh(new T3.BoxGeometry(8.4, 0.35, 2.2), metal, 0.06, g); tray.position.set(0, 3.45, 2.7);
    const fin = mesh(new T3.BoxGeometry(0.5, 9.6, 0.5), piping, 0.04, g); fin.position.set(0, 8.2, -3.6); fin.rotation.x = -Math.atan2(4.8, 8.5);
    // rails start at the patrol midpoint and are offset as the alien moves
    const trayR = movingRail(lRail(A.name + "'s Tray", [mid[0] + f[0] * 2.7 - s[0] * 4, 3.65, mid[1] + f[1] * 2.7 - s[1] * 4], [mid[0] + f[0] * 2.7 + s[0] * 4, 3.65, mid[1] + f[1] * 2.7 + s[1] * 4], { noLegs: true, th: 0.16 }));
    const finR = movingRail(lRail(A.name + "'s Suit Fin", [mid[0] - f[0] * 1.2, 4.0, mid[1] - f[1] * 1.2], [mid[0] - f[0] * 6, 12.5, mid[1] - f[1] * 6], { noLegs: true, th: 0.16 }));
    trayR.mesh.visible = finR.mesh.visible = true; trayR.mesh.material = finR.mesh.material = piping;
    A.pos = [mid[0], mid[1]]; A.feet = [[0, 0, 1], [0, 0, 1]];
    for (let k = 0; k < 2; k++) lDyn((x, z) => { const ft = A.feet[k]; if (!ft[2]) return -Infinity; const lx = x - ft[0], lz = z - ft[1], u = lx * s[0] + lz * s[1], v = lx * f[0] + lz * f[1]; return Math.abs(u) < 1.0 && Math.abs(v - 0.5) < 1.5 ? 1.1 : -Infinity; });
    const phase = Math.random() * 6;
    lMover((dt, t) => {
      const k = 0.5 - 0.5 * Math.cos(TAU * (t + phase) / A.per), px = A.a[0] + sx * k, pz = A.a[1] + sz * k, vel = Math.sin(TAU * (t + phase) / A.per);
      A.pos = [px, pz]; g.position.set(px + ox, 0, pz + oz);
      const off = [px - mid[0], pz - mid[1]]; trayR.setOffset(off[0], 0, off[1]); finR.setOffset(off[0], 0, off[1]);
      const w = t * 2.2 + phase, sw = Math.sin(w) * Math.min(1, Math.abs(vel) * 3);
      legs.forEach((L, i) => { const ph = i ? sw : -sw; L.hip.rotation.z = ph * 0.22 * L.side; L.knee.rotation.z = -Math.max(0, ph) * 0.3 * L.side; const lift = Math.max(0, i ? Math.sin(w) : -Math.sin(w)); A.feet[i] = [px + ox + s[0] * L.side * 1.7, pz + oz + s[1] * L.side * 1.7, lift < 0.25 ? 1 : 0]; });
      arms.forEach((a, i) => { a.rotation.x = Math.sin(w * 0.5 + i) * 0.05; }); head.rotation.y = Math.sin(t * 0.4 + phase) * 0.5; torso.position.y = 11.5 + Math.abs(Math.sin(w)) * 0.15;
    });
  }
  // Tractor Helix: from the bank deck up the hull wall, over the top into the Cryo Vault (secret)
  const th0 = -Math.PI / 4 - 0.9 * Math.PI;
  lTrack('Tractor Helix', 240, t => {
    if (t < 0.86) { const u = t / 0.86, e = 1 - (1 - u) * (1 - u), a = th0 + 0.9 * Math.PI * e, ci = Math.cos(a), si = Math.sin(a);
      if (u < 0.1) { const k = u / 0.1, r = 61.5 + 2.46 * k * k, y = 6 + 2 * k * k; return [ci * r, y, si * r, -ci * k, 1 - k, -si * k]; }
      const r = 63.96, y = 8 + 15 * (u - 0.1) / 0.9; return [ci * r, y, si * r, -ci, 0, -si]; }
    const a = -Math.PI / 4, ci = Math.cos(a), si = Math.sin(a);
    if (t < 0.93) { const p = (t - 0.86) / 0.07 * Math.PI / 2, r = 65 - Math.cos(p), y = 23 + Math.sin(p); return [ci * r, y, si * r, -ci * Math.cos(p), Math.sin(p), -si * Math.cos(p)]; }
    const k = (t - 0.93) / 0.07, r = 65 + 2.6 * k; return [ci * r, 24, si * r, 0, 1, 0];
  }, { w: 3.2, speed: 18, guard: false });
  // the vault: a sunk room in the SE corner outside the hull; a launch plate fires you back in
  ring.fn = ((base) => (x, z) => { const lx = x - OX_M, lz = z - OZ_M; if (lx > 48.5 && lz < -48.5) return 0.02; return base(x, z); })(ring.fn);
  for (const [x, z] of [[52, -62], [62, -52], [62, -62]]) { prop(new T3.CylinderGeometry(1.6, 1.6, 7, 16, 1, true), glass, x, 3.5, z, 0, 0, 0, 0); prop(new T3.BoxGeometry(2, 4, 1), toon(0xbfe8ff), x, 2.4, z, 0, 0.4, 0, 0.04); }
  prop(new T3.PlaneGeometry(17.5, 0.02), new T3.MeshBasicMaterial({ color: 0x7ce7ff }), 57, 0.04, -57, -Math.PI / 2, 0, 0, 0);
  { const top = toon(0x3b3358), shp = new T3.Shape(); shp.moveTo(-66, -66); shp.lineTo(48.5, -66); shp.lineTo(48.5, -48.5); shp.lineTo(66, -48.5); shp.lineTo(66, 66); shp.lineTo(-66, 66); shp.lineTo(-66, -66); const hole = new T3.Path(); hole.absarc(0, 0, 66, 0, TAU, true); shp.holes.push(hole);
    const tg = new T3.ShapeGeometry(shp, 48); tg.rotateX(Math.PI / 2); const tm = mesh(tg, top, 0); tm.position.set(OX, 24.02, OZ); tm.material.side = T3.DoubleSide;
    const vw = toon(0x2a2440, hull.clone()); prop(new T3.BoxGeometry(0.4, 24, 17.5), vw, 48.3, 12, -57.25, 0, 0, 0, 0.04); prop(new T3.BoxGeometry(17.5, 24, 0.4), vw, 57.25, 12, -48.3, 0, 0, 0, 0.04); }
  lLaunch(57, -57, 2, 30, 0, -30, 4.6, { name: 'Vault Ejector' });
  lSecret('Cryo Vault', 55, 1.4, -55, 5); lSecret('Specimen Tube', 49, 12.9, 0, 3);
  { const sp = []; for (let i = 0; i < 260; i++) { const a = Math.random() * TAU, e = 0.08 + Math.random() * 1.3; sp.push(ox + Math.cos(a) * 68 * Math.cos(e), 24 + 66 * Math.sin(e), oz + Math.sin(a) * 68 * Math.cos(e)); } const sg = new T3.BufferGeometry(); sg.setAttribute('position', new T3.Float32BufferAttribute(sp, 3)); const st = new T3.Points(sg, new T3.PointsMaterial({ color: 0xffffff, size: 0.5 })); st.userData.lvl = BUILD_LVL; scene.add(st); }
  const hp = (a, y) => [Math.cos(a) * 63.4, y, Math.sin(a) * 63.4];
  const ha = th0 + 0.9 * Math.PI * (1 - 0.25), oPos = hp(ha, 8 + 15 * (0.5 - 0.1) / 0.9);
  def.L = [[0, 3.7, 9.3], [0, 4.1, -37.3], oPos, [55, 1.2, -60], [0, 7, 62]];
  closeLevel(def);
}

/* ---------- 3. TEST CHAMBER 09: every surface is a sentence ---------- */
{
  const def = levelDef({ name: 'Test Chamber 09', hook: 'Hub + three test wings, portals, gel, and a laser turret.', b: [-70, 70, -50, 50], s: [-16, 0, Math.PI / 2], color: 0xe8ecf1, sky: 0x1b1e25, fog: 0x2a2f38, fogNear: 100, fogFar: 300, word: 'TESTS' }, 1000, 0);
  const panel = canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#eef1f5'; g.fillRect(0, 0, w, h); g.strokeStyle = '#b9c1cc'; g.lineWidth = 3; g.strokeRect(2, 2, 60, 60); g.strokeRect(66, 2, 60, 60); g.strokeRect(2, 66, 60, 60); g.strokeRect(66, 66, 60, 60); }, 1, 1);
  const panelM = toon(0xffffff, panel), darkT = canvasTex(64, 64, (g, w, h) => { g.fillStyle = '#3a404b'; g.fillRect(0, 0, w, h); g.strokeStyle = '#272c34'; g.lineWidth = 3; g.strokeRect(2, 2, 60, 28); g.strokeRect(2, 34, 60, 28); }, 1, 1), darkM = toon(0xffffff, darkT);
  const fl = canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#e4e8ee'; g.fillRect(0, 0, w, h); g.fillStyle = '#d5dae2'; g.fillRect(128, 0, 128, 128); g.fillRect(0, 128, 128, 128); g.strokeStyle = '#9aa3b0'; g.lineWidth = 4; for (const o of [2, 130]) for (const q of [2, 130]) g.strokeRect(o, q, 124, 124);
    g.fillStyle = '#9aa3b0'; for (const [x, y] of [[10, 10], [118, 10], [10, 118], [118, 118], [138, 138], [246, 138], [138, 246], [246, 246], [138, 10], [246, 10], [10, 138], [10, 246]]) { g.beginPath(); g.arc(x, y, 3, 0, TAU); g.fill(); } }, 17.5, 12.5);
  prop(new T3.PlaneGeometry(140, 100), toon(0xc2c8d0, fl), 0, 0.01, 0, -Math.PI / 2, 0, 0, 0);
  const wallBox = (x0, x1, z0, z1, h) => { const s = lB(x0, x1, z0, z1, h, { name: 'Chamber Wall' }); const m = boxMesh(s, darkM, 0.06); return s; };
  // dividers with doorways: west / east walls run full depth; north / south close the hub
  wallBox(-25, -24, -50, -6, 14); wallBox(-25, -24, 6, 50, 14); wallBox(24, 25, -50, -6, 14); wallBox(24, 25, 6, 50, 14);
  wallBox(-24, -6, 18, 19, 14); wallBox(6, 24, 18, 19, 14); wallBox(-24, -6, -19, -18, 14); wallBox(6, 24, -19, -18, 14);
  shell(def, darkM, 24, 0x2a2f38);
  const sign = (text, x, z, ry, col) => prop(new T3.PlaneGeometry(9, 2.2), new T3.MeshBasicMaterial({ map: labelTex(text, col || '#ffffff', '#1a0f24', 256, 64) }), x, 10.5, z, 0, ry, 0, 0);
  sign('01 MOMENTUM', -23.8, 0, Math.PI / 2); sign('02 GAUNTLET', 0, 17.8, Math.PI); sign('03 GRAV', 23.8, 0, -Math.PI / 2); sign('OBSERVATION', 0, -17.8, 0);
  // WEST: Momentum — gel strip, kicker, gap to a plateau; launch plate to an upper plateau
  lBoost(-40, -28, -2.5, 2.5, -Math.PI / 2, 16); rampAny(lRX(-48, -44, -4, 4, -1, linF(3, 4), { name: 'Kicker' }), panelM, 0.08);
  boxMesh(lB(-69, -52, -12, 12, 6, { name: 'Plateau' }), panelM, 0.1); lRail('Plateau Rail', [-66, 6.5, -9], [-55, 6.5, -9], { legTo: 6 });
  boxMesh(lB(-68, -54, 20, 40, 10, { name: 'Upper Plateau' }), panelM, 0.1); lRail('Upper Rail', [-66, 10.5, 30], [-56, 10.5, 30], { legTo: 10 });
  lLaunch(-58, 8, 1.8, -61, 10, 30, 1.4, { y: 6, name: 'Aerial Plate' });
  lWall('Panel Wall', 'x', -25.1, 8, 48, 0.5, 13, 0.85, [-1]);
  // portals stitch the wings into one loop: W → hub (heading north) → N → hub (heading east) → E → hub (heading west)
  lPortal([-68.6, 6, 0, Math.PI / 2], [0, 0, -14, 0], { name: 'Portal A' });
  lPortal([-21.5, 0, 46, Math.PI / 2], [-16, 0, -10, Math.PI / 2], { name: 'Portal B' });
  lPortal([30, 0, 24, Math.PI / 2], [16, 0, 12, -Math.PI / 2], { name: 'Portal C' });
  // NORTH: Gauntlet — turret on a plinth sweeping the room, cover blocks break line of sight
  boxMesh(lB(11, 17, 43, 49, 2, { name: 'Turret Plinth' }), darkM, 0.06); lTurret(14, 2, 46, Math.PI, 0.7, 0.4, 24, 0.19);
  for (const [x0, x1, z0, z1] of [[-12, -6, 30, 33], [6, 12, 36, 39], [-3, 3, 25, 27], [-20, -14, 38, 41]]) { boxMesh(lB(x0, x1, z0, z1, 2.6, { name: 'Cover' }), panelM, 0.06); }
  lRail('Gauntlet Rail', [-10, 3.1, 31.5], [-7, 3.1, 31.5], { legTo: 2.6 });
  // secret: a dim portal behind the cracked panel → the Den (a sealed room in the south-east)
  const crack = canvasTex(64, 64, (g, w, h) => { g.fillStyle = '#3a404b'; g.fillRect(0, 0, w, h); g.strokeStyle = '#11141a'; g.lineWidth = 2; g.beginPath(); g.moveTo(32, 0); g.lineTo(26, 20); g.lineTo(38, 34); g.lineTo(30, 64); g.moveTo(26, 20); g.lineTo(8, 28); g.moveTo(38, 34); g.lineTo(58, 40); g.stroke(); });
  prop(new T3.PlaneGeometry(6, 6), new T3.MeshBasicMaterial({ map: crack }), 23.9, 3, 30.5, 0, -Math.PI / 2, 0, 0);
  const den = lPortal([22.6, 0, 35, -Math.PI / 2], [48, 0, -47, 0], { name: 'Cracked Panel' }); den.a.ring.material = toon(0x6b7481); den.a.disc.material.opacity = 0.35;
  wallBox(29, 30, -50, -28, 14); wallBox(29, 70, -29, -28, 14);
  boxMesh(lB(57, 63, -47.5, -44.5, 3, { name: 'Crate' }), toon(0xb98762), 0.06); boxMesh(lB(34, 38, -47, -43, 2, { name: 'Crate' }), toon(0xd8b68a), 0.06);
  prop(new T3.PlaneGeometry(12, 6), new T3.MeshBasicMaterial({ map: labelTex('DONT TRUST THE TESTS', '#3a404b', '#ff8c42', 512, 128) }), 48, 6, -28.6, 0, Math.PI, 0, 0);
  // EAST: Grav — floor lane → up the wall in a big arc → back down → portal home
  boxMesh(lB(66, 70, -28, 50, 24, { name: 'Grav Wall' }), panelM, 0.1);
  lTrack('Grav Arc', 200, t => {
    if (t < 0.2) { const k = t / 0.2; return [28 + 32 * k, 0, 0, 0, 1, 0]; }
    if (t < 0.3) { const p = (t - 0.2) / 0.1 * Math.PI / 2; return [60 + 6 * Math.sin(p) - 0.03, 6 - 6 * Math.cos(p), 0, -Math.sin(p), Math.cos(p), 0]; }
    if (t < 0.7) { const a = (t - 0.3) / 0.4 * Math.PI; return [65.97, 6 + 12 * Math.sin(a), 12 - 12 * Math.cos(a), -1, 0, 0]; }
    if (t < 0.8) { const p = (1 - (t - 0.7) / 0.1) * Math.PI / 2; return [60 + 6 * Math.sin(p) - 0.03, 6 - 6 * Math.cos(p), 24, -Math.sin(p), Math.cos(p), 0]; }
    const k = (t - 0.8) / 0.2; return [60 - 28 * k, 0, 24, 0, 1, 0];
  }, { w: 3, speed: 13 });
  for (const [x, z] of [[40, -12], [50, -18], [44, 36], [54, 40]]) { boxMesh(lB(x - 1.6, x + 1.6, z - 1.6, z + 1.6, 3.2, { name: 'Test Cube' }), toon(0xbfc7d2), 0.06); prop(new T3.BoxGeometry(3.3, 0.4, 0.4), 0xff8c42, x, 1.6, z + 1.6, 0, 0, 0, 0); }
  lRail('Grav Lane Rail', [34, 1.2, 12], [58, 1.2, 12]);
  // SOUTH: Observation — the box you can only top with the hub launch plate; panel quarter-pipes either side
  boxMesh(lB(-10, 10, -44, -32, 12, { name: 'Observation Box' }), darkM, 0.1);
  prop(new T3.PlaneGeometry(18, 3), new T3.MeshBasicMaterial({ color: 0x7ce7ff, transparent: true, opacity: 0.6 }), 0, 8, -31.9, 0, 0, 0, 0);
  rampAny(lQPZ(-46, -24, -12, -1, 5, 4.2, { name: 'Panel QP' }), panelM, 0.08); rampAny(lQPZ(-46, 12, 24, -1, 5, 4.2, { name: 'Panel QP' }), panelM, 0.08);
  boxMesh(lB(-24, -12, -50, -46, 4.2), panelM, 0.06); boxMesh(lB(12, 24, -50, -46, 4.2), panelM, 0.06);
  lLaunch(4, -8, 2, 0, 12, -38, 2.2, { name: 'Hub Plate' });
  lRail('Obs Roof Rail', [-8, 12.5, -42], [8, 12.5, -42], { legTo: 12 });
  lSecret('The Den', 48, 1.3, -40, 5); lSecret('Observation Deck', 0, 12.9, -37, 4);
  def.L = [[-57, 6.6, 0], [65.4, 18, 12], [-9, 1.1, 35], [-60, 11, 30], [56, 1.2, -40]];
  closeLevel(def);
}

/* ---------- 4. SNAKE TANK: terrarium terrain ---------- */
{
  const def = levelDef({ name: 'Snake Tank', hook: 'Pump the dunes, ride the coils, wall-ride the glass.', b: [-64, 64, -44, 44], s: [-52, -30, Math.PI / 2], color: 0xd9b77a, sky: 0x2b1d2a, fog: 0x3a2a33, fogNear: 110, fogFar: 300, word: 'SCALE' }, 1300, 0);
  const ox = OX, oz = OZ;
  const sand = noiseTex('#dcbc80', ['#c9a76a', '#ead19b', '#b8945a', '#f0dcae'], 900, 14, 10), sandM = toon(0xffffff, sand);
  prop(new T3.PlaneGeometry(128, 88), sandM, 0, 0.01, 0, -Math.PI / 2, 0, 0, 0);
  const rockT = noiseTex('#7d6a5a', ['#6a5849', '#927d6b', '#5a4a3d'], 700, 2, 2), rockM = toon(0xffffff, rockT);
  // dunes for pumping
  for (const [x, z, r, h] of [[-30, -22, 12, 2.2], [-8, -30, 10, 1.8], [10, -26, 8, 1.8], [50, -36, 7, 1.6], [-14, -6, 7, 1.4]]) { const m = lMound(x, z, r, h, 0, { name: 'Dune' }); surfMesh(m, x - r, x + r, z - r, z + r, 0.9, sandM); }
  // water dish: a round bowl with a sand berm around it
  const dish = (() => { const cx = -40 + OX, cz = 18 + OZ, rIn = 3.5, rOut = 8, D = 3.2, f = qpF(rOut - rIn, D); const s = { kind: 'dish', name: 'Water Dish', vert: 1 }; s.fn = (x, z) => { const r = Math.hypot(x - cx, z - cz); if (r < rIn) return -Infinity; if (r < rOut) return f(r - rIn); if (r < rOut + 0.6) return D; if (r < rOut + 6.6) { const k = Math.cos(Math.PI / 2 * (r - rOut - 0.6) / 6); return D * k * k; } return -Infinity; }; s.vertAt = (x, z) => { const dx = x - cx, dz = z - cz, r = Math.hypot(dx, dz) || 1; return [dx / r, dz / r, r <= rOut + 0.05 ? rOut - r : -1, cx + dx / r * rOut, cz + dz / r * rOut]; }; return addShape(s); })();
  const dprof = []; for (let i = 0; i <= 40; i++) { const r = 3.5 + 11.1 * i / 40; dprof.push(new T3.Vector2(r, Math.max(0.02, dish.fn(-40 + OX + r, 18 + OZ)))); }
  const dm = mesh(new T3.LatheGeometry(dprof, 48), toon(0x9fb6c4), 0.05); dm.position.set(-40 + OX, 0, 18 + OZ); dm.material.side = T3.DoubleSide;
  prop(new T3.CircleGeometry(4.2, 32), new T3.MeshBasicMaterial({ color: 0x5ec8ff, transparent: true, opacity: 0.7 }), -40, 0.12, 18, -Math.PI / 2, 0, 0, 0);
  const dc = []; for (let i = 0; i < 24; i++) { const a = i / 24 * TAU; dc.push([-40 + Math.cos(a) * 8.15, 3.27, 18 + Math.sin(a) * 8.15]); } lRailPath('Dish Rim', dc, { closed: true, mat: toon(0xdfe8f1) });
  // hide cave: hidden entrance (west, behind leaves), closed at the east end
  for (const [x0, x1, z0, z1] of [[6, 26, 12, 16.5], [6, 26, 23.5, 28], [26, 30, 12, 28]]) { boxMesh(lB(x0, x1, z0, z1, 7, { name: 'Hide Cave' }), rockM, 0.1); }
  const roof = mesh(new T3.CylinderGeometry(6.2, 6.2, 20, 16, 1, true, 0, Math.PI), new T3.MeshToonMaterial({ color: 0x7d6a5a, map: rockT, gradientMap: grad3, side: T3.DoubleSide }), 0); roof.rotation.set(0, 0, Math.PI / 2); roof.position.set(16 + OX, 2.2, 20 + OZ);
  for (let i = 0; i < 7; i++) { const lf = prop(new T3.SphereGeometry(2.4, 10, 6), [0x3a9c57, 0x4dbb6c, 0x2f7f47][i % 3], 4 + Math.random() * 1.5, 1.5 + i * 0.9, 15.5 + i * 1.3, 0.3, 0.2 * i, 1.1, 0.04); lf.scale.set(1.6, 0.3, 0.8); lf.userData.ghostOK = true; }
  // rock backdrop (north) with the heat-lamp ledge (secret, end of the branch grind and the vine track)
  boxMesh(lB(-64, 64, 40, 44, 24, { name: 'Rock Backdrop' }), rockM, 0.1);
  for (let i = 0; i < 18; i++) prop(new T3.DodecahedronGeometry(2 + Math.random() * 2.5, 0), rockM, -60 + i * 7, 3 + Math.random() * 18, 42.5, Math.random(), Math.random(), 0, 0.06).userData.ghostOK = true;
  boxMesh(lB(18, 40, 34, 40, 10, { name: 'Heat Lamp Ledge' }), rockM, 0.1);
  const lamp = prop(new T3.SphereGeometry(3.2, 16, 10, 0, TAU, 0, Math.PI / 2), 0x39415c, 29, 28, 37, Math.PI, 0, 0, 0.06); prop(new T3.SphereGeometry(1.4, 12, 10), new T3.MeshBasicMaterial({ color: 0xffb347 }), 29, 27, 37, 0, 0, 0, 0);
  prop(new T3.CylinderGeometry(1.6, 9, 17, 20, 1, true), new T3.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.08, side: T3.DoubleSide, depthWrite: false }), 29, 18.5, 37, 0, 0, 0, 0);
  // driftwood branch: a long uphill grind chain from the dunes to the ledge
  const bark = toon(0xd8c3a0);
  lRailPath('Driftwood Branch', [[-28, 0.9, -2], [-16, 2.4, 4], [-4, 4.5, 9], [8, 7.6, 12], [20, 9.4, 22], [28, 10.6, 31], [31, 10.6, 37]], { th: 0.42, mat: bark, posts: 0 });
  for (const [x, y, z, rz] of [[-10, 3.8, 6.5, 0.8], [2, 6.2, 10.5, -0.7], [24, 10.2, 27, 0.6]]) prop(new T3.CylinderGeometry(0.15, 0.25, 3, 6), bark, x, y + 1, z, 0, 0, rz, 0.03);
  prop(new T3.CylinderGeometry(0.6, 0.6, 0.9, 8), bark, -28, 0.45, -2, 0, 0, 0, 0.04).userData.ghostOK = true;
  // the snake: a coil of rollers; its head is the hazard
  const coil = []; for (let i = 0; i <= 64; i++) { const a = i / 64 * 4 * Math.PI, r = 4 + 10 * i / 64; coil.push([34 + Math.cos(a) * r, -10 + Math.sin(a) * r]); }
  coil.push([48 + 0, -14 + 2], [46, -20]);
  const cs = lTube(coil, 2.6, 1.6, { name: 'Snake Coil' }); surfMesh(cs, 17, 51, -27, 7, 0.4, sandM).position.y -= 0.12;
  // the snake: a ball python coiled in the sand. The body sits exactly on the roller you ride (top at ~1.6); the head rises on a neck,
  // watches you, and telegraphs a strike (pulls back, then lunges) if you get close in front of it
  const pyT = canvasTex(256, 64, (g, w, h) => {
    g.fillStyle = '#efdcaa'; g.fillRect(0, 0, w, h); g.fillStyle = '#c4954c'; g.fillRect(0, h * 0.18, w, h * 0.64);
    for (let i = 0; i < 4; i++) { const x = i * 64 + 18; g.fillStyle = '#3a2414'; g.beginPath(); g.ellipse(x, h / 2, 24, h * 0.3, 0, 0, TAU); g.fill(); g.beginPath(); g.ellipse(x + 34, h / 2 + (i % 2 ? 9 : -9), 9, 7, 0.5, 0, TAU); g.fill(); g.fillStyle = '#e8c27a'; g.beginPath(); g.ellipse(x, h / 2, 9, 5, 0, 0, TAU); g.fill(); }
    g.strokeStyle = 'rgba(40,20,5,0.18)'; g.lineWidth = 1; for (let x = -h; x < w; x += 7) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + h, h); g.stroke(); g.beginPath(); g.moveTo(x + h, 0); g.lineTo(x, h); g.stroke(); }
  }, 1, 1);
  const pyM = toon(0xffffff, pyT);
  const ccurve = new T3.CatmullRomCurve3(coil.map(p => new T3.Vector3(p[0] + OX, 0, p[1] + OZ))), cpts = ccurve.getSpacedPoints(320);
  const RB = 1.35, rFn = u => u < 0.09 ? RB * (0.22 + 0.78 * Math.sin(Math.PI / 2 * u / 0.09)) : u > 0.95 ? RB * (1 - 0.15 * (u - 0.95) / 0.05) : RB, yFn = r => 0.3 * r / RB;
  { const n = cpts.length, RS = 14, pos = [], uv = [], idx = []; let acc = 0; const Ls = [0]; for (let i = 1; i < n; i++) { acc += cpts[i].distanceTo(cpts[i - 1]); Ls.push(acc); }
    for (let i = 0; i < n; i++) { const p0 = cpts[Math.max(0, i - 1)], p1 = cpts[Math.min(n - 1, i + 1)], tx = p1.x - p0.x, tz = p1.z - p0.z, tl = Math.hypot(tx, tz) || 1, sx = tz / tl, sz = -tx / tl, u = Ls[i] / acc, r = rFn(u), cy = yFn(r);
      for (let j = 0; j <= RS; j++) { const th = j / RS * TAU, c = Math.cos(th), sn = Math.sin(th); pos.push(cpts[i].x + sx * sn * r, cy - c * r, cpts[i].z + sz * sn * r); uv.push(Ls[i] / 15, j / RS); } }
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < RS; j++) { const q = i * (RS + 1) + j, w2 = q + RS + 1; idx.push(q, q + 1, w2, w2, q + 1, w2 + 1); }
    const bg = new T3.BufferGeometry(); bg.setAttribute('position', new T3.Float32BufferAttribute(pos, 3)); bg.setAttribute('uv', new T3.Float32BufferAttribute(uv, 2)); bg.setIndex(idx); bg.computeVertexNormals();
    mesh(bg, pyM, 0.06).userData.ghostOK = true; }
  // shared vertex-coloured sphere for the neck (dark back, tan flanks, cream belly)
  const vtoon = () => { const m = toon(0xffffff); m.vertexColors = true; return m; };
  // head: a deformed sphere, wide at the jaw, narrow flat snout, striped like a ball python
  const HW = 1.5, HH = 1.15, HL = 2.5;
  const headShape = (x, y, z) => { const w = z > 0 ? 1 - 0.55 * z * z : 1 - 0.12 * z * z; return [x * w * HW, y * (y > 0 ? 0.62 : 0.5) * (z > 0 ? 1 - 0.25 * z : 1) * HH, z * HL]; };
  const headG = new T3.SphereGeometry(1, 28, 18); { const p = headG.attributes.position, c = [], col = new T3.Color();
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      col.set(y > 0.42 ? 0x4a2e19 : y > 0.24 ? 0xe2bf7c : y > 0.04 ? 0x3a2414 : (y > -0.06 && z > -0.55) ? 0x24150b : 0xf1e3bd); c.push(col.r, col.g, col.b);
      const q = headShape(x, y, z); p.setXYZ(i, q[0], q[1], q[2]); }
    headG.setAttribute('color', new T3.Float32BufferAttribute(c, 3)); headG.computeVertexNormals(); }
  const sh = new T3.Group(); sh.userData.lvl = BUILD_LVL; sh.userData.ghostOK = true; scene.add(sh);
  mesh(headG, vtoon(), 0.07, sh);
  const onHead = (x, y, z, out) => { const l = Math.hypot(x, y, z); const q = headShape(x / l, y / l, z / l); const n = new T3.Vector3(q[0], q[1], q[2]); return n.multiplyScalar(1 + (out || 0) / n.length()); };
  const eyeM = new T3.MeshBasicMaterial({ color: 0xffb627 }), blk = new T3.MeshBasicMaterial({ color: 0x0d0805 }), wht = new T3.MeshBasicMaterial({ color: 0xffffff });
  for (const sx of [-1, 1]) {
    const ep = onHead(0.82 * sx, 0.24, 0.5, -0.06), e = mesh(new T3.SphereGeometry(0.34, 14, 10), eyeM, 0.03, sh); e.position.copy(ep);
    const pu = mesh(new T3.BoxGeometry(0.05, 0.4, 0.07), blk, 0, sh); pu.position.copy(onHead(0.82 * sx, 0.24, 0.5, 0.27)); pu.lookAt(pu.position.clone().multiplyScalar(2)); pu.rotation.z += 0; 
    const gl = mesh(new T3.SphereGeometry(0.07, 6, 5), wht, 0, sh); gl.position.copy(onHead(0.8 * sx, 0.34, 0.6, 0.3));
    const br = mesh(new T3.SphereGeometry(0.42, 10, 6), toon(0x3a2414), 0.03, sh); br.position.copy(onHead(0.7 * sx, 0.5, 0.45, -0.12)); br.scale.set(1, 0.35, 1.3); br.rotation.y = sx * 0.3;
    const no = mesh(new T3.SphereGeometry(0.09, 6, 5), blk, 0, sh); no.position.copy(onHead(0.22 * sx, 0.32, 0.93, 0.02));
  }
  const tongue = new T3.Group(); sh.add(tongue); tongue.position.copy(onHead(0, -0.05, 1, -0.1)); const tgM = new T3.MeshBasicMaterial({ color: 0xe8203f });
  mesh(new T3.BoxGeometry(0.11, 0.05, 1.1), tgM, 0, tongue).position.z = 0.55;
  for (const sx of [-1, 1]) { const pr = mesh(new T3.BoxGeometry(0.08, 0.04, 0.55), tgM, 0, tongue); pr.position.set(sx * 0.1, 0, 1.3); pr.rotation.y = sx * 0.38; }
  // neck: a smooth tube rebuilt in place every frame along a bezier (outline shares the geometry, so it follows)
  const NR = 16, NS = 14, neckGeo = new T3.BufferGeometry(); { const idx = [], uvn = []; for (let i = 0; i < NR; i++) for (let j = 0; j <= NS; j++) uvn.push(i * 0.036, j / NS); for (let i = 0; i < NR - 1; i++) for (let j = 0; j < NS; j++) { const q = i * (NS + 1) + j, w2 = q + NS + 1; idx.push(q, q + 1, w2, w2, q + 1, w2 + 1); }
    neckGeo.setAttribute('position', new T3.Float32BufferAttribute(new Float32Array(NR * (NS + 1) * 3), 3)); neckGeo.setAttribute('uv', new T3.Float32BufferAttribute(uvn, 2)); neckGeo.setIndex(idx); }
  const neckMesh = new T3.Mesh(neckGeo, pyM); neckMesh.add(new T3.Mesh(neckGeo, outlineMat(0.05))); neckMesh.userData.lvl = BUILD_LVL; neckMesh.userData.ghostOK = true; neckMesh.frustumCulled = false; neckMesh.children[0].frustumCulled = false; scene.add(neckMesh);
  const nC = [], nT = new T3.Vector3(), nS = new T3.Vector3(), nU = new T3.Vector3(); for (let i = 0; i < NR; i++) nC.push(new T3.Vector3());
  const endP = cpts[cpts.length - 1], prevP = cpts[cpts.length - 6], d0 = new T3.Vector3(endP.x - prevP.x, 0, endP.z - prevP.z).normalize();
  const P0 = new T3.Vector3(endP.x, yFn(rFn(1)), endP.z), baseYaw = Math.atan2(d0.x, d0.z), restB = P0.clone().addScaledVector(d0, 6.2);
  const SN = def.snake = { st: 'idle', t: 0, yaw: baseYaw, cd: 1 }, Hp = new T3.Vector3(), fw = new T3.Vector3(), P1 = new T3.Vector3(), P2 = new T3.Vector3(), P3 = new T3.Vector3(), bz3 = new T3.Vector3();
  lMover((dt, t) => {
    const dx = pl.x - restB.x, dz = pl.z - restB.z, d = Math.hypot(dx, dz), toP = Math.atan2(dx, dz);
    const want = d < 22 && pl.y < 7 ? baseYaw + clamp(wrapA(toP - baseYaw), -1.0, 1.0) : baseYaw + Math.sin(t * 0.25) * 0.5;
    SN.yaw += wrapA(want - SN.yaw) * Math.min(1, dt * (SN.st === 'strike' ? 0.5 : 2.2)); SN.cd -= dt;
    if (SN.st === 'idle' && SN.cd <= 0 && d < 7.5 && Math.abs(wrapA(toP - SN.yaw)) < 0.55 && pl.y < 4.5 && pl.st !== 'bail') { SN.st = 'coil'; SN.t = 0; }
    let ext = 0, lift = 0; SN.t += dt;
    if (SN.st === 'coil') { const k = Math.min(1, SN.t / 0.5); ext = -1.3 * k; lift = 0.6 * k; if (SN.t > 0.5) { SN.st = 'strike'; SN.t = 0; SFX.hiss(); } }
    else if (SN.st === 'strike') { const k = Math.min(1, SN.t / 0.2); ext = -1.3 + 4.9 * k; lift = 0.6 - 1.6 * k; if (SN.t > 0.55) { SN.st = 'back'; SN.t = 0; } }
    else if (SN.st === 'back') { const k = Math.min(1, SN.t / 0.8), e = k * k * (3 - 2 * k); ext = 3.6 * (1 - e); lift = -1.0 * (1 - e); if (k >= 1) { SN.st = 'idle'; SN.cd = 2.2; } }
    fw.set(Math.sin(SN.yaw), 0, Math.cos(SN.yaw));
    Hp.copy(restB).addScaledVector(fw, ext); Hp.y = 2.5 + Math.sin(t * 0.9) * 0.15 + lift;
    sh.position.copy(Hp); sh.rotation.set(SN.st === 'coil' ? -0.25 : SN.st === 'strike' ? 0.15 : Math.sin(t * 0.6) * 0.05, SN.yaw, 0);
    // neck: cubic bezier from the coil end to the back of the skull
    P1.copy(P0).addScaledVector(d0, 2.8); P3.copy(Hp).addScaledVector(fw, -1.9); P3.y -= 0.25; P2.copy(P3).addScaledVector(fw, -2.4); P2.y -= 0.5;
    for (let i = 0; i < NR; i++) { const u = i / (NR - 1), a = 1 - u; nC[i].set(0, 0, 0).addScaledVector(P0, a * a * a).addScaledVector(P1, 3 * a * a * u).addScaledVector(P2, 3 * a * u * u).addScaledVector(P3, u * u * u); }
    const np = neckGeo.attributes.position;
    for (let i = 0; i < NR; i++) { nT.subVectors(nC[Math.min(NR - 1, i + 1)], nC[Math.max(0, i - 1)]).normalize(); nS.set(nT.z, 0, -nT.x); if (nS.lengthSq() < 1e-4) nS.set(1, 0, 0); nS.normalize(); nU.crossVectors(nT, nS);
      const r = lerp(rFn(1), 1.05, i / (NR - 1)); for (let j = 0; j <= NS; j++) { const th = j / NS * TAU, c = Math.cos(th), sn = Math.sin(th); np.setXYZ(i * (NS + 1) + j, nC[i].x + (nS.x * sn - nU.x * c) * r, nC[i].y + (nS.y * sn - nU.y * c) * r, nC[i].z + (nS.z * sn - nU.z * c) * r); } }
    np.needsUpdate = true; neckGeo.computeVertexNormals();
    const fl = (t % 1.8) < 0.45 || SN.st !== 'idle'; tongue.visible = fl; tongue.scale.z = 0.5 + Math.abs(Math.sin(t * 28)) * 0.7; tongue.rotation.x = Math.sin(t * 40) * 0.15;
  });
  lHazard({ why: 'Snake bite', r: 1.6, pos: () => [Hp.x + fw.x * 1.2, Hp.y - 0.3, Hp.z + fw.z * 1.2], onHit: () => { if (SN.st === 'idle') { SN.st = 'back'; SN.t = 0.79; } } });
  // Vine track: floor → up the backdrop → sinuous climb → off the wall onto the ledge
  lTrack('Vine', 200, t => {
    if (t < 0.12) { const k = t / 0.12; return [-54, 0, 26 + 8 * k, 0, 1, 0]; }
    if (t < 0.22) { const p = (t - 0.12) / 0.1 * Math.PI / 2; return [-54, 6 - 6 * Math.cos(p), 34 + 6 * Math.sin(p) - 0.03, 0, Math.cos(p), -Math.sin(p)]; }
    if (t < 0.32) { const a = (t - 0.22) / 0.1 * Math.PI / 2; return [-48 - 6 * Math.cos(a), 6 + 6 * Math.sin(a), 39.97, 0, 0, -1]; }
    const x = -48 + 60 * (t - 0.32) / 0.68; return [x, 12 + 4 * (x + 48) / 60 + 3 * Math.sin(TAU * (x + 48) / 60), 39.97, 0, 0, -1];
  }, { w: 2.6, speed: 12 });
  for (let i = 0; i < 26; i++) { const x = -50 + i * 2.4; const lf = prop(new T3.SphereGeometry(0.9, 8, 6), 0x4dbb6c, x, 12 + 4 * (x + 48) / 60 + 3 * Math.sin(TAU * (x + 48) / 60) + (i % 2 ? 1.8 : -1.8), 40.2, 0, 0, i, 0.03); lf.scale.set(1.4, 0.6, 0.3); }
  // glass: wall-ride panes on three sides; a painted room beyond
  lWall('Glass', 'z', -43.4, -60, 60, 0.4, 20, 0.62, [1]); lWall('Glass', 'x', -63.4, -40, 38, 0.4, 20, 0.62, [1]); lWall('Glass', 'x', 63.4, -40, 38, 0.4, 20, 0.62, [-1]);
  const room = canvasTex(256, 128, (g, w, h) => { g.fillStyle = '#4a3346'; g.fillRect(0, 0, w, h); g.fillStyle = '#2b1d2a'; g.fillRect(0, 90, w, 38); g.fillStyle = '#6e4b5e'; g.fillRect(20, 60, 90, 34); g.fillRect(14, 50, 102, 14); g.fillStyle = '#ffcf7a'; g.fillRect(170, 20, 30, 40); g.fillStyle = '#ffd23f88'; g.beginPath(); g.arc(185, 40, 34, 0, TAU); g.fill(); }, 1, 1);
  for (const [x, z, ry, w] of [[0, -60, 0, 200], [-80, 0, Math.PI / 2, 140], [80, 0, -Math.PI / 2, 140]]) prop(new T3.PlaneGeometry(w, 60), new T3.MeshBasicMaterial({ map: room }), x, 22, z, 0, ry, 0, 0);
  const glassM = new T3.MeshBasicMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.12, side: T3.DoubleSide, depthWrite: false });
  for (const [x, z, ry, w] of [[0, -44, 0, 128], [-64, 0, Math.PI / 2, 88], [64, 0, -Math.PI / 2, 88]]) prop(new T3.PlaneGeometry(w, 24), glassM, x, 12, z, 0, ry, 0, 0);
  for (const [x, z, w, d] of [[0, -44, 129, 0.8], [-64, 0, 0.8, 89], [64, 0, 0.8, 89]]) prop(new T3.BoxGeometry(w, 1, d), 0x1a0f24, x, 24, z, 0, 0, 0, 0);
  const plant = (x, z) => { for (let i = 0; i < 6; i++) { const l = prop(new T3.SphereGeometry(2.2, 10, 6), [0x3a9c57, 0x7cdb78][i % 2], x + Math.cos(i) * 2, 2 + i * 1.6, z + Math.sin(i) * 2, 0.4, i, 0.9, 0.04); l.scale.set(1.8, 0.25, 0.7); l.userData.ghostOK = true; } prop(new T3.CylinderGeometry(0.3, 0.4, 11, 6), 0x2f7f47, x, 5.5, z, 0, 0, 0, 0.03); };
  plant(-58, -38); plant(58, 30); plant(-30, 34);
  lSecret('Hide Cave', 18, 1.2, 20, 3.5); lSecret('Heat Lamp Ledge', 29, 10.9, 37, 4);
  const cp = coil[40]; def.L = [[-30, 3.4, -22], [cp[0], 2.4, cp[1]], [-40, 6.4, 26.4], [-4, 4.9, 9], [33, 11, 36]];
  closeLevel(def);
}

/* ---------- 5. PINBALL WIZARD: ride the table (surprise) ---------- */
{
  const def = levelDef({ name: 'Pinball Wizard', hook: "You're the ball now. Flippers, bumpers, orbit, wireforms.", b: [-40, 40, -70, 70], s: [34, -64, 0], color: 0x1b2a6b, sky: 0x0a0716, fog: 0x1a1236, fogNear: 100, fogFar: 300, word: 'TILT!' }, 1600, 0);
  const ox = OX, oz = OZ;
  const pf = canvasTex(256, 512, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#2a1a6b'); gr.addColorStop(1, '#122a7a'); g.fillStyle = gr; g.fillRect(0, 0, w, h); for (let i = 0; i < 80; i++) { g.fillStyle = ['#ffd23f', '#ff3d7f', '#3df5ff', '#ffffff'][i % 4]; g.beginPath(); g.arc(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 0, TAU); g.fill(); } g.strokeStyle = '#ff3d7f'; g.lineWidth = 4; for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(128, 380 - i * 40); g.lineTo(108, 400 - i * 40); g.lineTo(148, 400 - i * 40); g.closePath(); g.stroke(); } g.font = '40px Bangers, sans-serif'; g.textAlign = 'center'; g.fillStyle = '#ffd23f'; g.fillText('KNUCKLE', 128, 250); g.fillText('WIZARD', 128, 290); }, 1, 1);
  prop(new T3.PlaneGeometry(80, 140), toon(0xffffff, pf), 0, 0.01, 0, -Math.PI / 2, 0, 0, 0);
  const wood = noiseTex('#8b5a2b', ['#7a4b22', '#9c6a35'], 300, 4, 1), woodM = toon(0xffffff, wood), chrome = toon(0xdfe8f1), rubber = toon(0xff3d7f);
  for (const [x, z, w, d] of [[0, -70.5, 82, 1], [0, 70.5, 82, 1], [-40.5, 0, 1, 142], [40.5, 0, 1, 142]]) prop(new T3.BoxGeometry(w, 7, d), woodM, x, 3.5, z, 0, 0, 0, 0.1);
  lWall('Side Rail', 'x', 39.5, -40, 20, 0.4, 7, 0.8, [-1]); lWall('Side Rail', 'x', -39.5, -50, 20, 0.4, 7, 0.8, [1]);
  // plunger lane: start here; the plunger is a boost strip that fires you into the orbit
  const laneWall = lB(28.5, 30, -68, 24, 3, { name: 'Lane Wall' }); boxMesh(laneWall, chrome, 0.06);
  lBoost(30.5, 37.5, -60, -42, 0, 24); prop(new T3.CylinderGeometry(1.2, 1.2, 1.6, 12), 0xc9d6e3, 34, 1.2, -69.6, Math.PI / 2, 0, 0, 0.05).userData.ghostOK = true;
  // the orbit: a banked one-way track round the top arch and down the left side
  const OC = [2, 36], OR = 32, bank = 0.85;
  lTrack('Orbit', 220, t => {
    if (t < 0.08) { const k = t / 0.08; return [34, 0, 24 + 12 * k, 0, 1, 0]; }
    if (t < 0.18) { const k = (t - 0.08) / 0.1, a = Math.PI * k * 0.1, x = OC[0] + OR * Math.cos(a), z = OC[1] + OR * Math.sin(a), b = bank * k; return [x, 2.2 * k, z, -Math.cos(a) * Math.sin(b), Math.cos(b), -Math.sin(a) * Math.sin(b)]; }
    if (t < 0.72) { const k = (t - 0.18) / 0.54, a = Math.PI * (0.1 + 0.9 * k), x = OC[0] + OR * Math.cos(a), z = OC[1] + OR * Math.sin(a); return [x, 2.2, z, -Math.cos(a) * Math.sin(bank), Math.cos(bank), -Math.sin(a) * Math.sin(bank)]; }
    const k = (t - 0.72) / 0.28, b = bank * Math.max(0, 1 - k * 2.5); return [OC[0] - OR, 2.2 * Math.max(0, 1 - k * 1.6), OC[1] - 30 * k, Math.sin(b), Math.cos(b), 0];
  }, { w: 3.2, speed: 20, struts: 12 });
  // flippers: launch pads that kick you back up the table (they swing when they fire)
  const flip = (x, z, dir, tx, tz) => { const L = lLaunch(x, z, 2.6, tx, 0, tz, 2.4, { name: dir < 0 ? 'Left Flipper' : 'Right Flipper', col: 0xffffff, base: 0xff3d7f }); const p = group(x + dir * 4, 0, z - 1); p.userData.ghostOK = true; const fm = mesh(new T3.BoxGeometry(9, 1.4, 1.8), rubber, 0.06, p); fm.position.x = -dir * 4.2; p.rotation.y = -dir * 0.45; L.onFire = () => { L.swing = 0.25; }; lMover(dt => { L.swing = Math.max(0, (L.swing || 0) - dt); p.rotation.y = -dir * (0.45 - (L.swing > 0 ? Math.sin(Math.PI * L.swing / 0.25) * 0.9 : 0)); }); return L; };
  flip(-9, -50, -1, 16, 6); flip(9, -50, 1, -18, 8);
  for (const [a, b] of [[[-26, 1.3, -26], [-13, 1.1, -45]], [[26, 1.3, -26], [13, 1.1, -45]]]) lRail('Inlane Wire', a, b, { mat: chrome, th: 0.11 });
  // slingshots + pop bumpers
  for (const [x, dir] of [[-17, 1], [17, -1]]) { lBumper(x, -38, 2.4, 2, 0xff3d7f); const tri = prop(new T3.CylinderGeometry(3.2, 3.2, 1.8, 3), 0xffffff, x, 0.9, -38, 0, dir * 0.5, 0, 0.05); tri.userData.ghostOK = true; }
  lBumper(-8, 22, 2.4, 3.2, 0x3df5ff); lBumper(8, 22, 2.4, 3.2, 0xffd23f); lBumper(0, 32, 2.4, 3.2, 0x7cff6b);
  // drop-target bank (left) and rollover posts (top)
  for (let i = 0; i < 5; i++) { boxMesh(lB(-25, -22.5, -6 + i * 4, -3.5 + i * 4, 1.6, { name: 'Drop Target' }), toon([0xff3d7f, 0xffd23f, 0x3df5ff, 0x7cff6b, 0xff8c42][i]), 0.05); }
  for (const x of [-6, 0, 6]) boxMesh(lB(x - 0.6, x + 0.6, 50, 58, 1.6, { name: 'Rollover Post' }), chrome, 0.04);
  // wireform: a chrome ramp rail climbing to the upper mini-playfield (secret)
  lRailPath('Wireform', [[12, 1.2, 6], [14, 3, 16], [14, 6, 26], [10, 9, 36], [2, 11, 42], [-8, 10.6, 48]], { mat: chrome, posts: 1, th: 0.14 });
  boxMesh(lB(-20, -6, 42, 54, 10, { name: 'Upper Playfield' }), toon(0x2a1a6b, pf), 0.1); lBumper(-13, 48, 1.4, 1.6, 0xff8c42, 10);
  lRail('Upper Wire', [-19, 10.5, 43], [-7, 10.5, 43], { legTo: 10, mat: chrome });
  // secret: the saucer under the wireform start is a portal to the backbox den (left outlane)
  const sau = lPortal([21, 0, 2, -Math.PI / 2], [-35, 0, -67, 0], { name: 'Saucer' }); sau.a.ring.material = chrome;
  boxMesh(lB(-30, -29, -70, -55, 6), woodM, 0.06); boxMesh(lB(-40, -29, -56, -55, 6), woodM, 0.06);
  prop(new T3.PlaneGeometry(9, 3), new T3.MeshBasicMaterial({ map: labelTex('EXTRA BALL', '#ff3d7f', '#ffd23f', 256, 80) }), -35, 4, -69.4, 0, 0, 0, 0);
  // the actual ball: don't get flattened
  const ball = prop(new T3.SphereGeometry(2.3, 24, 18), new T3.MeshPhongMaterial({ color: 0xc9d6e3, shininess: 120, specular: 0xffffff }), 0, 2.3, -20, 0, 0, 0, 0.04);
  ball.userData.ghostOK = true; lMover((dt, t) => { const a = t * 0.3; ball.position.set(ox + Math.sin(a) * 18, 2.3, oz - 18 + Math.sin(a * 2) * 12); ball.rotation.x += dt * 3; ball.rotation.z += dt * 2; });
  lHazard({ why: 'Pinballed', r: 2.3, pos: () => [ball.position.x, ball.position.y, ball.position.z] });
  // spinner flag at the top of the plunger lane
  const spin = prop(new T3.BoxGeometry(5, 2.4, 0.15), 0xffd23f, 34, 4, 22, 0, 0, 0, 0.03); lMover((dt, t) => { spin.rotation.x = t * 6; });
  lSecret('Upper Playfield', -12, 10.9, 50, 4); lSecret('Backbox Den', -33, 1.3, -61, 3.5);
  def.L = [[34, 1.2, -20], [-14, 10.9, 46], [-7.9, 2.9, 66.2], [0, 1.4, 27], [-37, 1.2, -61]];
  closeLevel(def);
}
/* ---------- TUTORIAL: a straight training hall with one station per mechanic ---------- */
{
  const def = levelDef({ name: 'Tutorial', hook: 'Learn everything, one station at a time.', b: [-30, 30, -12, 290], s: [0, -6, 0], color: 0xdfe6ee, sky: 0x2b2440, fog: 0x3b3358, fogNear: 120, fogFar: 320, word: 'LEARN', tutorial: true }, 1900, 0);
  const gymT = canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#e9eef3'; g.fillRect(0, 0, w, h); g.strokeStyle = '#c3ccd6'; g.lineWidth = 3; g.strokeRect(1, 1, 126, 126); g.fillStyle = '#ff3d7f22'; g.fillRect(0, 60, w, 8); }, 15, 75);
  prop(new T3.PlaneGeometry(60, 302), toon(0xffffff, gymT), 0, 0.01, 139, -Math.PI / 2, 0, 0, 0);
  shell(def, toon(0x6650a4), 16);
  const STN = [[-12, '1 KICK + SPEED'], [22, '2 STEERING'], [50, '3 180s'], [76, '4 JUMP + FOCUS'], [100, '5 STUNTS'], [128, '6 GRINDING'], [172, '7 WALL RIDES'], [206, '8 BOOST STRIPS'], [226, '9 ANTI-GRAV'], [268, 'DONE!']];
  def.stations = STN.map(s => s[0] + OZ);
  for (const [z, t] of STN.slice(1)) { prop(new T3.PlaneGeometry(14, 3.2), new T3.MeshBasicMaterial({ map: labelTex(t, '#1a0f24', '#ffd23f', 512, 112) }), 0, 9, z + 0.5, 0, Math.PI, 0, 0); prop(new T3.PlaneGeometry(14, 3.2), new T3.MeshBasicMaterial({ map: labelTex(t, '#1a0f24', '#ffd23f', 512, 112) }), 0, 9, z - 0.5, 0, 0, 0, 0); prop(new T3.BoxGeometry(60, 0.06, 1.2), 0xff3d7f, 0, 0.05, z, 0, 0, 0, 0); for (const x of [-7.4, 7.4]) prop(new T3.CylinderGeometry(0.2, 0.2, 10.6, 6), 0x39415c, x, 5.3, z, 0, 0, 0, 0.03); }
  prop(new T3.PlaneGeometry(14, 3.2), new T3.MeshBasicMaterial({ map: labelTex('TUTORIAL HALL', '#1a0f24', '#3df5ff', 512, 112) }), 0, 9, -11.5, 0, 0, 0, 0);
  // gentle slope section to feel speed (station 1)
  rampAny(lRZ(8, 16, -26, -14, 1, cosF(1.6, 8)), toon(0xb8a6ff), 0.06); boxMesh(lB(-26, -14, 16, 19, 1.6), toon(0xb8a6ff), 0.06); rampAny(lRZ(19, 21, -26, -14, -1, linF(1.6, 2)), toon(0xb8a6ff), 0.06);
  // stunts: a kicker
  rampAny(lRZ(108, 114, -7, 7, 1, linF(2.6, 6), { name: 'Tutorial Kicker' }), toon(0xff8c42), 0.08);
  // grinding: low rail + an uphill rail
  lRail('Practice Rail', [-6, 1.0, 138], [-6, 1.0, 168], { legTo: 0 }); lRailPath('Uphill Rail', [[6, 1.0, 138], [6, 2.2, 150], [6, 3.6, 162], [6, 4.4, 168]], { posts: 1 });
  boxMesh(lB(2, 10, 168, 171, 4.0, { name: 'Rail Deck' }), toon(0xb8a6ff), 0.06); rampAny(lRZ(171, 175, 2, 10, -1, linF(4, 4)), toon(0xb8a6ff), 0.06);
  // wall ride
  boxMesh(lB(20, 26, 176, 204, 10, { name: 'Ride Wall' }), toon(0x39415c), 0.08); lWall('Practice Wall', 'x', 20, 177, 203, 0.4, 9.5, 0.9, [-1]);
  rampAny(lRX(10, 14, 178, 202, 1, linF(1.2, 4)), toon(0xff8c42), 0.06);
  // boost strip
  lBoost(-4, 4, 210, 220, 0, 18);
  // anti-grav loop
  { const ring = []; for (let k = 0; k < 28; k++) { const a = k / 28 * TAU; ring.push([-18 + Math.cos(a) * 8, 1.0, 152 + Math.sin(a) * 8]); } lRailPath('Practice Ring', ring, { closed: true, posts: 4 }); }
  // closed anti-grav racetrack in the y-z plane with a long upside-down ceiling straight
  { const segs = [[20, 'f'], [7.854, 'c1'], [4, 'v1'], [7.854, 'c2'], [20, 'top'], [7.854, 'c3'], [4, 'v2'], [7.854, 'c4']], tot = segs.reduce((a, q) => a + q[0], 0);
    lTrack('Glue Loop', 240, t => { let d = t * tot; for (const [L, kind] of segs) { if (d > L && kind !== 'c4') { d -= L; continue; } const f = Math.min(d / L, 1), a = f * Math.PI / 2;
      if (kind === 'f') return [0, 0, 228 + 20 * f, 0, 1, 0];
      if (kind === 'c1') return [0, 5 - 5 * Math.cos(a), 248 + 5 * Math.sin(a), 0, Math.cos(a), -Math.sin(a)];
      if (kind === 'v1') return [0, 5 + 4 * f, 253, 0, 0, -1];
      if (kind === 'c2') return [0, 9 + 5 * Math.sin(a), 248 + 5 * Math.cos(a), 0, -Math.sin(a), -Math.cos(a)];
      if (kind === 'top') return [0, 14, 248 - 20 * f, 0, -1, 0];
      if (kind === 'c3') return [0, 9 + 5 * Math.cos(a), 228 - 5 * Math.sin(a), 0, -Math.cos(a), Math.sin(a)];
      if (kind === 'v2') return [0, 9 - 4 * f, 223, 0, 0, 1];
      return [0, 5 - 5 * Math.sin(a), 228 - 5 * Math.cos(a), 0, Math.sin(a), Math.cos(a)]; } }, { w: 3.2, speed: 12, closed: true }); }
  lSecret('Hall Rafters', 6, 4.8, 169.5, 3); lSecret('Behind The Wall', 27.5, 1.2, 190, 3);
  def.L = [[0, 1.2, 30], [0, 4.4, 116], [-6, 1.4, 153], [19.5, 5, 190], [0, 13.4, 238]];
  closeLevel(def);
}
/* ---------- 8. DENTIST'S OFFICE: the Teefies ----------
   Floor = Teefy territory. Teefies are goofy sentient teeth: they look for each other, and once 3+ are together the
   pack rushes the player (at ~2/10 of player top speed) and lunges. A lone Teefy flees. They can't climb (any step
   over 0.35), so the steel tables' low shelves, the counter, the cabinets and the lamp are safe ground.
   Route up: shelf → table → instrument tray → counter → lightbox ramp → upper cabinet A → grind the lamp arm →
   upper cabinet B (only reachable that way). Chase every elevated Teefy down to the floor and the King's
   compartment opens beside cabinet B. Knock the King off his throne to take his toothbrush crown: from then on the
   Teefies follow you at a safe distance, worship you when you stop, and dive out of your way. */
let crownMesh = null;
{
  const def = levelDef({ name: "Dentist's Office", hook: 'Sentient teeth guard the floor. Climb to the King Teefy.', b: [-60, 60, -45, 45], s: [0, -36, 0], color: 0xdff3ef, sky: 0x1d2b33, fog: 0x2c3e47, fogNear: 110, fogFar: 320, word: 'TEEFY',
    goals: [['s1', 'High Score: 10,000'], ['handy', 'Collect T-E-E-F-Y'], ['teefy', 'Chase every Teefy down to the floor'], ['king', "Claim the King Teefy's crown"], ['secret', 'Find both secrets'], ['rail', 'Grind the lamp'], ['spin', 'Land a 540'], ['c6', 'Land a 6-trick combo']] }, 2200, 0);
  const ox = OX, oz = OZ;
  const tileT = canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#a9d9cf'; g.fillRect(0, 0, w, h); g.strokeStyle = '#7fb8ad'; g.lineWidth = 3; g.strokeRect(1, 1, 62, 62); g.strokeRect(65, 1, 62, 62); g.strokeRect(1, 65, 62, 62); g.strokeRect(65, 65, 62, 62); }, 30, 22);
  prop(new T3.PlaneGeometry(120, 90), toon(0xbcd6d0, tileT), 0, 0.01, 0, -Math.PI / 2, 0, 0, 0);
  shell(def, toon(0xa8d8cf), 30, 0xf2f7f6);
  prop(new T3.PlaneGeometry(26, 7), new T3.MeshBasicMaterial({ map: labelTex('FLOSS DAILY!', '#ffffff', '#287f91', 512, 140) }), 0, 22, 44.8, 0, Math.PI, 0, 0);
  prop(new T3.PlaneGeometry(22, 12), new T3.MeshBasicMaterial({ color: 0x9fd8ff }), -59.8, 18, -10, 0, Math.PI / 2, 0, 0);
  const steel = toon(0xc9d6e3), steelD = toon(0x8a98a8), wood = toon(0xe8d5b5), cab = toon(0xf7f3ea);
  // steel tables: low shelf ring (ollie-able, Teefy-proof) + table top
  const table = (x0, x1, z0, z1) => { boxMesh(lB(x0 - 2, x1 + 2, z0 - 2, z1 + 2, 1.4, { name: 'Low Shelf' }), steelD, 0.06); boxMesh(lB(x0, x1, z0, z1, 3.6, { name: 'Steel Table' }), steel, 0.08); lRail('Table Edge', [x0, 3.65, z1], [x1, 3.65, z1], { noLegs: true, th: 0.1 }); };
  table(-52, -36, -10, 6); table(36, 52, -20, -4);
  boxMesh(lB(-50, -40, 8, 18, 5.0, { name: 'Instrument Tray' }), steel, 0.08);
  for (let i = 0; i < 4; i++) prop(new T3.BoxGeometry(0.3, 0.3, 3), 0x9aa7b5, -48 + i * 2.5, 5.2, 13, 0, 0.2 * i, 0, 0.02);
  boxMesh(lB(-60, -30, 20, 30, 6.5, { name: 'Counter' }), wood, 0.1);
  rampAny(lRZ(30, 38, -42, -34, 1, linF(11, 8, 6.5), { name: 'Lightbox' }), toon(0xdff6ff), 0.08);
  prop(new T3.PlaneGeometry(7.5, 8.9), new T3.MeshBasicMaterial({ color: 0xffffff }), -38, 8.82, 34, -Math.PI / 2 - 0.51, 0, 0, 0);
  boxMesh(lB(-42, -20, 38, 45, 11, { name: 'Upper Cabinet A' }), cab, 0.1); boxMesh(lB(20, 42, 38, 45, 11, { name: 'Upper Cabinet B' }), cab, 0.1);
  for (const x of [-37, -26, 26, 37]) prop(new T3.BoxGeometry(0.6, 0.4, 0.2), 0x8a98a8, x, 8, 37.85, 0, 0, 0, 0);
  // the dentist's big swivelly lamp: its arm is the only way from cabinet A to cabinet B
  const lampPts = [[-21, 11.5, 41], [-11, 14, 34], [0, 15.5, 28], [11, 14, 34], [21, 11.5, 41]];
  for (const r of lRailPath('Lamp Arm', lampPts, { th: 0.18 })) r.cine = { pos: [-34 + ox, 32, -8 + oz], look: [6 + ox, 9, 16 + oz] };
  for (let i = 1; i < lampPts.length; i++) { const a = lampPts[i - 1], b = lampPts[i], m = mesh(new T3.CylinderGeometry(0.42, 0.42, 1, 10), steelD, 0.04); m.userData.ghostOK = true; const va = new T3.Vector3(a[0] + ox, a[1] - 0.6, a[2] + oz), vb = new T3.Vector3(b[0] + ox, b[1] - 0.6, b[2] + oz); m.position.lerpVectors(va, vb, 0.5); m.scale.y = va.distanceTo(vb); m.quaternion.setFromUnitVectors(new T3.Vector3(0, 1, 0), vb.clone().sub(va).normalize()); }
  const lamp = group(0, 13.4, 27); lamp.userData.ghostOK = true; mesh(new T3.CylinderGeometry(0.3, 0.3, 1.6, 8), steelD, 0.03, lamp).position.y = 0.9;
  const shade = mesh(new T3.SphereGeometry(2.4, 18, 10, 0, TAU, 0, Math.PI / 2), steel, 0.06, lamp); shade.rotation.x = Math.PI; shade.scale.set(1.4, 0.7, 1);
  mesh(new T3.CircleGeometry(2.1, 20), new T3.MeshBasicMaterial({ color: 0xfff6c8 }), 0, lamp).rotation.x = Math.PI / 2;
  prop(new T3.CylinderGeometry(0.6, 9, 13, 20, 1, true), new T3.MeshBasicMaterial({ color: 0xfff6c8, transparent: true, opacity: 0.07, side: T3.DoubleSide, depthWrite: false }), 0, 7, 25, 0, 0, 0, 0);
  lMover((dt, t) => { lamp.rotation.y = Math.sin(t * 0.5) * 0.25; lamp.rotation.z = Math.sin(t * 0.37) * 0.06; });
  // dentist chair + patient (patient is set dressing; the chair is a big block the Teefies route round)
  boxMesh(lB(-5, 5, -2, 22, 6, { name: 'Dentist Chair' }), toon(0x3d7dff), 0.1);
  { const p = group(0, 6, 0); p.userData.ghostOK = true; const shirt = toon(0xff8c42), skinP = toon(0xf1c27d), jeans = toon(0x3b5b92);
    for (const sx of [-1.4, 1.4]) { mesh(new T3.BoxGeometry(2.2, 2, 9), jeans, 0.06, p).position.set(sx, 1, 2); mesh(new T3.BoxGeometry(2.2, 2.6, 1.6), toon(0x39415c), 0.05, p).position.set(sx, 1.6, -2.6); }
    mesh(new T3.BoxGeometry(6, 2.6, 8), shirt, 0.08, p).position.set(0, 1.3, 10.5); mesh(new T3.BoxGeometry(5, 0.2, 3.5), toon(0x9fd8ff), 0.03, p).position.set(0, 2.7, 13);
    const hd = mesh(new T3.SphereGeometry(2, 18, 14), skinP, 0.08, p); hd.position.set(0, 2.1, 16.5); hd.scale.set(1, 0.95, 1.15);
    const mouth = mesh(new T3.SphereGeometry(0.8, 12, 10), new T3.MeshBasicMaterial({ color: 0x5a1020 }), 0, p); mouth.position.set(0, 3.9, 16.6); mouth.scale.set(1, 0.3, 1.3);
    for (const ex of [-0.7, 0.7]) mesh(new T3.SphereGeometry(0.28, 8, 6), new T3.MeshBasicMaterial({ color: 0x1a0f24 }), 0, p).position.set(ex, 3.8, 18); }
  // the dentist: a giant in a white coat, drilling away
  for (const [z0, z1] of [[6.6, 9.4], [10.6, 13.4]]) boxMesh(lB(12.4, 15.6, z0, z1, 9.5, { name: "Dentist's Leg" }), toon(0x3b5b92), 0.08);
  const dentFeet = [[11.2, 8], [11.2, 12]].map(([fx, fz]) => { const f = prop(new T3.BoxGeometry(3.4, 1.1, 2.6), toon(0x39415c), fx + 1.2, 0.55, fz, 0, 0, 0, 0.06); f.userData.ghostOK = true; return { m: f, x: fx, z: fz, lift: 0 }; });
  { const d = group(14, 10, 10); d.userData.ghostOK = true; const coat = toon(0xffffff), skinD = toon(0xc68642), mask = toon(0x9fd8ff);
    mesh(new T3.BoxGeometry(8.4, 9, 6.4), coat, 0.1, d).position.y = 4.5; const head = new T3.Group(); d.add(head); head.position.y = 11;
    mesh(new T3.SphereGeometry(2.4, 18, 14), skinD, 0.08, head); mesh(new T3.BoxGeometry(3.6, 1.6, 0.6), mask, 0.04, head).position.set(0, -0.6, 2.2); const mir = mesh(new T3.CylinderGeometry(0.9, 0.9, 0.2, 16), toon(0xdfe8f1), 0.03, head); mir.position.set(0, 1.6, 2); mir.rotation.x = Math.PI / 2;
    head.rotation.y = -Math.PI / 2 - 0.35;
    const arm = new T3.Group(); d.add(arm); arm.position.set(-3.4, 7.6, 2); const fore = mesh(new T3.BoxGeometry(1.4, 1.4, 8), coat, 0.06, arm); fore.position.z = 3.6; const hnd = mesh(new T3.SphereGeometry(0.9, 10, 8), toon(0xb8e0ff), 0.04, arm); hnd.position.z = 7.8;
    const drill = mesh(new T3.CylinderGeometry(0.25, 0.4, 4, 8), steelD, 0.03, arm); drill.position.set(0, -1.2, 8.4); drill.rotation.x = 0.6;
    arm.rotation.y = -Math.PI / 2 + 0.5;
    lMover((dt, t) => { arm.rotation.x = -0.25 + Math.sin(t * 1.3) * 0.08; drill.rotation.y = t * 40; head.rotation.x = Math.sin(t * 0.7) * 0.08 + 0.2;
      const cine = pl.st === 'grind' && pl.rail && pl.rail.cine; d.userData.hunch = lerp(d.userData.hunch || 0.22, cine ? 0.55 : 0.22, Math.min(1, dt * 2)); d.rotation.z = d.userData.hunch + Math.sin(t * 0.9) * 0.03;
      dentFeet.forEach((f, i) => { const ph = (t * 0.45 + i * 0.5) % 1; f.lift = ph < 0.18 ? Math.sin(ph / 0.18 * Math.PI) * 1.6 : 0; f.m.position.y = 0.55 + f.lift; }); }); }
  for (const f of dentFeet) lHazard({ why: 'Stomped', r: 1.5, pos: () => [f.x + ox, 0.5 + f.lift, f.z + oz] });
  // the dentist's assistant: walks back and forth across the room carrying a tray. Big feet, no looking down.
  const AST = { x: 0, z: -14, feet: [[0, 0, 0], [0, 0, 0]] };
  { const a = group(0, 0, -14); a.userData.ghostOK = true; const scrubs = toon(0x5fbf9a), skinA2 = toon(0x8d5524), hips = [];
    for (const sx of [-1.5, 1.5]) { const hip = new T3.Group(); a.add(hip); hip.position.set(sx, 9, 0); mesh(new T3.BoxGeometry(1.9, 8.4, 1.9), scrubs, 0.06, hip).position.y = -4.2; const ft = mesh(new T3.BoxGeometry(2.2, 1.1, 3.4), toon(0xffffff), 0.05, hip); ft.position.set(0, -8.5, 0.7); hips.push(hip); }
    mesh(new T3.BoxGeometry(5.6, 8, 3.6), scrubs, 0.08, a).position.y = 13; const hd = mesh(new T3.SphereGeometry(2, 16, 12), skinA2, 0.08, a); hd.position.y = 19.2; const cap = mesh(new T3.SphereGeometry(2.1, 16, 8, 0, TAU, 0, Math.PI / 2), scrubs, 0.04, a); cap.position.y = 19.5;
    mesh(new T3.BoxGeometry(1.6, 1, 0.6), toon(0x9fd8ff), 0.03, a).position.set(0, 18.6, 1.9);
    for (const sx of [-3.2, 3.2]) { const ar = mesh(new T3.BoxGeometry(1.1, 1.1, 5), skinA2, 0.05, a); ar.position.set(sx, 14, 2.2); }
    mesh(new T3.BoxGeometry(7.4, 0.4, 3.4), toon(0xc9d6e3), 0.05, a).position.set(0, 14.6, 4.6); for (let i = 0; i < 4; i++) mesh(new T3.BoxGeometry(0.3, 0.3, 2.4), toon(0x9aa7b5), 0, a).position.set(-2.4 + i * 1.6, 15, 4.6);
    lMover((dt, t) => {
      const per = 26, k = (t % per) / per, tri = k < 0.5 ? k * 2 : 2 - k * 2, x = -22 + 48 * (tri < 0.04 ? 0 : tri > 0.96 ? 1 : (tri - 0.04) / 0.92), dir = k < 0.5 ? 1 : -1, turning = tri < 0.04 || tri > 0.96;
      AST.x = x; a.position.x = x + ox; a.rotation.y = lerp(a.rotation.y, dir > 0 ? Math.PI / 2 : -Math.PI / 2, Math.min(1, dt * 3));
      const w = t * 2.9; hips.forEach((h, i) => { const sw = turning ? 0 : Math.sin(w + i * Math.PI); h.rotation.x = -sw * 0.42; const lift = turning ? 0 : Math.max(0, Math.cos(w + i * Math.PI)) * 1.3; AST.feet[i] = [x + dir * sw * 3.4 + ox, 0.55 + lift, -14 + (i ? 1.5 : -1.5) * dir + oz]; });
      a.position.y = turning ? 0 : Math.abs(Math.sin(w)) * 0.25;
      for (const tf of TEEF) for (const f of AST.feet) if (f[1] < 1 && Math.hypot(tf.x - f[0], tf.z - f[2]) < 1.8 && tf.y < 1 && tf.st !== 'down' && tf.st !== 'throne') { tf.st = 'down'; tf.t = 0; tf.dur = 1.4; tf.vx = (tf.x - f[0]) * 3; tf.vz = (tf.z - f[2]) * 3; }
    }); }
  for (let i = 0; i < 2; i++) lHazard({ why: 'Stepped on', r: 1.6, pos: () => AST.feet[i] });
  // Floss Loop: an anti-grav ribbon of dental floss
  lTrack('Floss Loop', 120, t => {
    if (t < 0.15) { const k = t / 0.15; return [6 + 12 * k, 0, -30, 0, 1, 0]; }
    if (t < 0.85) { const a = (t - 0.15) / 0.7 * TAU; return [18 + 6 * Math.sin(a), 6 - 6 * Math.cos(a), -30 + 3 * (t - 0.15) / 0.7, -Math.sin(a), Math.cos(a), 0]; }
    const k = (t - 0.85) / 0.15; return [18 + 16 * k, 0, -27, 0, 1, 0];
  }, { w: 2.6, speed: 12 });
  // the King's compartment beside cabinet B: a closed cabinet door until every Teefy is on the floor
  const D = { opened: false, crowned: false, scatter: 0, trip: 0, doorY: 0 };
  lDyn((x, z) => { const lx = x - ox, lz = z - oz; if (lx >= 42 && lx <= 50 && lz >= 38 && lz <= 45) return D.opened ? 11 : 24; return -Infinity; });
  const door = prop(new T3.BoxGeometry(8, 13, 0.6), cab, 46, 17.5, 37.7, 0, 0, 0, 0.06); door.userData.ghostOK = true;
  boxMesh(lB(42, 50, 38, 45, 11), toon(0xd6c6a8), 0.08); const nicheBox = prop(new T3.BoxGeometry(8, 13, 7), toon(0xe9e1d0), 46, 17.5, 41.5, 0, 0, 0, 0.04);
  // ---- Teefies ----
  const enamel = toon(0xfffbf0), gum = toon(0xff9db3), eyeW = new T3.MeshBasicMaterial({ color: 0xffffff }), eyeB = new T3.MeshBasicMaterial({ color: 0x1a0f24 }), mouthM = new T3.MeshBasicMaterial({ color: 0x5a1020 });
  const TEEF = [];
  // draw-call-light Teefy: lathe molar body + one painted face + two root legs + two arms
  const molarGeo = (() => { const pts = [[0.02, 0.42], [0.42, 0.42], [0.56, 0.62], [0.6, 0.95], [0.55, 1.22], [0.42, 1.38], [0.3, 1.33], [0.15, 1.27], [0.02, 1.3]].map(([r, y]) => new T3.Vector2(r, y)); return new T3.LatheGeometry(pts, 16); })();
  const faceTex = big => canvasTex(128, 96, (g2, w, h) => { const eye = (x, r) => { g2.fillStyle = '#fff'; g2.beginPath(); g2.arc(x, 38, r, 0, TAU); g2.fill(); g2.lineWidth = 4; g2.strokeStyle = '#1a0f24'; g2.stroke(); g2.fillStyle = '#1a0f24'; g2.beginPath(); g2.arc(x + r * 0.25, 40, r * 0.45, 0, TAU); g2.fill(); };
    eye(40, big < 0 ? 22 : 15); eye(88, big > 0 ? 22 : 15); g2.fillStyle = '#5a1020'; g2.beginPath(); g2.ellipse(64, 74, 16, 9, 0, 0, Math.PI); g2.fill(); g2.fillStyle = '#ff9db3'; g2.fillRect(54, 74, 10, 5); });
  const faceMats = [faceTex(-1), faceTex(1)].map(t => new T3.MeshBasicMaterial({ map: t, transparent: true, alphaTest: 0.5 }));
  const faceGeo = new T3.PlaneGeometry(0.9, 0.68), legGeo = new T3.ConeGeometry(0.2, 0.55, 7), armGeo = new T3.CylinderGeometry(0.06, 0.06, 0.5, 5);
  const crownTex = canvasTex(64, 32, (g2, w, h) => { g2.fillStyle = '#ff3d7f'; g2.fillRect(0, 22, w, 10); for (let i = 0; i < 8; i++) { g2.fillStyle = i % 2 ? '#3df5ff' : '#ffffff'; g2.fillRect(2 + i * 7.6, 0, 5, 22); } });
  function makeTeefy(x, y, z, king) {
    const s = king ? 1.45 : 1, g = new T3.Group(); g.userData.lvl = BUILD_LVL; g.userData.ghostOK = true; scene.add(g);
    const body = new T3.Group(); g.add(body);
    mesh(molarGeo, enamel, 0.035, body);
    const face = new T3.Mesh(faceGeo, faceMats[Math.random() < 0.5 ? 0 : 1]); face.position.set(0, 0.95, 0.575); body.add(face);
    const legs = []; for (const lx of [-0.24, 0.24]) { const L = new T3.Mesh(legGeo, enamel); L.rotation.x = Math.PI; L.position.set(lx, 0.33, 0); body.add(L); legs.push(L); }
    const arms = []; for (const ax of [-0.58, 0.58]) { const A = new T3.Group(); body.add(A); A.position.set(ax, 0.9, 0); const a = new T3.Mesh(armGeo, enamel); a.position.y = -0.22; A.add(a); arms.push(A); }
    const eyes = [];
    if (king) { const kc = new T3.Mesh(new T3.BoxGeometry(0.8, 0.36, 0.3), new T3.MeshBasicMaterial({ map: crownTex })); kc.position.y = 1.52; body.add(kc); g.userData.crown = kc; }
    g.scale.setScalar(s);
    const t = { home: [x, y, z], x: x + ox, y, z: z + oz, vx: 0, vz: 0, vy: 0, st: king ? 'throne' : 'wander', t: Math.random() * 3, face: Math.random() * TAU, lungeCd: 1 + Math.random() * 2, g, body, legs, arms, eyes, king, s, wob: Math.random() * 6 };
    TEEF.push(t); return t;
  }
  const FLOOR_SPOTS = [[-20, -30], [-14, -26], [-24, -20], [20, -36], [26, -32], [30, -10], [-26, 8], [-18, 14], [24, 22]];
  FLOOR_SPOTS.forEach(([x, z]) => makeTeefy(x, 0, z));
  makeTeefy(-44, 3.6, -2); makeTeefy(-48, 6.5, 25); makeTeefy(-30, 11, 41.5); makeTeefy(32, 11, 41.5);
  const KING = makeTeefy(46, 11, 41.5, true); KING.face = Math.PI;
  def.teef = TEEF; def.D = D;
  def.reset = () => {
    D.opened = false; D.crowned = false; D.scatter = 0; D.trip = 0; door.position.y = 17.5; nicheBox.visible = true;
    for (const t of TEEF) { t.x = t.home[0] + ox; t.y = t.home[1]; t.z = t.home[2] + oz; t.vx = t.vz = t.vy = 0; t.st = t.king ? 'throne' : 'wander'; t.t = Math.random() * 2; t.lungeCd = 1.5 + Math.random() * 2; if (t.g.userData.crown) t.g.userData.crown.visible = true; }
    if (crownMesh) crownMesh.visible = false;
  };
  const VMAX = 3.2, G2 = 18;
  function crownPlayer() {
    if (!crownMesh) { crownMesh = new T3.Group(); handBody.add(crownMesh); crownMesh.position.set(-0.22, 0.12, -0.03); mesh(new T3.BoxGeometry(0.34, 0.06, 0.14), toon(0xff3d7f), 0.01, crownMesh); for (let i = 0; i < 6; i++) for (const zz of [-0.035, 0.035]) { const b = mesh(new T3.CylinderGeometry(0.014, 0.014, 0.12, 4), toon(i % 2 ? 0x3df5ff : 0xffffff), 0, crownMesh); b.position.set(-0.13 + i * 0.052, 0.09, zz); } crownMesh.traverse(o => { o.userData.always = true; }); }
    crownMesh.visible = true;
  }
  const blockedFor = (t, nx, nz) => Hgt(nx, nz) > t.y + 0.35;
  lMover((dt, time) => {
    if (dt <= 0) return; dt = Math.min(dt, 0.05);
    const P = pl, pv = P.st === 'air' ? Math.hypot(P.vx, P.vz) : Math.abs(P.v || 0), [pfx, pfz] = fdir(P.fa);
    D.scatter = Math.max(0, D.scatter - dt); D.trip = Math.max(0, D.trip - dt);
    if (pv < 0.5) D.still = (D.still || 0) + dt; else D.still = 0;
    let up = 0;
    for (const t of TEEF) {
      t.t += dt; t.lungeCd -= dt; t.wob += dt;
      // neighbours (same height band)
      let nb = 0, cx = 0, cz = 0, cn = 0;
      for (const o of TEEF) { if (o === t || o.st === 'throne') continue; const d = Math.hypot(o.x - t.x, o.z - t.z); if (Math.abs(o.y - t.y) < 1) { if (d < 7) nb++; if (d < 40) { cx += o.x; cz += o.z; cn++; } } }
      const dx = P.x - t.x, dz = P.z - t.z, pd = Math.hypot(dx, dz) || 1, onFloor = t.y < 0.6, pLevel = Math.abs(P.y - t.y) < 1.4;
      let want = null, spd = 0, allowEdge = false, faceTo = null;
      if (t.st === 'throne') { faceTo = Math.atan2(dx, dz); if (D.opened && !D.crowned && P.y > 10.5 && pd < 1.9 && Math.abs(P.y - t.y) < 1.5) { // knocked off the throne
          t.st = 'air'; t.vx = (dx > 0 ? -1 : 1) * 1.5; t.vz = -6; t.vy = 5; D.crowned = true; crownPlayer(); if (t.g.userData.crown) t.g.userData.crown.visible = false;
          goal('king'); banner('LONG LIVE THE KING', 'The Teefies are yours now', '#ffd23f'); S.score += 10000; SFX.show(); shake = 0.3; addTrick('Regicide', 1500); celebrate('thumbs', 3);
          for (const o of TEEF) if (o !== t && o.st !== 'air') { o.st = 'wander'; } }
      }
      else if (t.st === 'down') { if (t.t > (t.dur || 0.7)) { t.st = 'getup'; t.t = 0; } }
      else if (t.st === 'getup') { if (t.t > 0.6) { t.st = 'wander'; t.t = 0; } }
      else if (t.st === 'bump') { if (t.t > 0.45) { t.st = 'wander'; t.t = 0; } }
      else if (t.st === 'lunge') { if (t.t > 0.38) { t.st = 'down'; t.t = 0; t.dur = 0.7; t.vx *= 0.2; t.vz *= 0.2; } }
      else if (t.st !== 'air') {
        t.st = 'wander';
        if (D.crowned) { // loyal subjects
          const back = 6 + (TEEF.indexOf(t) % 5) * 1.2, ang = P.fa + Math.PI + ((TEEF.indexOf(t) % 7) - 3) * 0.32, tx = P.x + Math.sin(ang) * back, tz = P.z + Math.cos(ang) * back;
          const ahead = (t.x - P.x) * pfx + (t.z - P.z) * pfz, lat = (t.x - P.x) * pfz - (t.z - P.z) * pfx;
          if (pv > 2 && ahead > 0 && ahead < 6 && Math.abs(lat) < 2.2 && Math.abs(P.y - t.y) < 1.5) { const s2 = lat >= 0 ? 1 : -1; t.vx = pfz * s2 * 7; t.vz = -pfx * s2 * 7; t.vy = 3.5; t.st = 'air'; t.dive = true; }
          else if (D.still > 0.8 && pd < 14) { t.st = 'worship'; faceTo = Math.atan2(dx, dz); }
          else { const ex = tx - t.x, ez = tz - t.z, ed = Math.hypot(ex, ez); if (ed > 1.5 && pd > 4.5) { want = [ex / ed, ez / ed]; spd = Math.min(VMAX * 2.2, ed * 1.2); } allowEdge = true; }
        }
        else if (D.scatter > 0 && onFloor) { want = [-dx / pd, -dz / pd]; spd = VMAX * 1.7; t.st = 'flee'; }
        else if (!onFloor) { // stranded up high: terrified of the player, scared of the drop until cornered
          if (pd < 12 && P.y > t.y - 2.5) { let best = null, bs = -1e9; for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, ux = Math.sin(a), uz = Math.cos(a), h1 = Hgt(t.x + ux * 1.2, t.z + uz * 1.2), h2 = Hgt(t.x + ux * 2.5, t.z + uz * 2.5);
              let sc = -(ux * dx + uz * dz) / pd; const ex2 = t.x + ux * 1.2 - ox, ez2 = t.z + uz * 1.2 - oz; if (h1 > t.y + 0.35 || ex2 < def.b[0] + 1.2 || ex2 > def.b[1] - 1.2 || ez2 < def.b[2] + 1.2 || ez2 > def.b[3] - 1.2) sc -= 5; const drop = h2 < t.y - 0.35; if (drop) sc += pd < 5 ? 1.2 : -3; if (sc > bs) { bs = sc; best = [ux, uz]; } }
            want = best; spd = VMAX * 1.3; allowEdge = pd < 5; t.st = 'flee'; }
        }
        else if (nb >= 2) { // a pack: rush the player off the floor
          if (P.y < 1.2 && pd < 45 && P.st !== 'bail') { want = [dx / pd, dz / pd]; spd = VMAX; t.st = 'chase';
            if (pd < 3 && t.lungeCd <= 0 && pLevel) { t.st = 'lunge'; t.t = 0; t.vx = dx / pd * 9; t.vz = dz / pd * 9; t.vy = 2.6; t.lungeCd = 2.2 + Math.random(); SFX.whoosh(false); } }
          else if (pd < 45) { if (pd > 4) { want = [dx / pd, dz / pd]; spd = VMAX * 0.7; } t.st = 'angry'; faceTo = Math.atan2(dx, dz); if (t.y <= Hgt(t.x, t.z) + 0.01 && Math.random() < dt * 1.5) t.vy = 3; }
        }
        else if (pd < 12 && pLevel) { want = [-dx / pd, -dz / pd]; spd = VMAX * 1.25; t.st = 'flee'; } // alone and scared
        else if (cn) { const ex = cx / cn - t.x, ez = cz / cn - t.z, ed = Math.hypot(ex, ez) || 1; want = [ex / ed + Math.sin(t.wob * 0.7) * 0.4, ez / ed + Math.cos(t.wob * 0.6) * 0.4]; spd = VMAX * 0.8; t.st = 'seek'; }
      }
      // steering (lunges, airs and dives keep their own velocity)
      if (t.st !== 'lunge' && t.st !== 'air') { const tx2 = want ? want[0] * spd : 0, tz2 = want ? want[1] * spd : 0, k = Math.min(1, dt * 5); t.vx += (tx2 - t.vx) * k; t.vz += (tz2 - t.vz) * k; if (t.st === 'down' || t.st === 'getup' || t.st === 'worship' || t.st === 'throne') { t.vx *= 0.85; t.vz *= 0.85; } }
      // separation + bumping into each other
      for (const o of TEEF) { if (o === t || Math.abs(o.y - t.y) > 1) continue; const ex = t.x - o.x, ez = t.z - o.z, d = Math.hypot(ex, ez); if (d < 1.1 && d > 0.001) { const rv = Math.hypot(t.vx - o.vx, t.vz - o.vz); t.x += ex / d * (1.1 - d) * 0.5; t.z += ez / d * (1.1 - d) * 0.5;
        if (rv > 2.6 && t.st !== 'down' && t.st !== 'throne' && o.st !== 'throne') { for (const q of [t, o]) { if (q.st === 'down') continue; q.st = 'bump'; q.t = 0; q.vx *= -0.4; q.vz *= -0.4; } SFX.bonk(); } } }
      // move with terrain: no climbing, edges only when allowed
      if (t.st === 'throne') { t.y = 11; t.vx = t.vz = 0; } else {
      const nx = t.x + t.vx * dt, nz = t.z + t.vz * dt, hn = Hgt(nx, nz), grounded = t.y <= Hgt(t.x, t.z) + 0.02;
      if (blockedFor(t, nx, nz) || nx < ox + def.b[0] + 1 || nx > ox + def.b[1] - 1 || nz < oz + def.b[2] + 1 || nz > oz + def.b[3] - 1) {
        if (Math.hypot(t.vx, t.vz) > 2.2 && t.st !== 'down' && t.st !== 'throne') { t.st = 'bump'; t.t = 0; SFX.bonk(); }
        t.vx *= -0.5; t.vz *= -0.5;
      } else if (grounded && hn < t.y - 0.35 && !allowEdge && t.st !== 'lunge' && t.st !== 'air') { t.vx = 0; t.vz = 0; t.teeter = 0.4; }
      else { t.x = nx; t.z = nz; }
      const h = Hgt(t.x, t.z);
      if (t.y > h + 0.02 || t.vy > 0) { t.vy -= G2 * dt; t.y += t.vy * dt; if (t.st !== 'lunge') t.st = 'air'; }
      if (t.y <= h) { const fell = t.vy < -7; t.y = h; if (t.vy < 0) t.vy = 0; if (t.st === 'air') { t.st = fell || t.dive ? 'down' : 'wander'; t.t = 0; t.dur = fell ? 1.1 : 0.6; t.dive = false; if (fell) SFX.bonk(); } }
      }
      if (t.y > 0.6 && t.st !== 'throne') up++;
      // contact with the player
      const hd = Math.hypot(P.x - t.x, P.z - t.z);
      if (hd < 0.95 * t.s && Math.abs(P.y - t.y) < 1.3 && P.st !== 'bail' && t.st !== 'throne') {
        if (D.crowned) { if (pv > 4 && D.trip <= 0 && P.invuln <= 0) { D.trip = 2.5; knock('Tripped on a Teefy', -dx / pd, -dz / pd); t.st = 'down'; t.t = 0; t.dur = 1; } }
        else if (t.st === 'lunge' && P.invuln <= 0) { bail('Teefied!'); P.invuln = 3; P.hurtNext = true; P.shoo = true; D.scatter = 5.5; for (const o of TEEF) if (o.st !== 'throne') o.lungeCd = 3; SFX.bonk(); }
        else if (pv > 3) { t.st = 'air'; t.dive = true; t.vx = -dx / pd * 6; t.vz = -dz / pd * 6; t.vy = 3.5; addTrick('Teefy Bowling', 100); SFX.bonk(); }
        else { t.x -= dx / pd * (0.95 - hd); t.z -= dz / pd * (0.95 - hd); }
      }
      // facing + animation
      const mv = Math.hypot(t.vx, t.vz); if (faceTo === null && mv > 0.3) faceTo = Math.atan2(t.vx, t.vz);
      if (faceTo !== null) t.face += wrapA(faceTo - t.face) * Math.min(1, dt * 8);
      const g = t.g, b = t.body, w = t.t * (t.st === 'flee' ? 22 : 14);
      g.position.set(t.x, t.y, t.z); g.rotation.set(0, t.face, 0);
      let pitch = 0, roll = Math.sin(w) * 0.18 * Math.min(1, mv / 2), sq = 1, arm = 0.3;
      if (t.teeter > 0) { t.teeter -= dt; roll = Math.sin(t.wob * 30) * 0.35; arm = 2.6; }
      if (t.st === 'lunge') { pitch = 0.9; sq = 1.15; arm = 1.6; }
      else if (t.st === 'down') { pitch = Math.PI / 2 * Math.min(1, t.t * 6); roll = Math.sin(t.t * 25) * 0.1 * Math.max(0, 1 - t.t); arm = 2.2 + Math.sin(t.t * 30) * 0.4; }
      else if (t.st === 'getup') { pitch = Math.PI / 2 * (1 - ease(t.t / 0.6)); arm = 1.2; }
      else if (t.st === 'bump') { sq = 0.75 + 0.25 * Math.min(1, t.t * 6); roll = Math.sin(t.t * 40) * 0.25; arm = 2.8; }
      else if (t.st === 'flee') { arm = 2.8 + Math.sin(t.wob * 25) * 0.4; }
      else if (t.st === 'worship') { pitch = 0.75 * (0.5 + 0.5 * Math.sin(t.wob * 5)); arm = 2.4; }
      else if (t.st === 'angry') { arm = 1.5 + Math.sin(t.wob * 18) * 0.8; }
      else if (t.st === 'throne') { arm = D.opened ? 2.2 + Math.sin(t.wob * 6) * 0.6 : 0.4; roll = Math.sin(t.wob * 2) * 0.05; }
      b.rotation.set(pitch, 0, roll); b.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
      t.legs[0].position.y = 0.33 + Math.max(0, Math.sin(w)) * 0.12 * Math.min(1, mv); t.legs[1].position.y = 0.33 + Math.max(0, -Math.sin(w)) * 0.12 * Math.min(1, mv);
      t.arms[0].rotation.z = -arm; t.arms[1].rotation.z = arm;
    }
    if (!D.opened && up === 0) { D.opened = true; nicheBox.visible = false; goal('teefy'); banner('ALL TEEFIES GROUNDED', 'A secret compartment opens by cabinet B...', '#ffd23f'); SFX.chime(6); }
    if (D.opened && door.position.y < 30) door.position.y += dt * 6;
  });
  lSecret('Behind The Dentist', 14, 1.3, 20, 3); lSecret('Top Shelf', 36, 11.9, 43, 3);
  def.L = [[-44, 4.3, -2], [-45, 5.7, 13], [0, 16, 28], [18, 11.6, -28.5], [30, 11.7, 41]];
  closeLevel(def);
}

/* ---------- 9. ARCADE TABLE: a slow bullet hell on the glass ---------- */
{
  const def = levelDef({ name: 'Arcade Table', hook: 'Skate the screen of a cocktail cabinet. Dodge the bullet hell.', b: [-50, 50, -40, 40], s: [-42, -34, Math.PI / 2], color: 0x3a2418, sky: 0x0d0716, fog: 0x1a0f2a, fogNear: 100, fogFar: 260, word: 'GRAZE',
    goals: [['s1', 'High Score: 10,000'], ['handy', 'Collect G-R-A-Z-E'], ['stage3', 'Clear stage 3 of the shmup'], ['graze', 'Graze 60 bullets in one run'], ['boss', 'Smash the Byte Boss'], ['secret', 'Find both secrets'], ['rail', 'Grind any rail'], ['c6', 'Land a 6-trick combo']] }, 2500, 0);
  const ox = OX, oz = OZ, SX = 32, SZ = 24; // screen half-extents (local)
  // the table: dark walnut, a glowing screen, a black rounded bezel you can roll over (and grind its rim)
  const woodT = canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#5a3420'; g.fillRect(0, 0, w, h); for (let i = 0; i < 70; i++) { g.strokeStyle = ['#4a2a18', '#6b4029', '#3f2314'][i % 3]; g.lineWidth = 1 + Math.random() * 2; g.beginPath(); const y = Math.random() * h; g.moveTo(0, y); g.bezierCurveTo(w * 0.3, y + 8 - Math.random() * 16, w * 0.6, y + 8 - Math.random() * 16, w, y); g.stroke(); } }, 6, 5);
  prop(new T3.PlaneGeometry(100, 80), toon(0xc8a890, woodT), 0, 0.01, 0, -Math.PI / 2, 0, 0, 0);
  shell(def, toon(0x2a1a3a), 30, 0x0b0612);
  const roomT = canvasTex(512, 128, (g, w, h) => { g.fillStyle = '#150b22'; g.fillRect(0, 0, w, h); for (let i = 0; i < 7; i++) { const x = 20 + i * 72; g.fillStyle = '#24163a'; g.fillRect(x, 30, 50, 98); g.fillStyle = ['#3df5ff', '#ff3df0', '#ffd23f', '#7cff6b'][i % 4]; g.globalAlpha = 0.8; g.fillRect(x + 6, 44, 38, 26); g.fillRect(x + 4, 32, 42, 8); g.globalAlpha = 1; g.fillStyle = '#0b0612'; g.fillRect(x + 10, 80, 30, 6); } g.fillStyle = '#ff3df0'; g.font = '22px Bangers, sans-serif'; g.fillText('ARCADE', 220, 22); }, 1, 1);
  for (const [x, z, ry, w] of [[0, -39.8, 0, 100], [0, 39.8, Math.PI, 100], [-49.8, 0, Math.PI / 2, 80], [49.8, 0, -Math.PI / 2, 80]]) prop(new T3.PlaneGeometry(w, 26), new T3.MeshBasicMaterial({ map: roomT }), x, 14, z, 0, ry, 0, 0);
  const crtT = canvasTex(256, 192, (g, w, h) => { const gr = g.createRadialGradient(w / 2, h / 2, 20, w / 2, h / 2, w * 0.7); gr.addColorStop(0, '#16205a'); gr.addColorStop(1, '#070a22'); g.fillStyle = gr; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(0,0,0,0.28)'; for (let y = 0; y < h; y += 3) g.fillRect(0, y, w, 1); g.strokeStyle = 'rgba(61,245,255,0.10)'; g.lineWidth = 1; for (let x = 0; x <= w; x += 16) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } for (let y = 0; y <= h; y += 16) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); } }, 1, 1);
  prop(new T3.PlaneGeometry(SX * 2 + 4, SZ * 2 + 4), new T3.MeshBasicMaterial({ map: crtT }), 0, 0.02, 0, -Math.PI / 2, 0, 0, 0);
  const starT = canvasTex(256, 256, (g, w, h) => { g.clearRect(0, 0, w, h); for (let i = 0; i < 90; i++) { g.fillStyle = ['#ffffff', '#9fe8ff', '#ffd6fb'][i % 3]; const s = Math.random() < 0.15 ? 3 : 2; g.fillRect(Math.floor(Math.random() * 64) * 4, Math.floor(Math.random() * 64) * 4, s, s); } }, 5, 3.75);
  starT.magFilter = T3.NearestFilter;
  prop(new T3.PlaneGeometry(SX * 2 + 4, SZ * 2 + 4), new T3.MeshBasicMaterial({ map: starT, transparent: true, depthWrite: false }), 0, 0.03, 0, -Math.PI / 2, 0, 0, 0).renderOrder = 1;
  const coinLbl = prop(new T3.PlaneGeometry(22, 4.4), new T3.MeshBasicMaterial({ map: labelTex('INSERT COIN', '#070a22', '#ffd23f', 512, 104), transparent: true, depthWrite: false }), 0, 0.05, -4, -Math.PI / 2, 0, 0, 0); coinLbl.renderOrder = 2;
  const rideLbl = prop(new T3.PlaneGeometry(26, 3.4), new T3.MeshBasicMaterial({ map: labelTex('RIDE IN TO PLAY', '#070a22', '#3df5ff', 512, 70), transparent: true, depthWrite: false }), 0, 0.05, 2, -Math.PI / 2, 0, 0, 0); rideLbl.renderOrder = 2;
  const bz = [[-SX - 2, -SZ - 2], [SX + 2, -SZ - 2], [SX + 2, SZ + 2], [-SX - 2, SZ + 2], [-SX - 2, -SZ - 2]], bezel = lTube(bz, 2.3, 0.95, { name: 'Bezel' }), bezM = toon(0x231a30);
  for (const [x0, x1, z0, z1] of [[-SX - 5, SX + 5, -SZ - 5, -SZ + 1], [-SX - 5, SX + 5, SZ - 1, SZ + 5], [-SX - 5, -SX + 1, -SZ + 1, SZ - 1], [SX - 1, SX + 5, -SZ + 1, SZ - 1]]) surfMesh(bezel, x0, x1, z0, z1, 0.45, bezM);
  const neonA = new T3.MeshBasicMaterial({ color: 0xff3df0 }), neonB = new T3.MeshBasicMaterial({ color: 0x3df5ff });
  for (const [d, m] of [[-0.3, neonA], [4.3, neonB]]) { const a = SX + d, b = SZ + d; for (const [x, z, w, dd] of [[0, -b, a * 2, 0.18], [0, b, a * 2, 0.18], [-a, 0, 0.18, b * 2], [a, 0, 0.18, b * 2]]) prop(new T3.BoxGeometry(w, 0.08, dd), m, x, 0.06, z, 0, 0, 0, 0); }
  const rim = []; for (const [x, z] of [[-SX - 2, -SZ - 2], [SX + 2, -SZ - 2], [SX + 2, SZ + 2], [-SX - 2, SZ + 2]]) rim.push([x, 1.0, z]); lRailPath('Bezel Rim', rim, { closed: true, th: 0.12, mat: toon(0xffd23f) });
  // coin kickers on the glass: for jumping bullet walls and smashing the boss
  const gold = toon(0xffc93a), goldD = toon(0xc99418);
  rampAny(lRX(-22, -17, -16, -11, 1, linF(1.7, 5)), gold, 0.06); rampAny(lRX(17, 22, 9, 14, -1, linF(1.7, 5)), gold, 0.06);
  for (const [x, z] of [[-26, 16], [26, -16]]) { for (let i = 0; i < 3; i++) { lB(x - 2.2 + 0, x + 2.2, z - 2.2, z + 2.2, 0.55 * (i + 1), { name: 'Coin Stack' }); } prop(new T3.CylinderGeometry(2.4, 2.4, 1.65, 24), goldD, x, 0.82, z); for (let i = 0; i < 3; i++) prop(new T3.TorusGeometry(2.4, 0.06, 4, 24), gold, x, 0.55 * (i + 1), z, Math.PI / 2, 0, 0, 0); }
  // control panels at both ends: ramps up, a joystick knob (a bump to pop off) and arcade buttons (bumpers)
  for (const sd of [-1, 1]) {
    const x0 = sd < 0 ? -48 : 39, x1 = sd < 0 ? -39 : 48, z0 = -10, z1 = 8, cx = (x0 + x1) / 2;
    boxMesh(lB(x0, x1, z0, z1, 2.0, { name: 'Control Panel' }), toon(0x2b2140), 0.08);
    rampAny(lRZ(z0 - 5, z0, x0, x1, 1, linF(2.0, 5)), toon(0x3a2c55), 0.06); rampAny(lRZ(z1, z1 + 5, x0, x1, -1, linF(2.0, 5)), toon(0x3a2c55), 0.06);
    prop(new T3.BoxGeometry(x1 - x0, 0.06, 0.25), neonA, cx, 2.04, z0 + 0.2, 0, 0, 0, 0);
    lMound(cx, -4, 2.2, 3.7, 0.5, { name: 'Joystick' }); prop(new T3.CylinderGeometry(0.35, 0.5, 1.2, 10), toon(0x1a1226), cx, 2.5, -4); prop(new T3.SphereGeometry(1.3, 18, 14), toon(0xff3d5a), cx, 3.0, -4);
    lBumper(cx - 1.8, 4, 1.0, 0.55, 0x3df5ff, 2.0); lBumper(cx + 1.8, 3, 1.0, 0.55, 0xffd23f, 2.0);
  }
  // soda can + straw: a long uphill grind to the top of the can (secret)
  const canT = canvasTex(256, 128, (g, w, h) => { g.fillStyle = '#e8203f'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.font = 'bold 54px Bangers, sans-serif'; g.fillText('FIZZ!', 40, 84); g.fillStyle = '#ffd23f'; g.fillRect(0, 100, w, 10); }, 1, 1);
  lMound(-43, 33, 3.3, 9, 3.05, { name: 'Soda Can' }); prop(new T3.CylinderGeometry(3.1, 3.1, 8.6, 28), toon(0xffffff, canT), -43, 4.3, 33); prop(new T3.CylinderGeometry(2.9, 3.1, 0.5, 28), toon(0xc9d6e3), -43, 8.8, 33);
  lRail('Straw', [-40, 0.7, 14], [-42.6, 9.25, 31], { noLegs: true, th: 0.32, mat: toon(0xff7bd5) });
  prop(new T3.CylinderGeometry(0.32, 0.32, 4, 10), toon(0xff7bd5), -42.9, 10.4, 32.6, 0, 0, 0, 0.03);
  // marquee: an upright score board at the back; the NEON CLIMB track rides up its face (secret at the top of the run)
  const marqT = canvasTex(512, 256, (g, w, h) => { g.fillStyle = '#120a20'; g.fillRect(0, 0, w, h); g.fillStyle = '#ff3df0'; g.font = '76px Bangers, sans-serif'; g.textAlign = 'center'; g.fillText('KNUCKLE BLASTER', w / 2, 96); g.fillStyle = '#3df5ff'; g.font = '34px Bangers, sans-serif'; g.fillText('HI-SCORE  999990', w / 2, 160); g.fillStyle = '#ffd23f'; g.fillText('GRAZE THE BULLETS · SMASH THE SHIPS', w / 2, 214); }, 1, 1);
  boxMesh(lB(-30, 30, 36, 40, 17, { name: 'Marquee' }), toon(0x1c1230), 0.08);
  prop(new T3.PlaneGeometry(40, 8), new T3.MeshBasicMaterial({ map: marqT }), 6, 4.6, 35.94, 0, Math.PI, 0, 0);
  lTrack('Neon Climb', 200, t => {
    if (t < 0.06) { const k = t / 0.06; return [-26, 0, 29.5 + 0.5 * k, 0, 1, 0]; }
    if (t < 0.16) { const p = (t - 0.06) / 0.1 * Math.PI / 2; return [-26, 6 - 6 * Math.cos(p), 30 + 6 * Math.sin(p) - 0.03, 0, Math.cos(p), -Math.sin(p)]; }
    if (t < 0.26) { const a = (t - 0.16) / 0.1 * Math.PI / 2; return [-20 - 6 * Math.cos(a), 6 + 6 * Math.sin(a), 35.97, 0, 0, -1]; }
    const x = -20 + 44 * (t - 0.26) / 0.74; return [x, 12 + 3.5 * (x + 20) / 44 + 1.5 * Math.sin(TAU * (x + 20) / 44), 35.97, 0, 0, -1];
  }, { w: 2.6, speed: 12 });
  lSecret('High Score Table', 28, 16, 35, 3); lSecret('On The Can', -43, 9.8, 33.5, 2.6);
  def.L = [[-43.5, 2.8, 0], [24.5, 3.2, 11.5], [0, 1.4, 0], [0, 14.6, 35.2], [-41.3, 5.6, 22.5]];

  // ===== the shmup =====
  // Bullets are slow glowing orbs that only live over the screen; jump to clear them (they don't reach above ~1.1), weave close for GRAZE points.
  // Ships are hologram sprites: hit one (any state) to smash it. Every 4th wave is the Byte Boss: only jumping into it hurts it.
  const pix = (rows, col, sc) => canvasTex(rows[0].length * 8, rows.length * 8, (g) => { g.imageSmoothingEnabled = false; for (let y = 0; y < rows.length; y++) for (let x = 0; x < rows[y].length; x++) { const c = rows[y][x]; if (c === '.') continue; g.fillStyle = c === '#' ? col : c === 'o' ? '#ffffff' : '#1a0f24'; g.fillRect(x * 8, y * 8, 8, 8); } }, 1, 1);
  const SPR = {
    drone: pix(['..#..#..', '.######.', '##o##o##', '########', '#.#..#.#', '#......#'], '#ff3df0'),
    ringer: pix(['...##...', '..####..', '.##oo##.', '########', '.#.##.#.', '#..##..#', '.#....#.'], '#3df5ff'),
    spinner: pix(['#..##..#', '.######.', '.#oxxo#.', '########', '.#.##.#.', '#......#'], '#ffd23f'),
    boss: pix(['....######....', '..##########..', '.####oo##oo###', '####xoo##xoo##', '##############', '###.######.###', '##..##..##..##', '#............#'], '#a46bff')
  };
  for (const k in SPR) { SPR[k].magFilter = T3.NearestFilter; SPR[k].minFilter = T3.NearestFilter; }
  const BMAX = 200, bGeo = new T3.IcosahedronGeometry(1, 1), bCore = new T3.InstancedMesh(bGeo, new T3.MeshBasicMaterial({ color: 0xffffff }), BMAX), bGlow = new T3.InstancedMesh(bGeo, new T3.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.62, depthWrite: false }), BMAX);
  for (const m of [bCore, bGlow]) { m.userData.lvl = BUILD_LVL; m.userData.ghostOK = true; m.frustumCulled = false; const wc = new T3.Color(0xffffff); for (let i = 0; i < BMAX; i++) m.setColorAt(i, wc); m.count = 0; scene.add(m); } // colours allocated up front so the shader compiles with instance colour
  const glowDisc = new T3.CircleGeometry(1, 20); glowDisc.rotateX(-Math.PI / 2);
  const _m4 = new T3.Matrix4(), _c = new T3.Color(), BY = 0.6;
  const SH = def.sh = { on: false, idle: 9, stage: 1, wave: 0, gap: 0, ships: [], bullets: [], grazes: 0, smashes: 0, bossDown: 0, flashT: 0 };
  const COLS = [0xff3df0, 0x3df5ff, 0xffd23f, 0xa46bff, 0x7cff6b];
  const fire = (x, z, ang, sp, col, r) => { if (SH.bullets.length >= BMAX) return; SH.bullets.push({ x, z, vx: Math.sin(ang) * sp, vz: Math.cos(ang) * sp, r: r || 0.72, col, g: false, age: 0 }); };
  const ring = (s, n, sp, col, off) => { for (let i = 0; i < n; i++) fire(s.x, s.z, off + i / n * TAU, sp, col); };
  const aimAt = s => Math.atan2(pl.x - s.x, pl.z - s.z);
  const mkShip = (type, x, z) => { const big = type === 'boss', sp = new T3.Sprite(new T3.SpriteMaterial({ map: SPR[type], transparent: true, depthWrite: false })); const sc = big ? 7 : 2.6; sp.scale.set(sc, sc * SPR[type].image.height / SPR[type].image.width, 1); sp.userData.lvl = BUILD_LVL; scene.add(sp);
    const gd = new T3.Mesh(glowDisc, new T3.MeshBasicMaterial({ color: big ? 0xa46bff : COLS[['drone', 'ringer', 'spinner'].indexOf(type)], transparent: true, opacity: 0.35, depthWrite: false, blending: T3.AdditiveBlending })); gd.scale.setScalar(big ? 4 : 1.6); gd.userData.lvl = BUILD_LVL; scene.add(gd);
    return { type, x: x + ox, z: z + oz, sp, gd, t: 0, fireT: 1 + Math.random(), hp: big ? 3 + SH.stage : 1, tx: 0, tz: 0, ang: Math.random() * TAU, hurt: 0, r: big ? 3.2 : 1.6 }; };
  const killShip = (s, pts) => { scene.remove(s.sp); scene.remove(s.gd); s.dead = true; if (pts) { spark(s.x, 1.2, s.z, s.type === 'boss' ? 60 : 18, 3, 3); } };
  const spawnWave = () => {
    SH.wave++; const n = SH.wave, st = SH.stage;
    if (n % 4 === 0) { const b = mkShip('boss', 0, SZ + 2); b.tz = 12; SH.ships.push(b); banner('BYTE BOSS', 'Jump into it to smash it!', '#a46bff'); SFX.chime(3); return; }
    const k = 1 + n + st; for (let i = 0; i < k; i++) { const r = Math.random(), type = r < 0.5 ? 'drone' : (r < 0.85 || (st === 1 && n < 3)) ? 'ringer' : 'spinner', s = mkShip(type, -SX + 6 + Math.random() * (SX * 2 - 12), SZ + 2 + i * 3.5); s.tx = -SX + 6 + Math.random() * (SX * 2 - 12) + ox; s.tz = (4 + Math.random() * 14) + oz; s.fireT = 1.5 + i * 0.4; SH.ships.push(s); }
  };
  const clearAll = () => { for (const s of SH.ships) killShip(s, false); SH.ships = []; SH.bullets = []; };
  def.reset = () => { clearAll(); SH.on = false; SH.idle = 9; SH.stage = 1; SH.wave = 0; SH.gap = 0; SH.grazes = 0; SH.smashes = 0; };
  lMover((dt, t) => {
    starT.offset.y = (starT.offset.y + dt * (SH.on ? 0.06 : 0.015)) % 1;
    const lx = pl.x - ox, lz = pl.z - oz, gy = pl.y - Hgt(pl.x, pl.z), onScreen = Math.abs(lx) < SX + 0.5 && Math.abs(lz) < SZ + 0.5 && pl.y < 6 && pl.st !== 'track';
    if (onScreen) { SH.idle = 0; if (!SH.on) { SH.on = true; SH.wave = 0; SH.gap = 1.2; banner('STAGE ' + SH.stage, 'Weave close to GRAZE. Jump the walls. Smash the ships.', '#3df5ff'); SFX.chime(4); } }
    else if (SH.on) { SH.idle += dt; if (SH.idle > 2.5) { SH.on = false; for (const s of SH.ships) killShip(s, false); SH.ships = []; flash('GAME PAUSED · INSERT COIN', '#ffd23f'); } }
    coinLbl.visible = !SH.on && (t % 1.2) < 0.8; rideLbl.visible = !SH.on;
    const sp = 2.6 + 0.35 * SH.stage + 0.1 * SH.wave, sp2 = Math.min(sp, 6.2);
    if (SH.on) {
      SH.ships = SH.ships.filter(s => !s.dead);
      if (!SH.ships.length) { SH.gap -= dt; if (SH.gap <= 0) { if (SH.wave > 0 && SH.wave % 4 === 0) { S.score += 1500 * SH.stage; banner('STAGE ' + SH.stage + ' CLEAR', '+' + fmt(1500 * SH.stage), '#7cff6b'); SFX.chime(6); if (SH.stage >= 3) goal('stage3'); SH.stage++; SH.wave = 0; SH.gap = 2.5; } else { spawnWave(); SH.gap = 1.6; } } }
      for (const s of SH.ships) {
        s.t += dt; s.fireT -= dt; s.hurt = Math.max(0, s.hurt - dt);
        if (s.type === 'boss') {
          s.z += (s.tz + oz - s.z) * Math.min(1, dt * 0.8); s.x = ox + Math.sin(s.t * 0.45) * 18;
          const ph = Math.floor(s.t / 5) % 3;
          if (s.fireT <= 0) { if (ph === 0) { fire(s.x, s.z, s.t * 2.2, sp2 * 0.9, 0xa46bff); fire(s.x, s.z, s.t * 2.2 + Math.PI, sp2 * 0.9, 0xff3df0); s.fireT = 0.11; } else if (ph === 1) { ring(s, 18 + SH.stage * 2, sp2 * 0.8, 0x3df5ff, s.t); s.fireT = 1.3; } else { const a = aimAt(s); for (let i = -3; i <= 3; i++) fire(s.x, s.z, a + i * 0.16, sp2, 0xffd23f); s.fireT = 1.6; } }
        } else {
          if (s.type === 'drone') { s.z -= dt * (2.2 + SH.stage * 0.3); s.x += Math.sin(s.t * 1.7 + s.ang) * dt * 3; if (s.fireT <= 0 && s.z < SZ + oz) { const a = aimAt(s); for (let i = -1; i <= 1; i++) fire(s.x, s.z, a + i * 0.28, sp2, 0xff3df0); s.fireT = 2.4; } if (s.z < -SZ - 3 + oz) killShip(s, false); }
          else { const tx = s.tx, tz = s.t < 9 ? s.tz : SZ + 6 + oz; s.x += (tx - s.x) * Math.min(1, dt * 0.9); s.z += (tz - s.z) * Math.min(1, dt * 0.9); if (s.t > 9 && s.z > SZ + 3 + oz) killShip(s, false);
            if (s.t < 9 && s.fireT <= 0 && s.z < SZ + oz) { if (s.type === 'ringer') { ring(s, 8 + SH.stage * 2, sp2 * 0.85, 0x3df5ff, s.t * 0.7); s.fireT = 2.8; } else { s.ang += 0.5; fire(s.x, s.z, s.ang, sp2 * 0.8, 0xffd23f); fire(s.x, s.z, s.ang + TAU / 3, sp2 * 0.8, 0xffd23f); fire(s.x, s.z, s.ang + 2 * TAU / 3, sp2 * 0.8, 0xffd23f); s.fireT = 0.34 - Math.min(0.12, SH.stage * 0.03); } } }
        }
        // contact with the player
        const d = Math.hypot(pl.x - s.x, pl.z - s.z);
        if (!s.dead && d < s.r && gy < (s.type === 'boss' ? 5 : 3.2) && pl.st !== 'bail') {
          if (s.type !== 'boss') { killShip(s, true); SH.smashes++; addTrick('Ship Smash', 150); SFX.bonk(); shake = 0.12; }
          else if (pl.st === 'air' && s.hurt <= 0) { s.hp--; s.hurt = 1.0; pl.vy = 7; pl.vx += (pl.x - s.x) / (d || 1) * 5; pl.vz += (pl.z - s.z) / (d || 1) * 5; addTrick('Boss Smash', 400); spark(s.x, 2, s.z, 30, 3, 3); SFX.bonk(); shake = 0.3; hitstop = 0.08;
            if (s.hp <= 0) { killShip(s, true); SH.bossDown++; S.score += 5000; banner('BYTE BOSS DOWN!', '+5,000', '#ffd23f'); goal('boss'); SH.bullets = []; } else flash('BOSS HP ' + s.hp, '#a46bff'); }
          else if (pl.st !== 'air' && pl.invuln <= 0 && s.hurt <= 0) { const dd = d || 1; knock('Rammed by the boss', (pl.x - s.x) / dd, (pl.z - s.z) / dd); }
        }
        if (!s.dead) { const bob = s.type === 'boss' ? 2.4 : 1.25; s.sp.position.set(s.x, bob + Math.sin(s.t * 3) * 0.15, s.z); s.sp.material.opacity = s.hurt > 0 && (s.t * 20 | 0) % 2 ? 0.3 : 1; s.gd.position.set(s.x, 0.045, s.z); s.gd.material.opacity = 0.28 + Math.sin(s.t * 6) * 0.08; }
      }
    }
    // bullets: move, despawn off-screen, graze / hit
    let hit = false;
    for (const b of SH.bullets) {
      b.x += b.vx * dt; b.z += b.vz * dt; b.age += dt;
      if (Math.abs(b.x - ox) > SX + 1 || Math.abs(b.z - oz) > SZ + 1 || (!SH.on && b.age > 0.6)) { b.dead = true; continue; }
      const d = Math.hypot(b.x - pl.x, b.z - pl.z);
      if (gy < 1.15 && pl.st !== 'bail') {
        if (d < b.r * 0.75 + 0.3 && pl.invuln <= 0 && !hit) { hit = true; const dd = d || 1; knock('Shot down', (pl.x - b.x) / dd, (pl.z - b.z) / dd); for (const q of SH.bullets) if (Math.hypot(q.x - pl.x, q.z - pl.z) < 7) { q.dead = true; spark(q.x, BY, q.z, 2, 1, 1); } break; }
        if (!b.g && d < b.r + 1.35 && pl.invuln <= 0) { b.g = true; SH.grazes++; S.score += 20 + 5 * SH.stage; spark(b.x, BY, b.z, 3, 0.8, 0.8); if (SH.grazes % 5 === 0) { flash('GRAZE ×' + SH.grazes, '#ffd23f'); SFX.tick(5); } if (SH.grazes >= 60) goal('graze'); }
      }
    }
    SH.bullets = SH.bullets.filter(b => !b.dead);
    if (SH.on) { const ss = st(); if (ss) ss.shmup = { stage: SH.stage, wave: SH.wave, grazes: SH.grazes, smashes: SH.smashes, boss: SH.bossDown, peakBullets: Math.max((ss.shmup && ss.shmup.peakBullets) || 0, SH.bullets.length) }; }
    const n = SH.bullets.length; bCore.count = bGlow.count = n;
    for (let i = 0; i < n; i++) { const b = SH.bullets[i], pulse = 1 + Math.sin(t * 9 + i) * 0.08; _m4.makeScale(b.r * 0.45, b.r * 0.45, b.r * 0.45).setPosition(b.x, BY, b.z); bCore.setMatrixAt(i, _m4); _c.set(0xffffff); bCore.setColorAt(i, _c);
      _m4.makeScale(b.r * pulse, b.r * pulse, b.r * pulse).setPosition(b.x, BY, b.z); bGlow.setMatrixAt(i, _m4); _c.set(b.col); bGlow.setColorAt(i, _c); }
    bCore.instanceMatrix.needsUpdate = bGlow.instanceMatrix.needsUpdate = true; if (bCore.instanceColor) bCore.instanceColor.needsUpdate = true; if (bGlow.instanceColor) bGlow.instanceColor.needsUpdate = true;
  });
  closeLevel(def);
}

/* ================= level selection ================= */
function levelIndexAt(x, z) {
  for (let i = 0; i < LEVELS.length; i++) { const b = LEVELS[i].bounds; if (x >= b[0] - 2 && x <= b[1] + 2 && z >= b[2] - 2 && z <= b[3] + 2) return i; }
  return -1;
}
const levelFloorMeshes = [];
for (let i = 0; i < LEVELS.length; i++) {
  const b = LEVELS[i].bounds, w = b[1] - b[0], d = b[3] - b[2];
  const m = new T3.Mesh(new T3.PlaneGeometry(w, d), new T3.MeshToonMaterial({ color: LEVELS[i].color, gradientMap: grad3 }));
  m.rotation.x = -Math.PI / 2; m.position.set((b[0] + b[1]) / 2, -0.08, (b[2] + b[3]) / 2); m.userData.kuLevelFloor = i; scene.add(m); levelFloorMeshes.push(m);
  const edgeMat = new T3.MeshBasicMaterial({ color: 0x1a0f24 });
  for (const [ex, ez, ew, ed] of [[(b[0] + b[1]) / 2, b[2], w, 0.45], [(b[0] + b[1]) / 2, b[3], w, 0.45], [b[0], (b[2] + b[3]) / 2, 0.45, d], [b[1], (b[2] + b[3]) / 2, 0.45, d]]) { const e = new T3.Mesh(new T3.BoxGeometry(ew, 0.28, ed), edgeMat); e.position.set(ex, 0.08, ez); e.userData.kuLevelFloor = i; scene.add(e); levelFloorMeshes.push(e); }
}
const lipMat = new T3.MeshBasicMaterial({ color: 0xff3df0 });
function decorateLips() {
  for (const s of activeShapes) {
    if (s.lipChecked || (s.kind !== 'ramp' && s.kind !== 'rampz') || s.vert) continue; s.lipChecked = true;
    const top = s.f(s.L); if (top < 0.9) continue;
    if (s.kind === 'ramp') { const lx = s.dir > 0 ? s.xb : s.xa, zm = (s.z0 + s.z1) / 2; if (Hgt(lx + s.dir * 0.7, zm) > top - 0.8) continue; s.popLip = true; const m = new T3.Mesh(new T3.BoxGeometry(0.35, 0.1, s.z1 - s.z0), lipMat); m.position.set(lx - s.dir * 0.18, top + 0.03, zm); m.userData.lvl = s.lvl; scene.add(m); }
    else { const lz = s.dir > 0 ? s.zb : s.za, xm = (s.x0 + s.x1) / 2; if (Hgt(xm, lz + s.dir * 0.7) > top - 0.8) continue; s.popLip = true; const m = new T3.Mesh(new T3.BoxGeometry(s.x1 - s.x0, 0.1, 0.35), lipMat); m.position.set(xm, top + 0.03, lz - s.dir * 0.18); m.userData.lvl = s.lvl; scene.add(m); }
  }
  for (const r of ACT.rails) {
    if (r.lipChecked || r.base) continue; r.lipChecked = true; if (r.len < 3) continue;
    for (const [end, sgn2, has] of [[r.b, 1, r.next], [r.a, -1, r.prev]]) {
      if (has) continue; const bx = end[0] + r.u[0] * sgn2 * 0.7, bz = end[2] + r.u[2] * sgn2 * 0.7; if (end[1] - Hgt(bx, bz) < 2.5) continue;
      if (sgn2 > 0) r.popB = true; else r.popA = true;
      const th = (r.th || 0.13) + 0.035, m = new T3.Mesh(new T3.CylinderGeometry(th, th, 1.4, 10), lipMat), c = end.map((v, i) => v - r.u[i] * sgn2 * 0.7);
      m.position.set(c[0], c[1], c[2]); m.quaternion.setFromUnitVectors(new T3.Vector3(0, 1, 0), new T3.Vector3(...r.u)); m.userData.lvl = r.lvl; scene.add(m);
    }
  }
}
function lipWindow() { // on a pink-lipped launch ramp, heading for the lip, close enough to time it
  const s0 = hInfo(pl.x, pl.z)[1]; if (!s0 || !s0.popLip) return false; const [fx, fz] = fdir(pl.fa), sv = pl.v;
  const d = s0.kind === 'ramp' ? (s0.dir > 0 ? s0.xb - pl.x : pl.x - s0.xa) : (s0.dir > 0 ? s0.zb - pl.z : pl.z - s0.za), toward = (s0.kind === 'ramp' ? fx : fz) * s0.dir * sgn(sv);
  return toward > 0.4 && d <= Math.max(0.7, Math.abs(sv) * 0.17);
}
function railLipWindow() { const r = pl.rail; if (!r) return false; const fwd = pl.rv > 0, rem = fwd ? r.len - pl.rt : pl.rt; return (fwd ? r.popB : r.popA) && rem <= Math.max(0.7, Math.abs(pl.rv) * 0.18); }
function lipPopFx() { flash('LIP POP!', '#ff3df0'); spark(pl.x, pl.y, pl.z, 16, 2, 3); SFX.chime(4); if (S.tutor) S.tutor.c.lip = (S.tutor.c.lip || 0) + 1; }
function applyLevelVisibility() {
  const L = LEVELS[activeLevel], on = o => o.lvl === activeLevel;
  activeShapes = shapes.filter(on);
  ACT.tracks = TRACKS.filter(on); ACT.walls = WALL_RIDE_SURFACES.filter(on); ACT.boosts = BOOSTS.filter(on); ACT.launchers = LAUNCHERS.filter(on); ACT.portals = PORTALS.filter(on);
  ACT.turrets = TURRETS.filter(on); ACT.bumpers = BUMPERS.filter(on); ACT.secrets = SECRETS.filter(on); ACT.hazards = HAZARDS.filter(on); ACT.movers = MOVERS.filter(on);
  for (const r of RAILS) r.active = r.lvl === activeLevel; ACT.rails = RAILS.filter(r => r.active);
  const _p = new T3.Vector3();
  for (const o of scene.children) {
    if (o.userData.kuLevelFloor !== undefined) { o.visible = o.userData.kuLevelFloor === activeLevel; continue; }
    if (o.userData.always || o === rig || o.isLight || o === shadow || o === pts) continue;
    if (o.userData.lvl !== undefined) { o.visible = o.userData.lvl === activeLevel; continue; }
    if (o.isMesh || o.isSprite || o.isGroup) { o.getWorldPosition(_p); o.visible = levelIndexAt(_p.x, _p.z) === activeLevel; }
  }
  for (const t of TURRETS) t.beam.visible = false;
  renderer.setClearColor(L.sky !== undefined ? L.sky : 0x2b1d4a);
  scene.fog.color.set(L.fog !== undefined ? L.fog : 0x3b2a5e); scene.fog.near = L.fogNear || 110; scene.fog.far = L.fogFar || 340;
  LETTERS = L.letters || [];
  decorateLips(); buildCamOccluders();
}
function selectLevel(index) { activeLevel = clamp(Math.floor(index), 0, LEVELS.length - 1); applyLevelVisibility(); newRun(); snapRig = true; updateCam(0, true); }
function runLevelPlayabilityCheck() {
  const prior = activeLevel, report = [];
  for (let i = 0; i < LEVELS.length; i++) {
    activeLevel = i; applyLevelVisibility(); const L = LEVELS[i], b = L.bounds, sp = L.start, issues = [];
    if (sp.x < b[0] || sp.x > b[1] || sp.z < b[2] || sp.z > b[3]) issues.push('spawn outside bounds');
    const h0 = Hgt(sp.x, sp.z); if (!Number.isFinite(h0)) issues.push('spawn height invalid');
    if (Math.max(Hgt(sp.x + 1, sp.z), Hgt(sp.x - 1, sp.z), Hgt(sp.x, sp.z + 1), Hgt(sp.x, sp.z - 1)) - h0 > 0.32) issues.push('spawn boxed in');
    if (ACT.rails.length < 2) issues.push('fewer than 2 rails');
    if (i > 0) {
      if (ACT.tracks.length < 1) issues.push('no anti-grav track');
      if (ACT.secrets.length < 2) issues.push('fewer than 2 secrets');
      if (LETTERS.length !== 5) issues.push('letters != 5');
      LETTERS.forEach(([c, x, y, z]) => { if (x < b[0] || x > b[1] || z < b[2] || z > b[3]) issues.push('letter ' + c + ' out of bounds'); else if (y < Hgt(x, z) + 0.2) issues.push('letter ' + c + ' buried'); });
      for (const k of ACT.tracks) { const p0 = k.P[0], p1 = k.P[k.n]; if (k.bb[0] < b[0] - 2 || k.bb[1] > b[1] + 2 || k.bb[4] < b[2] - 2 || k.bb[5] > b[3] + 2) issues.push(k.name + ' leaves bounds'); if (Math.abs(p0.y - Hgt(p0.x, p0.z)) > 0.5 && Math.abs(k.U[0].y) > 0.9) issues.push(k.name + ' start not flush (' + p0.y.toFixed(1) + ' vs ' + Hgt(p0.x, p0.z).toFixed(1) + ')'); }
      for (const s of ACT.secrets) if (s.y < Hgt(s.x, s.z) - 0.1) issues.push('secret ' + s.name + ' buried');
    }
    report.push({ level: L.name, rails: ACT.rails.length, tracks: ACT.tracks.length, ok: issues.length === 0, issues });
  }
  selectLevel(prior); return report;
}

/* ================= the skater: two fingers on a fingerboard ================= */
const SKIN = 0xf5b98c, SKIN_D = 0xe0a172;
const rig = new T3.Group(); scene.add(rig);
const boardPivot = new T3.Group(); rig.add(boardPivot);
const deckColor = 0xff3d7f;
{ // deck with kicktails
  const sh = new T3.Shape(), L = 0.5, k = 0.12;
  sh.moveTo(-L, 0.06); sh.quadraticCurveTo(-L + 0.06, 0, -L + k, 0); sh.lineTo(L - k, 0); sh.quadraticCurveTo(L - 0.06, 0, L, 0.06);
  sh.lineTo(L - 0.01, 0.09); sh.quadraticCurveTo(L - 0.07, 0.035, L - k, 0.035); sh.lineTo(-L + k, 0.035); sh.quadraticCurveTo(-L + 0.07, 0.035, -L + 0.01, 0.09); sh.lineTo(-L, 0.06);
  const g = new T3.ExtrudeGeometry(sh, { depth: 0.24, bevelEnabled: false, curveSegments: 6 }); g.translate(0, 0, -0.12); g.rotateY(-Math.PI / 2);
  const deck = mesh(g, [toon(0x1f1a2b), toon(deckColor)], 0.012, boardPivot); deck.position.y = 0.085;
  for (const z of [-0.3, 0.3]) {
    const tr = mesh(new T3.BoxGeometry(0.18, 0.04, 0.05), toon(0xb8c4d0), 0.008, boardPivot); tr.position.set(0, 0.06, z);
    for (const x of [-0.1, 0.1]) { const wh = mesh(new T3.CylinderGeometry(0.035, 0.035, 0.04, 12), toon(0xfff7e6), 0.008, boardPivot); wh.rotation.z = Math.PI / 2; wh.position.set(x, 0.035, z); }
  }
}
const DECK_TOP = 0.16;   // where a fingertip joint sits when pressing the deck (pad radius already allowed for)
/* ---- fingers: 3 phalanges, 3 pivots (MCP / PIP / DIP). The DIP follows the PIP like a real finger, and joints only flex one way. ---- */
const FK = 0.67, THMAX = 1.9;
function fadeOutline(th) {
  const m = new T3.MeshBasicMaterial({ color: 0x1a0f24, side: T3.BackSide, transparent: true });
  m.customProgramCacheKey = () => 'outlineF' + th;
  m.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position + normal * ' + th.toFixed(4) + ';'); };
  return m;
}
const digitXY = (L, th) => { const t3 = th * (1 + FK); return [L[0] + L[1] * Math.cos(th) + L[2] * Math.cos(t3), L[1] * Math.sin(th) + L[2] * Math.sin(t3)]; };
// o: { L:[prox,mid,dist], r:[radii], col, band (sweatband), fade (own fadeable materials) }
function makeDigit(o) {
  const d = { g: new T3.Group(), L: o.L, mats: o.fade ? [] : null, seg: [new T3.Group(), new T3.Group(), new T3.Group()], alpha: 1, posed: false };
  const tm = col => { const m = toon(col); if (d.mats) { m.transparent = true; d.mats.push(m); } return m; };
  const mk = (geo, m, th, parent) => { const me = new T3.Mesh(geo, m); if (th) { const ol = d.mats ? fadeOutline(th) : outlineMat(th); if (d.mats) d.mats.push(ol); me.add(new T3.Mesh(smoothNormalsGeo(geo), ol)); } parent.add(me); return me; };
  const skin = tm(o.col), nailM = tm(0xffe3d6), creaseM = tm(0x985b43);
  for (let i = 0; i < 3; i++) {
    const L = o.L[i], r = o.r[i], s = d.seg[i]; d.g.add(s);
    // one smooth, slightly flattened capsule per phalanx; neighbouring caps overlap at the joint, so it reads as a finger, not beads
    const bone = mk(new T3.CapsuleGeometry(r, L, 6, 14), skin, 0.011, s);
    bone.position.y = L / 2; bone.scale.set(1, 1, 0.9);
    if (i < 2) { // soft knuckle bump on the back of the joint (no outline)
      const kn = mk(new T3.SphereGeometry(r * 0.72, 12, 8), skin, 0, s); kn.position.set(0, L, r * 0.36); kn.scale.set(1, 0.8, 0.8);
    }
    if (i === 2) { // nail on the dorsal side of the fingertip
      const nail = mk(new T3.SphereGeometry(1, 14, 10), nailM, 0.004, s);
      nail.scale.set(r * 0.62, L * 0.3, r * 0.16); nail.position.set(0, L * 0.72, r * 0.8);
    }
  }
  if (o.band) { const b = mk(new T3.CylinderGeometry(o.r[0] * 1.25, o.r[0] * 1.25, 0.07, 14), tm(0xff3d7f), 0.01, d.seg[0]); b.position.y = 0.035; const st = mk(new T3.CylinderGeometry(o.r[0] * 1.28, o.r[0] * 1.28, 0.02, 14), tm(0xffd23f), 0, d.seg[0]); st.position.y = 0.035; }
  // shortest reach (fully curled)
  const [mx, my] = digitXY(o.L, THMAX); d.dmin = Math.hypot(mx, my) + 0.005; d.dmax = o.L[0] + o.L[1] + o.L[2] - 0.003;
  return d;
}
const _v1 = new T3.Vector3(), _v2 = new T3.Vector3(), _v3 = new T3.Vector3(), _up = new T3.Vector3(0, 1, 0), _q = new T3.Quaternion(), _m = new T3.Matrix4();
const _bx = new T3.Vector3(), _by = new T3.Vector3(), _bz = new T3.Vector3();
const _oq = new T3.Quaternion();
function orientSeg(g, from, to, front, blend) {
  _by.subVectors(to, from).normalize(); _bz.copy(front).addScaledVector(_by, -front.dot(_by)).normalize(); _bx.crossVectors(_by, _bz);
  _m.makeBasis(_bx, _by, _bz); _oq.setFromRotationMatrix(_m);
  if (blend >= 1) { g.quaternion.copy(_oq); g.position.copy(from); }
  else { g.quaternion.slerp(_oq, blend); g.position.lerp(from, blend); }
}
const _du = new T3.Vector3(), _dn = new T3.Vector3(), _J = [new T3.Vector3(), new T3.Vector3(), new T3.Vector3(), new T3.Vector3()], _dd = new T3.Vector3();
// base -> tip with the dorsal (knuckle-bulge) side toward `bend`. Planar 3-link solve: PIP flex found by bisection, DIP = 0.67 x PIP.
function poseDigit(d, base, tip, bend, dt) {
  // Smooth each phalanx independently so gameplay pose changes animate instead of snapping.
  const blend = d.posed ? 1 - Math.exp(-Math.min(0.05, Math.max(0.001, dt || 0.016)) * 24) : 1;
  const L = d.L; _du.subVectors(tip, base); const dist = clamp(_du.length(), d.dmin, d.dmax); _du.normalize();
  _dn.copy(bend).addScaledVector(_du, -bend.dot(_du)); if (_dn.lengthSq() < 1e-6) _dn.set(0, 1, 0).addScaledVector(_du, -_du.y); _dn.normalize();
  let lo = 0, hi = THMAX; for (let i = 0; i < 18; i++) { const mid = (lo + hi) / 2, [x, y] = digitXY(L, mid); if (Math.hypot(x, y) > dist) lo = mid; else hi = mid; }
  const th = (lo + hi) / 2, [px, py] = digitXY(L, th), a1 = Math.atan2(py, px);
  const hd = [a1, a1 - th, a1 - th * (1 + FK)];
  _J[0].copy(base);
  for (let i = 0; i < 3; i++) {
    const c = Math.cos(hd[i]), s = Math.sin(hd[i]);
    _J[i + 1].copy(_J[i]).addScaledVector(_du, L[i] * c).addScaledVector(_dn, L[i] * s);
    _dd.copy(_dn).multiplyScalar(c).addScaledVector(_du, -s); // dorsal side of this phalanx
    orientSeg(d.seg[i], _J[i], _J[i + 1], _dd, blend);
  }
  d.posed = true;
}
function setDigitAlpha(d, a) {
  d.alpha = a; d.g.visible = a > 0.01; if (!d.mats) return;
  for (const m of d.mats) m.opacity = a;
}
/* ================= the hand =================
   One articulated hand does everything: it rides the board with index + middle, curls ring/pinky/thumb out of the way
   (they uncurl and reach in for stunts), and for the big stunts it lifts off, turns to face the camera and makes a gesture.
   Hand frame H: origin on the knuckle line, +x = the way extended fingers point, +y = back of the hand, +z = thumb side.
   Digits are children of the hand, so wrist, palm and fingers can never drift apart. */
const handBody = new T3.Group(); rig.add(handBody);
const FL = [0.28, 0.2, 0.165], FR = [0.064, 0.059, 0.054];   // index  (front leg)
const BL = [0.3, 0.215, 0.17], BR = [0.066, 0.061, 0.055];   // middle (back leg, longest finger)
const HDEF = [ // thumb, index, middle, ring, pinky
  { L: [0.22, 0.17, 0.15], r: [0.08, 0.072, 0.064], col: SKIN, b: [-0.2, -0.09, 0.3] },
  { L: FL, r: FR, col: SKIN, b: [0, 0, 0.085] },
  { L: BL, r: BR, col: SKIN_D, b: [0.012, 0, -0.065] },
  { L: [0.28, 0.2, 0.16], r: [0.062, 0.057, 0.052], col: SKIN, b: [0.0, 0, -0.21] },
  { L: [0.22, 0.16, 0.14], r: [0.055, 0.05, 0.046], col: SKIN_D, b: [-0.035, 0, -0.335] }];
const DIG = HDEF.map(df => { const d = makeDigit({ L: df.L, r: df.r, col: df.col }); d.b = new T3.Vector3(...df.b); handBody.add(d.g); return d; });
const fingerF = DIG[1], fingerB = DIG[2];
const EXTRA = [DIG[0], DIG[3], DIG[4]].map(d => ({ d, w: 0 }));
const HAND = { g: handBody, d: DIG };
const handSkin = toon(SKIN), handSkinShade = toon(SKIN_D), handCuff = toon(0x34243f), handCuffAccent = toon(0xff3d7f), handCrease = toon(0x985b43);
function handPart(geo, mat, outline, pos, scale, rot) {
  const m = new T3.Mesh(geo, mat); m.position.set(pos[0], pos[1], pos[2]); m.scale.set(scale[0], scale[1], scale[2]);
  if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
  if (outline) m.add(new T3.Mesh(smoothNormalsGeo(geo), outlineMat(outline)));
  handBody.add(m); return m;
}
{
  const S1 = new T3.SphereGeometry(1, 20, 14);
  handPart(S1, handSkin, 0.012, [-0.2, -0.01, -0.03], [0.27, 0.1, 0.37]);                    // palm
  handPart(S1, handSkinShade, 0.006, [-0.2, -0.065, 0.2], [0.13, 0.075, 0.13]);                // thenar pad (thumb base)
  handPart(S1, handSkinShade, 0.006, [-0.2, -0.06, -0.25], [0.11, 0.07, 0.12]);                // hypothenar pad
  DIG.slice(1).forEach(d => { handPart(S1, handSkin, 0, [d.b.x - 0.02, 0.055, d.b.z], [0.07, 0.05, 0.068]); }); // knuckle row, soft
  handPart(new T3.CylinderGeometry(0.17, 0.2, 0.34, 18), handSkin, 0.012, [-0.55, 0, -0.03], [1, 1, 1.1], [0, 0, Math.PI / 2]); // wrist
  handPart(new T3.CylinderGeometry(0.215, 0.215, 0.15, 18), handCuff, 0.009, [-0.77, 0, -0.03], [1, 1, 1.05], [0, 0, Math.PI / 2]);
  handPart(new T3.CylinderGeometry(0.22, 0.22, 0.035, 18), handCuffAccent, 0, [-0.77, 0, -0.03], [1, 1, 1.05], [0, 0, Math.PI / 2]);
  // the wrist is the rider's neck: the arm stops just past it, leaving room for one watch/band, with a rounded end
  handPart(new T3.CapsuleGeometry(0.2, 0.22, 6, 18), handSkin, 0.012, [-0.92, 0, -0.03], [1, 1, 1.05], [0, 0, Math.PI / 2]);
}
const RIDE = { yaw: 0.42, roll: 1.4, x: 0.0, z: 0.0 }; // riding attitude: fingers hang down, forearm rises out of frame to the screen-right
const _hInv = new T3.Matrix4(), _hq = new T3.Quaternion(), _hqi = new T3.Quaternion(), _he = new T3.Euler();
function placeHand(P, extraRoll, wob) {
  _he.set(wob.x, RIDE.yaw, -RIDE.roll + wob.z + (extraRoll || 0), 'YXZ');
  handBody.position.set(RIDE.x, P.hipY + 0.02 + (wob.y || 0), RIDE.z); handBody.rotation.copy(_he); handBody.scale.set(1, 1, 1);
  handBody.updateMatrix(); _hInv.copy(handBody.matrix).invert(); _hqi.copy(handBody.quaternion).invert();
}
const toH = v => v.applyMatrix4(_hInv), dirH = v => v.applyQuaternion(_hqi);
/* ---- gestures: per digit 'e' extended (+ fan angle) or 'c' curled; the whole hand is turned by yaw/roll so it reads ---- */
const HPOSE = {
  thumbs: { s: 'ecccc', fan: [0, 0, 0, 0, 0], yaw: 0.35, roll: 1.45 },   // fist on its side, thumb straight up
  gun: { s: 'eeccc', fan: [0, 0, 0, 0, 0], yaw: 0.25, roll: 1.5, recoil: true },  // index points across the screen, thumb is the hammer
  horns: { s: 'cecce', fan: [0, 0.2, 0, 0, -0.22], yaw: 0.35, roll: 0.0 },
  peace: { s: 'ceecc', fan: [0, 0.16, -0.16, 0, 0], yaw: 0.35, roll: -0.12 },
  point: { s: 'ceccc', fan: [0, 0.0, 0, 0, 0], yaw: 0.4, roll: 0.0 },
};
const HDUR = 1.9;
const SL = (a, b, t) => a + (b - a) * t, SM = t => t * t * (3 - 2 * t);
const _hp = new T3.Vector3(), _hn = new T3.Vector3(), _tg = new T3.Vector3();
const LEN = d => d.L[0] + d.L[1] + d.L[2];
function gestureTip(i, pose, k, out, bendOut) { // tip target in hand space for digit i (k = how far into the gesture)
  const d = DIG[i], b = d.b, P = HPOSE[pose], ext = P.s[i] === 'e', fan = P.fan[i];
  if (i === 0) {
    if (ext) out.set(b.x + 0.14 * k, b.y - 0.06, b.z + 0.46 * k + 0.06);   // thumb sticks out sideways from the fist
    else out.set(b.x + 0.04, b.y - 0.19 * k - 0.04, b.z - 0.17 * k);
    bendOut.set(0.6, 0.6, 0);
  } else if (ext) {
    const l = LEN(d) * 0.97 * (0.3 + 0.7 * k);
    out.set(b.x + Math.cos(fan * k) * l, b.y - 0.02 - 0.06 * (1 - k), b.z + Math.sin(fan * k) * l); bendOut.set(0, 1, 0);
  } else { out.set(b.x + 0.45 * (1 - k) - 0.15 * k, b.y - 0.13 * k, b.z); bendOut.set(SL(0, 1, k), SL(1, -0.4, k), 0); } // real fist: knuckles lead, tip tucks into the palm
}
function celebrate(pose, prio) {
  const h = pl.hand; if (h && (prio < h.prio && h.t < h.dur * 0.6)) return;
  pl.hand = { pose, t: 0, dur: HDUR, prio, banged: false };
}
const _pm = new T3.Matrix4(), _cq = new T3.Quaternion(), _pq = new T3.Quaternion(), _pp = new T3.Vector3(), _ps = new T3.Vector3(1, 1, 1);
const _lp = new T3.Vector3(), _lq = new T3.Quaternion(), _ls = new T3.Vector3(), _Hc = new T3.Matrix4().makeBasis(new T3.Vector3(0, 1, 0), new T3.Vector3(0, 0, -1), new T3.Vector3(-1, 0, 0));
const _Hq = new T3.Quaternion().setFromRotationMatrix(_Hc), _ax = new T3.Vector3(), _q2 = new T3.Quaternion();
function updateHand(dt) {
  const h = pl.hand; if (!h) return;
  const P = HPOSE[h.pose], t = h.t, k = ease(clamp(t / 0.4, 0, 1)) * ease(clamp((h.dur - t) / 0.4, 0, 1)); // 0 riding .. 1 presenting
  const hold = ease(clamp((t - 0.12) / 0.35, 0, 1)) * ease(clamp((h.dur - t) / 0.3, 0, 1));
  const bob = Math.sin(t * 5) * 0.03, rc = P.recoil && t > 0.8 ? Math.exp(-(t - 0.8) * 9) * 0.45 : 0;
  // present transform: in front of the camera, right of the board, palm to the viewer
  camera.getWorldDirection(_hp); _ax.crossVectors(_hp, _up).normalize();
  _pp.copy(camera.position).addScaledVector(_hp, 2.1).addScaledVector(_ax, 0.95 + (1 - k) * 0.3).addScaledVector(_up, -0.15 + bob + 0.1 * Math.sin(Math.PI * k));
  _cq.copy(camera.quaternion);
  _pq.copy(_cq).multiply(_q2.setFromAxisAngle(_hn.set(0, 0, -1), P.roll + rc + Math.sin(t * 4) * 0.03)).multiply(_q2.setFromAxisAngle(_hn.set(0, 1, 0), P.yaw + Math.sin(t * 3) * 0.05)).multiply(_Hq);
  const sc = 1.25 * (0.9 + 0.1 * ease(k)) * (1 + 0.1 * Math.sin(Math.PI * clamp(t / 0.3, 0, 1)));
  rig.updateMatrixWorld(true);
  _pm.compose(_pp, _pq, _ps.set(sc, sc, sc)); _pm.premultiply(_hInvRig.copy(rig.matrixWorld).invert()); _pm.decompose(_lp, _lq, _ls);
  handBody.position.lerp(_lp, k); handBody.quaternion.slerp(_lq, k); handBody.scale.lerp(_ls, k);
  handBody.updateMatrix(); handBody.updateMatrixWorld(true);
  // digits: from their riding targets (already posed this frame) toward the gesture
  _hInv.copy(handBody.matrix).invert();
  DIG.forEach((d, i) => {
    gestureTip(i, h.pose, hold, _tg, _hn);
    if (hold > 0.001) { poseDigit(d, d.b, _tg, _hn, dt); }
  });
  if (P.recoil && !h.banged && t > 0.8) { h.banged = true; flash('BANG!', '#ffd23f'); SFX.show(); shake = 0.25; const q = new T3.Vector3(); DIG[1].seg[2].localToWorld(q.set(0, 0.17, 0)); spark(q.x, q.y, q.z, 14, 2.4, 3); }
}
const _hInvRig = new T3.Matrix4();
const _tf = new T3.Vector3(), _tb = new T3.Vector3(), _bL = new T3.Vector3();
const H_DORSAL = new T3.Vector3(0, 1, 0);           // knuckles bulge toward the back of the hand, like real fingers
const GROUND_TIP = 0.04;                            // fingertip joint height when the pad touches the floor
/* Riding: index (front leg, over the front bolts) and middle (back leg, over the back bolts) stand on the deck in an inverted V,
   ring + pinky curl into the palm and the thumb clamps them down — the way people actually hold a fingerboard.
   Push (swipe up): the back leg steps off on the palm side, plants on the floor, drives back, and steps back onto the tail,
   while the hand sinks and the front leg bends like a skater's front knee.
   Air: the thumb comes round and pinches the deck edge against the finger-legs (P.grab), the hand tucks down. */
function applyPose(P, dt) {
  dt = dt || 0.016;
  const L = P.lift || 0, tipsUp = (P.tips || 0) * 0.3, grab = P.grab || 0;
  const p = P.push >= 0 ? P.push : -1, env = p >= 0 ? Math.sin(Math.PI * clamp(p / 0.85, 0, 1)) : 0;
  let hipY = P.hipY - 0.17 * env;
  hipY = SL(hipY, 0.48 + L, grab);
  // hand placement: fingers hang down, back of the hand faces +x, knuckle line runs along the board
  _he.set(0.02 * env, RIDE.yaw, -RIDE.roll - 0.16 * env + (P.lean || 0) - (P.splay || 0) * 0.05 + tipsUp * 0.1, 'YXZ');
  handBody.position.set(RIDE.x - 0.05 * env + (P.lean || 0) * 0.15, hipY, RIDE.z); handBody.rotation.copy(_he); handBody.scale.set(1, 1, 1);
  handBody.updateMatrix(); _hInv.copy(handBody.matrix).invert(); _hqi.copy(handBody.quaternion).invert();
  // the two legs
  const tf = _tf.set(0.0, DECK_TOP + L + tipsUp, 0.28 - tipsUp * 0.2), tb = _tb.set(0.0, DECK_TOP + L + tipsUp, -0.29 + tipsUp * 0.2);
  if (p >= 0) { // skater push with the back leg
    const tail = _v1.set(0.0, DECK_TOP, -0.29), PX = -0.25;
    if (p < 0.22) { const a = SM(p / 0.22); tb.set(SL(tail.x, PX, a), SL(tail.y, GROUND_TIP, a) + 0.1 * Math.sin(Math.PI * a), SL(tail.z, -0.02, a)); }
    else if (p < 0.72) { const b = SM((p - 0.22) / 0.5); tb.set(PX, GROUND_TIP, SL(-0.02, -0.46, b)); }
    else { const c = SM((p - 0.72) / 0.28); tb.set(SL(PX, tail.x, c), SL(GROUND_TIP, tail.y, c) + 0.14 * Math.sin(Math.PI * c), SL(-0.46, tail.z, c)); }
  }
  if (P.curlF) tf.lerp(_v1.set(0.14, DECK_TOP + L - 0.05, 0.5), P.curlF);
  if (P.curlB) tb.lerp(_v1.set(0.14, DECK_TOP + L - 0.05, -0.5), P.curlB);
  if (P.splay) { tf.lerp(_v1.set(0.62, hipY - 0.05, 0.18), P.splay); tb.lerp(_v1.set(0.62, hipY - 0.03, -0.14), P.splay); }
  if (P.tri) { tf.lerp(_v1.set(0.3, hipY - 0.4, 0.02), P.tri); tb.lerp(_v1.set(0.3, hipY - 0.4, -0.02), P.tri); }
  poseDigit(fingerF, fingerF.b, toH(tf), H_DORSAL, dt); poseDigit(fingerB, fingerB.b, toH(tb), H_DORSAL, dt);
  // ring + pinky: curled into the palm; for the big stunts (P.ext) they flick out like a skater throwing their arms out
  const ext = P.ext || 0;
  [3, 4].forEach((di, n) => {
    const e = EXTRA[n + 1], d = DIG[di]; e.w += (ext - e.w) * (1 - Math.exp(-dt * (8 - n))); if (Math.abs(ext - e.w) < 0.004) e.w = ext;
    const k = SM(clamp(e.w, 0, 1));
    _v2.set(d.b.x + SL(-0.15, 0.42 - n * 0.06, k), SL(-0.13, 0.22, k), d.b.z - k * (0.2 + n * 0.1));
    _bL.set(SL(1, 0, k), SL(-0.4, 1, k), 0);
    poseDigit(d, d.b, _v2, _bL, dt);
  });
  // thumb: resting, it clamps ring + pinky against the palm; in the air it pinches the deck edge (grab)
  const th = DIG[0], e0 = EXTRA[0]; e0.w = grab;
  _v2.set(0.0, -0.2, -0.1);
  if (grab > 0.001) { _v3.set(-0.17, 0.08 + L, 0.1); toH(_v3); _v2.lerp(_v3, SM(grab)); }
  _bL.set(0, -1, 0.35); if (grab > 0.001) { _v1.set(-1, 0, 0.2); dirH(_v1); _bL.lerp(_v1, SM(grab)); }
  poseDigit(th, th.b, _v2, _bL, dt);
  boardPivot.position.set(0, L, 0);
  boardPivot.rotation.set(0, 0, 0);
  // trick rotations: roll about the nose axis (z), yaw about board up, pitch about the lateral axis
  boardPivot.rotateY(P.yaw || 0); boardPivot.rotateX(P.pitch || 0); boardPivot.rotateZ(P.roll || 0);
  if (P.roll || P.pitch) boardPivot.position.y = L + 0.06 * (Math.abs(Math.sin((P.roll || 0) / 2)) + Math.abs(Math.sin((P.pitch || 0) / 2)));
}
// blob shadow
const TRAIL_N = 24, trailGeo = new T3.BufferGeometry(), trailPts = [];
trailGeo.setAttribute('position', new T3.Float32BufferAttribute(new Float32Array(TRAIL_N * 2 * 3), 3)); trailGeo.setAttribute('color', new T3.Float32BufferAttribute(new Float32Array(TRAIL_N * 2 * 3), 3));
{ const idx = []; for (let i = 0; i < TRAIL_N - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } trailGeo.setIndex(idx); }
const trail = new T3.Mesh(trailGeo, new T3.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false, side: T3.DoubleSide, blending: T3.AdditiveBlending })); trail.frustumCulled = false; trail.userData.always = true; scene.add(trail);
function updateTrail(dt) {
  const spd = pl.st === 'air' ? Math.hypot(pl.vx, pl.vz) : pl.st === 'track' && pl.tk ? pl.tk.v : pl.st === 'grind' ? Math.abs(pl.rv) : Math.abs(pl.v || 0), on = spd > 9 && pl.st !== 'bail' && (mode === 'play');
  const [fx, fz] = fdir(pl.fa); trailPts.unshift([pl.x - fx * 0.35 + pl.up.x * 0.05, pl.y + 0.06 + pl.up.y * 0.0, pl.z - fz * 0.35, pl.up.x, pl.up.y, pl.up.z, on ? clamp((spd - 9) / 10, 0, 1) : 0]); if (trailPts.length > TRAIL_N) trailPts.length = TRAIL_N;
  const P = trailGeo.attributes.position, C = trailGeo.attributes.color; let any = false;
  for (let i = 0; i < TRAIL_N; i++) { const p = trailPts[Math.min(i, trailPts.length - 1)], q = trailPts[Math.min(i + 1, trailPts.length - 1)]; let sx = q[2] - p[2], sz = p[0] - q[0]; const l = Math.hypot(sx, sz) || 1; sx /= l; sz /= l; const w = 0.18 * (1 - i / TRAIL_N), k = p[6] * (1 - i / TRAIL_N); if (k > 0) any = true;
    P.setXYZ(i * 2, p[0] + sx * w, p[1], p[2] + sz * w); P.setXYZ(i * 2 + 1, p[0] - sx * w, p[1], p[2] - sz * w); const cr = 0.55 * k, cg = 0.95 * k, cb = 1.0 * k; C.setXYZ(i * 2, cr, cg, cb); C.setXYZ(i * 2 + 1, cr, cg, cb); }
  P.needsUpdate = C.needsUpdate = true; trail.visible = any;
}
const shadow = new T3.Mesh(new T3.CircleGeometry(0.42, 20), new T3.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false }));
shadow.rotation.x = -Math.PI / 2; shadow.userData.always = true; scene.add(shadow);
// bandaids
const bandaidMat = toon(0xf2c79b);
function addBandaid() {
  const f = Math.random() < 0.5 ? fingerF : fingerB, seg = f.seg[Math.floor(Math.random() * 2)];
  const b = mesh(new T3.BoxGeometry(0.15, 0.06, 0.03), bandaidMat, 0.006, seg); b.position.set(0, rand(0.1, 0.22), 0.065); b.rotation.z = rand(-0.6, 0.6);
}
// sparks / dust (points)
const PN = 160, ppos = new Float32Array(PN * 3), pvel = new Float32Array(PN * 3), plife = new Float32Array(PN);
const pgeo = new T3.BufferGeometry(); pgeo.setAttribute('position', new T3.BufferAttribute(ppos, 3));
const pts = new T3.Points(pgeo, new T3.PointsMaterial({ color: 0xffe066, size: 0.12 })); pts.userData.always = true; pts.frustumCulled = false; scene.add(pts);
let pi = 0;
function spark(x, y, z, n, spread, up) { for (let k = 0; k < n; k++) { const i = (pi++) % PN; ppos[i * 3] = x; ppos[i * 3 + 1] = y; ppos[i * 3 + 2] = z; pvel[i * 3] = rand(-spread, spread); pvel[i * 3 + 1] = rand(0.5, up); pvel[i * 3 + 2] = rand(-spread, spread); plife[i] = rand(0.2, 0.5); } }
function stepParts(dt) {
  for (let i = 0; i < PN; i++) { if (plife[i] <= 0) { ppos[i * 3 + 1] = -99; continue; } plife[i] -= dt; pvel[i * 3 + 1] -= 9 * dt; ppos[i * 3] += pvel[i * 3] * dt; ppos[i * 3 + 1] += pvel[i * 3 + 1] * dt; ppos[i * 3 + 2] += pvel[i * 3 + 2] * dt; }
  pgeo.attributes.position.needsUpdate = true;
}

/* ================= state ================= */
let S, pl, mode = 'title', clock = 0, slow = 0, shake = 0, hitstop = 0, tscale = 1, focusEnd = -99;
let best = 0; try { best = +localStorage.getItem('ku3_best') || 0; } catch (e) {}
function newRun() {
  if (typeof S !== 'undefined' && S && S.stats) statsSave();
  if (crownMesh) crownMesh.visible = false; if (LEVELS[activeLevel].reset) LEVELS[activeLevel].reset();
  const LV = LEVELS[activeLevel];
  S = { score: 0, time: gameMode === 'timed' ? RUN_TIME : 0, combo: null, popups: [], banners: [], letters: (LV.letters || []).map(l => ({ c: l[0], got: false })), found: {}, stats: null, tutor: LV.tutorial ? { step: 0, obj: null, cardObj: null, c: {}, types: new Set(), seen: {}, fails: 0, freeze: null } : null, goals: (activeLevel === 0 ? GOALS0 : LV.tutorial ? [['tut', 'Finish the tutorial']] : LV.goals || goalsV2(LV)).map(([id, text]) => ({ id, text, done: false })),
    longest: 0, bestCombo: 0, bails: 0, timeUp: false, ended: false, endT: 0, railT: 0, soapCd: 0, shows: 0, jumps: 0, focuses: 0 };
  const spawn=LEVELS[activeLevel].start;
  pl = { st: 'ground', x: spawn.x, z: spawn.z, y: Hgt(spawn.x, spawn.z), fa: spawn.fa, v: 0, vl: 0, vx: 0, vy: 0, vz: 0, vyT: 0,
    crouch: 0, charge: 0, pushT: -1, carve: null, airT: 0, vert: 0, vertN: null, spin: 0, spinQ: 0, spinTot: 0,
    air: null, rail: null, rt: 0, rv: 0, grindE: null, wallRide: null, bailT: 0, bail: null, launchShape: null, up: new T3.Vector3(0, 1, 0), lastBeat: -9, kickCd: 0, flow: 0, lastKick: -9, focus: null, showFocus: null, hand: null, turn180: null, tk: null, invuln: 0, hurt: 0, fatigue: 0, railCd: 0, gb: null, hurtNext: false, vertN: null, vertLip: null };
  buildLetters(); applyLevelVisibility(); clock = 0; tscale = 1; focusEnd = -99;
  camS.x = pl.x - 5; camS.z = pl.z; camS.a = pl.fa; camS.y = pl.y + 2;
}

/* ================= audio (synth funk, same engine as v0.1) ================= */
const AU = { ctx: null, on: false };
const BPM = 116, BEAT = 60 / BPM, STEP = BEAT / 4;
function audioInit() {
  if (AU.ctx) { if (AU.ctx.state !== 'running') AU.ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  const a = new AC(); AU.ctx = a;
  AU.comp = a.createDynamicsCompressor(); AU.comp.threshold.value = -14; AU.comp.ratio.value = 4; AU.comp.connect(a.destination);
  AU.master = a.createGain(); AU.master.gain.value = 0.85; AU.master.connect(AU.comp);
  AU.mfilt = a.createBiquadFilter(); AU.mfilt.type = 'lowpass'; AU.mfilt.frequency.value = 9000;
  AU.music = a.createGain(); AU.music.gain.value = 0.5; AU.music.connect(AU.mfilt); AU.mfilt.connect(AU.master);
  AU.sfx = a.createGain(); AU.sfx.gain.value = 0.9; AU.sfx.connect(AU.master);
  const nb = a.createBuffer(1, a.sampleRate * 2, a.sampleRate), d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; AU.noise = nb;
  const loop = (type, f, q) => { const s = a.createBufferSource(); s.buffer = nb; s.loop = true; const fl = a.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = a.createGain(); g.gain.value = 0; s.connect(fl); fl.connect(g); g.connect(AU.sfx); s.start(); return { fl, g }; };
  AU.roll = loop('lowpass', 400, 1); AU.grind = loop('bandpass', 2600, 6);
  AU.t0 = a.currentTime + 0.1; AU.next = AU.t0; AU.step = 0; setInterval(schedule, 25); AU.on = true;
}
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
function env(g, t, at, pk, dc) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(pk, t + at); g.gain.exponentialRampToValueAtTime(0.0001, t + at + dc); }
function osc(type, f, t, dur, pk, dest, f2) { const a = AU.ctx, o = a.createOscillator(), g = a.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur); env(g, t, 0.004, pk, dur); o.connect(g); g.connect(dest || AU.sfx); o.start(t); o.stop(t + dur + 0.05); }
function nz(t, dur, pk, type, f, q, dest, f2) { const a = AU.ctx, s = a.createBufferSource(); s.buffer = AU.noise; const fl = a.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, t); fl.Q.value = q || 1; if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur); const g = a.createGain(); env(g, t, 0.003, pk, dur); s.connect(fl); fl.connect(g); g.connect(dest || AU.sfx); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05); }
const PROG = [[50, [62, 65, 69, 72, 76]], [43, [59, 64, 65, 69, 71]], [48, [64, 67, 71, 74, 76]], [45, [61, 67, 72, 76, 79]]];
const BASSPAT = [0, -1, -1, 12, -1, -1, 0, -1, 7, -1, 10, 12, -1, -1, 0, 3], LEAD = [74, 77, 79, 81, 84, 81, 79, 77];
function schedule() {
  const a = AU.ctx; if (!a || a.state !== 'running') return;
  if (AU.next < a.currentTime) { const n = Math.ceil((a.currentTime + 0.03 - AU.t0) / STEP); AU.step = n; AU.next = AU.t0 + n * STEP; }
  while (AU.next < a.currentTime + 0.15) {
    const t = AU.next, st = AU.step, s16 = st % 16, bar = Math.floor(st / 16) % 4, tt = t + ((s16 % 2) ? STEP * 0.12 : 0), I = musicI(), M = AU.music;
    if (s16 === 0 || s16 === 7 || s16 === 10 || (s16 === 8 && bar % 2)) osc('sine', 160, t, 0.28, 0.9, M, 42);
    if (s16 === 4 || s16 === 12) { nz(t, 0.16, 0.5, 'bandpass', 1900, 0.8, M); osc('triangle', 210, t, 0.09, 0.25, M, 120); }
    if (s16 % 2 === 0 || I > 0.3) nz(tt, s16 === 6 || s16 === 14 ? 0.16 : 0.035, s16 % 4 === 2 ? 0.2 : 0.11, 'highpass', 7500, 1, M);
    const [root, chord] = PROG[bar], bn = BASSPAT[s16];
    if (bn >= 0) { const o = a.createOscillator(), fl = a.createBiquadFilter(), g = a.createGain(); o.type = 'sawtooth'; o.frequency.value = mtof(root - 12 + bn); fl.type = 'lowpass'; fl.Q.value = 6; fl.frequency.setValueAtTime(900 + I * 900, tt); fl.frequency.exponentialRampToValueAtTime(140, tt + 0.18); env(g, tt, 0.005, 0.38, 0.2); o.connect(fl); fl.connect(g); g.connect(M); o.start(tt); o.stop(tt + 0.3); }
    if (s16 === 2 || s16 === 6 || s16 === 11 || (s16 === 14 && bar % 2)) { const fl = a.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.setValueAtTime(2600 + I * 2400, tt); fl.frequency.exponentialRampToValueAtTime(500, tt + 0.2); const g = a.createGain(); env(g, tt, 0.006, 0.07 + I * 0.07, 0.17); fl.connect(g); g.connect(M); for (const n of chord) for (const dt of [-6, 6]) { const o = a.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(n); o.detune.value = dt; o.connect(fl); o.start(tt); o.stop(tt + 0.25); } }
    if (I > 0.55 && s16 % 2 === 0) osc('square', mtof(LEAD[(s16 / 2 + bar * 3) % 8]), tt, 0.12, 0.06 * I, M);
    AU.next += STEP; AU.step++;
  }
}
function musicI() { return !S || !S.combo ? (mode === 'play' ? 0.15 : 0.05) : clamp(0.25 + comboMult() / 10, 0, 1); }
function beatPhase() { if (!AU.on) return (clock / BEAT) % 1; return (((AU.ctx.currentTime - AU.t0) / BEAT) % 1 + 1) % 1; }
function beatDist() { if (!AU.on) return 9; const p = beatPhase(); return Math.min(p, 1 - p) * BEAT; }
const SFX = {
  pop() { if (!AU.on) return; const t = AU.ctx.currentTime; nz(t, 0.05, 0.6, 'highpass', 1800); osc('sine', 260, t, 0.08, 0.5, null, 90); },
  kick(f) { if (!AU.on) return; const t = AU.ctx.currentTime; nz(t, 0.09, 0.35, 'lowpass', 700 + (f || 0) * 120); osc('sine', 90 + (f || 0) * 14, t, 0.07, 0.25, null, 60); },
  focus() { if (!AU.on) return; const t = AU.ctx.currentTime; osc('sine', 880, t, 0.5, 0.25, null, 110); nz(t, 0.5, 0.25, 'bandpass', 3000, 2, null, 300); },
  land(k) { if (!AU.on) return; const t = AU.ctx.currentTime; osc('sine', 120, t, 0.18, 0.4 + k * 0.5, null, 50); nz(t, 0.12, 0.2 + k * 0.4, 'lowpass', 900); },
  hiss() { if (!AU.on) return; const t = AU.ctx.currentTime; nz(t, 0.4, 0.35, 'highpass', 3500); },
  whoosh(hi) { if (!AU.on) return; const t = AU.ctx.currentTime; nz(t, 0.22, 0.32, 'bandpass', hi ? 600 : 400, 2, null, hi ? 3200 : 1800); },
  tick(n) { if (!AU.on) return; const t = AU.ctx.currentTime; osc('square', mtof(84 + (n || 0) * 2), t, 0.06, 0.12); },
  chime(n) { if (!AU.on) return; const t = AU.ctx.currentTime, ns = [74, 77, 81, 84, 86, 89]; for (let i = 0; i < Math.min(n, 6); i++) osc('triangle', mtof(ns[i]), t + i * 0.06, 0.3, 0.22); },
  bail() { if (!AU.on) return; const t = AU.ctx.currentTime; osc('sawtooth', 300, t, 0.5, 0.25, null, 60); nz(t, 0.3, 0.6, 'lowpass', 600); AU.mfilt.frequency.cancelScheduledValues(t); AU.mfilt.frequency.setValueAtTime(9000, t); AU.mfilt.frequency.exponentialRampToValueAtTime(250, t + 0.25); AU.mfilt.frequency.exponentialRampToValueAtTime(9000, t + 1.3); },
  bonk() { if (!AU.on) return; const t = AU.ctx.currentTime; osc('sine', 330, t, 0.12, 0.5, null, 200); },
  collect() { if (!AU.on) return; const t = AU.ctx.currentTime; [81, 86, 93].forEach((n, i) => osc('square', mtof(n), t + i * 0.05, 0.12, 0.12)); },
  show() { if (!AU.on) return; const t = AU.ctx.currentTime; osc('sawtooth', 200, t, 0.5, 0.2, null, 1600); nz(t, 0.5, 0.2, 'bandpass', 500, 3, null, 5000); },
  beat() { if (!AU.on) return; const t = AU.ctx.currentTime; osc('triangle', mtof(93), t, 0.1, 0.18); osc('triangle', mtof(98), t + 0.05, 0.15, 0.18); },
  click() { if (!AU.on) return; osc('square', 900, AU.ctx.currentTime, 0.03, 0.12); },
};

/* ================= combo ================= */
function comboStart() { if (!S.combo) S.combo = { entries: [], bonus: 0, groundT: 0, names: {} }; return S.combo; }
function addTrick(name, pts, opts) {
  { const s0 = st(); if (s0) { const e = s0.tricks[name] || (s0.tricks[name] = [0, 0]); e[0]++; e[1] += pts; } }
  const c = comboStart(), n = c.names[name] || 0; c.names[name] = n + 1;
  const e = Object.assign({ name, base: pts, rate: 0, t: 0, decay: [1, 0.75, 0.5, 0.25][Math.min(n, 3)] }, opts || {});
  c.entries.push(e); c.groundT = 0;
  if (c.entries.length === 5) celebrate('thumbs', 1); else if (c.entries.length === 8) celebrate('horns', 2);
  return e;
}
const entryPts = e => (e.base + e.rate * e.t) * e.decay;
const comboBase = () => S.combo ? S.combo.entries.reduce((a, e) => a + entryPts(e), 0) : 0;
const comboMult = () => S.combo ? S.combo.entries.length + S.combo.bonus : 0;
function bankCombo() {
  const c = S.combo; if (!c) return; S.combo = null; if (!c.entries.length) return;
  const mult = c.entries.length + c.bonus, p = Math.round(c.entries.reduce((a, e) => a + entryPts(e), 0) * mult);
  S.score += p; S.longest = Math.max(S.longest, c.entries.length); S.bestCombo = Math.max(S.bestCombo, p);
  popupHUD('+' + fmt(p), p > 20000 ? 'UNREAL!' : p > 8000 ? 'SICK!' : p > 3000 ? 'NASTY!' : p > 800 ? 'NICE!' : '');
  SFX.chime(Math.min(6, 1 + Math.floor(mult / 2)));
  if (c.entries.length >= 6) goal('c6');
  if (S.score >= 10000) goal('s1'); if (S.score >= 30000) goal('s2'); if (S.score >= 75000) goal('s3');
}
function loseCombo(why) { const lost = S.combo ? Math.round(comboBase() * comboMult()) : 0; S.combo = null; popupHUD(lost ? '-' + fmt(lost) : 'BAILED', why, true); }
function goal(id) { const g = S.goals.find(g => g.id === id); if (!g || g.done) return; g.done = true; banner('GOAL!', g.text, '#7CFF6B'); SFX.chime(6); S.score += 2500; }
function banner(big, small, col) { S.banners.push({ big, small, col, t: 0 }); }
function popupHUD(big, small, bad) { S.popups.push({ big, small, t: 0, bad: !!bad }); }
function flash(text, col) { S.popups = S.popups.filter(p => !p.flash); S.popups.push({ big: text, t: 0, flash: true, col: col || '#3df5ff' }); }

/* ================= input ================= */
const input = { btn: null, gestures: new Map(), kb: {}, steer: null };
const SETTINGS_KEY = 'ku_settings_v1';
function readSettings() {
  const defaults = { gyroEnabled: false, gyroSensitivity: 1, gyroInvert: false, kickDead: 18, swipeMode: 'mixed', turnBtn: false, camDist: 'close', camAngle: 'behind', camSide: 'back', stripMode: 'anchor', kickBtn: false, stuntSlow: false };
  try { return Object.assign(defaults, JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}')); }
  catch (e) { return defaults; }
}
const settings = readSettings();
settings.gyroSensitivity = clamp(Math.round(Number(settings.gyroSensitivity) || 0), 0, 2);
settings.gyroInvert = !!settings.gyroInvert;
settings.gyroEnabled = !!settings.gyroEnabled;
const DEAD_ZONES = [0, 8, 18, 28, 40];
if (!DEAD_ZONES.includes(settings.kickDead)) settings.kickDead = 18;
if (settings.swipeMode !== 'split') settings.swipeMode = 'mixed';
settings.turnBtn = !!settings.turnBtn;
if (settings.camDist === 'high') { settings.camDist = 'far'; settings.camAngle = 'high'; }
const CAM_DIST = { close: { D: 1.7, k: 1, name: 'CLOSE' }, mid: { D: 2.7, k: 1.2, name: 'MEDIUM' }, far: { D: 3.9, k: 1.4, name: 'FAR' } }, CAM_DISTS = ['close', 'mid', 'far'];
const CAM_ANGLE = { behind: { e: 0.55, look: 0.42, name: 'BEHIND' }, medhigh: { e: 0.85, look: 0.28, name: 'MEDIUM HIGH' }, high: { e: 1.15, look: 0.1, name: 'HIGH ANGLE' } }, CAM_ANGLES = ['behind', 'medhigh', 'high'];
const CAM_PRESETS = CAM_DIST;
for (const [k, ok] of [['camAngle', CAM_ANGLE], ['camDist', CAM_DIST]]) if (!ok[settings[k]]) settings[k] = Object.keys(ok)[0];
if (settings.stripMode !== 'flip') settings.stripMode = 'anchor'; settings.kickBtn = !!settings.kickBtn; settings.stuntSlow = !!settings.stuntSlow;
const CAM_SIDES = { back: 'BACK OF HAND', palm: 'PALM SIDE', auto: 'AUTO (OUTSIDE OF TURN)' };
if (!CAM_SIDES[settings.camSide]) settings.camSide = 'back';
function saveSettings() {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (e) {}
}
const SENSITIVITY = [0.7, 1.2, 1.8];
const SENSITIVITY_NAMES = ['LOW', 'NORMAL', 'HIGH'];
const gyro = {
  enabled: false, ready: false, tilt: 0, raw: 0, neutral: 0,
  supported: ('DeviceOrientationEvent' in window) || ('DeviceMotionEvent' in window),
  source: 'NONE', status: 'OFF', eventCount: 0, lastEventAt: 0,
  lastOrientationAt: 0, listenersAttached: false
};
function gyroAccept(raw, source) {
  if (!Number.isFinite(raw)) return;
  gyro.raw = raw;
  gyro.tilt = gyro.ready ? lerp(gyro.tilt, raw, 0.28) : raw;
  gyro.eventCount++; gyro.lastEventAt = performance.now(); gyro.source = source;
  if (!gyro.ready) { gyro.neutral = gyro.tilt; gyro.ready = true; }
  gyro.status = 'RECEIVING';
}
function onDeviceOrientation(e) {
  const angle = (screen.orientation && Number.isFinite(screen.orientation.angle))
    ? screen.orientation.angle : (Number(window.orientation) || 0);
  const landscape = window.innerWidth > window.innerHeight;
  // In forced-landscape Android activities screen.orientation.angle can report 0;
  // use beta whenever the viewport is landscape instead of trusting that value.
  let raw = landscape ? e.beta : e.gamma;
  if (typeof raw !== 'number' || !Number.isFinite(raw)) raw = landscape ? e.gamma : e.beta;
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return;
  const rotation = ((angle % 360) + 360) % 360;
  if (rotation === 180 || rotation === 270) raw *= -1;
  gyro.lastOrientationAt = performance.now();
  gyroAccept(raw, 'ORIENTATION');
}
function onDeviceMotion(e) {
  const now = performance.now();
  if (gyro.lastOrientationAt && now - gyro.lastOrientationAt < 1200) return;
  const a = e.accelerationIncludingGravity;
  if (!a || !Number.isFinite(a.x) || !Number.isFinite(a.z)) return;
  const angle = (screen.orientation && Number.isFinite(screen.orientation.angle))
    ? screen.orientation.angle : (Number(window.orientation) || 0);
  let raw = Math.atan2(a.x, Math.sqrt(a.y * a.y + a.z * a.z)) * 180 / Math.PI;
  const rotation = ((angle % 360) + 360) % 360;
  if (rotation === 180 || rotation === 270) raw *= -1;
  gyroAccept(raw, 'MOTION');
}
function attachGyroListeners() {
  if (gyro.listenersAttached) return;
  window.addEventListener('deviceorientation', onDeviceOrientation, true);
  window.addEventListener('deviceorientationabsolute', onDeviceOrientation, true);
  window.addEventListener('devicemotion', onDeviceMotion, true);
  gyro.listenersAttached = true;
  gyro.status = 'WAITING FOR SENSOR';
}
function detachGyroListeners() {
  window.removeEventListener('deviceorientation', onDeviceOrientation, true);
  window.removeEventListener('deviceorientationabsolute', onDeviceOrientation, true);
  window.removeEventListener('devicemotion', onDeviceMotion, true);
  gyro.listenersAttached = false;
}
function setGyroEnabled(enabled) {
  if (!enabled) {
    gyro.enabled = false; gyro.ready = false; gyro.status = 'OFF';
    settings.gyroEnabled = false; saveSettings(); detachGyroListeners();
    return;
  }
  if (!gyro.supported) { gyro.enabled = false; gyro.status = 'NO SENSOR API'; return; }
  const activate = () => {
    gyro.enabled = true; gyro.ready = false; gyro.eventCount = 0;
    gyro.lastEventAt = 0; gyro.lastOrientationAt = 0; gyro.source = 'WAITING';
    settings.gyroEnabled = true; saveSettings(); attachGyroListeners();
  };
  const D = window.DeviceOrientationEvent;
  if (D && typeof D.requestPermission === 'function') {
    D.requestPermission().then(state => {
      if (state === 'granted') activate();
      else { gyro.enabled = false; gyro.status = 'PERMISSION DENIED'; settings.gyroEnabled = false; saveSettings(); }
    }).catch(() => { gyro.enabled = false; gyro.status = 'PERMISSION ERROR'; settings.gyroEnabled = false; saveSettings(); });
  } else activate();
}
function calibrateGyro() {
  if (gyro.enabled && gyro.eventCount > 0) {
    gyro.neutral = gyro.tilt; gyro.ready = true; gyro.status = 'CALIBRATED';
  } else gyro.status = 'NO SENSOR DATA — TILT PHONE / CHECK PERMISSION';
}
function gyroStatusLines() {
  if (!gyro.enabled) return ['GYRO OFF · TOUCH CONTROLS ACTIVE', gyro.status];
  if (!gyro.eventCount) return ['WAITING FOR PHONE SENSOR DATA', gyro.status];
  const age = performance.now() - gyro.lastEventAt;
  if (age > 2500) return ['SENSOR DATA STOPPED', 'CHECK DEVICE SENSOR PERMISSION'];
  return ['SENSOR ' + gyro.source + ' · TILT ' + gyro.tilt.toFixed(1) + '°',
    'NEUTRAL ' + gyro.neutral.toFixed(1) + '° · ' + gyro.status];
}
if (settings.gyroEnabled) {
  if (window.DeviceOrientationEvent && typeof window.DeviceOrientationEvent.requestPermission === 'function') {
    gyro.status = 'TAP GYRO ON TO GRANT PERMISSION';
  } else setGyroEnabled(true);
}
function btnGeom() { return { x: W - 72 * UI, y: H - 78 * UI, r: 44 * UI }; }
function inBtn(x, y) { const b = btnGeom(); return Math.hypot(x - b.x, y - b.y) < b.r * 1.2; }
function turnGeom() { return { x: W - 168 * UI, y: H - 62 * UI, r: 30 * UI }; }
function kickGeom() { return { x: W - 72 * UI, y: H - 192 * UI, r: 42 * UI }; }
function inKick(x, y) { const b = kickGeom(); return settings.kickBtn && Math.hypot(x - b.x, y - b.y) < b.r * 1.2; }
function stripGeom() { return { x: 12 * UI, y: H - 116 * UI, w: W - 240 * UI, h: 104 * UI }; }
function stripOn() { return settings.swipeMode === 'split' && (pl.st === 'ground' || pl.st === 'track'); }
function inStrip(x, y) { const g = stripGeom(); return stripOn() && x >= g.x - 20 * UI && x <= g.x + g.w + 20 * UI && y >= g.y - 14 * UI; }
function inTurn(x, y) { const b = turnGeom(); return settings.turnBtn && Math.hypot(x - b.x, y - b.y) < b.r * 1.25; }
function doTurn180() { if (pl.st === 'ground' && !pl.turn180) { pl.turn180 = { from: pl.fa, t: 0, dur: 0.48 }; pl.carve = null; flash('180', '#3df5ff'); if (S.tutor) S.tutor.c.turn = (S.tutor.c.turn || 0) + 1; } }
function inPause(x, y) { return x > W - 70 * UI && y < 64 * UI; }
function pDown(id, x, y) {
  audioInit();
  if (mode !== 'play') { uiTap(x, y); return; }
  if (inPause(x, y)) { pauseGame(); return; }
  // Outside the pause hit target, a tap during special-trick focus resumes normal speed.
  if (pl.showFocus) { endShowFocus(); return; }
  const g = { id, x0: x, y0: y, x, y, t0: performance.now() / 1000, path: [[x, y]], done: false };
  if (showTrickHard()) { const t = trickHardGeom(); if (x >= t.x && x <= t.x + t.w && y >= t.y && y <= t.y + t.h) { settings.stuntSlow = true; saveSettings(); banner('STUNT SLOW-MO ON', 'Time slows once you start a trick', '#3df5ff'); return; } }
  if (pl.st === 'air' && pl.wallRide && inBtn(x, y) && !input.btn) { input.btn = { id, t0: clock }; return; }
  if (pl.st === 'air' && clock - (pl.lipT || -9) < 0.15 && inBtn(x, y)) { pl.lipT = -9; pl.vy = Math.max(pl.vy, pl.vy * 0.5 + popV(1)); lipPopFx(); if (clock - focusEnd > 1.2) startFocus(pl.vy); if (pl.air) pl.air.tier = 2, pl.air.tiny = false; return; }
  if (S.tutor && S.tutor.freeze === 'pick' && !(pl.st === 'air' && pl.air)) S.tutor.freeze = null;
  curTapId = id;
  if (pl.st === 'air' && airTap(x, y)) { curTapId = null; g.done = true; input.gestures.set(id, g); return; }
  curTapId = null;
  if ((pl.st === 'ground' || pl.st === 'track') && inKick(x, y)) { doKick(0, 0, 0.7); S.seenKick = true; return; }
  if (inStrip(x, y) && !input.steer) { input.steer = { id, x0: x, peak: x, dir: 0, val: 0, max: 0 }; return; }
  // The bottom-right jump pad is a ground control only. In the air, both thumbs
  // remain free to tap prompts or swipe for tricks, including over this area.
  if (pl.st !== 'air' && inBtn(x, y) && !input.btn) { input.btn = { id, t0: clock }; return; }
  if (pl.st === 'ground' && inTurn(x, y)) { doTurn180(); return; }
  input.gestures.set(id, g);
  if (pl.air && pl.air.sp) spFeedPoint(x, y, id);
  if (pl.st === 'grind' && gbFeed(x, y)) g.done = true;
}
function pMove(id, x, y) {
  if (input.steer && input.steer.id === id) { // steer strip: further from the anchor = sharper, hold = keep turning
    const st = input.steer, span = stripGeom().w * 0.36;
    if (settings.stripMode === 'flip') { if (st.dir >= 0) { if (x > st.peak) st.peak = x; else if (x < st.peak - 12 * UI) { st.dir = -1; st.x0 = st.peak; st.peak = x; } } if (st.dir <= 0) { if (x < st.peak) st.peak = x; else if (x > st.peak + 12 * UI) { st.dir = 1; st.x0 = st.peak; st.peak = x; } } }
    st.val = clamp((x - st.x0) / span, -1, 1); st.max = Math.max(st.max, Math.abs(st.val)); st.x = x; return;
  }
  const g = input.gestures.get(id); if (!g) return;
  g.x = x; g.y = y; g.path.push([x, y]);
  if (mode !== 'play') return;
  if (pl.air && pl.air.sp) { spFeedPoint(x, y, id); g.done = true; return; }
  if (pl.st === 'grind') { if (gbFeed(x, y)) { g.done = true; return; } if (!g.done && Math.hypot(x - g.x0, y - g.y0) > 70 * UI && performance.now() / 1000 - g.t0 < 0.45) { g.done = true; hopOffRail(x - g.x0); } return; }
  if (pl.st === 'air' && !g.done) {
    const dx = x - g.x0, dy = y - g.y0;
    if (Math.abs(dx) > 38 * UI && Math.abs(dx) > Math.abs(dy) * 1.3) { g.done = true; airSwipe(dx < 0 ? 'L' : 'R'); }
  }
}
function pUp(id) {
  if (input.steer && input.steer.id === id) { if (S.tutor && input.steer.max > 0.25) S.tutor.c.carve = (S.tutor.c.carve || 0) + 1; input.steer = null; return; }
  if (input.btn && input.btn.id === id) { input.btn = null; if (mode === 'play') btnRelease(); return; }
  const g = input.gestures.get(id); input.gestures.delete(id); if (!g || mode !== 'play') return;
  if (!g.done && pl.st !== 'air' && pl.st !== 'bail') groundSwipe(g);
  else if (!g.done && pl.st === 'air' && pl.air && pl.air.tiny) pl.bufSwipe = { g, t: clock };
}
hud.addEventListener('touchstart', e => { e.preventDefault(); for (const t of e.changedTouches) pDown(t.identifier, t.clientX, t.clientY); }, { passive: false });
hud.addEventListener('touchmove', e => { e.preventDefault(); for (const t of e.changedTouches) pMove(t.identifier, t.clientX, t.clientY); }, { passive: false });
const tEnd = e => { e.preventDefault(); for (const t of e.changedTouches) pUp(t.identifier); };
hud.addEventListener('touchend', tEnd, { passive: false }); hud.addEventListener('touchcancel', tEnd, { passive: false });
let mDown = false;
hud.addEventListener('mousedown', e => { mDown = true; pDown('m', e.clientX, e.clientY); });
window.addEventListener('mousemove', e => { if (mDown) pMove('m', e.clientX, e.clientY); });
window.addEventListener('mouseup', () => { if (mDown) { mDown = false; pUp('m'); } });
// keyboard for desktop testing: W kick, Q/E kick-turn, A/D carve, Space = drop/jump, 1-4 quads, arrows = spin
window.addEventListener('keydown', e => {
  if (e.repeat) return; audioInit();
  if (mode === 'tutor') { if (e.code === 'Space' || e.code === 'Enter') mode = 'play'; return; }
  if (mode !== 'play') { if (e.code === 'Space' || e.code === 'Enter') { if (mode === 'title' && menuPage === 'home') startGame(); else if (mode === 'title') menuPage = 'home'; else uiTap(W / 2, H / 2); } return; }
  const k = e.code;
  if (k === 'Space') { if (!input.btn) input.btn = { id: 'kb', t0: clock }; }
  else if (k === 'KeyW') doKick(0, 0, 0.8);
  else if (k === 'KeyQ') doKick(-0.5, 0, 0.8);
  else if (k === 'KeyE') doKick(0.5, 0, 0.8);
  else if (k === 'KeyA') pl.carve = { rate: 1.6, t: 0.4 };
  else if (k === 'KeyD') pl.carve = { rate: -1.6, t: 0.4 };
  else if (k === 'ArrowLeft') airSwipe('L'); else if (k === 'ArrowRight') airSwipe('R');
  else if (/Digit[1-4]/.test(k)) { const i = +k.slice(5) - 1; airTap(W * (i % 2 ? 0.75 : 0.25), H * (i < 2 ? 0.25 : 0.75)); }
  else if (k === 'KeyP' || k === 'Escape') { if (mode === 'pause') resumeGame(); else pauseGame(); }
});
window.addEventListener('keyup', e => { if (e.code === 'Space' && input.btn && input.btn.id === 'kb') { input.btn = null; if (mode === 'play') btnRelease(); } });

// swipe analysis on the ground
function swipeAngle(dx, dy) { return Math.atan2(dx, -dy); } // 0 = straight up, + = right
function pointAt(path, frac) {
  let tot = 0; for (let i = 1; i < path.length; i++) tot += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
  const want = tot * frac; let acc = 0;
  for (let i = 1; i < path.length; i++) { const s = Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]); if (acc + s >= want && s > 0) { const f = (want - acc) / s; return [lerp(path[i - 1][0], path[i][0], f), lerp(path[i - 1][1], path[i][1], f)]; } acc += s; }
  return path[path.length - 1];
}
function isInvertedUSwipe(path) { if (!path || path.length < 5) return false; let apex=0,minY=path[0][1],total=0; for(let i=1;i<path.length;i++){total+=Math.hypot(path[i][0]-path[i-1][0],path[i][1]-path[i-1][1]);if(path[i][1]<minY){minY=path[i][1];apex=i;}} const a=path[0],b=path[apex],e=path[path.length-1]; return apex>=2&&apex<=path.length-3&&a[1]-minY>34*UI&&e[1]-minY>20*UI&&total>82*UI&&Math.abs(e[0]-a[0])<110*UI&&Math.hypot(b[0]-a[0],b[1]-a[1])>24*UI; }
function groundSwipe(g) {
  const dx = g.x - g.x0, dy = g.y - g.y0, len = Math.hypot(dx, dy);
  if (len < 24 * UI) return;
  if (isInvertedUSwipe(g.path) && pl.st === 'ground' && !pl.turn180) { doTurn180(); return; }
  const tot = swipeAngle(dx, dy);
  const p1 = pointAt(g.path, 0.35), p2 = pointAt(g.path, 0.65), pe = g.path[g.path.length - 1];
  const th0 = Math.hypot(p1[0] - g.x0, p1[1] - g.y0) > 4 ? swipeAngle(p1[0] - g.x0, p1[1] - g.y0) : tot;
  const th1 = Math.hypot(pe[0] - p2[0], pe[1] - p2[1]) > 4 ? swipeAngle(pe[0] - p2[0], pe[1] - p2[1]) : th0;
  const dur = Math.max(0.03, performance.now() / 1000 - g.t0), flick = clamp((len / dur) / (H * 2.2), 0.6, 1.35);
  const strength = clamp(len / (H * 0.4), 0.45, 1) * flick;
  // Right thumb owns the forward kick: flick up on the right half of the screen.
  // Dead zone: thumbs arc naturally, so a flick within settings.kickDead degrees of vertical kicks dead straight.
  const dz = settings.kickDead * Math.PI / 180, dzA = a => Math.abs(a) <= dz ? 0 : a - Math.sign(a) * dz, curl = wrapA(th1 - th0);
  if (settings.swipeMode === 'split') { // kick OR steer, never both from one swipe
    if (dy < 0 && Math.abs(dy) >= Math.abs(dx) && g.x0 > W * 0.5) doKick(0, 0, strength);
    else if (Math.abs(dx) > Math.abs(dy)) pl.carve = { rate: -sgn(dx) * 0.95 * strength, t: 0.34 };
  } else if (Math.abs(tot) < 1.35 && dy < 0 && g.x0 > W * 0.5) doKick(dzA(th0), Math.abs(curl) < dz * 1.5 ? 0 : curl, strength);
  else if (Math.abs(dx) > Math.abs(dy)) pl.carve = { rate: -sgn(dx) * 0.95 * strength, t: 0.34 }; // sideways swipe = lean/carve, no kick
}
function doKick(th0, curl, strength) {
  if (pl.kickCd <= 0 && pl.st === 'track') { pl.tk.v = Math.min(pl.tk.v + KICK * (0.7 + 0.6 * strength), pl.tk.k.speed * 1.8); pl.kickCd = 0.07; pl.pushT = 0; SFX.kick(2); return; }
  if (pl.kickCd <= 0 && pl.st === 'air' && pl.wallRide) { const wr = pl.wallRide, b = KICK * (0.8 + 0.6 * strength); if (wr.axis === 'x') pl.vz += sgn(pl.vz || 1) * b; else pl.vx += sgn(pl.vx || 1) * b; pl.vy = Math.max(pl.vy, 0.6); pl.kickCd = 0.07; SFX.kick(3); flash('WALL PUSH', '#7cff6b'); return; }
  if (pl.st !== 'ground' || pl.kickCd > 0) return;
  if (S.tutor) S.tutor.c.kick = (S.tutor.c.kick || 0) + 1;
  { const s0 = st(); if (s0) { s0.kicks[0]++; s0.kicks[1] += strength || 0; } }
  // rapid kicks build flow: each one adds more, and the speed cap climbs with it
  pl.flow = (clock - pl.lastKick < FLOW_GAP) ? Math.min(pl.flow + 1, FLOW_MAX) : 0; pl.lastKick = clock;
  const harsh = clamp(th0, -1.2, 1.2);
  pl.fa -= harsh * 0.9;
  pl.v *= 1 - 0.28 * Math.abs(harsh) / 1.2;
  if (Math.abs(curl) > 0.15) pl.carve = { rate: -clamp(curl, -1.6, 1.6) * 1.1 / 0.55, t: 0.55 };
  const cap = KICK_MAX_SPD + pl.flow * 1.9, sp = Math.abs(pl.v);
  const k = KICK * (0.6 + 0.6 * strength) * (1 + 0.2 * pl.flow) * Math.cos(harsh) * clamp(1 - sp / cap, 0.1, 1);
  pl.v += sgn(pl.v || 1) * k;
  pl.pushT = 0; pl.kickCd = 0.07; SFX.kick(pl.flow);
  if (pl.flow === 3) flash('FLOW', '#7cff6b'); else if (pl.flow === FLOW_MAX) flash('FULL FLOW', '#ffd23f');
  if (!S.seenKick) S.seenKick = 1;
}
// signed distance (s) from the beat cue: negative = early. The cue sits a little late to cover audio latency.
const CUE_OFF = 0.04;
function beatOff() { const ph = beatPhase(), d = (ph < 0.5 ? ph : ph - 1) * BEAT; return d - CUE_OFF; }
function perfectRelease(held) { return held >= CHARGE_T && held <= CHARGE_T + FOCUS_PERF && clock - focusEnd > FOCUS_CD; }
function focusAudio(on) {
  if (AU.on) { const t = AU.ctx.currentTime; AU.mfilt.frequency.cancelScheduledValues(t); AU.mfilt.frequency.setTargetAtTime(on ? 650 : 9000, t, on ? 0.08 : 0.12); }
}
function startFocus(vy) {
  const airEst = Math.max(0.4, 2 * vy / G);
  pl.focus = { scale: clamp(airEst / FOCUS_REAL, 0.17, 0.45) }; S.focuses++;
  flash('FOCUS', '#ffd23f'); SFX.focus(); shake = 0.1; focusAudio(true);
}
// Showcase tricks enter persistent, player-dismissed bullet time while their
// authored animation plays. The resume tap is consumed by pDown above.
function startShowFocus() {
  if (pl.showFocus) return;
  pl.showFocus = { scale: 0.22 }; S.focuses++;
  flash('SPECIAL FOCUS · TAP TO RESUME', '#ffd23f'); SFX.focus(); shake = 0.1; focusAudio(true);
}
function endShowFocus() {
  if (!pl.showFocus) return;
  pl.showFocus = null; pl.focus = null; focusEnd = clock;
  focusAudio(false);
}
function endFocus() {
  if (!pl.focus) return; pl.focus = null; focusEnd = clock;
  if (!pl.showFocus) focusAudio(false);
}
function btnRelease() {
  let held = clock - (pl.btnT0 || clock), ch = clamp(held / CHARGE_T, 0, 1), perfect = perfectRelease(held);
  { const s0 = st(); if (s0 && ch >= 0.85 && s0.focus.length < 400) s0.focus.push([+(held - CHARGE_T).toFixed(3), perfect ? 1 : 0]); }
  const lipOk = clock - focusEnd > 1.2;
  if (pl.st === 'ground') { if (held < 0.32 && lipWindow()) { lipPopFx(); jump(1, lipOk); } else jump(ch, perfect); }
  else if (pl.st === 'track') { const k = pl.tk.k, f = trackFrame(k, pl.tk.s, TF), v = pl.tk.v, p = popV(ch) * 0.85; pl.tk = null; pl.trackE = null; pl.trackCd = 0.4; if (Math.abs(f.t.y) < 0.95) pl.fa = Math.atan2(f.t.x, f.t.z); pl.st = 'ground'; takeoff(f.t.x * v + f.u.x * p, f.t.y * v + f.u.y * p, f.t.z * v + f.u.z * p, null); SFX.pop(); if (perfect) startFocus(p); }
  else if (pl.st === 'air' && pl.wallRide) { const wr = pl.wallRide, p = popV(ch); if (wr.axis === 'x') pl.vx = wr.normal * 4.4; else pl.vz = wr.normal * 4.4; pl.vy = Math.max(pl.vy, p * 0.85 + 2); pl.wallRide = null; pl.wallE = null; flash('WALL JUMP', '#7cff6b'); SFX.pop(); if (perfect) startFocus(pl.vy); }
  else if (pl.st === 'grind') { const r = pl.rail, lip = held < 0.32 && railLipWindow(); pl.gEnd = 'jump'; endGrind(); pl.st = 'ground'; if (lip) { lipPopFx(); perfect = lipOk; } const p = popV(lip ? 1 : ch) * (lip ? 1 : 0.8); takeoff(r.u[0] * pl.rv, p, r.u[2] * pl.rv, null); SFX.pop(); if (perfect) startFocus(p); }
}

/* ================= air tricks ================= */
/* ================= air tricks v3 =================
   Tap a quarter to start: Kickflip (TL), Heelflip (TR), Pop Shove-It (BL), Nose Hook (BR).
   Tap the quarter you last tapped to repeat the starting trick (double, triple...).
   The other three quarters show SPECIALS at their centre. Size + colour = difficulty (green easy / amber / red hard),
   shape = the follow-up: square none · arrow swipe along the bar · loop trace a squiggle · star mash · target tap pop-ups.
   Offers are fixed for (starting trick, jump tier, quarter) so they can be learned; arrow directions, squiggles and
   target positions are re-rolled every attempt. */
const QUADS = ['TL', 'TR', 'BL', 'BR'];
const STARTS = { TL: 'kf', TR: 'hf', BL: 'sv', BR: 'gr' }, START_IDS = ['kf', 'hf', 'sv', 'gr'];
const BASE = { kf: { name: 'Kickflip', anim: 'kf', dur: 0.36 }, hf: { name: 'Heelflip', anim: 'hf', dur: 0.36 }, sv: { name: 'Pop Shove-It', anim: 'sv', dur: 0.32 }, gr: { name: 'Nose Hook', anim: 'gr', dur: 0.4 } };
const REP_NAMES = ['', 'Double ', 'Triple ', 'Quad ', 'Mega '], REP_PTS = [100, 250, 550, 900, 1400];
const SP_TYPES = ['square', 'arrow', 'loop', 'star', 'target'];
const DIFF = [{ col: '#7cff6b', dark: '#1f7a2e', name: 'EASY', r: 60 }, { col: '#ffb020', dark: '#8a5a00', name: 'TRICKY', r: 45 }, { col: '#ff3d5a', dark: '#8a1426', name: 'HARD', r: 33 }];
const SPECIALS = {
  square: [['Body Varial', 'vkf', 300], ['Impossible', 'gr2', 500], ['Casper Flip', 'pyr', 900, 1]],
  arrow: [['Late Shove', 'sv', 350], ['Hardflip', 'vkf', 600], ['Dolphin Flip', 'wheel', 1100, 1]],
  loop: [['Bigspin', 'big', 400], ['Laser Flip', 'laser', 700], ['Hurricane', 'hurr', 1300, 1]],
  star: [['Double Grab', 'gr2', 350], ['Spin Cycle', 'big', 650], ['Tre Flip Frenzy', 'lshow', 1200, 1]],
  target: [['Nollie Pop', 'kf', 350], ['Finger Guns', 'guns', 650], ['Quickdraw', 'draw', 1200, 1]],
};
const SHOW_POSE3 = { pyr: 'point', wheel: 'thumbs', hurr: 'horns', lshow: 'peace', draw: 'gun' };
const TIER_DIFF = [[0, 0, 1, 0], [0, 1, 1, 2], [1, 2, 2, 1]]; // hop · full charge / ramp air · focus or big air
const TIER_NAMES = ['HOP', 'AIR', 'BIG AIR'];
function offerFor(start, tier, q) {
  const si = START_IDS.indexOf(start), qi = QUADS.indexOf(q), type = SP_TYPES[(si * 2 + qi + tier) % 5], diff = TIER_DIFF[tier][(qi + si) % 4];
  const [name, anim, pts, show] = SPECIALS[type][diff]; return { type, diff, name, anim, pts, show: !!show, q };
}
const nowS = () => performance.now() / 1000;
function quadOf(x, y) { return (y < H / 2 ? 'T' : 'B') + (x < W / 2 ? 'L' : 'R'); }
function quadCentre(q) { return [W * (q[1] === 'L' ? 0.25 : 0.75), H * (q[0] === 'T' ? 0.27 : 0.73)]; }
function rollDirs(A) { A.rolls = {}; for (const q of QUADS) { const inA = Math.atan2(q[0] === 'T' ? -1 : 1, q[1] === 'L' ? 1 : -1); A.rolls[q] = Math.round((inA + (Math.random() * 2 - 1) * Math.PI / 2) / (Math.PI / 4)) * Math.PI / 4; } }
let curTapId = null;
function offers(A) { return A.start ? QUADS.filter(q => q !== A.lastQ).map(q => offerFor(A.start, A.tier, q)) : []; }
function queueTrick(name, pts, anim, dur, show, pose) {
  const A = pl.air; A.queue.push({ anim, dur, award: { name, pts, show, pose } }); A.chain++; A.promptT = nowS();
  flash(name.toUpperCase(), show ? '#ffd23f' : '#3df5ff'); SFX.whoosh(!!show); SFX.tick(A.chain);
  if (show) { SFX.show(); shake = 0.3; startShowFocus(); }
}
let curTapX = null, curTapY = null;
// stunts only appear when there's enough air left to land them (tiny hops stay pure movement)
const AIR_MIN_START = 0.3, AIR_TINY = 0.65, AIR_SCORE = 0.6; // seconds of airtime: min hop is ~0.55 s
function airLeft() { const hh = Hgt(pl.x, pl.z); return (pl.vy + Math.sqrt(Math.max(0, pl.vy * pl.vy + 2 * G * (pl.y - hh)))) / G; }
function needSp(o) { return (o.show ? 0.55 : 0.42) / 1.6 + 0.1 + (o.type === 'square' ? 0 : 0.35); }
function stuntsOpen() { const A = pl.air; if (!A || pl.st !== 'air') return false; if (A.sp) return true; if (A.tiny) return false; return airLeft() > AIR_MIN_START; }
function liveOffers(A) { const al = airLeft(); return offers(A).filter(o => al > needSp(o)); }
function airTap(x, y) {
  curTapX = x; curTapY = y;
  const A = pl.air; if (!A || pl.st !== 'air') return false;
  if (A.sp) { spTap(x, y); return true; }
  if (!stuntsOpen()) return false;
  const q = quadOf(x, y);
  tutUnfreeze('pick');
  if (!A.start) { if (settings.stuntSlow) A.slowmo = true; A.start = STARTS[q]; A.lastQ = q; A.reps = 0; const b = BASE[A.start]; queueTrick(b.name, REP_PTS[0], b.anim, b.dur); rollDirs(A); return true; }
  for (const o of liveOffers(A)) { const [cx, cy] = quadCentre(o.q); if (Math.hypot(x - cx, y - cy) < DIFF[o.diff].r * UI * 1.2) { beginSpecial(o); return true; } }
  if (q === A.lastQ) { A.reps = Math.min(A.reps + 1, 4); const b = BASE[A.start]; queueTrick(REP_NAMES[A.reps] + b.name, REP_PTS[A.reps], b.anim, Math.max(0.26, b.dur - 0.03 * A.reps)); return true; }
  return false;
}
function airSwipe(dir) {
  if (pl.st !== 'air' || !pl.air || pl.air.sp) return;
  if (pl.air.tiny && !pl.wallRide) return;
  if (pl.wallRide) { const wr = pl.wallRide; if (wr.axis === 'x') pl.vx = wr.normal * 3.8; else pl.vz = wr.normal * 3.8; pl.vy = 4.6; pl.wallRide = null; pl.wallE = null; flash('WALL POP', '#3df5ff'); }
  pl.spinQ += (dir === 'L' ? 1 : -1) * Math.PI; SFX.whoosh(false);
}
// ---- specials ----
const SP_CFG = { // all follow-ups are one motion that can start on the button you pressed
  arrow: { need: [0.13, 0.17, 0.21], tol: [52, 40, 30], lim: [1.8, 1.5, 1.2] },
  loop: { n: [2, 3, 4], step: [0.24, 0.22, 0.2], turn: [35, 55, 75], hit: [0.12, 0.1, 0.085], lim: [2.0, 1.8, 1.6] },
  star: { need: [4, 7, 10], lim: [2.0, 2.2, 2.4] },
  target: { n: [3, 4, 5], life: [1.3, 1.05, 0.85], r: [64, 54, 44] },
};
function beginSpecial(o) {
  const A = pl.air, d = o.diff, ang = (A.rolls && A.rolls[o.q]) || 0, sp = { o, t0: nowS(), anch: {} };
  A.sp = sp;
  if (o.type === 'square') { finishSpecial(true); return; }
  const [bx, by] = quadCentre(o.q), px = sp.px = curTapX !== null ? curTapX : bx, py = sp.py = curTapY !== null ? curTapY : by; sp.gid = curTapId; if (curTapId !== null) sp.anch[curTapId] = [px, py];
  if (o.type === 'arrow') { const c = SP_CFG.arrow; sp.ang = ang; sp.need = c.need[d] * Math.max(W, H); sp.tol = c.tol[d] * Math.PI / 180; sp.lim = c.lim[d]; sp.prog = 0; }
  if (o.type === 'loop') { // one smooth swipe from where you pressed: gentle arc (easy) to S-curve (hard)
    const c = SP_CFG.loop; sp.lim = c.lim[d]; sp.hit = c.hit[d] * MIN; sp.idx = 1; const pts = [[px, py]]; let x = px, y = py, a = ang, sg = Math.random() < 0.5 ? 1 : -1;
    for (let k = 0; k < c.n[d]; k++) { if (k) { a += sg * c.turn[d] * Math.PI / 180; if (d > 0) sg = -sg; } const st = c.step[d] * MIN; let nx = x + Math.cos(a) * st, ny = y - Math.sin(a) * st; if (nx < W * 0.08 || nx > W * 0.92) { a = Math.PI - a; nx = x + Math.cos(a) * st; } if (ny < H * 0.1 || ny > H * 0.9) { a = -a; ny = y - Math.sin(a) * st; } x = clamp(nx, W * 0.06, W * 0.94); y = clamp(ny, H * 0.08, H * 0.92); pts.push([x, y]); }
    sp.pts = pts; }
  if (o.type === 'star') { const c = SP_CFG.star; sp.need = c.need[d]; sp.lim = c.lim[d]; sp.got = 0; }
  if (o.type === 'target') { const c = SP_CFG.target; sp.n = c.n[d]; sp.life = c.life[d]; sp.r = c.r[d] * UI; sp.got = 0; sp.lim = 99; spNextTarget(sp); }
  A.queue.push({ anim: 'windup', dur: 9, loop: true }); SFX.show(); flash(o.name.toUpperCase() + '!', DIFF[d].col);
}
function spNextTarget(sp) { sp.tx = rand(W * 0.14, W * 0.86); sp.ty = rand(H * 0.18, H * 0.82); sp.tt = nowS(); }
function finishSpecial(ok) {
  const A = pl.air, sp = A.sp; if (!sp) return; A.sp = null;
  { const s0 = st(); if (s0) { const k = sp.o.type + '_' + DIFF_NAMES[sp.o.diff], e = s0.specials[k] || (s0.specials[k] = { tries: 0, ok: 0, secsUsed: 0 }); e.tries++; if (ok) e.ok++; e.secsUsed = +(e.secsUsed + nowS() - sp.t0).toFixed(2); } }
  if (A.cur && A.cur.loop) A.cur = null; A.queue = A.queue.filter(q => !q.loop);
  const o = sp.o;
  if (ok) { if (S.tutor) S.tutor.types.add(o.type); A.lastQ = o.q; queueTrick(o.name, Math.round(o.pts * (1 + 0.15 * Math.max(0, A.chain - 1))), o.anim, o.show ? 0.55 : 0.42, o.show, SHOW_POSE3[o.anim]); }
  else { flash('MISSED · ' + o.name.toUpperCase(), '#ff9d9d'); SFX.bonk(); A.promptT = nowS(); tutFail(); }
  rollDirs(A);
}
function spFeedPoint(x, y, id) {
  const sp = pl.air && pl.air.sp; if (!sp) return;
  if (sp.o.type === 'loop') { for (let k = sp.pts.length - 1; k >= sp.idx; k--) { const p = sp.pts[k]; if (Math.hypot(x - p[0], y - p[1]) < sp.hit && (k === sp.idx || k === sp.idx + 1)) { sp.idx = k + 1; SFX.tick(sp.idx); if (sp.idx >= sp.pts.length) finishSpecial(true); break; } } }
  else if (sp.o.type === 'arrow') {
    if (!sp.anch[id]) sp.anch[id] = [x, y];
    const a = sp.anch[id], dx = x - a[0], dy = -(y - a[1]), along = dx * Math.cos(sp.ang) + dy * Math.sin(sp.ang), perp = Math.abs(-dx * Math.sin(sp.ang) + dy * Math.cos(sp.ang));
    sp.prog = Math.max(sp.prog, clamp(along / sp.need, 0, 1));
    if (along >= sp.need * 0.92 && Math.atan2(perp, along) <= sp.tol) finishSpecial(true);
  }
}
function spTap(x, y) {
  const sp = pl.air.sp; if (!sp) return;
  if (sp.o.type === 'star') { sp.got++; SFX.tick(Math.min(8, sp.got)); spark(pl.x, pl.y + 0.5, pl.z, 4, 1.5, 3); if (sp.got >= sp.need) finishSpecial(true); }
  else if (sp.o.type === 'target') { if (Math.hypot(x - sp.tx, y - sp.ty) < sp.r * 1.45) { sp.got++; SFX.tick(sp.got); spark(pl.x, pl.y + 0.5, pl.z, 5, 1.5, 3); if (sp.got >= sp.n) finishSpecial(true); else spNextTarget(sp); } }
  else spFeedPoint(x, y, 'tap' + Math.random());
}
function spUpdate() {
  const sp = pl.air && pl.air.sp; if (!sp) return;
  if (sp.o.type === 'target' && nowS() - sp.tt > sp.life) { finishSpecial(false); return; }
  if (nowS() - sp.t0 > sp.lim) finishSpecial(false);
}
function stepAirAnims(dt) {
  const A = pl.air; if (!A) return {};
  spUpdate();
  if (!A.cur && A.queue.length) { A.cur = A.queue.shift(); A.cur.t = 0; }
  let P = {};
  if (A.cur) {
    let rate = 1;
    if (!A.sp && (A.queue.length || A.cur.t < A.cur.dur)) { // squeeze queued tricks so they finish before touchdown
      const rem = Math.max(0, A.cur.dur - A.cur.t) + A.queue.reduce((a, q) => a + (q.loop ? 0 : q.dur), 0);
      const hh = Hgt(pl.x, pl.z), tl = (pl.vy + Math.sqrt(Math.max(0, pl.vy * pl.vy + 2 * G * (pl.y - hh)))) / G;
      rate = clamp(rem / Math.max(0.25, tl - 0.08), 1, 1.6);
    }
    A.cur.t += dt * rate; const c = A.cur;
    const p = c.loop ? (c.t % 0.5) / 0.5 : clamp(c.t / c.dur, 0, 1);
    P = ANIM[c.anim](p);
    if (!c.loop && c.t >= c.dur) { if (c.award) completeAward(c.award); A.cur = null; }
  }
  return P;
}
function completeAward(a) {
  addTrick(a.name, a.pts, { show: a.show }); SFX.tick(8);
  if (a.show) { S.shows++; celebrate(a.pose || 'thumbs', 3); }
}
function airBusy() { const A = pl.air; if (!A) return false; return A.sp || A.queue.length || (A.cur && A.cur.t < A.cur.dur * 0.8); }
// ---- drawing ----
function shapePath(type, x, y, r, ang) {
  ctx.beginPath();
  if (type === 'square') { rrect(x - r * 0.85, y - r * 0.85, r * 1.7, r * 1.7, r * 0.25); return; }
  if (type === 'star') { for (let i = 0; i < 16; i++) { const a = -Math.PI / 2 + i * Math.PI / 8, rr = i % 2 ? r * 0.55 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } ctx.closePath(); return; }
  if (type === 'arrow') { const pts = [[-1, -0.38], [0.15, -0.38], [0.15, -0.85], [1, 0], [0.15, 0.85], [0.15, 0.38], [-1, 0.38]], c = Math.cos(ang), s = Math.sin(ang); for (const [px, py] of pts) ctx.lineTo(x + (px * c - py * s) * r, y - (px * s + py * c) * r); ctx.closePath(); return; }
  ctx.arc(x, y, r, 0, TAU);
}
function drawSpecialButton(o, ang, pop) {
  const [x, y] = quadCentre(o.q), D = DIFF[o.diff], r = D.r * UI * pop, u = UI, pul = o.type === 'star' ? 1 + 0.12 * Math.sin(clock * 14) : 1;
  ctx.save(); ctx.shadowColor = D.col; ctx.shadowBlur = 18 * u;
  shapePath(o.type, x, y, r * pul, ang); ctx.fillStyle = D.col; ctx.fill(); ctx.shadowBlur = 0; ctx.lineWidth = 5 * u; ctx.strokeStyle = OUT; ctx.stroke(); ctx.restore();
  if (o.type === 'target') { for (const k of [0.66, 0.33]) { ctx.beginPath(); ctx.arc(x, y, r * k, 0, TAU); ctx.lineWidth = 4 * u; ctx.strokeStyle = OUT; ctx.stroke(); } }
  if (o.type === 'loop') { // squiggle + start arrow
    ctx.beginPath(); for (let i = 0; i <= 20; i++) { const t = i / 20, a = ang + Math.PI, px = x + (t - 0.5) * r * 1.2, py = y + Math.sin(t * TAU * 1.5) * r * 0.28; ctx.lineTo(px, py); } ctx.lineWidth = 4 * u; ctx.strokeStyle = OUT; ctx.stroke();
    const ax = x + Math.cos(ang) * r * 0.62, ay = y - Math.sin(ang) * r * 0.62; ctx.beginPath(); ctx.moveTo(ax + Math.cos(ang) * r * 0.32, ay - Math.sin(ang) * r * 0.32); ctx.lineTo(ax + Math.cos(ang + 2.4) * r * 0.25, ay - Math.sin(ang + 2.4) * r * 0.25); ctx.lineTo(ax + Math.cos(ang - 2.4) * r * 0.25, ay - Math.sin(ang - 2.4) * r * 0.25); ctx.closePath(); ctx.fillStyle = OUT; ctx.fill();
  }
  txt(o.name.toUpperCase(), x, y + r + 15 * u, 14 * u, '#fff', 'center');
}
function drawPrompts() {
  const A = pl.air, u = UI, age = nowS() - (A.promptT || 0), pop = age < 0.22 ? 0.6 + 0.4 * ease(age / 0.22) + 0.15 * Math.sin(Math.PI * age / 0.22) : 1;
  ctx.save();
  const sp = A.sp;
  if (!sp) {
    // big quarter overlays: all four to start; afterwards only the quarter you last tapped (= repeat)
    for (const q of QUADS) {
      if (A.start && q !== A.lastQ) continue;
      const x = q[1] === 'L' ? 0 : W / 2, y = q[0] === 'T' ? 0 : H / 2;
      ctx.fillStyle = A.start ? 'rgba(61,245,255,0.13)' : 'rgba(255,255,255,0.08)'; ctx.fillRect(x + 4, y + 4, W / 2 - 8, H / 2 - 8);
      ctx.strokeStyle = A.start ? '#3df5ffaa' : '#ffffff55'; ctx.lineWidth = 3; ctx.setLineDash([14, 10]); ctx.strokeRect(x + 6, y + 6, W / 2 - 12, H / 2 - 12); ctx.setLineDash([]);
      const label = A.start ? (REP_NAMES[Math.min(A.reps + 1, 4)] + BASE[A.start].name).toUpperCase() : BASE[STARTS[q]].name.toUpperCase();
      const ly = y + (q[0] === 'T' ? H * 0.12 : H * 0.38);
      txt(label, x + W / 4, ly, 22 * u, A.start ? '#3df5ff' : '#ffffffcc', 'center'); if (A.start) txt('TAP AGAIN TO REPEAT', x + W / 4, ly + 20 * u, 11 * u, '#ffffffaa', 'center', 'Bangers', false);
    }
    if (A.start) for (const o of liveOffers(A)) drawSpecialButton(o, (A.rolls && A.rolls[o.q]) || 0, pop);
    else txt('◀ SWIPE TO SPIN ▶  ·  ' + TIER_NAMES[A.tier || 0], W / 2, H / 2, 14 * u, '#ffffffaa', 'center');
  } else {
    const o = sp.o, D = DIFF[o.diff], left = sp.o.type === 'target' ? 1 - (nowS() - sp.tt) / sp.life : 1 - (nowS() - sp.t0) / sp.lim;
    // time bar
    rrect(W * 0.3, 14 * u, W * 0.4, 10 * u, 5 * u); ctx.fillStyle = '#00000088'; ctx.fill(); rrect(W * 0.3, 14 * u, W * 0.4 * clamp(left, 0, 1), 10 * u, 5 * u); ctx.fillStyle = D.col; ctx.fill();
    txt(o.name.toUpperCase(), W / 2, 40 * u, 20 * u, D.col, 'center');
    if (o.type === 'arrow') {
      const L = sp.need * 1.15; ctx.save(); ctx.translate(sp.px, sp.py); ctx.rotate(-sp.ang);
      rrect(-30 * u, -30 * u, L + 60 * u, 60 * u, 30 * u); ctx.fillStyle = '#00000066'; ctx.fill(); ctx.lineWidth = 4 * u; ctx.strokeStyle = D.col; ctx.stroke();
      rrect(-30 * u, -30 * u, 60 * u + L * sp.prog, 60 * u, 30 * u); ctx.fillStyle = D.col + 'aa'; ctx.fill();
      for (let i = 0; i < 3; i++) { const ox = L * ((i / 3 + clock * 0.9) % 1); ctx.beginPath(); ctx.moveTo(ox - 10 * u, -16 * u); ctx.lineTo(ox + 8 * u, 0); ctx.lineTo(ox - 10 * u, 16 * u); ctx.lineWidth = 6 * u; ctx.strokeStyle = '#fff'; ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(L + 4 * u, -26 * u); ctx.lineTo(L + 40 * u, 0); ctx.lineTo(L + 4 * u, 26 * u); ctx.closePath(); ctx.fillStyle = '#fff'; ctx.fill();
      ctx.restore(); txt('DRAG THIS WAY', sp.px, sp.py + (sp.py > H / 2 ? -48 : 52) * u, 15 * u, '#fff', 'center');
    } else if (o.type === 'loop') {
      ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = sp.hit * 1.4; ctx.strokeStyle = '#ffffff30'; ctx.beginPath(); sp.pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.stroke(); ctx.lineWidth = 6 * u; ctx.setLineDash([14, 12]); ctx.strokeStyle = '#ffffffaa'; ctx.stroke(); ctx.setLineDash([]);
      if (sp.idx > 0) { ctx.strokeStyle = D.col; ctx.beginPath(); for (let i = 0; i < sp.idx; i++) { const p = sp.pts[i]; i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); } ctx.stroke(); }
      sp.pts.forEach((p, i) => { const cur = i === sp.idx; ctx.beginPath(); ctx.arc(p[0], p[1], (cur ? sp.hit : sp.hit * 0.45), 0, TAU); ctx.fillStyle = i < sp.idx ? D.col : cur ? '#ffd23f' : '#ffffffaa'; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = OUT; ctx.stroke(); });
      const e = sp.pts[sp.pts.length - 1]; txt('ONE SWIPE ALONG THE PATH', W / 2, H - 36 * u, 15 * u, '#fff', 'center'); txt('END', e[0], e[1] - sp.hit - 10 * u, 13 * u, '#ffd23f', 'center');
    } else if (o.type === 'star') {
      const r = 46 * u * (1 + 0.15 * Math.sin(clock * 30)); ctx.save(); ctx.shadowColor = D.col; ctx.shadowBlur = 24 * u; shapePath('star', W / 2, H / 2, r, 0); ctx.fillStyle = D.col; ctx.fill(); ctx.restore(); ctx.lineWidth = 5 * u; ctx.strokeStyle = OUT; ctx.stroke();
      txt(sp.got + '/' + sp.need, W / 2, H / 2 + 2, 22 * u, OUT, 'center', 'Bangers', false); txt('MASH ANYWHERE ON THE SCREEN!', W / 2, H / 2 + 70 * u, 16 * u, '#fff', 'center');
    } else if (o.type === 'target') {
      const k = clamp((nowS() - sp.tt) / sp.life, 0, 1); for (const f of [1, 0.66, 0.33]) { ctx.beginPath(); ctx.arc(sp.tx, sp.ty, sp.r * f, 0, TAU); ctx.fillStyle = f === 0.66 ? '#ffffff' : D.col; ctx.fill(); ctx.lineWidth = 3 * u; ctx.strokeStyle = OUT; ctx.stroke(); }
      ctx.beginPath(); ctx.arc(sp.tx, sp.ty, sp.r * 1.3, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - k)); ctx.lineWidth = 5 * u; ctx.strokeStyle = '#fff'; ctx.stroke();
      txt(sp.got + '/' + sp.n, W / 2, H - 40 * u, 18 * u, '#fff', 'center');
    }
  }
  ctx.restore();
}

/* ================= grind balance =================
   While grinding, trace a chain of targets to stay on. Each target times out; miss one and you lose balance and
   pop off. Difficulty comes from pl.fatigue (grind seconds since you last touched the ground), so hopping rail to
   rail doesn't reset it: ~10 s of grinding is doable, infinite rail-circling isn't. */
function gbStart() { pl.gb = { idx: 0, t: 0, hits: 0, pts: [], grace: pl.fatigue > 0.5 ? 0.15 : 0.45 }; gbPlace(); gbPlace(); }
function gbDiff() { return clamp(pl.fatigue / 10, 0, 1.3); }
function gbPlace() {
  const g = pl.gb, d = gbDiff(), last = g.pts[g.pts.length - 1];
  let x, y;
  if (!last) { x = W * 0.5; y = H * 0.5; g.ang = Math.random() * TAU; }
  else {
    g.ang += (Math.random() * 2 - 1) * (0.7 + 1.9 * d); const step = MIN * (0.24 - 0.08 * Math.min(d, 1));
    x = last[0] + Math.cos(g.ang) * step; y = last[1] + Math.sin(g.ang) * step;
    const lo = W * 0.15, hi = Math.min(W * 0.8, W - 185 * UI);
    if (x < lo || x > hi) { g.ang = Math.PI - g.ang; x = last[0] + Math.cos(g.ang) * step; }
    if (y < H * 0.2 || y > H * 0.85) { g.ang = -g.ang; y = last[1] + Math.sin(g.ang) * step; }
    x = clamp(x, lo, hi); y = clamp(y, H * 0.2, H * 0.85);
  }
  g.pts.push([x, y]);
}
function gbR() { return (46 - 21 * Math.min(gbDiff(), 1)) * UI; }
function gbLimit() { return Math.max(0.42, 1.5 - 0.85 * gbDiff()); }
function gbFeed(x, y) {
  const g = pl.gb; if (!g || pl.st !== 'grind') return false; const p = g.pts[g.idx];
  if (Math.hypot(x - p[0], y - p[1]) < gbR() * 1.25) { tutUnfreeze('balance'); g.idx++; g.hits++; g.t = 0; g.grace = 0; gbPlace(); SFX.tick(Math.min(8, g.hits)); if (pl.grindE) pl.grindE.base += 25; spark(pl.x, pl.y, pl.z, 3, 1, 2); return true; }
  return false;
}
function gbStep(dt) {
  const g = pl.gb; if (!g) return;
  if (g.grace > 0) { g.grace -= dt; return; }
  g.t += dt;
  if (g.t > gbLimit()) { // lost balance
    const r = pl.rail; pl.gEnd = 'balance'; endGrind(); pl.railCd = 0.9; pl.st = 'ground';
    takeoff(r.u[0] * pl.rv, 2.4, r.u[2] * pl.rv, null); flash('LOST BALANCE', '#ff9d9d'); SFX.bonk(); shake = 0.15;
  }
}
function drawGrindBalance() {
  const g = pl.gb; if (!g) return; const u = UI, r = gbR(), p = g.pts[g.idx], n = g.pts[g.idx + 1], k = g.grace > 0 ? 0 : clamp(g.t / gbLimit(), 0, 1);
  if (n) { ctx.setLineDash([10, 10]); ctx.lineWidth = 5 * u; ctx.strokeStyle = '#ffd23f66'; ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(n[0], n[1]); ctx.stroke(); ctx.setLineDash([]); ctx.beginPath(); ctx.arc(n[0], n[1], r * 0.45, 0, TAU); ctx.fillStyle = '#ffd23f44'; ctx.fill(); }
  ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, TAU); ctx.fillStyle = k > 0.7 ? '#ff3d5acc' : '#ffd23fcc'; ctx.fill(); ctx.lineWidth = 4 * u; ctx.strokeStyle = OUT; ctx.stroke();
  ctx.beginPath(); ctx.arc(p[0], p[1], r + 8 * u, 0, TAU); ctx.lineWidth = 11 * u; ctx.strokeStyle = OUT; ctx.stroke();
  ctx.beginPath(); ctx.arc(p[0], p[1], r + 8 * u, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - k)); ctx.lineWidth = 6 * u; ctx.strokeStyle = k > 0.7 ? '#ff3d5a' : '#ffffff'; ctx.stroke();
  txt('BALANCE', p[0], p[1] + 1, 12 * u, OUT, 'center', 'Bangers', false);
  const bw = 120 * u; rrect(W / 2 - bw / 2, 16 * u, bw, 8 * u, 4 * u); ctx.fillStyle = '#00000088'; ctx.fill(); rrect(W / 2 - bw / 2, 16 * u, bw * clamp(gbDiff() / 1.3, 0, 1), 8 * u, 4 * u); ctx.fillStyle = '#ff8c42'; ctx.fill();
  txt('RAIL FATIGUE', W / 2, 34 * u, 11 * u, '#ffffffbb', 'center', 'Bangers', false);
}

/* ================= physics ================= */
const fdir = a => [Math.sin(a), Math.cos(a)]; // facing angle -> (x,z)
function jump(charge, perfect) {
  if (pl.st !== 'ground') return;
  const g = grad(pl.x, pl.z), n = new T3.Vector3(-g[0], 1, -g[1]).normalize();
  const [fx, fz] = fdir(pl.fa), s = g[0] * fx + g[1] * fz, cosA = 1 / Math.sqrt(1 + s * s);
  const hv = pl.v * cosA, p = popV(charge); S.jumps++;
  takeoff(fx * hv + n.x * p * 0.5, pl.v * s * cosA + p * Math.max(0.6, n.y), fz * hv + n.z * p * 0.5, null);
  SFX.pop(); spark(pl.x, pl.y, pl.z, 6, 1, 1.5);
  if (pl.air) pl.air.tier = perfect ? 2 : Math.max(pl.air.tier, charge >= 0.95 ? 1 : 0);
  if (perfect) startFocus(pl.vy);
}
function takeoff(vx, vy, vz, shape) {
  if (shape && shape.popLip) pl.lipT = clock;
  pl.st = 'air'; pl.vx = vx; pl.vy = vy; pl.vz = vz; pl.airT = 0; pl.y += 0.02; pl.spinQ = 0; pl.spinTot = 0; pl.launchShape = shape; pl.launchX = pl.x;
  pl.air = { queue: [], cur: null, chain: 0, start: null, lastQ: null, reps: 0, sp: null, tier: vy > 8.5 ? 2 : vy > 5.2 ? 1 : 0, promptT: performance.now() / 1000 };
  pl.air.tiny = airLeft() < AIR_TINY && !pl.wallRide;
  { const s0 = st(); if (s0) s0.jumps[pl.air.tier]++; }
  pl.crouch = 0; pl.carve = null;
  if (S.combo) S.combo.groundT = 0;
}
function step(dt) {
  if (pl.hand) { pl.hand.t += dt; if (pl.hand.t >= pl.hand.dur) pl.hand = null; }
  pl.kickCd -= dt; if (S.soapCd > 0) S.soapCd -= dt; if (pl.flow && clock - pl.lastKick > FLOW_GAP + 0.1) pl.flow = 0;
  if (pl.pushT >= 0) { pl.pushT += dt / 0.3; if (pl.pushT >= 1) pl.pushT = -1; }
  const holding = !!input.btn;
  if (holding && !pl.btnHeld) pl.btnT0 = clock; pl.btnHeld = holding;
  pl.crouch = lerp(pl.crouch, holding && pl.st !== 'air' ? 1 : 0, 1 - Math.exp(-dt * 12));
  if (pl.hurt > 0) pl.hurt -= dt; if (pl.railCd > 0) pl.railCd -= dt;
  switch (pl.st) { case 'ground': stepGround(dt); break; case 'air': stepAir(dt); break; case 'grind': stepGrind(dt); break; case 'track': stepTrack(dt); break; case 'bail': stepBail(dt); break; }
  levelStep(dt); tutorStep(dt);
  if (S.combo && pl.st === 'ground') { S.combo.groundT += dt; if (S.combo.groundT > COMBO_GRACE) bankCombo(); }
  if (pl.st !== 'bail') pickups();
}
function stepGround(dt) {
  let [fx, fz] = fdir(pl.fa);
  if (gyro.enabled && gyro.ready && performance.now() - gyro.lastEventAt < 2500) {
    let delta = (gyro.tilt - gyro.neutral) * (settings.gyroInvert ? -1 : 1);
    if (Math.abs(delta) < 2.2) delta = 0;
    else delta -= Math.sign(delta) * 2.2;
    const steer = clamp(delta / 22, -1, 1) * SENSITIVITY[settings.gyroSensitivity] * 1.35;
    pl.fa += steer * dt;
    [fx, fz] = fdir(pl.fa);
  }
  if (pl.turn180) { const turn=pl.turn180; turn.t+=dt; pl.fa=turn.from+Math.PI*ease(turn.t/turn.dur); pl.v=Math.abs(pl.v)*Math.exp(-dt*0.9); if(turn.t>=turn.dur){pl.fa=turn.from+Math.PI;pl.turn180=null;} [fx,fz]=fdir(pl.fa); }
  if (pl.carve) { const c = pl.carve, k = Math.min(dt, c.t); pl.fa += c.rate * k; c.t -= dt; if (c.t <= 0) pl.carve = null; [fx, fz] = fdir(pl.fa); }
  if (input.steer && input.steer.val) { pl.fa -= input.steer.val * 1.9 * dt; [fx, fz] = fdir(pl.fa); }
  const g = grad(pl.x, pl.z), s = g[0] * fx + g[1] * fz, sl = g[0] * fz - g[1] * fx; // slope along nose / along the right-hand side
  const cosA = 1 / Math.sqrt(1 + s * s);
  let a = -G * s * cosA;
  if (pl.crouch > 0.5 && a * (pl.v || a) > 0) a *= 1.55; // lowered fingers: faster down inclines
  // coasting drag grows with speed; holding JUMP pauses it until the ideal release moment (ring full), then it carries on as normal
  const heldFor = input.btn ? clock - (pl.btnT0 || clock) : -1, dragHold = heldFor >= 0 && heldFor < CHARGE_T;
  if (!dragHold) a -= sgn(pl.v) * (GROUND_DRAG_BASE + GROUND_DRAG_QUAD * pl.v * pl.v) * (Math.abs(pl.v) > 0.02 ? 1 : 0);
  pl.coastHold = dragHold && Math.abs(pl.v) > 3;
  const v0 = pl.v; pl.v += a * dt; if (v0 !== 0 && sgn(v0) !== sgn(pl.v) && Math.abs(s) < 0.05) pl.v = 0;
  // sideways slope drift (slides you down transitions if you ride across them)
  pl.vl += -G * sl / Math.sqrt(1 + sl * sl) * dt; pl.vl *= Math.exp(-dt * SIDE_DRIFT_DAMP);
  // soap!
  const [h0, sh0] = hInfo(pl.x, pl.z);
  if (sh0 && sh0.soap && S.soapCd <= 0) { pl.v += sgn(pl.v || 1) * 5; S.soapCd = 1.5; flash('SLIPPERY!', '#bff'); if (S.combo) addTrick('Soap Slide', 200); spark(pl.x, pl.y, pl.z, 14, 2, 2); }
  const hs = pl.v * cosA * dt, rx = fz, rz = -fx; // right vector
  const nx = pl.x + fx * hs + rx * pl.vl * dt, nz2 = pl.z + fz * hs + rz * pl.vl * dt;
  // vert lip: launch straight up
  if (sh0 && sh0.vertAt) {
    const V = sh0.vertAt(pl.x, pl.z), out = (fx * V[0] + fz * V[1]) * sgn(pl.v);
    if (V[2] < 0.12 && V[2] > -0.05 && out > 0.25) {
      const sp = Math.abs(pl.v), tx = -V[1], tz = V[0], tv = pl.v * (fx * tx + fz * tz);
      pl.x = V[3] - V[0] * 0.08; pl.z = V[4] - V[1] * 0.08;
      pl.vert = 1; pl.vertN = [V[0], V[1]]; pl.vertLip = [V[3], V[4]]; takeoff(tx * tv * 0.6, sp * 0.97 * out, tz * tv * 0.6, sh0); return;
    }
  }
  const [h1] = hInfo(nx, nz2);
  const edgeSamples=[[nx+fx*0.42,nz2+fz*0.42],[nx-fx*0.42,nz2-fz*0.42],[nx+rx*0.34,nz2+rz*0.34],[nx-rx*0.34,nz2-rz*0.34]];
  // Ignore footprint samples on the same continuous ramp/curve as the board centre.
  // Otherwise the rising edge of a half-pipe is misclassified as a fixture wall.
  const edgeObstacle=!(sh0&&sh0.vertAt)&&edgeSamples.some(([ex,ez])=>{const [eh,es]=hInfo(ex,ez);return !!es&&es!==sh0&&eh-(pl.y+s*hs)>0.42;});
  const lb=levelBounds();
  if (h1 - (pl.y + s * hs) > 0.32 || edgeObstacle || nx < lb[0]+0.55 || nx > lb[1]-0.55 || nz2 < lb[2]+0.55 || nz2 > lb[3]-0.55) {
    groundBump(nx, nz2, pl.y + s * hs, lb); return;
  }
  const vyNew = (h1 - pl.y) / dt;
  // leave the ground when it falls away faster than gravity can pull you down
  if (h1 < pl.y + s * hs - 0.06 || (pl.vyT - vyNew) / dt > G * 1.05 && pl.vyT > 2.0) {
    const bx = pl.x - fx * 0.15 * sgn(pl.v), bz = pl.z - fz * 0.15 * sgn(pl.v), sh = hInfo(bx, bz)[1];
    // slope measured behind the lip (the centred sample straddles the drop)
    const sb = (pl.y - Hgt(bx, bz)) / 0.15 * sgn(pl.v), cb = 1 / Math.sqrt(1 + sb * sb);
    pl.x = nx; pl.z = nz2;
    takeoff(fx * pl.v * cb + rx * pl.vl, Math.max(pl.v * sb * cb * sgn(pl.v), 0) * sgn(pl.v) * sgn(pl.v), fz * pl.v * cb + rz * pl.vl, sh);
    return;
  }
  pl.x = nx; pl.z = nz2; pl.y = h1; pl.vyT = vyNew;
  if (Math.abs(pl.v) < 0.02 && Math.abs(s) < 0.02) pl.v = 0;
}
// What a ground bump does depends on the angle: head-on spins you round and kills most of your speed; a glancing hit ricochets with a small penalty; a graze just scrapes along
function bumpNormal(x, z, y0, lb) {
  let nx = 0, nz = 0;
  if (x < lb[0] + 0.55) nx += 1; if (x > lb[1] - 0.55) nx -= 1; if (z < lb[2] + 0.55) nz += 1; if (z > lb[3] - 0.55) nz -= 1;
  if (!nx && !nz) for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, sx = Math.sin(a), sz = Math.cos(a); if (Hgt(x + sx * 0.6, z + sz * 0.6) - y0 > 0.3) { nx -= sx; nz -= sz; } }
  const l = Math.hypot(nx, nz); return l > 0.01 ? [nx / l, nz / l] : null;
}
function groundBump(x, z, y0, lb) {
  const sg = sgn(pl.v) || 1, sp = Math.abs(pl.v), [fx, fz] = fdir(pl.fa), mx = fx * sg, mz = fz * sg;
  let n = bumpNormal(x, z, y0, lb); if (!n) n = [-mx, -mz];
  let c = -(mx * n[0] + mz * n[1]); // 1 = head-on, 0 = parallel
  if (c < 0) { n = [-n[0], -n[1]]; c = -c; }
  pl.vl = 0; pl.carve = null;
  if (sp < 1.2) { pl.v = 0; return; }
  const rdot = mx * n[0] + mz * n[1], rx = mx - 2 * rdot * n[0], rz = mz - 2 * rdot * n[1];
  if (c > 0.82) { // head-on: turned right around, most speed gone
    pl.fa = Math.atan2(rx, rz) + (sg < 0 ? Math.PI : 0); pl.v = sg * sp * 0.22; if (sp > 2) { SFX.bonk(); flash('HEAD-ON!', '#ff9d9d'); shake = 0.2; statInc('knocks', 'Head-on'); }
  } else if (c > 0.22) { // glancing: ricochet, minor penalty (worse the more square-on)
    pl.fa = Math.atan2(rx, rz) + (sg < 0 ? Math.PI : 0); pl.v = sg * sp * (0.9 - 0.4 * (c - 0.22) / 0.6); if (sp > 2) { SFX.bonk(); flash('RICOCHET', '#fff'); shake = 0.1; statInc('knocks', 'Ricochet'); }
  } else { // graze: slide along the wall
    const tx = mx - rdot * n[0], tz = mz - rdot * n[1], tl = Math.hypot(tx, tz) || 1;
    pl.fa = Math.atan2(tx / tl, tz / tl) + (sg < 0 ? Math.PI : 0); pl.v = sg * sp * 0.96; if (sp > 6) { spark(pl.x, pl.y, pl.z, 4, 1, 1); }
  }
}
function stepAir(dt) {
  if (pl.wallRide) { pl.hadWall = true; const hv = Math.hypot(pl.vx, pl.vz); if (hv > 0.5) { pl.fa += wrapA(Math.atan2(pl.vx, pl.vz) - pl.fa) * Math.min(1, dt * 7); pl.spinQ = 0; } }
  pl.airT += dt;
  // spin queue
  if (Math.abs(pl.spinQ) > 1e-4) { const r = Math.PI / 0.3 * dt, d = clamp(pl.spinQ, -r, r); pl.spinQ -= d; pl.fa += d; pl.spinTot += d; }
  pl.vy -= G * dt;
  const px = pl.x, pz = pl.z, py = pl.y;
  let nx = pl.x + pl.vx * dt, nz2 = pl.z + pl.vz * dt; const ny = pl.y + pl.vy * dt;
  const lb=levelBounds();
  if (nx < lb[0]+0.4 || nx > lb[1]-0.4) { pl.vx = -pl.vx * 0.4; nx = px; SFX.bonk(); }
  if (nz2 < lb[2]+0.4 || nz2 > lb[3]-0.4) { pl.vz = -pl.vz * 0.4; nz2 = pz; SFX.bonk(); }
  // Soft rail magnet: forgiving catch volume and velocity alignment.
  if(pl.vy<0&&!(pl.railCd>0))for(const r of ACT.rails){const t=clamp(((nx-r.a[0])*r.u[0]+(nz2-r.a[2])*r.u[2])/(r.u[0]*r.u[0]+r.u[2]*r.u[2]),0,r.len),cx=r.a[0]+r.u[0]*t,cy=r.a[1]+r.u[1]*t,cz=r.a[2]+r.u[2]*t,dist=Math.hypot(nx-cx,nz2-cz);if(dist<1.35&&py>=cy-0.9&&ny<=cy+0.45&&t>0.05&&t<r.len-0.05){const approach=pl.vx*r.u[0]+pl.vz*r.u[2],snap=Math.min(1,Math.max(0.25,(1.35-dist)/0.7));pl.vx=lerp(pl.vx,r.u[0]*approach,snap);pl.vz=lerp(pl.vz,r.u[2]*approach,snap);startGrind(r,t);return;}}
  // Surface-specific wall rides. Tile grips; shower glass is faster but less stable.
  if(pl.wallRide){const wr=pl.wallRide,s=wr.surface,tan=wr.axis==='x'?pl.vz:pl.vx,gr=s.grip;pl.vy=Math.max(-1.6,pl.vy-G*(0.05+0.2*(1-gr))*dt);const v=tan*Math.exp(-dt*(0.1+0.7*(1-gr)));if(pl.wallE)pl.wallE.t+=dt;if(wr.axis==='x'){nx=s.value+wr.normal*0.32;nz2=pz+v*dt;pl.vx=0;pl.vz=v;}else{nz2=s.value+wr.normal*0.32;nx=px+v*dt;pl.vz=0;pl.vx=v;}wr.t+=dt;if(py<s.y0-0.5||ny>s.y1+1.5||Math.abs(v)<1.2){pl.wallRide=null;pl.wallE=null;}else{pl.vy=Math.min(pl.vy,1.2);if(clock-(wr.flashAt||-1)>0.65){wr.flashAt=clock;flash('WALL RIDE · '+s.name.toUpperCase(),s.color);}}}
  else{let chosen=null,best=1.25;for(const s of ACT.walls){const c=s.axis==='x'?nx:nz2,d=Math.abs(c-s.value),along=s.axis==='x'?nz2:nx,vel=s.axis==='x'?pl.vx:pl.vz;if(d<best&&along>=s.lo&&along<=s.hi&&py>=s.y0&&ny<=s.y1&&(s.value-c)*vel>0&&Math.abs(vel)>1.6){chosen={surface:s,axis:s.axis,normal:Math.sign(c-s.value)||-Math.sign(vel),t:0};best=d;}}if(chosen){pl.wallRide=chosen;if(chosen.axis==='x'){nx=chosen.surface.value+chosen.normal*0.32;pl.vx=0;}else{nz2=chosen.surface.value+chosen.normal*0.32;pl.vz=0;}pl.vy=Math.min(pl.vy,1.2);const tv=chosen.axis==='x'?pl.vz:pl.vx;if(Math.abs(tv)<4){if(chosen.axis==='x')pl.vz=(Math.abs(tv)>0.3?Math.sign(tv):(Math.sin(pl.fa)>=0?1:-1))*4;else pl.vx=(Math.abs(tv)>0.3?Math.sign(tv):(Math.cos(pl.fa)>=0?1:-1))*4;}pl.wallE=addTrick('Wall Ride',120,{rate:180});flash('WALL RIDE · '+chosen.surface.name.toUpperCase(),chosen.surface.color);}}
  const [h1] = hInfo(nx, nz2);
  const boardEdgeH=Math.max(Hgt(nx+0.42,nz2),Hgt(nx-0.42,nz2),Hgt(nx,nz2+0.34),Hgt(nx,nz2-0.34));
  if (Math.max(h1,boardEdgeH) > ny + 0.45 && Math.max(h1,boardEdgeH) > py + 0.2) { // deck footprint hit a fixture side
    const hx = Math.max(Hgt(nx,pz),Hgt(nx+0.42,pz),Hgt(nx-0.42,pz)), hz = Math.max(Hgt(px,nz2),Hgt(px,nz2+0.34),Hgt(px,nz2-0.34));
    if (hx > ny + 0.3) { pl.vx = -pl.vx * 0.35; nx = px; } if (hz > ny + 0.3) { pl.vz = -pl.vz * 0.35; nz2 = pz; }
    if (nx === px && nz2 === pz) { pl.vx = -pl.vx * 0.35; pl.vz = -pl.vz * 0.35; }
    SFX.bonk(); shake = 0.15; flash('BONK', '#fff');
  }
  pl.x = nx; pl.z = nz2; pl.y = ny;
  if (pl.vert && pl.vertN) { const n = pl.vertN, sd = (pl.x - pl.vertLip[0]) * n[0] + (pl.z - pl.vertLip[1]) * n[1]; if (sd > -0.08) { pl.x -= n[0] * (sd + 0.08); pl.z -= n[1] * (sd + 0.08); } const vn = pl.vx * n[0] + pl.vz * n[1]; if (vn > 0) { pl.vx -= n[0] * vn; pl.vz -= n[1] * vn; } }
  const hh = Hgt(pl.x, pl.z);
  if (pl.y <= hh) land(hh);
}
function land(h) {
  const g = grad(pl.x, pl.z), n = new T3.Vector3(-g[0], 1, -g[1]).normalize();
  const V = new T3.Vector3(pl.vx, pl.vy, pl.vz), vn = V.dot(n), Vt = V.clone().addScaledVector(n, -vn);
  let th = new T3.Vector3(Vt.x, 0, Vt.z); if (th.lengthSq() < 0.01) th.set(-g[0], 0, -g[1]); if (th.lengthSq() < 1e-6) th.set(...fdir(pl.fa).flatMap((v, i) => i ? [0, v] : [v])); th.normalize();
  const [fx, fz] = fdir(pl.fa), dot = fx * th.x + fz * th.z;
  pl.y = h; pl.vert = 0; pl.vertN = null; pl.wallRide = null; pl.wallE = null;
  endFocus();
  const A = pl.air, spd = Vt.length(), psi = Math.acos(clamp(Math.abs(dot), 0, 1)); // 0 = lined up with travel, 90deg = fully sideways
  const hadWall = pl.hadWall; pl.hadWall = false;
  if (spd > 1.5 && psi > STACK_ANGLE) { if (A && A.chain) tutFail(); return bail('Landed sideways'); }
  if (hadWall && S.tutor) S.tutor.c.wall = (S.tutor.c.wall || 0) + 1;
  // a trick that was still mid-animation (or a stunt prompt left hanging) earns nothing
  const wasted = A && (A.sp || A.cur && A.cur.award || A.queue.some(q => q.award));
  { const s0 = st(); if (s0) { s0.landed++; if (wasted) s0.wasted++; if (psi > 0.35) s0.offAngle++; if (A) s0.maxCombo = Math.max(s0.maxCombo, S.combo ? S.combo.entries.length : 0); } }
  if (wasted) { flash('TRICK WASTED', '#ff9d9d'); tutFail(); }
  // otherwise the board just carries on the way it's facing: lined up = straight on, angled = that way, with some speed lost
  pl.v = (dot >= 0 ? 1 : -1) * spd * (0.72 + 0.28 * Math.cos(psi)); pl.spinQ = 0;
  if (psi > 0.35) flash('OFF-ANGLE', '#ffb347');
  const sloppy = psi > 0.35;
  // spin + air bonuses
  const scoreAir = pl.airT >= AIR_SCORE, deg = Math.round(Math.abs(pl.spinTot) / Math.PI) * 180;
  if (deg >= 180 && scoreAir) { addTrick(deg + ' Spin', { 180: 100, 360: 250, 540: 500, 720: 900, 900: 1400 }[deg] || 2000); if (deg >= 540) goal('spin'); }
  if (pl.airT > 1.6 && S.combo) addTrick('Big Air', 250);
  for (const gp of GAPS) if (pl.launchShape === gp.from && pl.x >= gp.toX[0] && pl.x <= gp.toX[1]) addTrick(gp.name, gp.pts);
  if (S.combo && S.combo.entries.some(e => e.show)) goal('show');
  if (S.combo && scoreAir && !sloppy && beatDist() < 0.09 && clock - pl.lastBeat > 0.5) { S.combo.bonus++; pl.lastBeat = clock; flash('ON BEAT +1x', '#ff3d7f'); SFX.beat(); }
  pl.air = null; pl.st = 'ground'; pl.vl = 0;  pl.vyT = 0; pl.spinTot = 0; pl.fatigue = 0;
  const imp = clamp(-vn / 14, 0, 1); SFX.land(imp); shake = Math.max(shake, imp * 0.25); spark(pl.x, pl.y, pl.z, 4 + imp * 12 | 0, 2, 1.5);
  if (S.combo) S.combo.groundT = 0;
  if (pl.bufSwipe) { const b = pl.bufSwipe; pl.bufSwipe = null; if (clock - b.t < 0.9 && pl.st === 'ground') { b.g.t0 = performance.now() / 1000 - 0.12; groundSwipe(b.g); } }
}
function startGrind(r, t) {
  endFocus();
  const hv = pl.vx * r.u[0] + pl.vz * r.u[2], [fx, fz] = fdir(pl.fa), al = Math.abs(fx * r.u[0] + fz * r.u[2]);
  pl.grindT0 = clock; pl.gEnd = null;
  pl.st = 'grind'; pl.rail = r; pl.rt = t; pl.rv = sgn(hv || 1) * Math.max(Math.abs(hv), 4); pl.wallRide=null;
  pl.fa = al > 0.55 ? Math.atan2(r.u[0] * sgn(fx * r.u[0] + fz * r.u[2]), r.u[2] * sgn(fx * r.u[0] + fz * r.u[2])) : Math.atan2(-r.u[2], r.u[0]);
  pl.grindName = al > 0.55 ? '50-50' : 'Boardslide';
  pl.spinQ = 0; pl.air = null;
  pl.grindE = addTrick(pl.grindName, 80, { rate: 240 }); gbStart(); if (S.tutor) S.tutor.c.grind = (S.tutor.c.grind || 0) + 1;
  flash(r.name.toUpperCase(), '#ffd23f'); SFX.land(0.4);
}
function endGrind() { const s0 = st(); if (s0 && pl.grindT0 !== undefined) s0.grinds.push({ d: +(clock - pl.grindT0).toFixed(2), fat: +(pl.fatigue || 0).toFixed(1), hits: pl.gb ? pl.gb.hits : 0, end: pl.gEnd || 'end' }); pl.grindT0 = undefined; pl.gEnd = null; pl.grindE = null; pl.gb = null; }
function stepGrind(dt) {
  const r = pl.rail; if (pl.grindE) pl.grindE.t += dt;
  pl.fatigue = (pl.fatigue || 0) + dt;
  if (r.next || r.prev || r.base) pl.fa = pl.grindName === '50-50' ? Math.atan2(r.u[0] * sgn(pl.rv), r.u[2] * sgn(pl.rv)) : Math.atan2(-r.u[2], r.u[0]);
  if (r.name === 'Toothbrush' || (activeLevel!==0&&r.active)) { S.railT += dt; if (S.railT > 1) goal('rail'); }
  pl.rv -= sgn(pl.rv) * RAIL_DRAG * dt; pl.rt += pl.rv * dt;
  if (pl.rt > r.len && r.next && r.next.active) { pl.rt -= r.len; pl.rail = r.next; return; }
  if (pl.rt < 0 && r.prev && r.prev.active) { pl.rail = r.prev; pl.rt += r.prev.len; return; }
  pl.x = r.a[0] + r.u[0] * pl.rt; pl.y = r.a[1] + r.u[1] * pl.rt; pl.z = r.a[2] + r.u[2] * pl.rt;
  if (Math.random() < 0.8) spark(pl.x, pl.y, pl.z, 1, 1, 1.5);
  gbStep(dt); if (pl.st !== 'grind') return;
  if (pl.rt < 0 || pl.rt > r.len || Math.abs(pl.rv) < 1) {
    endGrind(); pl.st = 'ground';
    takeoff(r.u[0] * pl.rv, 1.2, r.u[2] * pl.rv, null); if (pl.rv > 0 ? r.popB : r.popA) pl.lipT = clock;
  }
}
function bail(why) {
  statInc('bails', why);
  if (pl.st === 'air' && pl.air && pl.air.chain) tutFail();
  pl.tk = null; pl.trackE = null; pl.wallE = null;
  loseCombo(why); S.bails++; addBandaid();
  endFocus(); endShowFocus(); pl.st = 'bail'; pl.bailT = 1.5; pl.air = null; pl.spinQ = 0;
  pl.bail = { bp: new T3.Vector3(0, 0.1, 0), bv: new T3.Vector3(rand(-2, 2), 3, rand(1, 3)), br: new T3.Vector3(rand(-9, 9), rand(-6, 6), rand(-9, 9)), rot: new T3.Euler(),
    fp: new T3.Vector3(0, 0, 0), fv: new T3.Vector3(rand(-1.5, 1.5), 4, rand(-2, -0.5)), fr: 0 };
  shake = 0.5; slow = 0.3; SFX.bail(); spark(pl.x, pl.y, pl.z, 16, 2.5, 3);
}
function stepBail(dt) {
  const b = pl.bail;
  for (const [p, v] of [[b.bp, b.bv], [b.fp, b.fv]]) { v.y -= G * dt; p.addScaledVector(v, dt); if (p.y < 0) { p.y = 0; v.y = Math.abs(v.y) * 0.35; v.x *= 0.6; v.z *= 0.6; } }
  b.rot.x += b.br.x * dt; b.rot.y += b.br.y * dt; b.rot.z += b.br.z * dt; b.br.multiplyScalar(Math.exp(-dt * 1.5)); b.fr += dt * 8;
  pl.bailT -= dt;
  if (pl.bailT <= 0) { pl.st = 'ground'; pl.v = 0; pl.vl = 0; pl.vyT = 0; pl.y = Hgt(pl.x, pl.z); pl.bail = null; pl.wallRide = null; pl.vert = 0; pl.vertN = null; if (pl.hurtNext) { pl.hurtNext = false; pl.hurt = 1.1; flash(pl.shoo ? 'SHOO! SHOO!' : 'OUCH', '#ff9d9d'); pl.shoo = false; } }
}
function pickups() {
  LETTERS.forEach((L, i) => {
    if (!S.letters[i] || S.letters[i].got) return;
    if (Math.hypot(pl.x - L[1], pl.y + 0.4 - L[2], pl.z - L[3]) < 1.5) { S.letters[i].got = true; letterSprites[i].visible = false; SFX.collect(); flash(L[0] + '!', '#ffd23f'); spark(L[1], L[2], L[3], 20, 3, 4); if (S.letters.every(l => l.got)) goal('handy'); }
  });
}


/* ================= v2 level systems: tracks, boosts, launchers, portals, bumpers, turrets, hazards, secrets ================= */
function enterTrack(k, s, lat, v) {
  endFocus(); pl.st = 'track'; pl.tk = { k, s, lat, v: Math.max(v, 5) }; pl.air = null; pl.wallRide = null; pl.vert = 0; pl.spinQ = 0; pl.carve = null;
  pl.trackE = addTrick('Grav Ride', 150, { rate: 160 }); flash(k.name.toUpperCase(), '#3df5ff'); SFX.whoosh(true);
}
function tryTrack(vx, vy, vz, air) {
  if (pl.trackCd > 0) return false;
  const p = _tp.set(pl.x, pl.y, pl.z);
  for (const k of ACT.tracks) {
    const bb = k.bb; if (p.x < bb[0] || p.x > bb[1] || p.y < bb[2] || p.y > bb[3] || p.z < bb[4] || p.z > bb[5]) continue;
    for (let i = 0; i < k.n; i++) {
      const P = k.P[i], seg = k.Ls[i + 1] - k.Ls[i], dx = p.x - P.x, dy = p.y - P.y, dz = p.z - P.z;
      const a = dx * k.T[i].x + dy * k.T[i].y + dz * k.T[i].z; if (a < -0.05 || a > seg + 0.05) continue;
      const h = dx * k.U[i].x + dy * k.U[i].y + dz * k.U[i].z, lat = dx * k.R[i].x + dy * k.R[i].y + dz * k.R[i].z;
      if (Math.abs(lat) > k.w / 2 || h < -0.45 || h > (air ? 0.7 : 0.35)) continue;
      const along = vx * k.T[i].x + vy * k.T[i].y + vz * k.T[i].z, into = vx * k.U[i].x + vy * k.U[i].y + vz * k.U[i].z;
      if (along < 1.5 || (air && into > 1.0) || (!k.closed && k.Ls[i] + a > k.len - 1.2)) continue;
      enterTrack(k, k.Ls[i] + a, lat, along); return true;
    }
  }
  return false;
}
function leaveTrack(vx, vy, vz) {
  const tk = pl.tk; pl.tk = null; pl.trackE = null; pl.trackCd = 0.6; const f = TF;
  if (Math.abs(f.t.y) < 0.95) pl.fa = Math.atan2(f.t.x, f.t.z);
  const h = Hgt(pl.x, pl.z);
  if (Math.abs(f.u.y) > 0.8 && h >= pl.y - 0.35 && Math.abs(vy) < 3) { pl.st = 'ground'; pl.y = h; pl.v = Math.hypot(vx, vz); pl.vl = 0; pl.vyT = 0; return; }
  pl.st = 'ground'; takeoff(vx, vy, vz, null);
}
function stepTrack(dt) {
  const tk = pl.tk, k = tk.k;
  // one-way and gravity-free: speed never decays below the track's cruise speed; above it, it eases back slowly
  if (tk.v < k.speed) tk.v += (k.speed - tk.v) * (1 - Math.exp(-dt * 0.9)); else tk.v -= (tk.v - k.speed) * 0.12 * dt;
  let lv = 0; if (pl.carve) { lv = -pl.carve.rate * 2.4; pl.carve.t -= dt; if (pl.carve.t <= 0) pl.carve = null; }
  if (input.steer) lv += input.steer.val * 3.2;
  if (gyro.enabled && gyro.ready) { let d = (gyro.tilt - gyro.neutral) * (settings.gyroInvert ? -1 : 1); if (Math.abs(d) > 2.2) lv -= clamp((d - Math.sign(d) * 2.2) / 22, -1, 1) * SENSITIVITY[settings.gyroSensitivity] * 3; }
  tk.lat += lv * dt; tk.s += tk.v * dt; if (pl.trackE) pl.trackE.t += dt;
  const f = trackFrame(k, tk.s, TF);
  pl.x = f.p.x + f.r.x * tk.lat; pl.y = f.p.y + f.r.y * tk.lat; pl.z = f.p.z + f.r.z * tk.lat; pl.v = tk.v;
  if (Math.abs(f.t.y) < 0.95) pl.fa = Math.atan2(f.t.x, f.t.z);
  if (Math.random() < 0.4) spark(pl.x, pl.y, pl.z, 1, 0.8, 1);
  if (k.closed && tk.s >= k.len) { tk.s -= k.len; tk.laps = (tk.laps || 0) + 1; flash('LAP ' + tk.laps, '#3df5ff'); SFX.chime(3); if (S.tutor) S.tutor.c.laps = (S.tutor.c.laps || 0) + 1; goal('track'); }
  if (tk.s >= k.len) { goal('track'); if (S.tutor) S.tutor.track = 1; flash('TRACK CLEARED', '#3df5ff'); leaveTrack(f.t.x * tk.v + f.u.x * k.exitPop, f.t.y * tk.v + f.u.y * k.exitPop, f.t.z * tk.v + f.u.z * k.exitPop); return; }
  if (k.guard && Math.abs(tk.lat) > k.w / 2 - 0.25) { tk.lat = Math.sign(tk.lat) * (k.w / 2 - 0.25); if (Math.random() < 0.5) spark(pl.x, pl.y + 0.2, pl.z, 2, 1, 2); }
  else if (Math.abs(tk.lat) > k.w / 2 + 0.2) { flash('OFF THE TRACK', '#ff9d9d'); leaveTrack(f.t.x * tk.v + f.r.x * lv * 0.5, f.t.y * tk.v, f.t.z * tk.v + f.r.z * lv * 0.5); }
}
const _tp = new T3.Vector3();
function playerVel() { if (pl.st === 'air') return [pl.vx, pl.vy, pl.vz]; const [fx, fz] = fdir(pl.fa); return [fx * pl.v, pl.vyT || 0, fz * pl.v]; }
function rotHeading(vx, vz, d) { const a = Math.atan2(vx, vz) + d, h = Math.hypot(vx, vz); return [Math.sin(a) * h, Math.cos(a) * h]; }
function usePortal(P, E, O) {
  const d = O.h - E.h + Math.PI; P.cd = 0.6;
  const ground = pl.st === 'ground', dy = pl.y - E.y;
  pl.x = O.x + O.n[0] * 1.3; pl.z = O.z + O.n[1] * 1.3; pl.fa += d; camS.a += d;
  if (ground) { const h = Hgt(pl.x, pl.z); if (Math.abs(h - O.y) < 0.5) pl.y = h; else { pl.y = O.y + 0.2; const [fx, fz] = fdir(pl.fa); takeoff(fx * pl.v, 0, fz * pl.v, null); } }
  else { const [vx, vz] = rotHeading(pl.vx, pl.vz, d); pl.vx = vx; pl.vz = vz; pl.y = O.y + Math.max(0.2, dy); }
  flash(P.name.toUpperCase(), '#ff8c42'); SFX.whoosh(true); spark(pl.x, pl.y + 1, pl.z, 18, 2, 2); if (S.combo || pl.st === 'air') addTrick('Portal Hop', 200);
  updateCam(0, true);
}
function levelStep(dt) {
  if (pl.invuln > 0) pl.invuln -= dt; if (pl.trackCd > 0) pl.trackCd -= dt;
  if (pl.st === 'bail') return;
  const st = pl.st;
  if (st === 'ground') {
    let onB = null; for (const b of ACT.boosts) if (pl.x >= b.x0 && pl.x <= b.x1 && pl.z >= b.z0 && pl.z <= b.z1 && pl.y < Hgt(pl.x, pl.z) + 0.3) { onB = b; break; }
    if (onB) { if (pl.v < 0) { pl.v = -pl.v; pl.fa += Math.PI; } pl.fa += wrapA(onB.head - pl.fa) * Math.min(1, dt * 12); pl.v = Math.max(pl.v, onB.speed); pl.carve = null; if (!pl.onBoost) { flash('BOOST', '#ff8c42'); SFX.whoosh(false); if (S.tutor) S.tutor.c.boost = (S.tutor.c.boost || 0) + 1; } }
    pl.onBoost = !!onB;
    for (const L of ACT.launchers) { L.cd -= dt; if (L.cd <= 0 && Math.hypot(pl.x - L.x, pl.z - L.z) < L.r) { L.cd = 0.8; const tf = L.tf, vx = (L.tx - pl.x) / tf, vz = (L.tz - pl.z) / tf, vy = (L.ty - pl.y + 0.5 * G * tf * tf) / tf; pl.fa = Math.atan2(vx, vz); takeoff(vx, vy, vz, null); flash(L.name.toUpperCase(), '#ffd23f'); SFX.pop(); SFX.whoosh(true); shake = 0.2; if (L.onFire) L.onFire(); addTrick(L.name, 120); return; } }
  }
  if (st === 'ground' || st === 'air') {
    const [vx, vy, vz] = playerVel();
    for (const P of ACT.portals) { P.cd -= dt; if (P.cd > 0) continue; for (const [E, O] of [[P.a, P.b], [P.b, P.a]]) { const dx = pl.x - E.x, dz = pl.z - E.z, dn = dx * E.n[0] + dz * E.n[1], lat = dx * E.n[1] - dz * E.n[0], dy = pl.y + 0.4 - (E.y + E.r); if (dn > -0.3 && dn < 0.8 && Math.abs(lat) < E.r * 0.85 && Math.abs(dy) < E.r && vx * E.n[0] + vz * E.n[1] < -0.5) { usePortal(P, E, O); return; } } }
    for (const B of ACT.bumpers) { const dx = pl.x - B.x, dz = pl.z - B.z, d = Math.hypot(dx, dz); if (d < B.r + 0.5 && pl.y < B.y + B.h + 0.3 && pl.y > B.y - 0.5) { const nx = dx / (d || 1), nz = dz / (d || 1); pl.x = B.x + nx * (B.r + 0.55); pl.z = B.z + nz * (B.r + 0.55); if (st === 'ground') { pl.fa = Math.atan2(nx, nz); pl.v = Math.max(Math.abs(pl.v), 13); } else { const sp = Math.max(Math.hypot(pl.vx, pl.vz), 13); pl.vx = nx * sp; pl.vz = nz * sp; } B.lit = 0.3; addTrick('Bumper', 150); flash('BUMPER!', '#ffd23f'); SFX.bonk(); SFX.tick(4); shake = 0.15; S.score += 50; } }
    if (tryTrack(vx, vy, vz, st === 'air')) return;
  }
  for (const h of ACT.hazards) { if (pl.invuln > 0) break; const p = h.pos(); if (Math.hypot(pl.x - p[0], pl.y + 0.4 - p[1], pl.z - p[2]) < h.r + 0.4) { const dx = pl.x - p[0], dz = pl.z - p[2], dd = Math.hypot(dx, dz) || 1; knock(h.why, dx / dd, dz / dd); if (h.onHit) h.onHit(); return; } }
  for (const t of ACT.turrets) {
    const dx = pl.x - t.x, dz = pl.z - t.z, dist = Math.hypot(dx, dz); let seen = false;
    if (t.cool > 0) t.cool -= dt;
    if (dist < t.range && pl.invuln <= 0 && !(t.cool > 0)) {
      const ang = Math.abs(wrapA(Math.atan2(dx, dz) - t.yaw)), ey = t.y, py = pl.y + 0.5;
      if (ang < t.half + 0.04) { seen = true; for (let i = 1; i < 12; i++) { const f = i / 12; if (Hgt(t.x + dx * f, t.z + dz * f) > ey + (py - ey) * f) { seen = false; break; } } }
    }
    if (seen && t.expo === 0) SFX.tick(2); t.expo = seen ? t.expo + dt : Math.max(0, t.expo - dt * 3); t.seen = seen;
    if (t.expo > 1.1) { t.expo = 0; t.cool = 5; knock('Zapped', dx / (dist || 1), dz / (dist || 1)); return; }
  }
  for (const s of ACT.secrets) if (!S.found[s.name] && Math.hypot(pl.x - s.x, pl.y + 0.4 - s.y, pl.z - s.z) < s.r) { S.found[s.name] = 1; s.sp.visible = false; banner('SECRET FOUND', s.name.toUpperCase(), '#ffd23f'); SFX.chime(6); S.score += 5000; spark(s.x, s.y, s.z, 30, 3, 4); if (ACT.secrets.every(q => S.found[q.name])) goal('secret'); }
}
function updateWorld(dt) {
  trackTex.offset.y = (trackTex.offset.y - dt * 1.4) % 1; boostTex.offset.y = (boostTex.offset.y - dt * 2.2) % 1;
  for (const m of ACT.movers) m.fn(dt, clock);
  for (const P of ACT.portals) { P.a.disc.rotation.z += dt * 2; P.b.disc.rotation.z -= dt * 2; }
  for (const t of ACT.turrets) {
    t.yaw = t.yaw0 + Math.sin(clock * t.spd) * t.sweep; t.head.rotation.y = t.yaw;
    const ch = clamp(t.expo / 1.1, 0, 1); t.cone.visible = !(t.cool > 0); t.cone.material.opacity = t.seen ? 0.14 + 0.2 * ch + 0.08 * Math.sin(clock * (10 + 40 * ch)) : 0.09; t.lens.scale.setScalar(t.cool > 0 ? 0.6 : t.seen ? 1 + 0.8 * ch : 1);
    t.beam.visible = !!t.seen && mode === 'play';
    if (t.beam.visible) { const a = _tp.set(t.x, t.y, t.z), b = new T3.Vector3(pl.x, pl.y + 0.5, pl.z), len = a.distanceTo(b), bw = 0.3 + 2.5 * clamp(t.expo / 1.1, 0, 1); t.beam.position.lerpVectors(a, b, 0.5); t.beam.scale.set(bw, len, bw); t.beam.quaternion.setFromUnitVectors(_up, b.sub(a).normalize()); }
  }
  for (const B of ACT.bumpers) { B.lit = Math.max(0, B.lit - dt); const s = 1 + B.lit * 0.8; B.g.scale.set(s, 1, s); }
  for (const s of ACT.secrets) if (s.sp.visible) { const k = 0.9 + 0.35 * Math.sin(clock * 5 + s.x); s.sp.scale.set(k, k, 1); s.sp.material.rotation = clock; }
  for (const L of ACT.launchers) L.ring.rotation.z = clock * 2;
}

/* ================= tutorial flow =================
   Each station: an explainer card on arrival, an objective that must be done 3 times before the next card,
   and context cards that pause at the right moment (first jump / first specials / first grind / first wall ride / first track). */
const TUT = [
  { t: 'KICK + SPEED', b: 'Flick UP on the right half of the screen to kick. A longer, faster flick kicks harder. Kick again quickly to build FLOW (the green meter): more flow means bigger kicks and a higher top speed. Slopes speed you up going down and slow you going up. Prefer tapping? Turn on the KICK BUTTON in Settings > Controls.', task: 'Kick', key: 'kick' },
  { t: 'STEERING', b: 'Swipe SIDEWAYS to carve. Angled kick flicks also turn you, but anything inside the KICK DEAD ZONE kicks dead straight. In SPLIT swipe mode a STEER STRIP appears along the bottom: drag along it to turn, further = sharper, hold to keep turning. Settings > Controls has both strip styles (Anchor and Flip) and gyro steering.', task: 'Carve or steer', key: 'carve' },
  { t: '180s', b: 'Draw an upside-down U (swipe up, then back down) to swing round and ride back the way you came. Prefer a button? Turn on the 180 BUTTON in Settings > Controls.', task: 'Do a 180', key: 'turn' },
  { t: 'JUMP + FOCUS', b: 'Hold JUMP (bottom right) to charge. The ring fills around the button: release the instant it flashes GOLD (it says NOW!) for FOCUS slow-mo and your biggest pop. Hold too long and you still jump, just without focus. PINK LIPS on launch ramps and high rail ends: just TAP jump right at the edge for the same max pop and slow-mo.', task: 'Trigger FOCUS', key: 'focus' },
  { t: 'STUNTS', b: 'Hit the orange kicker and jump. The game will pause in the air and walk you through your first tricks.', task: 'Land 3 different special types', key: 'types' },
  { t: 'GRINDING', b: 'Drop onto a yellow rail to grind. Try the straight rail, the uphill rail up to the deck, and the ring on the left: it goes round forever, so practise your balance there. JUMP pops you off.', task: 'Start a grind', key: 'grind' },
  { t: 'WALL RIDES', b: 'GREEN CHEVRONS mark wall rides. Hit the orange kicker and jump into the wall at speed to stick to it.', task: 'Land a wall ride', key: 'wall' },
  { t: 'BOOST STRIPS', b: 'ORANGE ARROWS are boost strips. They fire you in the direction of the arrows at high speed, even if you hit them going the wrong way. Great for redirecting.', task: 'Hit a boost', key: 'boost' },
  { t: 'ANTI-GRAVITY', b: 'CYAN RIBBONS with scrolling chevrons are one-way anti-gravity tracks. This one is a closed loop with a long upside-down stretch. Roll on going WITH the arrows.', task: 'Ride a full lap', key: 'laps' },
  { t: "YOU'RE READY", b: 'Every map hides 5 LETTERS and 2 SECRETS. Red means danger (turrets, the pinball, the snake). Swirling rings are portals: they keep your speed. Camera distance, angle and side are in Settings. Go skate!', task: null, last: true },
];
const TUT_SUB = {
  airA: { t: 'TRICKS', b: 'You are in the air! Time is frozen for now. Tap any QUARTER of the screen to start a trick: Kickflip, Heelflip, Pop Shove-It or Nose Hook. Your board has to finish the trick before you land, or it is wasted.', task: 'Tap a quarter to pick your first trick', freeze: 'pick' },
  airB: { t: 'SPECIALS', b: 'Tap the SAME quarter again to repeat your trick (double, triple). The other quarters now show SPECIALS. Size + colour = difficulty: big green = easy, amber = tricky, small red = hard. The SHAPE says what comes next: SQUARE = just tap it. BLOCK ARROW = press it and drag that way. SQUIGGLE = press it and swipe along the path in one go. STAR = mash anywhere on the screen. TARGET = tap each big target as it pops up. Harder specials only appear on bigger jumps, and some need more air to finish, so use the kicker and FOCUS.', task: 'Pick your next trick', freeze: 'pick' },
  grind: { t: 'BALANCE', b: 'Yellow BALANCE targets pop up while you grind. Tap each one before its ring runs out. The longer you grind without touching the ground, the faster and smaller they get (watch RAIL FATIGUE). Miss one and you pop off. Getting too hard? SWIPE AWAY from the rail to hop off cleanly, or press JUMP.', task: 'Tap the first balance target', freeze: 'balance' },
  wall: { t: 'ON THE WALL', b: 'Flick UP to push along the wall. Press JUMP to leap off with extra height, or swipe sideways to pop off. Once you are falling, your board rights itself, so give yourself some air before you land.' },
  track: { t: 'GLUED ON', b: 'No matter which way is up, keep any speed going WITH the arrows and you stay stuck to the surface. Swipe sideways to drift across it: the yellow guard rails stop you falling off. JUMP to leave.' },
  strip: { t: 'STEER STRIP', b: 'Drag along the strip to turn: a little = gentle, a long drag = sharp. Keep your thumb down to hold the turn. ANCHOR style: dragging back eases the turn off. FLIP style: changing direction turns the other way straight away. Switch in Settings > Controls.' },
};
const TUT_NEED = 3;
function tutCount(T, key) { return key === 'types' ? T.types.size : (T.c[key] || 0); }
function tutDone(T, i) { const c = TUT[i]; return !c || !c.key || tutCount(T, c.key) >= TUT_NEED; }
function showCard(T, card) { T.cardObj = card; mode = 'tutor'; input.btn = null; input.gestures.clear(); input.steer = null; }
function tutorStep(dt) {
  const L = LEVELS[activeLevel]; if (!L.tutorial || !S.tutor) return;
  const T = S.tutor;
  if (pl.carve && pl.carve !== T.lastCarve) { T.lastCarve = pl.carve; T.c.carve = (T.c.carve || 0) + 1; }
  if (pl.focus && !T.lastFocus) T.c.focus = (T.c.focus || 0) + 1; T.lastFocus = !!pl.focus;
  if (T.obj !== null && !T.objDone && tutDone(T, T.obj)) { T.objDone = true; banner('NICE!', TUT[T.obj].last ? '' : 'Ride on to the next sign', '#7cff6b'); SFX.chime(5); }
  // context cards
  const sub = k => { if (!T.seen[k]) { T.seen[k] = 1; if (TUT_SUB[k].freeze) T.freeze = TUT_SUB[k].freeze; showCard(T, TUT_SUB[k]); return true; } return false; };
  if (T.obj === 4 && stuntsOpen() && !pl.air.start && sub('airA')) return;
  if (T.obj === 4 && stuntsOpen() && pl.air.start && !pl.air.sp && liveOffers(pl.air).length && sub('airB')) return;
  if (T.obj === 5 && pl.st === 'grind' && sub('grind')) return;
  if (T.obj === 6 && pl.wallRide && sub('wall')) return;
  if (T.obj === 8 && pl.st === 'track' && sub('track')) return;
  if (T.obj === 1 && input.steer && sub('strip')) return;
  // next station only once the current objective has been done 3 times
  const next = T.step;
  if (next < TUT.length && pl.z >= L.stations[next] && pl.st !== 'air' && pl.st !== 'track' && pl.st !== 'grind') {
    if (T.obj === null || tutDone(T, T.obj)) { T.step++; T.obj = next; T.objDone = false; showCard(T, TUT[next]); }
    else if (T.nag !== next) { T.nag = next; banner('NOT YET', 'Finish: ' + TUT[T.obj].task + ' (' + tutCount(T, TUT[T.obj].key) + '/' + TUT_NEED + ')', '#ffd23f'); }
  }
}
function tutUnfreeze(kind) { const T = S.tutor; if (T && T.freeze === kind) T.freeze = null; }
function tutFail() { const T = S.tutor; if (T && T.obj === 4) T.fails = (T.fails || 0) + 1; }
function trickHardGeom() { return { x: W - 190 * UI, y: 62 * UI, w: 174 * UI, h: 34 * UI }; }
function showTrickHard() { const T = S.tutor; return T && T.obj === 4 && (T.fails || 0) > 3 && T.types.size < TUT_NEED && !settings.stuntSlow; }
function wrapLines(str, maxW, size) { ctx.font = size + 'px Bangers'; const out = []; let line = ''; for (const w of str.split(' ')) { const t = line ? line + ' ' + w : w; if (ctx.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t; } if (line) out.push(line); return out; }
function drawTutor() {
  drawHUD(0); ctx.fillStyle = 'rgba(15,9,29,0.7)'; ctx.fillRect(0, 0, W, H);
  const T = S.tutor, c = T.cardObj, u = UI, pw = Math.min(W * 0.84, 680 * u), px = W / 2 - pw / 2, size = (c.b.length > 380 ? 13 : 15) * u, lines = wrapLines(c.b, pw - 40 * u, size), ph = 110 * u + lines.length * size * 1.35, py = Math.max(8 * u, H / 2 - ph / 2);
  rrect(px, py, pw, ph, 14 * u); ctx.fillStyle = 'rgba(26,15,36,0.97)'; ctx.fill(); ctx.lineWidth = 3 * u; ctx.strokeStyle = '#ffd23f'; ctx.stroke();
  const idx = TUT.indexOf(c); txt((idx >= 0 ? (idx + 1) + '/' + TUT.length + '  ' : '') + c.t, px + 20 * u, py + 26 * u, 24 * u, '#ffd23f', 'left');
  lines.forEach((l, i) => txt(l, px + 20 * u, py + 56 * u + i * size * 1.35, size, '#fff', 'left', 'Bangers', false));
  const by = py + ph - 46 * u;
  if (c.task) txt((c.freeze ? 'NEXT: ' : 'DO IT ' + TUT_NEED + 'x: ') + c.task.toUpperCase(), px + 20 * u, by + 18 * u, 14 * u, '#7cff6b', 'left');
  if (c.last) { button('LEVEL SELECT', px + pw - 330 * u, by, 150 * u, 36 * u, () => { exitToMenu(); menuPage = 'levels'; levelPage = 0; }, '#7a5cff'); button('KEEP RIDING', px + pw - 170 * u, by, 150 * u, 36 * u, () => { mode = 'play'; }, '#ff3d7f'); }
  else button('GOT IT', px + pw - 150 * u, by, 130 * u, 36 * u, () => { mode = 'play'; }, '#ff3d7f');
  if (!c.freeze) button('SETTINGS', px + pw - (c.last ? 480 : 290) * u, by, 130 * u, 36 * u, () => { openSettings('tutor'); mode = 'pause'; }, '#287f91');
}

/* ================= geometry check (dev) =================
   KU.runGeometryCheck(i) compares the collision heightfield with what is actually drawn:
   - invisible: you collide with a surface that has no visible mesh at that height
   - ghost: a solid-looking mesh sits in the rider's space (0.35-2.6 above the surface) but has no collision
   - buried: rail / track / letter / secret sits inside collision
   Meshes flagged userData.ghostOK (hazards, movers, portals, foliage, etc.) are allowed to overlap the rider. */
function geoSolids() {
  const out = [];
  for (const o of scene.children) { if (!o.visible || o === rig || o.userData.always) continue; o.traverse(m => {
    if (!m.isMesh || !m.visible) return; let q = m; while (q) { if (q.userData && q.userData.ghostOK) return; q = q.parent; }
    const mt = Array.isArray(m.material) ? m.material[0] : m.material; if (!mt || mt.isMeshBasicMaterial || mt.transparent || mt.side === T3.BackSide) return;
    const gp = m.geometry.parameters || {}; if (m.geometry.type === 'CylinderGeometry' && Math.max(gp.radiusTop || 0, gp.radiusBottom || 0) < 0.3) return;
    out.push(m); }); }
  return out;
}
function runGeometryCheck(idx) {
  const prior = activeLevel; if (idx !== undefined) { activeLevel = idx; applyLevelVisibility(); }
  scene.updateMatrixWorld(true);
  const L = LEVELS[activeLevel], b = L.bounds, solids = geoSolids(), rc = new T3.Raycaster(), down = new T3.Vector3(0, -1, 0), o = new T3.Vector3(), issues = {}, add = (kind, x, z, name, d) => { const key = kind + '|' + (name || '?') + '|' + Math.round(x / 8) + ',' + Math.round(z / 8); const e = issues[key] || (issues[key] = { kind, name: name || '?', x: 0, z: 0, n: 0, d: 0 }); e.x += x - (L.ox || 0); e.z += z - (L.oz || 0); e.n++; e.d = Math.max(e.d, d); };
  for (let x = b[0] + 1; x < b[1] - 1; x += 1.5) for (let z = b[2] + 1; z < b[3] - 1; z += 1.5) {
    const [h, sh] = hInfo(x, z);
    rc.set(o.set(x, h + 0.25, z), down); rc.far = 400; const hit = rc.intersectObjects(solids, false)[0], vis = hit ? hit.point.y : 0;
    if (h - vis > 0.6) add('invisible', x, z, sh && sh.name, h - vis);
    rc.set(o.set(x, h + 2.6, z), down); rc.far = 2.25; const g = rc.intersectObjects(solids, false)[0];
    if (g && g.point.y > h + 0.35) add('ghost', x, z, g.object.geometry.type, g.point.y - h);
  }
  for (const r of ACT.rails) for (let t = 0.1; t < 0.95; t += 0.2) { const x = r.a[0] + r.d[0] * t, y = r.a[1] + r.d[1] * t, z = r.a[2] + r.d[2] * t; if (Hgt(x, z) > y + 0.05) add('buried rail', x, z, r.name, Hgt(x, z) - y); }
  for (const k of ACT.tracks) for (let i = 0; i <= k.n; i += 2) { const p = k.P[i], U = k.U[i], bx = p.x + U.x * 0.6, by = p.y + U.y * 0.6, bz = p.z + U.z * 0.6; if (Hgt(bx, bz) > by + 0.1) add('buried track', bx, bz, k.name, Hgt(bx, bz) - by); }
  const list = Object.values(issues).map(e => ({ kind: e.kind, name: e.name, at: [Math.round(e.x / e.n), Math.round(e.z / e.n)], cells: e.n, depth: +e.d.toFixed(2) })).sort((a, c) => c.cells - a.cells);
  if (idx !== undefined) { activeLevel = prior; applyLevelVisibility(); }
  return { level: L.name, issues: list };
}

/* ================= tuning stats =================
   Every run records what happened (tricks, special attempts by type/difficulty, grind lengths + why they ended,
   focus release timing, bails, hazard knocks, kicks). Pause → EXPORT STATS shows it as JSON to copy and paste back
   for tuning. The last 30 runs are kept in localStorage. */
const STATS_KEY = 'ku_stats_v1', DIFF_NAMES = ['easy', 'tricky', 'hard'];
function newStats() { return { t0: Date.now(), level: LEVELS[activeLevel].name, mode: gameMode, tricks: {}, specials: {}, grinds: [], focus: [], bails: {}, knocks: {}, kicks: [0, 0], wasted: 0, offAngle: 0, landed: 0, maxCombo: 0, jumps: [0, 0, 0] }; }
function st() { if (S && !S.stats && mode !== 'title') S.stats = newStats(); return S && S.stats; }
function statInc(group, key, n) { const s = st(); if (s) s[group][key] = (s[group][key] || 0) + (n || 1); }
function statsSummary(s) {
  const r = Object.assign({}, s); r.secs = Math.round((Date.now() - s.t0) / 1000); r.score = S.score | 0; delete r.t0;
  r.when = new Date(s.t0).toISOString().slice(0, 16);
  const g = s.grinds; r.grindSummary = g.length ? { n: g.length, avgSecs: +(g.reduce((a, q) => a + q.d, 0) / g.length).toFixed(2), maxSecs: +Math.max(...g.map(q => q.d)).toFixed(2), byEnd: g.reduce((a, q) => (a[q.end] = (a[q.end] || 0) + 1, a), {}) } : null;
  r.grinds = g.slice(-40); const f = s.focus; r.focusSummary = f.length ? { tries: f.length, hits: f.filter(q => q[1]).length, early: f.filter(q => q[0] < 0).length, late: f.filter(q => q[0] > FOCUS_PERF).length } : null; r.focus = f.slice(-40);
  r.kicks = { n: s.kicks[0], avgStrength: s.kicks[0] ? +(s.kicks[1] / s.kicks[0]).toFixed(2) : 0 }; r.jumpTiers = { hop: s.jumps[0], air: s.jumps[1], bigAir: s.jumps[2] };
  return r;
}
function statsLoad() { try { return JSON.parse(localStorage.getItem(STATS_KEY)) || { runs: [] }; } catch (e) { return { runs: [] }; } }
function statsSave() {
  const s = st(); if (!s || s.saved || (Date.now() - s.t0) < 8000) return; s.saved = true;
  const db = statsLoad(); db.runs.push(statsSummary(s)); while (db.runs.length > 30) db.runs.shift();
  try { localStorage.setItem(STATS_KEY, JSON.stringify(db)); } catch (e) {}
}
function exportStats() {
  const db = statsLoad(), cur = st() ? statsSummary(st()) : null;
  const out = { app: 'KnuckleUp', version: typeof CURRENT_VERSION !== 'undefined' ? CURRENT_VERSION : '?', exported: new Date().toISOString(), screen: [W | 0, H | 0, DPR], settings, current: cur, savedRuns: db.runs };
  statsPanel(JSON.stringify(out, null, 1));
}
function statsPanel(text) {
  let el = document.getElementById('ku-stats');
  if (!el) {
    el = document.createElement('section'); el.id = 'ku-stats';
    el.style.cssText = 'position:fixed;z-index:31;left:50%;top:50%;transform:translate(-50%,-50%);width:min(92vw,680px);padding:14px;background:rgba(23,16,42,.97);border:3px solid #3df5ff;border-radius:14px;color:#fff;font:18px Bangers,sans-serif;letter-spacing:1px;pointer-events:auto';
    el.innerHTML = '<strong>TUNING STATS</strong><div id="ku-stats-msg" style="font:12px sans-serif;margin:4px 0 8px">Copy this and paste it to Claude. Includes this run and your last 30 saved runs.</div><textarea id="ku-stats-text" readonly style="width:100%;height:38vh;box-sizing:border-box;font:11px monospace;background:#0f0a1d;color:#cfe;border:1px solid #3df5ff55;border-radius:8px;padding:6px"></textarea><div id="ku-stats-btns" style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap"></div>';
    document.body.appendChild(el);
    const btns = el.querySelector('#ku-stats-btns'), ta = el.querySelector('#ku-stats-text'), msg = el.querySelector('#ku-stats-msg');
    const mk = (label, col, fn) => { const b = document.createElement('button'); b.textContent = label; b.style.cssText = 'font:18px Bangers,sans-serif;letter-spacing:1px;padding:8px 14px;border-radius:10px;border:3px solid #1a0f24;color:#fff;background:' + col; b.onclick = fn; btns.appendChild(b); return b; };
    mk('COPY', '#ff3d7f', () => { let ok = false; ta.focus(); ta.select(); try { ok = document.execCommand('copy'); } catch (e) {} if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(ta.value).then(() => { msg.textContent = 'Copied! Paste it into your chat.'; }, () => {}); msg.textContent = ok ? 'Copied! Paste it into your chat.' : 'Select all the text and copy it manually.'; });
    if (navigator.share) mk('SHARE', '#287f91', () => { navigator.share({ title: 'KnuckleUp stats', text: ta.value }).catch(() => {}); });
    mk('CLEAR SAVED RUNS', '#65527f', () => { try { localStorage.removeItem(STATS_KEY); } catch (e) {} msg.textContent = 'Saved runs cleared.'; });
    mk('CLOSE', '#a83255', () => { el.hidden = true; });
  }
  el.hidden = false; el.querySelector('#ku-stats-text').value = text;
}
/* hazards knock you about instead of ending the run: combo lost, speed cut, brief invulnerability, hand shakes it off */
function knock(why, nx, nz) {
  statInc('knocks', why); loseCombo(why); pl.hurt = 1.1; pl.invuln = 3; flash(why.toUpperCase(), '#ff9d9d'); SFX.bonk(); shake = 0.25; hitstop = 0.06;
  if (pl.st === 'track') { const f = trackFrame(pl.tk.k, pl.tk.s, TF); pl.tk = null; pl.trackE = null; pl.trackCd = 0.8; pl.st = 'ground'; takeoff(f.t.x * 4 + f.u.x * 2, f.t.y * 4 + f.u.y * 2, f.t.z * 4 + f.u.z * 2, null); }
  else if (pl.st === 'grind') { pl.gEnd = 'hazard'; const r = pl.rail; endGrind(); pl.railCd = 0.8; pl.st = 'ground'; takeoff(r.u[0] * pl.rv * 0.4, 2.5, r.u[2] * pl.rv * 0.4, null); }
  else if (pl.st === 'air') { pl.vx = pl.vx * 0.35 + (nx || 0) * 4; pl.vz = pl.vz * 0.35 + (nz || 0) * 4; if (pl.air) { pl.air.queue = []; pl.air.cur = null; pl.air.sp = null; } }
  else { pl.v *= 0.3; if (nx !== undefined) { pl.x += nx * 0.8; pl.z += nz * 0.8; } }
}
function hopOffRail(dx) { // swipe away from the rail to step off cleanly when the balance targets get too much
  const r = pl.rail, [fx, fz] = fdir(camS.a), side = dx >= 0 ? 1 : -1; pl.gEnd = 'hop'; endGrind(); pl.railCd = 0.7; pl.st = 'ground';
  takeoff(r.u[0] * pl.rv * 0.85 - fz * side * 3.5, 3.2, r.u[2] * pl.rv * 0.85 + fx * side * 3.5, null); flash('HOP OFF', '#3df5ff'); SFX.pop();
}

/* ================= camera + rig sync ================= */
const camS = { x: 0, y: 3, z: 0, a: 0, fov: 66 };
// camera occlusion: big opaque level meshes (rebuilt per level) + a heightfield march; returns the clear fraction of the way to the camera
var camOcc = camOcc || [], _cray = new T3.Raycaster(), _cro = new T3.Vector3(), _crd = new T3.Vector3();
function buildCamOccluders() {
  if (!camOcc) camOcc = [];
  camOcc.length = 0;
  for (const o of scene.children) {
    if (!o.isMesh || o.userData.lvl !== activeLevel || o.userData.noOcc || o === rig) continue; const m = o.material;
    if (!m || Array.isArray(m) || m.transparent || m.wireframe || m.side === T3.BackSide || o.userData.ghostOK && !o.userData.occ) continue;
    const g = o.geometry; if (!g.boundingSphere) g.computeBoundingSphere(); if (g.boundingSphere.radius * Math.max(o.scale.x, o.scale.y, o.scale.z) < 1.2) continue;
    if (g.type === 'PlaneGeometry' && Math.abs(o.rotation.x + Math.PI / 2) < 0.01) continue; // floors
    camOcc.push(o);
  }
}
function camClear(px, py, pz, tx, ty, tz) {
  const dx = tx - px, dy = ty - py, dz = tz - pz, L = Math.hypot(dx, dy, dz); if (L < 0.05) return 1; let f = 1;
  for (let i = 1; i <= 16; i++) { const t = i / 16; if (Hgt(px + dx * t, pz + dz * t) > py + dy * t - 0.3) { f = (i - 1) / 16; break; } }
  _cro.set(px, py, pz); _crd.set(dx / L, dy / L, dz / L); _cray.set(_cro, _crd); _cray.near = 0.25; _cray.far = L * f + 0.4;
  const hit = _cray.intersectObjects(camOcc, false)[0]; if (hit) f = Math.min(f, (hit.distance - 0.4) / L);
  return clamp(f, 0.12, 1);
}
function travelAngle() {
  if (pl.st === 'air') { const h = Math.hypot(pl.vx, pl.vz); return h > 1.5 ? Math.atan2(pl.vx, pl.vz) : null; }
  if (pl.st === 'grind') return Math.atan2(pl.rail.u[0] * pl.rv, pl.rail.u[2] * pl.rv);
  if (pl.st === 'track') return Math.abs(TF.t.y) < 0.95 ? Math.atan2(TF.t.x, TF.t.z) : null;
  if (pl.st === 'ground') return Math.abs(pl.v) > 0.8 ? pl.fa + (pl.v < 0 ? Math.PI : 0) : pl.fa;
  return null;
}
const _cu = new T3.Vector3(0, 1, 0), _cl = new T3.Vector3(), _cp = new T3.Vector3();
function updateCam(dt, snap) {
  if (pl.st === 'grind' && pl.rail && pl.rail.cine) { // set-piece shot: pull way back and high
    const c = pl.rail.cine, k = snap ? 1 : 1 - Math.exp(-dt * 2.2);
    camS.x = lerp(camS.x, c.pos[0], k); camS.y = lerp(camS.y, c.pos[1], k); camS.z = lerp(camS.z, c.pos[2], k); camera.position.set(camS.x, camS.y, camS.z);
    camera.up.set(0, 1, 0); _cu.set(0, 1, 0); camS.fov = lerp(camS.fov, 52, k); camera.fov = camS.fov; camera.updateProjectionMatrix();
    camera.lookAt(lerp(c.look[0], pl.x, 0.4), lerp(c.look[1], pl.y, 0.4), lerp(c.look[2], pl.z, 0.4)); return;
  }
  if (pl.st === 'track' && pl.tk) { // ride the ribbon: camera rolls with the surface, JSRF-style
    const f = trackFrame(pl.tk.k, pl.tk.s, TF), dist = 1.6 + clamp(pl.tk.v / 14, 0, 0.7);
    _cp.copy(f.p).addScaledVector(f.r, pl.tk.lat * 0.6).addScaledVector(f.t, -dist).addScaledVector(f.u, 1.0).addScaledVector(f.r, 0.35);
    const k = snap ? 1 : 1 - Math.exp(-dt * 10); camS.x = lerp(camS.x, _cp.x, k); camS.y = lerp(camS.y, _cp.y, k); camS.z = lerp(camS.z, _cp.z, k);
    if (Math.abs(f.t.y) < 0.95) camS.a = Math.atan2(f.t.x, f.t.z);
    _cu.lerp(f.u, snap ? 1 : 1 - Math.exp(-dt * 6)).normalize(); camera.up.copy(_cu);
    camS.fov = lerp(camS.fov, 64 + clamp(pl.tk.v, 0, 20) * 0.5, 1 - Math.exp(-dt * 3)); camera.fov = camS.fov; camera.updateProjectionMatrix();
    const sh = shake * 0.25; camera.position.set(camS.x + rand(-sh, sh), camS.y + rand(-sh, sh), camS.z + rand(-sh, sh));
    _cl.set(pl.x, pl.y, pl.z).addScaledVector(f.t, 1.0).addScaledVector(f.u, 0.4); camera.lookAt(_cl); return;
  }
  const wr = pl.st === 'air' && pl.wallRide; _cl.set(0, 1, 0); if (wr) { if (wr.axis === 'x') _cl.x += wr.normal * 0.45; else _cl.z += wr.normal * 0.45; _cl.normalize(); }
  _cu.lerp(_cl, snap ? 1 : 1 - Math.exp(-dt * 4)).normalize(); camera.up.copy(_cu);
  const ta = travelAngle(); if (ta !== null) camS.a += wrapA(ta - camS.a) * (snap ? 1 : 1 - Math.exp(-dt * (pl.st === 'air' ? 1.2 : 3)));
  const CD = CAM_DIST[settings.camDist], CA = CAM_ANGLE[settings.camAngle], CP = { look: CA.look }, spd0 = pl.st === 'air' ? Math.hypot(pl.vx, pl.vz) : Math.abs(pl.v || 0);
  const dist = CD.D * Math.cos(CA.e) + clamp(spd0 / 14, 0, 0.55) * CD.k + stuntK * (0.35 + clamp(spd0 / 18, 0, 1) * 0.9), hgt = CD.D * Math.sin(CA.e) + (pl.st === 'air' ? 0.35 : 0) + stuntK * 0.3;
  // side: back of hand (default 3/4 view), palm side, or auto = swing to the outside of sustained turns
  if (dt > 0) { const tr = wrapA(pl.fa - (camS.lastFa === undefined ? pl.fa : camS.lastFa)) / dt; camS.turn = lerp(camS.turn || 0, tr, 1 - Math.exp(-dt * 3)); } camS.lastFa = pl.fa;
  let sideT = settings.camSide === 'palm' ? 0.32 : -0.32; if (settings.camSide === 'auto') { if (Math.abs(camS.turn || 0) > 0.7) camS.autoSide = camS.turn > 0 ? 0.32 : -0.32; sideT = camS.autoSide || -0.32; }
  camS.side = snap || camS.side === undefined ? sideT : lerp(camS.side, sideT, 1 - Math.exp(-dt * 1.8));
  const CAM_SIDE = camS.side;
  let tx = pl.x - Math.sin(camS.a + CAM_SIDE) * dist, tz = pl.z - Math.cos(camS.a + CAM_SIDE) * dist, ty = pl.y + hgt;
  if (pl.vert && pl.vertN) { tx = pl.x - pl.vertN[0] * 8.5; tz = pl.z - pl.vertN[1] * 8.5; ty = pl.y + 0.5; }
  const cb=levelBounds(); tx = clamp(tx, cb[0]+1, cb[1]-1); tz = clamp(tz, cb[2]+1, cb[3]-1);
  // small steps: lift over them. Tall walls: leave the camera low and let the occlusion test pull it in front of the wall instead of perching on top
  { const gh = Hgt(tx, tz) + 1.0; if (gh > ty && gh - ty < 2.6) ty = gh; }
  { const ox_ = pl.x, oy_ = pl.y + 0.7, oz_ = pl.z, f = camClear(ox_, oy_, oz_, tx, ty, tz);
    camS.occ = camS.occ === undefined || snap ? f : (f < camS.occ ? lerp(camS.occ, f, 1 - Math.exp(-dt * 30)) : lerp(camS.occ, f, 1 - Math.exp(-dt * 2.5)));
    const o = camS.occ; tx = ox_ + (tx - ox_) * o; tz = oz_ + (tz - oz_) * o; ty = oy_ + (ty - oy_) * o + (1 - o) * 0.9; ty = Math.max(ty, Hgt(tx, tz) + 0.5); }
  const k = snap ? 1 : 1 - Math.exp(-dt * (pl.vert ? 4 : 16));
  camS.x = lerp(camS.x, tx, k); camS.z = lerp(camS.z, tz, k); camS.y = lerp(camS.y, ty, snap ? 1 : 1 - Math.exp(-dt * 4));
  camS.y = Math.max(camS.y, Hgt(camS.x, camS.z) + 0.45); // smoothing lag must never park the lens inside a ramp or box
  const sp = pl.st === 'air' ? Math.hypot(pl.vx, pl.vy, pl.vz) : Math.abs(pl.v || 0);
  camS.fov = lerp(camS.fov, 60 + clamp(sp, 0, 18) * 0.45 - (1 - tscale) * 9, 1 - Math.exp(-dt * 3));
  camera.fov = camS.fov; camera.updateProjectionMatrix();
  const sh = shake * 0.25;
  camera.position.set(camS.x + rand(-sh, sh), camS.y + rand(-sh, sh), camS.z + rand(-sh, sh));
  camera.lookAt(pl.x + Math.sin(camS.a) * 0.9, pl.y + (pl.vert ? 0.2 : CP.look), pl.z + Math.cos(camS.a) * 0.9);
}
const _fo = new T3.Vector3(), _n = new T3.Vector3(), _f = new T3.Vector3(), _r = new T3.Vector3(), _qa = new T3.Quaternion(), _qs = new T3.Quaternion();
function syncRig(dt, P) {
  updateTrail(dt);
  rig.position.set(pl.x, pl.y, pl.z);
  // up vector: ground normal on the ground, drifting to world-up in the air; vertical on vert airs
  let fOver = null;
  if (pl.st === 'ground' || pl.st === 'bail') { const g = grad(pl.x, pl.z); _n.set(-g[0], 1, -g[1]).normalize(); }
  else if (pl.st === 'track' && pl.tk) { const f = trackFrame(pl.tk.k, pl.tk.s, TF); _n.copy(f.u); fOver = _fo.copy(f.t); }
  else if (pl.st === 'air' && pl.wallRide) { const wr = pl.wallRide; if (wr.axis === 'x') _n.set(wr.normal, 0.15, 0); else _n.set(0, 0.15, wr.normal); _n.normalize(); fOver = _fo.set(pl.vx, pl.vy * 0.6, pl.vz); if (fOver.lengthSq() < 0.01) fOver = null; else fOver.normalize(); }
  else if (pl.st === 'air' && pl.vert && pl.vertN) _n.set(-pl.vertN[0], 0.05, -pl.vertN[1]).normalize();
  else _n.set(0, 1, 0);
  pl.up.lerp(_n, 1 - Math.exp(-dt * (pl.st === 'air' && !pl.wallRide ? 2.6 : 18))).normalize(); // freefall rights the board gradually
  const [fx, fz] = fdir(pl.fa);
  if (fOver) _f.copy(fOver); else if (pl.st === 'air' && pl.vert) _f.set(0, 1, 0); else _f.set(fx, 0, fz);
  _f.addScaledVector(pl.up, -_f.dot(pl.up)).normalize();
  _r.crossVectors(pl.up, _f).normalize();
  _m.makeBasis(_r, pl.up, _f); _qa.setFromRotationMatrix(_m);
  if (pl.st === 'air' && pl.vert) { _qs.setFromAxisAngle(_up, pl.spinTot); _qa.premultiply(_qs); }
  rig.quaternion.slerp(_qa, snapRig ? 1 : 1 - Math.exp(-dt * 20)); snapRig = false;
  shadow.position.set(pl.x, Hgt(pl.x, pl.z) + 0.03, pl.z); const ha = clamp(1 - (pl.y - Hgt(pl.x, pl.z)) / 8, 0.3, 1); shadow.scale.set(ha, ha, ha);
  // pose
  const pose = Object.assign({ hipY: 0.77 - pl.crouch * 0.24 + Math.pow(1 - beatPhase(), 3) * 0.015, push: pl.pushT, gait: pl.st === 'ground' ? clamp(Math.abs(pl.v)/4,0,1) : 0, gaitPhase: clock*(5+Math.abs(pl.v)*1.5) }, P);
  if (pl.st === 'air' && !P.roll && !P.yaw && !P.pitch) pose.hipY = 0.68;
  // in the air the thumb clamps the board to the finger-legs (like a skater's grab) unless the board is flipping away
  const flipping = P.roll || P.yaw || P.pitch || (P.tips || 0) > 0.05 || P.splay || P.tri || P.curlF || P.curlB;
  const gT = pl.st === 'air' && pl.airT > 0.1 && !flipping ? 1 : 0;
  grabW += (gT - grabW) * (1 - Math.exp(-dt * (gT ? 9 : 22))); pose.grab = grabW;
  pose.lean = pl.carve ? clamp(pl.carve.rate * 0.12, -0.25, 0.25) : input.steer ? clamp(-input.steer.val * 0.22, -0.25, 0.25) : 0;
  if (pl.st === 'grind') { pose.hipY = 0.5; if (pl.grindName === 'Boardslide') pose.yaw = Math.PI / 2; }
  if (pl.st === 'bail' && pl.bail) {
    const b = pl.bail; applyPose({ hipY: 0.6, tips: 1, splay: 0.6 }, dt);
    boardPivot.position.copy(b.bp); boardPivot.rotation.copy(b.rot);
    handBody.position.add(b.fp); handBody.rotation.x += b.fr; handBody.rotation.z += b.fr * 0.5;
    return;
  }
  if (pl.st === 'track') pose.gait = clamp(pl.v / 6, 0, 1);
  applyPose(pose, dt);
  if (pl.hurt > 0) { const k = pl.hurt / 1.1, w = clock * 38; handBody.rotation.x += Math.sin(w) * 0.32 * k; handBody.rotation.z += Math.sin(w * 1.3 + 1) * 0.22 * k; handBody.position.y += Math.abs(Math.sin(w * 0.5)) * 0.06 * k; handBody.updateMatrix(); }
}
let snapRig = true, grabW = 0;

/* ================= HUD ================= */
const OUT = '#1a0f24';
function rrect(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
function txt(s, x, y, size, col, align, font, stroke) {
  ctx.font = size + 'px ' + (font || 'Bangers'); ctx.textAlign = align || 'left'; ctx.textBaseline = 'middle';
  if (stroke !== false) { ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(3, size * 0.16); ctx.strokeStyle = OUT; ctx.strokeText(s, x, y); }
  ctx.fillStyle = col; ctx.fillText(s, x, y);
}
const QNAME = {};
let stuntK = 0;
function drawHUD(dt) {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.clearRect(0, 0, W, H);
  const u = UI, pulse = Math.pow(1 - beatPhase(), 5), stunting = mode === 'play' && stuntsOpen();
  stuntK += ((stunting ? 1 : 0) - stuntK) * (1 - Math.exp(-(dt || 0.016) * 6));
  if (stuntK > 0.02) { const gr = ctx.createRadialGradient(W / 2, H / 2, MIN * 0.3, W / 2, H / 2, Math.max(W, H) * 0.72); gr.addColorStop(0, 'rgba(10,6,24,0)'); gr.addColorStop(1, `rgba(10,6,24,${0.62 * stuntK})`); ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H); }
  // speed lines
  const sp = pl.st === 'air' ? Math.hypot(pl.vx, pl.vz) : Math.abs(pl.v || 0);
  if (sp > 10) { ctx.strokeStyle = `rgba(255,255,255,${clamp((sp - 10) / 10, 0, 0.5)})`; ctx.lineWidth = 2; ctx.beginPath(); for (let i = 0; i < 14; i++) { const a = rand(0, TAU), r0 = MIN * rand(0.45, 0.6); ctx.moveTo(W / 2 + Math.cos(a) * r0, H / 2 + Math.sin(a) * r0); ctx.lineTo(W / 2 + Math.cos(a) * r0 * 1.6, H / 2 + Math.sin(a) * r0 * 1.6); } ctx.stroke(); }
  if (stuntsOpen()) drawPrompts();
  if (!stunting) {
  txt(fmt(S.score), 16 * u, 30 * u, 34 * u, '#fff');
  txt('BEST ' + fmt(Math.max(best, S.score)), 18 * u, 56 * u, 14 * u, '#ffd23f');
  if(gameMode==='timed'){const tl=Math.max(0,Math.ceil(S.time));txt(Math.floor(tl/60)+':'+String(tl%60).padStart(2,'0'),W/2-118*u,28*u,(30+pulse*4)*u,S.time<10?'#ff3d7f':'#fff','center');}else txt('FREE ROAM',W/2-118*u,28*u,25*u,'#7cff6b','center');
  const bi = AU.on ? Math.floor((AU.ctx.currentTime - AU.t0) / BEAT) % 4 : 0;
  for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(W / 2 - 118 * u + (i - 1.5) * 14 * u, 52 * u, (i === bi ? 4.5 : 3) * u, 0, TAU); ctx.fillStyle = i === bi ? '#ff3d7f' : '#fff6'; ctx.fill(); }
  let lx = W - 200 * u; S.letters.forEach(L => { txt(L.c, lx, 30 * u, 26 * u, L.got ? '#ffd23f' : '#ffffff40', 'center', 'Bangers', L.got); lx += 22 * u; });
  if (ACT.secrets.length) { const f = ACT.secrets.filter(q => S.found[q.name]).length; txt('SECRETS ' + f + '/' + ACT.secrets.length, W - 200 * u - 11 * u, 54 * u, 12 * u, f ? '#ffd23f' : '#ffffff88', 'left', 'Bangers', false); }
  // Dedicated pause button with a clear hit target (inPause uses this same corner).
  rrect(W-58*u,8*u,48*u,44*u,8*u); ctx.fillStyle='rgba(26,15,36,0.9)'; ctx.fill(); ctx.lineWidth=2*u; ctx.strokeStyle='#ffd23f'; ctx.stroke();
  ctx.fillStyle='#fff'; ctx.globalAlpha=0.9; rrect(W-44*u,17*u,8*u,26*u,2*u); ctx.fill(); rrect(W-29*u,17*u,8*u,26*u,2*u); ctx.fill(); ctx.globalAlpha=1;
  txt(Math.round(sp * 3) + ' km/h*', 18 * u, stripOn() ? 20 * u + 50 * u : H - 20 * u, 14 * u, '#fff8', 'left', 'Bangers', false);
  }
  // combo
  if (S.combo && S.combo.entries.length && !stunting) {
    const names = S.combo.entries.map(e => e.name); let line = names.slice(-4).join(' + '); if (names.length > 4) line = '... + ' + line;
    const cy = pl.st === 'air' ? 80 * u : H - 150 * u;
    txt(line, W / 2, cy, 17 * u, '#fff', 'center');
    txt(fmt(comboBase()) + ' × ' + comboMult(), W / 2, cy + 28 * u, (28 + pulse * 3) * u, '#ffd23f', 'center');
  }
  // flashes (trick names) + popups
  let k = 0;
  for (const p of S.popups) {
    p.t += dt; const a = clamp((p.flash ? 0.9 : 1.6) - p.t, 0, 1), s = 1 + 0.5 * (1 - ease(p.t / 0.18)); ctx.globalAlpha = a;
    if (p.flash) txt(p.big, W / 2, H * 0.36 - p.t * 30 * u, 26 * u * s, p.col, 'center');
    else { txt(p.big, W / 2, H * 0.4 + k * 46 * u, 36 * u * s, p.bad ? '#ff3d7f' : '#7cff6b', 'center'); if (p.small) txt(p.small, W / 2, H * 0.4 + 30 * u + k * 46 * u, 20 * u, p.bad ? '#fff' : '#ffd23f', 'center'); k++; }
    ctx.globalAlpha = 1;
  }
  S.popups = S.popups.filter(p => p.t < (p.flash ? 0.9 : 1.6));
  if (S.banners.length && !stunting) {
    const b = S.banners[0]; b.t += dt; const y = 108 * u - 90 * u * (1 - ease(b.t / 0.25)) - (b.t > 2.2 ? 120 * u * ease((b.t - 2.2) / 0.3) : 0);
    ctx.save(); ctx.translate(W / 2, y); ctx.rotate(-0.03); rrect(-170 * u, -26 * u, 340 * u, 56 * u, 10 * u); ctx.fillStyle = OUT; ctx.fill();
    txt(b.big, 0, -6 * u, 28 * u, b.col, 'center'); txt(b.small, 0, 17 * u, 14 * u, '#fff', 'center', 'Bangers', false); ctx.restore();
    if (b.t > 2.5) S.banners.shift();
  }
  // Right-thumb jump button: bottom right, stacked with KICK and 180.
  if (pl.st !== 'air' || pl.wallRide) {
    const B = btnGeom(), held = !!input.btn, ch = held ? clamp((clock - (pl.btnT0 || clock)) / CHARGE_T, 0, 1) : 0;
    const hd = held ? clock - (pl.btnT0 || clock) : 0, cd = clock - focusEnd < FOCUS_CD, inWin = held && !cd && hd >= CHARGE_T && hd <= CHARGE_T + FOCUS_PERF, over = held && hd > CHARGE_T + FOCUS_PERF;
    const lipLive = (pl.st === 'ground' && lipWindow()) || (pl.st === 'grind' && railLipWindow()); if (lipLive) { ctx.beginPath(); ctx.arc(B.x, B.y, B.r * 1.3, 0, TAU); ctx.lineWidth = 6 * u; ctx.strokeStyle = '#ff3df0'; ctx.stroke(); txt('TAP!', B.x, B.y - B.r - 14 * u, 15 * u, '#ff3df0', 'center'); }
    ctx.beginPath(); ctx.arc(B.x, B.y, B.r * (held ? 0.92 : 1), 0, TAU); ctx.fillStyle = inWin ? '#ffd23fee' : held ? '#ff3d7fcc' : '#ff3d7f88'; ctx.fill(); ctx.lineWidth = 5; ctx.strokeStyle = OUT; ctx.stroke();
    if (ch > 0) { ctx.beginPath(); ctx.arc(B.x, B.y, B.r + 7 * u, -Math.PI / 2, -Math.PI / 2 + TAU * ch); ctx.lineWidth = 7 * u; ctx.strokeStyle = inWin ? '#ffd23f' : over ? '#ffffff' : '#3df5ff'; ctx.stroke(); }
    if (inWin) { const k = (hd - CHARGE_T) / FOCUS_PERF; ctx.globalAlpha = 1 - k; ctx.beginPath(); ctx.arc(B.x, B.y, B.r * (1.25 + k * 0.8), 0, TAU); ctx.lineWidth = 6 * u; ctx.strokeStyle = '#ffd23f'; ctx.stroke(); ctx.globalAlpha = 1; }
    if (held && cd && ch >= 1) txt('FOCUS COOLING', B.x, B.y + B.r + 22 * u, 10 * u, '#ffffffaa', 'center', 'Bangers', false);
    txt(inWin ? 'NOW!' : held ? (over ? 'MAX' : 'HOLD') : 'JUMP', B.x, B.y + 2, (held ? 18 : 22) * u, inWin ? OUT : '#fff', 'center', 'Bangers', !inWin);
    if (S.jumps < 4 && !held && S.seenKick) txt('HOLD JUMP bottom right · FLICK UP to kick · AIR: use both thumbs', W / 2, stripOn() ? H - 140 * u : H - 42 * u, 13 * u, '#fff', 'center', 'Bangers', false);
  }
  if (settings.turnBtn && pl.st === 'ground' && !stunting) { const T = turnGeom(); ctx.beginPath(); ctx.arc(T.x, T.y, T.r, 0, TAU); ctx.fillStyle = pl.turn180 ? '#3df5ffcc' : '#3df5ff66'; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = OUT; ctx.stroke(); txt('180', T.x, T.y + 1, 17 * u, '#fff', 'center'); }
  if (settings.kickBtn && (pl.st === 'ground' || pl.st === 'track') && !stunting) { const K = kickGeom(); ctx.beginPath(); ctx.arc(K.x, K.y, K.r * (pl.pushT >= 0 ? 0.9 : 1), 0, TAU); ctx.fillStyle = '#7cff6b88'; ctx.fill(); ctx.lineWidth = 5; ctx.strokeStyle = OUT; ctx.stroke(); txt('KICK', K.x, K.y + 2, 20 * u, '#fff', 'center'); }
  if (stripOn() && !stunting) { const g = stripGeom(), cx = g.x + g.w / 2, v = input.steer ? input.steer.val : 0;
    rrect(g.x, g.y, g.w, g.h, g.h / 2); ctx.fillStyle = 'rgba(26,15,36,0.45)'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#3df5ff88'; ctx.stroke();
    if (v) { const w = g.w / 2 * Math.abs(v); ctx.fillStyle = Math.abs(v) > 0.7 ? '#ff8c42cc' : '#3df5ffaa'; ctx.fillRect(v > 0 ? cx : cx - w, g.y + 6 * u, w, g.h - 12 * u); }
    ctx.fillStyle = '#ffffffaa'; ctx.fillRect(cx - 1.5, g.y + 4 * u, 3, g.h - 8 * u);
    if (input.steer) { ctx.beginPath(); ctx.arc(clamp(input.steer.x || input.steer.x0, g.x, g.x + g.w), g.y + g.h / 2, g.h * 0.42, 0, TAU); ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = OUT; ctx.stroke(); }
    txt('◀ STEER ▶  ' + (settings.stripMode === 'flip' ? 'FLIP' : 'ANCHOR'), cx, g.y - 9 * u, 11 * u, '#ffffffaa', 'center', 'Bangers', false); }
  // flow meter (rapid swipes)
  if (pl.flow > 0 && !stunting) { const up = stripOn() ? 84 * u : 0; for (let i = 0; i < FLOW_MAX; i++) { ctx.fillStyle = i < pl.flow ? (pl.flow >= FLOW_MAX ? '#ffd23f' : '#7cff6b') : '#ffffff30'; rrect(18 * u + i * 13 * u, H - 62 * u - up, 10 * u, 16 * u, 3 * u); ctx.fill(); } txt('FLOW', 18 * u, H - 74 * u - up, 13 * u, '#7cff6b', 'left'); }
  // speed lines: streaks from the screen edges once you're really moving
  { const spd = pl.st === 'air' ? Math.hypot(pl.vx, pl.vz) : pl.st === 'track' && pl.tk ? pl.tk.v : pl.st === 'grind' ? Math.abs(pl.rv) : Math.abs(pl.v || 0), a = clamp((spd - 13) / 10, 0, 0.5);
    if (a > 0.02 && !stunting && mode === 'play') { ctx.save(); ctx.lineCap = 'round'; for (let i = 0; i < 22; i++) { const ang = i * 2.39996 + Math.floor(clock * 9 + i * 0.37) * 1.7, ph = ((clock * 2.6 + i * 0.137) % 1), cx = W / 2, cy = H * 0.52, R0 = Math.max(W, H) * (0.36 + ph * 0.32), R1 = R0 + Math.max(W, H) * (0.08 + a * 0.18);
      ctx.globalAlpha = a * (1 - ph) * 0.9; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = (2 + (i % 3)) * u; ctx.beginPath(); ctx.moveTo(cx + Math.cos(ang) * R0, cy + Math.sin(ang) * R0 * 0.62); ctx.lineTo(cx + Math.cos(ang) * R1, cy + Math.sin(ang) * R1 * 0.62); ctx.stroke(); } ctx.restore(); } }
  // focus vignette
  if (tscale < 0.92) { const a = clamp((1 - tscale) * 1.1, 0, 0.8), gr = ctx.createRadialGradient(W / 2, H / 2, MIN * 0.25, W / 2, H / 2, Math.max(W, H) * 0.7); gr.addColorStop(0, 'rgba(61,245,255,0)'); gr.addColorStop(1, `rgba(20,10,60,${a})`); ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H); txt(pl.showFocus ? 'SPECIAL · TAP TO RESUME' : 'FOCUS', W / 2, H - 18 * u, 18 * u, '#ffd23f', 'center'); }
  if (stunting) {} else if (!S.seenKick) { ctx.globalAlpha = 0.6 + 0.4 * Math.sin(clock * 5); txt(settings.swipeMode === 'split' ? 'SWIPE UP TO KICK  ·  DRAG THE STRIP TO STEER' : 'SWIPE UP TO KICK  ·  ANGLE IT TO TURN', W / 2, H * 0.27, 20 * u, '#fff', 'center'); const ay = H * 0.75 - ((clock * 1.5) % 1) * 70 * u; txt('⇧', W * 0.78, ay, 46 * u, '#ffd23f', 'center'); ctx.globalAlpha = 1; }
  if (pl.st === 'grind') { drawGrindBalance(); txt('TAP THE TARGETS · SWIPE AWAY TO HOP OFF · JUMP TO POP', W / 2, H - 24 * u, 13 * u, '#fff', 'center'); }
  if (S.tutor && S.tutor.obj !== null && !stunting) { const c = TUT[S.tutor.obj]; if (c.task) txt((S.tutor.objDone ? '✔ ' : 'DO IT 3x: ') + c.task.toUpperCase() + '  ' + Math.min(TUT_NEED, tutCount(S.tutor, c.key)) + '/' + TUT_NEED, W / 2, 76 * u, 16 * u, S.tutor.objDone ? '#7cff6b' : '#ffd23f', 'center'); }
  if (S.tutor && S.tutor.freeze) txt(S.tutor.freeze === 'pick' ? 'TIME FROZEN · PICK A TRICK' : 'TIME FROZEN · TAP THE BALANCE TARGET', W / 2, H - 70 * u, 16 * u, '#3df5ff', 'center');
  if (showTrickHard()) { const g = trickHardGeom(); rrect(g.x, g.y, g.w, g.h, 10 * u); ctx.fillStyle = '#ff3d7f'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = OUT; ctx.stroke(); txt('TRICKS IS HARD', g.x + g.w / 2, g.y + g.h / 2 + 1, 15 * u, '#fff', 'center'); }
  else if (pl.st === 'track') txt('ANTI-GRAV · SWIPE SIDEWAYS TO STEER · JUMP TO LEAVE', W / 2, H * 0.3, 14 * u, '#3df5ff', 'center');
  else if (pl.wallRide) txt('WALL RIDE · FLICK UP TO PUSH · SWIPE TO POP OFF', W / 2, H * 0.3, 14 * u, '#7cff6b', 'center');
}
/* ================= menus ================= */
let uiBtns = [];
let menuPage = 'home';
let levelPage = 0;
function uiTap(x, y) {
  for (const b of uiBtns) if (x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h) { SFX.click(); b.fn(); return; }
}
function button(label, x, y, w, h, fn, col) {
  rrect(x, y, w, h, 10 * UI); ctx.fillStyle = col || '#ff3d7f'; ctx.fill();
  ctx.lineWidth = 3 * UI; ctx.strokeStyle = OUT; ctx.stroke();
  ctx.fillStyle = '#ffffff20'; ctx.fillRect(x + 5 * UI, y + 4 * UI, w - 10 * UI, 3 * UI);
  txt(label, x + w / 2, y + h / 2 + 2, 23 * UI, '#fff', 'center');
  uiBtns.push({ x, y, w, h, fn });
}
function menuBackButton() { button('BACK', 28 * UI, H - 66 * UI, 130 * UI, 42 * UI, () => { menuPage = 'home'; }, '#65527f'); }
let settingsReturn = 'home';
function openSettings(from) { settingsReturn = from; menuPage = 'settings'; settingsSub = 'main'; }
let settingsSub = 'main';
function drawSettingsPanel(px, py, pw, u) {
  const bx = px + 8 * u, bw = pw - 16 * u, bh = 38 * u, gap = 7 * u;
  const y = py + 22 * u;
  if (settingsSub === 'gyro') {
    txt('GYRO STEERING', px + pw / 2, py - 2 * u, 21 * u, '#3df5ff', 'center');
    button(gyro.enabled ? 'GYRO STEERING: ON' : 'GYRO STEERING: OFF', bx, y, bw, bh, () => setGyroEnabled(!gyro.enabled), gyro.enabled ? '#287f91' : '#66527f');
    button('SENSITIVITY: ' + SENSITIVITY_NAMES[settings.gyroSensitivity], bx, y + bh + gap, bw, bh, () => { settings.gyroSensitivity = (settings.gyroSensitivity + 1) % SENSITIVITY.length; saveSettings(); }, '#6650a4');
    button('INVERT TILT: ' + (settings.gyroInvert ? 'ON' : 'OFF'), bx, y + (bh + gap) * 2, bw, bh, () => { settings.gyroInvert = !settings.gyroInvert; saveSettings(); }, '#6650a4');
    button('CALIBRATE NEUTRAL ANGLE', bx, y + (bh + gap) * 3, bw, bh, () => calibrateGyro(), '#287f91');
    const status = gyroStatusLines();
    txt(status[0], px + pw / 2, y + (bh + gap) * 4 + 1 * u, 11 * u, '#ffd23f', 'center', 'Bangers', false);
    txt(status[1], px + pw / 2, y + (bh + gap) * 4 + 17 * u, 10 * u, '#ffffffbb', 'center', 'Bangers', false);
    button('BACK', bx, py + 267 * u, bw, 36 * u, () => { settingsSub = 'main'; }, '#65527f');
    return;
  }
  const sb = 34 * u, hint = (t, yy) => txt(t, px + pw / 2, yy, 10 * u, '#ffffffbb', 'center', 'Bangers', false), back = () => button('BACK', bx, py + 267 * u, bw, 36 * u, () => { settingsSub = 'main'; }, '#65527f');
  if (settingsSub === 'camera') {
    txt('CAMERA', px + pw / 2, py - 2 * u, 21 * u, '#3df5ff', 'center');
    button('DISTANCE: ' + CAM_DIST[settings.camDist].name, bx, y, bw, sb, () => { settings.camDist = CAM_DISTS[(CAM_DISTS.indexOf(settings.camDist) + 1) % CAM_DISTS.length]; saveSettings(); }, '#6650a4');
    button('ANGLE: ' + CAM_ANGLE[settings.camAngle].name, bx, y + 44 * u, bw, sb, () => { settings.camAngle = CAM_ANGLES[(CAM_ANGLES.indexOf(settings.camAngle) + 1) % CAM_ANGLES.length]; saveSettings(); }, '#6650a4');
    button('SIDE: ' + CAM_SIDES[settings.camSide], bx, y + 88 * u, bw, sb, () => { const k = Object.keys(CAM_SIDES); settings.camSide = k[(k.indexOf(settings.camSide) + 1) % k.length]; saveSettings(); }, '#6650a4');
    hint('Mix any distance with any angle', y + 136 * u); hint('Auto swings the camera to the outside of your turns', y + 152 * u); hint('The camera pulls back and a vignette fades in while stunting', y + 168 * u);
    back(); return;
  }
  if (settingsSub === 'controls') {
    txt('CONTROLS', px + pw / 2, py - 2 * u, 21 * u, '#3df5ff', 'center');
    button('KICK DEAD ZONE: ' + settings.kickDead + '°', bx, y, bw, sb, () => { settings.kickDead = DEAD_ZONES[(DEAD_ZONES.indexOf(settings.kickDead) + 1) % DEAD_ZONES.length]; saveSettings(); }, '#6650a4');
    hint(settings.kickDead ? 'Flicks within ' + settings.kickDead + '° of straight up kick dead straight' : 'Off: every angled flick turns you', y + sb + 8 * u);
    button('SWIPE MODE: ' + (settings.swipeMode === 'split' ? 'SPLIT + STEER STRIP' : 'MIXED'), bx, y + 48 * u, bw, sb, () => { settings.swipeMode = settings.swipeMode === 'split' ? 'mixed' : 'split'; saveSettings(); }, '#6650a4');
    hint(settings.swipeMode === 'split' ? 'Flick up = kick only · steer with the strip along the bottom' : 'Angled flicks kick and turn in one swipe', y + 48 * u + sb + 8 * u);
    button('STEER STRIP: ' + (settings.stripMode === 'flip' ? 'FLIP' : 'ANCHOR'), bx, y + 96 * u, bw, sb, () => { settings.stripMode = settings.stripMode === 'flip' ? 'anchor' : 'flip'; saveSettings(); }, settings.swipeMode === 'split' ? '#6650a4' : '#4a3f62');
    hint(settings.stripMode === 'flip' ? 'Changing direction turns the other way at once' : 'Dragging back towards where you started eases the turn', y + 96 * u + sb + 8 * u);
    button('180 BUTTON: ' + (settings.turnBtn ? 'ON' : 'OFF'), bx, y + 144 * u, bw * 0.49, sb, () => { settings.turnBtn = !settings.turnBtn; saveSettings(); }, '#6650a4');
    button('KICK BUTTON: ' + (settings.kickBtn ? 'ON' : 'OFF'), bx + bw * 0.51, y + 144 * u, bw * 0.49, sb, () => { settings.kickBtn = !settings.kickBtn; saveSettings(); }, '#6650a4');
    hint('Kick button = tap to push (fixed strength; flicks can kick harder)', y + 144 * u + sb + 8 * u);
    back(); return;
  }
  txt('SETTINGS', px + pw / 2, py - 2 * u, 21 * u, '#3df5ff', 'center');
  button('CONTROLS ▶  ' + (settings.swipeMode === 'split' ? 'SPLIT' : 'MIXED'), bx, y, bw, sb, () => { settingsSub = 'controls'; }, '#287f91');
  button('STUNT SLOW-MO: ' + (settings.stuntSlow ? 'ON' : 'OFF'), bx, y + 44 * u, bw, sb, () => { settings.stuntSlow = !settings.stuntSlow; saveSettings(); }, '#6650a4');
  hint('Time slows once you start a trick, for more time on the inputs', y + 44 * u + sb + 8 * u);
  button('CAMERA ▶  ' + CAM_DIST[settings.camDist].name + ' · ' + CAM_ANGLE[settings.camAngle].name, bx, y + 100 * u, bw, sb, () => { settingsSub = 'camera'; }, '#287f91');
  button('GYRO STEERING ▶  ' + (gyro.enabled ? 'ON' : 'OFF'), bx, y + 144 * u, bw, sb, () => { settingsSub = 'gyro'; }, '#287f91');
  button('BACK', bx, py + 267 * u, bw, 36 * u, () => { if (settingsReturn === 'tutor') { mode = 'tutor'; menuPage = 'home'; } else menuPage = settingsReturn; }, '#65527f');
}
function startGame() { if (LEVELS[activeLevel].tutorial) gameMode = 'free'; closeUpdatePanel(); newRun(); snapRig = true; updateCam(0, true); mode = 'play'; banner(LEVELS[activeLevel].name, gameMode === 'timed' ? '2-minute line session' : 'Free roam · build your own lines', '#3df5ff'); }
function pauseGame() { if (mode === 'play') { mode = 'pause'; input.btn = null; input.gestures.clear(); } }
function resumeGame() { closeUpdatePanel(); mode = 'play'; }
// the updater lives in the menus only: never during a run
function checkForUpdates() { if (window.KnuckleUpUpdate) window.KnuckleUpUpdate.check(); }
function closeUpdatePanel() { const el = document.getElementById('ku-update-panel'); if (el) el.hidden = true; }
function exitToMenu() {
  input.btn = null; input.gestures.clear();
  endFocus(); endShowFocus(); tscale = 1; slow = 0; hitstop = 0;
  if (AU.on) { AU.roll.g.gain.value = 0; AU.grind.g.gain.value = 0; }
  newRun(); snapRig = true;
  menuPage = 'home'; mode = 'title';
}
document.addEventListener('visibilitychange', () => { if (document.hidden) { pauseGame(); if (AU.ctx) AU.ctx.suspend(); } else if (AU.ctx) AU.ctx.resume(); });
function drawTitle() {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.clearRect(0, 0, W, H);
  const u = UI;
  ctx.fillStyle = 'rgba(15,9,29,0.72)'; ctx.fillRect(0, 0, W, H);
  // Graphic framing gives the live 3D bathroom scene the feel of an arcade attract screen.
  ctx.fillStyle = '#ff3d7f'; ctx.fillRect(0, 0, 8 * u, H);
  ctx.fillStyle = '#ffd23f'; ctx.fillRect(8 * u, 0, 3 * u, H);
  ctx.save(); ctx.translate(W * 0.29, H * 0.32); ctx.rotate(-0.055);
  txt('KNUCKLE', 4 * u, 6 * u, 68 * u, '#ff3d7f', 'center');
  txt('KNUCKLE', 0, 0, 68 * u, '#ffd23f', 'center');
  txt('UP!', 112 * u, 54 * u, 58 * u, '#3df5ff', 'center');
  ctx.restore();
  txt('FINGERBOARD MAYHEM', W * 0.29, H * 0.48, 17 * u, '#fff', 'center');
  txt('ONE BOARD. TEN FINGERS. ZERO CHILL.', W * 0.29, H * 0.55, 12 * u, '#ffffffbb', 'center', 'Bangers', false);

  const px = W * 0.59, pw = Math.min(300 * u, W * 0.34), ph = 44 * u, gap = 9 * u;
  const py = H * 0.23;
  const panelH = menuPage === 'settings' ? 330 * u : menuPage === 'controls' ? 330 * u : menuPage === 'mode' ? 4 * ph + 3 * gap + 58 * u : menuPage === 'home' ? 6 * 36 * u + 5 * 7 * u + 58 * u : menuPage === 'levels' ? 300 * u : 3 * ph + 2 * gap + 56 * u;
  rrect(px - 18 * u, py - 22 * u, pw + 36 * u, panelH, 12 * u);
  ctx.fillStyle = 'rgba(26,15,36,0.88)'; ctx.fill();
  ctx.lineWidth = 2 * u; ctx.strokeStyle = '#ffffff35'; ctx.stroke();
  if (menuPage === 'home') {
    txt('MAIN MENU', px + pw / 2, py - 2 * u, 18 * u, '#3df5ff', 'center');
    const pulse = 1 + Math.pow(1 - beatPhase(), 4) * 0.035;
    const hh = 36 * u, hg = 7 * u, TI = LEVELS.findIndex(l => l.tutorial);
    button('PLAY', px, py + 24 * u, pw, hh * pulse, () => { menuPage = 'mode'; }, '#ff3d7f');
    button('TUTORIAL', px, py + 24 * u + hh + hg, pw, hh, () => { selectLevel(TI); gameMode = 'free'; startGame(); }, '#ff8c42');
    button('LEVEL SELECT', px, py + 24 * u + (hh + hg) * 2, pw, hh, () => { menuPage='levels'; levelPage=0; }, '#7a5cff');
    button('HOW TO PLAY', px, py + 24 * u + (hh + hg) * 3, pw, hh, () => { menuPage = 'controls'; }, '#6650a4');
    button('SETTINGS', px, py + 24 * u + (hh + hg) * 4, pw, hh, () => openSettings('home'), '#287f91');
    button('UPDATE STATUS', px, py + 24 * u + (hh + hg) * 5, pw, hh, () => { menuPage = 'updates'; }, '#287f91');
    txt('PERSONAL BEST ' + fmt(best) + ' · ' + LEVELS[activeLevel].name.toUpperCase(), px + pw / 2, py + 24 * u + (hh + hg) * 6 + 8 * u, 12 * u, '#ffd23f', 'center');
    txt('BUILD ' + ((window.KnuckleUpUpdate && window.KnuckleUpUpdate.version) || '?').toUpperCase() + '  ·  EARLY ACCESS', W - 18 * u, H - 15 * u, 10 * u, '#ffffff88', 'right', 'Bangers', false);
  } else if (menuPage === 'levels') {
    txt('CHOOSE YOUR SPOT', px + pw / 2, py - 2 * u, 21 * u, '#3df5ff', 'center');
    const bh=34*u,top=py+22*u;
    for(let j=0;j<4;j++){const i=levelPage*4+j;if(i>=LEVELS.length)break;const y=top+j*(bh+7*u);button((i===activeLevel?'★ ':'')+LEVELS[i].name,px,y,pw,bh,()=>{selectLevel(i);menuPage='mode';},i===activeLevel?'#ff3d7f':'#6650a4');}
    const pages=Math.ceil(LEVELS.length/4);button('PAGE '+(levelPage+1)+'/'+pages+'  ·  NEXT ▶',px,top+4*(bh+7*u)+2*u,pw,bh,()=>{levelPage=(levelPage+1)%pages;},'#287f91');
    button('BACK',px,top+4*(bh+7*u)+bh+10*u,pw,bh,()=>{menuPage='home';},'#65527f');
  } else if (menuPage === 'mode') {
    txt('CHOOSE YOUR SESSION', px + pw / 2, py - 2 * u, 21 * u, '#3df5ff', 'center');
    button('LEVEL: '+LEVELS[activeLevel].name.toUpperCase()+' · CHANGE', px, py + 24 * u, pw, ph, () => { menuPage='levels'; levelPage=0; }, '#7a5cff');
    txt(LEVELS[activeLevel].hook || '', px + pw / 2, py + 12 * u, 10 * u, '#ffd23f', 'center', 'Bangers', false);
    button('TIMED · 2 MINUTES', px, py + 24 * u + ph + gap, pw, ph, () => { gameMode='timed'; startGame(); }, '#ff3d7f');
    button('FREE ROAM', px, py + 24 * u + (ph + gap) * 2, pw, ph, () => { gameMode='free'; startGame(); }, '#7cff6b');
    button('BACK', px, py + 24 * u + (ph + gap) * 3, pw, ph, () => { menuPage='home'; }, '#65527f');
  } else if (menuPage === 'controls') {
    txt('HOW TO PLAY', px + pw / 2, py - 2 * u, 21 * u, '#3df5ff', 'center');
    const lines = [
      ['RIGHT THUMB', 'Flick up to kick. Fast repeats build FLOW.'],
      ['JUMP BUTTON', 'Bottom right. Hold to charge, release for air.'],
      ['IN THE AIR', 'Tap a coloured quarter chip, or a gold BONUS star.'],
      ['CHAIN TRICKS', 'Follow each new prompt before you land.'],
      ['SPIN', 'Swipe left or right while airborne.'],
      ['CYAN ARROWS', 'Anti-grav track: ride with the arrows, never slow.'],
      ['GREEN WALLS', 'Jump into them to wall ride. Flick up to push.'],
      ['FOCUS', 'Release JUMP on the beat for slow motion.']
    ];
    lines.forEach((it, i) => {
      const yy = py + 25 * u + i * 37 * u;
      txt(it[0], px + 8 * u, yy, 13 * u, '#ffd23f', 'left');
      txt(it[1], px + 8 * u, yy + 16 * u, 11 * u, '#fff', 'left', 'Bangers', false);
    });
    menuBackButton();
  } else if (menuPage === 'settings') {
    drawSettingsPanel(px, py, pw, u);
  } else if (menuPage === 'updates') {
    txt('UPDATE STATUS', px + pw / 2, py - 2 * u, 21 * u, '#3df5ff', 'center');
    txt('CURRENT BUILD', px + 12 * u, py + 38 * u, 13 * u, '#ffd23f', 'left');
    txt('KNUCKLE UP ' + ((window.KnuckleUpUpdate && window.KnuckleUpUpdate.version) || '?').toUpperCase(), px + 12 * u, py + 62 * u, 20 * u, '#fff', 'left');
    txt('Checks the official GitHub releases', px + 12 * u, py + 100 * u, 12 * u, '#ffffffbb', 'left', 'Bangers', false);
    txt('and installs over your current game.', px + 12 * u, py + 119 * u, 12 * u, '#ffffffbb', 'left', 'Bangers', false);
    button('CHECK FOR UPDATES', px, py + 140 * u, pw, 44 * u, () => checkForUpdates(), '#ff3d7f');
    menuBackButton();
  }
}
function drawPause() {
  drawHUD(0); ctx.fillStyle = 'rgba(23,16,42,0.78)'; ctx.fillRect(0, 0, W, H); const u = UI;
  if (menuPage === 'settings') {
    const pw = Math.min(330 * u, W * 0.42), px = W * 0.29 - pw / 2, py = H * 0.2;
    rrect(px - 18 * u, py - 22 * u, pw + 36 * u, 320 * u, 12 * u);
    ctx.fillStyle = 'rgba(26,15,36,0.94)'; ctx.fill();
    ctx.lineWidth = 2 * u; ctx.strokeStyle = '#ffffff35'; ctx.stroke();
    drawSettingsPanel(px, py, pw, u);
    return;
  }
  txt('PAUSED', W * 0.3, H * 0.13, 44 * u, '#ffd23f', 'center');
  const bh = Math.min(38 * u, H * 0.085), gap = Math.min(7 * u, H * 0.016), bx = W * 0.3 - 110 * u, bw = 220 * u, by = Math.max(H * 0.2, H - 12 * u - 6 * bh - 5 * gap);
  button('RESUME', bx, by, bw, bh, () => resumeGame(), '#3df5ff');
  button('RESTART', bx, by + (bh + gap), bw, bh, () => startGame());
  button('SETTINGS', bx, by + (bh + gap) * 2, bw, bh, () => openSettings('pause'), '#287f91');
  button('CHECK FOR UPDATES', bx, by + (bh + gap) * 3, bw, bh, () => checkForUpdates(), '#65527f');
  button('EXPORT STATS', bx, by + (bh + gap) * 4, bw, bh, () => exportStats(), '#7a5cff');
  button('EXIT TO MENU', bx, by + (bh + gap) * 5, bw, bh, () => exitToMenu(), '#a83255');
  txt('GOALS', W * 0.72, H * 0.18, 26 * u, '#7cff6b', 'center');
  S.goals.forEach((g, i) => txt((g.done ? '✔ ' : '○ ') + g.text, W * 0.56, H * 0.28 + i * 22 * u, 15 * u, g.done ? '#7cff6b' : '#fff', 'left', 'Bangers', false));
}
function drawResults() {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.clearRect(0, 0, W, H); ctx.fillStyle = 'rgba(23,16,42,0.82)'; ctx.fillRect(0, 0, W, H);
  const u = UI, done = S.goals.filter(g => g.done).length;
  txt("TIME'S UP", W * 0.3, H * 0.15, 46 * u, '#ffd23f', 'center'); txt(fmt(S.score), W * 0.3, H * 0.33, 64 * u, '#fff', 'center');
  txt(S.score >= best && S.score > 0 ? 'NEW BEST!' : 'BEST ' + fmt(best), W * 0.3, H * 0.45, 20 * u, '#ff3d7f', 'center');
  txt('Best combo ' + fmt(S.bestCombo) + '  ·  Longest ' + S.longest + ' tricks', W * 0.3, H * 0.53, 15 * u, '#fff', 'center', 'Bangers', false);
  txt('Bandaids used: ' + S.bails, W * 0.3, H * 0.59, 15 * u, '#f2c79b', 'center', 'Bangers', false);
  txt('GOALS ' + done + '/' + S.goals.length, W * 0.72, H * 0.15, 30 * u, '#7cff6b', 'center');
  S.goals.forEach((g, i) => txt((g.done ? '✔  ' : '✖  ') + g.text, W * 0.56, H * 0.26 + i * 24 * u, 16 * u, g.done ? '#7cff6b' : '#ffffff88', 'left', 'Bangers', false));
  button('GO AGAIN', W * 0.3 - 110 * u, H * 0.7, 220 * u, 54 * u, () => startGame(), '#ff3d7f');
}

/* ================= loop ================= */
const FIXED = 1 / 120; let acc = 0, last = 0, lastPose = {};
function tick(dt) {
  if (mode === 'play') {
    if (hitstop > 0) { hitstop -= dt; return; }
    let sdt = dt;
    if (slow > 0) { slow -= dt; sdt *= 0.4; }
    const A_ = pl.air, fdone = A_ && A_.chain >= 3 && !A_.sp;
    const tgt = pl.showFocus ? pl.showFocus.scale : pl.focus && pl.st === 'air' ? (fdone ? Math.max(pl.focus.scale, 0.75) : pl.focus.scale) : 1;
    tscale += (tgt - tscale) * (1 - Math.exp(-dt * 14));
    sdt *= (pl.air && (pl.air.sp || pl.air.slowmo)) ? Math.min(tscale, pl.air.sp ? 0.42 : 0.5) : tscale; // focus slow-mo / showcase bullet-time / stunt slow-mo
    if (S.tutor && S.tutor.freeze) sdt = 0;
    acc += sdt;
    while (acc >= FIXED) {
      acc -= FIXED; clock += FIXED;
      step(FIXED);
      lastPose = pl.st === 'air' ? stepAirAnims(FIXED) : {};
      if (gameMode === 'timed' && !S.timeUp) { S.time -= FIXED; if (S.time <= 0) { S.time = 0; S.timeUp = true; banner("TIME'S UP", 'land it!', '#ff3d7f'); } }
    }
    if (gameMode === 'timed' && S.timeUp && !S.ended && !S.combo && (pl.st === 'ground' || pl.st === 'bail')) { S.ended = true; S.endT = 0; }
    if (S.ended) { S.endT += dt; if (S.endT > 1) finishRun(); }
    shake = Math.max(0, shake - dt * 1.5); stepParts(sdt);
    updateAudio();
  } else if (mode === 'title') clock += dt;
}
function finishRun() { statsSave(); mode = 'results'; if (S.score > best) { best = S.score; try { localStorage.setItem('ku3_best', String(best)); } catch (e) {} } if (AU.on) { AU.roll.g.gain.value = 0; AU.grind.g.gain.value = 0; } }
function updateAudio() {
  if (!AU.on) return; const t = AU.ctx.currentTime, r = pl.st === 'ground' ? clamp(Math.abs(pl.v) / 12, 0, 1) : 0;
  AU.roll.g.gain.setTargetAtTime(r * 0.3, t, 0.05); AU.roll.fl.frequency.setTargetAtTime(250 + r * 900, t, 0.05);
  AU.grind.g.gain.setTargetAtTime(pl.st === 'grind' ? 0.22 : 0, t, 0.03);
}
let titleA = 0;
function render(dt) {
  uiBtns = [];
  if (mode === 'title') {
    titleA += dt * 0.25; syncRig(dt, {}); updateHand(dt); camera.up.set(0, 1, 0); _cu.set(0, 1, 0);
    camera.position.set(pl.x + Math.sin(titleA) * 3.2, pl.y + 1.4, pl.z + Math.cos(titleA) * 3.2); camera.fov = 55; camera.updateProjectionMatrix(); camera.lookAt(pl.x, pl.y + 0.4, pl.z);
  } else if (mode === 'play' || mode === 'tutor') { syncRig(dt, lastPose); updateCam(mode === 'play' ? dt : 0); updateHand(dt); }
  if (mode === 'play' || mode === 'title') updateWorld(mode === 'play' ? dt * tscale : dt);
  for (let i = 0; i < letterSprites.length; i++) { const L = LETTERS[i]; letterSprites[i].position.y = L[2] + Math.sin(clock * 3 + i) * 0.2; letterSprites[i].material.rotation = Math.sin(clock * 2 + i) * 0.15; }
  renderer.render(scene, camera);
  if (mode === 'play') drawHUD(dt); else if (mode === 'title') drawTitle(); else if (mode === 'pause') drawPause(); else if (mode === 'tutor') drawTutor(); else drawResults();
}
function frame(ts) { const now = ts / 1000, dt = Math.min(0.05, now - (last || now)); last = now; tick(dt); render(dt); requestAnimationFrame(frame); }

newRun(); snapRig = true;
window.KU = { levels: LEVELS, ACT, TRACKS, RAILS, Hgt: (x, z) => Hgt(x, z), trackFrame, TF, levelStep, groundSwipe, drawPrompts, get settingsRef() { return settings; }, get renderer() { return renderer; }, get activeLevel(){return activeLevel;}, selectLevel, applyLevelVisibility, runLevelPlayabilityCheck, celebrate, updateHand, HAND, EXTRA, fingerF, fingerB, poseDigit, beatOff, gyro, settings, setGyroEnabled, calibrateGyro, onDeviceOrientation, onDeviceMotion, runGeometryCheck, exportStats, lipWindow, statsSummary, get clock() { return clock; }, get stuntK() { return stuntK; }, offerFor, quadCentre, gbFeed, perfectRelease, get tscale() { return tscale; }, get S() { return S; }, get pl() { return pl; }, get mode() { return mode; }, set mode(m) { mode = m; }, input, tick, render, startGame, airTap, airSwipe, doKick, jump, groundSwipe, pDown, pMove, pUp, Hgt, TREE, camera, renderer, updateCam, syncRig, btnRelease, step, scene, applyPose, ANIM, get lastPose() { return lastPose; } };
if (!window.KU_TEST) { requestAnimationFrame(frame); if (document.fonts && document.fonts.load) Promise.all([document.fonts.load('30px Bangers'), document.fonts.load('30px Marker')]).then(() => { buildLetters(); }).catch(() => {}); }
})();
