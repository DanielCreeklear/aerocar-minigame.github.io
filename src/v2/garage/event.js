import { TEAMS } from "../config/palette.js";
import { createTrack, TRACK_CATALOG } from "../tracks/index.js";

export const PILOTS = [
  {
    id: "maia",
    name: "Luiza Maia",
    skill: "Curvas técnicas",
    pace: [0.17, -0.45, 0.05],
    wear: 0.93,
  },
  {
    id: "vilar",
    name: "Rui Vilar",
    skill: "Velocidade de reta",
    pace: [-0.43, 0.19, 0.01],
    wear: 1.07,
  },
  {
    id: "reis",
    name: "Bia Reis",
    skill: "Preserva os pneus",
    pace: [0.1, -0.11, 0.11],
    wear: 0.57,
  },
  {
    id: "prado",
    name: "Caio Prado",
    skill: "Boa largada",
    pace: [-0.13, -0.06, 0.08],
    wear: 1.1,
    start: -0.25,
  },
  {
    id: "luz",
    name: "Rosa Luz",
    skill: "Forte no setor final",
    pace: [0.12, 0.15, -0.48],
    wear: 0.97,
  },
  {
    id: "mota",
    name: "Ícaro Mota",
    skill: "Ritmo constante",
    pace: [-0.09, -0.08, -0.09],
    wear: 0.84,
  },
];

export const PAINTS = [
  { id: "team", name: "Pintura original" },
  { id: "cobalt", name: "Cobalto", color: "#254da4" },
  { id: "cream", name: "Marfim", color: "#ded4b8" },
  { id: "copper", name: "Cobre", color: "#ac4d32" },
  { id: "petrol", name: "Verde petróleo", color: "#15756c" },
  { id: "graphite", name: "Grafite", color: "#42454d" },
];

export const PAINT_PATTERNS = [
  { id: "factory", name: "De fábrica" },
  { id: "stripe", name: "Faixa central" },
  { id: "split", name: "Dois tons" },
];

const COLOR = /^#[0-9a-f]{6}$/i;

export const STRATEGIES = [
  {
    id: "attack",
    name: "Atacar cedo",
    tip: "Use o ERS na primeira volta para sair do tráfego. Os pneus sofrem mais.",
  },
  {
    id: "balanced",
    name: "Equilibrar",
    tip: "Distribua o ERS pelas duas voltas para manter o ritmo.",
  },
  {
    id: "save",
    name: "Poupar ERS",
    tip: "Poupe pneus e concentre o ERS na segunda volta.",
  },
];

const DEFAULT_DRIVERS = [
  { pilot: "maia", strategy: "balanced" },
  { pilot: "vilar", strategy: "save" },
];

export const TRACK_ID = "aurora-prototype";
const SECTOR_COUNT = 6;
const BASE_TIMES = [9.35, 11.6, 10.15];
const BOOST = {
  attack: [0.64, 0.58, 0.44, 0.12, 0.12, 0.1],
  balanced: [0.35, 0.38, 0.38, 0.35, 0.36, 0.38],
  save: [0.12, 0.09, 0.09, 0.55, 0.52, 0.63],
};
const TIRE_LOAD = {
  attack: [1.65, 1.5, 1.4, 0.9, 0.9, 1],
  balanced: [1.15, 1.15, 1.15, 1.15, 1.15, 1.15],
  save: [0.65, 0.7, 0.7, 1.45, 1.45, 1.5],
};

export function normalizeGarage(value) {
  const team = TEAMS.find(({ id }) => id === value?.team)?.id ?? TEAMS[0].id;
  const paint = PAINTS.find(({ id }) => id === value?.paint)?.id ?? PAINTS[0].id;
  const drivers = [];
  for (const [index, fallback] of DEFAULT_DRIVERS.entries()) {
    const slot = value?.drivers?.[index];
    let pilot = PILOTS.find(({ id }) => id === slot?.pilot)?.id ?? fallback.pilot;
    if (drivers.some((entry) => entry.pilot === pilot)) {
      pilot = PILOTS.find(({ id }) => !drivers.some((entry) => entry.pilot === id)).id;
    }
    const strategy = STRATEGIES.find(({ id }) => id === slot?.strategy)?.id ?? fallback.strategy;
    drivers.push({ pilot, strategy });
  }
  const track = TRACK_CATALOG.find(({ id }) => id === value?.track)?.id ?? TRACK_ID;
  const pattern = PAINT_PATTERNS.find(({ id }) => id === value?.pattern)?.id ?? "factory";
  const bodyColor =
    typeof value?.bodyColor === "string" && COLOR.test(value.bodyColor)
      ? value.bodyColor.toLowerCase()
      : null;
  const trimColor =
    typeof value?.trimColor === "string" && COLOR.test(value.trimColor)
      ? value.trimColor.toLowerCase()
      : null;
  const pilotSeat = value?.pilotSeat === 2 || value?.pilotSeat === "2" ? 2 : 1;
  return { team, paint, bodyColor, trimColor, pattern, track, pilotSeat, drivers };
}

export function readSharedGarage(params) {
  if (!params.has("team")) return null;
  return normalizeGarage({
    team: params.get("team"),
    paint: params.get("paint"),
    bodyColor: params.get("body"),
    trimColor: params.get("trim"),
    pattern: params.get("pattern"),
    track: params.get("track"),
    pilotSeat: params.get("seat"),
    drivers: [1, 2].map((n) => ({
      pilot: params.get(`p${n}`),
      strategy: params.get(`s${n}`),
    })),
  });
}

export function garageShareUrl(href, garage) {
  const url = new URL(href);
  url.search = "";
  url.hash = "";
  url.searchParams.set("team", garage.team);
  url.searchParams.set("paint", garage.paint);
  url.searchParams.set("track", garage.track);
  if (garage.bodyColor) url.searchParams.set("body", garage.bodyColor);
  if (garage.trimColor) url.searchParams.set("trim", garage.trimColor);
  if (garage.pattern !== "factory") url.searchParams.set("pattern", garage.pattern);
  if (garage.pilotSeat === 2) url.searchParams.set("seat", "2");
  garage.drivers.forEach(({ pilot, strategy }, index) => {
    url.searchParams.set(`p${index + 1}`, pilot);
    url.searchParams.set(`s${index + 1}`, strategy);
  });
  return url.href;
}

export function garageRaceUrl(href, garage) {
  const url = new URL(garageShareUrl(new URL("../race/", href), garage));
  url.searchParams.set("garage", "1");
  return url.href;
}

export function garagePaint(garage) {
  const primary = garage.bodyColor ?? PAINTS.find(({ id }) => id === garage.paint)?.color;
  return {
    teamId: garage.team,
    primary: primary ? Number.parseInt(primary.slice(1), 16) : null,
    secondary: garage.trimColor ? Number.parseInt(garage.trimColor.slice(1), 16) : null,
    pattern: garage.pattern,
  };
}

export function garageSectorBounds(track) {
  return [
    0,
    track.samples.find(({ sector }) => sector === 2).s / track.length,
    track.samples.find(({ sector }) => sector === 3).s / track.length,
    1,
  ];
}

export function simulateGarageEvent(value, circuit) {
  const garage = normalizeGarage(value);
  const team = TEAMS.find(({ id }) => id === garage.team);
  const track = circuit ?? createTrack(garage.track);
  const bounds = garageSectorBounds(track);
  const baseTimes = BASE_TIMES.map((base, index) =>
    track.id === TRACK_ID ? base : ((bounds[index + 1] - bounds[index]) * track.length) / 65,
  );
  const profileBias =
    track.profile === "Curvas técnicas"
      ? [0.85, 1.24, 1]
      : track.profile === "Alta velocidade"
        ? [1.25, 0.86, 1]
        : [1, 1, 1];
  const chosen = garage.drivers.map(({ pilot, strategy }, index) => ({
    ...PILOTS.find(({ id }) => id === pilot),
    team,
    strategy,
    grid: index + 1,
    own: true,
  }));
  const opponents = TEAMS.filter(({ id }) => id !== team.id)
    .sort((a, b) => a.personality.tier - b.personality.tier)
    .slice(0, 4)
    .map((entry, index) => ({
      id: entry.id,
      team: entry,
      name: entry.name,
      strategy: ["balanced", "attack", "save", "balanced"][index],
      pace: [0.03, -0.08, 0.12],
      wear: 0.98,
      grid: [0, 3, 4, 5][index],
      adjustment: (entry.personality.tier - 2) * 0.065,
    }));

  const field = [...chosen, ...opponents].map((entrant) => ({
    ...entrant,
    splits: [0],
    tireLoad: 0,
  }));

  for (let i = 0; i < SECTOR_COUNT; i++) {
    const sector = i % 3;
    const crossings = field.map((entrant) => (i === 0 ? entrant.grid * 0.18 : entrant.splits[i]));
    field.forEach((entrant, index) => {
      const launch = i === 0 ? crossings[index] + (entrant.start ?? 0) : 0;
      const inTraffic = crossings.some(
        (time) => time < crossings[index] && crossings[index] - time < 0.62,
      );
      const boost = BOOST[entrant.strategy][i];
      const traffic = inTraffic ? (0.48 - boost) * 0.95 : 0;
      const wearPenalty = entrant.tireLoad * 0.09 + 0.025 * Math.max(0, entrant.tireLoad - 2) ** 2;
      const time =
        baseTimes[sector] +
        entrant.pace[sector] * profileBias[sector] +
        (entrant.adjustment ?? 0) +
        launch +
        wearPenalty +
        traffic -
        boost;
      entrant.splits.push(entrant.splits[i] + time);
      entrant.tireLoad += TIRE_LOAD[entrant.strategy][i] * entrant.wear;
    });
  }
  return field
    .map((entrant) => ({
      ...entrant,
      time: entrant.splits.at(-1),
    }))
    .sort((a, b) => a.time - b.time);
}

export function eventProgress(entrant, elapsed) {
  const next = entrant.splits.findIndex((split) => split > elapsed);
  if (next < 0) return SECTOR_COUNT;
  const start = entrant.splits[next - 1];
  return next - 1 + (elapsed - start) / (entrant.splits[next] - start);
}
