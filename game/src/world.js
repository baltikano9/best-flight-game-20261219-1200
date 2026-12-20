/* world.js - the Skylark archipelago: islands, hills, trees, lighthouse, village, runway, rings, clouds.
   Everything is generated from fixed layouts plus a seeded random stream, so a given ?seed= is always the same world.
   Coordinates: x east, y north (metres), z height above sea level. Heading 0 = north, clockwise. */
const World = (function () {
  'use strict';
  const W = { SIZE: 6000, RING_R: 46, LAND: 2 };

  /** Small deterministic random stream (mulberry32). */
  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  W.rng = rng;

  // Island layout: angle (rad), distance fraction of shore radius, hill radius, hill height.
  const DEFS = [
    { name: 'Pinecrest', x: 3000, y: 3000, r: 1000, p: [-0.4, -0.6, -1.0], trees: 120, hills: [[2.7, 0.5, 400, 170], [0.75, 0.55, 320, 110], [3.6, 0.5, 280, 70]] },
    { name: 'Gull Rock', x: 1400, y: 3800, r: 430, trees: 26, hills: [[0.3, 0.1, 300, 130]] },
    { name: 'Sandbar', x: 1900, y: 1700, r: 360, trees: 8, hills: [[1.0, 0.2, 150, 40]] },
    { name: 'Cape Tern', x: 4600, y: 1400, r: 520, trees: 36, hills: [[0.4, 0.15, 330, 140]] },
    { name: 'Heron Isles', x: 900, y: 2200, r: 300, trees: 12, hills: [[2.0, 0.1, 170, 60]] },
    { name: 'Lantern Isle', x: 4600, y: 3900, r: 560, trees: 34, hills: [[0.5, 0.45, 260, 90]] },
    { name: 'Reed Cay', x: 1300, y: 1200, r: 200, trees: 5, hills: [] },
    { name: 'Far East', x: 7600, y: 2400, r: 900, far: true, hills: [[0, 0.2, 520, 260]] },
    { name: 'Far North', x: 3000, y: 8200, r: 1400, far: true, hills: [[1.2, 0.1, 800, 380]] },
    { name: 'Far West', x: -2200, y: 4800, r: 900, far: true, hills: [[0.5, 0.1, 500, 300]] },
    { name: 'Far South', x: 800, y: -2800, r: 1000, far: true, hills: [[2.2, 0.2, 560, 280]] },
    { name: 'Far Corner', x: 6800, y: 6500, r: 800, far: true, hills: [[0.9, 0.1, 460, 240]] },
  ];

  const COL = {
    shoal: [74, 200, 196], sand: [248, 216, 140], grass: [104, 182, 66],
    hill: [[96, 170, 60], [78, 148, 56], [124, 140, 70], [150, 124, 98]],
  };

  function shape(isl, th) {
    return 1 + 0.13 * Math.sin(2 * th + isl.p[0]) + 0.08 * Math.sin(3 * th + isl.p[1]) + 0.05 * Math.sin(5 * th + isl.p[2]);
  }
  W.shoreRadius = function (isl, th) { return isl.r * shape(isl, th); };

  function blob(cx, cy, radiusAt, n) {
    const pts = [];
    for (let k = 0; k < n; k++) {
      const th = (k / n) * Math.PI * 2;
      const r = radiusAt(th);
      pts.push([cx + Math.cos(th) * r, cy + Math.sin(th) * r]);
    }
    return pts;
  }

  function distToSegment(px, py, ax, ay, bx, by) {
    const vx = bx - ax, vy = by - ay;
    const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy)));
    return Math.hypot(px - (ax + vx * t), py - (ay + vy * t));
  }

  function makeIsland(d, i) {
    const q = rng(500 + i * 31);
    const isl = {
      name: d.name, x: d.x, y: d.y, r: d.r, far: !!d.far,
      p: d.p || [q() * 6.28, q() * 6.28, q() * 6.28],
      hills: [], layers: [], trees: [], props: [], pad: null,
      reach2: Math.pow(d.r * 1.5 + 10, 2),
    };
    const rw = W.runway;
    for (const hd of d.hills) {
      const sr = W.shoreRadius(isl, hd[0]);
      const dist = hd[1] * sr;
      const hill = { x: d.x + Math.cos(hd[0]) * dist, y: d.y + Math.sin(hd[0]) * dist, r: Math.min(hd[2], 0.8 * sr - dist), h: hd[3] };
      hill.r = Math.max(hill.r, 60);
      hill.h *= 0.6 + 0.4 * (hill.r / hd[2]);
      if (!isl.far) {
        const gap = distToSegment(hill.x, hill.y, rw.x1, rw.y1, rw.x2, rw.y2);
        if (gap < hill.r + 90) hill.r = Math.max(40, gap - 90);
      }
      isl.hills.push(hill);
    }
    isl.layers.push({ pts: blob(d.x, d.y, (th) => W.shoreRadius(isl, th) * 1.3, 48), z: 0, col: COL.shoal, a: 0.6 });
    isl.layers.push({ pts: blob(d.x, d.y, (th) => W.shoreRadius(isl, th), 56), z: 0.4, col: COL.sand, edge: [255, 255, 240], ea: 0.8, lw: 2 });
    isl.layers.push({ pts: blob(d.x, d.y, (th) => W.shoreRadius(isl, th) * 0.9, 56), z: W.LAND, col: COL.grass });
    for (let k = 0; k < 4; k++) {
      isl.hills.forEach((h, hi) => {
        const pts = blob(h.x, h.y, (th) => h.r * (1 - 0.22 * k) * (1 + 0.07 * Math.sin(3 * th + hi + k)), 26);
        isl.layers.push({ pts: pts, z: Math.max(W.LAND, h.h * 0.22 * k), col: COL.hill[k], edge: [40, 80, 40], ea: 0.35, lw: 1 });
      });
    }
    return isl;
  }

  W.heightAt = function (x, y) {
    let h = 0;
    const isls = W.islands;
    for (let i = 0; i < isls.length; i++) {
      const isl = isls[i];
      const dx = x - isl.x, dy = y - isl.y;
      const d2 = dx * dx + dy * dy;
      if (d2 > isl.reach2) continue;
      const sr = W.shoreRadius(isl, Math.atan2(dy, dx));
      const d = Math.sqrt(d2);
      if (d < sr) h = Math.max(h, d < sr * 0.93 ? W.LAND : 0.8);
      for (let k = 0; k < isl.hills.length; k++) {
        const hl = isl.hills[k];
        const hd = Math.hypot(x - hl.x, y - hl.y);
        if (hd < hl.r) h = Math.max(h, hl.h * (1 - hd / hl.r));
      }
    }
    return h;
  };

  /** Position along / across the runway (metres from its centre). */
  W.runwayLocal = function (x, y) {
    const rw = W.runway, dx = x - rw.x, dy = y - rw.y;
    return { along: dx * rw.sh + dy * rw.ch, across: dx * rw.ch - dy * rw.sh };
  };
  W.onRunway = function (x, y, margin) {
    const l = W.runwayLocal(x, y);
    return Math.abs(l.along) <= W.runway.len / 2 + margin && Math.abs(l.across) <= W.runway.wid / 2 + margin;
  };
  /** World point for runway-local (along, across). */
  W.runwayPoint = function (along, across) {
    const rw = W.runway;
    return [rw.x + rw.sh * along + rw.ch * across, rw.y + rw.ch * along - rw.sh * across];
  };

  function buildRuntime(seed) {
    const rnd = rng(seed * 7919 + 13);
    const main = W.islands[0], lantern = W.islands[5];
    const rw = W.runway;

    // Lighthouse on the north-east cape of Pinecrest.
    const lth = 0.55, lsr = W.shoreRadius(main, lth) * 0.86;
    W.lighthouse = { type: 'lighthouse', x: main.x + Math.cos(lth) * lsr, y: main.y + Math.sin(lth) * lsr, h: 60 };
    W.lighthouse.z = W.heightAt(W.lighthouse.x, W.lighthouse.y);
    main.props.push(W.lighthouse);

    // Hangar and windsock beside the strip.
    const hp = W.runwayPoint(-200, 66);
    main.props.push({ type: 'hangar', x: hp[0], y: hp[1], z: W.LAND, w: 34, h: 12 });
    const sp = W.runwayPoint(120, -46);
    main.props.push({ type: 'sock', x: sp[0], y: sp[1], z: W.LAND });

    // Village on Lantern Isle with the parcel target pad.
    lantern.pad = { x: 4520, y: 3930, r: 70 };
    W.pad = lantern.pad;
    const roofs = [[210, 72, 60], [58, 118, 190], [236, 150, 52], [190, 70, 120]];
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2 + rnd() * 0.4;
      const rad = 95 + rnd() * 90;
      const hx = lantern.pad.x + Math.cos(ang) * rad, hy = lantern.pad.y + Math.sin(ang) * rad;
      const hz = W.heightAt(hx, hy);
      if (hz < W.LAND - 0.1 || hz > 8) continue;
      lantern.props.push({ type: 'house', x: hx, y: hy, z: hz, w: 9 + rnd() * 6, h: 6 + rnd() * 2, roof: roofs[i % 4] });
    }

    // Pine trees, kept off the strip, village and lighthouse.
    for (const isl of W.islands) {
      const want = DEFS[W.islands.indexOf(isl)].trees || 0;
      let guard = 0;
      while (isl.trees.length < want && guard++ < want * 12) {
        const th = rnd() * Math.PI * 2, rr = Math.sqrt(rnd()) * 0.85;
        const tx = isl.x + Math.cos(th) * W.shoreRadius(isl, th) * rr;
        const ty = isl.y + Math.sin(th) * W.shoreRadius(isl, th) * rr;
        const tz = W.heightAt(tx, ty);
        if (tz < W.LAND - 0.1 || tz > 120) continue;
        if (isl === main && W.onRunway(tx, ty, 90)) continue;
        if (isl === main && Math.hypot(tx - W.lighthouse.x, ty - W.lighthouse.y) < 70) continue;
        if (isl === lantern && Math.hypot(tx - lantern.pad.x, ty - lantern.pad.y) < 210) continue;
        isl.trees.push({ x: tx, y: ty, z: tz, s: 0.8 + rnd() * 0.6, cut: false });
      }
    }

    // Rings: the Ring Run course, each aimed along the leg into the next ring.
    const pts = [[2800, 1650, 115], [3600, 1950, 100], [4000, 3150, 95], [3500, 4000, 115], [4300, 4450, 125], [4950, 4350, 120]];
    W.rings = pts.map((r, i) => ({ x: r[0], y: r[1], z: r[2], r: W.RING_R, axis: 0 }));
    W.rings.forEach((r, i) => {
      const a = i > 0 ? W.rings[i - 1] : W.start;
      r.axis = Math.atan2(r.x - a.x, r.y - a.y);
      r.nx = Math.sin(r.axis); r.ny = Math.cos(r.axis);
    });

    // Cloud banks (puffs are offsets in units of the cloud size).
    W.clouds = [];
    for (let i = 0; i < 46; i++) {
      const puffs = [];
      for (let k = 0; k < 5; k++) puffs.push({ dx: (k - 2) * 0.55 + (rnd() - 0.5) * 0.3, dy: (rnd() - 0.4) * 0.25, r: 0.45 + rnd() * 0.35 });
      W.clouds.push({ x: -3000 + rnd() * 12000, y: -3000 + rnd() * 12000, z: 240 + rnd() * 320, s: 70 + rnd() * 110, puffs: puffs });
    }
  }

  /** Build the archipelago for a seed. Safe to call again to restore trees cut by crashes. */
  W.build = function (seed) {
    W.seed = seed;
    const h = 0.35;
    W.runway = { x: 3050, y: 2750, h: h, sh: Math.sin(h), ch: Math.cos(h), len: 760, wid: 46 };
    W.runway.x1 = W.runway.x - W.runway.sh * 380; W.runway.y1 = W.runway.y - W.runway.ch * 380;
    W.runway.x2 = W.runway.x + W.runway.sh * 380; W.runway.y2 = W.runway.y + W.runway.ch * 380;
    W.start = { x: 2300, y: 1100, z: 140, h: 0.74, v: 46, throttle: 0.55 };
    W.islands = DEFS.map(makeIsland);
    buildRuntime(seed);
    // Leg starts used by the title's leg buttons, retries and screenshot staging.
    const th = W.runwayPoint(-380, 0);
    W.legStarts = [
      W.start,
      { x: 3300, y: 4400, z: 130, h: 1.84, v: 46, throttle: 0.55 },
      { x: th[0] - Math.sin(h) * 760, y: th[1] - Math.cos(h) * 760, z: 62, h: h, v: 38, throttle: 0.3 },
    ];
  };

  W.build(1);
  return W;
})();
