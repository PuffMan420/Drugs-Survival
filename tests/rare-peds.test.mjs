import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import {
  characterVariantCount,
  characterVariantOptionsFromNames,
} from "../js/character-variants.js";
import {
  RARE_PED_MODELS,
  displayedPedColor,
  isRarePedModel,
  pedModelTreatment,
} from "../js/rare-peds.js";

function exportedArray(src, name) {
  const start = src.indexOf("export const " + name + " = [");
  if (start < 0) throw new Error("missing " + name);
  const open = src.indexOf("[", start);
  const close = src.indexOf("];", open);
  const body = src.slice(open, close + 1);
  return [...body.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
}

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CHAR_SRC = readFileSync(join(ROOT, "js/characters.js"), "utf8");
const PED_MODELS = exportedArray(CHAR_SRC, "PED_MODELS");
const PIMP = "../06 Player Character/Modular/pimp_v4_smoothA2_UAL.glb";
const CASUAL = "../06 Player Character/Modular/men_Casual_Hoodie_UAL.glb";

function repoPath(rel) {
  return join(ROOT, rel.replace(/^\.\.\//, ""));
}

function glbJson(absPath) {
  const buf = readFileSync(absPath);
  const length = buf.readUInt32LE(8);
  let offset = 12;
  while (offset < length) {
    const chunkLen = buf.readUInt32LE(offset);
    const chunkType = buf.toString("ascii", offset + 4, offset + 8);
    const data = buf.subarray(offset + 8, offset + 8 + chunkLen);
    if (chunkType === "JSON") return JSON.parse(data.toString("utf8"));
    offset += 8 + chunkLen;
  }
  throw new Error(`no JSON chunk in ${absPath}`);
}

function glbPartNames(rel) {
  const json = glbJson(repoPath(rel));
  return (json.nodes || []).map((node) => node.name).filter(Boolean);
}

function glbMaterial(rel, name) {
  const json = glbJson(repoPath(rel));
  const mat = (json.materials || []).find((item) => item.name === name);
  if (!mat) throw new Error(`missing material ${name} in ${rel}`);
  const pbr = mat.pbrMetallicRoughness || {};
  return {
    metal: pbr.metallicFactor ?? 1,
    rough: pbr.roughnessFactor ?? 1,
    color: pbr.baseColorFactor || [1, 1, 1, 1],
  };
}

function crowdKindCount(paths) {
  let total = 0;
  let rare = 0;
  for (const path of paths) {
    const treatment = pedModelTreatment(path);
    if (!treatment.applyVariant) {
      total += 1;
      if (treatment.rare) rare += 1;
      continue;
    }
    const options = characterVariantOptionsFromNames(glbPartNames(path));
    total += characterVariantCount(options);
  }
  return { total, rare };
}

test("the pimp is the only rare pedestrian, and that file is in the crowd list", () => {
  assert.ok(PED_MODELS.includes(PIMP));
  assert.ok(existsSync(repoPath(PIMP)));
  assert.deepEqual([...RARE_PED_MODELS], [PIMP]);
  for (const path of PED_MODELS) {
    assert.equal(isRarePedModel(path), path === PIMP, path);
  }
});

test("rare peds skip recolor, part toggling, matte flattening and merge; normal peds do not", () => {
  assert.deepEqual(pedModelTreatment(PIMP), {
    rare: true,
    applyVariant: false,
    matte: false,
    merge: false,
    recolor: false,
  });
  assert.deepEqual(pedModelTreatment(CASUAL), {
    rare: false,
    applyVariant: true,
    matte: true,
    merge: true,
    recolor: true,
  });
});

test("rare peds keep their original material colors and normal peds still get recolored", () => {
  const look = {
    shirt: "#ff0000",
    pants: "#00ff00",
    shoes: "#0000ff",
    hair: "#ffff00",
    skin: "#ffcc99",
  };
  const purple = "#33205a";
  const gold = "#c89620";
  const pimp = pedModelTreatment(PIMP);
  const casual = pedModelTreatment(CASUAL);
  // Suit body is shirt slot 0, legs are pants slot 1, gold is a keep slot.
  assert.equal(displayedPedColor(purple, 0, look, pimp), purple);
  assert.equal(displayedPedColor(purple, 1, look, pimp), purple);
  assert.equal(displayedPedColor(gold, 9, look, pimp), gold);
  assert.equal(displayedPedColor("#224466", 0, look, casual), look.shirt);
  assert.equal(displayedPedColor("#224466", 1, look, casual), look.pants);
  assert.equal(displayedPedColor("#224466", 3, look, casual), look.skin);
  assert.equal(displayedPedColor(gold, 9, look, casual), gold);

  const cloth = glbMaterial(PIMP, "Pimp_Purple");
  const chain = glbMaterial(PIMP, "GoldChainMat");
  assert.equal(cloth.metal, 0);
  assert.ok(Math.abs(cloth.rough - 0.87) < 0.001);
  assert.equal(chain.metal, 0);
  assert.ok(Math.abs(chain.rough - 0.6) < 0.001);
  // Authored gold is not the crowd matte roughness 0.87.
  assert.ok(Math.abs(chain.rough - 0.87) > 0.2);
  const names = glbPartNames(PIMP);
  assert.ok(names.includes("GoldChain"));
  assert.ok(names.includes("Farmer_Hat"));
  assert.ok(names.includes("Suit_Body"));
  // GoldChain would mark the file as a variant source, but rare treatment
  // leaves parts alone, so this file still counts as one spawn slot.
  const options = characterVariantOptionsFromNames(names);
  assert.equal(options.hasChain, true);
  assert.equal(options.hasVariants, true);
  assert.equal(characterVariantCount(options), 1);
});

test("the pimp stays one rare slot in the crowd share", () => {
  const { total, rare } = crowdKindCount(PED_MODELS);
  assert.equal(rare, 1);
  assert.ok(total > 1);
  assert.equal(total, 55);
});
