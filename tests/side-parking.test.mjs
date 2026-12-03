// Parked cars sit in the yellow stall bays on road-side-3.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { TILE } from "../js/constants.js";
import { ROAD_ASPHALT_LOCAL, ROAD_Y, TIRE_ABOVE_ASPHALT } from "../js/piece-surface.js";
import { planCars } from "../js/routes.js";

const SIDE = "road-side-3.glb";
const STALL_X = [-0.625, -0.375, -0.125, 0.125, 0.375, 0.625];
const CURB_Z = -0.7;
const LANE_Z = -0.26;
const UNIT = 4 * TILE;

function load() {
  const map = JSON.parse(readFileSync(new URL("../data/island.json", import.meta.url), "utf8"));
  const pieces = JSON.parse(readFileSync(new URL("../island-map.json", import.meta.url), "utf8")).pieces;
  return { map, pieces };
}

test("the island has one road-side-3 piece", () => {
  const { pieces } = load();
  const sides = pieces.filter((piece) => piece.file === SIDE);
  assert.equal(sides.length, 1);
  const piece = sides[0];
  assert.equal(piece.kit, "roads");
  assert.equal(piece.x, 74);
  assert.equal(piece.z, 250);
  assert.equal(piece.turn, 0);
  assert.equal(piece.mirror, false);
  assert.equal(piece.scale, 1);
});

test("planCars parks one car in each yellow bay on road-side-3", () => {
  const { map, pieces } = load();
  const sides = pieces.filter((piece) => piece.file === SIDE);
  const plan = planCars(map, pieces);
  assert.equal(sides.length, 1);
  assert.equal(plan.parked.length, (STALL_X.length - 1) * sides.length);

  const piece = sides[0];
  const size = UNIT * (piece.scale || 1);
  const cx = (piece.x + 0.5) * TILE;
  const cz = (piece.z + 0.5) * TILE;
  const tireY = ROAD_Y + size * ROAD_ASPHALT_LOCAL + TIRE_ABOVE_ASPHALT;
  const expectedX = STALL_X.slice(0, -1).map((a, i) => cx + size * (a + STALL_X[i + 1]) / 2);

  const cars = [...plan.parked].sort((a, b) => a.x - b.x);
  assert.equal(cars.length, 5);
  for (let i = 0; i < cars.length; i += 1) {
    const car = cars[i];
    assert.ok(Math.abs(car.x - expectedX[i]) < 0.01, `bay ${i} x ${car.x}`);
    assert.ok(car.z > cz + size * CURB_Z - 0.01, `bay ${i} past curb`);
    assert.ok(car.z < cz + size * LANE_Z + 0.01, `bay ${i} short of the lane`);
    assert.ok(Math.abs(car.y - tireY) < 0.01, `bay ${i} y ${car.y}`);
    assert.ok(Math.abs(car.hx) < 0.01, `bay ${i} faces along the stall`);
    assert.ok(Math.abs(Math.abs(car.hz) - 1) < 0.01, `bay ${i} hz ${car.hz}`);
    assert.ok(car.bay, `bay ${i} keeps stall limits`);
    assert.ok(car.bay.maxW < 0.25 * size);
    assert.ok(car.bay.maxW > 40);
  }
  for (let i = 1; i < cars.length; i += 1) {
    assert.ok(cars[i].x - cars[i - 1].x > 40, `gap at ${i}`);
  }
});

test("a rotated road-side-3 still parks in the pocket, not the travel lane", () => {
  const map = {
    cols: 20,
    rows: 20,
    tile: TILE,
    spawn: { x: 1, z: 1 },
    ground: Array.from({ length: 20 }, () => "~".repeat(20)),
  };
  const piece = { kit: "roads", file: SIDE, x: 10, z: 10, turn: 1, scale: 1, mirror: false };
  const plan = planCars(map, [piece]);
  assert.equal(plan.parked.length, 5);
  const cx = (piece.x + 0.5) * TILE;
  const cz = (piece.z + 0.5) * TILE;
  // turn 1: local +X -> +Z, local +Z -> -X, so the pocket (local -Z) is -X.
  const cars = [...plan.parked].sort((a, b) => a.z - b.z);
  for (const car of cars) {
    assert.ok(car.x < cx, `pocket is in -X after turn 1, x=${car.x}`);
    assert.ok(car.x > cx + UNIT * CURB_Z - 1, `stays on the piece, x=${car.x}`);
    assert.ok(Math.abs(car.hz) < 0.01);
    assert.ok(Math.abs(Math.abs(car.hx) - 1) < 0.01);
  }
  for (let i = 1; i < cars.length; i += 1) {
    assert.ok(cars[i].z - cars[i - 1].z > 40, `rotated gap at ${i}`);
  }
});
