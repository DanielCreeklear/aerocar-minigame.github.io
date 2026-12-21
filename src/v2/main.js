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
import { COMMUNITY_LINKS, hasCommunityDiscord } from "./config/community.js";
import { RACE_DEFAULTS } from "./config/rules.js";
import { createGameLoop } from "./game/game-loop.js";
import { createRaceSession } from "./game/session.js";
import { createInputController } from "./input/input.js";
import { createRemoteRankingClient } from "./ranking/remote-client.js";
import { createRenderer3D } from "./rendering/renderer-3d.js";
import {
  EASY_BRAKE_ASSIST_MARGIN,
  applyCornerBrakeAssist,
  getAssistCornerWarning,
  getUpcomingCurveSamples,
  shouldAssistCloseAero,
} from "./simulation/curve-warning.js";
import { applyDrivingAssist } from "./simulation/driving-assist.js";
import { createReplayRecorder, packInput, unpackInput } from "./simulation/replay.js";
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
  const ttShareBtnEl = globalThis.document?.getElementById("btn-tt-share");
  const shareCardBtnEl = globalThis.document?.getElementById("btn-share-card");
  const cardPreviewCanvasEl = globalThis.document?.getElementById("results-card-preview");
  const tiltGaugeBtnEl = globalThis.document?.getElementById("tilt-gauge");
  const tiltGaugeLabelEl = globalThis.document?.getElementById("tilt-gauge-label");
  const resultsCommunityRowEl = globalThis.document?.getElementById("results-community-row");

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
        if (tiltGaugeLabelEl) tiltGaugeLabelEl.textContent = "TILT · ZERO";
        tiltGaugeBtnEl?.classList.remove("calibrated");
      }, 900);
    }
  }
  tiltGaugeBtnEl?.addEventListener("pointerdown", handleQuickCalibrateTilt);

  if (resultsCommunityRowEl) {
    const links = [];
    if (hasCommunityDiscord()) {
      const a = document.createElement("a");
      a.href = COMMUNITY_LINKS.discordUrl;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = "COMUNIDADE NO DISCORD";
      links.push(a);
    }
    if (/^https:\/\//i.test(COMMUNITY_LINKS.itchUrl)) {
      const a = document.createElement("a");
      a.href = COMMUNITY_LINKS.itchUrl;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = "ITCH.IO";
      links.push(a);
    }
    if (links.length > 0) {
      resultsCommunityRowEl.replaceChildren(...links);
      resultsCommunityRowEl.classList.remove("hidden");
    }
  }

  const savedName = globalThis.localStorage?.getItem("apex_v2_player_name") || "";
  if (ttNameInputEl && savedName) ttNameInputEl.value = savedName;

  function resetTimeTrialUi() {
    previewRevision++;
    lastVerifiedRunId = null;
    lastVerifiedMeta = null;
    lastFinishedLapMs = null;
    ttPanelEl?.classList.add("hidden");
    ttShareBtnEl?.classList.add("hidden");
    if (ttSubmitBtnEl) ttSubmitBtnEl.disabled = false;
  }

  function showTimeTrialSubmitUi(lapMs) {
    lastFinishedLapMs = Math.round(lapMs);
    lastVerifiedRunId = null;
    lastVerifiedMeta = null;
    ttPanelEl?.classList.remove("hidden");
    ttShareBtnEl?.classList.add("hidden");
    if (ttSubmitBtnEl) ttSubmitBtnEl.disabled = false;
    if (ttStatusEl) {
      ttStatusEl.textContent = activeRunToken
        ? "Time Trial Pro · Pronto para verificação online"
        : remoteRankingClient.isConfigured()
          ? "Sem token online — será salvo localmente"
          : "Time Trial Pro · Salvamento local";
    }
  }

  function getCardOptions() {
    const race = session.getRace();
    const player = race.player;
    let challengeUrl = COMMUNITY_LINKS.gameUrl;
    if (lastVerifiedRunId && globalThis.window) {
      const shareUrl = new URL(globalThis.window.location.href);
      shareUrl.searchParams.set("challenge", lastVerifiedRunId);
      shareUrl.searchParams.set("track", track.id);
      challengeUrl = shareUrl.toString();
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
      challengeUrl,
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

  async function handleSubmitTimeTrial() {
    if (!lastFinishedLapMs || !ttSubmitBtnEl) return;
    const name = sanitizeRankingName(ttNameInputEl?.value || "ACE");
    if (ttNameInputEl) ttNameInputEl.value = name;
    try {
      globalThis.localStorage?.setItem("apex_v2_player_name", name);
    } catch {
      // ignore storage errors
    }

    ttSubmitBtnEl.disabled = true;
    if (ttStatusEl) ttStatusEl.textContent = "Verificando replay...";

    if (activeRunToken && remoteRankingClient.isConfigured()) {
      let encodedInputs;
      try {
        encodedInputs = replayRecorder.encode();
      } catch (err) {
        if (ttStatusEl) ttStatusEl.textContent = `Erro no replay: ${err.message}`;
        ttSubmitBtnEl.disabled = false;
        return;
      }

      const runToken = activeRunToken;
      const res = await remoteRankingClient.submitTimeTrial({
        runToken,
        name,
        teamId: session.getTeamId(),
        inputs: encodedInputs,
        claimedLapMs: lastFinishedLapMs,
      });
      if (activeRunToken !== runToken) return;
      if (res.ok) {
        activeRunToken = null;
        lastVerifiedRunId = res.data?.runId ?? null;
        lastVerifiedMeta = {
          name: res.data?.name ?? name,
          lapMs: res.data?.lapMs ?? lastFinishedLapMs,
          s1Ms: res.data?.s1Ms ?? null,
          s2Ms: res.data?.s2Ms ?? null,
          s3Ms: res.data?.s3Ms ?? null,
          weeklyRank: res.data?.weeklyRank ?? null,
          weekKey: res.data?.weekKey ?? "",
          verified: true,
        };
        const rank = res.data?.weeklyRank;
        if (ttStatusEl) {
          ttStatusEl.textContent = rank
            ? `VERIFICADO / P${rank} DA SEMANA (${res.data.weekKey})`
            : "TEMPO VERIFICADO E PUBLICADO";
        }
        refreshCardPreview();
        if (lastVerifiedRunId) ttShareBtnEl?.classList.remove("hidden");
        await localRankingService.save(name, res.data?.lapMs ?? lastFinishedLapMs).catch(() => {});
        return;
      }
      if (ttStatusEl) ttStatusEl.textContent = `Falha na verificação (${res.error}). Salvo local.`;
    }

    try {
      await localRankingService.save(name, lastFinishedLapMs);
      if (ttStatusEl && !activeRunToken) {
        ttStatusEl.textContent = `Salvo localmente como ${name}.`;
      }
    } catch (err) {
      if (ttStatusEl) ttStatusEl.textContent = `Não salvo: ${err.message}`;
      ttSubmitBtnEl.disabled = false;
    }
  }

  async function handleShareChallenge() {
    if (!lastVerifiedRunId || !globalThis.window) return;
    const shareUrl = new URL(globalThis.window.location.href);
    shareUrl.searchParams.set("challenge", lastVerifiedRunId);
    shareUrl.searchParams.set("track", track.id);
    const previousLabel = ttShareBtnEl?.textContent || "COMPARTILHAR DESAFIO";
    const result = await shareChallengeLink(shareUrl.toString());
    if (ttShareBtnEl) {
      ttShareBtnEl.textContent =
        result.method === "shared"
          ? "DESAFIO COMPARTILHADO!"
          : result.method === "copied"
            ? "LINK COPIADO!"
            : result.method === "cancelled"
              ? previousLabel
              : shareUrl.toString();
    }
    setTimeout(() => {
      if (ttShareBtnEl) ttShareBtnEl.textContent = previousLabel;
    }, 1800);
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
  ttShareBtnEl?.addEventListener("click", handleShareChallenge);
  shareCardBtnEl?.addEventListener("click", handleShareCard);

  let track = createTrack(settings.trackId || RACE_DEFAULTS.trackId);
  const session = createRaceSession({
    track,
    initialTeamId: settings.teamId,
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
  const audioGateEl = globalThis.document?.getElementById("audio-gate");
  const audioGateActivateEl = globalThis.document?.getElementById("audio-gate-activate");
  const audioGateSilentEl = globalThis.document?.getElementById("audio-gate-silent");
  const audioGateStatusEl = globalThis.document?.getElementById("audio-gate-status");
  let audioGateHideTimer = null;

  function hideAudioGate() {
    audioGateEl?.classList.add("hidden");
  }

  function handleAudioGateActivate() {
    if (!audioGateActivateEl || audioGateActivateEl.disabled) return;
    audioGateActivateEl.disabled = true;
    audioGateStatusEl.textContent = "LIBERANDO ÁUDIO...";

    let unlockResult;
    try {
      unlockResult = audio.unlock();
    } catch (error) {
      console.error("[Audio] Failed to unlock audio:", error);
      audioGateStatusEl.textContent = "O ÁUDIO NÃO INICIOU. TENTE NOVAMENTE OU ENTRE SEM SOM.";
      audioGateActivateEl.disabled = false;
      return;
    }

    Promise.resolve(unlockResult)
      .then((unlocked) => {
        if (!unlocked) {
          audioGateStatusEl.textContent = "O ÁUDIO NÃO INICIOU. TENTE NOVAMENTE OU ENTRE SEM SOM.";
          return;
        }
        audioGateStatusEl.textContent =
          audio.isMusicEnabled() && !audio.isMuted()
            ? "MÚSICA ATIVA · TOQUE PARA ENTRAR"
            : "ÁUDIO LIBERADO · MÚSICA DESLIGADA";
        audioGateHideTimer = globalThis.setTimeout(hideAudioGate, 850);
      })
      .catch((error) => {
        console.error("[Audio] Failed to unlock audio:", error);
        audioGateStatusEl.textContent = "O ÁUDIO NÃO INICIOU. TENTE NOVAMENTE OU ENTRE SEM SOM.";
      })
      .finally(() => {
        audioGateActivateEl.disabled = audioGateHideTimer !== null;
      });
  }

  function handleAudioGateSilent() {
    if (!audio.isMuted()) {
      settings.muted = audio.toggleMute();
      settingsRepo.save({ muted: settings.muted });
      overlays.setMuted(settings.muted);
    }
    hideAudioGate();
  }

  audioGateActivateEl?.addEventListener("click", handleAudioGateActivate);
  audioGateSilentEl?.addEventListener("click", handleAudioGateSilent);

  const hud = createHud({
    track,
    initialDifficulty: settings.difficulty,
    onRematch: () =>
      session.getMode() === "time_trial"
        ? startTimeTrial({ keepGhost: true })
        : session.getMode() === "practice"
          ? startPractice()
          : startRace(),
    onEventSound: (kind) => audio.playChime(kind),
  });

  function startRace() {
    audio.unlock();
    activeRunToken = null;
    replayRecorder.reset();
    resetTimeTrialUi();
    brakeAssistHold = 0;
    autoClosedAero = false;
    session.setMode("race");
    session.setSeed(RACE_DEFAULTS.seed);
    if (settings.steeringMode === "tilt") {
      inputController?.requestGyroPermission();
      inputController?.prepareGyroForRace?.();
    }
    session.startCountdown();
  }

  async function startTimeTrial({ keepGhost = false } = {}) {
    audio.unlock();
    activeRunToken = null;
    replayRecorder.reset();
    resetTimeTrialUi();
    if (!keepGhost) session.setExternalGhost(null);
    session.setMode("time_trial");
    session.setSeed(RACE_DEFAULTS.seed);
    if (settings.steeringMode === "tilt") {
      inputController?.requestGyroPermission();
      inputController?.prepareGyroForRace?.();
    }
    if (remoteRankingClient.isConfigured()) {
      const startRes = await remoteRankingClient.startTimeTrial({ trackId: track.id });
      if (startRes.ok && startRes.data?.runToken) {
        activeRunToken = startRes.data.runToken;
        if (Number.isInteger(startRes.data.seed)) {
          session.setSeed(startRes.data.seed);
        }
      }
    }
    session.startCountdown();
  }

  async function handleChallengeGhost(runId) {
    if (!runId || !remoteRankingClient.isConfigured()) return;
    const res = await remoteRankingClient.fetchGhost(runId);
    if (res.ok && res.data?.samples?.length) {
      if (res.data.trackId && res.data.trackId !== track.id) {
        handleSelectTrack(res.data.trackId);
      }
      session.setExternalGhost({
        id: res.data.id,
        name: res.data.name,
        lapSeconds: res.data.lapMs / 1000,
        samples: res.data.samples,
      });
      await startTimeTrial({ keepGhost: true });
    }
  }

  function startPractice() {
    audio.unlock();
    activeRunToken = null;
    replayRecorder.reset();
    resetTimeTrialUi();
    brakeAssistHold = 0;
    autoClosedAero = false;
    session.setExternalGhost(null);
    session.setMode("practice");
    session.setSeed(RACE_DEFAULTS.seed);
    if (settings.steeringMode === "tilt") {
      inputController?.requestGyroPermission();
      inputController?.prepareGyroForRace?.();
    }
    session.startCountdown();
  }

  function returnToMenu() {
    session.returnToMenu();
  }

  function openTeamFromResults() {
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
    audio.unlock();
    const muted = audio.toggleMute();
    settingsRepo.save({ muted });
    overlays.setMuted(muted);
    return muted;
  }

  function handleMusicToggle() {
    audio.unlock();
    const musicEnabled = audio.toggleMusic();
    settings.musicEnabled = musicEnabled;
    settingsRepo.save({ musicEnabled });
    overlays.setMusicEnabled(musicEnabled);
    return musicEnabled;
  }

  function handleCameraToggle() {
    const cameraMode = renderer.toggleCamera();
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
    onRestartRace: () =>
      session.getMode() === "time_trial"
        ? startTimeTrial({ keepGhost: true })
        : session.getMode() === "practice"
          ? startPractice()
          : startRace(),
    onToggleMute: handleMuteToggle,
    onToggleMusic: handleMusicToggle,
    onReturnToMenu: returnToMenu,
    onOpenTeamSelect: openTeamFromResults,
  });

  const TOUCH_ORDER = ["auto", "on", "off"];
  let touchMode = settings.touchControls || "auto";

  function applyTouchMode(mode) {
    touchMode = mode;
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
    hud.setDifficulty(next);
    overlays.setDifficulty(next);
    return next;
  }

  let brakeAssistHold = 0;
  let autoClosedAero = false;

  applyTouchMode(touchMode);

  function handleSelectTrack(nextTrackId) {
    const nextTrack = createTrack(nextTrackId);
    track = nextTrack;
    settings.trackId = nextTrack.id;
    settingsRepo.save({ trackId: nextTrack.id });
    session.setTrack(nextTrack);
    renderer.setTrack(nextTrack);
    renderer.syncCars(session.getRace().cars);
    hud.setTrack(nextTrack);
    startMenu.setTrack(nextTrack);
    audio.triggerMusicEvent?.("track_switch", nextTrack.id);
  }

  const startMenu = createStartMenu({
    track,
    initialTeamId: session.getTeamId(),
    initialSettings: settings,
    recordsRepo,
    rankingRepo,
    remoteRankingClient,
    onStartRace: startRace,
    onStartTimeTrial: () => startTimeTrial(),
    onStartPractice: startPractice,
    onChallengeGhost: handleChallengeGhost,
    onMenuSound: (kind) => {
      audio.unlock();
      if (kind === "unlock") return;
      const valid = {
        move: "menu_move",
        tab: "menu_tab",
        confirm: "menu_confirm",
        back: "menu_back",
        start: "menu_start",
      };
      const pattern = valid[kind] ?? "menu_move";
      audio.playChime(pattern);
    },
    onMenuHover: (meta) => {
      audio.unlock();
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
    onSelectTrack: handleSelectTrack,
    onToggleMute: handleMuteToggle,
    onToggleMusic: handleMusicToggle,
    onToggleCamera: handleCameraToggle,
    onCycleTouchControls: handleCycleTouchControls,
    onToggleSteeringMode: handleToggleSteeringMode,
    onCycleTiltSensitivity: handleCycleTiltSensitivity,
    onToggleDifficulty: handleToggleDifficulty,
  });

  inputController = createInputController({
    canvas,
    isRaceActive: () => session.getPhase() === "racing",
    initialSteeringMode: settings.steeringMode,
    initialTiltSensitivity: settings.tiltSensitivity,
    onReset: () => {
      if (session.getPhase() !== "menu") startRace();
    },
    onToggleCamera: handleCameraToggle,
    onToggleMute: handleMuteToggle,
    onTogglePause: handlePauseToggle,
    onToggleDebug: () => hud.toggleDebug(),
    onUserGesture: () => audio.unlock(),
    onStartMenuConfirm: (code) => {
      if (session.getPhase() === "menu" && !startMenu.isSubpanelOpen()) {
        if (code === "Space" || startMenu.isPrimaryFocused()) startRace();
      }
    },
  });
  inputController.setTouchControlsEnabled(touchMode !== "off");

  const input = inputController;
  input.attachTouchControls(overlays.getTouchElements());

  // Centralize UI/renderer reactions to lifecycle phase and team changes.
  const unsubscribeSession = session.subscribe((event) => {
    if (event.type === "team_selected") {
      renderer.syncCars(session.getRace().cars);
      return;
    }
    if (event.type === "race_finished") {
      if (event.mode === "time_trial" && Number.isFinite(event.bestLapTime)) {
        showTimeTrialSubmitUi(event.bestLapTime * 1000);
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
      input.resetAero();
      hud.resetTrackers();
    } else if (event.phase === "menu") {
      overlays.hideRaceModals();
      input.releaseAllInputs();
      renderer.syncCars(session.getRace().cars);
      hud.resetTrackers();
      startMenu.show();
    } else if (event.phase === "paused") {
      overlays.setPaused(true);
      input.releaseAllInputs();
    } else if (event.phase === "racing" && event.prevPhase === "paused") {
      overlays.setPaused(false);
    }
  });

  const loop = createGameLoop({
    onFixedUpdate: (dt) => {
      const controls = input.read();
      const race = session.getRace();
      const player = race.player;
      const isTimeTrial = session.getMode() === "time_trial";
      if (isTimeTrial) {
        const packed = packInput(controls);
        const quantized = unpackInput(packed.steer, packed.flags);
        if (session.getPhase() === "racing") {
          replayRecorder.record(controls);
        }
        session.stepFixed(quantized, dt);
        return;
      }
      const isAssisted = settings.difficulty === "easy" || settings.difficulty === "guided";
      const upcoming =
        isAssisted && session.getPhase() === "racing"
          ? getUpcomingCurveSamples(track, player.s)
          : null;
      const warning = upcoming
        ? getAssistCornerWarning(
            upcoming,
            player.speed,
            settings.difficulty === "guided" ? 9 : EASY_BRAKE_ASSIST_MARGIN,
          )
        : null;
      // Short 60ms hysteresis stops 1-frame flicker without dragging brakes out of corners
      brakeAssistHold = warning ? 0.06 : Math.max(0, brakeAssistHold - dt);
      const assistActive = Boolean(warning) || brakeAssistHold > 0;
      const shouldCloseAero = Boolean(warning && shouldAssistCloseAero(warning));
      const brakeAssistedControls = applyCornerBrakeAssist(
        controls,
        warning || (brakeAssistHold > 0 ? { speedExcess: 4.0, curvature: 0 } : null),
        settings.difficulty,
      );
      const nextControls = applyDrivingAssist(
        brakeAssistedControls,
        player,
        track,
        settings.difficulty,
      );

      // In ARCADE (easy) mode, only close Aero X on genuine tight corners and reopen cleanly on exits.
      if (settings.difficulty === "easy" && upcoming) {
        if (shouldCloseAero && controls.aeroMode === "X") {
          autoClosedAero = true;
          input.setAeroMode?.("Z");
        } else if (
          autoClosedAero &&
          !assistActive &&
          !controls.brake &&
          Math.abs(controls.steering) < 0.3 &&
          player.aeroMode === "Z"
        ) {
          let maxCurv = 0;
          for (const s of upcoming) {
            if (s.distance <= 74) maxCurv = Math.max(maxCurv, Math.abs(s.curvature || 0));
          }
          if (maxCurv < 0.0056) {
            autoClosedAero = false;
            input.setAeroMode?.("X");
            nextControls.aeroMode = "X";
          }
        }
      } else {
        autoClosedAero = false;
      }

      session.stepFixed(nextControls, dt);
    },
    onRender: ({ rawDt, fps, alpha }) => {
      const race = session.getRace();
      const countdown = session.getCountdownView();
      const showcaseRect = startMenu.getShowcaseRect();
      renderer.render(race, rawDt, countdown, showcaseRect, alpha);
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
    if (challengeId && remoteRankingClient.isConfigured()) {
      handleChallengeGhost(challengeId);
    }
  } catch {
    // ignore malformed URL params
  }

  return function destroy() {
    loop.stop();
    if (audioGateHideTimer !== null) globalThis.clearTimeout(audioGateHideTimer);
    audioGateActivateEl?.removeEventListener("click", handleAudioGateActivate);
    audioGateSilentEl?.removeEventListener("click", handleAudioGateSilent);
    unsubscribeSession();
    ttNameInputEl?.removeEventListener("input", onNameInputPreview);
    ttSubmitBtnEl?.removeEventListener("click", handleSubmitTimeTrial);
    ttShareBtnEl?.removeEventListener("click", handleShareChallenge);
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
