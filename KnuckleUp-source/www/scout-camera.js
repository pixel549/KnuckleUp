/* Stationary first-person scouting inset. Does not write to player physics or input. */
(function () {
  'use strict';
  const KU = window.KU;
  if (!KU || !KU.renderer || !KU.scene || !KU.pl || !window.THREE) return;

  const renderer = KU.renderer, scene = KU.scene, T = window.THREE;
  const scout = new T.PerspectiveCamera(76, 1, 0.08, 260);
  const look = new T.Vector3();
  let yaw = null, pitch = 0.04, stillFor = 0, visible = false, dismissed = false, drag = null, shield = null;
  let inset = null, label = null;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function buildUI() {
    if (inset) return;
    shield = document.createElement('div');
    shield.id = 'ku-scout-shield';
    shield.style.cssText = 'position:fixed;z-index:39;inset:0;background:transparent;touch-action:none;pointer-events:auto;display:none;';
    const block = e => { e.preventDefault(); e.stopPropagation(); };
    ['pointerdown','pointermove','pointerup','pointercancel','click','touchstart','touchmove'].forEach(type => shield.addEventListener(type, block, {passive:false}));
    document.body.appendChild(shield);
    inset = document.createElement('div');
    inset.id = 'ku-scout-inset';
    inset.style.cssText = 'position:fixed;z-index:40;left:12px;top:12px;width:min(32vw,300px);height:min(24vw,184px);min-width:180px;min-height:112px;box-sizing:border-box;border:3px solid #3df5ff;border-radius:9px;box-shadow:0 3px 0 #100a1e,0 0 18px #3df5ff55;background:transparent;touch-action:none;pointer-events:auto;display:none;overflow:hidden;';
    label = document.createElement('div');
    label.innerHTML = '<span>SCOUT CAM · SWIPE TO LOOK</span><button type="button" id="ku-scout-exit">EXIT</button>';
    label.style.cssText = 'position:absolute;left:0;right:0;bottom:0;padding:4px 6px;background:rgba(16,10,30,.88);color:#3df5ff;font:11px system-ui,sans-serif;letter-spacing:.5px;display:flex;align-items:center;justify-content:space-between;gap:6px;pointer-events:auto;text-shadow:0 1px 2px #000;';
    const exit = label.querySelector('button');
    exit.style.cssText = 'border:1px solid #ff3d7f;border-radius:5px;padding:3px 8px;background:#a83255;color:#fff;font:11px system-ui,sans-serif;pointer-events:auto;';
    exit.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); });
    exit.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); dismissed = true; visible = false; inset.style.display = 'none'; shield.style.display = 'none'; drag = null; });
    inset.appendChild(label);
    document.body.appendChild(inset);
    inset.addEventListener('pointerdown', e => {
      if (!visible) return;
      e.preventDefault(); e.stopPropagation();
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      inset.setPointerCapture(e.pointerId);
    });
    inset.addEventListener('pointermove', e => {
      if (!drag || drag.id !== e.pointerId) return;
      e.preventDefault(); e.stopPropagation();
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.x = e.clientX; drag.y = e.clientY;
      yaw -= dx * 0.008;
      pitch = clamp(pitch + dy * 0.006, -1.05, 1.05);
    });
    const end = e => { if (drag && drag.id === e.pointerId) { e.preventDefault(); e.stopPropagation(); drag = null; } };
    inset.addEventListener('pointerup', end);
    inset.addEventListener('pointercancel', end);
    inset.addEventListener('lostpointercapture', () => { drag = null; });
  }

  function isStill() {
    const p = KU.pl;
    return KU.mode === 'play' && p && p.st === 'ground' &&
      Math.abs(p.v || 0) < 0.12 && Math.abs(p.vl || 0) < 0.12;
  }

  function updateVisibility(dt) {
    if (isStill()) stillFor += dt || 0.016;
    else { stillFor = 0; drag = null; }
    if (!isStill()) dismissed = false;
    const next = stillFor >= 0.22 && !dismissed;
    if (next !== visible) {
      visible = next;
      if (visible) yaw = KU.pl.fa || 0;
      buildUI();
      inset.style.display = visible ? 'block' : 'none';
      shield.style.display = visible ? 'block' : 'none';
    }
  }

  function drawInset() {
    if (!visible || !inset || !inset.isConnected) return;
    const p = KU.pl, r = inset.getBoundingClientRect();
    const W = window.innerWidth, H = window.innerHeight;
    const x = Math.round(r.left), y = Math.round(r.top), w = Math.round(r.width), h = Math.round(r.height);
    if (w < 1 || h < 1) return;
    scout.aspect = w / h; scout.updateProjectionMatrix();
    const eyeHeight = 1.65;
    scout.position.set(p.x + Math.sin(yaw) * 0.35, p.y + eyeHeight, p.z + Math.cos(yaw) * 0.35);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    look.set(scout.position.x + Math.sin(yaw) * cp, scout.position.y + sp, scout.position.z + Math.cos(yaw) * cp);
    scout.lookAt(look);
    const oldAutoClear = renderer.autoClear;
    renderer.autoClear = true;
    renderer.setScissorTest(true);
    renderer.setScissor(x, H - y - h, w, h);
    renderer.setViewport(x, H - y - h, w, h);
    renderer.render(scene, scout);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, W, H);
    renderer.autoClear = oldAutoClear;
  }

  const originalRender = KU.render;
  KU.render = function (dt) {
    updateVisibility(dt);
    originalRender(dt);
    drawInset();
  };
  window.KU_SCOUT = { get visible() { return visible; }, get yaw() { return yaw; }, get pitch() { return pitch; } };
})();
