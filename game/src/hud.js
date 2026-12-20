/* hud.js - lit instruments drawn on the canvas: compass tape, altitude and airspeed tapes, artificial horizon,
   fuel/hull/throttle gauges, objective banner, target arrow, minimap, timer, toasts and warnings. */
const Hud = (function () {
  'use strict';
  const H = {};
  const SANS = '"Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif';
  const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace';
  const INK = '#e8fbff', CYAN = '#7fe6ff', AMBER = '#ffc94a', RED = '#ff5a4e', GREEN = '#5df08c';
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const pad = (n, w) => { let s = String(Math.max(0, Math.round(n))); while (s.length < w) s = '0' + s; return s; };

  function rrect(ctx, x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function panel(ctx, x, y, w, h, u, edge) {
    rrect(ctx, x, y, w, h, 8 * u);
    ctx.fillStyle = 'rgba(6,16,30,0.64)'; ctx.fill();
    ctx.strokeStyle = edge || 'rgba(127,230,255,0.6)'; ctx.lineWidth = 1.6 * u; ctx.stroke();
  }
  function text(ctx, s, x, y, size, col, align, font, weight) {
    ctx.font = (weight || 'bold') + ' ' + size + 'px ' + (font || SANS);
    ctx.fillStyle = col || INK; ctx.textAlign = align || 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(s, x, y);
  }
  const mmss = (t) => pad(Math.floor(t / 60), 2) + ':' + pad(Math.floor(t % 60), 2);

  /* ---- tapes ---- */

  function compass(ctx, st, u) {
    const p = st.p, W = st.W, w = 460 * u, h = 38 * u, x = W / 2 - w / 2, y = 10 * u, pxd = w / 80;
    const hd = ((p.h * 180) / Math.PI + 360) % 360;
    panel(ctx, x, y, w, h, u);
    ctx.save(); rrect(ctx, x, y, w, h, 8 * u); ctx.clip();
    const base = Math.round(hd);
    for (let i = -42; i <= 42; i++) {
      const d = base + i;
      if (d % 5 !== 0) continue;
      const px = W / 2 + (d - hd) * pxd, major = d % 10 === 0;
      ctx.strokeStyle = major ? INK : 'rgba(232,251,255,0.55)'; ctx.lineWidth = (major ? 2 : 1.2) * u;
      ctx.beginPath(); ctx.moveTo(px, y + h); ctx.lineTo(px, y + h - (major ? 12 : 7) * u); ctx.stroke();
      if (d % 30 === 0) {
        const n = ((d % 360) + 360) % 360, lab = n === 0 ? 'N' : n === 90 ? 'E' : n === 180 ? 'S' : n === 270 ? 'W' : pad(n / 10, 2);
        text(ctx, lab, px, y + 14 * u, (n % 90 === 0 ? 20 : 15) * u, n % 90 === 0 ? AMBER : INK, 'center');
      }
    }
    // Target bearing marker.
    if (st.target) {
      let rel = ((Math.atan2(st.target.x - p.x, st.target.y - p.y) - p.h) * 180) / Math.PI;
      rel = ((rel + 540) % 360) - 180;
      const px = W / 2 + clamp(rel, -40, 40) * pxd;
      ctx.fillStyle = AMBER; ctx.beginPath(); ctx.moveTo(px, y + 3 * u); ctx.lineTo(px - 7 * u, y + 17 * u); ctx.lineTo(px + 7 * u, y + 17 * u); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    // Readout box.
    panel(ctx, W / 2 - 52 * u, y + h - 2 * u, 104 * u, 38 * u, u, 'rgba(255,201,74,0.9)');
    text(ctx, pad(hd, 3) + '°', W / 2, y + h + 17 * u, 30 * u, INK, 'center', MONO);
    ctx.fillStyle = AMBER; ctx.beginPath(); ctx.moveTo(W / 2, y + h - 3 * u); ctx.lineTo(W / 2 - 6 * u, y + h - 10 * u); ctx.lineTo(W / 2 + 6 * u, y + h - 10 * u); ctx.closePath(); ctx.fill();
  }

  function altitudeTape(ctx, st, u) {
    const p = st.p, x = 18 * u, w = 104 * u, h = 300 * u, y = st.H * 0.5 - h / 2 + 10 * u, cy = y + h / 2;
    const alt = p.z * 3.281, ppf = 0.5 * u;
    panel(ctx, x, y, w, h, u);
    ctx.save(); rrect(ctx, x, y, w, h, 8 * u); ctx.clip();
    const lo = Math.floor((alt - 320) / 20) * 20;
    for (let v = lo; v <= alt + 320; v += 20) {
      const ty = cy - (v - alt) * ppf, major = v % 100 === 0;
      ctx.strokeStyle = v < 0 ? 'rgba(255,90,78,0.7)' : major ? INK : 'rgba(232,251,255,0.5)'; ctx.lineWidth = (major ? 2 : 1.2) * u;
      ctx.beginPath(); ctx.moveTo(x + w, ty); ctx.lineTo(x + w - (major ? 20 : 10) * u, ty); ctx.stroke();
      if (major && v >= 0) text(ctx, String(v), x + w - 26 * u, ty, 15 * u, 'rgba(232,251,255,0.85)', 'right', MONO);
    }
    ctx.restore();
    panel(ctx, x + 2 * u, cy - 20 * u, w - 4 * u, 40 * u, u, 'rgba(255,201,74,0.9)');
    text(ctx, pad(alt, 4), x + w - 10 * u, cy, 31 * u, INK, 'right', MONO);
    text(ctx, 'ALT FT', x + w / 2, y - 12 * u, 14 * u, CYAN, 'center');
    // Vertical speed bar.
    const vx = x + w + 6 * u, vw = 22 * u;
    panel(ctx, vx, y, vw, h, u);
    const vz = clamp(p.vz / 8, -1, 1), half = h / 2 - 10 * u;
    ctx.fillStyle = vz >= 0 ? GREEN : AMBER;
    ctx.fillRect(vx + 5 * u, vz >= 0 ? cy - vz * half : cy, vw - 10 * u, Math.abs(vz) * half);
    ctx.strokeStyle = INK; ctx.lineWidth = 2 * u; ctx.beginPath(); ctx.moveTo(vx + 2 * u, cy); ctx.lineTo(vx + vw - 2 * u, cy); ctx.stroke();
    text(ctx, 'VS', vx + vw / 2, y - 12 * u, 13 * u, CYAN, 'center');
    const fpm = Math.round((p.vz * 196.85) / 10) * 10;
    text(ctx, (fpm >= 0 ? '+' : '') + fpm, x + w / 2, y + h + 14 * u, 15 * u, p.vz < -6 ? AMBER : INK, 'center', MONO);
    const agl = p.z - p.ground;
    if (agl < 150) text(ctx, 'AGL ' + Math.round(agl) + ' M', x + w / 2, y + h + 34 * u, 15 * u, agl < 40 ? AMBER : CYAN, 'center', MONO);
  }

  function speedTape(ctx, st, u) {
    const p = st.p, w = 104 * u, x = st.W - 18 * u - w, h = 300 * u, y = st.H * 0.5 - h / 2 + 10 * u, cy = y + h / 2;
    const kt = p.v * 1.944, ppk = 4 * u, stallKt = p.stallV * 1.944;
    panel(ctx, x, y, w, h, u);
    ctx.save(); rrect(ctx, x, y, w, h, 8 * u); ctx.clip();
    const yStall = cy - (stallKt - kt) * ppk;
    ctx.fillStyle = 'rgba(255,70,60,0.45)'; ctx.fillRect(x, Math.min(yStall, y + h), w * 0.28, y + h - Math.min(yStall, y + h) + 1);
    ctx.fillStyle = 'rgba(255,201,74,0.35)'; ctx.fillRect(x, yStall - 7 * 1.944 * ppk, w * 0.28, 7 * 1.944 * ppk);
    const lo = Math.floor((kt - 40) / 5) * 5;
    for (let v = lo; v <= kt + 40; v += 5) {
      if (v < 0) continue;
      const ty = cy - (v - kt) * ppk, major = v % 10 === 0;
      ctx.strokeStyle = major ? INK : 'rgba(232,251,255,0.5)'; ctx.lineWidth = (major ? 2 : 1.2) * u;
      ctx.beginPath(); ctx.moveTo(x, ty); ctx.lineTo(x + (major ? 20 : 10) * u, ty); ctx.stroke();
      if (major) text(ctx, String(v), x + 26 * u, ty, 15 * u, 'rgba(232,251,255,0.85)', 'left', MONO);
    }
    ctx.restore();
    const warn = p.stallWarn && Math.floor(st.t * 5) % 2 === 0;
    panel(ctx, x + 2 * u, cy - 20 * u, w - 4 * u, 40 * u, u, warn ? 'rgba(255,90,78,1)' : 'rgba(255,201,74,0.9)');
    text(ctx, pad(kt, 3), x + w - 10 * u, cy, 31 * u, warn ? RED : INK, 'right', MONO);
    text(ctx, 'SPEED KT', x + w / 2, y - 12 * u, 14 * u, CYAN, 'center');
    text(ctx, 'STALL ' + Math.round(stallKt), x + w / 2, y + h + 14 * u, 15 * u, p.stallWarn ? AMBER : CYAN, 'center', MONO);
  }

  /* ---- artificial horizon ---- */

  function horizonBall(ctx, st, u) {
    const p = st.p, r = 66 * u, cx = 24 * u + r, cy = st.H - 24 * u - r;
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fillStyle = 'rgba(6,16,30,0.7)'; ctx.fill(); ctx.clip();
    ctx.translate(cx, cy); ctx.rotate(-p.roll);
    const off = p.pitch * r * 1.9;
    const sky = ctx.createLinearGradient(0, off - r * 2, 0, off);
    sky.addColorStop(0, '#2f7fd0'); sky.addColorStop(1, '#8ccdf2');
    ctx.fillStyle = sky; ctx.fillRect(-r * 2, off - r * 3, r * 4, r * 3);
    const gnd = ctx.createLinearGradient(0, off, 0, off + r * 2);
    gnd.addColorStop(0, '#9a6a3a'); gnd.addColorStop(1, '#5a3c22');
    ctx.fillStyle = gnd; ctx.fillRect(-r * 2, off, r * 4, r * 3);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5 * u; ctx.beginPath(); ctx.moveTo(-r * 2, off); ctx.lineTo(r * 2, off); ctx.stroke();
    ctx.lineWidth = 1.5 * u;
    for (const deg of [-20, -10, 10, 20]) {
      const ly = off - (deg * Math.PI / 180) * r * 1.9, lw = deg % 20 === 0 ? 26 * u : 16 * u;
      ctx.beginPath(); ctx.moveTo(-lw, ly); ctx.lineTo(lw, ly); ctx.stroke();
    }
    ctx.restore();
    // Bezel, bank pointer and fixed aircraft symbol.
    ctx.strokeStyle = 'rgba(127,230,255,0.8)'; ctx.lineWidth = 3 * u; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
    ctx.save(); ctx.translate(cx, cy);
    for (const deg of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) {
      const a = (deg * Math.PI) / 180 - Math.PI / 2, l = deg % 30 === 0 ? 9 * u : 5 * u;
      ctx.strokeStyle = INK; ctx.lineWidth = 1.5 * u;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * (r - 2 * u), Math.sin(a) * (r - 2 * u)); ctx.lineTo(Math.cos(a) * (r - 2 * u - l), Math.sin(a) * (r - 2 * u - l)); ctx.stroke();
    }
    ctx.rotate(-p.roll); ctx.fillStyle = AMBER;
    ctx.beginPath(); ctx.moveTo(0, -r + 3 * u); ctx.lineTo(-6 * u, -r + 16 * u); ctx.lineTo(6 * u, -r + 16 * u); ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = AMBER; ctx.lineWidth = 4 * u; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(cx - 40 * u, cy); ctx.lineTo(cx - 14 * u, cy); ctx.lineTo(cx - 8 * u, cy + 7 * u);
    ctx.moveTo(cx + 40 * u, cy); ctx.lineTo(cx + 14 * u, cy); ctx.lineTo(cx + 8 * u, cy + 7 * u); ctx.stroke();
    ctx.fillStyle = AMBER; ctx.beginPath(); ctx.arc(cx, cy, 3.5 * u, 0, Math.PI * 2); ctx.fill();
    text(ctx, 'BANK ' + Math.round((p.roll * 180) / Math.PI) + '°', cx, cy - r - 12 * u, 13 * u, CYAN, 'center');
  }

  /* ---- gauges ---- */

  function bar(ctx, x, y, w, h, frac, col, u) {
    rrect(ctx, x, y, w, h, 4 * u); ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fill();
    if (frac > 0.005) { rrect(ctx, x, y, Math.max(6 * u, w * frac), h, 4 * u); ctx.fillStyle = col; ctx.fill(); }
    ctx.strokeStyle = 'rgba(232,251,255,0.5)'; ctx.lineWidth = u; rrect(ctx, x, y, w, h, 4 * u); ctx.stroke();
  }

  function gauges(ctx, st, u) {
    const p = st.p, w = 296 * u, h = 124 * u, x = st.W - w - 18 * u, y = st.H - h - 18 * u;
    panel(ctx, x, y, w, h, u);
    // Throttle column.
    const tx = x + 14 * u, ty = y + 24 * u, tw = 28 * u, th = 76 * u;
    text(ctx, 'THR', tx + tw / 2, y + 13 * u, 13 * u, CYAN, 'center');
    rrect(ctx, tx, ty, tw, th, 4 * u); ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fill();
    const tg = ctx.createLinearGradient(0, ty + th, 0, ty); tg.addColorStop(0, '#3ad47a'); tg.addColorStop(0.7, '#ffd24a'); tg.addColorStop(1, '#ff6a4a');
    ctx.fillStyle = tg; ctx.fillRect(tx, ty + th * (1 - p.throttle), tw, th * p.throttle);
    ctx.strokeStyle = INK; ctx.lineWidth = 2 * u; ctx.beginPath(); ctx.moveTo(tx - 3 * u, ty + th * (1 - p.throttle)); ctx.lineTo(tx + tw + 3 * u, ty + th * (1 - p.throttle)); ctx.stroke();
    text(ctx, Math.round(p.throttle * 100) + '%', tx + tw / 2, y + h - 11 * u, 14 * u, INK, 'center', MONO);
    // Fuel and hull.
    const bx = x + 64 * u, bw = 218 * u;
    const fcol = p.fuel < 15 ? RED : p.fuel < 35 ? AMBER : GREEN, hcol = p.hull < 30 ? RED : p.hull < 60 ? AMBER : CYAN;
    text(ctx, 'FUEL', bx, y + 15 * u, 14 * u, CYAN, 'left');
    text(ctx, Math.round(p.fuel) + '%', bx + bw, y + 15 * u, 16 * u, fcol, 'right', MONO);
    bar(ctx, bx, y + 24 * u, bw, 20 * u, p.fuel / 100, fcol, u);
    text(ctx, 'HULL', bx, y + 59 * u, 14 * u, CYAN, 'left');
    text(ctx, Math.round(Math.max(0, p.hull)) + '%', bx + bw, y + 59 * u, 16 * u, hcol, 'right', MONO);
    bar(ctx, bx, y + 68 * u, bw, 20 * u, Math.max(0, p.hull) / 100, hcol, u);
    // Lamps.
    const lamp = (lx, label, on, col) => {
      ctx.fillStyle = on ? col : 'rgba(255,255,255,0.14)'; ctx.beginPath(); ctx.arc(lx, y + 106 * u, 6 * u, 0, Math.PI * 2); ctx.fill();
      if (on) { ctx.fillStyle = col.replace('rgb', 'rgba').replace(')', ',0.25)'); ctx.beginPath(); ctx.arc(lx, y + 106 * u, 11 * u, 0, Math.PI * 2); ctx.fill(); }
      text(ctx, label, lx + 14 * u, y + 106 * u, 13 * u, on ? INK : 'rgba(232,251,255,0.45)', 'left');
    };
    lamp(bx + 4 * u, 'GEAR', p.gearDown, 'rgb(93,240,140)');
    lamp(bx + 80 * u, 'STALL', p.stallWarn, 'rgb(255,90,78)');
    lamp(bx + 160 * u, 'FUEL', p.fuel < 25, 'rgb(255,201,74)');
  }

  /* ---- objective, target, minimap ---- */

  function banner(ctx, st, u) {
    const obj = Missions.objective(st.m), w = 540 * u, h = 62 * u, x = st.W / 2 - w / 2, y = 100 * u;
    panel(ctx, x, y, w, h, u, 'rgba(255,201,74,0.85)');
    text(ctx, obj.title, st.W / 2, y + 22 * u, 27 * u, AMBER, 'center');
    let sub = obj.sub;
    if (st.target) { const d = Math.hypot(st.target.x - st.p.x, st.target.y - st.p.y); sub += '  ·  ' + (d >= 1000 ? (d / 1000).toFixed(1) + ' KM' : Math.round(d) + ' M'); }
    text(ctx, sub, st.W / 2, y + 47 * u, 15 * u, INK, 'center');
  }

  /** Diamond over the target when it is on screen, an edge arrow when it is not. */
  function targetMarker(ctx, st, u) {
    const t = st.target;
    if (!t) return;
    const s = Render.screenOf(t.x, t.y, t.z + (t.label === 'RING' ? 0 : 30));
    const W = st.W, Hh = st.H, margin = 96 * u;
    const dist = Math.hypot(t.x - st.p.x, t.y - st.p.y);
    const lab = dist >= 1000 ? (dist / 1000).toFixed(1) + 'km' : Math.round(dist) + 'm';
    ctx.save();
    if (!s.behind && s.x > margin && s.x < W - margin && s.y > 190 * u && s.y < Hh - margin) {
      const bob = Math.sin(st.t * 4) * 3 * u, y = s.y - 70 * u + bob;
      ctx.fillStyle = AMBER; ctx.strokeStyle = '#2a1c00'; ctx.lineWidth = 2 * u;
      ctx.beginPath(); ctx.moveTo(s.x, y + 14 * u); ctx.lineTo(s.x - 11 * u, y); ctx.lineTo(s.x, y - 14 * u); ctx.lineTo(s.x + 11 * u, y); ctx.closePath(); ctx.fill(); ctx.stroke();
      text(ctx, t.label + ' ' + lab, s.x, y - 26 * u, 15 * u, AMBER, 'center');
    } else {
      const cx = W / 2, cy = Hh * 0.45;
      let dx = s.x - cx, dy = s.y - cy;
      if (s.behind) { dx = -dx; dy = -dy; }
      const m = Math.hypot(dx, dy) || 1; dx /= m; dy /= m;
      const k = Math.min((W / 2 - margin) / Math.abs(dx || 1e-6), (Hh / 2 - margin) / Math.abs(dy || 1e-6));
      const ex = cx + dx * k, ey = cy + dy * k, a = Math.atan2(dy, dx);
      ctx.translate(ex, ey); ctx.rotate(a);
      ctx.fillStyle = AMBER; ctx.strokeStyle = '#2a1c00'; ctx.lineWidth = 2 * u;
      ctx.beginPath(); ctx.moveTo(22 * u, 0); ctx.lineTo(-10 * u, -16 * u); ctx.lineTo(-3 * u, 0); ctx.lineTo(-10 * u, 16 * u); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.rotate(-a); text(ctx, t.label + ' ' + lab, -dx * 44 * u, -dy * 30 * u, 14 * u, AMBER, 'center');
    }
    ctx.restore();
  }

  function minimap(ctx, st, u) {
    const size = 168 * u, x = st.W - size - 16 * u, y = 14 * u, S = World.SIZE;
    const mx = (wx) => x + (clamp(wx, -300, S + 300) / S) * size, my = (wy) => y + size - (clamp(wy, -300, S + 300) / S) * size;
    panel(ctx, x, y, size, size, u);
    ctx.save(); rrect(ctx, x, y, size, size, 8 * u); ctx.clip();
    ctx.fillStyle = 'rgba(20,110,140,0.55)'; ctx.fillRect(x, y, size, size);
    for (const isl of World.islands) {
      const L = isl.layers[1], G = isl.layers[2];
      ctx.beginPath(); L.pts.forEach((q, i) => (i ? ctx.lineTo(mx(q[0]), my(q[1])) : ctx.moveTo(mx(q[0]), my(q[1])))); ctx.closePath();
      ctx.fillStyle = '#f0d48c'; ctx.fill();
      ctx.beginPath(); G.pts.forEach((q, i) => (i ? ctx.lineTo(mx(q[0]), my(q[1])) : ctx.moveTo(mx(q[0]), my(q[1])))); ctx.closePath();
      ctx.fillStyle = '#5fae48'; ctx.fill();
    }
    // Runway, village pad, lighthouse.
    const rw = World.runway;
    ctx.strokeStyle = '#2a2d3a'; ctx.lineWidth = Math.max(2.5, 3.5 * u); ctx.beginPath(); ctx.moveTo(mx(rw.x1), my(rw.y1)); ctx.lineTo(mx(rw.x2), my(rw.y2)); ctx.stroke();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(mx(rw.x1), my(rw.y1)); ctx.lineTo(mx(rw.x2), my(rw.y2)); ctx.stroke();
    ctx.fillStyle = '#e8483c'; ctx.beginPath(); ctx.arc(mx(World.pad.x), my(World.pad.y), 4 * u, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillRect(mx(World.lighthouse.x) - 2 * u, my(World.lighthouse.y) - 2 * u, 4 * u, 4 * u);
    // Rings.
    if (st.m && st.m.leg === 1) {
      World.rings.forEach((r, i) => {
        if (i < st.m.ring) return;
        const next = i === st.m.ring;
        ctx.strokeStyle = next ? AMBER : CYAN; ctx.lineWidth = (next ? 2.6 : 1.6) * u;
        ctx.beginPath(); ctx.arc(mx(r.x), my(r.y), (next ? 5 + Math.sin(st.t * 6) : 3.6) * u, 0, Math.PI * 2); ctx.stroke();
      });
    }
    // Aircraft.
    ctx.translate(mx(st.p.x), my(st.p.y)); ctx.rotate(st.p.h);
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#102030'; ctx.lineWidth = 1.5 * u;
    ctx.beginPath(); ctx.moveTo(0, -8 * u); ctx.lineTo(-6 * u, 7 * u); ctx.lineTo(0, 4 * u); ctx.lineTo(6 * u, 7 * u); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    text(ctx, 'N', x + size - 10 * u, y + 11 * u, 13 * u, AMBER, 'center');
  }

  function scoreBox(ctx, st, u) {
    const x = 16 * u, y = 14 * u, w = 196 * u, h = 84 * u;
    panel(ctx, x, y, w, h, u);
    text(ctx, 'TIME', x + 14 * u, y + 17 * u, 13 * u, CYAN, 'left');
    text(ctx, mmss(st.m.time), x + w - 14 * u, y + 20 * u, 30 * u, INK, 'right', MONO);
    text(ctx, 'SCORE', x + 14 * u, y + 56 * u, 13 * u, CYAN, 'left');
    text(ctx, pad(Missions.score(st.m), 5), x + w - 14 * u, y + 58 * u, 28 * u, AMBER, 'right', MONO);
  }

  /* ---- messages ---- */

  function messages(ctx, st, u) {
    const p = st.p, m = st.m, W = st.W, Hh = st.H;
    const blink = Math.floor(st.t * 4) % 2 === 0;
    let warn = null;
    if (p.pullUp) warn = ['PULL UP', RED];
    else if (p.stalled) warn = ['STALL · NOSE DOWN, ADD POWER', RED];
    else if (p.stallWarn && !p.onGround) warn = ['STALL WARNING · SPEED', AMBER];
    else if (p.engineOut) warn = ['ENGINE OUT · NO FUEL', RED];
    else if (p.fuel < 15) warn = ['LOW FUEL', AMBER];
    else if (p.hull < 30) warn = ['HULL DAMAGE', AMBER];
    if (warn && blink) {
      const w = 470 * u;
      panel(ctx, W / 2 - w / 2, 176 * u, w, 44 * u, u, warn[1]);
      text(ctx, warn[0], W / 2, 198 * u, 25 * u, warn[1], 'center');
    }
    if (m.toast) {
      const a = clamp(m.toast.t / 0.5, 0, 1);
      ctx.globalAlpha = a;
      text(ctx, m.toast.text, W / 2, Hh * 0.3, 38 * u, m.toast.kind === 'bad' ? RED : AMBER, 'center');
      ctx.globalAlpha = 1;
    }
    if (m.banner) {
      const a = clamp(Math.min(m.banner.t, 3.6 - m.banner.t) / 0.5, 0, 1), w = 640 * u, y = Hh * 0.38;
      ctx.globalAlpha = a;
      panel(ctx, W / 2 - w / 2, y, w, 92 * u, u, 'rgba(255,201,74,0.95)');
      text(ctx, m.banner.text, W / 2, y + 34 * u, 38 * u, AMBER, 'center');
      text(ctx, m.banner.sub, W / 2, y + 68 * u, 18 * u, INK, 'center', SANS, 'normal');
      ctx.globalAlpha = 1;
    }
    if (st.t < 16 && !m.banner) text(ctx, '↑↓ pitch   ←→ bank   Shift/Ctrl throttle   Space drop   P pause   M mute', W / 2, Hh - 18 * u, 15 * u, 'rgba(232,251,255,0.75)', 'center', SANS, 'normal');
  }

  /** Draw every instrument. st: {p, m, W, H, t, target}. */
  H.draw = function (ctx, st) {
    const u = Math.max(0.6, Math.min(st.W / 1280, st.H / 800));
    ctx.save(); ctx.lineCap = 'butt';
    compass(ctx, st, u);
    altitudeTape(ctx, st, u);
    speedTape(ctx, st, u);
    horizonBall(ctx, st, u);
    gauges(ctx, st, u);
    banner(ctx, st, u);
    targetMarker(ctx, st, u);
    minimap(ctx, st, u);
    scoreBox(ctx, st, u);
    messages(ctx, st, u);
    ctx.restore();
  };

  return H;
})();
