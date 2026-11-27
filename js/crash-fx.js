// Punchy crash sparks, dark debris chips, and a short dust puff when a
// driven car slams into something hard. Color and speed values stay finite
// so UnrealBloomPass can pop the sparks without NaNs. Math stays free of a
// "three" import so unit tests can run in Node.

import { skipAmbientOcclusion } from "./ao-skip.js";
import { CRASH_MIN_SPEED } from "./car-damage.js";
import { ASPHALT_Y } from "./piece-surface.js";

export const CRASH_FLOOR = ASPHALT_Y + 0.08;
export const SPARK_GRAVITY = 420;
export const DEBRIS_GRAVITY = 520;
export const DUST_GRAVITY = 70;
export const SPARK_BOUNCE = 0.38;
export const DEBRIS_BOUNCE = 0.28;
export const SPARK_POOL = 96;
export const DEBRIS_POOL = 48;
export const DUST_POOL = 24;
export const SPARK_LIFE = 0.48;
export const DEBRIS_LIFE = 0.7;
export const DUST_LIFE = 0.38;

// Hot orange / yellow, kept in a tight finite range for bloom.
export const SPARK_COLORS = [
  [1.0, 0.86, 0.28],
  [1.0, 0.55, 0.08],
  [1.0, 0.95, 0.55],
];

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function finite(value, fallback = 0) {
  return Number.isFinite(value) ? value : fallback;
}

export function crashBurstStrength(lostSpeed) {
  const lost = finite(lostSpeed, 0);
  if (!(lost > CRASH_MIN_SPEED)) return 0;
  return clamp(0.7 + (lost - CRASH_MIN_SPEED) / 140, 0.35, 2.4);
}

function pickColor(list, random) {
  const row = list[Math.floor(random() * list.length) % list.length];
  return {
    r: clamp(finite(row[0], 1), 0, 2),
    g: clamp(finite(row[1], 0.6), 0, 2),
    b: clamp(finite(row[2], 0.1), 0, 2),
  };
}

function baseParticle(origin, life) {
  return {
    x: finite(origin.x, 0),
    y: finite(origin.y, 4),
    z: finite(origin.z, 0),
    vx: 0,
    vy: 0,
    vz: 0,
    life,
    maxLife: life,
    fadeStart: life * 0.55,
    alpha: 1,
    size: 1,
    length: 1,
    spin: 0,
    angle: 0,
    r: 1,
    g: 1,
    b: 1,
  };
}

export function spawnCrashBurst(origin = {}, random = Math.random) {
  const strength = origin.strength != null
    ? clamp(finite(origin.strength, 0), 0, 2.4)
    : crashBurstStrength(origin.lost);
  const sparks = [];
  const debris = [];
  const dust = [];
  if (!(strength > 0)) return { sparks, debris, dust, strength: 0 };

  const inwardX = finite(origin.vx, 0);
  const inwardZ = finite(origin.vz, 0);
  const incoming = Math.hypot(inwardX, inwardZ) || 1;
  const dirX = inwardX / incoming;
  const dirZ = inwardZ / incoming;
  const sideX = -dirZ;
  const sideZ = dirX;
  const originY = finite(origin.y, 4);
  const sparkCount = Math.round(14 * strength + 8);
  const debrisCount = Math.round(7 * strength + 4);
  const dustCount = Math.round(3 * strength + 3);

  for (let i = 0; i < sparkCount; i += 1) {
    const p = baseParticle(origin, SPARK_LIFE * (0.72 + random() * 0.4));
    const spray = (random() - 0.5) * 2.2;
    const outward = 90 + random() * 160 * strength;
    p.y = originY + random() * 1.6;
    p.vx = dirX * outward + sideX * spray * 70 + (random() - 0.5) * 40;
    p.vz = dirZ * outward + sideZ * spray * 70 + (random() - 0.5) * 40;
    p.vy = 70 + random() * 160 * strength;
    p.size = 2.8 + random() * 3.4;
    p.length = 6 + random() * 6 * strength;
    const color = pickColor(SPARK_COLORS, random);
    p.r = color.r;
    p.g = color.g;
    p.b = color.b;
    sparks.push(p);
  }

  for (let i = 0; i < debrisCount; i += 1) {
    const p = baseParticle(origin, DEBRIS_LIFE * (0.7 + random() * 0.45));
    const spray = (random() - 0.5) * 2.4;
    const throwSpeed = 40 + random() * 90 * strength;
    p.y = originY + random() * 0.8;
    p.vx = dirX * throwSpeed * 0.45 + sideX * spray * 55 + (random() - 0.5) * 30;
    p.vz = dirZ * throwSpeed * 0.45 + sideZ * spray * 55 + (random() - 0.5) * 30;
    p.vy = 40 + random() * 110;
    p.size = 0.7 + random() * 1.1;
    p.spin = (random() - 0.5) * 8;
    p.angle = random() * Math.PI * 2;
    p.r = 0.12 + random() * 0.08;
    p.g = 0.1 + random() * 0.05;
    p.b = 0.08 + random() * 0.04;
    debris.push(p);
  }

  for (let i = 0; i < dustCount; i += 1) {
    const p = baseParticle(origin, DUST_LIFE * (0.8 + random() * 0.35));
    const spray = (random() - 0.5) * 2;
    p.y = Math.max(CRASH_FLOOR + 0.4, originY * 0.35 + 1.2);
    p.vx = dirX * 18 + sideX * spray * 28 + (random() - 0.5) * 16;
    p.vz = dirZ * 18 + sideZ * spray * 28 + (random() - 0.5) * 16;
    p.vy = 8 + random() * 18;
    p.size = 6 + random() * 7 * strength;
    p.r = 0.42 + random() * 0.1;
    p.g = 0.38 + random() * 0.08;
    p.b = 0.32 + random() * 0.06;
    p.fadeStart = p.maxLife * 0.7;
    dust.push(p);
  }

  return { sparks, debris, dust, strength };
}

export function stepCrashParticle(particle, dt, kind = "spark") {
  if (!particle || !(particle.life > 0)) {
    if (particle) {
      particle.life = 0;
      particle.alpha = 0;
    }
    return particle;
  }
  const t = clamp(finite(dt, 0), 0, 0.05);
  const gravity = kind === "dust" ? DUST_GRAVITY : kind === "debris" ? DEBRIS_GRAVITY : SPARK_GRAVITY;
  particle.vy = finite(particle.vy) - gravity * t;
  particle.x = finite(particle.x) + finite(particle.vx) * t;
  particle.y = finite(particle.y) + finite(particle.vy) * t;
  particle.z = finite(particle.z) + finite(particle.vz) * t;
  particle.angle = finite(particle.angle) + finite(particle.spin) * t;
  if (particle.y < CRASH_FLOOR) {
    particle.y = CRASH_FLOOR;
    if (kind === "dust") {
      particle.vy = 0;
      particle.vx *= 0.82;
      particle.vz *= 0.82;
    } else {
      const bounce = kind === "debris" ? DEBRIS_BOUNCE : SPARK_BOUNCE;
      particle.vy = Math.abs(finite(particle.vy)) * bounce;
      particle.vx *= 0.62;
      particle.vz *= 0.62;
      if (particle.vy < 8) particle.vy = 0;
    }
  }
  particle.life = Math.max(0, finite(particle.life) - t);
  if (particle.life <= 0) {
    particle.life = 0;
    particle.alpha = 0;
    return particle;
  }
  const fadeStart = particle.fadeStart > 0 ? particle.fadeStart : particle.maxLife * 0.5;
  particle.alpha = clamp(particle.life / fadeStart, 0, 1);
  return particle;
}

function makePool(count, life) {
  return Array.from({ length: count }, () => {
    const p = baseParticle({ x: 0, y: 0, z: 0 }, life);
    p.life = 0;
    p.alpha = 0;
    return p;
  });
}

function takeDead(pool) {
  for (const slot of pool) if (!(slot.life > 0)) return slot;
  let oldest = pool[0];
  for (const slot of pool) if (slot.life < oldest.life) oldest = slot;
  return oldest;
}

function copyInto(slot, src) {
  slot.x = src.x;
  slot.y = src.y;
  slot.z = src.z;
  slot.vx = src.vx;
  slot.vy = src.vy;
  slot.vz = src.vz;
  slot.life = src.life;
  slot.maxLife = src.maxLife;
  slot.fadeStart = src.fadeStart;
  slot.alpha = src.alpha;
  slot.size = src.size;
  slot.length = src.length;
  slot.spin = src.spin;
  slot.angle = src.angle;
  slot.r = src.r;
  slot.g = src.g;
  slot.b = src.b;
}

export async function createCrashFx(scene) {
  const Three = await import("three");
  const sparks = makePool(SPARK_POOL, SPARK_LIFE);
  const debris = makePool(DEBRIS_POOL, DEBRIS_LIFE);
  const dust = makePool(DUST_POOL, DUST_LIFE);

  const sparkCanvas = document.createElement("canvas");
  sparkCanvas.width = 64;
  sparkCanvas.height = 64;
  const sparkCtx = sparkCanvas.getContext("2d");
  const sparkGrad = sparkCtx.createRadialGradient(32, 32, 0, 32, 32, 32);
  sparkGrad.addColorStop(0, "rgba(255, 250, 220, 1)");
  sparkGrad.addColorStop(0.18, "rgba(255, 200, 70, 0.95)");
  sparkGrad.addColorStop(0.45, "rgba(255, 110, 20, 0.55)");
  sparkGrad.addColorStop(1, "rgba(80, 10, 0, 0)");
  sparkCtx.fillStyle = sparkGrad;
  sparkCtx.fillRect(0, 0, 64, 64);
  const sparkMap = new Three.CanvasTexture(sparkCanvas);
  sparkMap.generateMipmaps = false;
  const sparkMat = new Three.SpriteMaterial({
    map: sparkMap,
    color: 0xffffff,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
    blending: Three.AdditiveBlending,
    fog: false,
    opacity: 1,
  });
  const sparkSprites = Array.from({ length: SPARK_POOL }, () => {
    const sprite = new Three.Sprite(sparkMat.clone());
    sprite.visible = false;
    sprite.renderOrder = 5;
    sprite.raycast = () => {};
    skipAmbientOcclusion(sprite);
    scene.add(sprite);
    return sprite;
  });

  const debrisGeo = new Three.PlaneGeometry(1, 1);
  debrisGeo.rotateX(-Math.PI / 2);
  const debrisMat = new Three.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    depthTest: true,
    toneMapped: true,
    fog: true,
    vertexColors: true,
  });
  const debrisMesh = new Three.InstancedMesh(debrisGeo, debrisMat, DEBRIS_POOL);
  debrisMesh.frustumCulled = false;
  debrisMesh.matrixAutoUpdate = false;
  debrisMesh.count = DEBRIS_POOL;
  debrisMesh.renderOrder = 3;
  skipAmbientOcclusion(debrisMesh);
  scene.add(debrisMesh);

  const dustCanvas = document.createElement("canvas");
  dustCanvas.width = 64;
  dustCanvas.height = 64;
  const ctx = dustCanvas.getContext("2d");
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, "rgba(120, 108, 90, 0.7)");
  gradient.addColorStop(0.5, "rgba(90, 80, 68, 0.28)");
  gradient.addColorStop(1, "rgba(70, 62, 52, 0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  const dustMap = new Three.CanvasTexture(dustCanvas);
  dustMap.generateMipmaps = false;
  const dustMat = new Three.SpriteMaterial({
    map: dustMap,
    color: 0xffffff,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    toneMapped: true,
    fog: true,
    opacity: 0.7,
  });
  const dustSprites = Array.from({ length: DUST_POOL }, () => {
    const sprite = new Three.Sprite(dustMat.clone());
    sprite.visible = false;
    sprite.scale.set(1, 1, 1);
    skipAmbientOcclusion(sprite);
    scene.add(sprite);
    return sprite;
  });

  const dummy = new Three.Object3D();
  const hidden = new Three.Matrix4().makeScale(0, 0, 0);
  const color = new Three.Color();

  function writeInstances(mesh, pool, kind) {
    for (let i = 0; i < pool.length; i += 1) {
      const p = pool[i];
      if (!(p.life > 0) || p.alpha <= 0) {
        mesh.setMatrixAt(i, hidden);
        color.setRGB(0, 0, 0);
        mesh.setColorAt(i, color);
        continue;
      }
      const heading = Math.atan2(finite(p.vx), finite(p.vz));
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, kind === "debris" ? p.angle : heading, 0);
      const width = kind === "spark" ? p.size * 0.55 : p.size;
      const length = kind === "spark" ? p.length * Math.max(0.45, p.alpha) : p.size;
      dummy.scale.set(width, 1, length);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      const fade = clamp(finite(p.alpha), 0, 1);
      color.setRGB(
        clamp(finite(p.r) * (kind === "spark" ? 1 : fade), 0, 2),
        clamp(finite(p.g) * (kind === "spark" ? 1 : fade), 0, 2),
        clamp(finite(p.b) * (kind === "spark" ? 1 : fade), 0, 2),
      );
      mesh.setColorAt(i, color);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  function writeSparks() {
    for (let i = 0; i < sparks.length; i += 1) {
      const p = sparks[i];
      const sprite = sparkSprites[i];
      if (!(p.life > 0) || p.alpha <= 0) {
        sprite.visible = false;
        continue;
      }
      sprite.visible = true;
      sprite.position.set(p.x, p.y, p.z);
      const fade = clamp(finite(p.alpha), 0, 1);
      const width = Math.max(1.4, p.size * (0.7 + fade));
      const length = Math.max(width, p.length * Math.max(0.5, fade));
      sprite.scale.set(width, length, 1);
      sprite.material.rotation = Math.atan2(finite(p.vx), finite(p.vz));
      sprite.material.opacity = fade;
      sprite.material.color.setRGB(
        clamp(finite(p.r), 0, 2),
        clamp(finite(p.g), 0, 2),
        clamp(finite(p.b), 0, 2),
      );
    }
  }

  function writeDust() {
    for (let i = 0; i < dust.length; i += 1) {
      const p = dust[i];
      const sprite = dustSprites[i];
      if (!(p.life > 0) || p.alpha <= 0) {
        sprite.visible = false;
        continue;
      }
      sprite.visible = true;
      sprite.position.set(p.x, p.y, p.z);
      const size = p.size * (0.7 + (1 - p.alpha) * 0.8);
      sprite.scale.set(size, size * 0.7, 1);
      sprite.material.opacity = 0.55 * p.alpha;
      sprite.material.color.setRGB(
        clamp(finite(p.r), 0, 2),
        clamp(finite(p.g), 0, 2),
        clamp(finite(p.b), 0, 2),
      );
    }
  }

  writeSparks();
  writeInstances(debrisMesh, debris, "debris");
  writeDust();

  return {
    burst(origin) {
      const pack = spawnCrashBurst(origin);
      for (const src of pack.sparks) copyInto(takeDead(sparks), src);
      for (const src of pack.debris) copyInto(takeDead(debris), src);
      for (const src of pack.dust) copyInto(takeDead(dust), src);
      return pack;
    },
    burstFromLost(origin) {
      const strength = crashBurstStrength(origin && origin.lost);
      if (!(strength > 0)) return { sparks: [], debris: [], dust: [], strength: 0 };
      return this.burst({ ...origin, strength });
    },
    update(dt) {
      for (const p of sparks) if (p.life > 0) stepCrashParticle(p, dt, "spark");
      for (const p of debris) if (p.life > 0) stepCrashParticle(p, dt, "debris");
      for (const p of dust) if (p.life > 0) stepCrashParticle(p, dt, "dust");
      writeSparks();
      writeInstances(debrisMesh, debris, "debris");
      writeDust();
    },
    get liveCount() {
      let count = 0;
      for (const p of sparks) if (p.life > 0) count += 1;
      for (const p of debris) if (p.life > 0) count += 1;
      for (const p of dust) if (p.life > 0) count += 1;
      return count;
    },
    get sparkCount() {
      let count = 0;
      for (const p of sparks) if (p.life > 0) count += 1;
      return count;
    },
  };
}
