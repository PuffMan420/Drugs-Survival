// The roadside lay-by must have two-way traffic lanes, linked to its bends.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { planBuiltLanes } from "../js/built-lanes.js";
import { TILE } from "../js/constants.js";

const SIDE = [
  "road-side-exit-2.glb",
  "road-side-3.glb",
  "road-side-entry-2.glb",
];

function center(piece) {
  return { x: (piece.x + 0.5) * TILE, z: (piece.z + 0.5) * TILE };
}

function mid(lane) {
  const a = lane[0];
  const b = lane[lane.length - 1];
  return { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
}

function lanesOn(plan, piece) {
  const c = center(piece);
  return plan.lanes
    .map((lane, i) => i)
    .filter((i) => {
      const m = mid(plan.lanes[i]);
      return Math.abs(m.x - c.x) < 2 * TILE && Math.abs(m.z - c.z) < 2 * TILE;
    });
}

function heading(lane) {
  const a = lane[0];
  const b = lane[lane.length - 1];
  return Math.atan2(b.z - a.z, b.x - a.x);
}

test("the island lay-by has two-way lanes and the bends are not dead ends", () => {
  const pieces = JSON.parse(readFileSync(new URL("../island-map.json", import.meta.url), "utf8")).pieces;
  const plan = planBuiltLanes(pieces);

  for (const file of SIDE) {
    const piece = pieces.find((item) => item.file === file);
    assert.ok(piece, file);
    const ids = lanesOn(plan, piece);
    assert.equal(ids.length, 2, file);
    const delta = Math.abs(heading(plan.lanes[ids[0]]) - heading(plan.lanes[ids[1]]));
    const turn = Math.min(delta, Math.PI * 2 - delta);
    assert.ok(turn > 2.5, `${file} should be two-way`);
    for (const i of ids) assert.notEqual(plan.next[i], -1, `${file} lane ${i}`);
  }

  const west = pieces.find((piece) => piece.file.startsWith("road-bend") && piece.x === 66 && piece.z === 250);
  const east = pieces.find((piece) => piece.file.startsWith("road-bend") && piece.x === 82 && piece.z === 250);
  for (const bend of [west, east]) {
    assert.ok(bend, "bend");
    const ids = lanesOn(plan, bend);
    assert.equal(ids.length, 2, `${bend.file} at ${bend.x},${bend.z}`);
    for (const i of ids) assert.notEqual(plan.next[i], -1, `${bend.file} lane ${i} is a dead end`);
  }
});
