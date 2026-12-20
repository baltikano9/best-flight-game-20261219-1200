/* render.js - the sunrise world seen from the chase camera: sky, sea, islands, runway, rings, clouds and the aircraft sprite.
   Pseudo-3D: world points are projected through a yaw/pitch camera; the whole scene is rolled opposite to the bank. */
const Render = (function () {
  'use strict';
  const R = { W: 1280, H: 800, F: 760, cx: 640, cy: 384, dpr: 1, t: 0 };
  const NEAR = 3;
  const FOG = [172, 126, 170];
  const SUN_YAW = 1.75, SUN_ELEV = 0.07;
  const cam = { x: 0, y: 0, z: 100, yaw: 0, pitch: -0.13, roll: 0, sY: 0, cY: 1, sP: 0, cP: 1 };
  const anchor = { x: 640, y: 500, s: 30 };
  R.cam = cam; R.anchor = anchor;
  let sunScr = { x: 0, y: 0, vis: false };

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const mixc = (c, f, t) => [c[0] + (f[0] - c[0]) * t, c[1] + (f[1] - c[1]) * t, c[2] + (f[2] - c[2]) * t];
  const css = (c, a) => (a === undefined || a >= 1 ? 'rgb(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ')' : 'rgba(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ',' + a.toFixed(3) + ')');
  const fogT = (d) => { const t = (d - 500) / 9000; return t <= 0 ? 0 : Math.min(0.82, Math.pow(t, 0.85)); };
  const fogged = (c, d, a) => css(mixc(c, FOG, fogT(d)), a);
  const hash2 = (i, j) => { let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

  /* ---- camera and projection ---- */

  R.resize = function (canvas) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2), w = window.innerWidth, h = window.innerHeight;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    R.W = w; R.H = h; R.dpr = dpr; R.F = Math.min(h * 0.95, w * 0.72); R.cx = w / 2; R.cy = h * 0.48;
  };

  const wrapPi = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };

  /** Chase camera: behind and above, yaw lags the heading a little, horizon rolls and pitches against the aircraft. */
  R.updateCamera = function (p, dt, snap) {
    const k = (rate) => (snap ? 1 : 1 - Math.exp(-dt * rate));
    cam.yaw += wrapPi(p.h - cam.yaw) * k(7);
    cam.roll += (p.roll * 0.6 - cam.roll) * k(6);
    cam.pitch += (-0.13 + p.pitch * 0.5 - cam.pitch) * k(4);
    const D = 23;
    cam.x = p.x - Math.sin(cam.yaw) * D;
    cam.y = p.y - Math.cos(cam.yaw) * D;
    cam.z = Math.max(p.z + 7 - p.pitch * 6, World.heightAt(cam.x, cam.y) + 4);
    cam.sY = Math.sin(cam.yaw); cam.cY = Math.cos(cam.yaw); cam.sP = Math.sin(cam.pitch); cam.cP = Math.cos(cam.pitch);
  };

  /** World point to camera space [right, up, depth]. */
  function camPt(x, y, z) {
    const dx = x - cam.x, dy = y - cam.y, up = z - cam.z;
    const fw = dx * cam.sY + dy * cam.cY, rt = dx * cam.cY - dy * cam.sY;
    return [rt, up * cam.cP - fw * cam.sP, fw * cam.cP + up * cam.sP];
  }
  const sx = (c) => R.cx + (c[0] / c[2]) * R.F;
  const sy = (c) => R.cy - (c[1] / c[2]) * R.F;

  /** Screen position (after the roll rotation) of a world point; behind-camera points get a direction hint. */
  R.screenOf = function (x, y, z) {
    const c = camPt(x, y, z);
    let px, py, behind = c[2] <= 1;
    if (!behind) { px = sx(c); py = sy(c); }
    else { const m = Math.hypot(c[0], c[1]) || 1; px = R.cx + (c[0] / m) * 4000; py = R.cy - (c[1] / m) * 4000; }
    const th = -cam.roll, co = Math.cos(th), si = Math.sin(th), dx = px - anchor.x, dy = py - anchor.y;
    return { x: anchor.x + dx * co - dy * si, y: anchor.y + dx * si + dy * co, behind: behind, depth: c[2] };
  };

  /** Build a canvas path for a ground polygon at height z, clipped to the near plane. Returns false if invisible. */
  function polyPath(ctx, pts, z) {
    const n = pts.length, cs = new Array(n);
    let any = false;
    for (let i = 0; i < n; i++) { cs[i] = camPt(pts[i][0], pts[i][1], z); if (cs[i][2] > NEAR) any = true; }
    if (!any) return false;
    ctx.beginPath();
    let count = 0;
    const emit = (c) => { if (count === 0) ctx.moveTo(sx(c), sy(c)); else ctx.lineTo(sx(c), sy(c)); count++; };
    for (let i = 0; i < n; i++) {
      const a = cs[i], b = cs[(i + 1) % n], ai = a[2] > NEAR, bi = b[2] > NEAR;
      if (ai) emit(a);
      if (ai !== bi) { const t = (NEAR - a[2]) / (b[2] - a[2]); emit([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, NEAR]); }
    }
    ctx.closePath();
    return count > 2;
  }

  function quad(ctx, pts, z, fill, depth, alpha) {
    if (!polyPath(ctx, pts, z)) return;
    ctx.fillStyle = fogged(fill, depth, alpha); ctx.fill();
  }

  function circlePts(x, y, r, n) {
    const a = [];
    for (let i = 0; i < n; i++) { const th = (i / n) * Math.PI * 2; a.push([x + Math.cos(th) * r, y + Math.sin(th) * r]); }
    return a;
  }

  /* ---- sky, sun, sea ---- */

  function drawSky(ctx, hy) {
    const big = R.W + R.H;
    const g = ctx.createLinearGradient(0, hy - R.H * 1.25, 0, hy);
    g.addColorStop(0, '#22367a'); g.addColorStop(0.35, '#5a58a6'); g.addColorStop(0.62, '#c46e9c');
    g.addColorStop(0.82, '#ff9f7e'); g.addColorStop(0.94, '#ffc88a'); g.addColorStop(1, '#ffe8aa');
    ctx.fillStyle = g; ctx.fillRect(-big, hy - R.H * 4, R.W + big * 2, R.H * 4 + 2);

    // Sun disc and glow, projected from a direction so it stays on the sky.
    const dl = SUN_YAW - cam.yaw, ce = Math.cos(SUN_ELEV);
    const fw = Math.cos(dl) * ce, rt = Math.sin(dl) * ce, up = Math.sin(SUN_ELEV);
    const dep = fw * cam.cP + up * cam.sP, vt = up * cam.cP - fw * cam.sP;
    sunScr.vis = dep > 0.05;
    if (sunScr.vis) {
      sunScr.x = R.cx + (rt / dep) * R.F; sunScr.y = R.cy - (vt / dep) * R.F;
      const gr = R.F * 0.7;
      const rg = ctx.createRadialGradient(sunScr.x, sunScr.y, 0, sunScr.x, sunScr.y, gr);
      rg.addColorStop(0, 'rgba(255,240,190,0.95)'); rg.addColorStop(0.12, 'rgba(255,214,150,0.6)');
      rg.addColorStop(0.45, 'rgba(255,150,120,0.22)'); rg.addColorStop(1, 'rgba(255,120,120,0)');
      ctx.fillStyle = rg; ctx.fillRect(sunScr.x - gr, sunScr.y - gr, gr * 2, gr * 2);
      ctx.fillStyle = '#fff6cf'; ctx.beginPath(); ctx.arc(sunScr.x, sunScr.y, R.F * 0.05, 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawSea(ctx, hy) {
    const big = R.W + R.H;
    const g = ctx.createLinearGradient(0, hy, 0, hy + R.H * 0.8);
    g.addColorStop(0, '#ffbf8f'); g.addColorStop(0.08, '#e49a9a'); g.addColorStop(0.2, '#58a4b8');
    g.addColorStop(0.55, '#188aa6'); g.addColorStop(1, '#0c628a');
    ctx.fillStyle = g; ctx.fillRect(-big, hy, R.W + big * 2, R.H * 4);

    // Sun glitter path.
    if (sunScr.vis) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 30; i++) {
        const f = i / 29, y = hy + 3 + f * f * R.H * 0.4;
        const x = sunScr.x + (hash2(i, 7) - 0.5) * (30 + f * 260), len = 8 + f * 70;
        ctx.strokeStyle = 'rgba(255,226,160,' + (0.6 * (1 - f) * (0.5 + 0.5 * Math.sin(R.t * 3 + i * 1.7))).toFixed(3) + ')';
        ctx.lineWidth = 1.5 + f * 2.5;
        ctx.beginPath(); ctx.moveTo(x - len / 2, y); ctx.lineTo(x + len / 2, y); ctx.stroke();
      }
      ctx.restore();
    }

    // Wave marks fixed in the world give speed and height cues.
    const cell = 70, ci = Math.floor(cam.x / cell), cj = Math.floor(cam.y / cell);
    ctx.lineCap = 'round';
    for (let i = -14; i <= 14; i++) {
      for (let j = -14; j <= 14; j++) {
        const h = hash2(ci + i, cj + j);
        if (h > 0.42) continue;
        const wx = (ci + i + hash2(i + ci, 3)) * cell, wy = (cj + j + hash2(5, j + cj)) * cell;
        const c = camPt(wx, wy, 0);
        if (c[2] < 20) continue;
        const s = R.F / c[2], len = (5 + h * 16) * s;
        const a = clamp(1 - c[2] / 1000, 0, 1) * (0.55 + 0.45 * Math.sin(R.t * 1.6 + h * 40)) * 0.55;
        if (a < 0.03) continue;
        const x = sx(c), y = sy(c);
        ctx.strokeStyle = 'rgba(214,246,246,' + a.toFixed(3) + ')'; ctx.lineWidth = Math.max(1, 1.1 * s * 1.6);
        ctx.beginPath(); ctx.moveTo(x - len / 2, y); ctx.lineTo(x + len / 2, y); ctx.stroke();
      }
    }
  }

  /* ---- ground sprites ---- */

  function drawTree(ctx, x, y, s, d, k) {
    const h = 11 * s * k;
    if (h < 1.5) return;
    const dark = fogged([26, 98, 64], d), lit = fogged([48, 138, 78], d);
    ctx.fillStyle = fogged([88, 60, 42], d); ctx.fillRect(x - 0.4 * s * k, y - 2 * s * k, 0.8 * s * k, 2 * s * k);
    const tiers = [[3.3, 1.5, 6.5], [2.6, 4, 9], [1.8, 7, 11.5]];
    for (const t of tiers) {
      const hw = t[0] * s * k, y0 = y - t[1] * s * k, y1 = y - t[2] * s * k;
      ctx.fillStyle = dark; ctx.beginPath(); ctx.moveTo(x - hw, y0); ctx.lineTo(x + hw, y0); ctx.lineTo(x, y1); ctx.closePath(); ctx.fill();
      ctx.fillStyle = lit; ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x + hw, y0); ctx.lineTo(x, y1); ctx.closePath(); ctx.fill();
    }
  }

  function drawHouse(ctx, o, x, y, s, d) {
    const w = o.w * s, h = o.h * s, rh = 4 * s;
    if (w < 2) return;
    ctx.fillStyle = fogged([250, 236, 208], d); ctx.fillRect(x - w / 2, y - h, w, h);
    ctx.fillStyle = fogged([214, 196, 170], d); ctx.fillRect(x + w * 0.2, y - h, w * 0.3, h);
    ctx.fillStyle = fogged(o.roof, d);
    ctx.beginPath(); ctx.moveTo(x - w * 0.6, y - h); ctx.lineTo(x + w * 0.6, y - h); ctx.lineTo(x, y - h - rh); ctx.closePath(); ctx.fill();
    ctx.fillStyle = fogged([90, 70, 60], d); ctx.fillRect(x - w * 0.1, y - h * 0.55, w * 0.2, h * 0.55);
  }

  function drawLighthouse(ctx, o, x, y, s, d) {
    const H = o.h * s, bw = 4.8 * s, tw = 3.2 * s;
    if (H < 4) return;
    for (let i = 0; i < 6; i++) {
      const y0 = y - (H * 0.85 * i) / 6, y1 = y - (H * 0.85 * (i + 1)) / 6;
      const w0 = bw + (tw - bw) * (i / 6), w1 = bw + (tw - bw) * ((i + 1) / 6);
      ctx.fillStyle = fogged(i % 2 ? [236, 66, 56] : [252, 248, 240], d);
      ctx.beginPath(); ctx.moveTo(x - w0, y0); ctx.lineTo(x + w0, y0); ctx.lineTo(x + w1, y1); ctx.lineTo(x - w1, y1); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(80,50,90,0.18)'; ctx.beginPath(); ctx.moveTo(x + w0 * 0.2, y0); ctx.lineTo(x + w0, y0); ctx.lineTo(x + w1, y1); ctx.lineTo(x + w1 * 0.2, y1); ctx.closePath(); ctx.fill();
    }
    const gy = y - H * 0.85;
    ctx.fillStyle = fogged([60, 56, 72], d); ctx.fillRect(x - tw * 1.35, gy - 0.9 * s, tw * 2.7, 1.1 * s);
    const pulse = 0.65 + 0.35 * Math.sin(R.t * 3);
    ctx.fillStyle = fogged([255, 226, 120], d); ctx.fillRect(x - tw * 0.8, gy - 5 * s, tw * 1.6, 4.2 * s);
    ctx.fillStyle = fogged([200, 50, 50], d);
    ctx.beginPath(); ctx.moveTo(x - tw * 1.1, gy - 5 * s); ctx.lineTo(x + tw * 1.1, gy - 5 * s); ctx.lineTo(x, gy - 8.5 * s); ctx.closePath(); ctx.fill();
    const gr = Math.max(6, 16 * s), gg = ctx.createRadialGradient(x, gy - 3 * s, 0, x, gy - 3 * s, gr);
    gg.addColorStop(0, 'rgba(255,240,170,' + (0.8 * pulse).toFixed(2) + ')'); gg.addColorStop(1, 'rgba(255,220,120,0)');
    ctx.fillStyle = gg; ctx.fillRect(x - gr, gy - 3 * s - gr, gr * 2, gr * 2);
  }

  function drawHangar(ctx, o, x, y, s, d) {
    const w = o.w * s, h = o.h * s;
    ctx.fillStyle = fogged([196, 206, 214], d); ctx.fillRect(x - w / 2, y - h, w, h);
    ctx.fillStyle = fogged([70, 90, 130], d);
    ctx.beginPath(); ctx.moveTo(x - w * 0.55, y - h); ctx.lineTo(x + w * 0.55, y - h); ctx.lineTo(x + w * 0.4, y - h * 1.35); ctx.lineTo(x - w * 0.4, y - h * 1.35); ctx.closePath(); ctx.fill();
    ctx.fillStyle = fogged([60, 70, 90], d); ctx.fillRect(x - w * 0.3, y - h * 0.7, w * 0.6, h * 0.7);
  }

  function drawSock(ctx, o, x, y, s, d) {
    ctx.strokeStyle = fogged([240, 240, 240], d); ctx.lineWidth = Math.max(1, 0.4 * s);
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 7 * s); ctx.stroke();
    const wob = Math.sin(R.t * 4) * 0.6 * s;
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = fogged(i % 2 ? [255, 255, 255] : [255, 130, 30], d);
      ctx.beginPath(); ctx.moveTo(x + i * 1.2 * s, y - 7 * s + wob * i * 0.3); ctx.lineTo(x + (i + 1) * 1.2 * s, y - 6.8 * s + wob * (i + 1) * 0.3);
      ctx.lineTo(x + (i + 1) * 1.2 * s, y - 5.6 * s + wob * (i + 1) * 0.3); ctx.lineTo(x + i * 1.2 * s, y - 5.4 * s + wob * i * 0.3); ctx.closePath(); ctx.fill();
    }
  }

  function dot(ctx, x, y, r, col, glow) {
    if (glow) { ctx.fillStyle = col.replace(')', ',0.28)').replace('rgb', 'rgba'); ctx.beginPath(); ctx.arc(x, y, r * 2.6, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }

  function drawRunway(ctx, dEff) {
    const rw = World.runway, L = rw.len / 2, Wd = rw.wid / 2, z = World.LAND + 0.15, P = World.runwayPoint;
    const rect = (a0, a1, c0, c1) => [P(a0, c0), P(a1, c0), P(a1, c1), P(a0, c1)];
    quad(ctx, rect(-L - 14, L + 14, -Wd - 7, Wd + 7), z - 0.05, [150, 156, 140], dEff);
    quad(ctx, rect(-L, L, -Wd, Wd), z, [66, 70, 84], dEff);
    quad(ctx, rect(-L + 4, L - 4, -Wd + 1.2, -Wd + 2.2), z + 0.02, [236, 236, 226], dEff);
    quad(ctx, rect(-L + 4, L - 4, Wd - 2.2, Wd - 1.2), z + 0.02, [236, 236, 226], dEff);
    for (let a = -L + 60; a < L - 60; a += 50) quad(ctx, rect(a, a + 26, -0.7, 0.7), z + 0.02, [244, 244, 232], dEff);
    for (const sgn of [-1, 1]) {
      for (let k = -4; k <= 3; k++) {
        const c0 = k * 5.4 + 0.6, a0 = sgn * (L - 8), a1 = sgn * (L - 30);
        quad(ctx, rect(Math.min(a0, a1), Math.max(a0, a1), c0, c0 + 2.8), z + 0.02, [244, 244, 232], dEff);
      }
      const am = sgn * (L - 160);
      quad(ctx, rect(am - 15, am + 15, -Wd * 0.62, -Wd * 0.62 + 3.4), z + 0.02, [244, 244, 232], dEff);
      quad(ctx, rect(am - 15, am + 15, Wd * 0.62 - 3.4, Wd * 0.62), z + 0.02, [244, 244, 232], dEff);
    }
    // Edge, threshold and approach lights.
    const lightPt = (a, c, r, col, glow) => {
      const w = P(a, c), q = camPt(w[0], w[1], z + 0.5);
      if (q[2] < NEAR + 2 || q[2] > 2600) return;
      dot(ctx, sx(q), sy(q), Math.max(1.1, r * R.F / q[2]), col, glow);
    };
    for (let a = -L; a <= L; a += 38) { lightPt(a, -Wd - 2, 0.7, 'rgb(255,236,170)', true); lightPt(a, Wd + 2, 0.7, 'rgb(255,236,170)', true); }
    for (const sgn of [-1, 1]) {
      for (let c = -Wd; c <= Wd; c += 6.4) lightPt(sgn * (L + 1), c, 0.7, 'rgb(90,255,150)', true);
      for (let k = 1; k <= 10; k++) {
        const on = 0.5 + 0.5 * Math.sin(R.t * 9 - k * 0.9);
        if (on > 0.35) lightPt(sgn * (L + k * 30), 0, 0.9 * on + 0.3, 'rgb(255,250,230)', true);
      }
    }
  }

  function drawPad(ctx, pad, dEff, active) {
    const z = World.LAND + 0.2, cols = [[214, 56, 52], [250, 246, 238], [214, 56, 52], [250, 246, 238]];
    const rs = [1, 0.74, 0.48, 0.22];
    for (let i = 0; i < 4; i++) quad(ctx, circlePts(pad.x, pad.y, pad.r * rs[i], 28), z + i * 0.02, cols[i], dEff);
    if (active) {
      const c = camPt(pad.x, pad.y, z), top = camPt(pad.x, pad.y, z + 420);
      if (c[2] > NEAR && top[2] > NEAR) beacon(ctx, c, top, [255, 150, 60], 10);
    }
  }

  /** A translucent light column between two camera-space points. */
  function beacon(ctx, c0, c1, col, width) {
    const x0 = sx(c0), y0 = sy(c0), x1 = sx(c1), y1 = sy(c1);
    const w = clamp(width * (R.F / c0[2]), 2.5, 40);
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, css(col, 0.7)); g.addColorStop(1, css(col, 0));
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = g; ctx.lineWidth = w; ctx.lineCap = 'butt';
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); ctx.restore();
  }

  function drawIsland(ctx, isl, dc, sc) {
    const dEff = Math.max(40, dc - isl.r * 0.5);
    for (const L of isl.layers) {
      if (!polyPath(ctx, L.pts, L.z)) continue;
      ctx.fillStyle = fogged(L.col, dEff, L.a); ctx.fill();
      if (L.edge) { ctx.strokeStyle = fogged(L.edge, dEff, L.ea); ctx.lineWidth = L.lw; ctx.stroke(); }
    }
    if (isl.far) return;
    if (isl === World.islands[0]) drawRunway(ctx, dEff);
    if (isl.pad) drawPad(ctx, isl.pad, dEff, !!(sc.m && sc.m.leg === 2 && sc.m.parcel === 'carried'));
    const list = [];
    for (const t of isl.trees) {
      if (t.cut) continue;
      const c = camPt(t.x, t.y, t.z);
      if (c[2] > NEAR + 6 && c[2] < 3400) list.push({ d: c[2], c: c, o: t, k: 0 });
    }
    for (const o of isl.props) {
      const c = camPt(o.x, o.y, o.z);
      if (c[2] > NEAR + 6 && c[2] < 9000) list.push({ d: c[2], c: c, o: o, k: 1 });
    }
    list.sort((a, b) => b.d - a.d);
    for (const it of list) {
      const x = sx(it.c), y = sy(it.c), s = R.F / it.d;
      if (x < -200 || x > R.W + 200) continue;
      if (it.k === 0) drawTree(ctx, x, y, s, it.d, it.o.s);
      else if (it.o.type === 'house') drawHouse(ctx, it.o, x, y, s, it.d);
      else if (it.o.type === 'lighthouse') drawLighthouse(ctx, it.o, x, y, s, it.d);
      else if (it.o.type === 'hangar') drawHangar(ctx, it.o, x, y, s, it.d);
      else if (it.o.type === 'sock') drawSock(ctx, it.o, x, y, s, it.d);
    }
  }

  /* ---- air objects ---- */

  function drawCloud(ctx, cl, d) {
    const s = R.F / d, c = camPt(cl.x, cl.y, cl.z), x = sx(c), y = sy(c);
    const rad = cl.s * s;
    if (rad < 2 || x < -rad * 3 || x > R.W + rad * 3) return;
    const a = clamp((d - 60) / 200, 0, 1) * 0.94;
    for (let pass = 0; pass < 2; pass++) {
      for (const pf of cl.puffs) {
        const px = x + pf.dx * rad * 1.5, py = y + pf.dy * rad * 0.8 + (pass === 0 ? rad * 0.14 : 0), pr = pf.r * rad;
        ctx.fillStyle = pass === 0 ? fogged([196, 150, 186], d, a) : fogged([255, 236, 226], d, a);
        ctx.beginPath(); ctx.ellipse(px, py, pr * 1.25, pr * 0.8, 0, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  function drawRing(ctx, r, next) {
    const N = 32, pts = [];
    const ax = Math.cos(r.axis), ay = -Math.sin(r.axis);
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      pts.push(camPt(r.x + ax * Math.cos(a) * r.r, r.y + ay * Math.cos(a) * r.r, r.z + Math.sin(a) * r.r));
    }
    const cc = camPt(r.x, r.y, r.z);
    if (cc[2] < NEAR) return;
    const s = R.F / cc[2], col = next ? [255, 208, 64] : [96, 226, 255];
    const lw = clamp(r.r * 0.13 * s, next ? 3 : 2, 28);
    const path = () => {
      ctx.beginPath();
      let pen = false;
      for (let i = 0; i <= N; i++) {
        const c = pts[i % N];
        if (c[2] < NEAR) { pen = false; continue; }
        if (!pen) { ctx.moveTo(sx(c), sy(c)); pen = true; } else ctx.lineTo(sx(c), sy(c));
      }
    };
    if (next) {
      const gnd = Math.max(World.heightAt(r.x, r.y), 0), b = camPt(r.x, r.y, gnd), t = camPt(r.x, r.y, r.z + 900);
      if (b[2] > NEAR && t[2] > NEAR) beacon(ctx, b, t, col, 12);
      path(); ctx.fillStyle = css(col, 0.1 + 0.05 * Math.sin(R.t * 4)); ctx.fill();
    }
    ctx.save(); ctx.lineJoin = 'round';
    ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = css(col, next ? 0.35 : 0.18); ctx.lineWidth = lw * 2.6; path(); ctx.stroke();
    ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = css(col, next ? 1 : 0.7); ctx.lineWidth = lw; path(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,' + (next ? 0.8 : 0.35) + ')'; ctx.lineWidth = Math.max(1, lw * 0.3); path(); ctx.stroke();
    ctx.restore();
  }

  function drawShadow(ctx, p) {
    const g = Math.max(p.ground, 0), c = camPt(p.x, p.y, g + 0.1);
    if (c[2] < NEAR) return;
    const s = R.F / c[2], a = 0.4 * (1 - clamp((p.z - g) / 260, 0, 0.8));
    ctx.fillStyle = 'rgba(10,24,40,' + a.toFixed(3) + ')';
    ctx.beginPath(); ctx.ellipse(sx(c), sy(c), 5.4 * s, 1.5 * s + 1, 0, 0, Math.PI * 2); ctx.fill();
  }

  function drawParcel(ctx, o) {
    const c = camPt(o.x, o.y, o.z + 0.6);
    if (c[2] < NEAR) return;
    const s = R.F / c[2], w = Math.max(4, 1.6 * s);
    ctx.fillStyle = '#b8803c'; ctx.fillRect(sx(c) - w / 2, sy(c) - w / 2, w, w);
    ctx.fillStyle = '#e8b868'; ctx.fillRect(sx(c) - w / 2, sy(c) - w / 2, w, w * 0.3);
    ctx.strokeStyle = '#e44'; ctx.lineWidth = Math.max(1, w * 0.14);
    ctx.beginPath(); ctx.moveTo(sx(c), sy(c) - w / 2); ctx.lineTo(sx(c), sy(c) + w / 2); ctx.stroke();
  }

  function drawImpactMark(ctx, ip) {
    const g = Math.max(World.heightAt(ip.x, ip.y), 0) + 0.3;
    const pulse = 0.6 + 0.4 * Math.sin(R.t * 6);
    if (polyPath(ctx, circlePts(ip.x, ip.y, 16, 20), g)) { ctx.strokeStyle = 'rgba(255,238,120,' + pulse.toFixed(2) + ')'; ctx.lineWidth = 3; ctx.stroke(); ctx.fillStyle = 'rgba(255,238,120,0.18)'; ctx.fill(); }
    const c = camPt(ip.x, ip.y, g);
    if (c[2] > NEAR) { const x = sx(c), y = sy(c); ctx.strokeStyle = 'rgba(255,238,120,0.9)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x - 9, y); ctx.lineTo(x + 9, y); ctx.moveTo(x, y - 6); ctx.lineTo(x, y + 6); ctx.stroke(); }
  }

  /* ---- the aircraft ---- */

  function poly(ctx, a, fill, stroke, lw) {
    ctx.beginPath(); ctx.moveTo(a[0], a[1]);
    for (let i = 2; i < a.length; i += 2) ctx.lineTo(a[i], a[i + 1]);
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 0.1; ctx.lineJoin = 'round'; ctx.stroke(); }
  }
  const mirror = (a, sgn) => a.map((v, i) => (i % 2 === 0 ? v * sgn : v));

  /** The little propeller plane, seen from behind and above. Units are metres; the sprite is scaled by s. */
  function drawPlane(ctx, p, ax, ay, s, t) {
    ctx.save();
    ctx.translate(ax, ay); ctx.rotate(p.roll - cam.roll); ctx.scale(s, s);
    if (p.shake > 0.02) ctx.translate(Math.sin(t * 90) * p.shake * 0.12, Math.cos(t * 77) * p.shake * 0.12);
    const nose = -3.3 - p.pitch * 3.2, tail = 3.7 + p.pitch * 1.2, wy = 0.3 - p.pitch * 1.0;
    const le = (x) => wy - 0.7 - ((Math.abs(x) - 0.9) / 4.4) * 0.1, te = (x) => wy + 1.6 - ((Math.abs(x) - 0.9) / 4.4) * 1.3;
    const ink = 'rgba(70,52,64,0.75)';

    // Propeller disc (far end of the plane).
    const pr = ctx.createRadialGradient(0, nose - 0.5, 0.2, 0, nose - 0.5, 2.1);
    pr.addColorStop(0, 'rgba(255,244,210,0.34)'); pr.addColorStop(1, 'rgba(255,244,210,0.08)');
    ctx.fillStyle = pr; ctx.beginPath(); ctx.arc(0, nose - 0.5, 2.1, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.lineWidth = 0.08; ctx.stroke();
    for (let b = 0; b < 3; b++) {
      const ang = p.prop + (b * Math.PI) / 1.5;
      ctx.strokeStyle = 'rgba(40,40,56,0.34)'; ctx.lineWidth = 0.28; ctx.beginPath();
      ctx.moveTo(0, nose - 0.5); ctx.lineTo(Math.cos(ang) * 2.0, nose - 0.5 + Math.sin(ang) * 2.0); ctx.stroke();
    }

    // Landing gear, mostly hidden under the wings.
    if (p.gearDown) {
      for (const sg of [-1, 1]) {
        ctx.strokeStyle = '#2a2a36'; ctx.lineWidth = 0.18; ctx.beginPath(); ctx.moveTo(sg * 1.5, wy + 0.8); ctx.lineTo(sg * 1.75, wy + 1.9); ctx.stroke();
        ctx.fillStyle = '#16161e'; ctx.beginPath(); ctx.ellipse(sg * 1.75, wy + 2.05, 0.42, 0.6, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#c9ccd6'; ctx.beginPath(); ctx.ellipse(sg * 1.75, wy + 2.05, 0.16, 0.24, 0, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = '#16161e'; ctx.beginPath(); ctx.arc(0, tail + 0.25, 0.22, 0, Math.PI * 2); ctx.fill();
    }

    // Wings with colour bands.
    for (const sg of [-1, 1]) {
      poly(ctx, mirror([-0.9, le(0.9), -5.3, le(5.3) - 0.45, -5.3, te(5.3) - 0.45, -0.9, te(0.9)], -sg), '#f6eed6', ink, 0.12);
      poly(ctx, mirror([-3.3, le(3.3) - 0.14, -4.2, le(4.2) - 0.26, -4.2, te(4.2) - 0.26, -3.3, te(3.3) - 0.14], -sg), '#e2463c');
      poly(ctx, mirror([-4.7, le(4.7) - 0.34, -5.3, le(5.3) - 0.45, -5.3, te(5.3) - 0.45, -4.7, te(4.7) - 0.34], -sg), '#17a6b0');
      ctx.strokeStyle = 'rgba(70,52,64,0.35)'; ctx.lineWidth = 0.07; ctx.beginPath();
      ctx.moveTo(sg * 1.6, te(1.6) - 0.35); ctx.lineTo(sg * 3.9, te(3.9) - 0.3 - 0.2); ctx.stroke();
    }

    // Tailplane.
    for (const sg of [-1, 1]) {
      poly(ctx, mirror([-0.3, tail - 0.75, -2.5, tail - 0.55, -2.5, tail + 0.15, -0.3, tail + 0.5], -sg), '#f0e6cc', ink, 0.1);
      poly(ctx, mirror([-2.0, tail - 0.58, -2.5, tail - 0.55, -2.5, tail + 0.15, -2.0, tail + 0.05], -sg), '#e2463c');
    }

    // Fuselage, cowl, spine stripe.
    const fg = ctx.createLinearGradient(-1.3, 0, 1.3, 0);
    fg.addColorStop(0, '#d9ceb2'); fg.addColorStop(0.5, '#fdf6e0'); fg.addColorStop(1, '#cfc3a6');
    ctx.beginPath(); ctx.moveTo(-0.85, nose + 0.2);
    ctx.quadraticCurveTo(-1.45, -0.6, -1.15, 1.0); ctx.quadraticCurveTo(-0.9, 2.4, -0.28, tail);
    ctx.lineTo(0.28, tail); ctx.quadraticCurveTo(0.9, 2.4, 1.15, 1.0); ctx.quadraticCurveTo(1.45, -0.6, 0.85, nose + 0.2);
    ctx.quadraticCurveTo(0, nose - 0.5, -0.85, nose + 0.2); ctx.closePath();
    ctx.fillStyle = fg; ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = 0.12; ctx.stroke();
    poly(ctx, [-0.2, nose + 0.9, 0.2, nose + 0.9, 0.14, tail - 0.1, -0.14, tail - 0.1], '#e2463c');
    ctx.fillStyle = '#3e4a68'; ctx.beginPath(); ctx.ellipse(0, nose + 0.15, 0.95, 0.62, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#6a7ba0'; ctx.beginPath(); ctx.ellipse(-0.25, nose + 0.0, 0.4, 0.2, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e2463c'; ctx.beginPath(); ctx.arc(0, nose - 0.2, 0.34, 0, Math.PI * 2); ctx.fill();

    // Canopy with pilot and a moving glint.
    const cy = -0.5 - p.pitch * 1.2;
    const cg = ctx.createLinearGradient(0, cy - 1.1, 0, cy + 1.1);
    cg.addColorStop(0, '#9be0f2'); cg.addColorStop(1, '#2d6aa0');
    ctx.fillStyle = cg; ctx.beginPath(); ctx.ellipse(0, cy, 0.78, 1.12, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(40,60,90,0.9)'; ctx.lineWidth = 0.1; ctx.stroke();
    ctx.fillStyle = '#283050'; ctx.beginPath(); ctx.arc(0, cy + 0.15, 0.36, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e2463c'; ctx.fillRect(-0.3, cy + 0.45, 0.6, 0.16);
    const gl = 0.5 + 0.5 * Math.sin(t * 1.3);
    ctx.fillStyle = 'rgba(255,255,255,' + (0.45 + 0.3 * gl).toFixed(2) + ')';
    poly(ctx, [-0.5 + gl * 0.3, cy - 0.8, -0.2 + gl * 0.3, cy - 0.9, 0.05 + gl * 0.3, cy - 0.1, -0.25 + gl * 0.3, cy], 'rgba(255,255,255,0.7)');

    // Fin with rudder.
    poly(ctx, [-0.2, tail + 0.05, 0.2, tail + 0.05, 0.1, tail - 1.75, -0.1, tail - 1.75], '#e2463c', ink, 0.08);
    poly(ctx, [-0.14, tail - 0.5, 0.14, tail - 0.5, 0.11, tail - 1.1, -0.11, tail - 1.1], '#fdf6e0');

    // Smoke and flames from a damaged engine.
    if (p.hull < 50) {
      const dark = p.hull < 25;
      for (let i = 0; i < 7; i++) {
        const age = (t * 0.9 + i / 7) % 1;
        const px = Math.sin(i * 3 + t * 2) * 0.3, py = nose + 0.4 + age * 8, r = 0.35 + age * 1.5;
        ctx.fillStyle = dark ? 'rgba(46,44,50,' + ((1 - age) * 0.55).toFixed(2) + ')' : 'rgba(170,170,176,' + ((1 - age) * 0.45).toFixed(2) + ')';
        ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill();
      }
      if (p.hull < 15) { ctx.fillStyle = 'rgba(255,150,40,0.8)'; ctx.beginPath(); ctx.ellipse(0, nose + 0.9, 0.35, 0.7 + 0.2 * Math.sin(t * 30), 0, 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.restore();
  }

  function drawCrashFx(ctx, ax, ay, s, ct, sea) {
    ctx.save(); ctx.translate(ax, ay); ctx.scale(s, s);
    if (sea) {
      for (let k = 0; k < 3; k++) {
        const rr = (ct * 6 - k * 2.2);
        if (rr > 0) { ctx.strokeStyle = 'rgba(255,255,255,' + clamp(0.8 - rr * 0.06, 0, 1).toFixed(2) + ')'; ctx.lineWidth = 0.3; ctx.beginPath(); ctx.ellipse(0, 0.8, rr * 1.4, rr * 0.4, 0, 0, Math.PI * 2); ctx.stroke(); }
      }
      for (let i = 0; i < 26; i++) {
        const a = hash2(i, 1) * 6.28, sp = 3 + hash2(i, 2) * 7, age = ct;
        const px = Math.cos(a) * sp * age * 0.7, py = -Math.abs(Math.sin(a)) * sp * 2.2 * age + 12 * age * age;
        if (py < 3) { ctx.fillStyle = 'rgba(230,250,255,' + clamp(1 - age * 0.5, 0, 1).toFixed(2) + ')'; ctx.beginPath(); ctx.arc(px, py, 0.35, 0, Math.PI * 2); ctx.fill(); }
      }
    } else {
      for (let i = 0; i < 34; i++) {
        const a = hash2(i, 3) * 6.28, sp = 3 + hash2(i, 4) * 9, age = ct;
        const px = Math.cos(a) * sp * age, py = Math.sin(a) * sp * age * 0.7 - 5 * age + 9 * age * age;
        const fire = age < 0.9;
        ctx.fillStyle = fire ? (i % 3 ? 'rgba(255,170,40,' : 'rgba(255,90,40,') + clamp(1 - age * 0.9, 0, 1).toFixed(2) + ')' : 'rgba(40,36,40,' + clamp(0.7 - age * 0.15, 0, 1).toFixed(2) + ')';
        ctx.beginPath(); ctx.arc(px, py, 0.5 + age * 0.9, 0, Math.PI * 2); ctx.fill();
      }
      for (let i = 0; i < 8; i++) {
        const age = clamp(ct * 0.8 - i * 0.08, 0, 3);
        ctx.fillStyle = 'rgba(40,38,44,' + clamp(0.55 - age * 0.1, 0, 1).toFixed(2) + ')';
        ctx.beginPath(); ctx.arc(Math.sin(i * 2.3 + ct) * 0.8, -age * 7, 0.9 + age * 1.1, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
  }

  /* ---- one frame ---- */

  /** Draw the world. scene: {p, m, t, crashT, impact, showPlane}. */
  R.frame = function (ctx, sc) {
    R.t = sc.t;
    const p = sc.p, m = sc.m;
    const pc = camPt(p.x, p.y, p.z + 1.2);
    let ax = R.cx, ay = R.cy + R.F * 0.15, ps = R.F / 23;
    if (pc[2] > NEAR) { ax = sx(pc); ay = sy(pc); ps = R.F / pc[2]; }
    ax = clamp(ax, R.W * 0.2, R.W * 0.8); ay = clamp(ay, R.H * 0.4, R.H * 0.85);
    anchor.x = ax; anchor.y = ay; anchor.s = ps;

    ctx.save();
    ctx.translate(ax, ay); ctx.rotate(-cam.roll); ctx.translate(-ax, -ay);
    const hy = R.cy + Math.tan(cam.pitch) * R.F;
    drawSky(ctx, hy);
    drawSea(ctx, hy);

    const items = [];
    for (const isl of World.islands) {
      const c = camPt(isl.x, isl.y, 0);
      if (c[2] < -isl.r * 1.6 || c[2] > 22000) continue;
      items.push({ d: c[2] + isl.r * 0.6, k: 0, o: isl, dc: c[2] });
    }
    for (const cl of World.clouds) {
      const c = camPt(cl.x, cl.y, cl.z);
      if (c[2] > 60 && c[2] < 9000) items.push({ d: c[2], k: 1, o: cl });
    }
    if (m && m.leg === 1) {
      for (let i = m.ring; i < World.rings.length; i++) {
        const r = World.rings[i], c = camPt(r.x, r.y, r.z);
        if (c[2] > NEAR && c[2] < 7000) items.push({ d: c[2], k: 2, o: r, next: i === m.ring });
      }
    }
    items.push({ d: pc[2] + 0.5, k: 3, o: p });
    if (m && m.parcelObj) { const c = camPt(m.parcelObj.x, m.parcelObj.y, m.parcelObj.z); items.push({ d: c[2], k: 4, o: m.parcelObj }); }
    if (sc.impact) { const c = camPt(sc.impact.x, sc.impact.y, 0); items.push({ d: c[2], k: 5, o: sc.impact }); }
    items.sort((a, b) => b.d - a.d);
    for (const it of items) {
      if (it.k === 0) drawIsland(ctx, it.o, it.dc, sc);
      else if (it.k === 1) drawCloud(ctx, it.o, it.d);
      else if (it.k === 2) drawRing(ctx, it.o, it.next);
      else if (it.k === 3) drawShadow(ctx, it.o);
      else if (it.k === 4) drawParcel(ctx, it.o);
      else drawImpactMark(ctx, it.o);
    }
    // Warm haze hugging the horizon ties distant islands, clouds and sea into one sunrise palette.
    const hz = ctx.createLinearGradient(0, hy - R.H * 0.1, 0, hy + R.H * 0.09);
    hz.addColorStop(0, 'rgba(255,206,160,0)'); hz.addColorStop(0.55, 'rgba(255,206,160,0.3)'); hz.addColorStop(1, 'rgba(255,206,160,0)');
    ctx.fillStyle = hz; ctx.fillRect(-R.W, hy - R.H * 0.1, R.W * 3, R.H * 0.19);
    ctx.restore();

    // The aircraft itself sits on top, banked relative to the rolled horizon.
    const ct = sc.crashT || 0, crashed = !!p.crash;
    if (sc.showPlane !== false && (!crashed || ct < (p.crash.sea ? 0.5 : 0.18))) drawPlane(ctx, p, ax, ay, ps, sc.t);
    if (crashed) drawCrashFx(ctx, ax, ay + (p.crash.sea ? ps * 1.2 : ps * 0.5), ps, ct, p.crash.sea);
  };

  return R;
})();
