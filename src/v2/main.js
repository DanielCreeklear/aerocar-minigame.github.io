import { formatTime } from "../utils/math.js";
import { createDriverTag } from "./ui/driver-tag.js";
import { createTutorial } from "./game/tutorial.js";
import { createTutorialView } from "./ui/tutorial.js";
import "@fontsource/barlow-condensed/latin-700-italic.css";
import { bindStoryDialog } from "./ui/story-dialog.js";
import { LocalStorageRankingRepository } from "../ranking/LocalStorageRankingRepository.js";
import { RankingService } from "../ranking/RankingService.js";
import {
  V2_3D_RANKING_KEY,
  V2_MIN_LAP_TIME_MS,
  sanitizeRankingName,
} from "../ranking/validation.js";
import { createEngineAudio } from "./audio/engine-audio.js";
import { COMMUNITY_LINKS } from "./config/community.js";
import { CURRENT_RULES_VERSION, LEGACY_SURFACE_RULES, RACE_DEFAULTS } from "./config/rules.js";
import { createGameLoop } from "./game/game-loop.js";
import { createRaceSession } from "./game/session.js";
import { createInputController } from "./input/input.js";
import { createRemoteRankingClient } from "./ranking/remote-client.js";
import { createRenderer3D } from "./rendering/renderer-3d.js";
import { createDrivingController } from "./game/driving-controller.js";
import { createReplayRecorder } from "./simulation/replay.js";
import { createRecordsRepository, createSettingsRepository } from "./storage/repositories.js";
import { createTrack } from "./tracks/index.js";
import { createHud } from "./ui/hud.js";
import { createRaceOverlays } from "./ui/overlays.js";
import {
  prepareResultCard,
  renderResultCardToCanvas,
  shareChallengeLink,
  shareOrDownloadResultCard,
} from "./ui/result-card.js";
import { createStartMenu } from "./ui/start-menu.js";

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
  const settings = settingsRepo.load().data;
  let inputController = null;
  let activeRunToken = null;
  let lastVerifiedRunId = null;
  let lastFinishedLapMs = null;
  let lastVerifiedMeta = null;
  let previewRevision = 0;

  const ttPanelEl = globalThis.document?.getElementById("tt-submit-panel");
  const ttStatusEl = globalThis.document?.getElementById("tt-submit-status");
  const ttNameInputEl = globalThis.document?.getElementById("tt-name-input");
  const ttSubmitBtnEl = globalThis.document?.getElementById("btn-tt-submit");
  const ttSubmitRowEl = globalThis.document?.getElementById("tt-submit-row");
  const rememberRankingEl = globalThis.document?.getElementById("tt-remember-ranking");
  const resultShareBtnEl = globalThis.document?.getElementById("btn-share-result");
  const resultShareLabel = resultShareBtnEl?.querySelector(".rk-launch-label");
  let shareFeedbackTimer;
  const shareCardBtnEl = globalThis.document?.getElementById("btn-share-card");
  const cardPreviewCanvasEl = globalThis.document?.getElementById("results-card-preview");
  const tiltGaugeBtnEl = globalThis.document?.getElementById("tilt-gauge");
  const tiltGaugeLabelEl = globalThis.document?.getElementById("tilt-gauge-label");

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
  const savedName = globalThis.localStorage?.getItem("apex_v2_player_name") || "";
  let autoPublishName = globalThis.localStorage?.getItem(rankingConsentKey) || "";
  let submitRevision = 0;
  const firstDriveKey = "sector26.first-drive-hint";
  let firstDriveHintSeen = globalThis.localStorage?.getItem(firstDriveKey) === "seen";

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
    previewRevision++;
    submitRevision++;
    lastVerifiedRunId = null;
    lastVerifiedMeta = null;
    lastFinishedLapMs = null;
    ttPanelEl?.classList.add("hidden");
    if (ttSubmitBtnEl) ttSubmitBtnEl.disabled = false;
    resetResultShare();
  }

  function showTimeTrialSubmitUi(lapMs) {
    lastFinishedLapMs = Math.round(lapMs);
    ttPanelEl?.classList.toggle("hidden", !activeRunToken);
    ttSubmitRowEl.hidden = !activeRunToken;
    rememberRankingEl.checked = Boolean(autoPublishName);
    ttSubmitBtnEl.disabled = false;
    ttStatusEl.textContent = activeRunToken ? "Ranking online" : "";
    resetResultShare();
  }

  function getCardOptions() {
    const race = session.getRace();
    const player = race.player;
    const shareUrl = new URL(COMMUNITY_LINKS.gameUrl);
    shareUrl.searchParams.set("track", track.id);
    if (lastVerifiedRunId) {
      shareUrl.searchParams.set("challenge", lastVerifiedRunId);
    }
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
      weeklyRank: lastVerifiedMeta?.weeklyRank ?? null,
      weekKey: lastVerifiedMeta?.weekKey ?? "",
      challengeUrl: shareUrl.toString(),
      hasChallenge: Boolean(lastVerifiedRunId),
    };
  }

  async function refreshCardPreview() {
    if (!cardPreviewCanvasEl) return;
    const revision = ++previewRevision;
    const options = getCardOptions();
    const art = await prepareResultCard(options);
    if (revision === previewRevision) renderResultCardToCanvas(cardPreviewCanvasEl, options, art);
  }

  async function submitTimeTrial(name, remember = false) {
    const runToken = activeRunToken;
    if (!lastFinishedLapMs || !runToken || ttSubmitBtnEl.disabled) return;
    const revision = ++submitRevision;
    const lapMs = lastFinishedLapMs;
    const teamId = session.getTeamId();
    ttSubmitBtnEl.disabled = true;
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
    ttStatusEl.textContent = lastVerifiedMeta.weeklyRank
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
    refreshCardPreview();
    resetResultShare();
  }

  function handleSubmitTimeTrial() {
    const name = sanitizeRankingName(ttNameInputEl.value.trim() || "ACE");
    ttNameInputEl.value = name;
    void submitTimeTrial(name, rememberRankingEl.checked);
  }

  function resetResultShare() {
    clearTimeout(shareFeedbackTimer);
    if (resultShareBtnEl) resultShareBtnEl.disabled = false;
    if (resultShareLabel) {
      resultShareLabel.textContent = lastVerifiedRunId
        ? "Desafiar amigo"
        : "Compartilhar resultado";
    }
  }

  async function handleShareResult() {
    if (!resultShareBtnEl || !resultShareLabel) return;
    clearTimeout(shareFeedbackTimer);
    const race = session.getRace();
    const { challengeUrl, hasChallenge, timeMs, bestLapMs, positionRank, totalCars, track } =
      getCardOptions();
    const resultText =
      totalCars > 1
        ? `${positionRank}º de ${totalCars} · ${formatTime(timeMs)}`
        : formatTime(bestLapMs ?? timeMs);
    const invitation = hasChallenge ? "Topa correr contra meu fantasma?" : "Topa bater meu tempo?";
    const text = `SECTOR 26 · ${track.name} · ${resultText}\n${invitation}`;
    resultShareBtnEl.disabled = true;
    const result = await shareChallengeLink(
      challengeUrl,
      globalThis.navigator,
      text,
      `${text}\n${challengeUrl}`,
    );
    if (session.getRace() !== race) return;
    resultShareBtnEl.disabled = false;
    if (result.method === "unavailable") {
      // Browsers without a share sheet or clipboard can still offer the poster.
      document.getElementById("btn-results-share")?.click();
      return;
    }
    if (result.method === "cancelled") return;
    resultShareLabel.textContent =
      result.method === "copied" ? "Resultado copiado" : "Compartilhado";
    shareFeedbackTimer = setTimeout(resetResultShare, 1800);
  }

  const destroyStory = bindStoryDialog(getCardOptions);
  async function handleShareCard() {
    if (!shareCardBtnEl) return;
    shareCardBtnEl.disabled = true;
    const label = shareCardBtnEl.querySelector(".rk-launch-label");
    const prevLabel = label.textContent;
    label.textContent = "GERANDO...";
    try {
      const res = await shareOrDownloadResultCard(getCardOptions());
      label.textContent =
        res.method === "shared"
          ? "COMPARTILHADO"
          : res.method === "cancelled"
            ? prevLabel
            : res.linkCopied
              ? "PNG + LINK COPIADO"
              : "PNG SALVO";
    } catch {
      label.textContent = "ERRO AO GERAR";
    } finally {
      setTimeout(() => {
        shareCardBtnEl.disabled = false;
        label.textContent = prevLabel;
      }, 1800);
    }
  }

  const onNameInputPreview = () => {
    refreshCardPreview();
  };

  ttNameInputEl?.addEventListener("input", onNameInputPreview);
  ttSubmitBtnEl?.addEventListener("click", handleSubmitTimeTrial);
  resultShareBtnEl?.addEventListener("click", handleShareResult);
  shareCardBtnEl?.addEventListener("click", handleShareCard);

  let track = createTrack(settings.trackId || RACE_DEFAULTS.trackId);
  const session = createRaceSession({
    track,
    initialTeamId: settings.teamId,
    initialDifficulty: settings.difficulty,
    rivalCount: RACE_DEFAULTS.rivalCount,
    totalLaps: RACE_DEFAULTS.totalLaps,
    seed: RACE_DEFAULTS.seed,
    recordsRepo,
  });

  const renderer = createRenderer3D(canvas, track, session.getRace().cars, {
    cameraMode: settings.cameraMode,
  });
  const audio = createEngineAudio({
    initialMuted: settings.muted,
    initialMusicEnabled: settings.musicEnabled,
  });
  function unlockAudio() {
    try {
      void audio.unlock().catch(() => {});
    } catch {
      // Audio availability must not block the race.
    }
  }

  let linkedChallenge = null;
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
    onEventSound: (kind) => audio.playChime(kind),
  });

  const tutorialView = createTutorialView(settings, finishTutorial, audio.playChime);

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
    return startMode(session.getMode(), session.getExternalGhost());
  }

  async function startMode(mode, ghost = null) {
    const revision = ++startRevision;
    if (!linkedChallenge) startMenu.showChallengeStatus("");
    unlockAudio();
    if (settings.steeringMode === "tilt") {
      inputController?.requestGyroPermission();
      inputController?.prepareGyroForRace?.();
    }
    const trial = mode === "time_trial";
    let run = null;
    if (trial && remoteRankingClient.isConfigured()) {
      const response = await remoteRankingClient.startTimeTrial({ trackId: track.id });
      if (revision !== startRevision) return;
      if (
        response.ok &&
        response.data?.runToken &&
        [CURRENT_RULES_VERSION, LEGACY_SURFACE_RULES].includes(response.data.rulesVersion)
      )
        run = response.data;
    }
    activeRunToken = run?.runToken ?? null;
    replayRecorder.reset();
    resetTimeTrialUi();
    session.setMode(mode);
    session.setExternalGhost(trial ? ghost : null);
    session.setSeed(Number.isInteger(run?.seed) ? run.seed : RACE_DEFAULTS.seed);
    session.setLegacySurfacePhysics(run?.rulesVersion === LEGACY_SURFACE_RULES);
    session.startCountdown({ tutorial: Boolean(tutorial) });
  }

  function playChallenge(challenge) {
    if (challenge.trackId && challenge.trackId !== track.id) {
      handleSelectTrack(challenge.trackId);
    }
    return startMode("time_trial", challenge);
  }

  async function handleChallengeGhost(runId, { invite = false } = {}) {
    if (!runId || !remoteRankingClient.isConfigured()) {
      startMenu.showChallengeStatus("Fantasma indisponível. Você pode correr nesta pista.");
      return;
    }
    const revision = ++startRevision;
    startMenu.showChallengeStatus(
      "Carregando fantasma…",
      invite ? "Carregando desafio…" : "Correr",
      invite,
    );
    const result = await remoteRankingClient.fetchGhost(runId);
    if (revision !== startRevision) return;

    const data = result.data;
    if (!result.ok || !(data?.samples?.length >= 2) || !(data.lapMs > 0)) {
      startMenu.showChallengeStatus("Fantasma indisponível. Você pode correr nesta pista.");
      return;
    }

    const challenge = {
      id: data.id,
      name: data.name,
      trackId: data.trackId,
      lapSeconds: data.lapMs / 1000,
      samples: data.samples,
    };
    if (!invite) {
      linkedChallenge = null;
      return playChallenge(challenge);
    }
    linkedChallenge = challenge;
    if (challenge.trackId && challenge.trackId !== track.id) {
      handleSelectTrack(challenge.trackId);
    }
    startMenu.showChallengeStatus(
      `Fantasma de ${challenge.name || "outro piloto"}`,
      `Bater ${formatTime(data.lapMs)}`,
    );
  }

  function returnToMenu() {
    tutorial = null;
    tutorialView.hide();
    startRevision++;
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
    const muted = audio.toggleMute();
    settings.muted = muted;
    settingsRepo.save({ muted });
    overlays.setMuted(muted);
    return muted;
  }

  function handleMusicToggle() {
    unlockAudio();
    const musicEnabled = audio.toggleMusic();
    settings.musicEnabled = musicEnabled;
    settingsRepo.save({ musicEnabled });
    overlays.setMusicEnabled(musicEnabled);
    return musicEnabled;
  }

  function handleCameraToggle() {
    const cameraMode = renderer.toggleCamera();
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

  function handleSelectTrack(nextTrackId) {
    startRevision++;
    const nextTrack = createTrack(nextTrackId);
    track = nextTrack;
    settings.trackId = nextTrack.id;
    settingsRepo.save({ trackId: nextTrack.id });
    session.setTrack(nextTrack);
    renderer.setTrack(nextTrack);
    renderer.syncCars(session.getRace().cars);
    hud.setTrack(nextTrack);
    startMenu.setTrack(nextTrack);
    if (globalThis.document?.body) globalThis.document.body.dataset.track = nextTrack.id;
    audio.triggerMusicEvent?.("track_switch", nextTrack.id);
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
    rankingRepo,
    remoteRankingClient,
    onStartRace: () => (linkedChallenge ? playChallenge(linkedChallenge) : startMode("race")),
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
      audio.playChime(pattern);
    },
    onMenuHover: (meta) => {
      if (meta?.blur) {
        audio.triggerMusicEvent?.("menu_blur");
        return;
      }
      audio.triggerMusicEvent?.("menu_hover", meta);
    },
    onSelectTeam: (teamId) => {
      settingsRepo.save({ teamId });
      session.selectTeam(teamId);
      audio.triggerMusicEvent?.("team_switch", teamId);
    },
    onSelectTrack: (trackId) => {
      linkedChallenge = null;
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
      if (session.getPhase() !== "menu") restartCurrentMode();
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
      renderer.syncCars(session.getRace().cars);
      return;
    }
    if (event.type === "race_finished") {
      if (event.mode === "time_trial" && Number.isFinite(event.bestLapTime)) {
        const lapMs = Math.round(event.bestLapTime * 1000);
        showTimeTrialSubmitUi(lapMs);
        const previousBest = event.saveResult?.previousContextBest;
        if (previousBest == null || event.bestLapTime < previousBest) {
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
      refreshCardPreview();
      return;
    }
    if (event.type !== "phase_changed") return;

    if (event.phase === "countdown") {
      startMenu.hide();
      overlays.hideRaceModals();
      renderer.syncCars(session.getRace().cars);
      driving.reset();
      hud.resetTrackers({
        firstDriveHint: !firstDriveHintSeen && !tutorial && session.getMode() === "race",
      });
    } else if (event.phase === "menu") {
      overlays.hideRaceModals();
      input.releaseAllInputs();
      renderer.syncCars(session.getRace().cars);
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
    renderer.projectDriver,
    () => ttNameInputEl?.value,
  );
  const loop = createGameLoop({
    onFixedUpdate(dt) {
      if (!tutorial) return driving.step(dt);
      if (session.getPhase() !== "racing") return;
      const controls = tutorial(input.read(), session.getRace(), dt);
      if (controls) session.stepFixed(controls, dt);
    },
    onRender: ({ rawDt, fps, alpha }) => {
      const race = session.getRace();
      const countdown = session.getCountdownView();
      const showcaseRect = startMenu.getShowcaseRect();
      renderer.render(race, rawDt, countdown, showcaseRect, alpha);
      if (globalThis.document?.body) {
        const body = globalThis.document.body;
        if (body.dataset.track !== track.id) body.dataset.track = track.id;
      }
      driverTag.update(race, countdown.phase);
      startMenu.drawMinimap(race.cars);
      audio.update(race.player, countdown);
      hud.update(
        race,
        `${fps} FPS · ${renderer.getDrawCalls()} DC${renderer.isSoftwareRenderer() ? " · SW" : ""}`,
        rawDt,
        countdown,
        session.getLastSaveResult(),
      );
    },
  });

  loop.start();

  // Support `?challenge=<runId>&track=<trackId>` direct Ghost challenge links
  try {
    const params = new URLSearchParams(globalThis.window?.location?.search ?? "");
    const paramTrack = params.get("track");
    const challengeId = params.get("challenge");
    if (paramTrack && paramTrack !== track.id) {
      handleSelectTrack(paramTrack);
    }
    if (challengeId) void handleChallengeGhost(challengeId, { invite: true });
  } catch {
    // ignore malformed URL params
  }

  return function destroy() {
    startRevision++;
    loop.stop();
    tutorialView.destroy();
    unsubscribeSession();
    ttNameInputEl?.removeEventListener("input", onNameInputPreview);
    ttSubmitBtnEl?.removeEventListener("click", handleSubmitTimeTrial);
    resultShareBtnEl?.removeEventListener("click", handleShareResult);
    clearTimeout(shareFeedbackTimer);
    destroyStory();
    shareCardBtnEl?.removeEventListener("click", handleShareCard);
    tiltGaugeBtnEl?.removeEventListener("pointerdown", handleQuickCalibrateTilt);
    overlays.destroy();
    input.destroy();
    hud.destroy();
    startMenu.destroy();
    audio.destroy();
    renderer.dispose();
  };
}

globalThis.window?.addEventListener("DOMContentLoaded", () => {
  const canvas = document.getElementById("proto-canvas");
  if (canvas) mountPrototypeApp(canvas);
});
