const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const pg = await b.newPage({ viewport: { width: 860, height: 400 } });
  const errs = []; pg.on('pageerror', e => errs.push(String(e.stack || e)));
  await pg.addInitScript(() => { window.KU_TEST = true; window.AudioContext = undefined; window.webkitAudioContext = undefined; });
  await pg.goto('file:///home/claude/ku/www/index.html');
  await pg.evaluate(() => Promise.all([document.fonts.load('30px Bangers'), document.fonts.load('30px Marker')]));
  const r = await pg.evaluate(() => {
    const K = KU, out = {}, W = innerWidth, H = innerHeight;
    const reset = () => { K.startGame(); K.S.banners = []; K.pl.x = -50; K.pl.z = 5; K.pl.y = 0; K.pl.fa = 0; K.pl.v = 0; };
    const run = t => { for (let i = 0; i < t * 60; i++) K.tick(1 / 60); };
    const quadXY = q => [W * (q[1] === 'L' ? 0.25 : 0.75), H * (q[0] === 'T' ? 0.25 : 0.75)];
    // heights
    for (const hold of [0, 0.3, 0.8]) { reset(); K.pDown(5, W / 2, 56); run(hold + 0.02); K.pUp(5); let t = 0, mx = 0; while (K.pl.st === 'air' && t < 5) { K.tick(1 / 60); t += 1 / 60; mx = Math.max(mx, K.pl.y); } out['hold' + hold] = { air: +t.toFixed(2), h: +mx.toFixed(2) }; }
    // tiny hop + immediate trick tap then land: must not bail
    reset(); K.pDown(5, W / 2, 56); run(0.02); K.pUp(5); run(0.05); K.airTap(...quadXY('TR')); run(0.2); K.airTap(...quadXY('TR')); let t = 0; while (K.pl.st === 'air' && t < 5) { K.tick(1 / 60); t += 1 / 60; }
    out.hopTrick = { st: K.pl.st, bails: K.S.bails, combo: K.S.combo && K.S.combo.entries.map(e => e.name) };
    // sideways landing = sloppy, no bail
    reset(); K.pDown(5, W / 2, 56); run(0.5); K.pUp(5); run(0.05); K.pl.fa += Math.PI / 2; K.pl.vx = 6; run(2); out.sideways = { st: K.pl.st, bails: K.S.bails };
    // focus: release on the beat
    reset(); K.pDown(5, W / 2, 56); run(0.4); let g = 0; while (Math.abs(K.beatOff()) > 0.025 && g++ < 400) K.tick(1 / 60); const off = K.beatOff(); K.pUp(5);
    out.focus = { off: +off.toFixed(3), has: !!K.pl.focus, scale: K.pl.focus && +K.pl.focus.scale.toFixed(2) };
    // queue 4 taps within 6 ticks (0.1s real) in focus
    let real = 0, tr = 0; const tapped = [];
    const tp = q => { K.airTap(...quadXY(q)); tapped.push(K.pl.air && K.pl.air.chain); };
    run(0.3); tp('TR'); run(0.1); tp('TR'); run(0.1); K.airSwipe('L');
    out.tscale = +K.tscale.toFixed(2); out.queueLen = K.pl.air.queue.length; out.chain = K.pl.air.chain;
    let frames = 0; while (K.pl.st === 'air' && frames < 2000) { K.tick(1 / 60); frames++; } out.focusAirReal = +(frames / 60).toFixed(2); out.landed = { st: K.pl.st, bails: K.S.bails, names: K.S.combo && K.S.combo.entries.map(e => e.name), tscale: +K.tscale.toFixed(2) };
    // cooldown: immediate second perfect release should not focus
    run(0.5); K.pDown(5, W / 2, 56); run(0.4); g = 0; while (Math.abs(K.beatOff()) > 0.025 && g++ < 400) K.tick(1 / 60); K.pUp(5); out.focus2 = !!K.pl.focus;
    // fuzz-ish: tester presses off-beat
    reset(); K.pDown(5, W / 2, 56); run(0.4); g = 0; while (Math.abs(K.beatOff()) < 0.2 && g++ < 400) K.tick(1 / 60); K.pUp(5); out.offBeat = !!K.pl.focus;
    return out;
  });
  console.log(JSON.stringify(r, null, 1)); console.log('ERRS', errs); await b.close();
})();
