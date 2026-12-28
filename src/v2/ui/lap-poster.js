const ink = "#19191c";
const paper = "#f3eedc";
const gold = "#ffb808";
const gutter = 72;
const rightEdge = 1080 - gutter;
const contentWidth = rightEdge - gutter;
const imageCache = new Map();

function loadImage(path) {
  if (!imageCache.has(path)) {
    const image = new Image();
    image.src = import.meta.env.BASE_URL + path;
    imageCache.set(
      path,
      image.decode().then(
        () => image,
        () => {
          imageCache.delete(path);
          return null;
        },
      ),
    );
  }
  return imageCache.get(path);
}

export async function loadLapPosterArt(teamId) {
  const [logo, car] = await Promise.all([
    loadImage("sector26-logo.svg"),
    loadImage(`result-cars/${teamId}.webp`),
  ]);
  return { logo, car };
}

export function drawLapPoster(ctx, data, art) {
  const story = data.story;
  const trial = data.mode === "time_trial";
  const headerY = story ? 219 : 51;
  const carY = story ? 440 : 228;
  const timingY = story ? 1000 : 737;
  const footerY = story ? 1515 : 1204;
  const canvasBottom = story ? 1920 : 1350;

  function text(value, x, y, size, color, width, { right = false, mono = false } = {}) {
    ctx.textAlign = right ? "right" : "left";
    ctx.fillStyle = color;
    ctx.font = mono
      ? `600 ${size}px "IBM Plex Mono", monospace`
      : `italic 700 ${size}px "Barlow Condensed", "Arial Narrow", sans-serif`;
    ctx.fillText(value, x, y, width);
  }

  function drawFitted(image, x, y, width, height) {
    const scale = Math.min(width / image.naturalWidth, height / image.naturalHeight);
    const imageWidth = image.naturalWidth * scale;
    const imageHeight = image.naturalHeight * scale;
    ctx.drawImage(
      image,
      x + (width - imageWidth) / 2,
      y + (height - imageHeight) / 2,
      imageWidth,
      imageHeight,
    );
  }

  // The logo and all result text sit clear of the Instagram interface.
  ctx.save();
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, 1080, timingY);
  ctx.fillStyle = ink;
  ctx.fillRect(0, timingY, 1080, canvasBottom - timingY);
  ctx.fillStyle = gold;
  ctx.fillRect(0, 0, 1080, 16);

  if (art?.logo) {
    drawFitted(art.logo, 68, headerY, 370, 136);
  } else {
    text("SECTOR 26", gutter, headerY + 78, 73, ink, 367);
  }
  text(data.modeLabel, rightEdge, headerY + 52, 43, ink, 340, { right: true });
  text(data.trackName, rightEdge, headerY + 92, 28, ink, 440, { mono: true, right: true });

  // Use the actual game silhouette and livery against a solid diagonal band.
  ctx.fillStyle = gold;
  ctx.beginPath();
  ctx.moveTo(0, carY + 139);
  ctx.lineTo(1080, carY + 24);
  ctx.lineTo(1080, carY + 370);
  ctx.lineTo(0, carY + 485);
  ctx.closePath();
  ctx.fill();
  if (art?.car) {
    drawFitted(art.car, 18, carY - 17, 1044, 533);
  }

  const lapLabel = trial ? "TEMPO DA VOLTA" : "TEMPO DE CORRIDA";
  const placement = trial
    ? data.weeklyRank
      ? `P${data.weeklyRank} NA SEMANA`
      : ""
    : data.positionBadge;
  text(lapLabel, gutter, timingY + 75, 31, paper, 468, { mono: true });
  if (placement) {
    text(placement, rightEdge, timingY + 75, 31, gold, 430, { right: true, mono: true });
  }
  text(data.primaryTimeText, gutter - 6, timingY + 300, 271, paper, contentWidth);
  ctx.fillStyle = "#625b4b";
  ctx.fillRect(gutter, timingY + 331, contentWidth, 2);

  const driver = data.hasCustomName
    ? `${data.playerName}  /  #${data.teamNumber} ${data.teamName}`
    : `#${data.teamNumber} ${data.teamName}`;
  text(driver, gutter, timingY + 389, 42, paper, 575);
  if (data.verified) {
    text("REPLAY VERIFICADO", rightEdge, timingY + 389, 25, gold, 328, { right: true, mono: true });
  } else if (data.bestLapText) {
    text(`MELHOR ${data.bestLapText}`, rightEdge, timingY + 389, 25, gold, 328, {
      right: true,
      mono: true,
    });
  }
  const highlightStat =
    data.duelsWon > 0
      ? `DUELOS ${data.duelsWon}`
      : data.overdrivesUsed > 0
        ? `OVERDRIVES ${data.overdrivesUsed}`
        : "";
  if (data.sectors.length === 3) {
    const splits = data.sectors.map(([label, ms]) => `${label} ${(ms / 1000).toFixed(3)}`);
    text(
      splits.join("    "),
      gutter,
      timingY + 447,
      26,
      paper,
      highlightStat ? contentWidth - 220 : contentWidth,
      { mono: true },
    );
    if (highlightStat) {
      text(highlightStat, rightEdge, timingY + 447, 26, gold, 210, {
        right: true,
        mono: true,
      });
    }
  } else if (highlightStat) {
    text(highlightStat, gutter, timingY + 447, 28, gold, contentWidth, {
      mono: true,
    });
  }

  const invitation =
    trial && data.hasChallenge
      ? "Bata esse tempo · Link de desafio"
      : trial
        ? "Supere este tempo"
        : "Sua vez de correr";
  if (story) {
    ctx.fillStyle = gold;
    ctx.fillRect(gutter, footerY, 22, 67);
    text(invitation, gutter + 45, footerY + 58, 68, gold, contentWidth - 45);
    text(data.hostLabel, gutter, footerY + 114, 27, paper, contentWidth, { mono: true });
  } else {
    ctx.fillStyle = gold;
    ctx.fillRect(0, footerY, 1080, canvasBottom - footerY);
    text(invitation, gutter, footerY + 74, 69, ink, contentWidth);
    text(data.hostLabel, gutter, footerY + 119, 27, ink, contentWidth, { mono: true });
  }
  ctx.restore();
}
