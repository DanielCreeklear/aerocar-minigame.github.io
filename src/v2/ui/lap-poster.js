const ink = "#211e1c";
const paper = "#fff4da";
const gold = "#ffb900";

// Original side elevation, drawn in poster coordinates for crisp PNG output.
function drawCar(ctx, data) {
  function shape(color, ...points) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
    ctx.closePath();
    ctx.fill();
  }
  function disc(x, y, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 2 * Math.PI);
    ctx.fill();
  }
  const paint = data.teamColor;
  shape(paper, 0, 90, 1080, 22, 1080, 130, 0, 169);
  shape(paper, 0, 181, 1080, 145, 1080, 162, 0, 205);
  shape(ink, 0, 300, 1080, 271, 1080, 304, 0, 322);
  // Rear wing, fin and engine cover
  shape(ink, 22, 44, 155, 44, 138, 125, 114, 128, 150, 201, 101, 179, 74, 127, 43, 127);
  shape(paint, 34, 54, 142, 54, 130, 104, 48, 104);
  shape(
    ink,
    105,
    203,
    295,
    104,
    429,
    34,
    481,
    34,
    505,
    130,
    640,
    138,
    993,
    221,
    1026,
    256,
    692,
    225,
    654,
    272,
    230,
    290,
  );
  shape(paint, 187, 183, 423, 48, 466, 48, 478, 128, 263, 215);
  shape(paper, 243, 167, 437, 70, 449, 70, 367, 141);
  // Helmet, visor and halo
  disc(553, 112, 48, ink);
  disc(553, 112, 38, gold);
  shape(ink, 548, 91, 604, 91, 605, 111, 548, 118);
  shape(ink, 477, 72, 515, 47, 613, 47, 647, 141, 629, 141, 601, 61, 517, 61, 488, 90);
  shape(ink, 301, 163, 448, 111, 528, 116, 552, 137, 657, 131, 703, 163, 360, 228);
  shape(
    paint,
    285,
    176,
    453,
    123,
    513,
    128,
    545,
    151,
    665,
    146,
    985,
    223,
    771,
    204,
    686,
    201,
    614,
    262,
    265,
    270,
  );
  shape(paper, 288, 256, 469, 157, 635, 157, 579, 176, 490, 176, 365, 254);
  shape(ink, 275, 271, 463, 232, 581, 232, 680, 201, 617, 270);
  shape(ink, 565, 256, 738, 241, 728, 272, 327, 287);
  shape(ink, 929, 236, 1042, 222, 1056, 274, 922, 276);
  shape(paint, 943, 245, 1031, 236, 1036, 255, 948, 262);
  ctx.fillStyle = ["#d0d4dc", "#ffb900", "#ed8956"].includes(paint) ? ink : paper;
  ctx.font = 'italic 700 74px "Barlow Condensed", sans-serif';
  ctx.fillText(data.teamNumber, 484, 229, 95);
  for (const [x, y, r] of [
    [190, 195, 111],
    [841, 186, 99],
  ]) {
    disc(x, y, r + 4, paper);
    disc(x, y, r, ink);
    disc(x, y, r * 0.78, "#494541");
    disc(x, y, r * 0.75, ink);
    disc(x, y, r * 0.58, paper);
    disc(x, y, r * 0.49, ink);
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5;
      disc(x + Math.cos(a) * r * 0.35, y + Math.sin(a) * r * 0.35, r * 0.088, "#68625a");
    }
    disc(x, y, r * 0.19, paint);
    disc(x, y, r * 0.095, paper);
  }
}

export function drawLapPoster(ctx, data, story) {
  const trial = data.mode === "time_trial";
  const offset = story ? 258 : 0;
  ctx.save();
  ctx.fillStyle = gold;
  ctx.fillRect(0, 0, 1080, story ? 1920 : 1350);
  ctx.translate(0, offset);
  const type = (text, x, y, size, color, width, right = false) => {
    ctx.fillStyle = color;
    ctx.textAlign = right ? "right" : "left";
    ctx.font = "italic 700 " + size + 'px "Barlow Condensed", "Arial Narrow", sans-serif';
    ctx.fillText(text, x, y, width);
  };
  if (story) {
    ctx.fillStyle = ink;
    ctx.fillRect(0, -258, 1080, 36);
    ctx.fillRect(0, -212, 1080, 8);
  }
  type("SECTOR 26", 60, 106, 78, ink, 470);
  type(data.modeLabel, 1010, 104, 46, ink, 430, true);
  ctx.fillStyle = ink;
  ctx.fillRect(64, 132, 952, 6);
  type(data.trackName, 61, 214, 64, ink, 704);
  type(trial ? data.lengthKm + " KM" : data.positionBadge, 1010, 213, 54, ink, 220, true);
  type(data.primaryTimeText, 44, 466, 297, ink, 969);
  ctx.save();
  ctx.translate(0, 511);
  ctx.textAlign = "left";
  drawCar(ctx, data);
  ctx.restore();
  ctx.fillStyle = ink;
  ctx.fillRect(0, 843, 1080, story ? 820 : 507);
  type(data.playerName, 60, 961, 112, paper, 590);
  type(
    data.hasCustomName ? "#" + data.teamNumber + "  " + data.teamName : "#" + data.teamNumber,
    1010,
    952,
    56,
    gold,
    320,
    true,
  );
  if (trial && data.sectors.length === 3) {
    data.sectors.forEach(([label, ms], i) =>
      type(label + "   " + (ms / 1000).toFixed(3), 64 + i * 225, 1025, 37, paper, 200),
    );
  } else {
    type(
      trial
        ? "1 VOLTA   /   PRO"
        : data.bestLapText
          ? "MELHOR VOLTA   " + data.bestLapText
          : data.trackSpecLine,
      64,
      1025,
      38,
      paper,
      650,
    );
  }
  if (data.verified) type("REPLAY VERIFICADO", 1010, 1025, 33, paper, 290, true);
  ctx.fillStyle = paper;
  ctx.fillRect(64, 1075, 952, 3);
  type(trial ? data.hookLine : "SUA VEZ DE CORRER", 60, 1192, 102, gold, 950);
  type(data.hostLabel, 64, 1271, 42, paper, 946);
  ctx.restore();
}
