# Contratos Congelados — `CORTE AO VIVO` & `Volta 8`

> **Uso:** todos os agentes da Onda 1 (`A1`, `A3`, `B1`, `B2`, `B3`) implementam exatamente estas assinaturas e nomes. `C1` conecta tudo sem precisar adaptar interfaces. Se um contrato precisar mudar, documente no handoff antes de alterar.

---

## 1. Identificadores de modo

| ID (`mode`)    | Nome na UI         | Papel                            | Regras de física                                                  |
| -------------- | ------------------ | -------------------------------- | ----------------------------------------------------------------- |
| `"live_cut"`   | `CORTE AO VIVO`    | Carro-chefe (destaque principal) | `CURRENT_RULES_VERSION` (`2026.4`), **6 carros**                  |
| `"volta8"`     | `Volta 8`          | Modo 2 experimental/viral        | `CURRENT_RULES_VERSION` (`2026.4`), **MVP em `aurora-prototype`** |
| `"race"`       | `Clássico`         | Preservado em segundo plano      | Inalterado                                                        |
| `"time_trial"` | `Contra o relógio` | Preservado e determinístico      | Inalterado (`2026.3` / `2026.4`)                                  |

---

## 2. Contrato `A1` — `CORTE AO VIVO`

### `src/v2/config/live-cut-rules.js`

```js
export const LIVE_CUT_RULES = {
  warmupSec: 12.0,
  cutIntervalSec: 16.0,
  warningWindowSec: 5.0,
  eliminationFreezeSec: 0.5,
  audienceStart: 100,
  audienceDrainPerSec: 6.0, // fase de corte (calibrável por A2)
  audienceFinalDrainPerSec: 3.0, // final 1v1 (metade)
  audienceDrySpellFactor: 0.25, // >110m de rivais e fora de curva
  drySpellRivalDistM: 110,
  drySpellCurvatureMax: 0.008,
  gainNearMiss: 22,
  gainDriftShort: 14,
  gainDriftDeep: 22,
  gainApexX: 12,
  gainOverdrivePerSec: 6, // além de pausar a drenagem
  gainDuelWon: 30,
  spStart: 100,
  spGapThresholdM: 8,
  spDrainMaxPerSec: 18,
  spDrainPerMeter: 0.28,
  spWallHitPenalty: 10,
  spKoHitstopSec: 0.08,
  minActiveCarsForCut: 2,
};
```

### `src/v2/simulation/live-cut.js` (puro — zero DOM / zero Three.js)

```js
export function createLiveCutState(rules = LIVE_CUT_RULES);
// Retorna:
// {
//   phase: "warmup" | "cut" | "final" | "lost_audience" | "lost_cut" | "lost_sp" | "won",
//   elapsedSec: 0,
//   cutTimerSec: rules.warmupSec,   // conta até 0 (warmup -> 1º corte -> 16s...)
//   warningActive: false,           // true nos últimos warningWindowSec do corte
//   cutsCompleted: 0,
//   eliminatedIds: [],              // Set-like array em ordem de queda
//   onTargetCarId: null,            // último carro ativo (batata quente)
//   prevOnTargetCarId: null,
//   audience: 100,
//   audienceDrySpell: false,
//   lastRechargeSource: null,       // "near_miss" | "drift" | "apex_x" | "overdrive" | "duel_won"
//   finalRivalId: null,
//   playerSp: 100,
//   rivalSp: 100,
//   koHitstopTimer: 0,
//   eliminationFreezeTimer: 0,
//   disableRubberBanding: false,    // true quando phase === "final"
// }

export function stepLiveCut({ state, race, dt, events = [], rules = LIVE_CUT_RULES });
// Retorna array de eventos novos do modo:
// - { type: "live_cut_phase", phase }
// - { type: "live_cut_warning_tick", secondsLeft }       // 5, 4, 3, 2, 1
// - { type: "live_cut_target_swapped", fromId, toId }    // batata quente
// - { type: "live_cut_eliminated", carId, isPlayer, remainingCount }
// - { type: "live_cut_recharge", source, amount, audience }
// - { type: "live_cut_sp_hit", isPlayer, amount, playerSp, rivalSp }
// - { type: "live_cut_end", outcome: "won" | "lost_audience" | "lost_cut" | "lost_sp", reasonCode }
//
// Compatibilidade com eventos existentes de src/v2/simulation/race.js:
// - race.events emite: "duel_won", "wall_hit", "lap_completed", "car_finished", "sector_split".
// - Para near-miss, apexX e drift mini-turbo, ler deltas nos timers/flags de race.player
//   (ex: nearMissIds / apexXFlashTimer / driftCharge) de forma pura e defensiva —
//   ou aceitar também eventos opcionais { type: "near_miss" | "apex_x" | "drift_mini_turbo", deep }
//   para facilitar testes unitários e validação Monte Carlo.
// - Ao eliminar um rival, marcar rival.eliminated = true e não incluí-lo no ranking ativo.

export function getLiveCutHudModel(state, race);
// Retorna objeto compacto pronto para B2:
// {
//   phase, audience, warningActive, cutTimerSec, countdownDigit,
//   activeCount, totalCount, isPlayerOnTarget,
//   audienceDrySpell, playerSp, rivalSp, rivalName,
//   outcomeReason: string | null,   // <= 4 palavras PT-BR
// }
```

---

## 3. Contrato `A3` — `Volta 8`

### `src/v2/config/volta8-anomalies.js`

Exatamente **12 anomalias dinâmicas** (sem `#6 câmera inclinada` e sem `#12 portão invertido`):

| ID                  | Título pós-erro (≤ 5 palavras) | Tipo         | Dica visual p/ mudo                                         |
| ------------------- | ------------------------------ | ------------ | ----------------------------------------------------------- |
| `wrong_way_rival`   | `Rival na contramão`           | dinâmica     | Carro vindo de frente + farol piscando                      |
| `frozen_grid`       | `Grid parado te olhando`       | dinâmica     | 5 carros imóveis em fila na reta                            |
| `mirror_clone`      | `Seu clone atrás`              | dinâmica     | Carro idêntico 12m atrás espelhando curvas                  |
| `red_rain`          | `Chuva vermelha`               | atmosfera    | Chuva escarlate em todo o quadro                            |
| `blackout_night`    | `Apagão na pista`              | atmosfera    | Luz cai para noite + faróis acesos                          |
| `eclipse_sky`       | `Céu de eclipse`               | atmosfera    | Céu índigo/âmbar de eclipse (substitui antiga #6)           |
| `lying_speedo`      | `Velocímetro em 999`           | hud          | `999 KM/H` fixo + shift LEDs no máximo                      |
| `loop_counter_8`    | `HUD travado em 8/8`           | hud          | Marcador de volta pisca `VOLTA 8/8`                         |
| `silence_heartbeat` | `Som cortado no túnel`         | áudio+visual | Motor mutado + pulso de borda + ícone `SEM ÁUDIO`           |
| `upward_rain`       | `Chuva subindo`                | shader       | Gotas sobem do asfalto (`uRainScroll` invertido)            |
| `giant_rival`       | `Rival gigante`                | dinâmica     | 1 rival escala `2.2×` ocupando 1 faixa                      |
| `checker_grid`      | `Xadrez na pista toda`         | overlay      | Faixa xadrez P&B pulsante no asfalto (substitui antiga #12) |

Exportação obrigatória:

```js
export const VOLTA8_CONFIG = {
  targetLap: 8,
  anomalyChance: 0.65,
  normalChance: 0.35,
  gateLeftLabel: "NORMAL",
  gateRightLabel: "ANOMALIA",
  resetFreezeSec: 0.45,
  trackId: "aurora-prototype",
};

export const VOLTA8_ANOMALIES = [
  // { id, labelPt, category, requiresVisualCueForMute, hint, minVisibleSec: 2.5 }
];
```

### `src/v2/simulation/volta8.js` (puro — zero DOM / zero Three.js)

```js
export function createVolta8State(seed = 1337, config = VOLTA8_CONFIG);
// Retorna:
// {
//   lapIndex: 0,             // 0..8 (vence ao acertar saindo da volta 7 -> 8)
//   activeAnomalyId: null,   // null = volta NORMAL
//   seenAnomalyIds: [],      // sem repetição até completar o ciclo
//   status: "playing" | "resetting" | "won",
//   resetTimerSec: 0,
//   lastResult: null,        // { correct, choseAnomaly, actualAnomalyId, messagePt }
//   streak: 0,
//   bestStreak: 0,
//   totalMistakes: 0,
//   gateHighlight: null,     // "left" | "right" | null
// }

export function evaluateVolta8Gate(state, playerLateralD, rng = null);
// Regra espacial:
// - playerLateralD < 0  -> faixa ESQUERDA ("normal")
// - playerLateralD >= 0 -> faixa DIREITA  ("anomaly")
// Se acertar: lapIndex += 1 (se === targetLap -> status = "won"), sorteia próxima volta.
// Se errar:   lapIndex = 0, status = "resetting", resetTimerSec = config.resetFreezeSec,
//             lastResult.messagePt = anomalia.labelPt OU "Era normal" (<= 5 palavras).

export function stepVolta8(state, dt, playerLapCompleted, playerLateralD, rng = null);
// Retorna eventos:
// - { type: "volta8_correct", lapIndex }
// - { type: "volta8_reset", messagePt, actualAnomalyId }
// - { type: "volta8_won", totalMistakes }
// - { type: "volta8_next_lap", lapIndex, anomalyId }

export function getVolta8VisualDirectives(state);
// Retorna objeto determinístico que B3, B2 e B1 consomem:
// {
//   anomalyId, // null garante 100% estado Normal (Gate H1)
//   rainTint: null | "#d91f2e",
//   rainDirection: 1 | -1,
//   rainForceActive: boolean,
//   skyMode: null | "blackout" | "eclipse",
//   checkerOverlay: boolean,
//   speedoOverride: null | 999,
//   lapLabelOverride: null | "VOLTA 8/8",
//   muteEngineWithHeartbeat: boolean,
//   carBehavior: null | "wrong_way" | "frozen_grid" | "mirror_clone" | "giant_rival",
// }
```

---

## 4. Contrato `B1` — `src/v2/audio/mode-sfx.js`

```js
export function createModeSfx({ getContext, getBus, isMuted });
// Retorna:
// {
//   playCutCountdownTick(secondsLeft), // 5..1 — pitch crescente seco (sem estourar)
//   playTargetSwapped(),               // tranco grave+metálico de "batata quente"
//   playRivalEliminated(),             // impacto curto de transmissão
//   playAudienceRecharge(source),      // clique/subida discreta proporcional ao ganho
//   playSignalLost(),                  // corte abrupto de TV (fade-out/static curto)
//   playSpKo(),                        // impacto final 1v1 + acorde seco
//   playVolta8Correct(),               // confirmação limpa de portão
//   playVolta8Reset(),                 // estática curta 0.35s
//   playHeartbeatPulse(intensity = 1), // usado por silence_heartbeat (respeita muted)
//   dispose(),
// }
```

---

## 5. Contrato `B2` — HUD & Overlays Mobile (`race/modes.css`)

**Orçamento obrigatório (Sweller/Cowan):** `CORTE AO VIVO` mantém **≤ 4 blocos visíveis** em retrato `390×844`.

### `src/v2/ui/live-cut-hud.js`

```js
export function createLiveCutHud(rootElement);
// Cria elementos próprios com prefixo #lc- e classes .lc-* (estilizados em race/modes.css):
// - #lc-master-bar (audiência 0–100% + flash/contagem 5..1 nos últimos 5s)
// - #lc-pos-pill (ex: "4/6", compacto)
// - #lc-sp-panel (duas barras VOCÊ vs RIVAL — só visível em phase === "final")
// - #lc-end-overlay ("SINAL CAIU" / "CORTADO" / "K.O." + botão #lc-retry-btn "DENOVO" >= 44px)
//
// Métodos:
// { setActive(bool), update(hudModel), onRetry(fn), dispose() }
```

### `src/v2/ui/volta8-hud.js`

```js
export function createVolta8Hud(rootElement);
// Prefixos #v8- e classes .v8-*:
// - #v8-lap-badge ("VOLTA 0/8" .. "VOLTA 8/8")
// - #v8-gate-hint ("← NORMAL | ANOMALIA →" compacto, só nos últimos 260m antes da largada)
// - #v8-mute-cue (ícone + "SEM ÁUDIO" — só ativo quando muteEngineWithHeartbeat === true)
// - #v8-heartbeat-vignette (borda pulsante sutil para acessibilidade sem som)
// - #v8-reset-overlay (<= 5 palavras explicando erro/acerto + estática 0.45s)
// - #v8-win-overlay ("ESCAPE · VOLTA 8" + botão #v8-retry-btn >= 44px)
//
// Métodos:
// { setActive(bool), update(state, directives, distToStartM), onRetry(fn), dispose() }
```

---

## 6. Contrato `B3` — Controladores Visuais 3D (Zero Rebuild de Merge)

### `src/v2/rendering/live-cut-visuals.js`

```js
export function createLiveCutVisuals(scene);
// Cria grupo dinâmico "live-cut-fx" com <= 3 draw calls extras:
// - Anel/indicador discreto de zona vermelha no carro onTarget (sem cone gigante AI slop!)
// - Pulso de luz ambiente/borda de portão nos últimos 5s
// Métodos:
// { setActive(bool), update({ model, cars, dt }), dispose() }
```

### `src/v2/rendering/volta8-visuals.js`

```js
export function createVolta8Visuals(scene, track);
// Cria grupo dinâmico "volta8-fx" (preserva malhas estáticas intactas!):
// - Portão binário pintado na reta inicial (faixa ESQ verde fosco / DIR vermelha fosca,
//   reusando width real 13.5–15.0m; visível apenas com setActive(true))
// - Decal de asfalto xadrez ("checker_grid") ao longo da reta inicial
// - Clone espelhado ("mirror_clone") usando malha leve sem sombras
// Métodos:
// {
//   setActive(bool),
//   getEnvOverrides(directives), // retorna overrides puros para environment-3d.js
//   update({ directives, playerCar, rivalCars, elapsedTime, dt }),
//   dispose(),
// }
```

### Campos opcionais de override para `C1` conectar em `environment-3d.js`

```js
// rainTint: null | "#d91f2e"
// rainDirection: 1 | -1
// rainForceActive: boolean
// skyMode: null | "blackout" | "eclipse"
```

> **Invariante obrigatória:** quando `directives.anomalyId === null`, todos os overrides voltam imediatamente para `null` / `1` / `false`, restaurando o estado **Normal 100% determinístico** (Gate `H1`).
