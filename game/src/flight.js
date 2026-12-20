/* flight.js - the aircraft: state, throttle/pitch/roll physics, stall, fuel, damage, collision and landing judgement.
   Units: metres, seconds, radians. p.z is the height of the wheels above sea level. */
const Flight = (function () {
  'use strict';
  const F = { STALL_V: 27, MAX_V: 95, KT: 1.944, FT: 3.281 };

  const wrapPi = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
  F.wrapPi = wrapPi;

  F.create = function () {
    return {
      x: 0, y: 0, z: 100, h: 0, v: 45, vz: 0, pitch: 0, roll: 0, throttle: 0.5, fuel: 100, hull: 100,
      rollCmd: 0, pitchCmd: 0, onGround: false, stalled: false, stallWarn: false, stallV: F.STALL_V,
      gearDown: false, agl: 100, ground: 0, pullUp: false, prop: 0, shake: 0, engineOut: false,
      crash: null, touchdown: null, events: [],
    };
  };

  /** Put the aircraft on a start spec {x, y, z, h, v, throttle, onGround}. */
  F.place = function (p, s) {
    p.x = s.x; p.y = s.y; p.z = s.z; p.h = s.h; p.v = s.v === undefined ? 45 : s.v;
    p.throttle = s.throttle === undefined ? 0.5 : s.throttle;
    p.pitch = 0; p.roll = 0; p.vz = 0; p.rollCmd = 0; p.pitchCmd = 0;
    p.onGround = !!s.onGround; p.stalled = false; p.stallWarn = false; p.crash = null; p.touchdown = null;
    p.engineOut = false; p.shake = 0; p.events.length = 0;
    p.ground = World.heightAt(p.x, p.y); p.agl = p.z - p.ground;
    p.gearDown = p.onGround || p.agl < 120;
  };

  function crash(p, cause) {
    if (p.crash) return;
    let c = cause;
    if ((cause === 'sea' || cause === 'terrain') && p.engineOut) c = 'fuel';
    else if ((cause === 'sea' || cause === 'terrain') && p.stalled) c = 'stall';
    p.crash = { cause: c, x: p.x, y: p.y, z: p.z, v: p.v, sea: cause === 'sea' };
    p.events.push('crash');
  }

  /** Strike a pine or the lighthouse when flying very low. */
  function checkObstacles(p) {
    const lh = World.lighthouse;
    if (Math.hypot(p.x - lh.x, p.y - lh.y) < 8 && p.z < lh.z + lh.h) { crash(p, 'tower'); return; }
    for (const isl of World.islands) {
      if (isl.far || isl.trees.length === 0) continue;
      if (Math.hypot(p.x - isl.x, p.y - isl.y) > isl.r * 1.4) continue;
      for (const t of isl.trees) {
        if (t.cut) continue;
        if (Math.abs(t.x - p.x) < 5 && Math.abs(t.y - p.y) < 5 && p.z < t.z + 10 * t.s) {
          t.cut = true; p.hull -= 10; p.shake = 1; p.v *= 0.93; p.events.push('tree');
        }
      }
    }
  }

  /** Wheels met the ground while airborne: land on the strip or crash. */
  function contact(p, ground) {
    if (!World.onRunway(p.x, p.y, 0)) { crash(p, ground > 0.3 ? 'terrain' : 'sea'); return; }
    const sink = Math.max(0, -p.vz);
    let align = Math.abs(wrapPi(p.h - World.runway.h));
    align = Math.min(align, Math.PI - align);
    if (sink > 8.5) { crash(p, 'hard'); return; }
    if (align > 0.4) { crash(p, 'offaxis'); return; }
    if (Math.abs(p.roll) > 0.42) { crash(p, 'wing'); return; }
    if (p.pitch < -0.2) { crash(p, 'nose'); return; }
    const l = World.runwayLocal(p.x, p.y);
    p.onGround = true; p.z = ground; p.vz = 0;
    if (sink > 4.5) { p.hull -= (sink - 4.5) * 9; p.shake = 1; }
    p.touchdown = { sink: sink, align: align, offset: Math.abs(l.across), along: l.along, speed: p.v, hard: sink > 4.5 };
    p.events.push('touchdown');
  }

  function stepGround(p, dt, power) {
    const onStrip = World.onRunway(p.x, p.y, 4);
    const brake = power < 0.04 ? 7 : 0;
    let acc = power * 20 - 2.2 - brake - (onStrip ? 0 : 18);
    p.v = Math.max(0, p.v + acc * dt);
    if (!onStrip && p.v > 14) { crash(p, 'terrain'); return; }
    p.stalled = false; p.stallWarn = false; p.gearDown = true; p.vz = 0;
    p.roll += (0 - p.roll) * Math.min(1, dt * 6);
    p.h += p.rollCmd * 0.5 * dt * Math.min(1, p.v / 14);
    const rotate = p.v > F.STALL_V * 1.18;
    const pitchT = rotate ? Math.max(0, p.pitchCmd) * 0.4 : 0;
    p.pitch += (pitchT - p.pitch) * Math.min(1, dt * 3);
    p.x += Math.sin(p.h) * p.v * dt; p.y += Math.cos(p.h) * p.v * dt;
    p.ground = World.heightAt(p.x, p.y); p.z = p.ground; p.agl = 0;
    if (rotate && p.pitchCmd > 0.25) { p.onGround = false; p.vz = 2.5; p.pitch = 0.12; p.events.push('liftoff'); }
  }

  /** Advance the aircraft one tick. Controls are read from p.rollCmd, p.pitchCmd (-1..1) and p.throttle (0..1). */
  F.step = function (p, dt) {
    p.events.length = 0;
    if (p.crash) return;
    if (dt <= 0) return;
    p.shake = Math.max(0, p.shake - dt * 2.5);

    // Fuel: idle burns a little, full power burns a lot.
    if (p.fuel > 0) p.fuel = Math.max(0, p.fuel - dt * (0.12 + 0.38 * Math.pow(p.throttle, 1.5)));
    if (p.fuel <= 0 && !p.engineOut) { p.engineOut = true; p.events.push('engineout'); }
    const power = p.engineOut ? 0 : p.throttle;
    p.prop += dt * (14 + power * 70);

    if (p.onGround) {
      stepGround(p, dt, power);
      if (p.hull <= 0 && !p.crash) crash(p, 'damage');
      return;
    }

    // Bank: roll follows the stick, with gentle auto-levelling when the stick is released.
    const active = Math.abs(p.rollCmd) > 0.02;
    p.roll += (p.rollCmd * 0.95 - p.roll) * Math.min(1, dt * (active ? 3.0 : 1.3));

    // Stall: slower than the (bank-dependent) stall speed means the nose drops.
    const stallV = F.STALL_V / Math.sqrt(Math.max(0.55, Math.cos(Math.min(1.1, Math.abs(p.roll)))));
    p.stallV = stallV;
    if (p.v < stallV) { if (!p.stalled) p.events.push('stall'); p.stalled = true; }
    else if (p.v > stallV + 4) p.stalled = false;
    p.stallWarn = p.v < stallV + 7;

    // Pitch follows the stick and returns to level; a stall pushes the nose down.
    let pitchT = p.pitchCmd * 0.5;
    if (p.stalled) pitchT = -0.55 + Math.min(0, pitchT) * 0.3;
    const pk = p.stalled ? 1.8 : (Math.abs(p.pitchCmd) > 0.02 ? 2.6 : 1.2);
    p.pitch += (pitchT - p.pitch) * Math.min(1, dt * pk);

    // Speed eases toward the throttle's cruise speed; pitch trades speed for height.
    const target = 20 + power * 62;
    const acc = (target - p.v) * 0.42 - 9.0 * Math.sin(p.pitch);
    p.v = Math.max(8, Math.min(F.MAX_V, p.v + acc * dt));

    // Turn rate comes from bank and speed (slower control while stalled).
    const authority = p.stalled ? 0.4 : 1;
    p.h += Math.sin(p.roll) * 1.25 * Math.min(1.3, Math.max(0.6, p.v / 45)) * authority * dt;
    p.h = (p.h + Math.PI * 2) % (Math.PI * 2);

    // Vertical speed: pitch times speed, minus lift lost in steep banks and in a stall.
    p.ground = World.heightAt(p.x, p.y);
    p.agl = p.z - p.ground;
    let vzT = p.v * Math.sin(p.pitch) - (1 / Math.max(0.3, Math.cos(p.roll)) - 1) * 5;
    if (p.stalled) vzT -= 6 + (p.stallV - p.v) * 1.2;
    // Ground cushion: a gentle flare keeps the sink rate readable near the surface.
    if (p.agl < 4 && p.throttle < 0.4 && vzT < 0 && p.pitch > -0.1) vzT = Math.max(vzT, -(2.0 + p.agl * 1.5));
    p.vz += (vzT - p.vz) * Math.min(1, dt * 4);

    p.gearDown = p.agl < 120 && p.v < 62;

    const cp = Math.cos(p.pitch);
    p.x += Math.sin(p.h) * p.v * cp * dt;
    p.y += Math.cos(p.h) * p.v * cp * dt;
    p.z += p.vz * dt;

    // Terrain warning: where will we be in ~2.5 s?
    const ax = p.x + Math.sin(p.h) * p.v * 2.5, ay = p.y + Math.cos(p.h) * p.v * 2.5;
    const gAhead = World.heightAt(ax, ay);
    p.pullUp = p.z + p.vz * 2.5 < gAhead + 4 && p.vz < -3 && !(World.onRunway(ax, ay, 40) && p.v < 60);

    const ground = World.heightAt(p.x, p.y);
    p.ground = ground; p.agl = p.z - ground;
    if (p.agl < 14) checkObstacles(p);
    if (!p.crash && p.z <= ground) contact(p, ground);
    if (!p.crash && p.hull <= 0) crash(p, 'damage');
  };

  /** Short headline and explanation for a crash cause, for the crash screen. */
  F.explain = function (cause, p) {
    const kt = Math.round((p ? p.v : 0) * F.KT);
    const map = {
      sea: ['SPLASHDOWN', 'You flew into the sea at ' + kt + ' kt. Watch the altimeter and the PULL UP warning on the way down.'],
      terrain: ['TERRAIN IMPACT', 'You hit the ground at ' + kt + ' kt, away from the strip. Only the runway is a landing surface; climb to clear hills.'],
      stall: ['STALL', 'The wings quit at ' + kt + ' kt. When the stall warning flashes, push the nose down and add throttle before you turn or climb.'],
      fuel: ['OUT OF FUEL', 'The tank ran dry and the engine quit. Ease the throttle back between rings: fuel burns far faster at full power.'],
      hard: ['HARD LANDING', 'You touched down too fast on the way down. Throttle back, hold the nose up slightly and keep the sink under 8 m/s.'],
      offaxis: ['OFF-AXIS LANDING', 'You touched down crooked. Line the nose up with the runway centreline before you cross the threshold.'],
      wing: ['WING STRIKE', 'A wing caught the strip. Level the wings before touchdown.'],
      nose: ['NOSE-FIRST LANDING', 'You hit nose-down. Flare: ease the nose up just before the wheels touch.'],
      tower: ['LIGHTHOUSE', 'You flew into the lighthouse tower. It stands 60 m high on the north-east cape of Pinecrest.'],
      damage: ['AIRFRAME FAILURE', 'The hull took too much punishment from trees and hard touchdowns. Fly higher over rough ground.'],
    };
    return map[cause] || ['CRASH', 'The courier went down.'];
  };

  return F;
})();
