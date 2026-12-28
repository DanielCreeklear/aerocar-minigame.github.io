export function createTeamPortrait(team, { decorative = false, loading = "lazy" } = {}) {
  const portrait = document.createElement("img");
  portrait.src = `${import.meta.env.BASE_URL}art/teams/${team.id}.webp`;
  portrait.alt = decorative ? "" : `Monoposto #${team.number} da equipe ${team.name}`;
  portrait.width = 1120;
  portrait.height = 680;
  portrait.loading = loading;
  portrait.decoding = "async";
  return portrait;
}
