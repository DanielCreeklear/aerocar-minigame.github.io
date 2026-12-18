import "./landing.css";
import { Track } from "./entities/track.js";
import { TRACK_SEED, TOTAL_SEGMENTS } from "./constants/index.js";
import { drawMinimap } from "./rendering/screen-renderer.js";

const playButton = document.getElementById("play-btn");
if (playButton) playButton.href = `${import.meta.env.BASE_URL}play/`;

const podcastLink = document.getElementById("spotify-link");
if (podcastLink) {
  podcastLink.href = "https://open.spotify.com/episode/5SRXstwZdXWuUTi51n6bDD";
}

const mapCanvas = document.getElementById("course-map");
if (mapCanvas) {
  const track = new Track();
  track.init(TOTAL_SEGMENTS, TRACK_SEED);

  const drawMap = () => {
    const bounds = mapCanvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;

    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    mapCanvas.width = Math.round(bounds.width * pixelRatio);
    mapCanvas.height = Math.round(bounds.height * pixelRatio);
    const ctx = mapCanvas.getContext("2d");
    if (!ctx) return;

    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    drawMinimap(ctx, 0, 0, bounds.width, bounds.height, track);
  };

  drawMap();
  if ("ResizeObserver" in window) {
    new ResizeObserver(drawMap).observe(mapCanvas);
  } else {
    window.addEventListener("resize", drawMap);
  }
}

const podcastEmbed = document.getElementById("spotify-embed");
if (podcastEmbed && podcastEmbed.dataset.src) {
  const loadPodcast = () => {
    const iframe = document.createElement("iframe");
    iframe.src = podcastEmbed.dataset.src;
    iframe.title = "Episódio do podcast do projeto Apex Type Z";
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
