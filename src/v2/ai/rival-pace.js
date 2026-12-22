function getRaceProgressMeters(car, trackLength) {
  if (car.lap === 0 && car.s > trackLength * 0.85) {
    return car.s - trackLength;
  }
  return Math.max(0, car.lap - 1) * trackLength + car.s;
}

function updatePlayerForm(race, measuringPace) {
  const p = race.player;
  const prevWall = race.lastPlayerWallHit ?? 0;
  const wallHitNow = p.wallHitTimer || 0;
  let err = race.playerErrorScore ?? 0;
  if (wallHitNow > prevWall + 0.14) {
    err = Math.min(1.0, err + 0.26);
  }
  race.lastPlayerWallHit = wallHitNow;

  if (p.surfaceType === "runoff") {
    err = Math.min(1.0, err + 0.009);
  } else if (wallHitNow <= 0) {
    // Smoothly forgive errors over ~4–5s of clean driving
    err *= 0.9965;
  }
  race.playerErrorScore = err;

  const offTrackDip = p.surfaceType === "runoff" ? -0.2 : wallHitNow > 0 ? -0.14 : 0;
  const rawPace = Math.min(1.12, Math.max(0.76, p.speed / 57 + offTrackDip));
  if (measuringPace)
    race.adaptivePlayerPace = (race.adaptivePlayerPace ?? 1.0) * 0.994 + rawPace * 0.006;
}

function findClosestChaser(race, playerProgress) {
  const trackLength = race.track.length;
  let closestChaserId = null;
  let closestChaserGap = -Infinity;
  for (const car of race.cars) {
    if (car.isPlayer || car.finished) continue;
    const gap = getRaceProgressMeters(car, trackLength) - playerProgress;
    if (gap < 0 && gap > closestChaserGap) {
      closestChaserGap = gap;
      closestChaserId = car.id;
    }
  }

  return closestChaserId;
}

function minimumPace(arcade, gap, errors, tier) {
  if (arcade && gap > 80) return 0.76;
  if (gap > 120 || errors > 0.2) return tier <= 1 ? 0.83 : 0.79;
  return 0.895;
}

export function updateRubberBanding(race, playerInput) {
  const p = race.player;
  if (race.cars.length < 2) return;
  const arcade = race.difficulty === "easy";
  const driving = (playerInput?.throttle ?? 0) > 0.25 && p.speed > 12;
  // A brief braking zone or impact should not instantly restore full rival pace.
  if (driving) race.lastDrivingTime = race.elapsedTime;
  const recovering = arcade && race.elapsedTime - (race.lastDrivingTime ?? -Infinity) < 2;
  const playerActive = (driving || recovering) && race.elapsedTime > 4 && !p.finished;
  const L = race.track.length;
  const pProg = getRaceProgressMeters(p, L);
  const totalRaceDist = Math.max(L, (race.totalLaps || 1) * L);
  const raceProgress = Math.min(1, Math.max(0, pProg / totalRaceDist));

  if (!playerActive) {
    for (const car of race.cars) {
      if (!car.isPlayer) car.aiPaceFactor = 1;
    }
    return;
  }
  const measuringPace = driving && !(playerInput?.brake > 0);
  updatePlayerForm(race, measuringPace);
  const errorScore = race.playerErrorScore ?? 0;
  const skillBias = ((race.adaptivePlayerPace ?? 1.0) - 1.0) * 0.55;

  // Late-race tension: ramps up through the final ~42% of the race so trailing rivals close the gap
  // and keep the player focused, while fading out near the player so clean defense always wins!
  const lateTension = raceProgress > 0.58 ? Math.min(1, (raceProgress - 0.58) / 0.34) : 0;
  const onFinalStretch = raceProgress > Math.max(0.82, 1 - 220 / totalRaceDist);
  const tensionFadeOut = onFinalStretch ? 0.55 : 1.0;

  const closestChaserId = findClosestChaser(race, pProg);
  let slotIdx = 0;
  for (const car of race.cars) {
    if (car.isPlayer) continue;
    if (car.finished) {
      car.aiPaceFactor = 1.0;
      continue;
    }
    const gapMeters = getRaceProgressMeters(car, L) - pProg;
    const tier = car.personality?.tier ?? 3;
    const easeScale = tier <= 1 ? 0.78 : tier === 2 ? 0.9 : 1.0;

    // Directional skillBias:
    // - Positive bias (harder AI) fades out if the rival is already ahead so bosses never run away unfairly.
    // - Negative bias (easier AI) fades out if the rival is already behind so chasers don't hit a speed cliff.
    const posBlend = Math.min(1, Math.max(0, (18 - gapMeters) / 48));
    const negBlend = Math.min(1, Math.max(0, (gapMeters + 25) / 60));
    const effectiveSkillBias = skillBias >= 0 ? skillBias * posBlend : skillBias * negBlend;
    let targetFactor = 1.0 + effectiveSkillBias;
    // Slight per-rival spread keeps duels staggered instead of forming one single-file train
    const slotSpread = ((slotIdx % 3) - 1) * 0.015;
    slotIdx += 1;

    // Error relief: when a player keeps hitting walls / going off-track, rivals ahead ease off fairly
    // so everyone gets an exciting fight (never parks them — just keeps recovery possible).
    if (errorScore > 0.06 && gapMeters > -10) {
      const aheadWeight = Math.min(1, Math.max(0.4, (gapMeters + 10) / 70));
      targetFactor -= errorScore * 0.1 * aheadWeight * easeScale;
    }

    if (gapMeters > 26) {
      // Ease leaders proportionally so struggling players can recover into the battle
      const t = Math.min(1, (gapMeters - 26) / 135);
      const deepLeadEase = gapMeters > 140 ? Math.min(0.065, ((gapMeters - 140) / 140) * 0.065) : 0;
      targetFactor -= (t * 0.115 + deepLeadEase) * easeScale;
    } else if (gapMeters < -16) {
      // Stronger progressive catch-up when the player pulls ahead (keeps pressure real & fair)
      const distBehind = -gapMeters - 16;
      const t = Math.min(1, distBehind / 135);
      const hunterBonus = car.id === closestChaserId ? 0.03 : 0;
      const deepGapBonus =
        distBehind > 115 ? Math.min(0.045, ((distBehind - 115) / 115) * 0.045) : 0;
      targetFactor += t * 0.13 + hunterBonus + deepGapBonus;

      // Late-race nervous tension surge: pulls chasers into the player's mirrors, then fades smoothly
      // between -52m and -16m so they challenge you hard without stealing a clean win at the line!
      if (lateTension > 0) {
        const proximityFade = Math.min(1, Math.max(0, (-gapMeters - 16) / 36));
        const lateHunter = car.id === closestChaserId ? 0.025 : 0;
        targetFactor += lateTension * proximityFade * tensionFadeOut * (0.075 + lateHunter);
      }
    }

    const minFloor = minimumPace(arcade, gapMeters, errorScore, tier);
    // Ease the back of the grid first. Preserve the front runners' advantage.
    if (arcade) {
      const lead = Math.min(1, Math.max(0, gapMeters / 100));
      targetFactor -= lead * (tier >= 4 ? 0.09 : 0.05);
    }
    const maxCap = arcade ? 1.045 : lateTension > 0.4 ? 1.24 : 1.2;
    targetFactor = Math.min(maxCap, Math.max(minFloor, targetFactor + slotSpread));
    const lerpRate = gapMeters < -45 ? 0.085 : gapMeters > 26 ? 0.075 : 0.055;
    car.aiPaceFactor =
      (car.aiPaceFactor ?? 1.0) + (targetFactor - (car.aiPaceFactor ?? 1.0)) * lerpRate;
  }
}
