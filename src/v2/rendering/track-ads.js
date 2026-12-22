import * as THREE from "three";
import { TRACK_ADS } from "../config/track-ads.js";
import { sampleTrackAtS } from "../tracks/geometry.js";

const SLOTS = [
  { progress: 0.14, side: 1 },
  { progress: 0.34, side: -1 },
  { progress: 0.57, side: 1 },
  { progress: 0.86, side: -1 },
];

const LIGHT_CLEARANCE = 26;
const APPROACH_ANGLE = 0.32;

export function isNearTrackAd(track, distance, side) {
  return SLOTS.some((slot) => {
    if (slot.side !== side) return false;
    const adDistance = track.length * slot.progress;
    const directDistance = Math.abs(distance - adDistance);
    const wrappedDistance = Math.min(directDistance, track.length - directDistance);
    return wrappedDistance < LIGHT_CLEARANCE;
  });
}

function createAdTexture(ad) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = ad?.background || "#1b1c20";
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = ad?.accent || "#ffb808";
  ctx.fillRect(0, 0, 512, 9);
  // Geometric marks remain legible at racing speed.
  ctx.save();
  ctx.translate(66, 68);
  ctx.fillStyle = ad?.accent || "#ffb808";
  ctx.strokeStyle = ctx.fillStyle;
  ctx.lineWidth = 9;
  if (ad?.symbol === "chevron") {
    ctx.beginPath();
    ctx.moveTo(-29, -22);
    ctx.lineTo(0, 24);
    ctx.lineTo(29, -22);
    ctx.lineTo(15, -22);
    ctx.lineTo(0, 2);
    ctx.lineTo(-15, -22);
    ctx.closePath();
    ctx.fill();
  } else if (ad?.symbol === "sun") {
    ctx.beginPath();
    ctx.arc(0, 0, 23, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = ad.background;
    ctx.fillRect(-30, 2, 60, 5);
    ctx.fillRect(-30, 13, 60, 5);
  } else if (ad?.symbol === "wave") {
    for (const y of [-14, 2, 18]) {
      ctx.beginPath();
      ctx.moveTo(-28, y);
      ctx.bezierCurveTo(-13, y - 13, 0, y + 13, 15, y);
      ctx.lineTo(28, y);
      ctx.stroke();
    }
  } else if (ad?.symbol === "drop") {
    ctx.beginPath();
    ctx.moveTo(0, -31);
    ctx.bezierCurveTo(38, 8, 27, 30, 0, 30);
    ctx.bezierCurveTo(-27, 30, -38, 8, 0, -31);
    ctx.fill();
  }
  ctx.restore();

  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.font = "italic 700 62px Barlow Condensed, sans-serif";
  ctx.fillStyle = ad?.foreground || "#f3eedc";
  ctx.fillText(ad?.label || "SECTOR 26", 118, ad?.subtitle ? 57 : 70, 377);
  if (ad?.subtitle) {
    ctx.font = "700 16px sans-serif";
    ctx.fillText(ad.subtitle, 120, 105, 375);
  }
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
    const ad =
      TRACK_ADS.find((entry) => entry.trackId === track.id && entry.slot === slot) ??
      TRACK_ADS.find((entry) => entry.trackId === "*" && entry.slot === slot);
    const sample = sampleTrackAtS(track, track.length * progress);
    const runoff = side < 0 ? sample.runoffLeft : sample.runoffRight;
    // Place the face just behind the barrier and in front of the lamp posts.
    const distance = side * (sample.width / 2 + 1.4 + runoff + 0.35);
    const board = new THREE.Mesh(
      new THREE.PlaneGeometry(9, 2.25),
      new THREE.MeshBasicMaterial({ map: createAdTexture(ad), side: THREE.DoubleSide }),
    );
    board.position.set(
      sample.position.x + sample.right.x * distance,
      sample.position.y + 2.3,
      sample.position.z + sample.right.z * distance,
    );
    // Face into the track and slightly toward cars approaching the board.
    const inward = side > 0 ? -1 : 1;
    const facingX = inward * sample.right.x * Math.cos(APPROACH_ANGLE) -
      sample.tangent.x * Math.sin(APPROACH_ANGLE);
    const facingZ = inward * sample.right.z * Math.cos(APPROACH_ANGLE) -
      sample.tangent.z * Math.sin(APPROACH_ANGLE);
    board.rotation.y = Math.atan2(facingX, facingZ);
    group.add(board);
  });
}
