const TRACK_ROTATION = [
  "aurora-prototype",
  "port-meridian",
  "hyperion-flats",
  "serra-apice",
  "helios-arena",
];
const MODIFIERS = [
  { id: "storm", label: "TEMPESTADE", weather: "storm" },
  { id: "default", label: "CLÁSSICO", weather: null },
  { id: "clear", label: "CÉU LIMPO", weather: "clear" },
];
const DAY_MS = 86_400_000;

export function getDailyChallenge(now = Date.now()) {
  const day = Math.floor(now / DAY_MS);
  const modifier = MODIFIERS[day % MODIFIERS.length];
  return {
    date: new Date(day * DAY_MS).toISOString().slice(0, 10),
    trackId: TRACK_ROTATION[day % TRACK_ROTATION.length],
    endsAt: (day + 1) * DAY_MS,
    modifier: modifier.id,
    modifierLabel: modifier.label,
    weather: modifier.weather,
  };
}
