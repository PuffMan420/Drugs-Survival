// Persistent dark rubber tire marks behind hard-braking or sliding cars.
// The visual pool is a ring buffer of XZ quads sitting just above the real
// asphalt top (not ROAD_Y — Kenney roads rise to ASPHALT_Y after scale).
// Math stays free of a "three" import so unit tests can run in Node.

import { skipAmbientOcclusion } from "./ao-skip.js";
import { ASPHALT_Y, TIRE_ABOVE_ASPHALT } from "./piece-surface.js";

export const SKID_CAPACITY = 560;
export const SKID_LIFT = 0.08;
export const SKID_Y = ASPHALT_Y + SKID_LIFT;
export const SKID_MIN_SPEED = 24;
export const SKID_BRAKE_SPEED = 28;
export const SKID_SLIP = 0.18;
export const SKID_MIN_STEP = 4;
export const SKID_MAX_STEP = 36;
// Twin rear tracks need to read clearly from the top-down camera.
export const SKID_WIDTH = 4;
export const SKID_OPACITY = 0.78;
export const SKID_FADE_START = 18;
export const SKID_FADE_SPAN = 8;
export const SKID_WRAP_FADE = 48;

export const BRAKE_FLARE = 6.2;
export const BRAKE_FLARE_MIN = 6;
export const BRAKE_FLARE_MAX = 12;

export const SMOKE_POOL = 64;
export const SMOKE_LIFE = 0.55;
export const SMOKE_RATE = 18;

export function brakeLightFlare(braking) {
  return braking ? BRAKE_FLARE : 1;
}

export function tailGlowScale(glowScale, flare = 1) {
  const base = Number.isFinite(glowScale) && glowScale > 0 ? glowScale : 0;
  const mul = Number.isFinite(flare) && flare > 0 ? flare : 1;
  if (mul <= 1) return base;
  return Math.min(Math.max(base * mul, BRAKE_FLARE_MIN), BRAKE_FLARE_MAX);
}

export function carWorldSpeed(car) {
  if (!car) return 0;
  const named = Number(car.speed);
  if (Number.isFinite(named) && named > 0) return named;
  return Math.hypot(Number(car.vx) || 0, Number(car.vz) || 0);
}

export function shouldSkid(car) {
  if (!car || car.wrecked) return false;
  const speed = carWorldSpeed(car);
  if (!(speed >= SKID_MIN_SPEED)) return false;
  const slip = Number(car.slip);
  const drift = Number(car.drift);
  const lateral = Number.isFinite(slip) ? slip : Number.isFinite(drift) ? drift : 0;
  if (car.emit || lateral >= SKID_SLIP) return true;
  return Boolean(car.braking) && speed >= SKID_BRAKE_SPEED;
}

export function rearWheelPositions(car) {
  const angle = Number(car.angle) || 0;
  const halfTrack = Math.min(12, (Number(car.w) || 32) * 0.22);
  const back = (Number(car.h) || 70) * 0.36;
  const cx = (Number(car.x) || 0) + Math.sin(angle) * back;
  const cz = (Number(car.z) || 0) + Math.cos(angle) * back;
  const rx = Math.cos(angle);
  const rz = -Math.sin(angle);
  return {
    left: { x: cx - rx * halfTrack, z: cz - rz * halfTrack },
    right: { x: cx + rx * halfTrack, z: cz + rz * halfTrack },
    width: SKID_WIDTH,
  };
}

export function skidSurfaceY(car, heightAt) {
  if (typeof heightAt === "function" && car) {
    const hit = heightAt(car.x, car.z, car.y);
    if (Number.isFinite(hit)) return hit - TIRE_ABOVE_ASPHALT + SKID_LIFT;
  }
  const bodyY = Number(car && car.y);
  if (Number.isFinite(bodyY) && bodyY > ASPHALT_Y - 0.5) {
    return bodyY - TIRE_ABOVE_ASPHALT + SKID_LIFT;
  }
  return SKID_Y;
}

export function connectWheel(prev, x, z) {
  if (!prev || !prev.valid) return { skip: true };
  const dx = x - prev.x;
  const dz = z - prev.z;
  const dist = Math.hypot(dx, dz);
  if (!(dist >= SKID_MIN_STEP)) return null;
  if (dist > SKID_MAX_STEP) return { skip: true };
  return {
    x: (x + prev.x) * 0.5,
    z: (z + prev.z) * 0.5,
    angle: Math.atan2(dx, dz),
    length: dist,
  };
}

export function spawnSkidSmoke(origin = {}, random = Math.random) {
  const life = SMOKE_LIFE * (0.72 + random() * 0.4);
  return {
    x: (Number(origin.x) || 0) + (random() - 0.5) * 1.4,
    y: (Number.isFinite(origin.y) ? origin.y : SKID_Y) + 1.1 + random() * 0.6,
    z: (Number(origin.z) || 0) + (random() - 0.5) * 1.4,
    vx: (random() - 0.5) * 10,
    vy: 7 + random() * 9,
    vz: (random() - 0.5) * 10,
    life,
    maxLife: life,
    fadeStart: life * 0.7,
    alpha: 0.72,
    size: 5.2 + random() * 3.2,
    r: 0.78 + random() * 0.08,
    g: 0.78 + random() * 0.08,
    b: 0.8 + random() * 0.06,
  };
}

export function stepSkidSmoke(puff, dt) {
  if (!puff || !(puff.life > 0)) {
    if (puff) {
      puff.life = 0;
      puff.alpha = 0;
    }
    return puff;
  }
  const t = Math.min(0.05, Math.max(0, Number(dt) || 0));
  puff.vy += 5 * t;
  puff.x += puff.vx * t;
  puff.y += puff.vy * t;
  puff.z += puff.vz * t;
  puff.vx *= 0.98;
  puff.vz *= 0.98;
  puff.size += 8 * t;
  puff.life = Math.max(0, puff.life - t);
  if (puff.life <= 0) {
    puff.life = 0;
    puff.alpha = 0;
    return puff;
  }
  const fadeStart = puff.fadeStart > 0 ? puff.fadeStart : puff.maxLife * 0.7;
  puff.alpha = Math.min(1, puff.life / fadeStart) * 0.72;
  return puff;
}

function ageFade(age) {
  if (!(age > SKID_FADE_START)) return 1;
  return Math.max(0, 1 - (age - SKID_FADE_START) / SKID_FADE_SPAN);
}

export class SkidRing {
  constructor(capacity = SKID_CAPACITY) {
    const count = Math.max(8, capacity | 0);
    this.capacity = count;
    this.cursor = 0;
    this.size = 0;
    this.segments = Array.from({ length: count }, () => ({
      x: 0,
      y: SKID_Y,
      z: 0,
      angle: 0,
      length: 0,
      width: SKID_WIDTH,
      age: 0,
      alpha: 0,
      alive: false,
    }));
  }

  stamp(pose) {
    const seg = this.segments[this.cursor];
    const index = this.cursor;
    seg.x = pose.x;
    seg.y = Number.isFinite(pose.y) ? pose.y : SKID_Y;
    seg.z = pose.z;
    seg.angle = pose.angle;
    seg.length = Math.max(pose.length, SKID_MIN_STEP * 0.6);
    seg.width = pose.width || SKID_WIDTH;
    seg.age = 0;
    seg.alpha = 1;
    seg.alive = true;
    this.cursor = (this.cursor + 1) % this.capacity;
    if (this.size < this.capacity) this.size += 1;
    return index;
  }

  wrapFade(index) {
    if (this.size < this.capacity) return 1;
    const ageSlots = (this.cursor - 1 - index + this.capacity) % this.capacity;
    const fromEnd = this.capacity - 1 - ageSlots;
    if (fromEnd < SKID_WRAP_FADE) return Math.max(0, fromEnd / SKID_WRAP_FADE);
    return 1;
  }

  alphaOf(index) {
    const seg = this.segments[index];
    if (!seg || !seg.alive) return 0;
    return ageFade(seg.age) * this.wrapFade(index);
  }

  step(dt) {
    const t = Math.max(0, Number(dt) || 0);
    for (let i = 0; i < this.capacity; i += 1) {
      const seg = this.segments[i];
      if (!seg.alive) continue;
      seg.age += t;
      seg.alpha = this.alphaOf(i);
      if (seg.alpha <= 0) {
        seg.alive = false;
        seg.alpha = 0;
      }
    }
  }

  get liveCount() {
    let count = 0;
    for (const seg of this.segments) if (seg.alive && seg.alpha > 0) count += 1;
    return count;
  }
}

function takeDead(pool) {
  for (const slot of pool) if (!(slot.life > 0)) return slot;
  let oldest = pool[0];
  for (const slot of pool) if (slot.life < oldest.life) oldest = slot;
  return oldest;
}

function copySmoke(slot, src) {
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
  slot.r = src.r;
  slot.g = src.g;
  slot.b = src.b;
}

export async function createSkidMarks(scene) {
  const Three = await import("three");
  const ring = new SkidRing(SKID_CAPACITY);
  const trails = new Map();
  const smoke = Array.from({ length: SMOKE_POOL }, () => {
    const p = spawnSkidSmoke({ x: 0, y: 0, z: 0 }, () => 0);
    p.life = 0;
    p.alpha = 0;
    return p;
  });

  const geometry = new Three.PlaneGeometry(1, 1);
  geometry.rotateX(-Math.PI / 2);
  const fade = new Float32Array(SKID_CAPACITY);
  geometry.setAttribute("aFade", new Three.InstancedBufferAttribute(fade, 1));
  const material = new Three.MeshBasicMaterial({
    color: 0x1c1814,
    transparent: true,
    opacity: SKID_OPACITY,
    depthWrite: false,
    depthTest: true,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
    toneMapped: true,
    fog: true,
  });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nattribute float aFade;\nvarying float vFade;",
      )
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvFade = aFade;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying float vFade;",
      )
      .replace(
        "#include <opaque_fragment>",
        "#include <opaque_fragment>\ngl_FragColor.a *= vFade;",
      );
  };
  const mesh = new Three.InstancedMesh(geometry, material, SKID_CAPACITY);
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  mesh.count = SKID_CAPACITY;
  mesh.renderOrder = 2;
  skipAmbientOcclusion(mesh);
  scene.add(mesh);

  const smokeCanvas = document.createElement("canvas");
  smokeCanvas.width = 64;
  smokeCanvas.height = 64;
  const ctx = smokeCanvas.getContext("2d");
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(210, 210, 214, 0.7)");
  grad.addColorStop(0.45, "rgba(180, 180, 186, 0.28)");
  grad.addColorStop(1, "rgba(160, 160, 166, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const smokeMap = new Three.CanvasTexture(smokeCanvas);
  smokeMap.generateMipmaps = false;
  const smokeMat = new Three.SpriteMaterial({
    map: smokeMap,
    color: 0xffffff,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    toneMapped: true,
    fog: true,
    opacity: 0.5,
  });
  const smokeSprites = Array.from({ length: SMOKE_POOL }, () => {
    const sprite = new Three.Sprite(smokeMat.clone());
    sprite.visible = false;
    sprite.renderOrder = 3;
    sprite.raycast = () => {};
    skipAmbientOcclusion(sprite);
    scene.add(sprite);
    return sprite;
  });

  const dummy = new Three.Object3D();
  const hidden = new Three.Matrix4().makeScale(0, 0, 0);

  function syncMesh() {
    const attr = geometry.getAttribute("aFade");
    for (let i = 0; i < SKID_CAPACITY; i += 1) {
      const seg = ring.segments[i];
      const alpha = ring.alphaOf(i);
      fade[i] = alpha;
      if (!seg.alive || alpha <= 0) {
        mesh.setMatrixAt(i, hidden);
        continue;
      }
      dummy.position.set(seg.x, Number.isFinite(seg.y) ? seg.y : SKID_Y, seg.z);
      dummy.rotation.set(0, seg.angle, 0);
      dummy.scale.set(seg.width, 1, Math.max(seg.length, 2.4));
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    attr.needsUpdate = true;
  }

  function writeSmoke() {
    for (let i = 0; i < smoke.length; i += 1) {
      const p = smoke[i];
      const sprite = smokeSprites[i];
      if (!(p.life > 0) || p.alpha <= 0) {
        sprite.visible = false;
        continue;
      }
      sprite.visible = true;
      sprite.position.set(p.x, p.y, p.z);
      sprite.scale.set(p.size, p.size * 0.75, 1);
      sprite.material.opacity = p.alpha;
      sprite.material.color.setRGB(p.r, p.g, p.b);
    }
  }

  function puffAt(x, y, z) {
    copySmoke(takeDead(smoke), spawnSkidSmoke({ x, y, z }));
  }

  function remember(trail, side, x, z, y, active, dt) {
    const prev = trail[side];
    if (!active) {
      prev.valid = false;
      return;
    }
    const link = connectWheel(prev, x, z);
    prev.x = x;
    prev.z = z;
    prev.valid = true;
    if (link && !link.skip) {
      ring.stamp({
        x: link.x,
        y,
        z: link.z,
        angle: link.angle,
        length: link.length,
        width: trail.width,
      });
    }
    trail.smokeAcc += dt * SMOKE_RATE;
    while (trail.smokeAcc >= 1) {
      trail.smokeAcc -= 1;
      puffAt(x, y, z);
    }
  }

  function stampCar(id, car, dt, heightAt) {
    const wheels = rearWheelPositions(car);
    const y = skidSurfaceY(car, heightAt);
    let trail = trails.get(id);
    if (!trail) {
      trail = {
        left: { x: 0, z: 0, valid: false },
        right: { x: 0, z: 0, valid: false },
        width: SKID_WIDTH,
        smokeAcc: 0,
        seen: 0,
      };
      trails.set(id, trail);
    }
    trail.width = SKID_WIDTH;
    trail.seen = 1;
    const active = shouldSkid(car);
    remember(trail, "left", wheels.left.x, wheels.left.z, y, active, dt);
    remember(trail, "right", wheels.right.x, wheels.right.z, y, active, dt);
  }

  syncMesh();
  writeSmoke();

  return {
    ring,
    mesh,
    update(dt, sample) {
      ring.step(dt);
      for (const p of smoke) if (p.life > 0) stepSkidSmoke(p, dt);
      for (const trail of trails.values()) trail.seen = 0;
      const heightAt = sample && sample.surfaceY;
      const player = sample && sample.player;
      if (player) stampCar("player", player, dt, heightAt);
      const traffic = (sample && sample.traffic) || [];
      for (const car of traffic) {
        if (!car || car.held || car.wrecked) continue;
        const id = car.id != null ? `t:${car.id}` : `p:${car.x | 0},${car.z | 0}`;
        stampCar(id, car, dt, heightAt);
      }
      for (const [id, trail] of trails) {
        if (!trail.seen) trails.delete(id);
      }
      syncMesh();
      writeSmoke();
    },
    get liveCount() {
      return ring.liveCount;
    },
    get smokeCount() {
      let count = 0;
      for (const p of smoke) if (p.life > 0) count += 1;
      return count;
    },
  };
}
