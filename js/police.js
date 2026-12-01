// Police v1: foot cops chase the player while the wanted level is 1 or more.
// The cops are pedestrians (same rig and clips, Vera's police bodies) made by
// pedestrians.spawnCop; this module only steers them and runs the rules.
// The pure rules at the top run in node (tests/police.test.mjs).
//
// Distances are world units, not meters: a tile is 48, the player square 32.

import { PLAYER_SPEED } from "./constants.js";
import { nextCopPunch, punchTiming } from "./punch.js";

// Ground speed while chasing. Equal to the player's jog (PLAYER_SPEED);
// player sprint is 1.4x, so the player can outrun cops on foot.
export const COP_SPEED = PLAYER_SPEED * 1.0;
export const COP_LEAVE_SPEED = PLAYER_SPEED * 0.5;
export const COP_DAMAGE = 8;
// Chase uses the same jog clip as pedestrians, played at native speed.
export const COP_CHASE_GAIT = "jog";
// Wanted decay only runs when no living cop is within this range (6 tiles of 48).
export const COP_SIGHT = 288;
// Seconds between one cop's punches.
export const COP_PUNCH_COOLDOWN = 1;
export const MAX_COPS = 4;
export const COPS_PER_STAR = 1;
// Seconds between two spawns, so cops arrive one by one.
export const COP_SPAWN_GAP = 0.6;
// Units from the player's centre a cop can punch from (player punch reach is 36).
export const COP_REACH = 40;
// Hit points of a normal cop on the shared 100 scale (street people have 50,
// the fat sheriff FAT_COP_HP).
export const COP_HP = 100;
// Busted: a cop in reach for BUST_TIME seconds while health is below BUST_HEALTH.
// Cops stop punching below BUST_HEALTH, so they arrest instead of killing.
export const BUST_TIME = 3;
export const BUST_HEALTH = 30;
export const BUST_CASH_LOSS = 0.5;
// Spawn and despawn distance past the visible half-diagonal.
export const OFFSCREEN_MARGIN = 80;
// Share of cops that spawn as the fat sheriff (cowboy hat, 0.07 = 7%). The
// rest are the normal helmet cop. 0 means never, 1 means always.
export const COP_COWBOY_CHANCE = 0.07;
// Fat sheriff hit points (normal cops use COP_HP).
export const FAT_COP_HP = 120;
// Speed factor per cop body (index = COP_MODELS index): 0 helmet cop, 1 fat
// sheriff. Scales chase and leave speed and the jog/walk clip speed together,
// so the feet do not slide. Hitbox and reach are the same for both.
export const COP_VARIANT_SPEED = [1, 0.85];
export const COP_VARIANT_HP = [COP_HP, FAT_COP_HP];

// Which cop body to spawn: 0 normal (helmet), 1 fat sheriff (cowboy hat).
// roll is a number from 0 up to 1 (Math.random() in the game).
export function pickCopVariant(roll = Math.random(), chance = COP_COWBOY_CHANCE) {
  return roll < chance ? 1 : 0;
}

// Speed factor for a cop body (1 when the variant is unknown).
export function copSpeedFactor(variant) {
  const f = COP_VARIANT_SPEED[Math.floor(Number(variant) || 0)];
  return Number.isFinite(f) ? f : 1;
}

// Starting hit points for a cop body (COP_HP when the variant is unknown).
export function copHp(variant) {
  const hp = COP_VARIANT_HP[Math.floor(Number(variant) || 0)];
  return Number.isFinite(hp) ? hp : COP_HP;
}

// Spawn one cop body with its own hit points and pace, always passed
// explicitly (spawnCop's own default is the street-person PED_HP).
function spawnCopBody(pedestrians, x, z, variant = pickCopVariant()) {
  return pedestrians.spawnCop(x, z, copHp(variant), variant, copSpeedFactor(variant));
}

// True when any living cop is within range of (px, pz). Dead cops do not count.
export function copInSight(cops, px, pz, range = COP_SIGHT) {
  for (const cop of cops || []) {
    if (cop.dead) continue;
    if (Math.hypot(cop.x - px, cop.z - pz) <= range) return true;
  }
  return false;
}

export function desiredCops(level) {
  const stars = Math.max(0, Math.floor(Number(level) || 0));
  return Math.min(MAX_COPS, stars * COPS_PER_STAR);
}

// Returns the new timer and whether the player is busted this step.
// The timer only runs while a cop is in reach and health is low; otherwise it
// starts over, so the 3 s must be continuous.
export function stepBust(timer, copInReach, health, dt) {
  if (!copInReach || !(health < BUST_HEALTH)) return { timer: 0, busted: false };
  const next = timer + Math.max(0, Number(dt) || 0);
  return { timer: next, busted: next >= BUST_TIME };
}

// Lose all stock and BUST_CASH_LOSS of cash (rounded down).
export function applyBust(economy) {
  const lost = Math.floor(economy.cash * BUST_CASH_LOSS);
  economy.cash -= lost;
  const stockLost = economy.stock;
  economy.stock = 0;
  return { lost, stockLost };
}

export function createPolice({ pedestrians, player, wanted, economy, onBusted, copCap } = {}) {
  const cops = [];
  let spawnWait = 0;
  let bustTimer = 0;

  function removeCop(cop) {
    pedestrians.removeCop(cop.ped);
    cops.splice(cops.indexOf(cop), 1);
  }

  function clear() {
    while (cops.length) removeCop(cops[cops.length - 1]);
    bustTimer = 0;
  }

  function spawn(radius) {
    const angle = Math.random() * Math.PI * 2;
    const x = player.x + Math.cos(angle) * radius;
    const z = player.z + Math.sin(angle) * radius;
    const ped = spawnCopBody(pedestrians, x, z);
    if (ped) cops.push({ ped, cooldown: 0, leaving: false, lastPunch: "" });
  }

  function cap() {
    // While chasing cop cars are out, the cap rises to MAX_COPS_WITH_CARS (via copCap).
    const n = copCap ? Number(copCap()) : MAX_COPS;
    return Math.max(MAX_COPS, Number.isFinite(n) ? n : MAX_COPS);
  }

  function update(dt, halfW, halfH) {
    const radius = Math.hypot(halfW, halfH) + OFFSCREEN_MARGIN;
    const level = wanted.level;
    const want = level >= 1 ? desiredCops(level) : 0;
    const limit = cap();
    const carsOut = limit > MAX_COPS;
    let active = 0;
    for (const cop of cops) {
      if (cop.ped.dead || cop.leaving) continue;
      // Crew cops do not trigger the "farthest extra cop leaves" rule while cars are out.
      if (carsOut && cop.fromCar) continue;
      active += 1;
    }
    // Fewer stars than (walker) cops: the farthest extra ones give up.
    if (active > want) {
      const chasing = cops.filter((c) => !c.ped.dead && !c.leaving && !(carsOut && c.fromCar));
      chasing.sort((a, b) => Math.hypot(b.ped.x - player.x, b.ped.z - player.z)
        - Math.hypot(a.ped.x - player.x, a.ped.z - player.z));
      for (let i = 0; i < active - want; i += 1) chasing[i].leaving = true;
      active = want;
    }
    spawnWait = Math.max(0, spawnWait - dt);
    const alive = cops.filter((c) => !c.ped.dead).length;
    if (active < want && alive < limit && spawnWait === 0) {
      spawn(radius);
      spawnWait = COP_SPAWN_GAP;
    }

    let inReach = false;
    for (let i = cops.length - 1; i >= 0; i -= 1) {
      const cop = cops[i];
      const ped = cop.ped;
      const dx = player.x - ped.x;
      const dz = player.z - ped.z;
      const dist = Math.hypot(dx, dz) || 1;
      if (ped.dead) {
        if (dist > radius * 1.5) removeCop(cop);
        continue;
      }
      cop.cooldown = Math.max(0, cop.cooldown - dt);
      // A hit reaction plays in place.
      if (ped.phase) {
        ped.copGait = "idle";
        continue;
      }
      // Finish a started punch in place. Damage lands at the impact time.
      if (cop.punching) {
        cop.punchAge = (cop.punchAge || 0) + dt;
        ped.copGait = "idle";
        if (cop.punchPending && cop.punchAge >= cop.punchHit) {
          cop.punchPending = false;
          if (dist <= COP_REACH && !player.dead && player.health >= BUST_HEALTH) {
            player.takeDamage(COP_DAMAGE, "police");
          }
        }
        if (cop.punchAge >= cop.punchPose) cop.punching = false;
        continue;
      }
      // The fat sheriff moves at COP_VARIANT_SPEED[1] of the normal pace.
      const pace = copSpeedFactor(ped.copVariant);
      if (cop.leaving) {
        ped.dx = -dx / dist;
        ped.dz = -dz / dist;
        ped.x += ped.dx * COP_LEAVE_SPEED * pace * dt;
        ped.z += ped.dz * COP_LEAVE_SPEED * pace * dt;
        ped.copGait = "walk";
        if (dist > radius) removeCop(cop);
        continue;
      }
      ped.dx = dx / dist;
      ped.dz = dz / dist;
      if (dist > COP_REACH) {
        const stepLen = Math.min(COP_SPEED * pace * dt, dist - COP_REACH * 0.8);
        ped.x += ped.dx * stepLen;
        ped.z += ped.dz * stepLen;
        ped.copGait = COP_CHASE_GAIT;
        continue;
      }
      ped.copGait = "idle";
      if (player.dead) continue;
      inReach = true;
      // Below BUST_HEALTH they stop hitting and hold the player for the bust.
      if (cop.cooldown === 0 && player.health >= BUST_HEALTH) {
        const punch = nextCopPunch(cop.lastPunch);
        const timing = punchTiming(punch);
        cop.lastPunch = punch;
        cop.punching = true;
        cop.punchAge = 0;
        cop.punchHit = timing.hit;
        cop.punchPose = timing.pose;
        cop.punchPending = true;
        cop.cooldown = COP_PUNCH_COOLDOWN;
        if (pedestrians.playPunch) pedestrians.playPunch(ped, punch);
      }
    }

    const bust = stepBust(bustTimer, inReach && !player.dead, player.health, dt);
    bustTimer = bust.timer;
    if (bust.busted) {
      const loss = applyBust(economy);
      wanted.level = 0;
      wanted.quiet = 0;
      clear();
      if (onBusted) onBusted(loss);
      return true;
    }
    return false;
  }

  // Cops getting out of a cop car (js/cop-cars.js), one per spot. Added on
  // top of the foot cop rules above, which then steer them like any other
  // cop. They add to the foot cops (cap is MAX_COPS_WITH_CARS while cars are
  // out) and are marked fromCar so they are not sent away as "extra" walkers.
  // Returns how many spawned.
  function spawnAt(spots) {
    let made = 0;
    const limit = cap();
    for (const spot of spots || []) {
      const alive = cops.filter((c) => !c.ped.dead).length;
      if (alive >= limit) break;
      const ped = spawnCopBody(pedestrians, spot.x, spot.z);
      if (!ped) continue;
      cops.push({ ped, cooldown: 0, leaving: false, lastPunch: "", fromCar: true });
      made += 1;
    }
    return made;
  }

  return {
    update,
    clear,
    spawnAt,
    cops: () => cops.map((c) => c.ped),
    inSight: () => copInSight(cops.map((c) => c.ped), player.x, player.z),
    get bustTimer() {
      return bustTimer;
    },
    snapshot() {
      return cops.map((c) => ({ leaving: !!c.leaving, fromCar: !!c.fromCar, dead: !!c.ped.dead }));
    },
  };
}
