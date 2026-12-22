import * as THREE from "three";
import { TRACK_ADS } from "../config/track-ads.js";
import { sampleTrackAtS } from "../tracks/geometry.js";

const SLOTS = [
  { progress: 0.14, side: 1 },
  { progress: 0.34, side: -1 },
  { progress: 0.57, side: 1 },
  { progress: 0.79, side: -1 },
];

function createAdTexture(ad) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#1b1c20";
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = "#ffb808";
  ctx.fillRect(0, 0, 512, 9);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "italic 700 56px Barlow Condensed, sans-serif";
  ctx.fillStyle = "#f3eedc";
  ctx.fillText(ad?.label || "SECTOR 26", 256, 70, 475);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  if (ad?.image) {
    const image = new Image();
    image.onload = () => {
      ctx.fillStyle = "#1b1c20";
      ctx.fillRect(0, 0, 512, 128);
      const scale = Math.min(500 / image.width, 112 / image.height);
      const w = image.width * scale;
      const h = image.height * scale;
      ctx.drawImage(image, (512 - w) / 2, (128 - h) / 2, w, h);
      texture.needsUpdate = true;
    };
    image.src = import.meta.env.BASE_URL + ad.image.replace(/^\/+/, "");
  }
  return texture;
}

export function addTrackAds(group, track) {
  SLOTS.forEach(({ progress, side }, slot) => {
    const ad = TRACK_ADS.find((entry) => entry.trackId === track.id && entry.slot === slot);
    const sample = sampleTrackAtS(track, track.length * progress);
    const runoff = side < 0 ? sample.runoffLeft : sample.runoffRight;
    const distance = side * (sample.width / 2 + 1.4 + runoff + 2.8);
    const board = new THREE.Mesh(
      new THREE.PlaneGeometry(9, 2.25),
      new THREE.MeshBasicMaterial({ map: createAdTexture(ad), side: THREE.DoubleSide }),
    );
    board.position.set(
      sample.position.x + sample.right.x * distance,
      sample.position.y + 2.3,
      sample.position.z + sample.right.z * distance,
    );
    board.rotation.y = Math.atan2(sample.right.x, sample.right.z);
    group.add(board);
  });
}
