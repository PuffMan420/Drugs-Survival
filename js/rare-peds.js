// Rare pedestrians keep the file's own colors and parts, but they still
// go through the same matte pass as everyone else: no shine.
// The pimp is the first rare body; later rare files go in this set too.
// These numbers match CLOTH_METALNESS and CLOTH_ROUGHNESS in characters.js.
export const CROWD_MATTE_METALNESS = 0;
export const CROWD_MATTE_ROUGHNESS = 0.87;

export const RARE_PED_MODELS = new Set([
  "../06 Player Character/Modular/pimp_v4_smoothA2_UAL.glb",
]);

export function isRarePedModel(path) {
  return RARE_PED_MODELS.has(path);
}

// Flags used when a crowd file is prepared and tinted. Rare files skip the
// crowd look (recolor) and GoldChain/head/pants toggling. They still get
// the matte pass (metal 0, roughness 0.87). They stay unmerged so each
// part keeps its authored color on its own material.
export function pedModelTreatment(path) {
  if (isRarePedModel(path)) {
    return { rare: true, applyVariant: false, matte: true, merge: false, recolor: false };
  }
  return { rare: false, applyVariant: true, matte: true, merge: true, recolor: true };
}

// Color the crowd shader would show for a part. Slot numbers match
// mergeFigure / CLOTH_TINT: 0 shirt, 1 pants, 2 shoes, 3 skin, 4 hair,
// anything else keeps the file color. Rare treatment never replaces it.
export function displayedPedColor(authored, slot, look, treatment) {
  if (!treatment || !treatment.recolor) return authored;
  if (slot === 0) return look.shirt;
  if (slot === 1) return look.pants;
  if (slot === 2) return look.shoes;
  if (slot === 3) return look.skin;
  if (slot === 4) return look.hair;
  return authored;
}

// Shine after the matte pass. Rare and normal peds both flatten to the
// crowd cloth finish; only rare peds also keep authored colors.
export function mattePedFinish(authored, treatment) {
  if (treatment && treatment.matte) {
    return { metal: CROWD_MATTE_METALNESS, rough: CROWD_MATTE_ROUGHNESS };
  }
  return { metal: authored.metal, rough: authored.rough };
}
