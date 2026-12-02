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
    const run = t => { for (let i = 0; i < t * 60; i++) K.tick(1 / 60); };
    const quad = q => [W * (q[1] === 'L' ? 0.25 : 0.75), H * (q[0] === 'T' ? 0.25 : 0.75)];
    K.startGame(); K.S.banners = []; K.pl.x = -50; K.pl.z = 5; K.pl.y = 0; K.pl.fa = Math.PI / 2; K.pl.v = 0;
    K.pDown(5, W / 2, 56); run(0.8); K.pUp(5); K.pl.vx = 4; K.pl.vz = 0; run(0.05);
    K.airTap(...quad('TR')); run(0.1); K.airTap(0.12 * W, 0.45 * H); run(0.05); K.airTap(W / 2, 0.45 * H);
    out.chaseOn = !!(K.pl.air && K.pl.air.chase); out.extMid = K.EXTRA.map(e => +e.w.toFixed(2));
    let g = 0; while (K.pl.air && K.pl.air.chase && g++ < 60) { const c = K.pl.air.chase; K.airTap(c.x, c.y); run(0.03); }
    for (let i = 0; i < 40; i++) { K.tick(1/60); K.render(1/60); } out.hand = K.pl.hand && { pose: K.pl.hand.pose, t: +K.pl.hand.t.toFixed(2) }; out.extW = K.EXTRA.map(e => +e.w.toFixed(2));
    for (let i = 0; i < 10; i++) { K.tick(1/60); K.render(1/60); }
    return out;
  });
  console.log(JSON.stringify(r));
  await pg.screenshot({ path: 'show_air.png' });
  let seen = null;
  for (let k = 0; k < 400 && !seen; k++) { seen = await pg.evaluate(() => { const K = KU; for (let i = 0; i < 3; i++) { K.tick(1/60); K.render(1/60); } return K.pl.hand ? { pose: K.pl.hand.pose, st: K.pl.st, t: K.pl.hand.t } : null; }); }
  console.log('hand seen', JSON.stringify(seen));
  await pg.evaluate(() => { const K = KU; for (let i = 0; i < 30; i++) { K.tick(1/60); K.render(1/60); } });
  await pg.screenshot({ path: 'show_hand.png' });
  console.log('ERRS', errs); await b.close();
})();
