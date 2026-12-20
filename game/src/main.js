/* main.js - input (keyboard and mouse), the game loop, screen flow (title, play, pause, crash, debrief) and ?shot= staging. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const canvas = $('view'), ctx = canvas.getContext('2d');
  const params = new URLSearchParams(window.location.search);
  const seed = parseInt(params.get('seed') || '1', 10) || 1;
  const shot = params.get('shot');
  World.build(seed);

  const G = {
    mode: 'title', p: Flight.create(), m: null, snap: null, t: 0, crashT: 0, endT: 0, last: 0, warnT: 0,
    keys: {}, input: { roll: 0, pitch: 0 }, mouse: { down: false, sx: 0, sy: 0, x: 0, y: 0 },
    frozen: !!shot, crashShown: false, wasMode: 'play',
  };

  /* ---- screens ---- */

  function show(name) {
    ['title', 'pause', 'crash', 'debrief'].forEach((id) => { $(id).hidden = id !== name; });
    $('hud-buttons').hidden = name === 'title' || name === 'debrief';
  }

  function placeDemo() {
    G.p = Flight.create();
    Flight.place(G.p, { x: 2450, y: 1450, z: 150, h: 0.8, v: 50, throttle: 0.55 });
    G.p.roll = -0.1;
  }

  /** Title backdrop: the plane wanders gently over the islands, keeping clear of the hills. */
  function demoFlight(dt) {
    const p = G.p;
    if (p.crash) { placeDemo(); return; }
    const ax = p.x + Math.sin(p.h) * 450, ay = p.y + Math.cos(p.h) * 450;
    const want = Math.max(130, World.heightAt(ax, ay) + 90, World.heightAt(p.x, p.y) + 90);
    p.rollCmd = 0.3 * Math.sin(G.t * 0.35);
    p.pitchCmd = clamp((want - p.z) * 0.02 - p.vz * 0.05, -0.3, 0.45);
    p.throttle = 0.55; p.fuel = 100;
    if (Math.hypot(p.x - 3000, p.y - 2800) > 3200) p.h += Flight.wrapPi(Math.atan2(3000 - p.x, 2800 - p.y) - p.h) * dt * 0.5;
    Flight.step(p, dt);
  }

  function startSortie(leg) {
    Sfx.unlock(); Sfx.click();
    World.build(seed);
    G.m = Missions.create(leg);
    G.p = Flight.create();
    Flight.place(G.p, World.legStarts[leg - 1]);
    G.snap = Missions.snapshot(G.m, G.p);
    G.mode = 'play'; G.t = 0; G.crashT = 0; G.endT = 0; G.crashShown = false;
    G.input.roll = 0; G.input.pitch = 0;
    Render.updateCamera(G.p, 0, true);
    show(null);
  }

  /** Retry the current leg from its start; costs 150 points but never leaves the tank dry. */
  function retryLeg() {
    Sfx.unlock(); Sfx.click();
    World.build(seed);
    G.m = Missions.restore(G.snap);
    G.p = Flight.create();
    Flight.place(G.p, World.legStarts[G.m.leg - 1]);
    G.p.fuel = Math.max(G.snap.fuel, 30); G.p.hull = Math.max(G.snap.hull, 60);
    G.snap = Missions.snapshot(G.m, G.p);
    G.mode = 'play'; G.crashT = 0; G.endT = 0; G.crashShown = false;
    Render.updateCamera(G.p, 0, true);
    show(null);
  }

  function goTitle() {
    Sfx.click();
    World.build(seed); placeDemo(); G.m = null; G.mode = 'title'; show('title');
  }

  function togglePause() {
    if (G.mode === 'play') { G.mode = 'pause'; show('pause'); }
    else if (G.mode === 'pause') { G.mode = 'play'; show(null); }
  }

  function showCrash() {
    const c = G.p.crash, info = Flight.explain(c.cause, G.p);
    $('crash-title').textContent = info[0];
    $('crash-text').textContent = info[1];
    $('crash-stats').textContent = 'Leg ' + G.m.leg + ' · ' + Math.floor(G.m.time) + ' s · score ' + Missions.score(G.m);
    G.crashShown = true; show('crash');
  }

  function fillDebrief() {
    const s = Missions.summary(G.m, G.p), L = s.landing;
    $('deb-rank').textContent = s.rank;
    const card = (name, grade, detail) => '<div class="card"><span class="card-name">' + name + '</span><span class="grade g-' + grade + '">' + grade + '</span><span class="card-detail">' + detail + '</span></div>';
    $('deb-cards').innerHTML =
      card('Ring Run', s.ringGrade, s.rings === null ? 'skipped' : s.rings + ' / 6 rings') +
      card('Parcel Drop', s.dropGrade, s.dropDist === null ? 'skipped' : Math.round(s.dropDist) + ' m · ' + s.dropLabel) +
      card('Home Strip', s.landGrade, L ? 'sink ' + L.sink.toFixed(1) + ' m/s · ' + Math.round(L.offset) + ' m off centre' : 'no landing');
    $('deb-parts').innerHTML = s.parts.map((r) => '<tr><td>' + r[0] + '</td><td class="num">' + (r[1] < 0 ? '−' : '') + Math.abs(r[1]) + '</td></tr>').join('');
    $('deb-total').textContent = s.total;
    const mm = Math.floor(s.time / 60), ss = Math.floor(s.time % 60);
    $('deb-stats').textContent = 'Time ' + mm + ':' + (ss < 10 ? '0' : '') + ss + ' · Fuel ' + Math.round(s.fuel) + '% · Hull ' + Math.round(Math.max(0, s.hull)) + '%';
    show('debrief');
  }

  /* ---- input ---- */

  function readInput(dt) {
    const k = G.keys, p = G.p, W = Render.W, H = Render.H;
    const kr = (k.arrowright || k.d ? 1 : 0) - (k.arrowleft || k.a ? 1 : 0);
    const kp = (k.arrowup ? 1 : 0) - (k.arrowdown ? 1 : 0);
    let mr = 0, mp = 0;
    if (G.mouse.down) { mr = clamp((G.mouse.x - G.mouse.sx) / (W * 0.2), -1, 1); mp = clamp((G.mouse.sy - G.mouse.y) / (H * 0.2), -1, 1); }
    const tr = kr || mr, tp = kp || mp;
    const ease = (cur, tgt, rate) => cur + clamp(tgt - cur, -rate * dt, rate * dt);
    G.input.roll = ease(G.input.roll, tr, tr !== 0 ? 4.2 : 6);
    G.input.pitch = ease(G.input.pitch, tp, tp !== 0 ? 3.4 : 5);
    p.rollCmd = G.input.roll; p.pitchCmd = G.input.pitch;
    if (k.shift || k.w) p.throttle += 0.55 * dt;
    if (k.control || k.s) p.throttle -= 0.55 * dt;
    p.throttle = clamp(p.throttle, 0, 1);
  }

  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'tab'].indexOf(k) >= 0) e.preventDefault();
    if (e.ctrlKey && ['s', 'a', 'd', 'w'].indexOf(k) >= 0) e.preventDefault();
    G.keys[k] = true;
    Sfx.unlock();
    if (e.repeat) return;
    if (k === 'm') { setMuted(!Sfx.muted); return; }
    if (k === 'p' || k === 'escape') { togglePause(); return; }
    if (G.mode === 'title') {
      if (k === 'enter' || k === ' ') startSortie(1);
      else if (k === '1' || k === '2' || k === '3') startSortie(parseInt(k, 10));
    } else if (G.mode === 'play') {
      if (k === ' ') G.m.dropReq = true;
    } else if (G.mode === 'crash' && G.crashShown) {
      if (k === 'r' || k === 'enter') retryLeg(); else if (k === 'n') startSortie(1);
    } else if (G.mode === 'debrief') {
      if (k === 'r' || k === 'enter') startSortie(1); else if (k === 't') goTitle();
    }
  });
  window.addEventListener('keyup', (e) => { G.keys[e.key.toLowerCase()] = false; });
  window.addEventListener('blur', () => { G.keys = {}; G.mouse.down = false; });

  canvas.addEventListener('pointerdown', (e) => {
    Sfx.unlock();
    G.mouse.down = true; G.mouse.sx = G.mouse.x = e.clientX; G.mouse.sy = G.mouse.y = e.clientY;
    if (canvas.setPointerCapture) canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => { G.mouse.x = e.clientX; G.mouse.y = e.clientY; });
  const release = () => { G.mouse.down = false; };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  window.addEventListener('wheel', (e) => {
    if (G.mode !== 'play') return;
    e.preventDefault();
    G.p.throttle = clamp(G.p.throttle - e.deltaY * 0.0006, 0, 1);
  }, { passive: false });

  function setMuted(m) {
    Sfx.setMuted(m);
    $('btn-mute').textContent = m ? 'Sound off (M)' : 'Sound on (M)';
  }
  // Buttons hand focus back right away so Space (parcel drop) never re-presses one.
  const unfocus = () => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); };
  const on = (id, fn) => $(id).addEventListener('click', () => { Sfx.unlock(); unfocus(); fn(); });
  on('btn-start', () => startSortie(1));
  document.querySelectorAll('.leg-btn').forEach((b) => b.addEventListener('click', () => { Sfx.unlock(); unfocus(); startSortie(parseInt(b.getAttribute('data-leg'), 10)); }));
  on('btn-resume', () => { Sfx.click(); togglePause(); });
  on('btn-retry', retryLeg);
  on('btn-restart', () => startSortie(1));
  on('btn-again', () => startSortie(1));
  on('btn-menu', goTitle);
  on('btn-mute', () => { Sfx.click(); setMuted(!Sfx.muted); });
  on('btn-pause', () => { Sfx.click(); togglePause(); });

  /* ---- simulation ---- */

  function playSounds() {
    const p = G.p, m = G.m;
    for (const e of p.events) {
      if (e === 'tree') Sfx.tree();
      else if (e === 'crash') Sfx.crash(p.crash.sea);
      else if (e === 'stall' || e === 'engineout') Sfx.miss();
    }
    for (const e of m.events) {
      if (e === 'chime' || e === 'dropHit') Sfx.chime();
      else if (e === 'miss' || e === 'dropMiss') Sfx.miss();
      else if (e === 'scrape') Sfx.tree();
      else if (e === 'whistle') Sfx.whistle();
      else if (e === 'thump') Sfx.thump();
      else if (e === 'finish') Sfx.fanfare();
    }
  }

  function stepPlay(dt) {
    readInput(dt);
    const p = G.p, m = G.m;
    Flight.step(p, dt);
    Missions.update(m, p, dt);
    if (m.legChanged) G.snap = Missions.snapshot(m, p);
    playSounds();
    G.warnT -= dt;
    if ((p.stallWarn || p.pullUp) && !p.onGround && G.warnT <= 0) { Sfx.warn(); G.warnT = 0.45; }
    if (p.crash) { G.mode = 'crash'; G.crashT = 0; G.crashShown = false; }
    else if (m.done) { G.mode = 'finish'; G.endT = 0; }
  }

  /** After the landing is graded the aircraft rolls to a stop before the debrief appears. */
  function stepFinish(dt) {
    const p = G.p;
    p.throttle = 0; p.rollCmd = 0; p.pitchCmd = 0;
    Flight.step(p, dt);
    G.endT += dt;
    if (G.endT > 1.6 || p.crash) { G.mode = 'debrief'; fillDebrief(); }
  }

  function update(dt) {
    if (G.mode === 'title') demoFlight(dt);
    else if (G.mode === 'play') stepPlay(dt);
    else if (G.mode === 'finish') stepFinish(dt);
    else if (G.mode === 'crash') { G.crashT += dt; if (G.crashT > 1.6 && !G.crashShown) showCrash(); }
    const p = G.p, flying = (G.mode === 'play' || G.mode === 'title' || G.mode === 'finish') && !p.crash && !p.engineOut;
    Sfx.engine(p.throttle, p.v, flying);
  }

  /* ---- drawing ---- */

  function draw() {
    const W = Render.W, H = Render.H, p = G.p, m = G.mode === 'title' ? null : G.m;
    ctx.setTransform(Render.dpr, 0, 0, Render.dpr, 0, 0);
    const sc = { p: p, m: m, t: G.t, crashT: G.crashT, impact: null, showPlane: true };
    if (m && m.leg === 2 && m.parcel === 'carried' && G.mode === 'play') {
      const ip = Missions.predictDrop(p);
      if (Math.hypot(ip.x - World.pad.x, ip.y - World.pad.y) < 1800) sc.impact = ip;
    }
    Render.frame(ctx, sc);
    if (m && G.mode !== 'title' && G.mode !== 'debrief') {
      Hud.draw(ctx, { p: p, m: m, W: W, H: H, t: G.t, target: m.landing ? null : Missions.target(m) });
    }
  }

  function loop(ts) {
    const dt = Math.min(0.05, G.last ? (ts - G.last) / 1000 : 0.016);
    G.last = ts;
    if (G.mode !== 'pause') { G.t += dt; update(dt); }
    Render.updateCamera(G.p, G.mode === 'pause' ? 0 : dt, false);
    draw();
    requestAnimationFrame(loop);
  }

  /* ---- screenshot staging: deterministic, frozen states built through the game's own objects ---- */

  function fakeProgress(m) {
    m.startLeg = 1; m.ringsHit = 5; m.ringsMissed = 1; m.ringPts = 1740;
    m.drop = { dist: 23, points: 1180, label: 'CLOSE' }; m.dropPts = 1180;
  }

  function stageShot(name) {
    G.t = 20.4;
    const p = G.p = Flight.create(), rw = World.runway;
    p.fuel = 100; p.hull = 100;
    if (name === 'flight') {
      const m = G.m = Missions.create(1), r = World.rings[2];
      m.banner = null; m.ring = 2; m.ringsHit = 2; m.ringPts = 690; m.time = 72;
      Flight.place(p, { x: r.x - Math.sin(r.axis) * 330, y: r.y - Math.cos(r.axis) * 330, z: r.z + 14, h: r.axis, v: 52, throttle: 0.62 });
      p.roll = 0.26; p.pitch = 0.03; p.vz = -0.8; p.fuel = 71; p.hull = 94; p.gearDown = false;
      G.mode = 'play'; show(null);
    } else if (name === 'landing') {
      const m = G.m = Missions.create(3);
      m.banner = null; m.time = 181; m.ringsHit = 6; m.ringPts = 2900; m.drop = { dist: 23, points: 1180, label: 'CLOSE' }; m.dropPts = 1180;
      const q = World.runwayPoint(-780, 5);
      Flight.place(p, { x: q[0], y: q[1], z: World.LAND + 31, h: rw.h, v: 37, throttle: 0.24 });
      p.roll = 0.04; p.pitch = -0.03; p.vz = -2.2; p.fuel = 48; p.hull = 88; p.gearDown = true;
      G.mode = 'play'; show(null);
    } else if (name === 'debrief') {
      const m = G.m = Missions.create(3);
      m.banner = null; fakeProgress(m); m.time = 214; m.done = true;
      m.landing = { grade: 'A', points: 1000, sink: 1.7, align: 0.05, offset: 3.2, speed: 35, rating: 78 }; m.landPts = 1000;
      const q = World.runwayPoint(-70, 4);
      Flight.place(p, { x: q[0], y: q[1], z: World.LAND, h: rw.h, v: 0, throttle: 0, onGround: true });
      p.fuel = 38; p.hull = 86;
      G.mode = 'debrief'; fillDebrief();
    } else {
      G.m = null;
      Flight.place(p, { x: 2480, y: 1480, z: 150, h: 0.8, v: 50, throttle: 0.55 });
      p.roll = -0.12; p.pitch = 0.02;
      G.mode = 'title'; show('title');
    }
  }

  function runShot() {
    stageShot(shot);
    let frames = 0;
    const frame = () => {
      Render.updateCamera(G.p, 0, true);
      draw();
      if (++frames < 4) requestAnimationFrame(frame); else window.__shotReady = true;
    };
    requestAnimationFrame(frame);
  }

  /* ---- boot ---- */

  Render.resize(canvas);
  window.addEventListener('resize', () => {
    Render.resize(canvas);
    if (G.frozen) { Render.updateCamera(G.p, 0, true); draw(); }
  });
  setMuted(false);
  if (shot) runShot();
  else {
    placeDemo(); show('title');
    Render.updateCamera(G.p, 0, true);
    requestAnimationFrame(loop);
  }
})();
