import assert from "node:assert/strict";
import { PLAYER_SPEED } from "../js/constants.js";
import {
  desiredCops, stepBust, applyBust, copInSight, pickCopVariant, COP_COWBOY_CHANCE,
  MAX_COPS, BUST_TIME, BUST_HEALTH, COP_SPEED, COP_SIGHT, COP_CHASE_GAIT,
  COP_HP, FAT_COP_HP, COP_VARIANT_SPEED, copSpeedFactor, copHp, createPolice,
} from "../js/police.js";

assert.equal(desiredCops(0), 0);
assert.equal(desiredCops(0.5), 0);
assert.equal(desiredCops(1), 1);
assert.equal(desiredCops(2.5), 2);
assert.equal(desiredCops(5), MAX_COPS);

// Bust needs reach + low health, continuously, for BUST_TIME
let t = 0;
let r = stepBust(t, true, BUST_HEALTH, 10);
assert.equal(r.busted, false); // health not below the limit
r = stepBust(0, true, BUST_HEALTH - 1, BUST_TIME - 0.5);
assert.equal(r.busted, false);
const broken = stepBust(r.timer, false, 10, 0.1);
assert.equal(broken.timer, 0);
r = stepBust(r.timer, true, 10, 0.6);
assert.equal(r.busted, true);

const econ = { cash: 151, stock: 3 };
const loss = applyBust(econ);
assert.deepEqual(loss, { lost: 75, stockLost: 3 });
assert.equal(econ.cash, 76);
assert.equal(econ.stock, 0);
assert.equal(COP_SPEED, PLAYER_SPEED * 1.0);
assert.equal(COP_CHASE_GAIT, "jog");
assert.equal(COP_SIGHT, 288);
assert.equal(copInSight([{ x: 0, z: 0 }], 0, 0), true);
assert.equal(copInSight([{ x: COP_SIGHT, z: 0 }], 0, 0), true);
assert.equal(copInSight([{ x: COP_SIGHT + 1, z: 0 }], 0, 0), false);
assert.equal(copInSight([{ x: 0, z: 0, dead: true }], 0, 0), false);
assert.equal(copInSight([], 0, 0), false);
// Cop body pick: below COP_COWBOY_CHANCE is the fat sheriff (1), else the normal cop (0).
assert.equal(COP_COWBOY_CHANCE, 0.07);
assert.equal(pickCopVariant(0), 1);
assert.equal(pickCopVariant(COP_COWBOY_CHANCE - 0.001), 1);
assert.equal(pickCopVariant(COP_COWBOY_CHANCE), 0);
assert.equal(pickCopVariant(0.99), 0);
assert.equal(pickCopVariant(0.5, 1), 1);
assert.equal(pickCopVariant(0, 0), 0);

// Fat sheriff: 0.85x pace and 120 HP; helmet cop 1x and COP_HP.
assert.equal(COP_HP, 100);
assert.equal(FAT_COP_HP, 120);
assert.deepEqual(COP_VARIANT_SPEED, [1, 0.85]);
assert.equal(copSpeedFactor(0), 1);
assert.equal(copSpeedFactor(1), 0.85);
assert.equal(copSpeedFactor(9), 1);
assert.equal(copHp(0), 100);
assert.equal(copHp(1), 120);

// Every police spawn passes HP, variant and pace explicitly, and the chase
// step of the fat sheriff is 0.85x the helmet cop's.
{
  const calls = [];
  const fakePeds = {
    spawnCop(x, z, hp, variant, pace) {
      calls.push({ hp, variant, pace });
      return { x, z, hp, copVariant: variant, copPace: pace, dx: 0, dz: 1, copGait: "idle" };
    },
    removeCop() {},
  };
  const player = { x: 0, z: 0, health: 100, dead: false, takeDamage() {} };
  const wanted = { level: 0, quiet: 0 };
  const police = createPolice({ pedestrians: fakePeds, player, wanted, economy: { cash: 0, stock: 0 } });
  const realRandom = Math.random;
  try {
    wanted.level = 2;
    Math.random = () => 0.5; // angle 0.5, variant roll 0.5 -> helmet cop
    police.update(0.016, 400, 300);
    Math.random = () => 0.01; // fat sheriff
    police.update(0.7, 400, 300);
  } finally {
    Math.random = realRandom;
  }
  assert.deepEqual(calls, [
    { hp: 100, variant: 0, pace: 1 },
    { hp: 120, variant: 1, pace: 0.85 },
  ]);
  const [helmet, fat] = police.cops();
  for (const c of [helmet, fat]) { c.x = 1000; c.z = 0; }
  police.update(0.1, 400, 300);
  const helmetStep = 1000 - helmet.x;
  const fatStep = 1000 - fat.x;
  assert.ok(Math.abs(helmetStep - COP_SPEED * 0.1) < 1e-9);
  assert.ok(Math.abs(fatStep / helmetStep - 0.85) < 1e-9);
}
console.log("police tests passed");
