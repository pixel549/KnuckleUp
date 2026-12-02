const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const pg = await b.newPage({ viewport: { width: 860, height: 400 } });
  const errs = []; pg.on('pageerror', e => errs.push(String(e.stack || e)));
  await pg.addInitScript(() => { window.KU_TEST = true; window.AudioContext = undefined; window.webkitAudioContext = undefined; });
  await pg.goto('file:///home/claude/ku/www/index.html');
  await pg.evaluate(() => Promise.all([document.fonts.load('30px Bangers'), document.fonts.load('30px Marker')]));
  const r = await pg.evaluate(() => {
    const K = KU, W = innerWidth, H = innerHeight, out = {};
    const reset = () => { K.startGame(); K.S.banners = []; K.pl.x = -50; K.pl.z = 5; K.pl.y = 0; K.pl.fa = 0; K.pl.v = 0; };
    const run = t => { for (let i = 0; i < t * 60; i++) K.tick(1 / 60); };
    const quad = q => [W * (q[1] === 'L' ? 0.25 : 0.75), H * (q[0] === 'T' ? 0.25 : 0.75)];
    const launch = (hold, vx) => { K.pDown(5, W / 2, 56); run(hold); K.pUp(5); K.pl.vx = vx; K.pl.vz = 0; };
    const untilLand = () => { let g = 0; while (K.pl.st === 'air' && g++ < 1200) K.tick(1 / 60); };
    // A: aligned landing keeps going (travel along +x, facing +x)
    reset(); K.pl.fa = Math.PI / 2; launch(0.5, 6); untilLand(); out.aligned = { st: K.pl.st, v: +K.pl.v.toFixed(2), fa: +K.pl.fa.toFixed(2) };
    // B: 40deg off -> goes the way it faces, slower
    reset(); K.pl.fa = Math.PI / 2 + 0.7; launch(0.5, 6); untilLand(); out.angled = { st: K.pl.st, v: +K.pl.v.toFixed(2), fa: +K.pl.fa.toFixed(2) };
    // C: nearly sideways (85deg) -> stack
    reset(); K.pl.fa = Math.PI / 2 + 1.48; launch(0.5, 6); untilLand(); out.sideways = { st: K.pl.st, bails: K.S.bails };
    // D: unfinished trick earns nothing; finished one scores
    reset(); K.pl.fa = Math.PI / 2; launch(0.02, 4); run(0.05); K.airTap(...quad('TR')); K.airTap(...quad('TR')); K.airTap(...quad('TR')); untilLand(); out.unfinished = { st: K.pl.st, combo: K.S.combo && K.S.combo.entries.map(e => e.name) };
    reset(); K.pl.fa = Math.PI / 2; launch(0.8, 4); run(0.05); K.airTap(...quad('TR')); untilLand(); out.finished = { st: K.pl.st, combo: K.S.combo && K.S.combo.entries.map(e => e.name) };
    // E: laser show: hand pops
    reset(); K.pl.fa = Math.PI / 2; launch(0.8, 4); run(0.05); K.airTap(...quad('TR')); run(0.1); const dotX = 0.12 * W, dotY = 0.45 * H;
    K.airTap(dotX, dotY); out.chaseOn = !!K.pl.air.chase; for (let i = 0; i < 6; i++) { K.airTap(W / 2, H * 0.45); }
    run(0.6); out.hand = K.pl.hand && K.pl.hand.pose; out.extW = K.EXTRA.map(e => +e.w.toFixed(2));
    untilLand(); out.show = K.S.combo && K.S.combo.entries.map(e => e.name);
    return out;
  });
  console.log(JSON.stringify(r)); console.log('ERRS', errs); await b.close();
})();
