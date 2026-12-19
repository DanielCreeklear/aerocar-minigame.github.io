import { formatTime, hexToCss } from "../../utils/math.js";
import { COMMUNITY_LINKS } from "../config/community.js";
import { TEAMS } from "../config/palette.js";

const CARD_W = 1080;
const CARD_H = 1350;

export function buildResultCardData({
  mode = "race",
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

  return {
    mode: isTimeTrial ? "time_trial" : "race",
    modeLabel: isTimeTrial ? "TIME TRIAL · PRO" : "CORRIDA · 3 VOLTAS",
    trackName: String(track?.name ?? "CIRCUITO AURORA").toUpperCase(),
    trackId: String(track?.id ?? "aurora-prototype"),
    teamNumber: team.number,
    teamName: team.name.toUpperCase(),
    teamColor: hexToCss(team.primary),
    playerName: safeName || `#${team.number} ${team.name.toUpperCase()}`,
    positionBadge: isTimeTrial
      ? weeklyRank
        ? `P${weeklyRank} SEMANA`
        : "VOLTA RÁPIDA"
      : `P${String(positionRank).padStart(2, "0")} / ${String(totalCars).padStart(2, "0")}`,
    primaryTimeText: formatTime(primaryTimeMs),
    primaryTimeLabel: isTimeTrial ? "TEMPO DA VOLTA" : "TEMPO TOTAL",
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
    weekKey: String(weekKey || ""),
    hostLabel: COMMUNITY_LINKS.displayHost,
  };
}

export function formatResultCardFilename(data) {
  const safeTrack = String(data?.trackId ?? "aurora").replace(/[^a-z0-9-]/gi, "");
  const safeTime = String(data?.primaryTimeText ?? "00-00-000").replace(/[^0-9]/g, "-");
  return `sector26-${safeTrack}-${safeTime}.png`;
}

function drawTrackSilhouette(ctx, track, x, y, w, h, strokeColor) {
  const samples = track?.samples;
  if (!Array.isArray(samples) || samples.length < 4) return;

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
  if (!Number.isFinite(minX)) return;

  const spanX = Math.max(1, maxX - minX);
  const spanZ = Math.max(1, maxZ - minZ);
  const pad = 28;
  const scale = Math.min((w - pad * 2) / spanX, (h - pad * 2) / spanZ);
  const offsetX = x + (w - spanX * scale) * 0.5 - minX * scale;
  const offsetY = y + (h - spanZ * scale) * 0.5 - minZ * scale;

  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  const tracePath = () => {
    ctx.beginPath();
    samples.forEach((s, idx) => {
      const px = (s.position?.x ?? s.x) * scale + offsetX;
      const py = (s.position?.z ?? s.z) * scale + offsetY;
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
  };

  // Outer shadow track
  tracePath();
  ctx.strokeStyle = "rgba(0, 0, 0, 0.45)";
  ctx.lineWidth = 24;
  ctx.stroke();

  // Main track line
  tracePath();
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 12;
  ctx.stroke();

  // Start/finish marker
  const start = samples[0];
  const sx = (start.position?.x ?? start.x) * scale + offsetX;
  const sy = (start.position?.z ?? start.z) * scale + offsetY;
  ctx.fillStyle = "#f3eedc";
  ctx.beginPath();
  ctx.arc(sx, sy, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawResultCard(ctx, data, track) {
  // Background graphite -> twilight navy gradient (RRT4 identity)
  const bg = ctx.createLinearGradient(0, 0, 0, CARD_H);
  bg.addColorStop(0, "#141824");
  bg.addColorStop(0.55, "#1f2433");
  bg.addColorStop(1, "#121318");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  // Subtle top halftone gold band
  ctx.fillStyle = "#ffb808";
  ctx.fillRect(0, 0, CARD_W, 24);
  ctx.fillStyle = data.teamColor;
  ctx.fillRect(0, 24, CARD_W, 12);

  // Diagonal architectural accent
  ctx.fillStyle = "rgba(255, 184, 8, 0.08)";
  ctx.beginPath();
  ctx.moveTo(CARD_W - 360, 0);
  ctx.lineTo(CARD_W, 0);
  ctx.lineTo(CARD_W, 420);
  ctx.closePath();
  ctx.fill();

  // Outer editorial frame
  ctx.strokeStyle = "rgba(243, 238, 220, 0.25)";
  ctx.lineWidth = 3;
  ctx.strokeRect(48, 68, CARD_W - 96, CARD_H - 136);

  // Header brand
  ctx.fillStyle = "#f3eedc";
  ctx.font = 'italic 700 76px "Barlow Condensed", "Arial Narrow", sans-serif';
  ctx.textAlign = "left";
  ctx.fillText("SECTOR 26", 88, 162);

  ctx.fillStyle = "#ffb808";
  ctx.font = '700 28px "Barlow Condensed", "Arial Narrow", sans-serif';
  ctx.fillText(data.modeLabel, 90, 206);

  // Position badge on top right
  ctx.fillStyle = "#ffb808";
  ctx.fillRect(CARD_W - 350, 100, 262, 86);
  ctx.fillStyle = "#181512";
  ctx.font = 'italic 700 46px "Barlow Condensed", "Arial Narrow", sans-serif';
  ctx.textAlign = "center";
  ctx.fillText(data.positionBadge, CARD_W - 219, 159);

  // Divider
  ctx.fillStyle = "rgba(243, 238, 220, 0.22)";
  ctx.fillRect(88, 238, CARD_W - 176, 2);

  // Track silhouette showcase
  ctx.fillStyle = "rgba(10, 13, 20, 0.55)";
  ctx.fillRect(88, 276, CARD_W - 176, 400);
  ctx.strokeStyle = "rgba(255, 184, 8, 0.35)";
  ctx.lineWidth = 2;
  ctx.strokeRect(88, 276, CARD_W - 176, 400);

  drawTrackSilhouette(ctx, track, 112, 294, CARD_W - 224, 364, "#ffb808");

  ctx.textAlign = "left";
  ctx.fillStyle = "#f3eedc";
  ctx.font = '700 36px "Barlow Condensed", "Arial Narrow", sans-serif';
  ctx.fillText(data.trackName, 114, 326);

  if (data.verified) {
    ctx.fillStyle = "#17675e";
    ctx.fillRect(CARD_W - 384, 296, 270, 44);
    ctx.fillStyle = "#f3eedc";
    ctx.font = '700 22px "Barlow Condensed", "Arial Narrow", sans-serif';
    ctx.textAlign = "center";
    ctx.fillText("REPLAY VERIFICADO", CARD_W - 249, 326);
  }

  // Main lap time
  ctx.textAlign = "left";
  ctx.fillStyle = "rgba(243, 238, 220, 0.65)";
  ctx.font = '700 28px "Barlow Condensed", "Arial Narrow", sans-serif';
  ctx.fillText(data.primaryTimeLabel, 88, 742);

  ctx.fillStyle = "#ffb808";
  ctx.font = 'italic 700 132px "Barlow Condensed", "Arial Narrow", sans-serif';
  ctx.fillText(data.primaryTimeText, 84, 868);

  // Driver / Team strip
  ctx.fillStyle = data.teamColor;
  ctx.fillRect(88, 916, 16, 98);
  ctx.fillStyle = "#f3eedc";
  ctx.font = '700 54px "Barlow Condensed", "Arial Narrow", sans-serif';
  ctx.fillText(data.playerName, 124, 968);
  ctx.fillStyle = "rgba(243, 238, 220, 0.78)";
  ctx.font = '700 30px "Barlow Condensed", "Arial Narrow", sans-serif';
  const subParts = [`#${data.teamNumber} ${data.teamName}`];
  if (data.weekKey) subParts.push(`ETAPA ${data.weekKey}`);
  if (data.bestLapText) subParts.push(`MELHOR VOLTA ${data.bestLapText}`);
  ctx.fillText(subParts.join("  ·  "), 124, 1006);

  // Sector splits (if present)
  if (data.sectors.length > 0) {
    const colW = (CARD_W - 176 - 24) / 3;
    data.sectors.forEach(([label, ms], idx) => {
      const bx = 88 + idx * (colW + 12);
      ctx.fillStyle = "rgba(243, 238, 220, 0.08)";
      ctx.fillRect(bx, 1054, colW, 100);
      ctx.fillStyle = "#ffb808";
      ctx.fillRect(bx, 1054, colW, 5);
      ctx.fillStyle = "rgba(243, 238, 220, 0.65)";
      ctx.font = '700 24px "Barlow Condensed", "Arial Narrow", sans-serif';
      ctx.fillText(label, bx + 20, 1092);
      ctx.fillStyle = "#f3eedc";
      ctx.font = '700 42px "Barlow Condensed", "Arial Narrow", sans-serif';
      ctx.fillText(`${(ms / 1000).toFixed(3)}s`, bx + 20, 1138);
    });
  }

  // Footer CTA
  ctx.fillStyle = "#ffb808";
  ctx.fillRect(88, 1196, CARD_W - 176, 2);
  ctx.fillStyle = "#f3eedc";
  ctx.font = '700 28px "Barlow Condensed", "Arial Narrow", sans-serif';
  ctx.textAlign = "left";
  ctx.fillText("DESAFIE ESTE TEMPO NO NAVEGADOR", 88, 1242);
  ctx.fillStyle = "rgba(243, 238, 220, 0.72)";
  ctx.font = '600 24px "Barlow Condensed", "Arial Narrow", sans-serif';
  ctx.fillText(data.hostLabel, 88, 1278);
}

export async function generateResultCardBlob(options) {
  const canvas = document.createElement("canvas");
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas_unavailable");
  const data = buildResultCardData(options);
  drawResultCard(ctx, data, options?.track);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("png_export_failed");
  return { blob, filename: formatResultCardFilename(data), data };
}

export async function shareOrDownloadResultCard(options) {
  const { blob, filename, data } = await generateResultCardBlob(options);
  const shareText = `SECTOR 26 · ${data.trackName} — ${data.primaryTimeText} (${data.positionBadge})`;
  const shareUrl = options?.challengeUrl || COMMUNITY_LINKS.gameUrl;

  if (typeof File !== "undefined" && typeof navigator !== "undefined" && navigator.canShare) {
    try {
      const file = new File([blob], filename, { type: "image/png" });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: "SECTOR 26",
          text: shareText,
          url: shareUrl,
          files: [file],
        });
        return { method: "shared", filename };
      }
    } catch (err) {
      if (err?.name === "AbortError") {
        return { method: "cancelled", filename };
      }
    }
  }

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
