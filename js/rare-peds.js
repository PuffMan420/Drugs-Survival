// Rare pedestrians keep the file's own materials, colors and parts.
// Normal crowd files still get looks, part toggling and matte cloth.
// The pimp is the first rare body; later rare files go in this set too.

export const RARE_PED_MODELS = new Set([
  "../06 Player Character/Modular/pimp_v4_smoothA2_UAL.glb",
]);

export function isRarePedModel(path) {
  return RARE_PED_MODELS.has(path);
}

// Flags used when a crowd file is prepared and tinted. Rare files skip the
// crowd look (recolor), GoldChain/head/pants toggling, matte flattening,
// and the one-mesh merge so gold can keep its authored metal and roughness.
export function pedModelTreatment(path) {
  if (isRarePedModel(path)) {
    return { rare: true, applyVariant: false, matte: false, merge: false, recolor: false };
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
