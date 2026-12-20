/* missions.js - the three-leg sortie: ring run, parcel drop, home strip; scoring, landing grade and debrief data. */
const Missions = (function () {
  'use strict';
  const M = { LEGS: [
    { name: 'RING RUN', tag: 'Fly through six glowing rings in order.' },
    { name: 'PARCEL DROP', tag: 'Release the parcel over the village target.' },
    { name: 'HOME STRIP', tag: 'Land on the runway, aligned and gentle.' },
  ], DROP_K: 0.12 };

  M.create = function (leg) {
    const m = {
      leg: 0, startLeg: leg, ring: 0, ringsHit: 0, ringsMissed: 0, ringPts: 0, dropPts: 0, landPts: 0, retries: 0,
      time: 0, parcel: null, parcelObj: null, drop: null, landing: null, done: false, finishAt: 0,
      dropReq: false, toast: null, banner: null, events: [], px: 0, py: 0, pz: 0, havePrev: false, legChanged: false,
    };
    beginLeg(m, leg);
    return m;
  };

  function beginLeg(m, leg) {
    m.leg = leg;
    m.parcel = leg === 2 ? 'carried' : null;
    m.banner = { text: 'LEG ' + leg + ' · ' + M.LEGS[leg - 1].name, sub: M.LEGS[leg - 1].tag, t: 3.6 };
    m.legChanged = true;
  }

  function say(m, text, kind) { m.toast = { text: text, kind: kind || 'good', t: 2.4 }; }

  /** The thing the objective arrow points at. */
  M.target = function (m) {
    if (m.leg === 1) {
      const r = World.rings[Math.min(m.ring, World.rings.length - 1)];
      return { x: r.x, y: r.y, z: r.z, label: 'RING' };
    }
    if (m.leg === 2) return { x: World.pad.x, y: World.pad.y, z: World.LAND + 4, label: 'DROP' };
    return { x: World.runway.x, y: World.runway.y, z: World.LAND + 4, label: 'STRIP' };
  };

  M.objective = function (m) {
    if (m.leg === 1) return { title: 'LEG 1 · RING ' + Math.min(m.ring + 1, 6) + '/6', sub: 'FLY THROUGH THE GLOWING RING' };
    if (m.leg === 2) return { title: 'LEG 2 · PARCEL DROP', sub: m.parcel === 'carried' ? 'PRESS SPACE OVER THE VILLAGE TARGET' : 'PARCEL AWAY' };
    return { title: 'LEG 3 · LAND ON THE STRIP', sub: 'ALIGN · THROTTLE BACK · SINK UNDER 4 M/S' };
  };

  M.score = function (m) { return m.ringPts + m.dropPts + m.landPts - m.retries * 150; };

  /** Where the parcel would land if released now (ballistic with the same drag the parcel uses). */
  M.predictDrop = function (p) {
    const gz = World.LAND;
    const vz = p.vz, h = Math.max(0, p.z - gz);
    const t = (vz + Math.sqrt(vz * vz + 19.6 * h)) / 9.8;
    const k = M.DROP_K;
    const run = p.v * Math.cos(p.pitch) * (1 - Math.exp(-k * t)) / k;
    return { x: p.x + Math.sin(p.h) * run, y: p.y + Math.cos(p.h) * run, t: t };
  };

  function checkRing(m, p) {
    const r = World.rings[m.ring];
    const d0 = (m.px - r.x) * r.nx + (m.py - r.y) * r.ny;
    const d1 = (p.x - r.x) * r.nx + (p.y - r.y) * r.ny;
    if (d0 === d1 || d0 * d1 > 0) return;
    const t = d0 / (d0 - d1);
    const ix = m.px + (p.x - m.px) * t, iy = m.py + (p.y - m.py) * t, iz = m.pz + (p.z - m.pz) * t;
    const lateral = (ix - r.x) * r.ny - (iy - r.y) * r.nx;
    const dist = Math.hypot(lateral, iz + 1 - r.z);
    if (dist <= r.r) {
      const pts = 250 + Math.round(150 * (1 - dist / r.r));
      m.ringPts += pts; m.ringsHit++;
      say(m, 'RING ' + (m.ring + 1) + '/6  +' + pts);
      m.events.push('chime');
    } else if (dist <= r.r * 3) {
      m.ringsMissed++;
      say(m, 'RING MISSED', 'bad');
      m.events.push('miss');
      if (p.agl < 30) { p.hull -= 6; p.shake = 1; m.events.push('scrape'); }
    } else return;
    m.ring++;
    if (m.ring >= World.rings.length) {
      if (m.ringsHit === World.rings.length) { m.ringPts += 500; say(m, 'PERFECT RING RUN  +500'); }
      beginLeg(m, 2);
    }
  }

  function updateParcel(m, dt) {
    const o = m.parcelObj;
    if (!o) return;
    if (!o.landed) {
      const drag = Math.exp(-M.DROP_K * dt);
      o.vx *= drag; o.vy *= drag; o.vz -= 9.8 * dt;
      o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt;
      const g = Math.max(World.heightAt(o.x, o.y), 0);
      if (o.z <= g) {
        o.landed = true; o.z = g; o.t = 0;
        const dist = Math.hypot(o.x - World.pad.x, o.y - World.pad.y);
        const pts = Math.round(1500 * Math.pow(Math.max(0, 1 - dist / 170), 1.3));
        const label = dist < 15 ? 'BULLSEYE' : dist < 45 ? 'CLOSE' : dist < 100 ? 'NEAR' : 'MISS';
        m.drop = { dist: dist, points: pts, label: label };
        m.dropPts = pts;
        say(m, label + ' · ' + Math.round(dist) + ' M  +' + pts, dist < 100 ? 'good' : 'bad');
        m.events.push(dist < 100 ? 'dropHit' : 'dropMiss');
      }
    } else {
      o.t += dt;
      if (o.t > 2.2 && m.leg === 2) beginLeg(m, 3);
    }
  }

  function gradeLanding(td) {
    const score = 100 - td.sink * 10 - td.align * 60 - td.offset * 1.0;
    const grade = score >= 84 ? 'S' : score >= 70 ? 'A' : score >= 52 ? 'B' : 'C';
    const pts = { S: 1500, A: 1000, B: 600, C: 300 }[grade];
    return { grade: grade, points: pts, sink: td.sink, align: td.align, offset: td.offset, speed: td.speed, rating: Math.round(score) };
  }

  /** Advance the mission. Call once per tick with the aircraft after Flight.step. */
  M.update = function (m, p, dt) {
    m.events.length = 0; m.legChanged = false;
    if (m.toast) { m.toast.t -= dt; if (m.toast.t <= 0) m.toast = null; }
    if (m.banner) { m.banner.t -= dt; if (m.banner.t <= 0) m.banner = null; }
    if (m.done || p.crash) return;
    m.time += dt;
    if (m.leg === 1 && m.havePrev && m.ring < World.rings.length) checkRing(m, p);
    if (m.leg === 2 && m.parcel === 'carried' && m.dropReq) {
      const vx = Math.sin(p.h) * p.v * Math.cos(p.pitch), vy = Math.cos(p.h) * p.v * Math.cos(p.pitch);
      m.parcelObj = { x: p.x, y: p.y, z: p.z, vx: vx, vy: vy, vz: p.vz, landed: false, t: 0 };
      m.parcel = 'falling';
      m.events.push('whistle');
    }
    m.dropReq = false;
    if (m.parcelObj) updateParcel(m, dt);
    if (m.leg === 3 && p.touchdown && !m.landing) {
      m.landing = gradeLanding(p.touchdown);
      m.landPts = m.landing.points;
      say(m, 'TOUCHDOWN · GRADE ' + m.landing.grade + '  +' + m.landPts);
      m.events.push('thump');
      m.finishAt = m.time + 5;
    }
    if (m.landing && !m.done && (p.v < 6 || m.time >= m.finishAt)) { m.done = true; m.events.push('finish'); }
    m.px = p.x; m.py = p.y; m.pz = p.z; m.havePrev = true;
  };

  M.snapshot = function (m, p) {
    return { leg: m.leg, time: m.time, ringsHit: m.ringsHit, ringsMissed: m.ringsMissed, ringPts: m.ringPts, dropPts: m.dropPts,
      landPts: m.landPts, retries: m.retries, startLeg: m.startLeg, drop: m.drop, fuel: p.fuel, hull: p.hull };
  };

  /** Rebuild the mission at the start of the snapshot's leg (a retry costs 150 points). */
  M.restore = function (snap) {
    const m = M.create(snap.leg);
    ['time', 'ringsHit', 'ringsMissed', 'ringPts', 'dropPts', 'landPts', 'retries', 'startLeg', 'drop'].forEach((k) => { m[k] = snap[k]; });
    if (snap.leg === 1) { m.ringsHit = 0; m.ringsMissed = 0; m.ringPts = 0; }
    m.retries++;
    return m;
  };

  const letter = (v, s, a, b) => (v >= s ? 'S' : v >= a ? 'A' : v >= b ? 'B' : 'C');

  /** Debrief numbers: per-leg grades, bonus lines and the total. */
  M.summary = function (m, p) {
    const flewRings = m.startLeg <= 1, flewDrop = m.startLeg <= 2;
    const parts = [];
    parts.push(['Rings', m.ringPts]);
    parts.push(['Parcel drop', m.dropPts]);
    parts.push(['Landing', m.landPts]);
    parts.push(['Fuel left', Math.round(p.fuel * 6)]);
    parts.push(['Hull intact', Math.round(Math.max(0, p.hull) * 4)]);
    parts.push(['Time bonus', Math.max(0, Math.round((420 - m.time) * 2))]);
    if (m.retries) parts.push(['Retries', -150 * m.retries]);
    const total = parts.reduce((s, x) => s + x[1], 0);
    return {
      time: m.time, total: total, parts: parts, fuel: p.fuel, hull: p.hull,
      rings: flewRings ? m.ringsHit : null, ringGrade: flewRings ? letter(m.ringsHit, 6, 5, 4) : '-',
      dropDist: m.drop && flewDrop ? m.drop.dist : null, dropLabel: m.drop ? m.drop.label : '-',
      dropGrade: m.drop && flewDrop ? letter(150 - m.drop.dist, 135, 100, 50) : '-',
      landGrade: m.landing ? m.landing.grade : '-', landing: m.landing,
      rank: letter(total, 5800, 4600, 3300),
    };
  };

  return M;
})();
