import { formatTime } from "../utils/math.js";
import { createDriverTag } from "./ui/driver-tag.js";
import { createTutorial } from "./game/tutorial.js";
import { createTutorialView } from "./ui/tutorial.js";
import "@fontsource/barlow-condensed/latin-700-italic.css";
import { bindShareDialog } from "./ui/share-dialog.js";
import { LocalStorageRankingRepository } from "../ranking/LocalStorageRankingRepository.js";
import { RankingService } from "../ranking/RankingService.js";
import {
  V2_3D_RANKING_KEY,
  V2_MIN_LAP_TIME_MS,
  sanitizeRankingName,
} from "../ranking/validation.js";
import { createEngineAudio } from "./audio/engine-audio.js";
import { buildGameLink } from "./config/community.js";
import {
  CURRENT_RULES_VERSION,
  LEGACY_SURFACE_RULES,
  RACE_DEFAULTS,
  VEHICLE_SPEC,
} from "./config/rules.js";
import { createGameLoop } from "./game/game-loop.js";
import { garagePaint, garageShareUrl, PILOTS, readSharedGarage } from "./garage/event.js";
import { createRaceSession } from "./game/session.js";
import { createInputController } from "./input/input.js";
import { createRemoteRankingClient } from "./ranking/remote-client.js";
import { REPLAY_CAMERAS } from "./rendering/camera-3d.js";
import { createRaceGraphics } from "./rendering/race-graphics.js";
import { createDrivingController } from "./game/driving-controller.js";
import { createReplayRecorder } from "./simulation/replay.js";
import { createVisualReplayBuffer } from "./simulation/visual-replay.js";
import {
  createAdaptivePaceRepository,
  createRecordsRepository,
  createSettingsRepository,
} from "./storage/repositories.js";
import { createTrack } from "./tracks/index.js";
import { sampleTrackAtS } from "./tracks/geometry.js";
import { VOLTA8_CONFIG } from "./config/volta8-anomalies.js";
import { createLiveCutState, getLiveCutHudModel, stepLiveCut } from "./simulation/live-cut.js";
import { createVolta8State, getVolta8VisualDirectives, stepVolta8 } from "./simulation/volta8.js";
import { createHud } from "./ui/hud.js";
import { createLiveCutHud } from "./ui/live-cut-hud.js";
import { createVolta8Hud } from "./ui/volta8-hud.js";
import { createRaceOverlays } from "./ui/overlays.js";
import { createStartMenu } from "./ui/start-menu.js";

function readPreference(key) {
  try {
    return globalThis.localStorage?.getItem(key);
  } catch {
    return null;
  }
}

/**
 * Composition root for the SECTOR 26 3D prototype.
 * Wires storage, track catalog, deterministic race session, renderer, audio, input, and UI.
 */
export function mountPrototypeApp(canvas) {
  const settingsRepo = createSettingsRepository();
  const recordsRepo = createRecordsRepository();
  const rankingRepo = new LocalStorageRankingRepository({
    storageKey: V2_3D_RANKING_KEY,
    minTimeMs: V2_MIN_LAP_TIME_MS,
  });
  const localRankingService = new RankingService(rankingRepo);
  const remoteRankingClient = createRemoteRankingClient();
  const replayRecorder = createReplayRecorder();
  const visualReplay = createVisualReplayBuffer();
  const REPLAY_SPEEDS = [0.5, 1, 2];
  let replayActive = false;
  let replayPaused = false;
  let replayTime = 0;
  let replayCamIndex = 0;
  let replaySpeedIndex = 1;
  const settings = settingsRepo.load().data;
  const pageParams = new URLSearchParams(globalThis.window?.location?.search ?? "");
  const garageEntry =
    pageParams.get("garage") === "1" && !pageParams.has("c") && !pageParams.has("challenge")
      ? readSharedGarage(pageParams)
      : null;
  const garagePilot =
    garageEntry &&
    PILOTS.find(({ id }) => id === garageEntry.drivers[garageEntry.pilotSeat - 1].pilot);
  const garageStatus = document.getElementById("menu-garage-status");
  let inputController = null;
  let activeRunToken = null;
  let activeDaily = null;
  let quickRestartPending = false;
  let activeRulesVersion = CURRENT_RULES_VERSION;
  let activeSeed = RACE_DEFAULTS.seed;
  const quickRestartButton = document.getElementById("btn-quick-restart");
  let lastVerifiedRunId = null;
  let lastFinishedLapMs = null;
  let lastVerifiedMeta = null;
  const shareDialog = bindShareDialog();

  const ttPanelEl = globalThis.document?.getElementById("tt-submit-panel");
  const ttStatusEl = globalThis.document?.getElementById("tt-submit-status");
  const ttNameInputEl = globalThis.document?.getElementById("tt-name-input");
  const ttSubmitBtnEl = globalThis.document?.getElementById("btn-tt-submit");
  const ttSubmitRowEl = globalThis.document?.getElementById("tt-submit-row");
  const rememberRankingEl = globalThis.document?.getElementById("tt-remember-ranking");
  const resultShareLabel = document.querySelector("#btn-share-result .rk-launch-label");
  const resultDetailsBtn = document.getElementById("btn-results-details");
  const tiltGaugeBtnEl = globalThis.document?.getElementById("tilt-gauge");
  const tiltGaugeLabelEl = globalThis.document?.getElementById("tilt-gauge-label");
  const showcaseCamLabelEl = globalThis.document?.getElementById("showcase-cam-label");
  const showcaseCircuitLabelEl = globalThis.document?.getElementById("showcase-circuit-label");
  let lastShowcaseCamLabel = "";
  let lastShowcaseCircuitLabel = "";
  const watchReplayBtnEl = globalThis.document?.getElementById("btn-watch-replay");
  const replayHudEl = globalThis.document?.getElementById("replay-hud");
  const replayCamLabelEl = globalThis.document?.getElementById("replay-cam-label");
  const replayExitBtnEl = globalThis.document?.getElementById("btn-replay-exit");
  const replayRecBtnEl = globalThis.document?.getElementById("btn-replay-rec");
  const replayHlBtnEl = globalThis.document?.getElementById("btn-replay-hl");
  const replayPlayBtnEl = globalThis.document?.getElementById("btn-replay-play");
  const replaySpeedBtnEl = globalThis.document?.getElementById("btn-replay-speed");
  const replayCamBtnEl = globalThis.document?.getElementById("btn-replay-cam");
  const replayTimeEl = globalThis.document?.getElementById("replay-time");
  const replayProgressTrackEl = globalThis.document?.getElementById("replay-progress-track");
  const replayProgressFillEl = globalThis.document?.getElementById("replay-progress-fill");
  const replayHlMarkerEl = globalThis.document?.getElementById("replay-hl-marker");
  let replayNeedsReset = false;
  let replayActiveSubCam = "";
  const REPLAY_SUBCAM_LABELS = {
    tv: "TV",
    wheel: "RODA",
    arm: "ARM",
    heli: "HELI",
    chase: "CHASE",
    onboard: "T-CAM",
  };

  const canRecordReplay =
    typeof globalThis.MediaRecorder !== "undefined" && typeof canvas?.captureStream === "function";
  if (replayRecBtnEl) replayRecBtnEl.hidden = !canRecordReplay;

  let replayRecorderObj = null;
  let replayRecordStream = null;
  let replayRecordChunks = [];
  let replayRecordMime = "";
  let replayIsRecording = false;
  let replaySaveOnStop = false;

  function pickReplayMimeType() {
    if (typeof globalThis.MediaRecorder?.isTypeSupported !== "function") return "";
    const candidates = [
      "video/mp4;codecs=avc1",
      "video/mp4",
      "video/webm;codecs=vp9",
      "video/webm;codecs=vp8",
      "video/webm",
    ];
    for (const mime of candidates) {
      if (globalThis.MediaRecorder.isTypeSupported(mime)) return mime;
    }
    return "";
  }

  function updateReplayRecButton() {
    if (!replayRecBtnEl) return;
    replayRecBtnEl.textContent = replayIsRecording ? "■ SALVAR" : "● REC";
    replayRecBtnEl.classList.toggle("is-recording", replayIsRecording);
    replayRecBtnEl.setAttribute("aria-pressed", String(replayIsRecording));
    replayRecBtnEl.setAttribute(
      "aria-label",
      replayIsRecording ? "Parar e baixar vídeo do replay" : "Gravar e baixar vídeo do replay",
    );
  }

  function stopReplayRecording(save = true) {
    replaySaveOnStop = save;
    if (replayRecorderObj && replayRecorderObj.state !== "inactive") {
      try {
        replayRecorderObj.stop();
      } catch {
        // ignore stop race
      }
    }
    if (replayRecordStream) {
      for (const trackItem of replayRecordStream.getTracks?.() || []) {
        trackItem.stop?.();
      }
      replayRecordStream = null;
    }
    replayIsRecording = false;
    updateReplayRecButton();
  }

  async function saveRecordedReplayBlob(blob, mime) {
    if (!blob || blob.size === 0) return;
    const ext = mime.includes("mp4") ? "mp4" : "webm";
    const filename = `sector26-replay-${track.id || "race"}.${ext}`;
    try {
      const file = new File([blob], filename, { type: blob.type || mime || `video/${ext}` });
      if (globalThis.navigator?.canShare?.({ files: [file] })) {
        await globalThis.navigator.share({ files: [file], title: "SECTOR 26 — Replay" });
        return;
      }
    } catch (err) {
      if (err?.name === "AbortError") return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  function toggleReplayRecording() {
    if (!replayActive || !canRecordReplay) return;
    if (replayIsRecording) {
      stopReplayRecording(true);
      return;
    }
    try {
      replayRecordMime = pickReplayMimeType();
      replayRecordStream = canvas.captureStream(30);
      replayRecordChunks = [];
      replaySaveOnStop = true;
      const options = replayRecordMime
        ? { mimeType: replayRecordMime, videoBitsPerSecond: 3_500_000 }
        : { videoBitsPerSecond: 3_500_000 };
      const mr = new globalThis.MediaRecorder(replayRecordStream, options);
      replayRecorderObj = mr;
      mr.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) replayRecordChunks.push(ev.data);
      };
      mr.onstop = () => {
        const shouldSave = replaySaveOnStop;
        const mime = replayRecordMime || mr.mimeType || "video/webm";
        const chunks = replayRecordChunks;
        replayRecordChunks = [];
        replayRecorderObj = null;
        if (shouldSave && chunks.length > 0) {
          void saveRecordedReplayBlob(new Blob(chunks, { type: mime }), mime);
        }
      };
      if (replayTime >= visualReplay.getDuration() - 0.5) replayTime = 0;
      replayPaused = false;
      mr.start(250);
      replayIsRecording = true;
      updateReplayRecButton();
      updateReplayHud();
    } catch {
      stopReplayRecording(false);
    }
  }

  function formatReplayClock(sec) {
    const safe = Math.max(0, Math.floor(sec || 0));
    const m = Math.floor(safe / 60);
    const s = safe % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  function updateReplayHud() {
    const duration = visualReplay.getDuration();
    const ratio = duration > 0 ? Math.min(1, Math.max(0, replayTime / duration)) : 0;
    if (replayProgressFillEl) replayProgressFillEl.style.width = `${(ratio * 100).toFixed(2)}%`;
    if (replayProgressTrackEl)
      replayProgressTrackEl.setAttribute("aria-valuenow", String(Math.round(ratio * 100)));
    if (replayHlMarkerEl) {
      const hlTime = visualReplay.getHighlightTime();
      if (duration > 3 && hlTime > 0.1) {
        const hlRatio = Math.min(1, Math.max(0, hlTime / duration));
        replayHlMarkerEl.style.left = `${(hlRatio * 100).toFixed(2)}%`;
        replayHlMarkerEl.hidden = false;
      } else {
        replayHlMarkerEl.hidden = true;
      }
    }
    if (replayTimeEl)
      replayTimeEl.textContent = `${formatReplayClock(replayTime)} / ${formatReplayClock(duration)}`;
    const cam = REPLAY_CAMERAS[replayCamIndex] || REPLAY_CAMERAS[0];
    const subLabel =
      cam.id === "director" && replayActiveSubCam && REPLAY_SUBCAM_LABELS[replayActiveSubCam]
        ? ` · ${REPLAY_SUBCAM_LABELS[replayActiveSubCam]}`
        : "";
    const pauseTag = replayPaused ? " · PAUSA" : "";
    if (replayCamLabelEl)
      replayCamLabelEl.textContent = `${cam.code} · ${cam.label}${subLabel}${pauseTag}`;
    if (replayPlayBtnEl) {
      replayPlayBtnEl.textContent = replayPaused ? "▶" : "II";
      replayPlayBtnEl.setAttribute("aria-pressed", String(replayPaused));
      replayPlayBtnEl.setAttribute("aria-label", replayPaused ? "Retomar replay" : "Pausar replay");
    }
  }

  function enterReplay() {
    if (!visualReplay.hasData()) return;
    replayActive = true;
    replayPaused = false;
    replayTime = 0;
    replayCamIndex = 0;
    replayNeedsReset = true;
    replayActiveSubCam = "";
    inputController?.releaseAllInputs();
    if (globalThis.document?.body) globalThis.document.body.dataset.replay = "true";
    replayHudEl?.classList.remove("hidden");
    updateReplayRecButton();
    updateReplayHud();
  }

  function exitReplay() {
    if (replayIsRecording) stopReplayRecording(false);
    if (!replayActive) return;
    replayActive = false;
    replayPaused = false;
    replayNeedsReset = false;
    replayActiveSubCam = "";
    if (globalThis.document?.body) delete globalThis.document.body.dataset.replay;
    replayHudEl?.classList.add("hidden");
  }

  function toggleReplayPlay() {
    if (!replayActive) return;
    replayPaused = !replayPaused;
    updateReplayHud();
  }

  function jumpToReplayHighlight() {
    if (!replayActive) return;
    replayTime = visualReplay.getHighlightTime();
    replayCamIndex = 0; // CAM 01 · DIRETOR
    replayPaused = false;
    replayNeedsReset = true;
    updateReplayHud();
  }

  function cycleReplayCamera() {
    if (!replayActive) return;
    replayCamIndex = (replayCamIndex + 1) % REPLAY_CAMERAS.length;
    replayActiveSubCam = "";
    updateReplayHud();
  }

  let replayScrubbing = false;
  function scrubReplayFromEvent(ev) {
    if (!replayActive || !replayProgressTrackEl) return;
    const rect = replayProgressTrackEl.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (ev.clientX - rect.left) / rect.width));
    replayTime = ratio * visualReplay.getDuration();
    replayNeedsReset = true;
    updateReplayHud();
  }
  function handleReplayScrubDown(ev) {
    if (!replayActive) return;
    replayScrubbing = true;
    replayProgressTrackEl?.setPointerCapture?.(ev.pointerId);
    scrubReplayFromEvent(ev);
  }
  function handleReplayScrubMove(ev) {
    if (!replayScrubbing) return;
    scrubReplayFromEvent(ev);
  }
  function handleReplayScrubUp() {
    replayScrubbing = false;
  }
  function handleReplayKeyDown(ev) {
    if (!replayActive || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const key = ev.key?.toLowerCase();
    if (key === " " || key === "k") {
      ev.preventDefault();
      toggleReplayPlay();
    } else if (key === "c") {
      ev.preventDefault();
      cycleReplayCamera();
    } else if (key === "h") {
      ev.preventDefault();
      jumpToReplayHighlight();
    } else if (key === "escape") {
      ev.preventDefault();
      exitReplay();
    }
  }

  watchReplayBtnEl?.addEventListener("click", enterReplay);
  replayExitBtnEl?.addEventListener("click", exitReplay);
  replayRecBtnEl?.addEventListener("click", toggleReplayRecording);
  replayHlBtnEl?.addEventListener("click", jumpToReplayHighlight);
  replayPlayBtnEl?.addEventListener("click", toggleReplayPlay);
  replayCamBtnEl?.addEventListener("click", cycleReplayCamera);
  replayProgressTrackEl?.addEventListener("pointerdown", handleReplayScrubDown);
  replayProgressTrackEl?.addEventListener("pointermove", handleReplayScrubMove);
  replayProgressTrackEl?.addEventListener("pointerup", handleReplayScrubUp);
  replayProgressTrackEl?.addEventListener("pointercancel", handleReplayScrubUp);
  globalThis.window?.addEventListener("keydown", handleReplayKeyDown);

  function handleQuickCalibrateTilt(ev) {
    ev?.preventDefault?.();
    ev?.stopPropagation?.();
    const ok = inputController?.calibrateGyro?.();
    try {
      globalThis.navigator?.vibrate?.(12);
    } catch {
      // ignore
    }
    if (tiltGaugeLabelEl) {
      tiltGaugeLabelEl.textContent = ok ? "CALIBRADO!" : "SEM SENSOR";
      tiltGaugeBtnEl?.classList.add("calibrated");
      setTimeout(() => {
        if (tiltGaugeLabelEl) tiltGaugeLabelEl.textContent = "INCLINAÇÃO · ZERO";
        tiltGaugeBtnEl?.classList.remove("calibrated");
      }, 900);
    }
  }
  tiltGaugeBtnEl?.addEventListener("pointerdown", handleQuickCalibrateTilt);

  const rankingConsentKey = "sector26.ranking.auto";
  const savedName = readPreference("apex_v2_player_name") || "";
  let autoPublishName = readPreference(rankingConsentKey) || "";
  let submitRevision = 0;
  const firstDriveKey = "sector26.first-drive-hint";
  let firstDriveHintSeen = readPreference(firstDriveKey) === "seen";

  function disableAutoPublish() {
    autoPublishName = "";
    rememberRankingEl.checked = false;
    try {
      localStorage.removeItem(rankingConsentKey);
    } catch {
      // The preference still applies to this session.
    }
  }
  if (ttNameInputEl && savedName) ttNameInputEl.value = savedName;

  function resetTimeTrialUi() {
    shareDialog.reset();
    submitRevision++;
    lastVerifiedRunId = null;
    lastVerifiedMeta = null;
    lastFinishedLapMs = null;
    ttPanelEl?.classList.add("hidden");
    ttStatusEl.hidden = true;
    resultDetailsBtn.textContent = "Detalhes";
    if (ttSubmitBtnEl) ttSubmitBtnEl.disabled = false;
    resetResultShare();
  }

  function showTimeTrialSubmitUi(lapMs, savedLocally) {
    lastFinishedLapMs = Math.round(lapMs);
    ttPanelEl?.classList.toggle("hidden", !activeRunToken);
    ttSubmitRowEl.hidden = !activeRunToken;
    rememberRankingEl.checked = Boolean(autoPublishName);
    ttSubmitBtnEl.disabled = false;
    ttStatusEl.hidden = Boolean(activeRunToken);
    ttStatusEl.textContent = savedLocally ? "Volta salva no aparelho." : "Volta desta sessão.";
    resultDetailsBtn.textContent = activeRunToken ? "Detalhes e ranking" : "Detalhes";
    resetResultShare();
  }

  function getCardOptions() {
    const race = session.getRace();
    const player = race.player;
    return {
      mode: session.getMode(),
      track,
      teamId: session.getTeamId(),
      playerName: lastVerifiedMeta?.name ?? (ttNameInputEl?.value || ""),
      positionRank: player.positionRank,
      totalCars: race.cars.length,
      timeMs: Math.round((player.totalTime || 0) * 1000),
      bestLapMs:
        lastVerifiedMeta?.lapMs ??
        (Number.isFinite(player.bestLapTime) ? Math.round(player.bestLapTime * 1000) : null),
      s1Ms: lastVerifiedMeta?.s1Ms ?? null,
      s2Ms: lastVerifiedMeta?.s2Ms ?? null,
      s3Ms: lastVerifiedMeta?.s3Ms ?? null,
      verified: Boolean(lastVerifiedMeta?.verified),
      duelsWon: player.duelsWon || 0,
      overdrivesUsed: player.overdrivesUsed || 0,
      sectorBadges: Array.isArray(race.bestSectorBadges) ? [...race.bestSectorBadges] : [],
      weeklyRank: lastVerifiedMeta?.weeklyRank ?? null,
      weekKey: lastVerifiedMeta?.weekKey ?? "",
      challengeUrl: buildGameLink({ challengeId: lastVerifiedRunId, trackId: track.id }),
      hasChallenge: Boolean(lastVerifiedRunId),
    };
  }

  async function submitTimeTrial(name, remember = false) {
    const runToken = activeRunToken;
    if (!lastFinishedLapMs || !runToken || ttSubmitBtnEl.disabled) return;
    const revision = ++submitRevision;
    const lapMs = lastFinishedLapMs;
    const teamId = session.getTeamId();
    ttSubmitBtnEl.disabled = true;
    ttStatusEl.hidden = false;
    ttStatusEl.textContent = "Verificando a volta…";

    let response;
    try {
      response = await remoteRankingClient.submitTimeTrial({
        runToken,
        name,
        teamId,
        inputs: replayRecorder.encode(),
        claimedLapMs: lapMs,
      });
    } catch {
      response = { ok: false };
    }
    if (revision !== submitRevision || activeRunToken !== runToken) return;
    if (!response.ok) {
      ttStatusEl.textContent = "Volta salva no aparelho. A publicação falhou.";
      ttSubmitBtnEl.disabled = false;
      ttSubmitRowEl.hidden = false;
      return;
    }

    activeRunToken = null;
    lastVerifiedRunId = response.data?.runId ?? null;
    lastVerifiedMeta = {
      name: response.data?.name ?? name,
      lapMs: response.data?.lapMs ?? lapMs,
      s1Ms: response.data?.s1Ms ?? null,
      s2Ms: response.data?.s2Ms ?? null,
      s3Ms: response.data?.s3Ms ?? null,
      weeklyRank: response.data?.weeklyRank ?? null,
      weekKey: response.data?.weekKey ?? "",
      verified: true,
    };
    ttSubmitRowEl.hidden = true;
    ttStatusEl.textContent = response.data?.dailyRank
      ? `Publicado · P${response.data.dailyRank} de hoje`
      : lastVerifiedMeta.weeklyRank
        ? `Publicado · P${lastVerifiedMeta.weeklyRank} da semana`
        : "Tempo publicado";
    if (remember) autoPublishName = name;
    else if (autoPublishName) disableAutoPublish();
    try {
      localStorage.setItem("apex_v2_player_name", name);
      if (remember) localStorage.setItem(rankingConsentKey, name);
    } catch {
      // The ranking can still be used when browser storage is unavailable.
    }
    resetResultShare();
    void shareDialog.prepare(getCardOptions());
  }

  function handleSubmitTimeTrial() {
    const name = sanitizeRankingName(ttNameInputEl.value.trim() || "ACE");
    ttNameInputEl.value = name;
    void submitTimeTrial(name, rememberRankingEl.checked);
  }

  function resetResultShare() {
    resultShareLabel.textContent = lastVerifiedRunId ? "Desafiar amigo" : "Compartilhar resultado";
  }

  ttSubmitBtnEl.addEventListener("click", handleSubmitTimeTrial);

  let track = createTrack(garageEntry?.track ?? (settings.trackId || RACE_DEFAULTS.trackId));
  const session = createRaceSession({
    track,
    initialTeamId: garageEntry?.team ?? settings.teamId,
    playerIdentity: garagePilot ? { teamId: garageEntry.team, name: garagePilot.name } : null,
    initialDifficulty: settings.difficulty,
    rivalCount: RACE_DEFAULTS.rivalCount,
    totalLaps: RACE_DEFAULTS.totalLaps,
    seed: RACE_DEFAULTS.seed,
    recordsRepo,
    adaptivePaceRepo: createAdaptivePaceRepository(),
  });

  let audio = null;
  function disableAudio(error) {
    console.warn("[Sector 26] Áudio indisponível:", error);
    const previous = audio;
    audio = null;
    try {
      previous?.destroy();
    } catch {
      // Graphics and input remain available if the audio context cannot be closed.
    }
  }

  try {
    audio = createEngineAudio({
      initialMuted: settings.muted,
      initialMusicEnabled: settings.musicEnabled,
    });
  } catch (error) {
    disableAudio(error);
  }

  function callAudio(method, ...args) {
    try {
      return audio?.[method]?.(...args);
    } catch (error) {
      disableAudio(error);
    }
  }

  function unlockAudio() {
    void callAudio("unlock")?.catch(disableAudio);
  }

  const challengeScreen = document.getElementById("challenge-screen");
  const challengeTrack = document.getElementById("challenge-track");
  const challengeStatus = document.getElementById("challenge-status");
  const challengeTime = document.getElementById("challenge-time");
  const challengeStart = document.getElementById("challenge-start");
  const challengeMenu = document.getElementById("challenge-menu");
  let linkedChallenge = null;
  let openingChallenge = null;
  let startRevision = 0;
  let tutorial = null;

  const hud = createHud({
    track,
    initialDifficulty: settings.difficulty,
    getControlMode: () => ({
      touch:
        settings.touchControls === "on" ||
        (settings.touchControls !== "off" &&
          Boolean(globalThis.matchMedia?.("(pointer: coarse)")?.matches)),
      tilt: settings.steeringMode === "tilt",
    }),
    initialDebugVisible: settings.showFps,
    onFirstDriveHint: () => {
      firstDriveHintSeen = true;
      try {
        localStorage.setItem(firstDriveKey, "seen");
      } catch {
        // Keep the hint dismissed for this session.
      }
    },
    onRematch: restartCurrentMode,
    onEventSound: (kind) => callAudio("playChime", kind),
  });

  const liveCutHud = createLiveCutHud(document.body);
  const volta8Hud = createVolta8Hud(document.body);
  const speedNumEl = document.getElementById("hud-speed");
  const shiftLedsEl = document.getElementById("hud-shift-leds");
  let liveCutState = null;
  let volta8State = null;
  let volta8HeartbeatTimer = 0;
  let volta8LastPlayerLap = 0;
  let savedTrackBeforeVolta8 = null;

  liveCutHud.onRetry(() => restartCurrentMode());
  volta8Hud.onRetry(() => restartCurrentMode());

  function clearNewModes() {
    liveCutState = null;
    volta8State = null;
    volta8HeartbeatTimer = 0;
    volta8LastPlayerLap = 0;
    liveCutHud.setActive(false);
    volta8Hud.setActive(false);
    audio?.setEngineSilent?.(false);
    if (globalThis.document?.body) {
      delete globalThis.document.body.dataset.gameMode;
    }
    graphics.renderer?.setModeVisuals?.({
      mode: "race",
      liveCutModel: null,
      volta8Directives: null,
    });
    if (savedTrackBeforeVolta8 && savedTrackBeforeVolta8 !== track.id) {
      const restore = savedTrackBeforeVolta8;
      savedTrackBeforeVolta8 = null;
      handleSelectTrack(restore, { persist: false });
    } else {
      savedTrackBeforeVolta8 = null;
    }
  }

  function applyVolta8CarBehavior(race, directives, dt) {
    const behavior = directives?.carBehavior ?? null;
    let firstRival = true;
    let slot = 0;
    for (const car of race.cars) {
      if (car.isPlayer) continue;
      car.volta8Scale = 1;
      if (behavior === "giant_rival" && firstRival) {
        car.volta8Scale = 2.2;
        firstRival = false;
      } else if (behavior === "frozen_grid") {
        const parkS = 68 + slot * 7.5;
        const laneD = (slot % 2 === 0 ? -1 : 1) * (1.8 + Math.floor(slot / 2) * 1.4);
        const sSample = sampleTrackAtS(race.track, parkS);
        const baseYaw = Math.atan2(sSample.tangent.x, -sSample.tangent.z);
        car.s = parkS;
        car.d = laneD;
        car.x = sSample.position.x + sSample.right.x * laneD;
        car.y = sSample.position.y + sSample.right.y * laneD;
        car.z = sSample.position.z + sSample.right.z * laneD;
        car.prevX = car.x;
        car.prevY = car.y;
        car.prevZ = car.z;
        car.yaw = baseYaw + Math.PI;
        car.prevYaw = car.yaw;
        car.speed = 0;
        car.vx = 0;
        car.vz = 0;
        slot += 1;
      } else if (behavior === "wrong_way" && firstRival) {
        const len = race.track.length || 1931;
        let nextS = car.s - 34 * dt;
        if (nextS < 0) nextS += len;
        const laneD = 3.2;
        const sSample = sampleTrackAtS(race.track, nextS);
        const baseYaw = Math.atan2(sSample.tangent.x, -sSample.tangent.z);
        car.s = nextS;
        car.d = laneD;
        car.x = sSample.position.x + sSample.right.x * laneD;
        car.y = sSample.position.y + sSample.right.y * laneD;
        car.z = sSample.position.z + sSample.right.z * laneD;
        car.prevX = car.x;
        car.prevY = car.y;
        car.prevZ = car.z;
        car.yaw = baseYaw + Math.PI;
        car.prevYaw = car.yaw;
        car.speed = 34;
        firstRival = false;
      }
    }
  }

  const tutorialView = createTutorialView(settings, finishTutorial, (kind) =>
    callAudio("playChime", kind),
  );

  const graphics = createRaceGraphics({
    canvas,
    getScene: () => ({
      track,
      cars: session.getRace().cars,
      cameraMode: settings.cameraMode,
      playerLivery: garageEntry ? garagePaint(garageEntry) : undefined,
    }),
    renderFirstFrame: (renderer) =>
      renderer.render(
        session.getRace(),
        0,
        session.getCountdownView(),
        startMenu.getShowcaseRect(),
        1,
      ),
    onFailure() {
      challengeScreen.close();
      linkedChallenge = null;
      activeRunToken = null;
      returnToMenu();
      startMenu.show();
    },
    onReady() {
      if (!openingChallenge) return;
      const challengeId = openingChallenge;
      openingChallenge = null;
      void handleChallengeGhost(challengeId, { invite: true });
    },
  });

  function syncGraphicsCars() {
    graphics.run("sincronização dos carros", (renderer) =>
      renderer.syncCars(session.getRace().cars),
    );
  }

  function finishTutorial() {
    if (!tutorial) return;
    returnToMenu();
  }

  function startTutorial() {
    tutorial = createTutorial(tutorialView.show, finishTutorial);
    startMode("practice");
  }

  function restartCurrentMode() {
    if (tutorial) return startTutorial();
    return startMode(session.getMode(), session.getExternalGhost(), { daily: activeDaily });
  }

  async function quickRestart() {
    if (
      session.getMode() !== "time_trial" ||
      session.getPhase() !== "racing" ||
      quickRestartButton.disabled
    )
      return;
    quickRestartButton.disabled = true;
    quickRestartPending = true;
    try {
      await startMode("time_trial", session.getExternalGhost(), {
        daily: activeDaily,
        quick: true,
      });
    } finally {
      quickRestartPending = false;
      quickRestartButton.disabled = false;
    }
  }

  function startDaily(daily) {
    if (daily.trackId !== track.id) handleSelectTrack(daily.trackId, { persist: false });
    return startMode("time_trial", null, { daily });
  }

  async function startMode(mode, ghost = null, { daily = null, quick = false } = {}) {
    const revision = ++startRevision;
    startMenu.showChallengeStatus(daily && !quick ? "Preparando desafio diário…" : "");
    unlockAudio();
    if (settings.steeringMode === "tilt") {
      inputController?.requestGyroPermission();
      inputController?.prepareGyroForRace?.();
    }
    if (!(await graphics.ready())) {
      if (revision === startRevision) {
        tutorial = null;
        document.getElementById("race-boot-retry").focus();
      }
      return;
    }
    if (revision !== startRevision) return;
    const trial = mode === "time_trial";
    let run = null;
    if (trial && remoteRankingClient.isConfigured()) {
      const response = await remoteRankingClient.startTimeTrial({
        trackId: track.id,
        dailyDate: daily?.date,
        timeoutMs: quick ? 1500 : undefined,
      });
      if (revision !== startRevision) return;
      if (
        response.ok &&
        response.data?.runToken &&
        (daily ? response.data.dailyDate === daily.date : !response.data.dailyDate) &&
        [CURRENT_RULES_VERSION, LEGACY_SURFACE_RULES].includes(response.data.rulesVersion)
      )
        run = response.data;
    }
    if (daily && !run) {
      const message = "Placar diário indisponível. Abra o Desafio diário para atualizar.";
      startMenu.showChallengeStatus(message);
      if (session.getPhase() === "finished") {
        ttStatusEl.textContent = message;
        ttStatusEl.hidden = false;
      }
      if (!quick) return;
      // Keep the restart playable locally if the server cannot issue a new attempt in time.
    }
    activeDaily = daily;
    activeRunToken = run?.runToken ?? null;
    exitReplay();
    replayRecorder.reset();
    visualReplay.reset(track.id, mode);
    if (watchReplayBtnEl) watchReplayBtnEl.hidden = true;
    resetTimeTrialUi();
    clearNewModes();
    if (mode === "volta8" && track.id !== VOLTA8_CONFIG.trackId) {
      savedTrackBeforeVolta8 = track.id;
      handleSelectTrack(VOLTA8_CONFIG.trackId, { persist: false });
    }
    graphics.run("clima do desafio", (renderer) => renderer.setWeather?.(daily?.weather ?? null));
    session.setMode(mode);
    session.setExternalGhost(trial ? ghost : null);
    activeSeed = Number.isInteger(run?.seed)
      ? run.seed
      : mode === "volta8" || mode === "live_cut"
        ? Date.now() & 0x7fffffff
        : quick
          ? activeSeed
          : RACE_DEFAULTS.seed;
    activeRulesVersion = run?.rulesVersion ?? (quick ? activeRulesVersion : CURRENT_RULES_VERSION);
    session.setSeed(activeSeed);
    session.setLegacySurfacePhysics(activeRulesVersion === LEGACY_SURFACE_RULES);
    const nextRace = session.startCountdown({ tutorial: Boolean(tutorial), quick });
    nextRace.dailyDate = daily?.date ?? null;
    nextRace.allowClipZone = !trial;
    if (globalThis.document?.body) {
      globalThis.document.body.dataset.gameMode = mode;
    }
    if (mode === "live_cut") {
      liveCutState = createLiveCutState();
      liveCutHud.setActive(true);
      volta8Hud.setActive(false);
    } else if (mode === "volta8") {
      volta8State = createVolta8State(activeSeed);
      volta8LastPlayerLap = nextRace.player.lap || 0;
      volta8Hud.setActive(true);
      liveCutHud.setActive(false);
    }
  }

  function playChallenge(challenge) {
    if (challenge.trackId && challenge.trackId !== track.id) {
      handleSelectTrack(challenge.trackId, { persist: false });
    }
    return startMode("time_trial", challenge);
  }

  async function handleChallengeGhost(runId, { invite = false } = {}) {
    const revision = ++startRevision;
    const showStatus = invite
      ? (message) => {
          challengeStatus.textContent = message;
        }
      : startMenu.showChallengeStatus;

    if (invite && !graphics.renderer) return;
    if (invite) {
      startMenu.hide();
      challengeTrack.textContent = track.name;
      challengeScreen.showModal();
    }
    showStatus("Carregando duelo…");
    const result = await remoteRankingClient.fetchGhost(runId);
    if (revision !== startRevision) return;

    const data = result.data;
    if (
      !result.ok ||
      !(data?.samples?.length >= 2) ||
      !Number.isFinite(data.lapMs) ||
      data.lapMs <= 0
    ) {
      showStatus("Fantasma indisponível.");
      return;
    }

    const challenge = {
      id: data.id,
      name: data.name || "outro piloto",
      trackId: data.trackId,
      lapSeconds: data.lapMs / 1000,
      samples: data.samples,
    };
    // Direct challenge launch: skip the extra menu wall and drop straight onto the grid beside the ghost.
    linkedChallenge = challenge;
    if (invite) {
      if (challenge.trackId && challenge.trackId !== track.id) {
        handleSelectTrack(challenge.trackId, { persist: false });
      }
      challengeTrack.textContent = track.name;
      showStatus(`Largando contra ${challenge.name}…`);
      challengeTime.textContent = formatTime(data.lapMs);
      challengeTime.hidden = false;
      challengeStart.hidden = true;
    }
    return playChallenge(challenge);
  }

  function exitChallenge(event) {
    event.preventDefault();
    startRevision++;
    linkedChallenge = null;
    challengeScreen.close();
    startMenu.show();
    document.getElementById("btn-menu-race").focus();
  }

  function launchLinkedChallenge() {
    if (!linkedChallenge || challengeStart.disabled) return;
    challengeStart.disabled = true;
    challengeStart.textContent = "Preparando largada…";
    void playChallenge(linkedChallenge);
  }

  challengeMenu.addEventListener("click", exitChallenge);
  challengeScreen.addEventListener("cancel", exitChallenge);
  challengeStart.addEventListener("click", launchLinkedChallenge);

  function returnToMenu() {
    tutorial = null;
    activeDaily = null;
    tutorialView.hide();
    startRevision++;
    graphics.run("resetar clima", (renderer) => renderer.setWeather?.(null));
    session.returnToMenu();
  }

  function openTeamFromResults() {
    startRevision++;
    session.returnToMenu();
    startMenu.openSubpanel("team");
  }

  function handleCalibrateGyro() {
    const ok = inputController?.calibrateGyro?.();
    overlays.setCalibrateFeedback(ok ? "CALIBRADO" : "SEM SENSOR");
  }

  function handlePauseToggle() {
    if (session.getPhase() === "menu") {
      if (startMenu.isSubpanelOpen()) startMenu.closeSubpanel();
      return;
    }
    session.togglePause();
  }

  function handleMuteToggle() {
    unlockAudio();
    const muted = callAudio("toggleMute") ?? !settings.muted;
    settings.muted = muted;
    settingsRepo.save({ muted });
    overlays.setMuted(muted);
    return muted;
  }

  function handleMusicToggle() {
    unlockAudio();
    const musicEnabled = callAudio("toggleMusic") ?? !settings.musicEnabled;
    settings.musicEnabled = musicEnabled;
    settingsRepo.save({ musicEnabled });
    overlays.setMusicEnabled(musicEnabled);
    return musicEnabled;
  }

  function handleCameraToggle() {
    const cameraMode = settings.cameraMode === "hood" ? "chase" : "hood";
    graphics.run("troca de câmera", (renderer) => renderer.toggleCamera());
    settings.cameraMode = cameraMode;
    settingsRepo.save({ cameraMode });
    return cameraMode;
  }

  const overlays = createRaceOverlays({
    initialMuted: settings.muted,
    initialMusicEnabled: settings.musicEnabled,
    initialDifficulty: settings.difficulty,
    onTogglePause: handlePauseToggle,
    onToggleCamera: handleCameraToggle,
    onToggleDifficulty: handleToggleDifficulty,
    onCalibrateGyro: handleCalibrateGyro,
    onRestartRace: restartCurrentMode,
    onQuickRestart: quickRestart,
    onToggleMute: handleMuteToggle,
    onToggleMusic: handleMusicToggle,
    onReturnToMenu: returnToMenu,
    onOpenTeamSelect: openTeamFromResults,
  });

  const TOUCH_ORDER = ["auto", "on", "off"];
  let touchMode = settings.touchControls || "auto";

  function applyTouchMode(mode) {
    touchMode = mode;
    settings.touchControls = mode;
    if (globalThis.document?.body) {
      globalThis.document.body.dataset.touchControls = mode;
    }
    inputController?.setTouchControlsEnabled(mode !== "off");
  }

  function handleCycleTouchControls() {
    const next = TOUCH_ORDER[(TOUCH_ORDER.indexOf(touchMode) + 1) % TOUCH_ORDER.length];
    applyTouchMode(next);
    settingsRepo.save({ touchControls: next });
    return next;
  }

  const TILT_SENS_ORDER = ["low", "medium", "high"];
  const STEERING_ORDER = ["analog", "touch", "tilt"];

  function handleToggleSteeringMode() {
    const idx = STEERING_ORDER.indexOf(settings.steeringMode);
    settings.steeringMode = STEERING_ORDER[(idx + 1) % STEERING_ORDER.length];
    settingsRepo.save({ steeringMode: settings.steeringMode });
    inputController?.setSteeringMode(settings.steeringMode);
    if (settings.steeringMode === "tilt") {
      inputController?.requestGyroPermission();
      inputController?.prepareGyroForRace?.();
    }
    return settings.steeringMode;
  }

  function handleCycleTiltSensitivity() {
    const cur = settings.tiltSensitivity || "medium";
    const next = TILT_SENS_ORDER[(TILT_SENS_ORDER.indexOf(cur) + 1) % TILT_SENS_ORDER.length];
    settings.tiltSensitivity = next;
    settingsRepo.save({ tiltSensitivity: next });
    inputController?.setTiltSensitivity?.(next);
    return next;
  }

  const DIFFICULTY_ORDER = ["easy", "guided", "pro"];

  function handleToggleDifficulty() {
    const idx = DIFFICULTY_ORDER.indexOf(settings.difficulty);
    const next = DIFFICULTY_ORDER[(idx + 1) % DIFFICULTY_ORDER.length];
    settings.difficulty = next;
    settingsRepo.save({ difficulty: next });
    session.setDifficulty(next);
    hud.setDifficulty(next);
    overlays.setDifficulty(next);
    return next;
  }

  applyTouchMode(touchMode);

  function handleSelectTrack(nextTrackId, { persist = true } = {}) {
    startRevision++;
    const nextTrack = createTrack(nextTrackId);
    track = nextTrack;
    if (persist) {
      settings.trackId = nextTrack.id;
      settingsRepo.save({ trackId: nextTrack.id });
    }
    session.setTrack(nextTrack);
    hud.setTrack(nextTrack);
    startMenu.setTrack(nextTrack);
    startMenu.drawMinimap(session.getRace().cars);
    graphics.run("troca de pista", (renderer) => {
      renderer.setTrack(nextTrack);
      renderer.syncCars(session.getRace().cars);
    });
    if (globalThis.document?.body) globalThis.document.body.dataset.track = nextTrack.id;
    callAudio("triggerMusicEvent", "track_switch", nextTrack.id);
  }

  function toggleDebug() {
    settings.showFps = hud.toggleDebug();
    settingsRepo.save({ showFps: settings.showFps });
  }

  const startMenu = createStartMenu({
    track,
    initialTeamId: session.getTeamId(),
    settings,
    recordsRepo,
    onStartDaily: startDaily,
    remoteRankingClient,
    onStartLiveCut: () => startMode("live_cut"),
    onStartVolta8: () => startMode("volta8"),
    onStartRace: () => startMode("race"),
    onStartTimeTrial: () => startMode("time_trial"),
    onStartTutorial: startTutorial,
    onStartPractice: () => startMode("practice"),
    onChallengeGhost: handleChallengeGhost,
    onMenuSound: (kind) => {
      unlockAudio();
      if (kind === "unlock") return;
      const valid = {
        move: "menu_move",
        tab: "menu_tab",
        confirm: "menu_confirm",
        modes: "menu_modes",
        back: "menu_back",
        start: "menu_start",
      };
      const pattern = valid[kind] ?? "menu_move";
      callAudio("playChime", pattern);
    },
    onMenuHover: (meta) => {
      if (meta?.blur) {
        callAudio("triggerMusicEvent", "menu_blur");
        return;
      }
      callAudio("triggerMusicEvent", "menu_hover", meta);
    },
    onSelectTeam: (teamId) => {
      settingsRepo.save({ teamId });
      session.selectTeam(teamId);
      if (garageStatus) garageStatus.hidden = teamId !== garageEntry?.team;
      callAudio("triggerMusicEvent", "team_switch", teamId);
    },
    onSelectTrack: (trackId) => {
      startMenu.showChallengeStatus("");
      handleSelectTrack(trackId);
    },
    onToggleMute: handleMuteToggle,
    onToggleMusic: handleMusicToggle,
    onToggleCamera: handleCameraToggle,
    onCycleTouchControls: handleCycleTouchControls,
    onToggleSteeringMode: handleToggleSteeringMode,
    onCycleTiltSensitivity: handleCycleTiltSensitivity,
    onToggleDifficulty: handleToggleDifficulty,
    onToggleDebug: toggleDebug,
    canDisableAutoPublish: () => Boolean(autoPublishName),
    onDisableAutoPublish: disableAutoPublish,
  });

  inputController = createInputController({
    canvas,
    isRaceActive: () => session.getPhase() === "racing",
    initialSteeringMode: settings.steeringMode,
    initialTiltSensitivity: settings.tiltSensitivity,
    onReset: () => {
      if (session.getMode() === "time_trial" && session.getPhase() === "racing")
        void quickRestart();
      else if (session.getPhase() !== "menu") restartCurrentMode();
    },
    onToggleCamera: () => {
      handleCameraToggle();
      startMenu.refreshSettings();
    },
    onToggleMute: () => {
      handleMuteToggle();
      startMenu.refreshSettings();
    },
    onTogglePause: handlePauseToggle,
    onToggleDebug: toggleDebug,
    onUserGesture: unlockAudio,
  });
  inputController.setTouchControlsEnabled(touchMode !== "off");

  const input = inputController;
  input.attachTouchControls(overlays.getTouchElements());

  // Centralize UI/renderer reactions to lifecycle phase and team changes.
  const driving = createDrivingController({
    input,
    session,
    settings,
    replayRecorder,
    onAssistedAero: hud.notifyAssistedAero,
  });
  const unsubscribeSession = session.subscribe((event) => {
    if (event.type === "team_selected") {
      syncGraphicsCars();
      return;
    }
    if (event.type === "race_finished") {
      if (watchReplayBtnEl) watchReplayBtnEl.hidden = !visualReplay.hasData();
      if (event.mode === "time_trial" && Number.isFinite(event.bestLapTime)) {
        const lapMs = Math.round(event.bestLapTime * 1000);
        showTimeTrialSubmitUi(lapMs, event.saveResult?.contextPersisted);
        let previousBest = event.saveResult?.previousContextBest;
        if (activeDaily) {
          const key = "sector26.daily.best";
          try {
            const best = JSON.parse(localStorage.getItem(key) ?? "null");
            previousBest = best?.date === activeDaily.date ? best.seconds : null;
            if (!Number.isFinite(previousBest) || event.bestLapTime < previousBest) {
              localStorage.setItem(
                key,
                JSON.stringify({ date: activeDaily.date, seconds: event.bestLapTime }),
              );
            }
          } catch {
            previousBest = null;
          }
        }
        if (previousBest == null || event.bestLapTime < previousBest) {
          if (!activeDaily)
            void localRankingService
              .save(autoPublishName || ttNameInputEl.value || "ACE", lapMs)
              .catch(() => {});
          if (autoPublishName && activeRunToken) {
            ttSubmitRowEl.hidden = true;
            void submitTimeTrial(autoPublishName, true);
          }
        }
      } else {
        resetTimeTrialUi();
      }
      void shareDialog.prepare(getCardOptions());
      return;
    }
    if (event.type !== "phase_changed") return;
    quickRestartButton.hidden = event.phase !== "racing" || session.getMode() !== "time_trial";

    if (event.phase === "countdown") {
      exitReplay();
      if (watchReplayBtnEl) watchReplayBtnEl.hidden = true;
      challengeScreen.close();
      linkedChallenge = null;
      startMenu.hide();
      overlays.hideRaceModals();
      syncGraphicsCars();
      driving.reset();
      hud.resetTrackers({
        firstDriveHint: !firstDriveHintSeen && !tutorial && session.getMode() === "race",
      });
    } else if (event.phase === "menu") {
      if (globalThis.document?.body) delete globalThis.document.body.dataset.photoFinish;
      clearNewModes();
      exitReplay();
      if (watchReplayBtnEl) watchReplayBtnEl.hidden = true;
      overlays.hideRaceModals();
      input.releaseAllInputs();
      syncGraphicsCars();
      hud.resetTrackers({
        firstDriveHint: !firstDriveHintSeen && !tutorial && session.getMode() === "race",
      });
      startMenu.show();
    } else if (event.phase === "paused") {
      if (tutorial) tutorialView.setPaused(true);
      overlays.setPaused(true);
      input.releaseAllInputs();
    } else if (event.phase === "racing" && event.prevPhase === "paused") {
      if (tutorial) tutorialView.setPaused(false);
      overlays.setPaused(false);
    }
  });

  const driverTag = createDriverTag(
    document.getElementById("driver-tag"),
    (car) => graphics.renderer?.projectDriver(car),
    () => ttNameInputEl?.value,
    document.getElementById("duel-target-pin"),
  );
  function isClosePhotoFinish(race) {
    if (!race || session.getMode() !== "race" || session.getPhase() !== "racing") return false;
    const p = race.player;
    if (!p || p.finished || p.lap < race.totalLaps) return false;
    const remaining = race.track.length - p.s;
    if (remaining > 26 || remaining < 0) return false;
    const rank = p.positionRank || 0;
    const nextBehind = race.standings?.[rank];
    const closeAhead = rank > 1 && (p.gapAhead ?? 99) <= 0.28;
    const closeBehind = Boolean(nextBehind && (nextBehind.gapAhead ?? 99) <= 0.28);
    return closeAhead || closeBehind;
  }

  const loop = createGameLoop({
    onFixedUpdate(dt) {
      if (!graphics.renderer || quickRestartPending || replayActive) return;
      if (!tutorial) {
        const mode = session.getMode();
        const race = session.getRace();
        const phase = session.getPhase();
        if (mode === "live_cut" && liveCutState) {
          const isTerminal =
            liveCutState.phase === "lost_audience" ||
            liveCutState.phase === "lost_cut" ||
            liveCutState.phase === "lost_sp" ||
            liveCutState.phase === "won";
          if (!isTerminal) {
            const freeze =
              liveCutState.eliminationFreezeTimer > 0 || liveCutState.koHitstopTimer > 0;
            race.disableRubberBanding = Boolean(liveCutState.disableRubberBanding);
            driving.step(freeze ? dt * 0.15 : dt);
            if (phase === "racing") {
              const lcEvents = stepLiveCut({
                state: liveCutState,
                race,
                dt,
                events: race.events,
              });
              race.disableRubberBanding = Boolean(liveCutState.disableRubberBanding);
              for (const ev of lcEvents) {
                if (ev.type === "live_cut_warning_tick") {
                  audio?.modeSfx?.playCutCountdownTick(ev.secondsLeft);
                } else if (ev.type === "live_cut_target_swapped") {
                  audio?.modeSfx?.playTargetSwapped();
                } else if (ev.type === "live_cut_eliminated") {
                  audio?.modeSfx?.playRivalEliminated();
                } else if (ev.type === "live_cut_recharge") {
                  audio?.modeSfx?.playAudienceRecharge(ev.source);
                } else if (ev.type === "live_cut_end") {
                  if (ev.outcome === "lost_audience" || ev.outcome === "lost_cut") {
                    audio?.modeSfx?.playSignalLost();
                  } else {
                    audio?.modeSfx?.playSpKo();
                  }
                }
              }
              visualReplay.snapshot(race);
            }
          }
          return;
        }
        if (mode === "volta8" && volta8State) {
          if (volta8State.status !== "won") {
            const directives = getVolta8VisualDirectives(volta8State);
            driving.step(dt);
            if (phase === "racing") {
              applyVolta8CarBehavior(race, directives, dt);
              const lapCompleted = race.player.lap > volta8LastPlayerLap;
              if (lapCompleted) volta8LastPlayerLap = race.player.lap;
              const v8Events = stepVolta8(volta8State, dt, lapCompleted, race.player.d);
              for (const ev of v8Events) {
                if (ev.type === "volta8_correct") {
                  audio?.modeSfx?.playVolta8Correct();
                } else if (ev.type === "volta8_reset") {
                  audio?.modeSfx?.playVolta8Reset();
                } else if (ev.type === "volta8_won") {
                  audio?.modeSfx?.playSpKo();
                }
              }
              const nextDirectives = getVolta8VisualDirectives(volta8State);
              audio?.setEngineSilent?.(nextDirectives.muteEngineWithHeartbeat);
              if (nextDirectives.muteEngineWithHeartbeat) {
                volta8HeartbeatTimer -= dt;
                if (volta8HeartbeatTimer <= 0) {
                  volta8HeartbeatTimer = 0.92;
                  audio?.modeSfx?.playHeartbeatPulse(1.0);
                }
              } else {
                volta8HeartbeatTimer = 0;
              }
            }
          }
          return;
        }

        const photoFinish = isClosePhotoFinish(race);
        if (globalThis.document?.body) {
          if (photoFinish) globalThis.document.body.dataset.photoFinish = "true";
          else delete globalThis.document.body.dataset.photoFinish;
        }
        driving.step(photoFinish ? dt * 0.42 : dt);
        if (phase === "racing") visualReplay.snapshot(race);
        return;
      }
      if (session.getPhase() !== "racing") return;
      const controls = tutorial(input.read(), session.getRace(), dt);
      if (controls) session.stepFixed(controls, dt);
    },
    onRender: ({ rawDt, fps, alpha }) => {
      const race = session.getRace();
      if (replayActive) {
        const duration = visualReplay.getDuration();
        const replayDt = replayPaused ? 0 : rawDt * (REPLAY_SPEEDS[replaySpeedIndex] ?? 1);
        if (!replayPaused && duration > 0) {
          replayTime += replayDt;
          if (replayTime > duration) {
            if (replayIsRecording) {
              replayTime = duration;
              stopReplayRecording(true);
            } else {
              replayTime = 0;
              replayNeedsReset = true;
            }
          }
        }
        visualReplay.applyAt(race, replayTime);
        if (!replayPaused && replayDt > 0) {
          const wheelR = VEHICLE_SPEC.wheelRadius || 0.33;
          const twoPi = Math.PI * 2;
          for (let i = 0; i < race.cars.length; i++) {
            const c = race.cars[i];
            c.wheelSpin = ((c.wheelSpin || 0) + ((c.speed || 0) / wheelR) * replayDt) % twoPi;
            c.prevWheelSpin = c.wheelSpin;
          }
        }
        const replayCam = REPLAY_CAMERAS[replayCamIndex] || REPLAY_CAMERAS[0];
        const shouldReset = replayNeedsReset;
        replayNeedsReset = false;
        graphics.run("quadro do replay", (renderer) => {
          renderer.render(
            race,
            replayDt,
            {
              phase: "replay",
              litCount: 0,
              isGo: true,
              replayCamera: replayCam.id,
              replayPaused,
              replayReset: shouldReset,
            },
            null,
            1,
          );
          replayActiveSubCam = renderer.getReplayActiveCamera?.() || "";
        });
        updateReplayHud();
        return;
      }
      const countdown = session.getCountdownView();
      const activeMode = session.getMode();
      const liveCutModel =
        activeMode === "live_cut" && liveCutState ? getLiveCutHudModel(liveCutState, race) : null;
      const volta8Directives =
        activeMode === "volta8" && volta8State ? getVolta8VisualDirectives(volta8State) : null;
      graphics.renderer?.setModeVisuals?.({
        mode: activeMode,
        liveCutModel,
        volta8Directives,
      });
      startMenu.drawMinimap(race.cars);
      if (
        !graphics.run("quadro da corrida", (renderer) => {
          renderer.render(race, rawDt, countdown, startMenu.getShowcaseRect(), alpha);
        })
      ) {
        const currentRace = session.getRace();
        const currentPhase = session.getCountdownView();
        driverTag.update(currentRace, currentPhase.phase);
        hud.update(currentRace, "", rawDt, currentPhase);
        return;
      }
      driverTag.update(race, countdown.phase);
      callAudio("update", race.player, countdown);
      const renderer = graphics.renderer;
      if (countdown.phase === "menu") {
        const shot = renderer.getShowcaseShot?.();
        const label = shot ? `${shot.code} · ${shot.label}` : "";
        if (label && label !== lastShowcaseCamLabel) {
          lastShowcaseCamLabel = label;
          if (showcaseCamLabelEl) showcaseCamLabelEl.textContent = label;
        }
        const circuitName = race.track?.name ? `PRÉ-CORRIDA · ${race.track.name}` : "PRÉ-CORRIDA";
        if (circuitName !== lastShowcaseCircuitLabel) {
          lastShowcaseCircuitLabel = circuitName;
          if (showcaseCircuitLabelEl) showcaseCircuitLabelEl.textContent = circuitName;
        }
      }
      hud.update(
        race,
        `${fps} FPS · ${renderer.getDrawCalls()} DC${renderer.isSoftwareRenderer() ? " · SW" : ""}`,
        rawDt,
        countdown,
        session.getLastSaveResult(),
      );
      if (activeMode === "live_cut" && liveCutModel) {
        liveCutHud.setActive(countdown.phase !== "menu");
        liveCutHud.update(liveCutModel);
      } else {
        liveCutHud.setActive(false);
      }
      if (activeMode === "volta8" && volta8State && volta8Directives) {
        const distToStartM = Math.max(0, (race.track?.length || 0) - (race.player?.s || 0));
        volta8Hud.setActive(countdown.phase !== "menu");
        volta8Hud.update(volta8State, volta8Directives, distToStartM);
        if (volta8Directives.speedoOverride != null && speedNumEl) {
          speedNumEl.textContent = String(volta8Directives.speedoOverride);
          shiftLedsEl?.classList.add("redline");
        }
      } else {
        volta8Hud.setActive(false);
      }
    },
  });

  document.body.dataset.track = track.id;
  startMenu.drawMinimap(session.getRace().cars);
  loop.start();

  if (garageEntry) {
    garageStatus.textContent = `Da garagem · ${garagePilot.name}`;
    garageStatus.hidden = false;
    for (const id of ["btn-menu-garage", "results-garage"]) {
      const link = document.getElementById(id);
      link.href = garageShareUrl(link.href, garageEntry);
      link.hidden = false;
    }
  }

  // Keep previously shared challenge and track parameters working.
  try {
    const paramTrack = pageParams.get("track");
    const challengeId = pageParams.get("c") || pageParams.get("challenge");
    if (!garageEntry && paramTrack && paramTrack !== track.id) {
      handleSelectTrack(paramTrack, { persist: !challengeId });
    }
    openingChallenge = challengeId;
  } catch {
    // ignore malformed URL params
  }

  graphics.start();

  return function destroy() {
    startRevision++;
    loop.stop();
    exitReplay();
    watchReplayBtnEl?.removeEventListener("click", enterReplay);
    replayExitBtnEl?.removeEventListener("click", exitReplay);
    replayRecBtnEl?.removeEventListener("click", toggleReplayRecording);
    replayHlBtnEl?.removeEventListener("click", jumpToReplayHighlight);
    replayPlayBtnEl?.removeEventListener("click", toggleReplayPlay);
    replaySpeedBtnEl?.removeEventListener("click", cycleReplaySpeed);
    replayCamBtnEl?.removeEventListener("click", cycleReplayCamera);
    replayProgressTrackEl?.removeEventListener("pointerdown", handleReplayScrubDown);
    replayProgressTrackEl?.removeEventListener("pointermove", handleReplayScrubMove);
    replayProgressTrackEl?.removeEventListener("pointerup", handleReplayScrubUp);
    replayProgressTrackEl?.removeEventListener("pointercancel", handleReplayScrubUp);
    globalThis.window?.removeEventListener("keydown", handleReplayKeyDown);
    tutorialView.destroy();
    unsubscribeSession();
    ttSubmitBtnEl.removeEventListener("click", handleSubmitTimeTrial);
    shareDialog.destroy();
    challengeMenu.removeEventListener("click", exitChallenge);
    challengeScreen.removeEventListener("cancel", exitChallenge);
    challengeStart.removeEventListener("click", launchLinkedChallenge);
    challengeScreen.close();
    tiltGaugeBtnEl?.removeEventListener("pointerdown", handleQuickCalibrateTilt);
    overlays.destroy();
    input.destroy();
    hud.destroy();
    startMenu.destroy();
    callAudio("destroy");
    graphics.destroy();
  };
}
