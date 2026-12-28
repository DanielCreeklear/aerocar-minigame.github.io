import "./landing.css";
import { RACE_DEFAULTS } from "./v2/config/rules.js";
import { createTrack } from "./v2/tracks/index.js";
import { TEAMS } from "./v2/config/palette.js";
import { createTeamMark, styleTeamWordmark } from "./v2/art/team-marks.js";
import { createTeamPortrait } from "./v2/ui/team-portrait.js";

const landingUrl = new URL(window.location.href);
if (landingUrl.searchParams.get("c")) {
  const raceUrl = new URL("./race/", landingUrl);
  raceUrl.search = landingUrl.search;
  raceUrl.hash = landingUrl.hash;
  window.location.replace(raceUrl);
}

const baseUrl = import.meta.env.BASE_URL;
const play3dUrl = `${baseUrl}race/`;
const play2dUrl = `${baseUrl}play/`;

for (const id of ["play-btn", "header-play-3d"]) {
  const el = document.getElementById(id);
  if (el) el.href = play3dUrl;
}
for (const id of ["play-classic-btn", "header-play-2d"]) {
  const el = document.getElementById(id);
  if (el) el.href = play2dUrl;
}

const podcastLink = document.getElementById("spotify-link");
if (podcastLink) {
  podcastLink.href = "https://open.spotify.com/episode/5SRXstwZdXWuUTi51n6bDD";
}

const lineup = document.getElementById("team-lineup");
if (lineup) {
  for (const team of [...TEAMS].sort((a, b) => a.number.localeCompare(b.number))) {
    const item = document.createElement("li");
    const caption = document.createElement("div");
    const number = document.createElement("span");
    number.className = "team-lineup-number";
    number.textContent = team.number;
    const name = document.createElement("strong");
    name.textContent = team.name;
    styleTeamWordmark(name, team.id);
    caption.append(createTeamMark(team.id), number, name);
    item.append(createTeamPortrait(team, { decorative: true }), caption);
    lineup.append(item);
  }
}

function drawAuroraPosterMap(canvas, track) {
  const bounds = canvas.getBoundingClientRect();
  if (!bounds.width || !bounds.height || !track?.samples?.length) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(bounds.width * dpr);
  canvas.height = Math.round(bounds.height * dpr);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const w = bounds.width;
  const h = bounds.height;
  ctx.clearRect(0, 0, w, h);

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const s of track.samples) {
    minX = Math.min(minX, s.position.x);
    maxX = Math.max(maxX, s.position.x);
    minZ = Math.min(minZ, s.position.z);
    maxZ = Math.max(maxZ, s.position.z);
  }

  const padX = 16;
  const padY = 12;
  const spanX = Math.max(1, maxX - minX);
  const spanZ = Math.max(1, maxZ - minZ);
  const scale = Math.min((w - padX * 2) / spanX, (h - padY * 2) / spanZ);
  const offsetX = (w - spanX * scale) * 0.5;
  const offsetY = (h - spanZ * scale) * 0.5;
  const toPt = (p) => ({
    x: offsetX + (p.x - minX) * scale,
    y: offsetY + (p.z - minZ) * scale,
  });

  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.beginPath();
  for (let i = 0; i < track.samples.length; i += 3) {
    const pt = toPt(track.samples[i].position);
    if (i === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  }
  ctx.closePath();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
  ctx.lineWidth = 6;
  ctx.stroke();

  ctx.strokeStyle = "#fdb80b";
  ctx.lineWidth = 2.6;
  ctx.stroke();

  // Sector boundaries and start/finish beacon matching RRT4 info strip
  for (const frac of [0.33, 0.58]) {
    const sample = track.samples[Math.floor(track.samples.length * frac)];
    if (!sample) continue;
    const pt = toPt(sample.position);
    ctx.fillStyle = "#fff4d9";
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 2.8, 0, Math.PI * 2);
    ctx.fill();
  }

  const startPt = toPt(track.samples[0].position);
  ctx.fillStyle = "#fff4d9";
  ctx.fillRect(startPt.x - 4, startPt.y - 4, 8, 8);
  ctx.fillStyle = "#e52222";
  ctx.fillRect(startPt.x - 2, startPt.y - 2, 4, 4);
}

const mapCanvas = document.getElementById("course-map");
if (mapCanvas) {
  const auroraTrack = createTrack(RACE_DEFAULTS.trackId);
  const redraw = () => drawAuroraPosterMap(mapCanvas, auroraTrack);
  redraw();
  if ("ResizeObserver" in window) {
    new ResizeObserver(redraw).observe(mapCanvas);
  } else {
    window.addEventListener("resize", redraw);
  }
}

const podcastEmbed = document.getElementById("spotify-embed");
if (podcastEmbed && podcastEmbed.dataset.src) {
  const loadPodcast = () => {
    const iframe = document.createElement("iframe");
    iframe.src = podcastEmbed.dataset.src;
    iframe.title = "Episódio do podcast do projeto SECTOR 26";
    iframe.loading = "lazy";
    iframe.allow = "autoplay; encrypted-media; clipboard-write; fullscreen; picture-in-picture";
    podcastEmbed.replaceChildren(iframe);
  };

  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          loadPodcast();
          observer.disconnect();
        }
      },
      { rootMargin: "160px" },
    );
    observer.observe(podcastEmbed);
  } else {
    loadPodcast();
  }
}
