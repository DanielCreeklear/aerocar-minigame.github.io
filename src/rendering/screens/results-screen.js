import { formatTime } from "../../utils/math.js";
import { R } from "./theme.js";
import {
  bottomBar,
  csz,
  drawNewEntryRow,
  drawRankList,
  drawResultRows,
  drawSmallButton,
  sectionHeader,
} from "./components.js";

function drawFinish(ctx, x, y, width, rowH, state) {
  const rows = state.classification;
  const step = (4 * (rowH + 4)) / rows.length;
  ctx.save();
  ctx.textBaseline = "middle";
  ctx.font = "700 " + Math.min(18, step * 0.75) + "px " + R.font;
  rows.forEach((car, i) => {
    const line = y + step * (i + 0.5);
    const gap =
      car.finishTime != null
        ? ((car.finishTime - state.finalTime) / 1000).toFixed(2) + " s"
        : "~ +" +
          ((state.currentZ - car.raceDistance) / (60 * Math.max(car.speed, 8))).toFixed(2) +
          " s";
    ctx.fillStyle = car.number ? R.textHeader : R.gold;
    ctx.textAlign = "left";
    ctx.fillText(i + 1 + "   " + (car.number ? "#" + car.number : "VOCÊ"), x, line);
    ctx.textAlign = "center";
    ctx.fillText(state.cup.points[car.number] + " pts", x + width * 0.46, line, width * 0.24);
    ctx.textAlign = "right";
    ctx.fillText(car.number ? gap : formatTime(state.finalTime), x + width, line, width * 0.39);
  });
  ctx.restore();
}

function drawGameOverScreen(ctx, w, h, gameState) {
  const isPortrait = h > w;
  const age = gameState ? gameState.screenAge || 0 : 0;
  const fade = Math.min(1, age / 0.6);
  const blink = Math.sin(age * Math.PI * 1.4) > 0;
  const finalTime = (gameState && gameState.finalTime) || 0;
  const finalPosition = gameState?.finalPosition || 1;
  const place = `${finalPosition}º LUGAR`;
  const rankings = (gameState && gameState.rankings) || [];
  const phase = (gameState && gameState.rankingPhase) || "results";
  const hlIdx = gameState ? (gameState.newEntryIndex != null ? gameState.newEntryIndex : -1) : -1;
  const pending = (gameState && gameState.pendingName) || "";
  const isEntering = phase === "entering";
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  ctx.globalAlpha = fade;
  ctx.fillStyle = R.bg;
  ctx.fillRect(0, 0, w, h);
  const pad = Math.max(20, w * 0.05);
  if (isPortrait) {
    const headSz = csz(w, 0.09, 24, 44);
    ctx.fillStyle = R.textHeader;
    ctx.font = `700 ${headSz}px ${R.font}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(place, pad, h * 0.1);
    sectionHeader(ctx, pad, h * 0.13, w - pad * 2, "TEMPO TOTAL");
    const timeSz = csz(w, 0.11, 36, 64);
    ctx.fillStyle = R.gold;
    ctx.font = `700 ${timeSz}px ${R.font}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(formatTime(finalTime), pad, h * 0.13 + 14 + timeSz);
    const rkY = h * 0.36;
    sectionHeader(ctx, pad, rkY, w - pad * 2, isEntering ? "CHEGADA" : "RANKING");
    const rkAvail = h - 40 - (rkY + 14) - 8;
    const rowH = Math.max(24, Math.min(34, rkAvail / 5 - 4));
    const rkStart = rkY + 14;
    if (isEntering) {
      drawFinish(ctx, pad, rkStart, w - pad * 2, rowH, gameState);
      drawNewEntryRow(
        ctx,
        pad,
        rkStart + 4 * (rowH + 4),
        w - pad * 2,
        rowH,
        finalTime,
        pending,
        blink,
      );
    } else {
      drawResultRows(ctx, pad, rkStart, w - pad * 2, rowH, rankings, 5, hlIdx);
    }
  } else {
    const divX = Math.round(w * 0.5);
    const leftW = divX - pad - 16;
    const rightX = divX + 20;
    const rightW = w - rightX - pad;
    ctx.strokeStyle = R.textHeader;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(divX, pad);
    ctx.lineTo(divX, h - 48);
    ctx.stroke();
    const headSz = csz(leftW, 0.18, 24, 52);
    ctx.fillStyle = R.textHeader;
    ctx.font = `700 ${headSz}px ${R.font}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillText("RACE", pad, h * 0.22);
    ctx.fillText(place, pad, h * 0.22 + headSz * 1.1);
    sectionHeader(ctx, pad, h * 0.56, leftW, "TEMPO TOTAL");
    const timeSz = csz(leftW, 0.14, 32, 60);
    ctx.fillStyle = R.gold;
    ctx.font = `700 ${timeSz}px ${R.font}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(formatTime(finalTime), pad, h * 0.56 + 14 + timeSz);
    sectionHeader(ctx, rightX, pad + 8, rightW, isEntering ? "CHEGADA" : "RANKING");
    const rkAvail = h - 40 - (pad + 22) - 8;
    const rowH = Math.max(24, Math.min(42, rkAvail / 5 - 4));
    const rkStart = pad + 22;
    if (isEntering) {
      drawFinish(ctx, rightX, rkStart, rightW, rowH, gameState);
      drawNewEntryRow(
        ctx,
        rightX,
        rkStart + 4 * (rowH + 4),
        rightW,
        rowH,
        finalTime,
        pending,
        blink,
      );
    } else {
      drawResultRows(ctx, rightX, rkStart, rightW, rowH, rankings, 5, hlIdx);
    }
  }
  const cup = gameState.cup;
  const title = cup.round === 3 ? "FINAL" : cup.round + "/3";
  ctx.fillStyle = R.gold;
  ctx.font = "700 " + Math.min(18, h * 0.036) + "px " + R.font;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(
    "COPA " + title + "   " + gameState.cupPlace + "º   " + cup.points[0] + " PTS",
    pad,
    isPortrait ? h * 0.31 : h - 59,
    isPortrait ? w - pad * 2 : w / 2 - pad - 18,
  );
  bottomBar(ctx, w, h, []);
  const footerY = h - 20;
  ctx.font = `700 ${Math.max(11, Math.min(14, w * 0.03))}px ${R.font}`;
  ctx.textBaseline = "middle";
  ctx.fillStyle = R.textHeader;
  ctx.textAlign = "left";
  ctx.fillText(isEntering ? "↵ SALVAR NOME" : "RESULTADO SALVO", 20, footerY);
  ctx.fillStyle = R.gold;
  ctx.textAlign = "right";
  ctx.fillText(cup.round === 3 ? "NOVA COPA" : "REVANCHE  ›", w - 20, footerY);
  ctx.restore();
}

function getLeaderboardLayout(w, h, rankingCount) {
  const isPortrait = h > w;
  const pad = Math.max(20, w * 0.05);
  const titleSz = csz(w, 0.06, 18, 36);
  const ctrlBtnW = Math.min(72, Math.round(w * 0.14));
  const ctrlBtnH = isPortrait ? 24 : 18;
  const lineY = pad + titleSz + 6;
  const nextBtnX = w - pad - ctrlBtnW;
  const prevBtnX = nextBtnX - (ctrlBtnW + 6);
  const ctrlBtnY = Math.round(lineY + 6);
  const topY = pad + titleSz + ctrlBtnH + 18;
  const availH = h - topY - 40 - pad;
  const minRowH = isPortrait ? 22 : 20;
  const maxRowH = isPortrait ? 44 : 40;
  const rowH = Math.max(minRowH, Math.min(maxRowH, Math.round(availH / 8)));
  const pageSize = Math.max(1, Math.floor(availH / (rowH + 4)));
  const pageCount = Math.max(1, Math.ceil((rankingCount || 0) / pageSize));
  return {
    pad,
    titleSz,
    ctrlBtnW,
    ctrlBtnH,
    prevBtnX,
    nextBtnX,
    ctrlBtnY,
    topY,
    rowH,
    pageSize,
    pageCount,
  };
}

function drawLeaderboardScreen(ctx, w, h, gameState) {
  const age = gameState ? gameState.screenAge || 0 : 0;
  const fade = Math.min(1, age / 0.5);
  const rankings = (gameState && gameState.rankings) || [];
  const page =
    gameState && typeof gameState.leaderboardPage === "number" ? gameState.leaderboardPage : 0;
  const layout = getLeaderboardLayout(w, h, rankings.length);
  const {
    pad,
    titleSz,
    ctrlBtnW,
    ctrlBtnH,
    prevBtnX,
    nextBtnX,
    ctrlBtnY,
    topY,
    rowH,
    pageSize,
    pageCount,
  } = layout;
  ctx.save();
  ctx.globalAlpha = fade;
  ctx.fillStyle = R.bg;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = R.textHeader;
  ctx.font = `700 ${titleSz}px ${R.font}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillText("RANKING", pad, pad + titleSz);
  ctx.strokeStyle = R.textHeader;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(pad, pad + titleSz + 6);
  ctx.lineTo(w - pad, pad + titleSz + 6);
  ctx.stroke();

  const curPage = Math.max(0, Math.min(page, pageCount - 1));
  const showPagingControls = rankings.length > pageSize;
  if (showPagingControls) {
    drawSmallButton(ctx, prevBtnX, ctrlBtnY, ctrlBtnW, ctrlBtnH, "ANT", false);
    drawSmallButton(ctx, nextBtnX, ctrlBtnY, ctrlBtnW, ctrlBtnH, "PROX", false);
  }

  const offset = curPage * pageSize;
  drawRankList(ctx, pad, topY, w - pad * 2, rowH, rankings, pageSize, offset);

  bottomBar(ctx, w, h, [{ icon: "ESC", label: "VOLTAR" }]);
  ctx.restore();
}

export { drawGameOverScreen, drawLeaderboardScreen, getLeaderboardLayout };
