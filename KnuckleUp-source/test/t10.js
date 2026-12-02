const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const pg = await b.newPage({ viewport: { width: 860, height: 400 } });
  const errs = []; pg.on('pageerror', e => errs.push(String(e.stack || e)));
  await pg.addInitScript(() => { window.KU_TEST = true; window.AudioContext = undefined; window.webkitAudioContext = undefined; });
  await pg.goto('file:///home/claude/ku/www/index.html');
  console.log(JSON.stringify(await pg.evaluate(() => { const K = KU, W = innerWidth, H = innerHeight; let bad = 0, maxV = 0, foc = 0, bails = 0;
    for (let run = 0; run < 4; run++) { K.startGame(); K.S.banners = [];
      for (let i = 0; i < 60 * 100; i++) { const r = Math.random();
        if (r < 0.03) { const x = Math.random() * W, y = H - 20; K.pDown(1, x, y); const dx = (Math.random() - .5) * 200; K.pMove(1, x + dx * .3, y - 60); K.pMove(1, x + dx, y - 140); K.pUp(1); }
        else if (r < 0.045) K.pDown(2, W / 2, 56); else if (r < 0.06) K.pUp(2);
        else if (r < 0.1 && K.pl.st === 'air') K.airTap(Math.random() * W, Math.random() * H); else if (r < 0.11) K.airSwipe(Math.random() < .5 ? 'L' : 'R');
        K.tick(1 / 60); if (!(isFinite(K.pl.x + K.pl.y + K.pl.z + K.pl.v))) bad++; maxV = Math.max(maxV, Math.abs(K.pl.v)); if (K.pl.focus) foc++; if (K.mode !== 'play') K.mode = 'play'; }
      bails += K.S.bails; }
    return { bad, maxV: +maxV.toFixed(1), focusTicks: foc, bails }; })));
  console.log('ERRS', errs); await b.close();
})();
