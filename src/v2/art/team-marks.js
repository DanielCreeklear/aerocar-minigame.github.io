// The same lettering-free silhouettes are used on the team picker and the cars.
const marks = {
  // R de Rubra recortado como uma chapa de ferramenta.
  apex: {
    ink: "#ffd8c9",
    paint: "#8c2428",
    uiInk: "#ffd8c9",
    letter: ["Impact, sans-serif", "normal", 700, "uppercase", "0.04em"],
    outline:
      "M15 7H44L54 20V34L44 43H35L52 57H35L20 44V57H9V21L19 21L20 32H40L45 26L39 18H15ZM26 7V16H20V7Z",
  },
  // Dois tabuleiros e os estais do pórtico da Ponte do Poente.
  strada: {
    ink: "#222930",
    paint: "#d9e0e5",
    uiInk: "#d9e0e5",
    letter: ["Georgia, serif", "italic", 700, "none", "0em"],
    outline:
      "M5 43H59V48H5ZM10 51H54V55H10ZM26 9H31V43H26ZM36 9H41V43H36ZM26 13V20L9 41H3ZM27 26V32L15 42H8ZM40 13L61 41H55L40 20ZM40 26L56 42H49L40 32Z",
  },
  // Lança, contrapeso e gancho da grua do cais.
  vector: {
    ink: "#f3f6ff",
    paint: "#22488c",
    uiInk: "#bdcfff",
    letter: ["Arial, sans-serif", "italic", 900, "uppercase", "0.04em"],
    outline:
      "M6 21L25 8H31L57 21V27H6ZM14 21H24V14ZM30 14V21H47ZM24 27H30V51H36V56H14V51H24ZM49 27H54V38H52C48 38 47 41 49 44C51 46 54 45 55 42L60 44C58 51 50 53 45 48C40 43 42 36 49 34Z",
  },
  // As divisórias dos tanques de evaporação vistas de cima.
  solare: {
    ink: "#3f2715",
    paint: "#f6cc60",
    uiInk: "#f6cc60",
    letter: ["Georgia, serif", "normal", 700, "lowercase", "-0.02em"],
    outline:
      "M23 9H42L48 18H29ZM12 22H26L33 32H6ZM32 22H50L57 32H39ZM8 36H23L35 54H19ZM29 36H40L52 54H41ZM46 36H59L55 50Z",
  },
  // Módulos do gabarito de pintura da linha de largada, em degraus.
  ardent: {
    ink: "#32180e",
    paint: "#f88c51",
    uiInk: "#f88c51",
    letter: ['"Barlow Condensed", sans-serif', "normal", 700, "uppercase", "0.10em"],
    outline:
      "M7 47H22V57H7ZM7 30H22V42H7ZM25 30H40V42H25ZM25 14H40V25H25ZM43 14H58V25H43ZM43 5H58V10H43Z",
  },
  // Cotovelo, subida e agulha da Serra da Agulha.
  kairo: {
    ink: "#c4f3da",
    paint: "#17524b",
    uiInk: "#c4f3da",
    letter: ["monospace", "normal", 700, "lowercase", "0.04em"],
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
  ctx.fillStyle = ink ?? mark.uiInk;
  ctx.fill(new Path2D(mark.outline), "evenodd");
  ctx.restore();
}

export function getTeamPaint(teamId) {
  const { paint, ink } = marks[teamId];
  return { paint, ink };
}

export function styleTeamWordmark(element, teamId) {
  const [fontFamily, fontStyle, fontWeight, textTransform, letterSpacing] = marks[teamId].letter;
  Object.assign(element.style, { fontFamily, fontStyle, fontWeight, textTransform, letterSpacing });
}

export function drawTeamWordmark(ctx, team, x, y, width, size, ink) {
  const [family, style, weight, transform, spacing] = marks[team.id].letter;
  const name =
    transform === "lowercase"
      ? team.name.toLowerCase()
      : transform === "uppercase"
        ? team.name.toUpperCase()
        : team.name;
  ctx.save();
  ctx.font = `${style} ${weight} ${size}px ${family}`;
  ctx.letterSpacing = spacing;
  ctx.fillStyle = ink;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText(name, x, y, width);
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
