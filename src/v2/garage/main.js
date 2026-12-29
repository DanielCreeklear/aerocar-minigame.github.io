import "@fontsource/barlow-condensed/600.css";
import "@fontsource/barlow-condensed/700.css";
import "@fontsource/barlow-condensed/700-italic.css";
import "./style.css";
import { createTeamMark } from "../art/team-marks.js";
import { TEAMS } from "../config/palette.js";
import {
  PAINTS,
  PILOTS,
  STRATEGIES,
  eventProgress,
  garageShareUrl,
  normalizeGarage,
  readSharedGarage,
  simulateGarageEvent,
} from "./event.js";
import { createEventMap } from "./track-map.js";

const byId = (id) => document.getElementById(id);
const STORAGE_KEY = "sector26.garage.v1";
const form = byId("garage");
const teamSelect = byId("team");
const paints = byId("paints");
const slots = byId("driver-slots");
const previewEl = byId("car-preview");
const fallback = byId("car-fallback");
const event = byId("event");
const eventTitle = byId("event-title");
const standings = byId("standings");
const playback = byId("playback");
const drawMap = createEventMap(byId("map"));
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
let garage = readSharedGarage(new URLSearchParams(location.search)) ?? readLocalGarage();
let preview;
let playbackFrame = 0;
let session;

function readLocalGarage() {
  try {
    return normalizeGarage(JSON.parse(localStorage.getItem(STORAGE_KEY)));
  } catch {
    return normalizeGarage();
  }
}

function saveGarage() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(garage));
  } catch {
    // Storage restrictions still allow this session to be played and shared.
  }
  if (new URLSearchParams(location.search).has("team")) {
    history.replaceState(null, "", garageShareUrl(location.href, garage));
  }
}

function selectedPaint() {
  return PAINTS.find(({ id }) => id === garage.paint).color;
}

function selectedTeam() {
  return TEAMS.find(({ id }) => id === garage.team);
}

function drawFallback(team, paint) {
  const ctx = fallback.getContext("2d");
  ctx.clearRect(0, 0, fallback.width, fallback.height);
  ctx.save();
  ctx.translate(320, 186);
  ctx.rotate(-0.23);
  ctx.fillStyle = "#090b0b";
  for (const x of [-116, 78]) {
    for (const y of [-68, 38]) {
      ctx.beginPath();
      ctx.roundRect(x, y, 43, 30, 5);
      ctx.fill();
    }
  }
  ctx.fillStyle = "#3e4444";
  ctx.fillRect(-101, -48, 14, 96);
  ctx.fillRect(94, -52, 13, 104);
  ctx.fillStyle = paint ?? `#${team.primary.toString(16).padStart(6, "0")}`;
  ctx.beginPath();
  for (const [x, y] of [
    [-130, -8],
    [-49, -14],
    [-22, -43],
    [51, -37],
    [98, -12],
    [98, 12],
    [51, 37],
    [-22, 43],
    [-49, 14],
    [-130, 8],
  ]) {
    ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#ffffff6b";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = "#151918";
  ctx.beginPath();
  ctx.ellipse(-7, 0, 25, 13, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#f5efdf";
  ctx.font = "700 18px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(team.number, 36, 6);
  ctx.restore();
}

function updatePaint() {
  const team = selectedTeam();
  const color = selectedPaint();
  const paint = PAINTS.find(({ id }) => id === garage.paint);
  byId("team-number").textContent = `#${team.number}`;
  byId("team-mark").replaceChildren(createTeamMark(team.id));
  byId("paint-name").textContent = paint.name;
  paints
    .querySelector('[value="team"]')
    .parentElement.style.setProperty("--paint", `#${team.primary.toString(16).padStart(6, "0")}`);
  drawFallback(team, color);
  preview?.paint(team.id, color);
}

function showFallback() {
  preview = undefined;
  previewEl.hidden = true;
  fallback.hidden = false;
}

function pilotFields(slot, index) {
  const group = document.createElement("fieldset");
  group.className = "driver";
  group.innerHTML = `
    <legend>Piloto ${index + 1}</legend>
    <div class="driver-fields">
      <div>
        <label for="pilot-${index}">Nome</label>
        <select id="pilot-${index}" name="pilot-${index}"></select>
        <p class="driver-skill"></p>
      </div>
      <div>
        <label for="strategy-${index}">Estratégia</label>
        <select id="strategy-${index}" name="strategy-${index}"></select>
      </div>
    </div>
    <p class="strategy-tip"></p>`;
  const pilot = group.querySelector(`#pilot-${index}`);
  const strategy = group.querySelector(`#strategy-${index}`);
  pilot.replaceChildren(...PILOTS.map(({ name, id }) => new Option(name, id)));
  strategy.replaceChildren(...STRATEGIES.map(({ name, id }) => new Option(name, id)));
  pilot.value = slot.pilot;
  strategy.value = slot.strategy;
  return group;
}

function updateDrivers() {
  garage.drivers.forEach(({ pilot, strategy }, index) => {
    const otherPilot = garage.drivers[1 - index].pilot;
    const select = byId(`pilot-${index}`);
    for (const option of select.options) option.disabled = option.value === otherPilot;
    slots.children[index].querySelector(".driver-skill").textContent = PILOTS.find(
      ({ id }) => id === pilot,
    ).skill;
    slots.children[index].querySelector(".strategy-tip").textContent = STRATEGIES.find(
      ({ id }) => id === strategy,
    ).tip;
  });
}

teamSelect.replaceChildren(
  ...TEAMS.map(({ name, number, id }) => new Option(`#${number} · ${name}`, id)),
);
teamSelect.value = garage.team;
for (const { id, color, name } of PAINTS) {
  const label = document.createElement("label");
  label.className = "paint";
  if (color) label.style.setProperty("--paint", color);
  const radio = document.createElement("input");
  Object.assign(radio, { type: "radio", name: "paint", value: id, checked: id === garage.paint });
  const swatch = document.createElement("span");
  swatch.className = "swatch";
  const accessibleName = document.createElement("span");
  accessibleName.className = "sr-only";
  accessibleName.textContent = name;
  label.title = name;
  label.append(radio, swatch, accessibleName);
  paints.append(label);
}

garage.drivers.forEach((slot, index) => slots.append(pilotFields(slot, index)));
updateDrivers();
updatePaint();
if (byId("car-stage").clientWidth && "WebGL2RenderingContext" in window) {
  import("./car-preview.js")
    .then(({ createCarPreview }) => {
      preview = createCarPreview(previewEl, showFallback);
      previewEl.hidden = false;
      updatePaint();
      fallback.hidden = true;
    })
    .catch(showFallback);
}

form.addEventListener("change", ({ target }) => {
  const oldTeam = garage.team;
  const oldPaint = garage.paint;
  const data = new FormData(form);
  garage = normalizeGarage({
    team: data.get("team"),
    paint: data.get("paint"),
    drivers: [0, 1].map((index) => ({
      pilot: data.get(`pilot-${index}`),
      strategy: data.get(`strategy-${index}`),
    })),
  });
  if (oldTeam !== garage.team || oldPaint !== garage.paint) updatePaint();
  if (target.name.startsWith("pilot-") || target.name.startsWith("strategy-")) updateDrivers();
  byId("share-fallback").hidden = true;
  byId("share-status").textContent = "";
  saveGarage();
});

byId("share").addEventListener("click", async () => {
  const url = garageShareUrl(location.href, garage);
  const status = byId("share-status");
  try {
    if (navigator.share) {
      await navigator.share({ title: "Minha equipe no Sector 26", url });
      return;
    }
  } catch (error) {
    if (error.name === "AbortError") return;
  }
  try {
    await navigator.clipboard.writeText(url);
    status.classList.remove("sr-only");
    status.textContent = "Link da equipe copiado.";
  } catch {
    const input = byId("share-link");
    input.value = url;
    byId("share-fallback").hidden = false;
    input.select();
  }
});

function formatTime(seconds) {
  const millis = Math.round(seconds * 1000);
  const minutes = Math.floor(millis / 60000);
  const remainder = ((millis % 60000) / 1000).toFixed(3).padStart(6, "0");
  return `${minutes}:${remainder.replace(".", ",")}`;
}

function liveOrder() {
  return session.results
    .map((entrant) => ({
      entrant,
      progress: eventProgress(entrant, session.elapsed),
    }))
    .sort(
      (a, b) =>
        b.progress - a.progress ||
        (a.progress === 6 ? a.entrant.time - b.entrant.time : a.entrant.grid - b.entrant.grid),
    );
}

function drawEvent() {
  const entries = liveOrder();
  drawMap(entries, session.paint);
  if (session.elapsed - session.lastUpdate < 0.22 && session.elapsed < session.duration) return;
  session.lastUpdate = session.elapsed;
  const lap = Math.min(2, Math.floor(entries[0].progress / 3) + 1);
  byId("event-clock").textContent =
    session.elapsed >= session.duration
      ? formatTime(session.duration)
      : `Volta ${lap}/2 · ${formatTime(session.elapsed)}`;
  entries.forEach(({ entrant, progress }, index) => {
    const row = session.rows.get(entrant.id);
    row.querySelector(".place").textContent = index + 1;
    row.querySelector(".timing").textContent =
      progress === 6
        ? formatTime(entrant.time)
        : progress >= 1
          ? formatTime(entrant.splits[Math.floor(progress)])
          : "—";
    if (standings.children[index] !== row)
      standings.insertBefore(row, standings.children[index] ?? null);
  });
}

function endEvent({ focus = false } = {}) {
  cancelAnimationFrame(playbackFrame);
  session.elapsed = session.duration;
  session.running = false;
  drawEvent();
  byId("event-controls").hidden = true;
  byId("event-map").hidden = true;
  eventTitle.textContent = "Resultado da prova";
  const lines = session.results.flatMap((entrant, index) => {
    if (!entrant.own) return [];
    const strategy = STRATEGIES.find(({ id }) => id === entrant.strategy);
    const firstLap = entrant.splits[3];
    const secondLap = entrant.time - firstLap;
    const line = document.createElement("li");
    const name = document.createElement("strong");
    name.textContent = `${entrant.name} · P${entrant.grid + 1} → P${index + 1}`;
    const summary = document.createElement("p");
    summary.textContent = `${strategy.name}. Volta 1 em ${formatTime(firstLap)} e volta 2 em ${formatTime(secondLap)}.`;
    line.append(name, summary);
    return [line];
  });
  byId("debrief-list").replaceChildren(...lines);
  byId("debrief").hidden = false;
  if (focus) eventTitle.focus();
}

function tick(now) {
  if (session.lastFrame !== undefined) {
    session.elapsed += Math.min((now - session.lastFrame) / 1000, 0.25);
  }
  session.lastFrame = now;
  if (session.elapsed >= session.duration) {
    endEvent({ focus: byId("event-controls").contains(document.activeElement) });
    return;
  }
  if (!reducedMotion.matches || session.elapsed - session.lastUpdate >= 0.35) drawEvent();
  playbackFrame = requestAnimationFrame(tick);
}

function setPlayback(running) {
  cancelAnimationFrame(playbackFrame);
  session.running = running;
  session.lastFrame = undefined;
  playback.textContent = running ? "Pausar" : "Continuar";
  if (running) playbackFrame = requestAnimationFrame(tick);
}

form.addEventListener("submit", (e) => {
  e.preventDefault();
  saveGarage();
  const results = simulateGarageEvent(garage);
  session = {
    results,
    paint: selectedPaint(),
    duration: results.at(-1).time,
    elapsed: 0,
    lastUpdate: -1,
    rows: new Map(
      results.map((entrant) => {
        const row = document.createElement("li");
        row.classList.toggle("own", !!entrant.own);
        row.innerHTML =
          '<span class="place"></span><span class="entrant"></span><span class="timing"></span>';
        row.querySelector(".entrant").textContent = entrant.own
          ? `${entrant.name} (piloto ${entrant.grid})`
          : entrant.name;
        return [entrant.id, row];
      }),
    ),
  };
  standings.replaceChildren();
  form.hidden = true;
  byId("debrief").hidden = true;
  byId("event-controls").hidden = false;
  byId("event-map").hidden = false;
  eventTitle.textContent = "Prova simulada";
  event.hidden = false;
  drawEvent();
  eventTitle.focus();
  setPlayback(!reducedMotion.matches);
});

playback.addEventListener("click", () => setPlayback(!session.running));
byId("skip").addEventListener("click", () => endEvent({ focus: true }));
byId("edit").addEventListener("click", () => {
  event.hidden = true;
  form.hidden = false;
  teamSelect.focus();
});
