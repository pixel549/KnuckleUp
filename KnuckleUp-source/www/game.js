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
const GROUND_DRAG_BASE = 0.28, GROUND_DRAG_QUAD = 0.0018, SIDE_DRIFT_DAMP = 2.2, RAIL_DRAG = 0.35;
const KICK = 2.6, KICK_MAX_SPD = 11, FLOW_MAX = 7, FLOW_GAP = 0.65;   // rapid swipes build 'flow' = bigger kicks + a higher speed cap
const POP_MIN = 3.4, POP_MAX = 9.2, CHARGE_T = 0.8;                  // tap = little hop, full hold = big air
const popV = c => POP_MIN + (POP_MAX - POP_MIN) * clamp(c, 0, 1);
const FOCUS_CD = 4, FOCUS_WIN = 0.06, FOCUS_REAL = 3.4;              // focus: release-on-beat slow-mo (cooldown s, half-window s, target real-time air s)
const RUN_TIME = 120, COMBO_GRACE = 1.2;
let gameMode = 'timed';
const ROOM_X = 62, ROOM_Z = 46;

/* ================= level heightfield ================= */
// every shape returns a height or -Infinity; the world height is the max (floor = 0)
const shapes = [];
let activeLevel = 0;
const levelBounds = () => LEVELS[activeLevel].bounds;
const inLevelBounds = (x,z,margin=0) => { const b=levelBounds(); return x>=b[0]-margin&&x<=b[1]+margin&&z>=b[2]-margin&&z<=b[3]+margin; };
function box(x0, x1, z0, z1, h, opts) { const s = Object.assign({ kind: 'box', x0, x1, z0, z1, h }, opts || {}); s.fn = (x, z) => (x >= x0 && x <= x1 && z >= z0 && z <= z1) ? h : -Infinity; shapes.push(s); return s; }
// ramp along x: dir +1 rises toward +x, -1 rises toward -x. f(d) where d = distance from the low end
function rampX(xa, xb, z0, z1, dir, f, opts) {
  const L = xb - xa, s = Object.assign({ kind: 'ramp', xa, xb, z0, z1, dir, f, L }, opts || {});
  s.fn = (x, z) => { if (x < xa || x > xb || z < z0 || z > z1) return -Infinity; const d = dir > 0 ? x - xa : xb - x; return f(d); };
  shapes.push(s); return s;
}
function hInfo(x, z) {
  if (!inLevelBounds(x,z)) return [0,null];
  let h = 0, sh = null;
  for (let i = 0; i < shapes.length; i++) { const v = shapes[i].fn(x, z); if (v > h) { h = v; sh = shapes[i]; } }
  return [h, sh];
}
function Hgt(x, z) { if (!inLevelBounds(x,z)) return 0; let h = 0; for (let i = 0; i < shapes.length; i++) { const v = shapes[i].fn(x, z); if (v > h) h = v; } return h; }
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

/* ================= expansion districts =================
   Connected, broad-entry routes with optional elevated skill lines.
   Keep surfaces spatially separate: the current collision model is a max-height field. */
const LAUNDRY_RISE = rampX(60, 78, 25, 43, 1, d => 3.2*d/18, {name:'Laundry Connector'});
const LAUNDRY_RUN = box(78, 100, 25, 43, 3.2, {name:'Laundry Deck'});
const LAUNDRY_LOFT_UP = rampX(92, 102, 46, 56, 1, d => 7*d/10, {name:'Ironing Board'});
const LAUNDRY_LOFT = box(102, 120, 46, 56, 7, {name:'Laundry Loft'});
const LAUNDRY_RETURN = rampX(120, 132, 46, 56, -1, d => 7*d/12, {name:'Laundry Return'});
const KITCHEN_RISE = rampX(60, 82, -42, -24, 1, d => 3.5*d/22, {name:'Kitchen Connector'});
const KITCHEN_RUN = box(82, 104, -42, -24, 3.5, {name:'Kitchen Run'});
const KITCHEN_UP = rampX(105, 115, -70, -58, 1, d => 6.5*d/10, {name:'Counter Rise'});
const KITCHEN_TOP = box(115, 136, -70, -58, 6.5, {name:'Kitchen Counter'});
const KITCHEN_TRANSFER = rampX(104,116,-42,-24,1,d=>3.5+3*d/12,{name:'Kitchen Transfer'});
const KITCHEN_HIGH = box(116,136,-42,-24,6.5,{name:'Kitchen High Line'});
const KITCHEN_RETURN = rampX(136,148,-42,-24,-1,d=>6.5*d/12,{name:'Kitchen Return'});
const GARAGE_RISE = rampX(-82, -60, -42, -24, -1, d => 3.6*d/22, {name:'Garage Connector'});
const GARAGE_RUN = box(-104, -82, -42, -24, 3.6, {name:'Workbench'});
const GARAGE_UP = rampX(-126, -116, -72, -58, 1, d => 7.2*d/10, {name:'Bonnet Launch'});
const GARAGE_TOP = box(-150, -126, -72, -58, 7.2, {name:'Garage Shelf'});
const GARAGE_TRANSFER = rampX(-116,-104,-42,-24,-1,d=>3.6+3.6*d/12,{name:'Garage Transfer'});
const GARAGE_HIGH = box(-150,-116,-42,-24,7.2,{name:'Garage High Line'});
const GARAGE_RETURN = rampX(-162,-150,-42,-24,1,d=>7.2*d/12,{name:'Garage Return'});
const PLAZA_RISE = rampX(-60, -78, 55, 75, -1, d => 2.4*d/18, {name:'Neon Entry'});
const PLAZA_RUN = box(-105, -78, 75, 96, 2.4, {name:'Neon Plaza'});
const PLAZA_BRIDGE = box(-115,-105,75,96,2.4,{name:'Neon Bridge'});
const PLAZA_UP = rampX(-125, -115, 75, 96, -1, d => 2.4+4.4*d/10, {name:'Neon Quarter'});
const PLAZA_TOP = box(-151, -125, 75, 96, 6.8, {name:'Neon Roof'});
const PLAZA_RETURN = rampX(-163,-151,75,96,1,d=>6.8*d/12,{name:'Neon Return'});

/* ================= BIG WORLD: eleven more districts =================
   Wide low entry + elevated transfer. All surfaces are separated in X/Z
   because the collision model is a single max-height field. */
const BIG_ZONES = [["Sewer Surf",-330,190,4704161,"sewer"],["Roof Rat Run",-200,190,16753755,"attic"],["Office After Hours",-70,190,9149695,"office"],["Toybox Assembly",60,190,16736158,"factory"],["Mall Madness",190,190,16765774,"mall"],["Aquarium Drift",320,190,4577264,"aquarium"],["The Stacks",-330,-190,12029183,"library"],["Arcade Afterburn",-200,-190,16731617,"arcade"],["Greenhouse Glide",-70,-190,8182648,"greenhouse"],["Construction Chaos",60,-190,16747333,"construction"],["Orbit Room",190,-190,8166911,"space"]].map(([name,cx,cz,color,kind])=>({name,cx,cz,color,kind}));
for(const z of BIG_ZONES){
  z.entry=rampX(z.cx-36,z.cx-16,z.cz-16,z.cz+16,1,d=>2.6*d/20,{name:z.name+' Entry'});
  z.base=box(z.cx-16,z.cx+10,z.cz-16,z.cz+16,2.6,{name:z.name+' Main Line'});
  z.upperRamp=rampX(z.cx+10,z.cx+22,z.cz-16,z.cz+16,1,d=>2.6+3.8*d/12,{name:z.name+' Transfer'});
  z.upper=box(z.cx+22,z.cx+38,z.cz-16,z.cz+16,6.4,{name:z.name+' High Route'});
  z.returnRamp=rampX(z.cx+38,z.cx+50,z.cz-16,z.cz+16,-1,d=>6.4*d/12,{name:z.name+' Return Ramp'});
  z.sideRamp=rampX(z.cx-8,z.cx+8,z.cz+16,z.cz+28,1,d=>2.6+1.8*d/16,{name:z.name+' Side Transfer'});
  z.sideDeck=box(z.cx+8,z.cx+24,z.cz+16,z.cz+28,4.4,{name:z.name+' Side Deck'});
  z.sideDown=rampX(z.cx+24,z.cx+36,z.cz+16,z.cz+28,-1,d=>4.4*d/12,{name:z.name+' Side Return'});
  z.lowRamp=rampX(z.cx-28,z.cx-16,z.cz-24,z.cz-14,1,d=>2.2*d/12,{name:z.name+' Low Kicker'});
  z.lowDeck=box(z.cx-16,z.cx-4,z.cz-24,z.cz-14,2.2,{name:z.name+' Low Deck'});
}


const LEVELS = [
 {name:'Bathroom',bounds:[-62,62,-46,46],start:{x:-51,z:35,fa:Math.PI/2},color:0xefe6d8},
 {name:'Laundry Mountain',bounds:[56,140,18,64],start:{x:59,z:35,fa:Math.PI/2},color:0xff8c42},
 {name:'Kitchen Catastrophe',bounds:[56,152,-78,-18],start:{x:59,z:-33,fa:Math.PI/2},color:0x7a5cff},
 {name:'Garage Rampage',bounds:[-165,-54,-80,-18],start:{x:-59,z:-33,fa:-Math.PI/2},color:0x6b7481},
 {name:'Neon Rooftop',bounds:[-170,-54,48,105],start:{x:-59,z:65,fa:-Math.PI/2},color:0xff3d7f},
 ...BIG_ZONES.map(z=>({name:z.name,bounds:[z.cx-43,z.cx+53,z.cz-32,z.cz+32],start:{x:z.cx-39,z:z.cz,fa:Math.PI/2},color:z.color,zone:z}))
];
const TOILET = box(30, 40, 33, 44, 4.5, { name: 'Toilet' });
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
  { name: 'Bath Mat Rail', a: [37, 3.7, 17], b: [43, 3.7, 17] },
  { name: 'Soap Box Rail', a: [-21, 2.5, 9], b: [-15, 2.5, 9] },
  { name: 'Bath Stool Rail', a: [29, 3.2, -19], b: [35, 3.2, -19] },

  { name: 'Laundry Line', a: [80, 4.1, 34], b: [98, 4.1, 34] },
  { name: 'Loft Rail', a: [104, 8.1, 51], b: [118, 8.1, 51] },
  { name: 'Kitchen Handle', a: [85, 4.1, -33], b: [102, 4.1, -33] },
  { name: 'Pan Rail', a: [117, 7.6, -64], b: [133, 7.6, -64] },
  { name: 'Workbench Rail', a: [-101, 4.2, -33], b: [-84, 4.2, -33] },
  { name: 'Shelf Rail', a: [-146, 8.1, -65], b: [-130, 8.1, -65] },
  { name: 'Neon Rail', a: [-102, 3.0, 85], b: [-82, 3.0, 85] },
  { name: 'Roof Rail', a: [-147, 7.7, 85], b: [-128, 7.7, 85] },
  { name: 'Laundry Return Rail', a: [122, 6.7, 51], b: [130, 1.7, 51] },
  { name: 'Kitchen Return Rail', a: [138, 6.2, -33], b: [146, 1.6, -33] },
  { name: 'Garage Return Rail', a: [-160, 1.2, -33], b: [-152, 6.5, -33] },
  { name: 'Neon Return Rail', a: [-162, 1.2, 85], b: [-154, 6.3, 85] },

  ...BIG_ZONES.flatMap(z=>[
    {name:z.name+' Signature Rail',a:[z.cx+24,7.2,z.cz+9],b:[z.cx+36,7.2,z.cz+9]},
    {name:z.name+' Return Rail',a:[z.cx+40,6.0,z.cz-5],b:[z.cx+48,1.8,z.cz-5]},
    {name:z.name+' Side Transfer Rail',a:[z.cx-6,4.5,z.cz+22],b:[z.cx+6,4.5,z.cz+22]},
    {name:z.name+' Side Return Rail',a:[z.cx+24,4.5,z.cz+22],b:[z.cx+34,4.5,z.cz+22]},
    {name:z.name+' Low Kicker Rail',a:[z.cx-25,2.5,z.cz-20],b:[z.cx-14,2.5,z.cz-20]}
  ]),

];
for (const r of RAILS) { r.d = [r.b[0] - r.a[0], r.b[1] - r.a[1], r.b[2] - r.a[2]]; r.len = Math.hypot(...r.d); r.u = r.d.map(v => v / r.len); }
const LETTERS0 = [['H', 6, 4.6, 35], ['A', 39.5, 6.3, -10], ['N', 20, 4.6, 0], ['D', -39.5, 6.3, -20], ['Y', -15, 4.8, -20]];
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
function boxMesh(s, mat, th) { const m = mesh(new T3.BoxGeometry(s.x1 - s.x0, s.h, s.z1 - s.z0), mat, th); m.position.set((s.x0 + s.x1) / 2, s.h / 2, (s.z0 + s.z1) / 2); return m; }
const towelTex = texStripe('#ff8c42', '#ffd23f', 8); towelTex.repeat.set(6, 1);
boxMesh(HAMPER, toon(0xffffff, texWicker), 0.12);
{ const lid = mesh(new T3.BoxGeometry(13.6, 0.5, 14.6), toon(0xa86a35), 0.1); lid.position.set(-50.5, 7.76, 35); }
rampMesh(HILL, toon(0xffffff, towelTex), 0.12, 40);
{ const tp = rampMesh(KICKER, toon(0xffffff), 0.08, 16); const cap = mesh(new T3.CylinderGeometry(0.9, 0.9, 1.2, 16), toon(0x3d7dff), 0.06); cap.rotation.z = Math.PI / 2; cap.position.set(-2.4, 0.9, 35);
  const st = mesh(new T3.BoxGeometry(3, 0.05, 8.02), toon(0xff3d5a)); st.position.set(-5.2, 0.7, 35); st.rotation.z = 0.33; }
const matMat = toon(0xffffff, texStripe('#7a5cff', '#b8a6ff', 6));
rampMesh(QP_R, matMat, 0.12, 24); rampMesh(QP_L, matMat, 0.12, 24);
{ const t = boxMesh(TUB, toon(0xfbfdff), 0.14); const rim = mesh(new T3.BoxGeometry(18.6, 0.6, 64.6), toon(0xeaf2fa), 0.1); rim.position.set(50.9, 4.4, -12);
  const duck = new T3.Group(); scene.add(duck); duck.position.set(44, 4.7, 5);
  mesh(new T3.SphereGeometry(1.1, 16, 12), toon(0xffd23f), 0.08, duck).scale.set(1.3, 0.9, 1);
  const hd = mesh(new T3.SphereGeometry(0.7, 16, 12), toon(0xffd23f), 0.08, duck); hd.position.set(-0.9, 1.0, 0);
  const bk = mesh(new T3.ConeGeometry(0.3, 0.7, 10), toon(0xff8c42), 0.05, duck); bk.rotation.z = Math.PI / 2; bk.position.set(-1.7, 0.9, 0);
  duck.rotation.y = 0.6;
  const curtain = mesh(new T3.BoxGeometry(0.4, 24, 30), toon(0xff6fa3), 0.12); curtain.position.set(58, 16, 2);
  const rod = mesh(new T3.CylinderGeometry(0.3, 0.3, 64, 10), toon(0xc9d6e3), 0.06); rod.rotation.x = Math.PI / 2; rod.position.set(56, 28, -12); }
boxMesh(VANITY, toon(0x8a5cf6), 0.14);
{ const top = mesh(new T3.BoxGeometry(18.8, 0.6, 44.6), toon(0xefe9ff), 0.1); top.position.set(-50.9, 4.4, -22);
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
{ const boxProp=(x,z,w,h,d,color,y=h/2)=>{const m=mesh(new T3.BoxGeometry(w,h,d),toon(color),0.08);m.position.set(x,y,z);return m;};
  boxProp(-34,29,9,6,8,0x9b6d4b);boxProp(-34,24,9,0.45,8,0xd8b68a,6.2);
  boxProp(-27,29,6,4,5,0x704b35);boxProp(-26,26,5,0.3,4,0x9b6d4b,4.2);
  boxProp(-4,17,7,2.8,5,0xff8c42);boxProp(4,15,7,2.8,5,0x7a5cff);boxProp(12,17,7,2.8,5,0x3df5ff);
  boxProp(41,27,8,5,7,0x8fb9b4);boxProp(41,23,8,0.35,7,0xeaf5f1,5.2);
  const bucket=mesh(new T3.CylinderGeometry(3.2,3.8,4.8,14),toon(0x3d7dff),0.08);bucket.position.set(17,2.4,27);
  const mop=mesh(new T3.CylinderGeometry(0.22,0.22,13,8),toon(0x9b6d4b),0.04);mop.position.set(21,6.5,28);mop.rotation.z=-0.22;
  for(let i=0;i<4;i++){const tile=boxProp(-13+i*4,-2,3.4,0.55,3.4,[0xff3d7f,0x3df5ff,0xffd23f,0x7a5cff][i],0.35);tile.rotation.y=0.2*i;}
  const towelBar=mesh(new T3.CylinderGeometry(0.2,0.2,11,8),toon(0xc9d6e3),0.04);towelBar.rotation.z=Math.PI/2;towelBar.position.set(-37,8,-31);
  for(let i=0;i<3;i++){const towel=mesh(new T3.BoxGeometry(3.4,5.5,0.35),toon([0xff8c42,0x7a5cff,0x3df5ff][i]),0.05);towel.position.set(-33+i*3.6,5.2,-31);}
  const mirror=mesh(new T3.BoxGeometry(12,8,0.25),toon(0xbfe8ff),0.08);mirror.position.set(20,17,-44.7);
  const frame=mesh(new T3.BoxGeometry(13,9,0.45),toon(0x8a5cf6),0.05);frame.position.set(20,17,-44.9);
}
/* Laundry Mountain: washer landmark, towel-stack rhythm, and elevated ironing board. */

/* The Big Weird Eleven: each area gets its own palette, silhouette, props and rail.
   Landmarks are deliberately outside the easiest line so the route stays readable. */
for(const z of BIG_ZONES){
  const mat=toon(z.color);
  rampMesh(z.entry,mat,0.1,20);boxMesh(z.base,mat,0.12);
  rampMesh(z.upperRamp,mat,0.1,16);boxMesh(z.upper,mat,0.12);rampMesh(z.returnRamp,mat,0.1,18);
  rampMesh(z.sideRamp,mat,0.1,18);boxMesh(z.sideDeck,mat,0.12);rampMesh(z.sideDown,mat,0.1,16);
  rampMesh(z.lowRamp,mat,0.1,14);boxMesh(z.lowDeck,mat,0.12);
  const prop=(geo,color,x,y,zz,rx=0,ry=0,rz=0)=>{const m=mesh(geo,toon(color),0.08);m.position.set(x,y,z.cz+30+(zz-z.cz)*0.15);m.rotation.set(rx,ry,rz);return m;};
  const x=z.cx-4, zz=z.cz-3;
  if(z.kind==='sewer'){
    prop(new T3.TorusGeometry(7,1.2,10,24),0x4b756e,z.cx-26,5,z.cz-2,0,Math.PI/2);
    prop(new T3.BoxGeometry(12,0.5,8),0x263d43,z.cx-22,0.5,z.cz+9);
    for(let i=0;i<5;i++)prop(new T3.CylinderGeometry(0.22,0.22,5,8),0x9ab9ae,z.cx-27+i*2.5,3,z.cz+9);
    prop(new T3.CylinderGeometry(2,2,15,12),0x3b6d68,z.cx-4,3,z.cz-12,Math.PI/2);
  }else if(z.kind==='attic'){
    for(let i=0;i<5;i++)prop(new T3.BoxGeometry(1.2,17,38),0x704b35,z.cx-28+i*14,14,z.cz-2,0,0,0.28);
    prop(new T3.BoxGeometry(17,5,12),0x9b6d4b,z.cx-24,3,z.cz+10);
    prop(new T3.BoxGeometry(9,4,8),0xd8b68a,z.cx-20,7,z.cz+10);
    prop(new T3.CylinderGeometry(1.1,1.1,18,12),0x6c5140,z.cx+1,9,z.cz-10,0,0,Math.PI/2);
  }else if(z.kind==='office'){
    prop(new T3.BoxGeometry(18,1.2,10),0x4a536c,z.cx-25,5,z.cz-4);
    for(const dx of [-7,7])prop(new T3.BoxGeometry(1,7,1),0x707d9b,z.cx-25+dx,2,z.cz-4);
    prop(new T3.BoxGeometry(7,5,0.5),0x2c344e,z.cx-24,8,z.cz-7);
    prop(new T3.CylinderGeometry(2,2,1,16),0x39415c,z.cx-6,1,z.cz+7);
    prop(new T3.CylinderGeometry(0.45,0.45,5,10),0x39415c,z.cx-6,3.5,z.cz+7);
    prop(new T3.BoxGeometry(9,1,9),0x56617b,z.cx-6,6,z.cz+7);
  }else if(z.kind==='factory'){
    prop(new T3.TorusGeometry(6,1.2,10,20),0xffd34e,z.cx-27,6,z.cz-4,Math.PI/2);
    prop(new T3.TorusGeometry(3,0.8,8,16),0xfff0a0,z.cx-27,6,z.cz-4,Math.PI/2);
    for(let i=0;i<4;i++)prop(new T3.BoxGeometry(5,5,5),[0x3f6cff,0xff4de1,0x54e6b2,0xffd34e][i],z.cx-17+i*7,2.5,z.cz+9);
    prop(new T3.BoxGeometry(18,2,3),0x493d61,z.cx-6,9,z.cz-10);
  }else if(z.kind==='mall'){
    for(let i=0;i<4;i++)prop(new T3.BoxGeometry(7,12,7),[0xff7b8e,0x53cde5,0x9c83ff,0xffd34e][i],z.cx-28+i*12,6,z.cz-10);
    prop(new T3.BoxGeometry(22,2,12),0xf8e8bc,z.cx-5,3,z.cz+10);
    prop(new T3.BoxGeometry(8,5,4),0x7c8c9c,z.cx-2,5.5,z.cz+10);
    prop(new T3.CylinderGeometry(0.4,0.4,12,10),0x8795a4,z.cx+4,6,z.cz+10,0,0,Math.PI/2);
  }else if(z.kind==='aquarium'){
    prop(new T3.BoxGeometry(18,14,2),0x2a8db5,z.cx-25,9,z.cz-10);
    for(let i=0;i<4;i++){prop(new T3.SphereGeometry(1.6,12,8),[0xffc857,0xff6b9a,0x8dffde,0xffc857][i],z.cx-30+i*6,8+(i%2)*4,z.cz-7,0,0,0.4);
      prop(new T3.OctahedronGeometry(0.7),0xb5f5ff,z.cx-28+i*5,13+(i%2)*3,z.cz-5);}
    prop(new T3.TorusGeometry(5,0.7,8,18),0x45d7f0,z.cx-4,6,z.cz-12,Math.PI/2);
  }else if(z.kind==='library'){
    for(let i=0;i<3;i++){prop(new T3.BoxGeometry(5,16,8),0x654a83,z.cx-28+i*10,8,z.cz-8);
      for(let j=0;j<5;j++)prop(new T3.BoxGeometry(4,1.4,7),[0xffb85c,0x77d5e8,0xe7a6ff][(i+j)%3],z.cx-28+i*10,2+j*2.7,z.cz-8);}
    prop(new T3.BoxGeometry(20,1,8),0x9c7a57,z.cx-5,5,z.cz+10);
  }else if(z.kind==='arcade'){
    for(let i=0;i<4;i++){prop(new T3.BoxGeometry(6,13,5),0x29233f,z.cx-28+i*11,6.5,z.cz-8);
      prop(new T3.BoxGeometry(4.8,5,0.4),[0xff4de1,0x45d7f0,0xffd34e,0x7cdb78][i],z.cx-28+i*11,9,z.cz-5.2);}
    prop(new T3.TorusGeometry(4,0.7,8,20),0xff4de1,z.cx-4,7,z.cz+9,Math.PI/2);
  }else if(z.kind==='greenhouse'){
    prop(new T3.BoxGeometry(24,0.4,15),0x78a8a0,z.cx-9,1,z.cz+5);
    for(let i=0;i<5;i++){prop(new T3.CylinderGeometry(0.35,0.6,8,8),0x4c9b57,z.cx-27+i*9,4,z.cz-8);
      prop(new T3.SphereGeometry(3.2,12,8),[0x7cdb78,0x4dbb6c,0x9eea87][i%3],z.cx-27+i*9,8,z.cz-8,0,0,0.5);}
    prop(new T3.TorusGeometry(5,0.45,8,18),0x9ce7c4,z.cx-3,6,z.cz-11,Math.PI/2);
  }else if(z.kind==='construction'){
    prop(new T3.BoxGeometry(26,1.2,12),0x6b7481,z.cx-8,4,z.cz-6);
    prop(new T3.CylinderGeometry(0.5,0.5,22,10),0xff8b45,z.cx-25,11,z.cz-8);
    prop(new T3.BoxGeometry(27,1.4,1.4),0xffc857,z.cx-13,22,z.cz-8);
    prop(new T3.CylinderGeometry(0.3,0.3,13,8),0xe5e8ed,z.cx-2,15,z.cz-8);
    prop(new T3.BoxGeometry(6,6,6),0x8a98a8,z.cx-2,7,z.cz-8);
  }else if(z.kind==='space'){
    prop(new T3.SphereGeometry(7,20,16),0x344a86,z.cx-25,12,z.cz-9);
    prop(new T3.TorusGeometry(10,0.8,10,24),0x7c9dff,z.cx-25,12,z.cz-9,0.4,0,0.3);
    for(let i=0;i<5;i++)prop(new T3.OctahedronGeometry(1.2),0xc7d5ff,z.cx-9+i*5,11+(i%2)*4,z.cz-7);
    prop(new T3.BoxGeometry(15,1.5,9),0x525d8e,z.cx-4,4,z.cz+9);
  }
}

rampMesh(LAUNDRY_RISE,toon(0xff8c42),0.1,24);boxMesh(LAUNDRY_RUN,toon(0xff8c42),0.12);
rampMesh(LAUNDRY_LOFT_UP,toon(0x7a5cff),0.1,18);boxMesh(LAUNDRY_LOFT,toon(0xb8a6ff),0.12);rampMesh(LAUNDRY_RETURN,toon(0xb8a6ff),0.1,18);
{const w=mesh(new T3.CylinderGeometry(4.8,4.8,5.5,20),toon(0xbfe8ff),0.1);w.rotation.z=Math.PI/2;w.position.set(86,2.8,28);
const ring=mesh(new T3.TorusGeometry(2.8,0.38,10,20),toon(0x3df5ff),0.07);ring.rotation.y=Math.PI/2;ring.position.set(89,2.8,28);
for(let i=0;i<3;i++){const t=mesh(new T3.BoxGeometry(6,1,5),toon([0xff3d7f,0x3df5ff,0xffd23f][i]),0.05);t.position.set(80+i*5,4+i*0.9,39);}
const board=mesh(new T3.BoxGeometry(16,0.55,5),toon(0xff3d7f),0.08);board.position.set(110,7.3,51);}
/* Kitchen Catastrophe: cabinet run, drawer ledge, pan target and fridge tower. */
rampMesh(KITCHEN_RISE,toon(0xff8c42),0.1,24);boxMesh(KITCHEN_RUN,toon(0x8fb9b4),0.12);
rampMesh(KITCHEN_UP,toon(0xff3d7f),0.1,18);boxMesh(KITCHEN_TOP,toon(0xffd23f),0.12);
rampMesh(KITCHEN_TRANSFER,toon(0xff8c42),0.1,18);boxMesh(KITCHEN_HIGH,toon(0xffd23f),0.12);rampMesh(KITCHEN_RETURN,toon(0xffd23f),0.1,18);
{const cab=mesh(new T3.BoxGeometry(20,7,13),toon(0x7a5cff),0.1);cab.position.set(93,3.5,-33);
const drawer=mesh(new T3.BoxGeometry(17,1.8,0.5),toon(0xb8a6ff),0.05);drawer.position.set(93,4,-26.3);
const pan=mesh(new T3.CylinderGeometry(5,5,0.6,20),toon(0x343747),0.08);pan.position.set(126,7,-64);
const handle=mesh(new T3.CylinderGeometry(0.45,0.45,7,10),toon(0xc9d6e3),0.04);handle.rotation.z=Math.PI/2;handle.position.set(132,7,-64);
const fridge=mesh(new T3.BoxGeometry(8,17,9),toon(0x3df5ff),0.1);fridge.position.set(143,8.5,-35);}
/* Garage Rampage: bench, tool chest, car-sized kicker and high shelf. */
rampMesh(GARAGE_RISE,toon(0xff8c42),0.1,24);boxMesh(GARAGE_RUN,toon(0xb98762),0.12);
rampMesh(GARAGE_UP,toon(0xff3d7f),0.1,18);boxMesh(GARAGE_TOP,toon(0x7a5cff),0.12);
rampMesh(GARAGE_TRANSFER,toon(0xff8c42),0.1,18);boxMesh(GARAGE_HIGH,toon(0x7a5cff),0.12);rampMesh(GARAGE_RETURN,toon(0x7a5cff),0.1,18);
{const bench=mesh(new T3.BoxGeometry(22,5,12),toon(0xb98762),0.1);bench.position.set(-93,2.5,-33);
const chest=mesh(new T3.BoxGeometry(10,5,8),toon(0xff3d7f),0.1);chest.position.set(-112,2.5,-38);
for(let i=0;i<3;i++){const d=mesh(new T3.BoxGeometry(8,0.8,0.3),toon(0xffd23f),0.03);d.position.set(-112,1.2+i*1.5,-33.8);}
const car=mesh(new T3.BoxGeometry(22,3,10),toon(0x3df5ff),0.1);car.position.set(-139,2,-47);
const hood=mesh(new T3.BoxGeometry(13,0.7,9),toon(0xff8c42),0.08);hood.position.set(-137,4,-62);}
/* Neon Rooftop: broad plaza, quarter-pipe landmark, roof deck and rail. */
rampMesh(PLAZA_RISE,toon(0x3df5ff),0.1,20);boxMesh(PLAZA_RUN,toon(0x7a5cff),0.1);
boxMesh(PLAZA_BRIDGE,toon(0x7a5cff),0.1);rampMesh(PLAZA_UP,toon(0xff3d7f),0.1,18);boxMesh(PLAZA_TOP,toon(0xffd23f),0.1);rampMesh(PLAZA_RETURN,toon(0xffd23f),0.1,18);
{const q=mesh(new T3.CylinderGeometry(9,9,24,20,1,true,0,Math.PI),toon(0x3df5ff),0.1);q.rotation.z=Math.PI/2;q.position.set(-116,6,86);
const sign=mesh(new T3.BoxGeometry(12,4.5,0.8),toon(0xff3d7f),0.08);sign.position.set(-137,12,97);
const star=mesh(new T3.OctahedronGeometry(2.2),toon(0xffd23f),0.06);star.position.set(-139,16,97);}

{ const roll = mesh(new T3.CylinderGeometry(1.2, 1.2, 8.6, 20), toon(0xfffaf0), 0.08); roll.rotation.x = Math.PI / 2; roll.position.set(-15, 1.2, -20);
  const core = mesh(new T3.CylinderGeometry(0.5, 0.5, 8.7, 14), toon(0xd4a373)); core.rotation.x = Math.PI / 2; core.position.set(-15, 1.2, -20); }
boxMesh(TOILET, toon(0xfbfdff), 0.14); boxMesh(CISTERN, toon(0xeef4fa), 0.14);
{ const bowl = mesh(new T3.CylinderGeometry(5, 4, 1.2, 24), toon(0xfbfdff), 0.1); bowl.position.set(35, 5.1, 37);
  const seat = mesh(new T3.TorusGeometry(4, 0.5, 8, 24), toon(0xffffff), 0.06); seat.rotation.x = Math.PI / 2; seat.position.set(35, 5.8, 37);
  const btn = mesh(new T3.CylinderGeometry(0.8, 0.8, 0.3, 14), toon(0x9fb3c8), 0.05); btn.position.set(35, 9.15, 42); }
boxMesh(SOAP, toon(0xffc8dd), 0.05);
// Complete the bathroom read with a basin, storage, entry door, shower fittings and rug.
{ const basin=mesh(new T3.SphereGeometry(1,20,12),toon(0xfafcff),0.06); basin.scale.set(4.1,0.75,6.2); basin.position.set(-51.8,4.55,-22); const drain=mesh(new T3.CylinderGeometry(0.55,0.55,0.12,16),toon(0x9fb3c8)); drain.position.set(-51.8,4.1,-22); const faucet=mesh(new T3.TorusGeometry(1.2,0.22,8,16,Math.PI),toon(0xc9d6e3),0.04); faucet.rotation.z=Math.PI; faucet.position.set(-56.5,6.5,-22); }
{ const cab=mesh(new T3.BoxGeometry(14,8,1.3),toon(0x8fb9b4),0.08); cab.position.set(10,22,ROOM_Z-1.1); for(const x of [6.5,13.5]){const door=mesh(new T3.BoxGeometry(6.3,7.2,0.16),toon(0xeaf5f1),0.04);door.position.set(x,22,ROOM_Z-0.25);const knob=mesh(new T3.SphereGeometry(0.28,10,8),toon(0xffd23f));knob.position.set(x+2.2,22,ROOM_Z-0.08);} }
{ const door=mesh(new T3.BoxGeometry(11,23,0.7),toon(0xb98762),0.1);door.position.set(49,11.5,ROOM_Z-0.45);const panel=mesh(new T3.BoxGeometry(8.5,18,0.18),toon(0xd5b08b),0.04);panel.position.set(49,11.5,ROOM_Z-0.02);const handle=mesh(new T3.SphereGeometry(0.45,12,10),toon(0xffd23f));handle.position.set(45.5,11.5,ROOM_Z+0.15); }
{ const pipe=mesh(new T3.CylinderGeometry(0.18,0.18,10,10),toon(0xc9d6e3),0.04);pipe.position.set(56,28,-34);const head=mesh(new T3.CylinderGeometry(1.3,1.3,0.5,16),toon(0xc9d6e3),0.04);head.position.set(56,33,-34);head.rotation.x=Math.PI/8;const spray=mesh(new T3.ConeGeometry(2.1,3.2,12,1,true),new T3.MeshBasicMaterial({color:0x9deaff,transparent:true,opacity:0.18,side:T3.DoubleSide,depthWrite:false}),0.01);spray.position.set(56,29.8,-34);const glass=mesh(new T3.BoxGeometry(0.18,25,18),new T3.MeshBasicMaterial({color:0xbfe8ff,transparent:true,opacity:0.22,depthWrite:false}),0.03);glass.position.set(52,13,-31); }
{ const edge=mesh(new T3.BoxGeometry(18,0.08,12),toon(0xff3d7f),0.03);edge.position.set(0,0.06,17);const rug=mesh(new T3.BoxGeometry(17,0.12,11),toon(0x7a5cff),0.05);rug.position.set(0,0.08,17); }
{ const bottle=(x,z,col)=>{const b=mesh(new T3.CylinderGeometry(0.7,0.9,2.4,10),toon(col),0.04);b.position.set(x,5.8,z);const cap=mesh(new T3.CylinderGeometry(0.35,0.35,0.5,10),toon(0xffffff));cap.position.set(x,7.25,z);}; bottle(-46,-16,0x3df5ff);bottle(-45,-24,0xff8c42);bottle(-54,-26,0xff3d7f); }
// rails
for (const r of RAILS) {
  const g = new T3.CylinderGeometry(0.13, 0.13, r.len, 10); const m = mesh(g, toon(r.name === 'Toothbrush' ? 0x3df5ff : 0xdfe8f1), 0.05);
  m.position.set((r.a[0] + r.b[0]) / 2, (r.a[1] + r.b[1]) / 2, (r.a[2] + r.b[2]) / 2);
  m.quaternion.setFromUnitVectors(new T3.Vector3(0, 1, 0), new T3.Vector3(...r.u));
  if (r.name !== 'Tissue Rail') for (const e of [r.a, r.b]) { const leg = mesh(new T3.CylinderGeometry(0.1, 0.1, e[1], 8), toon(0xc9d6e3), 0.04); leg.position.set(e[0], e[1] / 2, e[2]); }
  if (r.name === 'Toothbrush') { const head = mesh(new T3.BoxGeometry(2, 0.6, 0.5), toon(0xffffff), 0.05); head.position.set(r.b[0] + 1, r.b[1] + 0.2, r.b[2]); }
}
// letters
function letterTex(ch) { return canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#ff3d7f'; g.beginPath(); g.arc(64, 64, 58, 0, TAU); g.fill(); g.lineWidth = 8; g.strokeStyle = '#1a0f24'; g.stroke(); g.strokeStyle = '#ffd23f'; g.lineWidth = 5; g.beginPath(); g.arc(64, 64, 46, 0, TAU); g.stroke(); g.font = '78px Bangers, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 8; g.strokeStyle = '#1a0f24'; g.strokeText(ch, 64, 70); g.fillStyle = '#fff'; g.fillText(ch, 64, 70); }); }
let letterSprites = [];
function buildLetters() {
  for (const s of letterSprites) scene.remove(s);
  letterSprites = LETTERS0.map(([c, x, y, z]) => { const sp = new T3.Sprite(new T3.SpriteMaterial({ map: letterTex(c), depthTest: true })); sp.scale.set(1.8, 1.8, 1); sp.position.set(x, y, z); scene.add(sp); return sp; });
}

/* ================= selectable compact levels ================= */
function levelIndexAt(x,z) {
  for(let i=5;i<LEVELS.length;i++){const b=LEVELS[i].bounds;if(x>=b[0]-2&&x<=b[1]+2&&z>=b[2]-2&&z<=b[3]+2)return i;}
  if(x>=55&&x<=145&&z>=15&&z<=70)return 1;
  if(x>=55&&x<=155&&z>=-85&&z<=-15)return 2;
  if(x>=-172&&x<=-55&&z>=-85&&z<=-15)return 3;
  if(x>=-177&&x<=-55&&z>=45&&z<=115)return 4;
  if(x>=-66&&x<=66&&z>=-50&&z<=50)return 0;
  return -1;
}
const levelFloorMeshes=[];
for(let i=0;i<LEVELS.length;i++){
 const b=LEVELS[i].bounds,w=b[1]-b[0],d=b[3]-b[2];
 const m=new T3.Mesh(new T3.PlaneGeometry(w,d),new T3.MeshToonMaterial({color:LEVELS[i].color}));
 m.rotation.x=-Math.PI/2;m.position.set((b[0]+b[1])/2,-0.08,(b[2]+b[3])/2);m.userData.kuLevelFloor=i;scene.add(m);levelFloorMeshes.push(m);
 const edgeMat=new T3.MeshBasicMaterial({color:0x1a0f24});
 for(const [x,z,w,d] of [[(b[0]+b[1])/2,b[2],w,0.45],[(b[0]+b[1])/2,b[3],w,0.45],[b[0],(b[2]+b[3])/2,0.45,d],[b[1],(b[2]+b[3])/2,0.45,d]]){const e=new T3.Mesh(new T3.BoxGeometry(w,0.28,d),edgeMat);e.position.set(x,0.08,z);e.userData.kuLevelFloor=i;scene.add(e);levelFloorMeshes.push(e);}
}
function applyLevelVisibility(){
 const env=activeLevel===0;
 for(const o of scene.children){
  if(o.userData&&o.userData.kuLevelFloor!==undefined){o.visible=o.userData.kuLevelFloor===activeLevel;continue;}
  if(ROOM_ENV_OBJECTS.has(o)){if(o.isMesh||o.isSprite)o.visible=env;continue;}
  if(o===rig||o.isLight)continue;
  if(o.isMesh||o.isSprite){const p=new T3.Vector3();o.getWorldPosition(p);o.visible=levelIndexAt(p.x,p.z)===activeLevel;}
 }
 for(const r of RAILS)r.active=levelIndexAt((r.a[0]+r.b[0])/2,(r.a[2]+r.b[2])/2)===activeLevel;
}
function selectLevel(index){activeLevel=clamp(Math.floor(index),0,LEVELS.length-1);applyLevelVisibility();newRun();snapRig=true;updateCam(0,true);}
function runLevelPlayabilityCheck(){
 const prior=activeLevel,report=[];
 for(let i=0;i<LEVELS.length;i++){
  activeLevel=i;applyLevelVisibility();const L=LEVELS[i],b=L.bounds,spawn=L.start;const issues=[];
  if(spawn.x<b[0]||spawn.x>b[1]||spawn.z<b[2]||spawn.z>b[3])issues.push('spawn outside bounds');
  if(!Number.isFinite(Hgt(spawn.x,spawn.z)))issues.push('spawn height invalid');
  const activeRails=RAILS.filter(r=>r.active).length;if(activeRails<2)issues.push('fewer than 2 active rails');
  const sample=(name,start,end,step,z)=>{let prev=null;for(let x=start;step>0?x<=end:x>=end;x+=step){const h=Hgt(x,z);if(prev!==null&&Math.abs(h-prev)>1.6)issues.push(name+' route height discontinuity at x='+x);prev=h;}};
  if(i===1){sample('entry',59,104,1,35);sample('upper',92,132,1,51);}
  if(i===2)sample('main',59,148,1,-33);
  if(i===3)sample('main',-59,-162,-1,-33);
  if(i===4)sample('main',-59,-163,-1,85);
  if(L.zone){const z=L.zone;let prev=null,max=0;for(let x=z.cx-39;x<=z.cx+50;x+=1){const h=Hgt(x,z.cz);max=Math.max(max,h);if(prev!==null&&Math.abs(h-prev)>1.6)issues.push('main route height discontinuity at x='+x);prev=h;}
   if(max<6.2)issues.push('main route never reaches upper deck');
   sample('side',z.cx-8,z.cx+36,1,z.cz+22);
   sample('low',z.cx-28,z.cx-4,1,z.cz-19);
  }
  report.push({level:L.name,rails:activeRails,ok:issues.length===0,issues});
 }
 selectLevel(prior);return report;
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
const shadow = new T3.Mesh(new T3.CircleGeometry(0.42, 20), new T3.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false }));
shadow.rotation.x = -Math.PI / 2; scene.add(shadow);
// bandaids
const bandaidMat = toon(0xf2c79b);
function addBandaid() {
  const f = Math.random() < 0.5 ? fingerF : fingerB, seg = f.seg[Math.floor(Math.random() * 2)];
  const b = mesh(new T3.BoxGeometry(0.15, 0.06, 0.03), bandaidMat, 0.006, seg); b.position.set(0, rand(0.1, 0.22), 0.065); b.rotation.z = rand(-0.6, 0.6);
}
// sparks / dust (points)
const PN = 160, ppos = new Float32Array(PN * 3), pvel = new Float32Array(PN * 3), plife = new Float32Array(PN);
const pgeo = new T3.BufferGeometry(); pgeo.setAttribute('position', new T3.BufferAttribute(ppos, 3));
const pts = new T3.Points(pgeo, new T3.PointsMaterial({ color: 0xffe066, size: 0.12 })); scene.add(pts);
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
  S = { score: 0, time: gameMode === 'timed' ? RUN_TIME : 0, combo: null, popups: [], banners: [], letters: activeLevel===0?LETTERS0.map(l => ({ c: l[0], got: false })):[], goals: GOALS0.filter(([id])=>activeLevel===0||id!=='handy').map(([id,text])=>({id,text:id==='rail'&&activeLevel!==0?'Grind any rail':text,done:false})),
    longest: 0, bestCombo: 0, bails: 0, timeUp: false, ended: false, endT: 0, railT: 0, soapCd: 0, shows: 0, jumps: 0, focuses: 0 };
  const spawn=LEVELS[activeLevel].start;
  pl = { st: 'ground', x: spawn.x, z: spawn.z, y: Hgt(spawn.x, spawn.z), fa: spawn.fa, v: 0, vl: 0, vx: 0, vy: 0, vz: 0, vyT: 0,
    crouch: 0, charge: 0, pushT: -1, carve: null, airT: 0, vert: 0, vertN: null, spin: 0, spinQ: 0, spinTot: 0,
    air: null, rail: null, rt: 0, rv: 0, grindE: null, wallRide: null, bailT: 0, bail: null, launchShape: null, up: new T3.Vector3(0, 1, 0), lastBeat: -9, kickCd: 0, flow: 0, lastKick: -9, focus: null, showFocus: null, hand: null, turn180: null };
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
const input = { btn: null, gestures: new Map(), kb: {} };
const SETTINGS_KEY = 'ku_settings_v1';
function readSettings() {
  const defaults = { gyroEnabled: false, gyroSensitivity: 1, gyroInvert: false };
  try { return Object.assign(defaults, JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}')); }
  catch (e) { return defaults; }
}
const settings = readSettings();
settings.gyroSensitivity = clamp(Math.round(Number(settings.gyroSensitivity) || 0), 0, 2);
settings.gyroInvert = !!settings.gyroInvert;
settings.gyroEnabled = !!settings.gyroEnabled;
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
function btnGeom() { return { x: 72 * UI, y: H / 2, r: 44 * UI }; }
function inBtn(x, y) { const b = btnGeom(); return Math.hypot(x - b.x, y - b.y) < b.r * 1.2; }
function inPause(x, y) { return x > W - 70 * UI && y < 64 * UI; }
function pDown(id, x, y) {
  audioInit();
  if (mode !== 'play') { uiTap(x, y); return; }
  if (inPause(x, y)) { pauseGame(); return; }
  // Outside the pause hit target, a tap during special-trick focus resumes normal speed.
  if (pl.showFocus) { endShowFocus(); return; }
  const g = { id, x0: x, y0: y, x, y, t0: performance.now() / 1000, path: [[x, y]], done: false };
  if (pl.st === 'air' && airTap(x, y)) { g.done = true; input.gestures.set(id, g); return; }
  // The left-centre jump pad is a ground control only. In the air, both thumbs
  // remain free to tap prompts or swipe for tricks, including over this area.
  if (pl.st !== 'air' && inBtn(x, y) && !input.btn) { input.btn = { id, t0: clock }; return; }
  input.gestures.set(id, g);
  if (pl.air && pl.air.trace) traceFeed(x, y);
}
function pMove(id, x, y) {
  const g = input.gestures.get(id); if (!g) return;
  g.x = x; g.y = y; g.path.push([x, y]);
  if (mode !== 'play') return;
  if (pl.air && pl.air.trace) { traceFeed(x, y); g.done = true; return; }
  if (pl.st === 'air' && !g.done) {
    const dx = x - g.x0, dy = y - g.y0;
    if (Math.abs(dx) > 38 * UI && Math.abs(dx) > Math.abs(dy) * 1.3) { g.done = true; airSwipe(dx < 0 ? 'L' : 'R'); }
  }
}
function pUp(id) {
  if (input.btn && input.btn.id === id) { input.btn = null; if (mode === 'play') btnRelease(); return; }
  const g = input.gestures.get(id); input.gestures.delete(id); if (!g || mode !== 'play') return;
  if (!g.done && pl.st !== 'air' && pl.st !== 'bail') groundSwipe(g);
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
  if (isInvertedUSwipe(g.path) && pl.st === 'ground' && !pl.turn180) { pl.turn180={from:pl.fa,t:0,dur:0.48}; pl.carve=null; flash('180', '#3df5ff'); return; }
  const tot = swipeAngle(dx, dy);
  const p1 = pointAt(g.path, 0.35), p2 = pointAt(g.path, 0.65), pe = g.path[g.path.length - 1];
  const th0 = Math.hypot(p1[0] - g.x0, p1[1] - g.y0) > 4 ? swipeAngle(p1[0] - g.x0, p1[1] - g.y0) : tot;
  const th1 = Math.hypot(pe[0] - p2[0], pe[1] - p2[1]) > 4 ? swipeAngle(pe[0] - p2[0], pe[1] - p2[1]) : th0;
  const dur = Math.max(0.03, performance.now() / 1000 - g.t0), flick = clamp((len / dur) / (H * 2.2), 0.6, 1.35);
  const strength = clamp(len / (H * 0.4), 0.45, 1) * flick;
  // Right thumb owns the forward kick: flick up on the right half of the screen.
  if (Math.abs(tot) < 1.35 && dy < 0 && g.x0 > W * 0.5) doKick(th0, wrapA(th1 - th0), strength);
  else if (Math.abs(dx) > Math.abs(dy)) pl.carve = { rate: -sgn(dx) * 0.95 * strength, t: 0.34 }; // sideways swipe = lean/carve, no kick
}
function doKick(th0, curl, strength) {
  if (pl.st !== 'ground' || pl.kickCd > 0) return;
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
function perfectRelease() { return Math.abs(beatOff()) < FOCUS_WIN && clock - focusEnd > FOCUS_CD; }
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
  const held = clock - (pl.btnT0 || clock), ch = clamp(held / CHARGE_T, 0, 1), perfect = perfectRelease();
  if (pl.st === 'ground') jump(ch, perfect);
  else if (pl.st === 'grind') { const r = pl.rail; endGrind(); pl.st = 'ground'; const p = popV(ch) * 0.8; takeoff(r.u[0] * pl.rv, p, r.u[2] * pl.rv, null); SFX.pop(); if (perfect) startFocus(p); }
}

/* ================= air tricks ================= */
function quadOf(x, y) { return (y < H / 2 ? 'T' : 'B') + (x < W / 2 ? 'L' : 'R'); }
function promptPos(p) { return [p.x * W, p.y * H]; }
function airTap(x, y) {
  const A = pl.air; if (!A || pl.st !== 'air') return false;
  if (A.chase) { // hammer the racing dot (forgiving hitbox)
    const c = A.chase; if (Math.hypot(x - c.x, y - c.y) < c.r * 1.7) { c.got++; SFX.tick(c.got); spark(pl.x, pl.y + 0.5, pl.z, 5, 1.5, 3); if (c.got >= c.need) finishPrompt(c.to); return true; }
    return true; // misses still eaten during a chase
  }
  if (A.trace) { traceFeed(x, y); return true; }
  for (const p of A.prompts) {
    if (p.kind === 'chase' && Math.hypot(x - W / 2, y - H * 0.45) < 30 * UI * 1.8) { choose(p); return true; }
    if (p.kind === 'trace') { choose(p); traceFeed(x, y); return true; }
  }
  // dots before quads
  for (const p of A.prompts) if (p.kind === 'dot') { const [px, py] = promptPos(p); if (Math.hypot(x - px, y - py) < p.r * MIN * 1.25) { choose(p); return true; } }
  const q = quadOf(x, y);
  for (const p of A.prompts) if (p.kind === 'quad' && p.q === q) { choose(p); return true; }
  return false;
}
function airSwipe(dir) {
  if (pl.st !== 'air' || !pl.air || pl.air.trace) return;
  if(pl.wallRide){const wr=pl.wallRide;if(wr.axis==='x')pl.vx=wr.normal*3.8;else pl.vz=wr.normal*3.8;pl.vy=4.6;pl.wallRide=null;flash('WALL POP','#3df5ff');} pl.spinQ += (dir === 'L' ? 1 : -1) * Math.PI; SFX.whoosh(false);
  const p = pl.air.prompts.find(p => p.kind === 'swipe' && p.dir === dir); if (p) choose(p);
}
function choose(p) {
  const A = pl.air;
  if (p.kind === 'chase') {
    A.chase = { to: p.to, need: p.hits, got: 0, x: W * 0.5, y: H * 0.45, tx: W * 0.5, ty: H * 0.45, r: 26 * UI, retarget: 0 };
    A.prompts = []; A.queue.push({ anim: 'windup', dur: 9, loop: true }); SFX.show(); return;
  }
  if (p.kind === 'trace') { A.trace = { to: p.to, pts: SHAPES[p.shape], idx: 0, shape: p.shape }; A.prompts = []; A.queue.push({ anim: 'trace', dur: 9, loop: true }); SFX.show(); return; }
  awardNode(p.to);
}
function awardNode(id) {
  const n = TREE[id], A = pl.air;
  // the points are banked when the animation finishes; land before that and the trick is wasted
  A.queue.push({ anim: n.anim, dur: n.dur, award: { id, name: n.name, pts: n.pts, show: !!n.show } }); A.prompts = (n.next || []).slice(); A.chain++;
  flash(n.name.toUpperCase(), n.show ? '#ffd23f' : '#3df5ff');
  SFX.whoosh(!!n.show); SFX.tick(A.chain);
  if (n.show) { SFX.show(); shake = 0.3; startShowFocus(); }
}
function completeAward(a) {
  addTrick(a.name, a.pts, { show: a.show }); SFX.tick(8);
  if (a.show) { S.shows++; celebrate(SHOW_POSE[a.id] || 'thumbs', 3); }
}
function finishPrompt(to) {
  const A = pl.air; A.chase = null; A.trace = null;
  // drop the looping wind-up so the finisher plays straight away
  if (A.cur && A.cur.loop) A.cur = null; A.queue = A.queue.filter(q => !q.loop);
  awardNode(to);
}
function traceFeed(x, y) {
  const T = pl.air && pl.air.trace; if (!T) return;
  const p = tracePt(T, T.idx);
  if (Math.hypot(x - p[0], y - p[1]) < MIN * 0.075) { T.idx++; SFX.tick(T.idx); if (T.idx >= T.pts.length) finishPrompt(T.to); }
}
function tracePt(T, i) { const p = T.pts[Math.min(i, T.pts.length - 1)]; if (T.shape === 'circ') { const cx = W / 2, cy = H * 0.48, r = MIN * 0.3, a = -Math.PI / 2 + i * TAU / 6; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; } return [W / 2 + (p[0] - 0.5) * MIN * 1.6, p[1] * H]; }
function stepAirAnims(dt) {
  const A = pl.air; if (!A) return {};
  if (!A.cur && A.queue.length) { A.cur = A.queue.shift(); A.cur.t = 0; }
  let P = {};
  if (A.cur) {
    let rate = 1;
    if (!A.chase && !A.trace && (A.queue.length || A.cur.t < A.cur.dur)) { // squeeze queued tricks so they finish before touchdown
      const rem = Math.max(0, A.cur.dur - A.cur.t) + A.queue.reduce((a, q) => a + (q.loop ? 0 : q.dur), 0);
      const hh = Hgt(pl.x, pl.z), tl = (pl.vy + Math.sqrt(Math.max(0, pl.vy * pl.vy + 2 * G * (pl.y - hh)))) / G;
      rate = clamp(rem / Math.max(0.25, tl - 0.08), 1, 1.6);
    }
    A.cur.t += dt * rate; const c = A.cur;
    const p = c.loop ? (c.t % 0.5) / 0.5 : clamp(c.t / c.dur, 0, 1);
    P = ANIM[c.anim](p);
    if (!c.loop && c.t >= c.dur) { if (c.award) completeAward(c.award); A.cur = null; }
  }
  if (A.chase) { // the dot races around
    const c = A.chase; c.retarget -= dt;
    if (c.retarget <= 0 || Math.hypot(c.tx - c.x, c.ty - c.y) < 10) { c.tx = rand(W * 0.12, W * 0.88); c.ty = rand(H * 0.18, H * 0.78); c.retarget = rand(0.25, 0.45); }
    const k = 1 - Math.exp(-dt * 9); c.x += (c.tx - c.x) * k; c.y += (c.ty - c.y) * k;
  }
  return P;
}
function airBusy() { const A = pl.air; if (!A) return false; return A.chase || A.trace || A.queue.length || (A.cur && A.cur.t < A.cur.dur * 0.8); }

/* ================= physics ================= */
const fdir = a => [Math.sin(a), Math.cos(a)]; // facing angle -> (x,z)
function jump(charge, perfect) {
  if (pl.st !== 'ground') return;
  const g = grad(pl.x, pl.z), n = new T3.Vector3(-g[0], 1, -g[1]).normalize();
  const [fx, fz] = fdir(pl.fa), s = g[0] * fx + g[1] * fz, cosA = 1 / Math.sqrt(1 + s * s);
  const hv = pl.v * cosA, p = popV(charge); S.jumps++;
  takeoff(fx * hv + n.x * p * 0.5, pl.v * s * cosA + p * Math.max(0.6, n.y), fz * hv + n.z * p * 0.5, null);
  SFX.pop(); spark(pl.x, pl.y, pl.z, 6, 1, 1.5);
  if (perfect) startFocus(pl.vy);
}
function takeoff(vx, vy, vz, shape) {
  pl.st = 'air'; pl.vx = vx; pl.vy = vy; pl.vz = vz; pl.airT = 0; pl.y += 0.02; pl.spinQ = 0; pl.spinTot = 0; pl.launchShape = shape; pl.launchX = pl.x;
  pl.air = { prompts: TREE.root.next.slice(), queue: [], cur: null, chase: null, trace: null, chain: 0 };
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
  switch (pl.st) { case 'ground': stepGround(dt); break; case 'air': stepAir(dt); break; case 'grind': stepGrind(dt); break; case 'bail': stepBail(dt); break; }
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
  if (pl.turn180) { const turn=pl.turn180; turn.t+=dt; pl.fa=turn.from+Math.PI*ease(turn.t/turn.dur); pl.v*=Math.exp(-dt*0.55); if(turn.t>=turn.dur){pl.fa=turn.from+Math.PI;pl.v=-pl.v;pl.turn180=null;} [fx,fz]=fdir(pl.fa); }
  if (pl.carve) { const c = pl.carve, k = Math.min(dt, c.t); pl.fa += c.rate * k; c.t -= dt; if (c.t <= 0) pl.carve = null; [fx, fz] = fdir(pl.fa); }
  const g = grad(pl.x, pl.z), s = g[0] * fx + g[1] * fz, sl = g[0] * fz - g[1] * fx; // slope along nose / along the right-hand side
  const cosA = 1 / Math.sqrt(1 + s * s);
  let a = -G * s * cosA;
  if (pl.crouch > 0.5 && a * (pl.v || a) > 0) a *= 1.55; // lowered fingers: faster down inclines
  a -= sgn(pl.v) * (GROUND_DRAG_BASE + GROUND_DRAG_QUAD * pl.v * pl.v) * (Math.abs(pl.v) > 0.02 ? 1 : 0);
  const v0 = pl.v; pl.v += a * dt; if (v0 !== 0 && sgn(v0) !== sgn(pl.v) && Math.abs(s) < 0.05) pl.v = 0;
  // sideways slope drift (slides you down transitions if you ride across them)
  pl.vl += -G * sl / Math.sqrt(1 + sl * sl) * dt; pl.vl *= Math.exp(-dt * SIDE_DRIFT_DAMP);
  // soap!
  const [h0, sh0] = hInfo(pl.x, pl.z);
  if (sh0 && sh0.soap && S.soapCd <= 0) { pl.v += sgn(pl.v || 1) * 5; S.soapCd = 1.5; flash('SLIPPERY!', '#bff'); if (S.combo) addTrick('Soap Slide', 200); spark(pl.x, pl.y, pl.z, 14, 2, 2); }
  const hs = pl.v * cosA * dt, rx = fz, rz = -fx; // right vector
  const nx = pl.x + fx * hs + rx * pl.vl * dt, nz2 = pl.z + fz * hs + rz * pl.vl * dt;
  // vert lip: launch straight up
  if (sh0 && sh0.vert) {
    const d = sh0.dir > 0 ? pl.x - sh0.xa : sh0.xb - pl.x, outward = sgn(fx * sh0.dir * pl.v);
    if (d > QPD - 0.12 && outward > 0 && Math.abs(fx) > 0.25) {
      const sp = Math.abs(pl.v);
      pl.x = sh0.dir > 0 ? sh0.xb - 0.08 : sh0.xa + 0.08;
      pl.vert = sh0.dir; takeoff(0, sp * 0.97 * Math.abs(fx), pl.v * fz * 0.6, sh0); return;
    }
  }
  const [h1] = hInfo(nx, nz2);
  const edgeSamples=[[nx+fx*0.42,nz2+fz*0.42],[nx-fx*0.42,nz2-fz*0.42],[nx+rx*0.34,nz2+rz*0.34],[nx-rx*0.34,nz2-rz*0.34]];
  // Ignore footprint samples on the same continuous ramp/curve as the board centre.
  // Otherwise the rising edge of a half-pipe is misclassified as a fixture wall.
  const edgeObstacle=edgeSamples.some(([ex,ez])=>{const [eh,es]=hInfo(ex,ez);return !!es&&es!==sh0&&eh-(pl.y+s*hs)>0.42;});
  const lb=levelBounds();
  if (h1 - (pl.y + s * hs) > 0.32 || edgeObstacle || nx < lb[0]+0.55 || nx > lb[1]-0.55 || nz2 < lb[2]+0.55 || nz2 > lb[3]-0.55) {
    if (Math.abs(pl.v) > 2) { SFX.bonk(); flash('BONK', '#fff'); shake = 0.15; }
    pl.v = -pl.v * 0.3; pl.vl = 0; return;
  }
  const vyNew = (h1 - pl.y) / dt;
  // leave the ground when it falls away faster than gravity can pull you down
  if (h1 < pl.y + s * hs - 0.06 || (pl.vyT - vyNew) / dt > G * 1.05 && pl.vyT > 0.5) {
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
function stepAir(dt) {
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
  if(pl.vy<0)for(const r of RAILS){if(!r.active)continue;const t=clamp(((nx-r.a[0])*r.u[0]+(nz2-r.a[2])*r.u[2])/(r.u[0]*r.u[0]+r.u[2]*r.u[2]),0,r.len),cx=r.a[0]+r.u[0]*t,cy=r.a[1]+r.u[1]*t,cz=r.a[2]+r.u[2]*t,dist=Math.hypot(nx-cx,nz2-cz);if(dist<1.35&&py>=cy-0.9&&ny<=cy+0.45&&t>0.05&&t<r.len-0.05){const approach=pl.vx*r.u[0]+pl.vz*r.u[2],snap=Math.min(1,Math.max(0.25,(1.35-dist)/0.7));pl.vx=lerp(pl.vx,r.u[0]*approach,snap);pl.vz=lerp(pl.vz,r.u[2]*approach,snap);startGrind(r,t);return;}}
  // Surface-specific wall rides. Tile grips; shower glass is faster but less stable.
  if(pl.wallRide){const wr=pl.wallRide,s=wr.surface,tan=wr.axis==='x'?pl.vz:pl.vx,gr=s.grip;pl.vy=Math.max(-2.4,pl.vy-G*(0.18+0.42*(1-gr))*dt);const v=tan*Math.exp(-dt*(0.45+2.1*(1-gr)));if(wr.axis==='x'){nx=s.value+wr.normal*0.32;nz2=pz+v*dt;pl.vx=0;pl.vz=v;}else{nz2=s.value+wr.normal*0.32;nx=px+v*dt;pl.vz=0;pl.vx=v;}wr.t+=dt;if(py<s.y0-0.5||ny>s.y1+1.5||Math.abs(v)<1)pl.wallRide=null;else{pl.vy=Math.min(pl.vy,0.8);if(clock-(wr.flashAt||-1)>0.65){wr.flashAt=clock;flash('WALL RIDE · '+s.name.toUpperCase(),s.color);}}}
  else{let chosen=null,best=1.25;for(const s of WALL_RIDE_SURFACES){const c=s.axis==='x'?nx:nz2,d=Math.abs(c-s.value),along=s.axis==='x'?nz2:nx,vel=s.axis==='x'?pl.vx:pl.vz;if(d<best&&along>=s.lo&&along<=s.hi&&py>=s.y0&&ny<=s.y1&&(s.value-c)*vel>0&&Math.abs(vel)>1.6){chosen={surface:s,axis:s.axis,normal:Math.sign(c-s.value)||-Math.sign(vel),t:0};best=d;}}if(chosen){pl.wallRide=chosen;if(chosen.axis==='x'){nx=chosen.surface.value+chosen.normal*0.32;pl.vx=0;}else{nz2=chosen.surface.value+chosen.normal*0.32;pl.vz=0;}pl.vy=Math.min(pl.vy,0.8);flash('WALL RIDE · '+chosen.surface.name.toUpperCase(),chosen.surface.color);}}
  const [h1] = hInfo(nx, nz2);
  const boardEdgeH=Math.max(Hgt(nx+0.42,nz2),Hgt(nx-0.42,nz2),Hgt(nx,nz2+0.34),Hgt(nx,nz2-0.34));
  if (Math.max(h1,boardEdgeH) > ny + 0.45 && Math.max(h1,boardEdgeH) > py + 0.2) { // deck footprint hit a fixture side
    const hx = Math.max(Hgt(nx,pz),Hgt(nx+0.42,pz),Hgt(nx-0.42,pz)), hz = Math.max(Hgt(px,nz2),Hgt(px,nz2+0.34),Hgt(px,nz2-0.34));
    if (hx > ny + 0.3) { pl.vx = -pl.vx * 0.35; nx = px; } if (hz > ny + 0.3) { pl.vz = -pl.vz * 0.35; nz2 = pz; }
    if (nx === px && nz2 === pz) { pl.vx = -pl.vx * 0.35; pl.vz = -pl.vz * 0.35; }
    SFX.bonk(); shake = 0.15; flash('BONK', '#fff');
  }
  pl.x = nx; pl.z = nz2; pl.y = ny;
  if (pl.vert) pl.x = clamp(pl.x, QP_L.xa + 0.05, QP_R.xb - 0.08);
  const hh = Hgt(pl.x, pl.z);
  if (pl.y <= hh) land(hh);
}
function land(h) {
  const g = grad(pl.x, pl.z), n = new T3.Vector3(-g[0], 1, -g[1]).normalize();
  const V = new T3.Vector3(pl.vx, pl.vy, pl.vz), vn = V.dot(n), Vt = V.clone().addScaledVector(n, -vn);
  let th = new T3.Vector3(Vt.x, 0, Vt.z); if (th.lengthSq() < 0.01) th.set(-g[0], 0, -g[1]); if (th.lengthSq() < 1e-6) th.set(...fdir(pl.fa).flatMap((v, i) => i ? [0, v] : [v])); th.normalize();
  const [fx, fz] = fdir(pl.fa), dot = fx * th.x + fz * th.z;
  pl.y = h; pl.vert = 0;
  endFocus();
  const A = pl.air, spd = Vt.length(), psi = Math.acos(clamp(Math.abs(dot), 0, 1)); // 0 = lined up with travel, 90deg = fully sideways
  if (spd > 1.5 && psi > STACK_ANGLE) return bail('Landed sideways');
  // a trick that was still mid-animation (or a stunt prompt left hanging) earns nothing
  const wasted = A && (A.chase || A.trace || A.cur && A.cur.award || A.queue.some(q => q.award));
  if (wasted) flash('TRICK WASTED', '#ff9d9d');
  // otherwise the board just carries on the way it's facing: lined up = straight on, angled = that way, with some speed lost
  pl.v = (dot >= 0 ? 1 : -1) * spd * (0.72 + 0.28 * Math.cos(psi)); pl.spinQ = 0;
  if (psi > 0.35) flash('OFF-ANGLE', '#ffb347');
  const sloppy = psi > 0.35;
  // spin + air bonuses
  const deg = Math.round(Math.abs(pl.spinTot) / Math.PI) * 180;
  if (deg >= 180) { addTrick(deg + ' Spin', { 180: 100, 360: 250, 540: 500, 720: 900, 900: 1400 }[deg] || 2000); if (deg >= 540) goal('spin'); }
  if (pl.airT > 1.6 && S.combo) addTrick('Big Air', 250);
  for (const gp of GAPS) if (pl.launchShape === gp.from && pl.x >= gp.toX[0] && pl.x <= gp.toX[1]) addTrick(gp.name, gp.pts);
  if (S.combo && S.combo.entries.some(e => e.show)) goal('show');
  if (S.combo && !sloppy && beatDist() < 0.09 && clock - pl.lastBeat > 0.5) { S.combo.bonus++; pl.lastBeat = clock; flash('ON BEAT +1x', '#ff3d7f'); SFX.beat(); }
  pl.air = null; pl.st = 'ground'; pl.vl = 0;  pl.vyT = 0; pl.spinTot = 0;
  const imp = clamp(-vn / 14, 0, 1); SFX.land(imp); shake = Math.max(shake, imp * 0.25); spark(pl.x, pl.y, pl.z, 4 + imp * 12 | 0, 2, 1.5);
  if (S.combo) S.combo.groundT = 0;
}
function startGrind(r, t) {
  endFocus();
  const hv = pl.vx * r.u[0] + pl.vz * r.u[2], [fx, fz] = fdir(pl.fa), al = Math.abs(fx * r.u[0] + fz * r.u[2]);
  pl.st = 'grind'; pl.rail = r; pl.rt = t; pl.rv = sgn(hv || 1) * Math.max(Math.abs(hv), 4); pl.wallRide=null;
  pl.fa = al > 0.55 ? Math.atan2(r.u[0] * sgn(fx * r.u[0] + fz * r.u[2]), r.u[2] * sgn(fx * r.u[0] + fz * r.u[2])) : Math.atan2(-r.u[2], r.u[0]);
  pl.grindName = al > 0.55 ? '50-50' : 'Boardslide';
  pl.spinQ = 0; pl.air = null;
  pl.grindE = addTrick(pl.grindName, 80, { rate: 240 });
  flash(r.name.toUpperCase(), '#ffd23f'); SFX.land(0.4);
}
function endGrind() { pl.grindE = null; }
function stepGrind(dt) {
  const r = pl.rail; if (pl.grindE) pl.grindE.t += dt;
  if (r.name === 'Toothbrush' || (activeLevel!==0&&r.active)) { S.railT += dt; if (S.railT > 1) goal('rail'); }
  pl.rv -= sgn(pl.rv) * RAIL_DRAG * dt; pl.rt += pl.rv * dt;
  pl.x = r.a[0] + r.u[0] * pl.rt; pl.y = r.a[1] + r.u[1] * pl.rt; pl.z = r.a[2] + r.u[2] * pl.rt;
  if (Math.random() < 0.8) spark(pl.x, pl.y, pl.z, 1, 1, 1.5);
  if (pl.rt < 0 || pl.rt > r.len || Math.abs(pl.rv) < 1) {
    endGrind(); pl.st = 'ground';
    takeoff(r.u[0] * pl.rv, 1.2, r.u[2] * pl.rv, null);
    pl.air.prompts = TREE.root.next.slice();
  }
}
function bail(why) {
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
  if (pl.bailT <= 0) { pl.st = 'ground'; pl.v = 0; pl.vl = 0; pl.vyT = 0; pl.y = Hgt(pl.x, pl.z); pl.bail = null; }
}
function pickups() {
  LETTERS0.forEach((L, i) => {
    if (!S.letters[i] || S.letters[i].got) return;
    if (Math.hypot(pl.x - L[1], pl.y + 0.4 - L[2], pl.z - L[3]) < 1.5) { S.letters[i].got = true; letterSprites[i].visible = false; SFX.collect(); flash(L[0] + '!', '#ffd23f'); spark(L[1], L[2], L[3], 20, 3, 4); if (S.letters.every(l => l.got)) goal('handy'); }
  });
}

/* ================= camera + rig sync ================= */
const camS = { x: 0, y: 3, z: 0, a: 0, fov: 66 };
function travelAngle() {
  if (pl.st === 'air') { const h = Math.hypot(pl.vx, pl.vz); return h > 1.5 ? Math.atan2(pl.vx, pl.vz) : null; }
  if (pl.st === 'grind') return Math.atan2(pl.rail.u[0] * pl.rv, pl.rail.u[2] * pl.rv);
  if (pl.st === 'ground') return Math.abs(pl.v) > 0.8 ? pl.fa + (pl.v < 0 ? Math.PI : 0) : pl.fa;
  return null;
}
function updateCam(dt, snap) {
  const ta = travelAngle(); if (ta !== null) camS.a += wrapA(ta - camS.a) * (snap ? 1 : 1 - Math.exp(-dt * (pl.st === 'air' ? 1.2 : 3)));
  const dist = 1.45 + clamp(Math.abs(pl.v || 0) / 14, 0, 0.55), hgt = 0.9 + (pl.st === 'air' ? 0.35 : 0);
  const CAM_SIDE = -0.32; // look over the back of the hand (3/4 view), like the reference photos
  let tx = pl.x - Math.sin(camS.a + CAM_SIDE) * dist, tz = pl.z - Math.cos(camS.a + CAM_SIDE) * dist, ty = pl.y + hgt;
  if (pl.vert) { tx = pl.x - pl.vert * 8.5; tz = pl.z; ty = pl.y + 0.5; }
  const cb=levelBounds(); tx = clamp(tx, cb[0]+1, cb[1]-1); tz = clamp(tz, cb[2]+1, cb[3]-1);
  ty = Math.max(ty, Hgt(tx, tz) + 1.0);
  const k = snap ? 1 : 1 - Math.exp(-dt * (pl.vert ? 4 : 16));
  camS.x = lerp(camS.x, tx, k); camS.z = lerp(camS.z, tz, k); camS.y = lerp(camS.y, ty, snap ? 1 : 1 - Math.exp(-dt * 4));
  const sp = pl.st === 'air' ? Math.hypot(pl.vx, pl.vy, pl.vz) : Math.abs(pl.v || 0);
  camS.fov = lerp(camS.fov, 60 + clamp(sp, 0, 18) * 0.45 - (1 - tscale) * 9, 1 - Math.exp(-dt * 3));
  camera.fov = camS.fov; camera.updateProjectionMatrix();
  const sh = shake * 0.25;
  camera.position.set(camS.x + rand(-sh, sh), camS.y + rand(-sh, sh), camS.z + rand(-sh, sh));
  camera.lookAt(pl.x + Math.sin(camS.a) * 0.9, pl.y + (pl.vert ? 0.2 : 0.42), pl.z + Math.cos(camS.a) * 0.9);
}
const _n = new T3.Vector3(), _f = new T3.Vector3(), _r = new T3.Vector3(), _qa = new T3.Quaternion(), _qs = new T3.Quaternion();
function syncRig(dt, P) {
  rig.position.set(pl.x, pl.y, pl.z);
  // up vector: ground normal on the ground, drifting to world-up in the air; vertical on vert airs
  if (pl.st === 'ground' || pl.st === 'bail') { const g = grad(pl.x, pl.z); _n.set(-g[0], 1, -g[1]).normalize(); }
  else if (pl.st === 'air' && pl.vert) _n.set(-pl.vert, 0.05, 0).normalize();
  else _n.set(0, 1, 0);
  pl.up.lerp(_n, 1 - Math.exp(-dt * (pl.st === 'air' ? 3 : 18))).normalize();
  const [fx, fz] = fdir(pl.fa);
  if (pl.st === 'air' && pl.vert) _f.set(0, 1, 0); else _f.set(fx, 0, fz);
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
  pose.lean = pl.carve ? clamp(pl.carve.rate * 0.12, -0.25, 0.25) : 0;
  if (pl.st === 'grind') { pose.hipY = 0.5; if (pl.grindName === 'Boardslide') pose.yaw = Math.PI / 2; }
  if (pl.st === 'bail' && pl.bail) {
    const b = pl.bail; applyPose({ hipY: 0.6, tips: 1, splay: 0.6 }, dt);
    boardPivot.position.copy(b.bp); boardPivot.rotation.copy(b.rot);
    handBody.position.add(b.fp); handBody.rotation.x += b.fr; handBody.rotation.z += b.fr * 0.5;
    return;
  }
  applyPose(pose, dt);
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
function drawHUD(dt) {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.clearRect(0, 0, W, H);
  const u = UI, pulse = Math.pow(1 - beatPhase(), 5);
  // speed lines
  const sp = pl.st === 'air' ? Math.hypot(pl.vx, pl.vz) : Math.abs(pl.v || 0);
  if (sp > 10) { ctx.strokeStyle = `rgba(255,255,255,${clamp((sp - 10) / 10, 0, 0.5)})`; ctx.lineWidth = 2; ctx.beginPath(); for (let i = 0; i < 14; i++) { const a = rand(0, TAU), r0 = MIN * rand(0.45, 0.6); ctx.moveTo(W / 2 + Math.cos(a) * r0, H / 2 + Math.sin(a) * r0); ctx.lineTo(W / 2 + Math.cos(a) * r0 * 1.6, H / 2 + Math.sin(a) * r0 * 1.6); } ctx.stroke(); }
  if (pl.st === 'air' && pl.air) drawPrompts();
  txt(fmt(S.score), 16 * u, 30 * u, 34 * u, '#fff');
  txt('BEST ' + fmt(Math.max(best, S.score)), 18 * u, 56 * u, 14 * u, '#ffd23f');
  if(gameMode==='timed'){const tl=Math.max(0,Math.ceil(S.time));txt(Math.floor(tl/60)+':'+String(tl%60).padStart(2,'0'),W/2-118*u,28*u,(30+pulse*4)*u,S.time<10?'#ff3d7f':'#fff','center');}else txt('FREE ROAM',W/2-118*u,28*u,25*u,'#7cff6b','center');
  const bi = AU.on ? Math.floor((AU.ctx.currentTime - AU.t0) / BEAT) % 4 : 0;
  for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(W / 2 - 118 * u + (i - 1.5) * 14 * u, 52 * u, (i === bi ? 4.5 : 3) * u, 0, TAU); ctx.fillStyle = i === bi ? '#ff3d7f' : '#fff6'; ctx.fill(); }
  let lx = W - 200 * u; S.letters.forEach(L => { txt(L.c, lx, 30 * u, 26 * u, L.got ? '#ffd23f' : '#ffffff40', 'center', 'Bangers', L.got); lx += 22 * u; });
  // Dedicated pause button with a clear hit target (inPause uses this same corner).
  rrect(W-58*u,8*u,48*u,44*u,8*u); ctx.fillStyle='rgba(26,15,36,0.9)'; ctx.fill(); ctx.lineWidth=2*u; ctx.strokeStyle='#ffd23f'; ctx.stroke();
  ctx.fillStyle='#fff'; ctx.globalAlpha=0.9; rrect(W-44*u,17*u,8*u,26*u,2*u); ctx.fill(); rrect(W-29*u,17*u,8*u,26*u,2*u); ctx.fill(); ctx.globalAlpha=1;
  txt(Math.round(sp * 3) + ' km/h*', 18 * u, H - 20 * u, 14 * u, '#fff8', 'left', 'Bangers', false);
  // combo
  if (S.combo && S.combo.entries.length) {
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
  if (S.banners.length) {
    const b = S.banners[0]; b.t += dt; const y = 108 * u - 90 * u * (1 - ease(b.t / 0.25)) - (b.t > 2.2 ? 120 * u * ease((b.t - 2.2) / 0.3) : 0);
    ctx.save(); ctx.translate(W / 2, y); ctx.rotate(-0.03); rrect(-170 * u, -26 * u, 340 * u, 56 * u, 10 * u); ctx.fillStyle = OUT; ctx.fill();
    txt(b.big, 0, -6 * u, 28 * u, b.col, 'center'); txt(b.small, 0, 17 * u, 14 * u, '#fff', 'center', 'Bangers', false); ctx.restore();
    if (b.t > 2.5) S.banners.shift();
  }
  // Left-thumb jump button: left-centre, away from the right-thumb kick lane.
  if (pl.st !== 'air') {
    const B = btnGeom(), held = !!input.btn, ch = held ? clamp((clock - (pl.btnT0 || clock)) / CHARGE_T, 0, 1) : 0;
    const cd = clock - focusEnd < FOCUS_CD, off = beatOff(), inWin = Math.abs(off) < FOCUS_WIN && !cd;
    // beat cue: a ring that closes on the button exactly when a release gives FOCUS
    const cue = ((beatPhase() - CUE_OFF / BEAT) % 1 + 1) % 1, cr = B.r * (1 + 1.5 * (1 - cue));
    ctx.globalAlpha = cd ? 0.25 : 0.35 + 0.65 * cue; ctx.beginPath(); ctx.arc(B.x, B.y, cr, 0, TAU); ctx.lineWidth = (3 + cue * 4) * u; ctx.strokeStyle = inWin ? '#ffd23f' : '#fff'; ctx.stroke(); ctx.globalAlpha = 1;
    ctx.beginPath(); ctx.arc(B.x, B.y, B.r * (held ? 0.92 : 1), 0, TAU); ctx.fillStyle = inWin && held ? '#ffd23fdd' : held ? '#ff3d7fcc' : '#ff3d7f88'; ctx.fill(); ctx.lineWidth = 5; ctx.strokeStyle = OUT; ctx.stroke();
    if (ch > 0) { ctx.beginPath(); ctx.arc(B.x, B.y, B.r + 7 * u, -Math.PI / 2, -Math.PI / 2 + TAU * ch); ctx.lineWidth = 7 * u; ctx.strokeStyle = ch >= 1 ? '#ffd23f' : '#3df5ff'; ctx.stroke(); }
    txt(held ? 'RELEASE' : 'JUMP', B.x, B.y + 2, (held ? 14 : 22) * u, '#fff', 'center');
    if (S.jumps < 4 && !held && S.seenKick) txt('LEFT: hold jump · RIGHT: flick up to kick · AIR: use both thumbs', W / 2, H - 42 * u, 13 * u, '#fff', 'center', 'Bangers', false);
  }
  // flow meter (rapid swipes)
  if (pl.flow > 0) { for (let i = 0; i < FLOW_MAX; i++) { ctx.fillStyle = i < pl.flow ? (pl.flow >= FLOW_MAX ? '#ffd23f' : '#7cff6b') : '#ffffff30'; rrect(18 * u + i * 13 * u, H - 62 * u, 10 * u, 16 * u, 3 * u); ctx.fill(); } txt('FLOW', 18 * u, H - 74 * u, 13 * u, '#7cff6b', 'left'); }
  // focus vignette
  if (tscale < 0.92) { const a = clamp((1 - tscale) * 1.1, 0, 0.8), gr = ctx.createRadialGradient(W / 2, H / 2, MIN * 0.25, W / 2, H / 2, Math.max(W, H) * 0.7); gr.addColorStop(0, 'rgba(61,245,255,0)'); gr.addColorStop(1, `rgba(20,10,60,${a})`); ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H); txt(pl.showFocus ? 'SPECIAL · TAP TO RESUME' : 'FOCUS', W / 2, H - 18 * u, 18 * u, '#ffd23f', 'center'); }
  if (!S.seenKick) { ctx.globalAlpha = 0.6 + 0.4 * Math.sin(clock * 5); txt('SWIPE UP TO KICK  ·  ANGLE IT TO TURN', W / 2, H * 0.27, 20 * u, '#fff', 'center'); const ay = H * 0.75 - ((clock * 1.5) % 1) * 70 * u; txt('⇧', W * 0.78, ay, 46 * u, '#ffd23f', 'center'); ctx.globalAlpha = 1; }
  else if (pl.st === 'grind') txt('TAP DROP TO POP OFF THE RAIL', W / 2, H * 0.34, 15 * u, '#fff', 'center');
}
function drawPrompts() {
  const A = pl.air, u = UI;
  ctx.save();
  for (const p of A.prompts) {
    const n = TREE[p.to], label = n ? n.name : '';
    if (p.kind === 'quad') {
      const x = p.q[1] === 'L' ? 0 : W / 2, y = p.q[0] === 'T' ? 0 : H / 2;
      ctx.fillStyle = A.chain ? 'rgba(61,245,255,0.13)' : 'rgba(255,255,255,0.08)'; ctx.fillRect(x + 4, y + 4, W / 2 - 8, H / 2 - 8);
      ctx.strokeStyle = A.chain ? '#3df5ffaa' : '#ffffff55'; ctx.lineWidth = 3; ctx.setLineDash([14, 10]); ctx.strokeRect(x + 6, y + 6, W / 2 - 12, H / 2 - 12); ctx.setLineDash([]);
      txt(label, x + W / 4, y + H / 4 + (p.q[0] === 'T' ? 20 * u : -10 * u), 22 * u, A.chain ? '#3df5ff' : '#ffffffcc', 'center');
    } else if (p.kind === 'dot') {
      const [x, y] = promptPos(p), r = p.r * MIN, pul = 1 + 0.12 * Math.sin(clock * 12);
      ctx.beginPath(); ctx.arc(x, y, r * pul, 0, TAU); ctx.fillStyle = '#ff3d7fcc'; ctx.fill(); ctx.lineWidth = 5; ctx.strokeStyle = OUT; ctx.stroke();
      ctx.beginPath(); ctx.arc(x, y, r * 0.55, 0, TAU); ctx.lineWidth = 3; ctx.strokeStyle = '#ffd23f'; ctx.stroke();
      txt(label, x, y + r + 16 * u, 15 * u, '#fff', 'center');
    } else if (p.kind === 'swipe') {
      const x = p.dir === 'L' ? W * 0.3 : W * 0.7, y = H * 0.5, o = ((clock * 2) % 1) * 40 * u * (p.dir === 'L' ? -1 : 1);
      txt(p.dir === 'L' ? '⟸' : '⟹', x + o, y, 70 * u, '#7cff6b', 'center'); txt('SWIPE ' + (p.dir === 'L' ? 'LEFT' : 'RIGHT') + ': ' + label, x, y + 46 * u, 15 * u, '#fff', 'center');
    } else if (p.kind === 'chase') {
      ctx.beginPath(); ctx.arc(W / 2, H * 0.45, 30 * u, 0, TAU); ctx.fillStyle = '#ffd23f'; ctx.fill(); ctx.lineWidth = 5; ctx.strokeStyle = OUT; ctx.stroke();
      txt('TAP → HAMMER IT ×' + p.hits + ': ' + label, W / 2, H * 0.45 + 50 * u, 15 * u, '#fff', 'center');
    } else if (p.kind === 'trace') {
      txt('TAP TO START TRACE: ' + label, W / 2, H * 0.5, 18 * u, '#fff', 'center');
    }
  }
  // trace prompt starts on any tap
  if (A.chase) {
    const c = A.chase; ctx.beginPath(); ctx.arc(c.x, c.y, c.r * (1 + 0.15 * Math.sin(clock * 30)), 0, TAU); ctx.fillStyle = '#ffd23f'; ctx.fill(); ctx.lineWidth = 5; ctx.strokeStyle = OUT; ctx.stroke();
    txt(c.got + '/' + c.need, c.x, c.y + 1, 16 * u, OUT, 'center', 'Bangers', false);
    txt(TREE[c.to].name + '!  HAMMER IT', W / 2, H - 40 * u, 20 * u, '#ffd23f', 'center');
  }
  if (A.trace) {
    const T = A.trace; ctx.lineWidth = 8 * u; ctx.lineCap = 'round'; ctx.setLineDash([16, 14]); ctx.strokeStyle = '#ffffff88'; ctx.beginPath();
    for (let i = 0; i < T.pts.length; i++) { const p = tracePt(T, i); i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); } ctx.stroke(); ctx.setLineDash([]);
    if (T.idx > 0) { ctx.strokeStyle = '#7cff6b'; ctx.beginPath(); for (let i = 0; i < T.idx; i++) { const p = tracePt(T, i); i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); } ctx.stroke(); }
    for (let i = 0; i < T.pts.length - 1; i++) { const p = tracePt(T, i), nx = i === T.idx || (T.idx === T.pts.length - 1 && i === 0); ctx.beginPath(); ctx.arc(p[0], p[1], (nx ? 22 : 14) * u, 0, TAU); ctx.fillStyle = i < T.idx ? '#7cff6b' : nx ? '#ffd23f' : '#fff'; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = OUT; ctx.stroke(); if (i === 0 && T.idx === 0) txt('START', p[0], p[1] - 34 * u, 15 * u, '#ffd23f', 'center'); }
    txt(TREE[T.to].name + '!  TRACE IT', W / 2, H - 40 * u, 20 * u, '#ffd23f', 'center');
  }
  if (!A.chain && !A.chase && !A.trace) txt('◀ SWIPE TO SPIN ▶', W / 2, H / 2, 16 * u, '#ffffffaa', 'center');
  ctx.restore();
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
function openSettings(from) { settingsReturn = from; menuPage = 'settings'; }
function drawSettingsPanel(px, py, pw, u) {
  const bx = px + 8 * u, bw = pw - 16 * u, bh = 38 * u, gap = 7 * u;
  const y = py + 22 * u;
  txt('SETTINGS', px + pw / 2, py - 2 * u, 21 * u, '#3df5ff', 'center');
  button(gyro.enabled ? 'GYRO STEERING: ON' : 'GYRO STEERING: OFF', bx, y, bw, bh,
    () => setGyroEnabled(!gyro.enabled), gyro.enabled ? '#287f91' : '#66527f');
  button('SENSITIVITY: ' + SENSITIVITY_NAMES[settings.gyroSensitivity], bx, y + bh + gap, bw, bh, () => {
    settings.gyroSensitivity = (settings.gyroSensitivity + 1) % SENSITIVITY.length; saveSettings();
  }, '#6650a4');
  button('INVERT TILT: ' + (settings.gyroInvert ? 'ON' : 'OFF'), bx, y + (bh + gap) * 2, bw, bh, () => {
    settings.gyroInvert = !settings.gyroInvert; saveSettings();
  }, '#6650a4');
  button('CALIBRATE NEUTRAL ANGLE', bx, y + (bh + gap) * 3, bw, bh, () => calibrateGyro(), '#287f91');
  const status = gyroStatusLines();
  txt(status[0], px + pw / 2, y + (bh + gap) * 4 + 1 * u, 11 * u, '#ffd23f', 'center', 'Bangers', false);
  txt(status[1], px + pw / 2, y + (bh + gap) * 4 + 17 * u, 10 * u, '#ffffffbb', 'center', 'Bangers', false);
  txt('TOUCH CONTROLS REMAIN AVAILABLE', px + pw / 2, y + (bh + gap) * 4 + 34 * u, 10 * u, '#ffffff88', 'center', 'Bangers', false);
  button('BACK', bx, py + 267 * u, bw, 36 * u, () => { menuPage = settingsReturn; }, '#65527f');
}
function startGame() { closeUpdatePanel(); newRun(); snapRig = true; updateCam(0, true); mode = 'play'; banner(LEVELS[activeLevel].name, gameMode === 'timed' ? '2-minute line session' : 'Free roam · build your own lines', '#3df5ff'); }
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
  const panelH = menuPage === 'settings' ? 320 * u : menuPage === 'controls' ? 330 * u : menuPage === 'mode' ? 4 * ph + 3 * gap + 58 * u : menuPage === 'home' ? 5 * ph + 4 * gap + 58 * u : menuPage === 'levels' ? 300 * u : 3 * ph + 2 * gap + 56 * u;
  rrect(px - 18 * u, py - 22 * u, pw + 36 * u, panelH, 12 * u);
  ctx.fillStyle = 'rgba(26,15,36,0.88)'; ctx.fill();
  ctx.lineWidth = 2 * u; ctx.strokeStyle = '#ffffff35'; ctx.stroke();
  if (menuPage === 'home') {
    txt('MAIN MENU', px + pw / 2, py - 2 * u, 18 * u, '#3df5ff', 'center');
    const pulse = 1 + Math.pow(1 - beatPhase(), 4) * 0.035;
    button('PLAY', px, py + 24 * u, pw, ph * pulse, () => { menuPage = 'mode'; }, '#ff3d7f');
    button('LEVEL SELECT', px, py + 24 * u + ph + gap, pw, ph, () => { menuPage='levels'; levelPage=0; }, '#7a5cff');
    button('HOW TO PLAY', px, py + 24 * u + (ph + gap) * 2, pw, ph, () => { menuPage = 'controls'; }, '#6650a4');
    button('UPDATE STATUS', px, py + 24 * u + (ph + gap) * 3, pw, ph, () => { menuPage = 'updates'; }, '#287f91');
    button('SETTINGS', px, py + 24 * u + (ph + gap) * 4, pw, ph, () => openSettings('home'), '#287f91');
    txt('PERSONAL BEST ' + fmt(best) + ' · ' + LEVELS[activeLevel].name.toUpperCase(), px + pw / 2, py + 24 * u + (ph + gap) * 5 + 12 * u, 12 * u, '#ffd23f', 'center');
    txt('BUILD ' + ((window.KnuckleUpUpdate && window.KnuckleUpUpdate.version) || '?').toUpperCase() + '  ·  EARLY ACCESS', W - 18 * u, H - 15 * u, 10 * u, '#ffffff88', 'right', 'Bangers', false);
  } else if (menuPage === 'levels') {
    txt('CHOOSE YOUR SPOT', px + pw / 2, py - 2 * u, 21 * u, '#3df5ff', 'center');
    const bh=34*u,top=py+22*u;
    for(let j=0;j<4;j++){const i=levelPage*4+j;if(i>=LEVELS.length)break;const y=top+j*(bh+7*u);button((i===activeLevel?'★ ':'')+LEVELS[i].name,px,y,pw,bh,()=>{selectLevel(i);menuPage='mode';},i===activeLevel?'#ff3d7f':'#6650a4');}
    button('PAGE '+(levelPage+1)+'/4  ·  NEXT ▶',px,top+4*(bh+7*u)+2*u,pw,bh,()=>{levelPage=(levelPage+1)%4;},'#287f91');
    button('BACK',px,top+4*(bh+7*u)+bh+10*u,pw,bh,()=>{menuPage='home';},'#65527f');
  } else if (menuPage === 'mode') {
    txt('CHOOSE YOUR SESSION', px + pw / 2, py - 2 * u, 21 * u, '#3df5ff', 'center');
    button('LEVEL: '+LEVELS[activeLevel].name.toUpperCase()+' · CHANGE', px, py + 24 * u, pw, ph, () => { menuPage='levels'; levelPage=0; }, '#7a5cff');
    button('TIMED · 2 MINUTES', px, py + 24 * u + ph + gap, pw, ph, () => { gameMode='timed'; startGame(); }, '#ff3d7f');
    button('FREE ROAM', px, py + 24 * u + (ph + gap) * 2, pw, ph, () => { gameMode='free'; startGame(); }, '#7cff6b');
    button('BACK', px, py + 24 * u + (ph + gap) * 3, pw, ph, () => { menuPage='home'; }, '#65527f');
  } else if (menuPage === 'controls') {
    txt('HOW TO PLAY', px + pw / 2, py - 2 * u, 21 * u, '#3df5ff', 'center');
    const lines = [
      ['RIGHT THUMB', 'Flick up to kick. Fast repeats build FLOW.'],
      ['LEFT THUMB', 'Hold JUMP to charge, then release for air.'],
      ['IN THE AIR', 'Tap the named quarter to start a trick.'],
      ['CHAIN TRICKS', 'Follow each new prompt before you land.'],
      ['SPIN', 'Swipe left or right while airborne.'],
      ['GROUND 180', 'Draw an inverted U: swipe up, then back down.'],
      ['PAUSE', 'Top-right button (updates live in the menus).'],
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
  const bh = Math.min(42 * u, H * 0.1), gap = Math.min(8 * u, H * 0.02), bx = W * 0.3 - 110 * u, bw = 220 * u, by = Math.max(H * 0.22, H - 16 * u - 5 * bh - 4 * gap);
  button('RESUME', bx, by, bw, bh, () => resumeGame(), '#3df5ff');
  button('RESTART', bx, by + (bh + gap), bw, bh, () => startGame());
  button('SETTINGS', bx, by + (bh + gap) * 2, bw, bh, () => openSettings('pause'), '#287f91');
  button('CHECK FOR UPDATES', bx, by + (bh + gap) * 3, bw, bh, () => checkForUpdates(), '#65527f');
  button('EXIT TO MENU', bx, by + (bh + gap) * 4, bw, bh, () => exitToMenu(), '#a83255');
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
    const A_ = pl.air, fdone = A_ && A_.chain > 0 && !A_.prompts.length && !A_.chase && !A_.trace;
    const tgt = pl.showFocus ? pl.showFocus.scale : pl.focus && pl.st === 'air' ? (fdone ? Math.max(pl.focus.scale, 0.75) : pl.focus.scale) : 1;
    tscale += (tgt - tscale) * (1 - Math.exp(-dt * 14));
    sdt *= (pl.air && (pl.air.chase || pl.air.trace)) ? Math.min(tscale, 0.42) : tscale; // focus slow-mo / showcase bullet-time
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
function finishRun() { mode = 'results'; if (S.score > best) { best = S.score; try { localStorage.setItem('ku3_best', String(best)); } catch (e) {} } if (AU.on) { AU.roll.g.gain.value = 0; AU.grind.g.gain.value = 0; } }
function updateAudio() {
  if (!AU.on) return; const t = AU.ctx.currentTime, r = pl.st === 'ground' ? clamp(Math.abs(pl.v) / 12, 0, 1) : 0;
  AU.roll.g.gain.setTargetAtTime(r * 0.3, t, 0.05); AU.roll.fl.frequency.setTargetAtTime(250 + r * 900, t, 0.05);
  AU.grind.g.gain.setTargetAtTime(pl.st === 'grind' ? 0.22 : 0, t, 0.03);
}
let titleA = 0;
function render(dt) {
  uiBtns = [];
  if (mode === 'title') {
    titleA += dt * 0.25; syncRig(dt, {}); updateHand(dt);
    camera.position.set(pl.x + Math.sin(titleA) * 3.2, pl.y + 1.4, pl.z + Math.cos(titleA) * 3.2); camera.fov = 55; camera.updateProjectionMatrix(); camera.lookAt(pl.x, pl.y + 0.4, pl.z);
  } else if (mode === 'play') { syncRig(dt, lastPose); updateCam(dt); updateHand(dt); }
  for (let i = 0; i < letterSprites.length; i++) { const L = LETTERS0[i]; letterSprites[i].position.y = L[2] + Math.sin(clock * 3 + i) * 0.2; letterSprites[i].material.rotation = Math.sin(clock * 2 + i) * 0.15; }
  renderer.render(scene, camera);
  if (mode === 'play') drawHUD(dt); else if (mode === 'title') drawTitle(); else if (mode === 'pause') drawPause(); else drawResults();
}
function frame(ts) { const now = ts / 1000, dt = Math.min(0.05, now - (last || now)); last = now; tick(dt); render(dt); requestAnimationFrame(frame); }

newRun(); snapRig = true;
window.KU = { levels: LEVELS, get activeLevel(){return activeLevel;}, selectLevel, applyLevelVisibility, runLevelPlayabilityCheck, celebrate, updateHand, HAND, EXTRA, fingerF, fingerB, poseDigit, beatOff, gyro, settings, setGyroEnabled, calibrateGyro, onDeviceOrientation, onDeviceMotion, get clock() { return clock; }, get tscale() { return tscale; }, get S() { return S; }, get pl() { return pl; }, get mode() { return mode; }, set mode(m) { mode = m; }, input, tick, render, startGame, airTap, airSwipe, doKick, jump, groundSwipe, pDown, pMove, pUp, Hgt, TREE, camera, renderer, updateCam, syncRig, btnRelease, step, scene, applyPose, ANIM, get lastPose() { return lastPose; } };
if (!window.KU_TEST) { const go = () => requestAnimationFrame(frame); if (document.fonts && document.fonts.load) Promise.all([document.fonts.load('30px Bangers'), document.fonts.load('30px Marker')]).then(() => { buildLetters(); go(); }, go); else go(); }
})();
