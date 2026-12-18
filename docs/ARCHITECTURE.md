# Arquitetura Técnica — SECTOR 26

O repositório convive com duas gerações do jogo: a **Era Clássica (2D)** e a **Evolução 3D (v2)**.

---

## 1. Pontos de Entrada

| Rota / Arquivo                            | Papel                           | Engine    |
| ----------------------------------------- | ------------------------------- | --------- |
| `index.html` + `src/landing.js`           | Landing page do projeto         | HTML/CSS  |
| `play/index.html` + `src/main.js`         | Jogo 2D completo (Era Clássica) | Canvas 2D |
| `prototype/index.html` + `src/v2/main.js` | Evolução 3D (Circuito Aurora)   | Three.js  |

Configurados em `vite.config.js` com base `/aerocar-minigame.github.io/` para publicação no GitHub Pages.

---

## 2. Arquitetura da Era Clássica (`src/`)

- `src/constants/` — Parâmetros de física, pistas, UI, responsivo e configuração de corrida.
- `src/core/` — Loop principal (`game-loop.js`), orquestrador (`game.js`), controle de corrida (`race-controller.js`).
- `src/entities/` — `car.js`, `rival-car.js`, `track.js`, `track-generation.js`, `obstacle.js`.
- `src/systems/` — `aero.js`, `energy.js`, `input.js`, `device-steering.js`, `rival-physics.js`, `physics/` (`longitudinal.js`, `lateral.js`).
- `src/rendering/` — Projeção de pista 2D, carro, camada de marcas de pneu (`skid-layer.js`), HUD (`hud/`) e telas RRT4 (`screens/`).
- `src/menu/` — Máquina de estados (`StartMenu`, `TrackPreview`, `Race`, `Tutorial`, `PhysicsSandbox`, `Settings`, `Leaderboard`, `GameOver`).
- `src/ranking/` — Persistência híbrida Firebase Firestore + fallback em `localStorage`.
- `src/telemetry/` — Overlay e exportação CSV/JSON.

---

## 3. Arquitetura da Evolução 3D (`src/v2/`)

Construída com separação rígida entre **simulação determinística** (testável em Node headless sem navegador) e **camada de apresentação**:

- `src/v2/config/` — `palette.js` (paleta RRT4 e 6 equipes com personalidade) e `rules.js` (parâmetros centralizados de veículo, regras F1 2026 e defaults de corrida).
- `src/v2/tracks/` — `index.js` (catálogo `TRACK_CATALOG` e `createTrack`), `geometry.js` (spline Catmull-Rom reamostrada por comprimento de arco $s$, frames _twist-free_ com banking, projeção em $O(1)$) e `aurora-prototype.js` (pontos de controle e setores do Circuito Aurora).
- `src/v2/simulation/` — `powertrain.js` (regras MGU-K / ERS / marchas F1 2026), `vehicle.js` (física simcade 60 Hz, círculo de tração, Modo X/Z, colisão com barreira), `collisions.js` (colisão carro-carro por dois círculos), `ghost.js` (gravação e interpolação da melhor volta) e `race.js` (PRNG determinístico, eventos por tick, vácuo, classificação e splits de setor).
- `src/v2/game/` — `game-loop.js` (fixed timestep 60 Hz com interpolação `alpha`) e `session.js` (máquina de estados `menu -> countdown -> racing -> paused -> finished` com `subscribe` de eventos).
- `src/v2/ai/driver.js` — Pilotos rivais baseados em _lookahead_ de curvatura, linha de corrida, desvio/ultrapassagem e estratégia de aero/ERS.
- `src/v2/input/input.js` — Normalização única de teclado e toque em `InputCommand`.
- `src/v2/storage/repositories.js` — Repositórios de preferências e recordes locais com sanitização.
- `src/v2/rendering/` — `renderer-3d.js`, `environment-3d.js`, `circuit-3d.js`, `track-ribbons.js`, `car-geometry.js`, `formula-car-3d.js`, `camera-3d.js`, `effects-3d.js`.
- `src/v2/audio/` — `engine-audio.js` (orquestrador Web Audio + AudioWorklet), `combustion-worklet.js` (DSP de combustão/escapamento) e `audio-sfx.js` (efeitos sonoros one-shot).
- `src/v2/ui/` — `hud.js`, `start-menu.js`, `minimap.js` e `overlays.js` (modais de pausa/resultado e botões de ação desacoplados do `main.js`).

### Regra de Ouro dos Módulos v2

`rendering/`, `ui/` e `audio/` são **somente leitura** sobre `VehicleState` e `RaceState`. Toda regra de física, colisão, tempo de volta e progressão vive exclusivamente em `src/v2/simulation/` e `src/v2/tracks/`.

---

## 4. Comandos Úteis

```bash
npm run dev           # Servidor Vite local com HMR
npm run build         # Build de produção em dist/
npm test              # Suíte Node Test Runner (race, v2-simulation e v2-architecture)
npm run format:check  # Validação Prettier
```
