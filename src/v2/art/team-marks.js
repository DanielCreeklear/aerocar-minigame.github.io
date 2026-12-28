// The same lettering-free silhouettes are used on the team picker and the cars.
const marks = {
  // Chave de boca e porca, a partir das ferramentas da oficina.
  apex: {
    ink: "#fbbeb1",
    outline:
      "M43 6C46 5 49 6 52 7L44 15L45 21L51 22L59 14C62 22 58 32 50 35C47 36 43 36 40 35L20 56H12L7 51V44L29 23C27 15 33 8 43 6ZM13 43V49L17 51L23 45V40L19 39Z",
  },
  // Dois tabuleiros e os estais do pórtico da Ponte do Poente.
  strada: {
    ink: "#dce7ee",
    outline:
      "M5 43H59V48H5ZM10 51H54V55H10ZM26 9H31V43H26ZM36 9H41V43H36ZM26 13V20L9 41H3ZM27 26V32L15 42H8ZM40 13L61 41H55L40 20ZM40 26L56 42H49L40 32Z",
  },
  // Lança, contrapeso e gancho da grua do cais.
  vector: {
    ink: "#a8c8ff",
    outline:
      "M6 21L25 8H31L57 21V27H6ZM14 21H24V14ZM30 14V21H47ZM24 27H30V51H36V56H14V51H24ZM49 27H54V38H52C48 38 47 41 49 44C51 46 54 45 55 42L60 44C58 51 50 53 45 48C40 43 42 36 49 34Z",
  },
  // As divisórias dos tanques de evaporação vistas de cima.
  solare: {
    ink: "#ffe19a",
    outline:
      "M23 9H42L48 18H29ZM12 22H26L33 32H6ZM32 22H50L57 32H39ZM8 36H23L35 54H19ZM29 36H40L52 54H41ZM46 36H59L55 50Z",
  },
  // Placa de box com os recortes do gabarito de pintura do número 11.
  ardent: {
    ink: "#ffba86",
    outline:
      "M9 14H54L60 20V51H10L4 45V20ZM12 19V24H17V19ZM47 41V46H52V41ZM19 28L24 22H30V45H24V30L19 34ZM33 28L38 22H44V45H38V30L33 34Z",
  },
  // Cotovelo, subida e agulha da Serra da Agulha.
  kairo: {
    ink: "#a7e0cb",
    outline:
      "M31 6L47 24H38L31 16L19 29H9ZM9 33H42C47 33 47 29 42 29H30L35 23H43C57 23 57 39 43 39H16C9 39 9 47 16 47H56L51 53H16C0 53 0 35 9 33Z",
  },
};

export function drawTeamMark(ctx, teamId, x, y, size, ink) {
  const mark = marks[teamId];
  if (!mark) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 64, size / 64);
  ctx.fillStyle = ink ?? mark.ink;
  ctx.fill(new Path2D(mark.outline), "evenodd");
  ctx.restore();
}

export function createTeamMark(teamId) {
  const canvas = document.createElement("canvas");
  canvas.className = "team-mark";
  canvas.width = canvas.height = 128;
  canvas.setAttribute("aria-hidden", "true");
  drawTeamMark(canvas.getContext("2d"), teamId, 0, 0, 128);
  return canvas;
}
