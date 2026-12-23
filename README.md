<p align="center">
  <img src="public/sector26-logo.svg" alt="SECTOR 26 — Carro #07 RRT4" width="640" />
</p>

# SECTOR 26 — F1 2026 Arcade Racer

A browser-based **3D & classic pseudo-3D** arcade racer inspired by the **2026 Formula 1 technical regulations** and **Ridge Racer Type 4**'s unmistakable arcade broadcast identity. Start in a six-car pack at **Ponte do Poente**, race three laps, manage ERS & Overtake Mode, and switch between **Aero Mode X / Z** to claim victory.

- **Play 3D Edition (Primary):** https://danielcreeklear.github.io/aerocar-minigame.github.io/race/
- **Landing Page:** https://danielcreeklear.github.io/aerocar-minigame.github.io/
- **Classic 2D Edition:** https://danielcreeklear.github.io/aerocar-minigame.github.io/play/
- **Technical & Design Docs:** [`docs/`](docs/README.md) · [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) · [`docs/GDD.md`](docs/GDD.md)

---

## Editions

- **3D Edition (`prototype/` · `src/v2/`):** Built with Three.js over a deterministic headless 60 Hz simulation (`src/v2/simulation/`), procedural 3D Formula cars, sunset coastal circuit with bridge and tunnel acoustics, AudioWorklet combustion sound synthesis, and an RRT4-inspired HUD & start menu.
- **Classic 2D Edition (`play/` · `src/`):** The original scanline pseudo-3D projection racer with telemetry overlay, tutorial, physics sandbox, and hybrid Firebase/localStorage leaderboard.

---

## Features

The following list describes the **classic 2D edition**. For the primary 3D edition, see
[Editions](#editions) and [3D controls and assists](#3d-controls-and-assists).

- **2D road projection renderer** — scanline horizon projection with depth scaling, curbs, and racing-line markings
- **Procedural circuit generation** — seeded LCG produces a fixed layout of straights, curves, chicanes, and hairpins
- **Dual aerodynamic modes (X / Z)** — switchable mid-race with distinct physics profiles for each mode
- **ERS energy system** — boost drains the battery; braking, coasting, and drifting regenerate it
- **Full physics simulation** — longitudinal speed, lateral forces, slip, drift state, off-track penalties, and wall bouncing
- **5 rival cars** — start around the player, with distinct speeds, liveries, lateral movement, and collision detection
- **Race position** — see your place during the race and at the finish
- **Cone obstacles** — clusters on long straights with collision speed penalties
- **Skid marks** — persistent skid layer rendered on a separate canvas, colour-coded by aero mode
- **Global leaderboard** — race times saved to Firebase Firestore with a localStorage fallback
- **Interactive tutorial** — 5-step condition-based tutorial on first run
- **Physics sandbox** — dedicated state for testing physics parameters
- **Camera effects** — speed-triggered shake, Mode Z braking zoom, lateral lookahead
- **Telemetry overlay** — in-game debug HUD with JSON/CSV export
- **Responsive canvas** — adapts to any viewport; supports keyboard, touch, and gyroscope steering

---

## Aero Modes

The following values describe the **classic 2D edition**; the 3D edition has its own vehicle model.
Both editions use a strategic mechanic inspired by the 2026 F1 regulations:

|                  | **Mode X** — Low Drag              | **Mode Z** — High Downforce   |
| ---------------- | ---------------------------------- | ----------------------------- |
| **Top speed**    | High (23 units/s)                  | Lower (19 units/s)            |
| **Acceleration** | Fast (0.25)                        | Slower (0.20)                 |
| **Lateral grip** | Low (0.82) — spins in corners      | High (0.97) — stable at speed |
| **Drag**         | 0.996 (less drag)                  | 0.993 (more drag)             |
| **Best used on** | Long straights (blue-tinted zones) | Curves, hairpins, chicanes    |
| **Badge colour** | Blue (`#4870a8`)                   | Red (`#c00020`)               |

Entering a hairpin in Mode X will cause the car to lose grip and spin out. Switching at the right moment is key to a fast lap.

---

## Controls

### 3D controls and assists

The car accelerates automatically. Use **Left/Right** or **A/D** to steer, **Down/S** to brake,
and **Up/Space/W** for ERS boost. **X** selects low-drag mode, **Z** selects high-grip mode,
and **E/Shift** toggles between them. Braking also selects Z.

In races and practice, **ARCADE** can assist with braking and aero in corners, recovery and
impacts; **GUIDED** provides gentler recovery and impact assistance and can select Z in corners;
**PRO** disables those driving assists. Time Trial bypasses them regardless of the selected
setting. Automatic acceleration and the switch to Z when braking still apply.

### Classic 2D controls

### Keyboard

| Key                            | Action                             |
| ------------------------------ | ---------------------------------- |
| `↑` / `Space` / `Enter` (hold) | Start / ERS boost (drains battery) |
| `↓`                            | Brake (regenerates battery)        |
| `←` / `→`                      | Steer left / right                 |
| `A` / `D`                      | Steer left / right (alternative)   |
| `S`                            | Brake (alternative)                |
| `X` / `Z`                      | Toggle Aero Mode (X ↔ Z)           |

### Touch (Mobile)

| Zone                     | Action                    |
| ------------------------ | ------------------------- |
| Hold left area           | Brake / regenerate ERS    |
| Hold right area          | Boost / drain ERS         |
| Drag center left / right | Steer                     |
| Tap bottom-center        | Toggle Aero Mode          |
| Tilt device              | Optional steering control |

Use **Treino rápido · 1 volta** no menu para praticar sem rivais nem registro de tempo.
Em **Ajustes → Direção mobile**, escolha inclinação ou botões/arrasto antes de começar;
ARCADE e GUIADO incluem recuperação de pista e impactos mais suaves, enquanto PRO mantém
a física sem essas assistências.

### Device Tilt (Gyroscope)

Tilt left/right to steer. A ±3° dead zone prevents drift; full steering authority at ±35°. On iOS, the browser will request motion permission on first interaction.

---

## HUD Elements

The following table describes the **classic 2D edition**.

| Element             | Location      | Description                                                                 |
| ------------------- | ------------- | --------------------------------------------------------------------------- |
| **Speedometer**     | Bottom-right  | Current speed in km/h, parallelogram panel                                  |
| **Battery bar**     | Bottom-left   | ERS charge level; drains on boost, fills on brake / coast / drift           |
| **Aero badge**      | Bottom-center | Current mode (X = blue / Z = red); tap or press to toggle                   |
| **Lap panel**       | Top-right     | Current lap time and lap count (`X / 3`)                                    |
| **Curve indicator** | Top-center    | Arrow showing the next corner's direction; white → orange → red by severity |
| **Grip warning**    | On-screen     | Flashes when the car is approaching the traction limit                      |

---

## Getting Started

### Prerequisites

- A modern browser (Chrome, Firefox, Edge, Safari)
- [Node.js 22](https://nodejs.org/) — required for the Vite dev server; optional if using `http-server`

### Run locally (no build)

```bash
npx http-server -p 8080 -c-1
```

Open [http://localhost:8080](http://localhost:8080). No bundler or build step required for basic use — the project uses native ES modules loaded directly by the browser.

Alternatively, use the VS Code task **"Start local server"** included in the workspace.

### Run with Vite (dev server + HMR)

```bash
npm install
npm run dev
```

### Build for production

```bash
npm run build    # outputs to /dist
npm run preview  # preview the production build locally
```

### Environment variables

Create a `.env.local` file based on `.env.example`:

```
VITE_FIREBASE_API_KEY=your_firebase_api_key_here
```

Without this key the ranking system gracefully falls back to `localStorage` only — the game is fully playable offline.

---

## Deployment

The project is automatically deployed to **GitHub Pages** on every push to `main` via `.github/workflows/deploy.yml`:

1. `npm run build` is executed with the `FIREBASEAPIKEY` GitHub secret injected.
2. The `dist/` folder is published to GitHub Pages.
3. **semantic-release** (`.releaserc.json`) bumps the version and creates a GitHub release based on [Conventional Commits](https://www.conventionalcommits.org/).

The main Vite entries are `index.html` (landing page), `race/index.html` (Three.js 3D edition), and `play/index.html` (classic 2D game). The old `/prototype/` route forwards existing links to `/race/`.

---

## Project Structure

```
aerocar-minigame/
├── index.html                  Landing page (prioritizes 3D edition)
├── prototype/                  3D Edition entry point (Three.js)
│   └── index.html
├── play/
│   └── index.html              Classic 2D game entry point
├── public/
│   ├── sector26-logo.svg       Official RRT4 #07 vector logo
│   └── sector26-icon.svg       App icon / favicon
├── docs/                       GDD, architecture, and visual identity
├── style.css                   Global classic 2D styles (full-screen canvas)
├── vite.config.js              Vite config (three entry points, base URL)
├── .env.example                Environment variable reference
└── src/
    ├── v2/                     SECTOR 26 3D Edition (modular simulation, Three.js, AudioWorklet, HUD)
    ├── main.js                 Bootstrap — creates classic 2D Game instance
    ├── landing.js              Landing page JS & Ponte do Poente circuit map
    ├── constants/              All tuning values (physics, rendering, UI, track gen)
    ├── core/
    │   ├── game.js             Main Game class (state machine, update loop, I/O wiring)
    │   └── game-loop.js        requestAnimationFrame wrapper
    ├── entities/
    │   ├── car.js              Car state and helpers (toggle, boost, brake)
    │   ├── track.js            Procedural track generation and sampling
    │   ├── rival-car.js        5 rival cars with liveries and staggered positions
    │   └── obstacle.js         Cone obstacle clusters
    ├── systems/
    │   ├── aero.js             Aero mode profiles (LowDragMode X, HighDownforceMode Z)
    │   ├── energy.js           ERS battery manager (boost drain, regen)
    │   ├── input.js            Keyboard / touch / gyroscope input controller
    │   ├── rival-physics.js    Rival car movement and lateral sway
    │   ├── tutorial-manager.js Tutorial step progression
    │   └── physics/
    │       ├── index.js        Physics orchestration
    │       ├── longitudinal.js Forward speed, boost, drag, off-track penalties
    │       ├── lateral.js      Lateral forces, slip, drift, wall bounce
    │       └── telemetry.js    Debug telemetry data extraction
    ├── rendering/
    │   ├── renderer.js         Top-level renderer (camera, zoom, shake, draw order)
    │   ├── track-renderer.js   2D road projection renderer
    │   ├── car-renderer.js     Car sprite, heading, boost trail
    │   ├── hud-renderer.js     HUD orchestration
    │   ├── screen-renderer.js  Start / preview / game-over / leaderboard screens
    │   ├── rival-renderer.js   Rival car rendering
    │   ├── obstacle-renderer.js Cone rendering
    │   ├── skid-layer.js       Persistent skid mark canvas layer
    │   └── hud/                Individual HUD widget renderers
    ├── menu/
    │   ├── StateManager.js     State machine (transition, update, render, pointer events)
    │   └── states/             Screen state classes (StartMenu, Race, GameOver, etc.)
    ├── ranking/
    │   ├── RankingService.js           Load, save, and sort leaderboard entries
    │   ├── HybridRankingRepository.js  Firebase-first with localStorage fallback
    │   ├── FirebaseRankingRepository.js Firebase Firestore CRUD
    │   └── LocalStorageRankingRepository.js localStorage CRUD
    ├── telemetry/
    │   └── telemetry-manager.js  In-game debug overlay and CSV/JSON export
    └── utils/
        ├── math.js             clamp, lerp, formatTime, seeded RNG
        ├── canvas.js           Responsive canvas sizing and font scale helpers
        └── platform.js         Mobile detection, iOS permission handling
```

---

## Physics Overview

The simulation uses a **track-local coordinate system**:

- **Z axis** — longitudinal progress along the track (0 → lap length, wraps on completion)
- **Lateral offset** — car's deviation from the track centreline (clamped to ±100 units)

Each frame:

1. Curve state and upcoming curvature are sampled from the track data
2. **Longitudinal**: speed is updated (acceleration, drag, boost drain, off-track penalty)
3. **Lateral**: centrifugal force is applied; steering input adjusts heading → lateral velocity; slip is calculated; drift state is evaluated
4. Boundary checks apply wall bounce or grass-surface drag cap
5. Car Z position advances; lap counter increments on wrap

Off-track severely limits top speed and triggers a dust particle timer. Drifting (slip between 0.18–0.65) rewards the player with ERS regen at 6.0/s.

---

## License

See [LICENSE](LICENSE).
