// Each team's artwork uses a 64-unit grid so the same mark fits UI and car decals.
const marks = {
  apex: {
    background: "#681d28",
    foreground: "#fff0e0",
    accent: "#fc827a",
    silhouette:
      "M16 12H41L49 20V32L42 39L51 52H39L29 39H24L19 52H9L21 21H12ZM29 22L26 30H38L40 26L37 22Z",
    detail: "M12 38H20L17 45H9ZM49 13H55L51 23L47 19Z",
  },
  strada: {
    background: "#232d37",
    foreground: "#e9f1f7",
    accent: "#94afc3",
    silhouette: "M24 12H56L49 22H18ZM18 27H50L43 37H12ZM12 42H44L37 52H6Z",
    detail: "M24 12H30L24 22H18ZM18 27H24L18 37H12ZM12 42H18L12 52H6Z",
  },
  vector: {
    background: "#152d67",
    foreground: "#ecf3ff",
    accent: "#74baff",
    silhouette: "M10 17H22L31 36L48 17H58L29 50Z",
    detail: "M28 17H39L32 26Z",
  },
  solare: {
    background: "#412b13",
    foreground: "#ffdc63",
    accent: "#fff1bd",
    silhouette: "M13 38A19 19 0 0 1 51 38ZM8 43H56V47H8ZM16 51H48V55H16Z",
    detail: "M30 8H34V15H30ZM12 14L18 20L15 23L9 17ZM52 14L55 17L49 23L46 20Z",
  },
  ardent: {
    background: "#5b2315",
    foreground: "#fff2dc",
    accent: "#ff9a53",
    silhouette: "M35 8L53 54H42L38 44H23L17 54H6L21 29L25 38H35L29 22Z",
    detail: "M10 32L20 13L24 23L17 36L16 28Z",
  },
  kairo: {
    background: "#123d38",
    foreground: "#e3fff1",
    accent: "#71d8ae",
    silhouette: "M14 12H24V28L41 12H55L35 31L55 52H41L24 35V52H14Z",
    detail: "M5 20L12 14V50L5 44ZM46 27H55L51 31L55 35H46L42 31Z",
  },
};

export function drawTeamMark(ctx, teamId, x, y, size) {
  const mark = marks[teamId];
  if (!mark) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 64, size / 64);
  ctx.fillStyle = mark.background;
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = mark.foreground;
  ctx.fill(new Path2D(mark.silhouette), "evenodd");
  ctx.fillStyle = mark.accent;
  ctx.fill(new Path2D(mark.detail));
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
