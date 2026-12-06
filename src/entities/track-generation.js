import {
  CHICANE_CHANCE,
  CHICANE_ENTRY_EXIT_PORTION,
  CHICANE_LENGTH,
  CHICANE_MIN_STRENGTH,
  CHICANE_STRENGTH_VARIATION,
  CURVE_ENTRY_EXIT_PORTION,
  CURVE_LENGTH_VARIATION,
  CURVE_MIN_LENGTH,
  CURVE_MIN_STRENGTH,
  CURVE_STRENGTH_VARIATION,
  DIRECTION_FLIP_CHANCE,
  HAIRPIN_CHANCE,
  HAIRPIN_MIN_LENGTH,
  HAIRPIN_LENGTH_VARIATION,
  HAIRPIN_MIN_STRENGTH,
  HAIRPIN_STRENGTH_VARIATION,
  STRAIGHT_LENGTH_VARIATION,
  STRAIGHT_MIN_LENGTH,
  TIGHT_CURVE_THRESHOLD,
  TRACK_TYPES,
} from "../constants/index.js";

function generateTrackSegments(count, random) {
  const segments = [];
  let distance = 0;
  let turnBalance = 0;

  for (let index = 1; index <= count; index += 1) {
    const type = index % 2 ? TRACK_TYPES.STRAIGHT : TRACK_TYPES.CURVE;
    const isChicane = random() < CHICANE_CHANCE;
    const length = getSegmentLength(type, isChicane, random);
    const curveStrength = getCurveStrength(type, isChicane, turnBalance, random);
    if (type === TRACK_TYPES.CURVE) turnBalance += curveStrength;

    const isHairpin =
      !isChicane &&
      type === TRACK_TYPES.CURVE &&
      Math.abs(curveStrength) >= HAIRPIN_MIN_STRENGTH;
    const finalLength = isHairpin
      ? HAIRPIN_MIN_LENGTH + random() * HAIRPIN_LENGTH_VARIATION
      : length;
    const startZ = distance;
    const endZ = startZ + finalLength;
    const entryPortion = isChicane
      ? CHICANE_ENTRY_EXIT_PORTION
      : CURVE_ENTRY_EXIT_PORTION;
    const isCurve = type === TRACK_TYPES.CURVE;
    const entryBoundary = isCurve ? startZ + finalLength * entryPortion : startZ;
    const exitBoundary = isCurve ? endZ - finalLength * entryPortion : endZ;
    const classification = classifySegment(type, isChicane, isHairpin, curveStrength);

    segments.push({
      index,
      type,
      length: finalLength,
      startZ,
      endZ,
      curveStrength,
      isChicane,
      isHairpin,
      direction: Math.sign(curveStrength) > 0
        ? "right"
        : Math.sign(curveStrength) < 0
          ? "left"
          : "none",
      classification,
      entryBoundary,
      exitBoundary,
      apexZ: (entryBoundary + exitBoundary) / 2,
    });
    distance = endZ;
  }

  return { segments, distance };
}

function getSegmentLength(type, isChicane, random) {
  if (isChicane) return CHICANE_LENGTH;
  if (type === TRACK_TYPES.STRAIGHT) {
    return STRAIGHT_MIN_LENGTH + random() * STRAIGHT_LENGTH_VARIATION;
  }
  return CURVE_MIN_LENGTH + random() * CURVE_LENGTH_VARIATION;
}

function getCurveStrength(type, isChicane, turnBalance, random) {
  if (type !== TRACK_TYPES.CURVE) return 0;
  let direction = turnBalance > 0 ? -1 : 1;
  if (random() < DIRECTION_FLIP_CHANCE) direction *= -1;

  const isHairpin = !isChicane && random() < HAIRPIN_CHANCE;
  if (isHairpin) {
    return (HAIRPIN_MIN_STRENGTH + random() * HAIRPIN_STRENGTH_VARIATION) * direction;
  }
  if (isChicane) {
    return (CHICANE_MIN_STRENGTH + random() * CHICANE_STRENGTH_VARIATION) * direction;
  }
  return (CURVE_MIN_STRENGTH + random() * CURVE_STRENGTH_VARIATION) * direction;
}

function classifySegment(type, isChicane, isHairpin, curveStrength) {
  if (type !== TRACK_TYPES.CURVE) return "straight";
  if (isHairpin) return "hairpin";
  if (isChicane) return "chicane";
  return Math.abs(curveStrength) >= TIGHT_CURVE_THRESHOLD
    ? "tight-curve"
    : "fast-curve";
}

export { generateTrackSegments };
