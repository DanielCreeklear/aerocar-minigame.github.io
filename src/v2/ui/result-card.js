import { drawLapPoster, loadLapPosterArt } from "./lap-poster.js";
import { formatTime, hexToCss } from "../../utils/math.js";
import { COMMUNITY_LINKS } from "../config/community.js";
import { TEAMS } from "../config/palette.js";

const CARD_W = 1080;
const CARD_H = 1350;
const SPLIT_Y = 804;

function getShortHost(rawHost) {
  const s = String(rawHost || "").trim();
  if (!s) return "SECTOR26";
  return s.split("/")[0];
}

export function buildResultCardData({
  mode = "race",
  format = "poster",
  track,
  teamId = "apex",
  playerName = "",
  positionRank = 1,
  totalCars = 6,
  timeMs = 0,
  bestLapMs = null,
  s1Ms = null,
  s2Ms = null,
  s3Ms = null,
  verified = false,
  hasChallenge = false,
  weeklyRank = null,
  weekKey = "",
} = {}) {
  const team = TEAMS.find((t) => t.id === teamId) ?? TEAMS[0];
  const isTimeTrial = mode === "time_trial";
  const primaryTimeMs = Math.max(0, Math.round(isTimeTrial ? (bestLapMs ?? timeMs) : timeMs));
  const safeName = String(playerName || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 8);
  const lengthKm = track?.length ? (track.length / 1000).toFixed(2) : "1.95";

  const hookLine = isTimeTrial
    ? weeklyRank === 1
      ? "P1 NA SEMANA · BATE ESSE?"
      : weeklyRank
        ? `P${weeklyRank} NA SEMANA · BATE ESSE?`
        : "CONSEGUE BATER?"
    : positionRank === 1
      ? "VITÓRIA · P01 / 06"
      : `${String(positionRank).padStart(2, "0")}º LUGAR · ${String(totalCars).padStart(2, "0")} PILOTOS`;

  return {
    story: format === "story",
    mode: isTimeTrial ? "time_trial" : "race",
    modeLabel: isTimeTrial ? "CONTRA O RELÓGIO" : "CORRIDA",
    trackSpecLine: isTimeTrial
      ? `${lengthKm} KM · 1 VOLTA · PRO`
      : `${lengthKm} KM · 3 VOLTAS · ${totalCars} PILOTOS`,
    hookLine,
    trackName: String(track?.name ?? "CIRCUITO AURORA").toUpperCase(),
    trackId: String(track?.id ?? "aurora-prototype"),
    lengthKm,
    teamId: team.id,
    weeklyRank,
    teamNumber: String(team.number).padStart(2, "0"),
    teamName: team.name.toUpperCase(),
    teamColor: hexToCss(team.primary),
    hasCustomName: Boolean(safeName),
    playerName: safeName || team.name.toUpperCase(),
    positionBadge: isTimeTrial
      ? weeklyRank
        ? `P${weeklyRank}`
        : "TT"
      : `P${String(positionRank).padStart(2, "0")}`,
    primaryTimeMs,
    primaryTimeText: formatTime(primaryTimeMs),
    bestLapText:
      !isTimeTrial && Number.isFinite(bestLapMs) && bestLapMs > 0
        ? formatTime(Math.round(bestLapMs))
        : null,
    sectors: [
      ["S1", s1Ms],
      ["S2", s2Ms],
      ["S3", s3Ms],
    ].filter(([, val]) => Number.isFinite(val) && val > 0),
    verified: Boolean(verified),
    hasChallenge: Boolean(hasChallenge),
    weekKey: String(weekKey || ""),
    hostLabel: COMMUNITY_LINKS.displayHost,
    shortHostLabel: getShortHost(COMMUNITY_LINKS.displayHost),
  };
}

export function formatResultCardFilename(data) {
  const safeTrack = String(data?.trackId ?? "aurora").replace(/[^a-z0-9-]/gi, "");
  const safeTime = String(data?.primaryTimeText ?? "00-00-000").replace(/[^0-9]/g, "-");
  return `sector26-${safeTrack}-${safeTime}${data.story ? "-story" : ""}.png`;
}

function drawHalftoneBand(ctx, x, y, w, h, step, radius, color, invert = false) {
  ctx.fillStyle = color;
  for (let py = y; py < y + h; py += step) {
    const raw = (py - y) / Math.max(1, h);
    const progress = invert ? 1 - raw : raw;
    const r = radius * (0.28 + progress * 0.72);
    const rowShift = ((Math.round((py - y) / step) % 2) * step) / 2;
    for (let px = x + rowShift; px < x + w; px += step) {
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawTrackBlueprint(ctx, track, x, y, w, h) {
  const samples = track?.samples;
  if (!Array.isArray(samples) || samples.length < 4) return;

  ctx.save();
  // Subtle Swiss drafting corner ticks (no box!)
  ctx.fillStyle = "rgba(26, 23, 20, 0.35)";
  const tick = 14;
  ctx.fillRect(x, y, tick, 2);
  ctx.fillRect(x, y, 2, tick);
  ctx.fillRect(x + w - tick, y, tick, 2);
  ctx.fillRect(x + w - 2, y, 2, tick);
  ctx.fillRect(x, y + h - 2, tick, 2);
  ctx.fillRect(x, y + h - tick, 2, tick);
  ctx.fillRect(x + w - tick, y + h - 2, tick, 2);
  ctx.fillRect(x + w - 2, y + h - tick, 2, tick);

  // Faint center crosshair
  ctx.fillStyle = "rgba(26, 23, 20, 0.14)";
  ctx.fillRect(x + w * 0.5 - 1, y + 18, 2, h - 36);
  ctx.fillRect(x + 18, y + h * 0.5 - 1, w - 36, 2);

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const s of samples) {
    const px = s.position?.x ?? s.x;
    const pz = s.position?.z ?? s.z;
    if (!Number.isFinite(px) || !Number.isFinite(pz)) continue;
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (pz < minZ) minZ = pz;
    if (pz > maxZ) maxZ = pz;
  }
  if (!Number.isFinite(minX)) {
    ctx.restore();
    return;
  }

  const innerPad = 26;
  const spanX = Math.max(1, maxX - minX);
  const spanZ = Math.max(1, maxZ - minZ);
  const scale = Math.min((w - innerPad * 2) / spanX, (h - innerPad * 2) / spanZ);
  const offsetX = x + (w - spanX * scale) * 0.5 - minX * scale;
  const offsetY = y + (h - spanZ * scale) * 0.5 - minZ * scale;

  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.beginPath();
  samples.forEach((s, idx) => {
    const px = (s.position?.x ?? s.x) * scale + offsetX;
    const py = (s.position?.z ?? s.z) * scale + offsetY;
    if (idx === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();

  // Subtle offset print shadow
  ctx.save();
  ctx.translate(7, 7);
  ctx.strokeStyle = "rgba(26, 23, 20, 0.16)";
  ctx.lineWidth = 20;
  ctx.stroke();
  ctx.restore();

  ctx.strokeStyle = "#1a1714";
  ctx.lineWidth = 15;
  ctx.stroke();

  const start = samples[0];
  const sx = (start.position?.x ?? start.x) * scale + offsetX;
  const sy = (start.position?.z ?? start.z) * scale + offsetY;
  ctx.fillStyle = "#e52222";
  ctx.beginPath();
  ctx.arc(sx, sy, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#f4eedb";
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.restore();
}

function drawArcadeBarcode(ctx, x, y, width, height, seedInt) {
  let state = (seedInt || 2607) >>> 0;
  ctx.fillStyle = "#f4eedb";
  let cursor = x;
  while (cursor < x + width) {
    state = (state * 1664525 + 1013904223) >>> 0;
    const barW = 2 + (state % 5);
    const gapW = 2 + ((state >>> 4) % 4);
    if (cursor + barW <= x + width) {
      ctx.fillRect(cursor, y, barW, height);
    }
    cursor += barW + gapW;
  }
}

/**
 * Draws an authentic R4: Ridge Racer Type 4 (1998) printed poster card (flat warm gold +
 * warm charcoal sleeve, Swiss editorial grid, halftone dots, zero gradients/pills).
 */
export function drawResultCard(ctx, data, track, art) {
  if (data.story) return drawLapPoster(ctx, data, art);
  const INK = "#1a1714";
  const GOLD = "#ffb808";
  const CHARCOAL = "#23201c";
  const IVORY = "#f4eedb";

  // Top poster zone: pure solid RRT4 sunshine yellow
  ctx.fillStyle = GOLD;
  ctx.fillRect(0, 0, CARD_W, SPLIT_Y);

  // Offset print halftone bands (top-right fade + bottom-edge fade)
  drawHalftoneBand(ctx, 560, 0, CARD_W - 560, 175, 18, 3.6, "rgba(87, 50, 6, 0.13)", true);
  drawHalftoneBand(ctx, 0, 566, CARD_W, SPLIT_Y - 566, 18, 4.2, "rgba(87, 50, 6, 0.16)", false);

  // Giant cropped car number watermark behind hero area
  ctx.save();
  ctx.textAlign = "right";
  ctx.fillStyle = "rgba(26, 23, 20, 0.075)";
  ctx.font = 'italic 700 470px "Barlow Condensed", "Arial Narrow", sans-serif';
  ctx.fillText(data.teamNumber, CARD_W + 34, 580);
  ctx.restore();

  // Top hairline editorial header
  ctx.fillStyle = INK;
  ctx.fillRect(64, 54, CARD_W - 128, 4);

  ctx.textAlign = "left";
  ctx.fillStyle = INK;
  ctx.font = 'italic 700 62px "Barlow Condensed", "Arial Narrow", sans-serif';
  ctx.fillText("SECTOR 26", 64, 124);

  ctx.textAlign = "right";
  ctx.font = '700 30px "IBM Plex Mono", ui-monospace, monospace';
  const topRightMeta = data.weekKey ? `${data.modeLabel} / ${data.weekKey}` : data.modeLabel;
  ctx.fillText(topRightMeta, CARD_W - 64, 114);

  ctx.fillStyle = INK;
  ctx.fillRect(64, 148, CARD_W - 128, 2);

  // Asymmetric Swiss hero zone (no dead gap!)
  // Left column: Track name, spec line, and bold team/number mark
  ctx.textAlign = "left";
  ctx.fillStyle = INK;
  ctx.font = 'italic 700 62px "Barlow Condensed", "Arial Narrow", sans-serif';
  ctx.fillText(data.trackName, 64, 236, 505);

  ctx.fillStyle = "rgba(26, 23, 20, 0.78)";
  ctx.font = '700 25px "IBM Plex Mono", ui-monospace, monospace';
  ctx.fillText(data.trackSpecLine, 64, 276);

  // Clean horizontal divider anchoring team mark in left column
  ctx.fillStyle = "rgba(26, 23, 20, 0.35)";
  ctx.fillRect(64, 304, 476, 2);

  ctx.fillStyle = INK;
  ctx.font = 'italic 700 112px "Barlow Condensed", "Arial Narrow", sans-serif';
  ctx.fillText(`#${data.teamNumber}`, 60, 418);

  ctx.fillStyle = INK;
  ctx.font = 'italic 700 48px "Barlow Condensed", "Arial Narrow", sans-serif';
  ctx.fillText(data.teamName, 240, 392, 321);

  ctx.fillStyle = "rgba(26, 23, 20, 0.76)";
  ctx.font = '700 22px "IBM Plex Mono", ui-monospace, monospace';
  ctx.fillText(data.verified ? "VERIFICADO" : data.modeLabel, 242, 422);

  // Right column: Large crisp track blueprint with drafting crosshair ticks
  drawTrackBlueprint(ctx, track, 594, 180, 422, 290);

  // Dynamic-width curiosity bar (never clips or looks cramped)
  ctx.font = 'italic 700 40px "Barlow Condensed", "Arial Narrow", sans-serif';
  const measuredHook =
    typeof ctx.measureText === "function"
      ? ctx.measureText(data.hookLine)?.width || 420
      : data.hookLine.length * 22;
  const hookBarW = Math.min(CARD_W - 128, Math.max(300, Math.round(measuredHook + 44)));
  ctx.fillStyle = INK;
  ctx.fillRect(64, 492, hookBarW, 64);
  ctx.fillStyle = GOLD;
  ctx.fillText(data.hookLine, 86, 538);

  // Giant stark black time — instant scroll-stopper
  ctx.fillStyle = INK;
  ctx.font = 'italic 700 224px "Barlow Condensed", "Arial Narrow", sans-serif';
  ctx.fillText(data.primaryTimeText, 54, 750, 958);

  // Solid team accent separator stripe (flat, zero gradients)
  ctx.fillStyle = data.teamColor;
  ctx.fillRect(0, SPLIT_Y, CARD_W, 18);
  ctx.fillStyle = INK;
  ctx.fillRect(0, SPLIT_Y + 18, CARD_W, 4);

  // Bottom solid warm-charcoal sleeve (unified with menus!)
  ctx.fillStyle = CHARCOAL;
  ctx.fillRect(0, SPLIT_Y + 22, CARD_W, CARD_H - SPLIT_Y - 22);

  // Driver name & team code
  ctx.textAlign = "left";
  ctx.fillStyle = IVORY;
  ctx.font = 'italic 700 98px "Barlow Condensed", "Arial Narrow", sans-serif';
  ctx.fillText(data.playerName, 64, 944, 624);

  ctx.fillStyle = GOLD;
  ctx.font = '700 30px "IBM Plex Mono", ui-monospace, monospace';
  const teamSub = data.hasCustomName
    ? `#${data.teamNumber} ${data.teamName}`
    : `#${data.teamNumber} · ${data.modeLabel}`;
  ctx.fillText(teamSub, 68, 992);

  // Right-side rank / verified stamp (pure typography)
  ctx.textAlign = "right";
  ctx.fillStyle = IVORY;
  ctx.font = 'italic 700 84px "Barlow Condensed", "Arial Narrow", sans-serif';
  ctx.fillText(data.positionBadge, CARD_W - 64, 940);
  if (data.verified) {
    ctx.fillStyle = GOLD;
    ctx.font = '700 24px "IBM Plex Mono", ui-monospace, monospace';
    ctx.fillText("REPLAY VERIFICADO", CARD_W - 64, 990);
  } else if (data.bestLapText) {
    ctx.fillStyle = "rgba(244, 238, 219, 0.78)";
    ctx.font = '700 24px "IBM Plex Mono", ui-monospace, monospace';
    ctx.fillText(`MELHOR ${data.bestLapText}`, CARD_W - 64, 990);
  }

  // 3-column hairline editorial spec strip (zero nested boxes)
  const stripTop = 1030;
  const stripBot = 1146;
  ctx.fillStyle = "rgba(244, 238, 219, 0.28)";
  ctx.fillRect(64, stripTop, CARD_W - 128, 2);
  ctx.fillRect(64, stripBot, CARD_W - 128, 2);

  const cols =
    data.sectors.length === 3
      ? data.sectors.map(([lbl, ms]) => [`SETOR ${lbl.slice(1)}`, `${(ms / 1000).toFixed(2)}s`])
      : [
          ["MODO", data.modeLabel],
          ["EQUIPE", `#${data.teamNumber} ${data.teamName}`],
          ["EXTENSÃO", `${data.lengthKm} KM`],
        ];

  const colW = (CARD_W - 128) / 3;
  cols.forEach(([k, v], idx) => {
    const cx = 64 + idx * colW;
    if (idx > 0) {
      ctx.fillStyle = "rgba(244, 238, 219, 0.2)";
      ctx.fillRect(cx, stripTop + 18, 2, stripBot - stripTop - 36);
    }
    const textX = idx === 0 ? cx : cx + 28;
    ctx.textAlign = "left";
    ctx.fillStyle = "rgba(244, 238, 219, 0.62)";
    ctx.font = '700 20px "IBM Plex Mono", ui-monospace, monospace';
    ctx.fillText(k, textX, stripTop + 44);
    ctx.fillStyle = IVORY;
    ctx.font = 'italic 700 44px "Barlow Condensed", "Arial Narrow", sans-serif';
    ctx.fillText(v, textX, stripTop + 94, colW - 46);
  });

  // Crisp barcode + legible footer URL
  drawArcadeBarcode(ctx, 64, 1188, 224, 78, data.primaryTimeMs);

  ctx.textAlign = "left";
  ctx.fillStyle = GOLD;
  ctx.font = 'italic 700 46px "Barlow Condensed", "Arial Narrow", sans-serif';
  ctx.fillText(
    data.hasChallenge ? "ACESSE O LINK E BATA ESSE TEMPO" : "JOGUE GRÁTIS NO NAVEGADOR",
    316,
    1226,
    618,
  );

  ctx.fillStyle = IVORY;
  ctx.font = '700 28px "IBM Plex Mono", ui-monospace, monospace';
  ctx.fillText(data.hostLabel, 316, 1266, 618);

  // Signature RRT4 brushed-silver square keycap motif
  ctx.fillStyle = "#d8d4cb";
  ctx.fillRect(CARD_W - 118, 1196, 54, 54);
  ctx.fillStyle = INK;
  ctx.fillRect(CARD_W - 99, 1215, 16, 16);
}

export function renderResultCardToCanvas(canvasEl, options, art) {
  if (!canvasEl) return null;
  canvasEl.width = CARD_W;
  canvasEl.height = options?.format === "story" ? 1920 : CARD_H;
  const ctx = canvasEl.getContext("2d");
  if (!ctx) return null;
  const data = buildResultCardData(options);
  drawResultCard(ctx, data, options?.track, art);
  return data;
}

export async function prepareResultCard(options) {
  const { teamId, story } = buildResultCardData(options);
  const [, art] = await Promise.all([
    document.fonts?.load('italic 700 80px "Barlow Condensed"').catch(() => {}),
    story ? loadLapPosterArt(teamId) : null,
  ]);
  return art;
}

export async function generateResultCardBlob(options) {
  const art = await prepareResultCard(options);
  const canvas = document.createElement("canvas");
  const data = renderResultCardToCanvas(canvas, options, art);
  if (!data) throw new Error("canvas_unavailable");
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("png_export_failed");
  return { blob, filename: formatResultCardFilename(data), data };
}

export async function shareChallengeLink(
  url,
  navigatorRef = globalThis.navigator,
  customText = "Topa bater meu tempo? Corre no SECTOR 26.",
  clipboardText = url,
) {
  if (typeof navigatorRef?.share === "function") {
    try {
      await navigatorRef.share({
        title: "SECTOR 26",
        text: customText,
        url,
      });
      return { method: "shared" };
    } catch (error) {
      if (error?.name === "AbortError") return { method: "cancelled" };
    }
  }

  const writeText = navigatorRef?.clipboard?.writeText;
  if (typeof writeText !== "function") return { method: "unavailable" };
  try {
    await writeText.call(navigatorRef.clipboard, clipboardText);
    return { method: "copied" };
  } catch {
    return { method: "unavailable" };
  }
}

export async function shareOrDownloadResultCard(options) {
  const card = await generateResultCardBlob(options);
  return sharePreparedCard(card, options?.challengeUrl);
}

export async function sharePreparedCard({ blob, filename, data }, challengeUrl) {
  const shareUrl = challengeUrl || COMMUNITY_LINKS.gameUrl;
  const shareText = data.hasChallenge
    ? `SECTOR 26 · ${data.trackName} — ${data.primaryTimeText} (${data.hookLine})\nDesafie meu fantasma: ${shareUrl}`
    : `SECTOR 26 · ${data.trackName} — ${data.primaryTimeText} (${data.hookLine})`;

  if (typeof File !== "undefined" && typeof navigator !== "undefined" && navigator.canShare) {
    try {
      const file = new File([blob], filename, { type: "image/png" });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share(
          data.story
            ? { files: [file] }
            : {
                title: "SECTOR 26",
                text: shareText,
                url: shareUrl,
                files: [file],
              },
        );
        return { method: "shared", filename };
      }
    } catch (err) {
      if (err?.name === "AbortError") {
        return { method: "cancelled", filename };
      }
    }
  }

  let linkCopied = false;
  if (!data.story && challengeUrl && typeof navigator?.clipboard?.writeText === "function") {
    try {
      await navigator.clipboard.writeText(challengeUrl);
      linkCopied = true;
    } catch {
      linkCopied = false;
    }
  }

  return { ...downloadCard({ blob, filename }), linkCopied };
}

export function downloadCard({ blob, filename }) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return { method: "downloaded", filename };
}
