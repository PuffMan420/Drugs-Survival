import assert from "node:assert/strict";
import test from "node:test";
import { CRASH_MIN_SPEED } from "../js/car-damage.js";
import {
  CRASH_FLOOR,
  crashBurstStrength,
  spawnCrashBurst,
  stepCrashParticle,
} from "../js/crash-fx.js";
import { ASPHALT_Y, ROAD_Y, TIRE_ABOVE_ASPHALT } from "../js/piece-surface.js";
import {
  BRAKE_FLARE,
  BRAKE_FLARE_MIN,
  BRAKE_FLARE_MAX,
  SKID_CAPACITY,
  SKID_OPACITY,
  SKID_WIDTH,
  SKID_Y,
  SkidRing,
  brakeLightFlare,
  shouldSkid,
  skidSurfaceY,
  spawnSkidSmoke,
  stepSkidSmoke,
  tailGlowScale,
} from "../js/skid-marks.js";

test("hard brake or lateral slip triggers skid marks, crawling does not", () => {
  assert.equal(shouldSkid({ speed: 10, braking: true }), false);
  assert.equal(shouldSkid({ speed: 20, emit: true }), false);
  assert.equal(shouldSkid({ speed: 80, braking: false, slip: 0, emit: false }), false);
  assert.equal(shouldSkid({ speed: 80, braking: true }), true);
  assert.equal(shouldSkid({ speed: 80, slip: 0.5 }), true);
  assert.equal(shouldSkid({ speed: 90, drift: 0.4 }), true);
  assert.equal(shouldSkid({ speed: 100, emit: true }), true);
  assert.equal(shouldSkid({ vx: 70, vz: 20, braking: true }), true);
  assert.equal(shouldSkid({ speed: 80, braking: true, wrecked: true }), false);
});

test("skid ring buffer wraps and fades the oldest marks", () => {
  assert.equal(SKID_CAPACITY, 560);
  assert.ok(ASPHALT_Y > ROAD_Y + 1, `asphalt top should sit well above ROAD_Y, got ${ASPHALT_Y}`);
  assert.ok(Math.abs(SKID_Y - (ASPHALT_Y + 0.08)) < 1e-9);
  assert.ok(SKID_WIDTH >= 3.5 && SKID_WIDTH <= 4.5, `track width ${SKID_WIDTH} should read from above`);
  assert.ok(SKID_OPACITY >= 0.7 && SKID_OPACITY <= 0.8);
  assert.ok(Math.abs(skidSurfaceY({ y: 2.27 }) - (2.27 - TIRE_ABOVE_ASPHALT + 0.08)) < 1e-9);
  assert.equal(skidSurfaceY({ y: 0.6 }), SKID_Y);
  assert.ok(Math.abs(skidSurfaceY({ x: 1, z: 2, y: 8 }, () => 4.15) - (4.15 - TIRE_ABOVE_ASPHALT + 0.08)) < 1e-9);
  const ring = new SkidRing(64);
  for (let i = 0; i < 64; i += 1) {
    ring.stamp({ x: i * 10, z: 0, angle: 0, length: 6, width: 1.6 });
  }
  assert.equal(ring.size, 64);
  assert.equal(ring.cursor, 0);
  assert.equal(ring.segments[0].x, 0);
  const newest = (ring.cursor - 1 + ring.capacity) % ring.capacity;
  const oldest = ring.cursor;
  assert.ok(
    ring.wrapFade(oldest) < ring.wrapFade(newest),
    `oldest wrap fade ${ring.wrapFade(oldest)} should be below newest ${ring.wrapFade(newest)}`,
  );
  assert.ok(ring.alphaOf(oldest) < ring.alphaOf(newest));
  ring.stamp({ x: 99, z: 0, angle: 0, length: 6, width: 1.6 });
  assert.equal(ring.segments[0].x, 99);
  assert.equal(ring.cursor, 1);
  assert.equal(ring.size, 64);
  const long = new SkidRing(16);
  long.stamp({ x: 1, z: 0, angle: 0, length: 6, width: 1.6 });
  long.step(22);
  assert.ok(long.segments[0].alpha < 1, "aged marks fade out");
  long.step(8);
  assert.equal(long.segments[0].alive, false);
  assert.equal(long.alphaOf(0), 0);
});

test("brake light flare is brighter and readable in both day and night", () => {
  const day = 0.28;
  const night = 2.4;
  assert.equal(brakeLightFlare(false), 1);
  assert.equal(brakeLightFlare(true), BRAKE_FLARE);
  assert.equal(tailGlowScale(day, 1), day);
  assert.equal(tailGlowScale(night, 1), night);
  const dayBrake = tailGlowScale(day, BRAKE_FLARE);
  const nightBrake = tailGlowScale(night, BRAKE_FLARE);
  assert.ok(dayBrake >= BRAKE_FLARE_MIN, `day brake scale too small: ${dayBrake}`);
  assert.ok(dayBrake > day * 2, "day brake lights must clearly outgrow running tails");
  assert.ok(nightBrake > night, "night brake lights must flare past running tails");
  assert.ok(nightBrake >= dayBrake);
  assert.ok(nightBrake <= BRAKE_FLARE_MAX);
  assert.ok(Number.isFinite(dayBrake) && Number.isFinite(nightBrake));
  assert.equal(tailGlowScale(0, BRAKE_FLARE), BRAKE_FLARE_MIN);
  assert.equal(tailGlowScale(Number.NaN, 1), 0);
});

test("skid smoke puffs rise and fade from the rear tires", () => {
  const puff = spawnSkidSmoke({ x: 10, y: SKID_Y, z: 20 }, () => 0.4);
  assert.ok(puff.life > 0);
  assert.ok(puff.size >= 3);
  assert.ok(puff.y > SKID_Y);
  assert.ok(puff.g >= 0.7 && puff.b >= 0.7, "smoke should be light grey");
  const y0 = puff.y;
  const size0 = puff.size;
  const alpha0 = puff.alpha;
  stepSkidSmoke(puff, 0.05);
  assert.ok(puff.y > y0, "smoke rises");
  assert.ok(puff.size > size0, "smoke puffs swell");
  for (let i = 0; i < 20; i += 1) stepSkidSmoke(puff, 0.05);
  assert.equal(puff.life, 0);
  assert.equal(puff.alpha, 0);
  assert.ok(alpha0 > 0);
});

test("hard crash burst spawns sparks and debris, then gravity, bounce, and fade step", () => {
  assert.equal(crashBurstStrength(0), 0);
  assert.equal(crashBurstStrength(CRASH_MIN_SPEED), 0);
  assert.equal(crashBurstStrength(CRASH_MIN_SPEED - 1), 0);
  assert.ok(crashBurstStrength(CRASH_MIN_SPEED + 1) > 0);
  assert.ok(crashBurstStrength(200) <= 2.4);

  let seq = 0;
  const random = () => {
    seq += 1;
    return (seq * 0.37) % 1;
  };
  const empty = spawnCrashBurst({ x: 0, y: 4, z: 0, vx: 80, vz: 0, lost: 10 }, random);
  assert.equal(empty.sparks.length, 0);
  assert.equal(empty.debris.length, 0);
  assert.equal(empty.dust.length, 0);

  const burst = spawnCrashBurst({ x: 10, y: 4, z: 20, vx: 80, vz: 0, lost: 90 }, random);
  assert.ok(burst.sparks.length >= 8, `expected sparks, got ${burst.sparks.length}`);
  assert.ok(burst.debris.length >= 4, `expected debris, got ${burst.debris.length}`);
  assert.ok(burst.dust.length >= 3, `expected dust, got ${burst.dust.length}`);
  for (const p of [...burst.sparks, ...burst.debris, ...burst.dust]) {
    assert.ok(p.life > 0);
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z));
    assert.ok(Number.isFinite(p.vx) && Number.isFinite(p.vy) && Number.isFinite(p.vz));
    assert.ok(Number.isFinite(p.r) && Number.isFinite(p.g) && Number.isFinite(p.b));
    assert.ok(p.r >= 0 && p.r <= 2);
    assert.ok(p.g >= 0 && p.g <= 2);
    assert.ok(p.b >= 0 && p.b <= 2);
  }

  const spark = { ...burst.sparks[0] };
  const y0 = spark.y;
  const vy0 = spark.vy;
  stepCrashParticle(spark, 0.05, "spark");
  assert.ok(spark.vy < vy0, "gravity pulls sparks down");
  assert.ok(spark.y !== y0 || spark.vy !== vy0);

  const bounce = {
    x: 0,
    y: CRASH_FLOOR + 0.02,
    z: 0,
    vx: 10,
    vy: -40,
    vz: 4,
    life: 0.4,
    maxLife: 0.4,
    fadeStart: 0.2,
    alpha: 1,
    spin: 0,
    angle: 0,
  };
  stepCrashParticle(bounce, 0.02, "spark");
  assert.ok(bounce.y >= CRASH_FLOOR - 1e-9, `spark went under the road: ${bounce.y}`);
  assert.ok(bounce.vy >= 0, "road bounce should kick the spark up");

  const fading = {
    x: 0,
    y: 5,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    life: 0.1,
    maxLife: 0.4,
    fadeStart: 0.2,
    alpha: 1,
    spin: 0,
    angle: 0,
  };
  stepCrashParticle(fading, 0.05, "debris");
  assert.ok(fading.alpha < 1, "particles fade as life runs out");
  stepCrashParticle(fading, 0.2, "debris");
  assert.equal(fading.life, 0);
  assert.equal(fading.alpha, 0);
});
