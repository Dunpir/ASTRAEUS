# ASTRAEUS — AstraGuard AI Space Mission Planning & Safety Platform

**ASTRAEUS** is a mission-control web application and scientific computing platform for **AstraGuard: AI-Powered Space Mission Planning & Safety System**. It combines real-time 3D orbital mechanics, explainable machine learning, reinforcement learning collision avoidance, and multi-objective mission optimization in an offline-capable full-stack workspace.

---

## Key Features

- **3D Mission Control (`/`, `/control`)**:
  - Custom GLSL 3D Earth blending day albedo, night city lights across the live UTC sun terminator, ocean specular glint, rotating clouds, and Fresnel atmosphere glow.
  - 156 bundled real satellite TLEs (`ISS (ZARYA)`, `CSS (TIANHE)`, `HST (HUBBLE)`, `Starlink`, `GPS`, `Galileo`, `GLONASS`, `NOAA`, `GOES`, `Sentinel`, `Landsat`) + 3,000 deterministic synthetic debris fragments peaking at 750–850 km and 1,400 km.
  - Vectorized `sgp4` (`SatrecArray`) propagation + Web Worker coordinate transformation + InstancedMesh rendering at 60 fps with automatic FPS quality fallback.
  - Time controls (`1x`–`10000x`, reverse, pause/play, UTC timeline scrubber, Jump to Now), 9 layer toggles, catalog search, and camera `Track` mode.
- **Conjunction Risk ML & Monte Carlo (`/conjunctions`)**:
  - `scipy.spatial.cKDTree` sub-step closest-approach screening (`GET /api/conjunctions`).
  - `GradientBoostingClassifier` + `GradientBoostingRegressor` cached via `joblib` (`ROC-AUC = 0.9694`) with per-event `shap.TreeExplainer` feature attributions.
  - 1,000–5,000 sample anisotropic Monte Carlo encounter sampler (`POST /api/montecarlo`) with 95% confidence intervals and miss-distance histogram.
  - Live WebSocket alert stream (`WS /ws/alerts`), TCA countdowns, and 3D covariance uncertainty ellipsoids.
- **Multi-Objective Mission Planner (`/planner`)**:
  - NSGA-II Pareto optimization (`POST /api/plan`) across Collision Risk, Delta-V, Ground Coverage %, and Cost ($M) with 8 global launch sites.
  - Interactive Pareto scatter plot (click any candidate to preview orbit on the 3D globe), 7×8 launch-window risk heatmap, SHAP driver breakdown, and 25-year IADC deorbit sustainability calculator.
- **Kessler Syndrome Cascade Simulator (`/kessler`)**:
  - Simplified NASA Standard Breakup model (`POST /api/cascade`), expanding 3D fragment shells with shockwave ring & camera shake, secondary collision feedback, Before/After shell-risk chart, and Active Debris Removal (ADR) toggle.
- **Collision Avoidance Lab (`/avoid`)**:
  - Side-by-side comparison of Classical Clohessy-Wiltshire minimum-Δv burns (`POST /api/avoid/classical`) vs a custom Gymnasium `CollisionAvoidanceEnv` + Stable-Baselines3 PPO agent (`POST /api/avoid/rl`) with live WebSocket PPO retraining (`/ws/rl/train`).
- **AI Mission Copilot (Global Drawer, `C` shortcut)**:
  - Rule-based NLP intent parser (`POST /api/copilot`, optional `.env` `LLM_API_KEY`) with Web Speech API microphone input & spoken replies toggle, dispatching real navigation, planner, Kessler, and globe layer actions.
- **Advanced Modules**:
  - **Space Weather (`/weather`)**: F10.7 / Kp timelines, G4 geomagnetic storm banner, and 30-day thermospheric drag orbit decay comparison.
  - **Constellation Designer (`/constellation`)**: Walker Delta/Star generator with 3D colored orbital planes, glowing inter-satellite links, coverage heatmap, and debris exposure score.
  - **Ground Stations & Passes (`/stations`)**: 10 preset global DSN/ESA/ISRO/JAXA/KSAT stations + click-anywhere-on-3D-Earth station placement, AOS/LOS pass predictions, and SVG Polar Sky Plot.
  - **Telemetry Anomaly Detection (`/telemetry`)**: Live WebSocket (`WS /api/telemetry/stream`) scored by `IsolationForest` + PyTorch MLP Autoencoder with injectable spacecraft bus faults (`POST /api/telemetry/fault`).
- **Reports, Persistence & Polish (`/missions`, `/settings`, `/about`)**:
  - Multi-page Mission Safety PDF export (`jsPDF` + ReportLab `/api/report/pdf`), SQLite saved mission comparison, units/timezone/quality/color-blind settings, keyboard shortcuts (`Space`, `[`, `]`, `/`, `C`, `G`, `?`), Mission Mode auto-tour, and Konami-code retro terminal.

---

## Architecture

```text
Bundled 156 TLEs + 3,000 Debris
   └──► Vectorized SGP4 (SatrecArray) ──► FastAPI REST + WebSockets
           ├──► cKDTree Screener ──► GBDT + SHAP + Monte Carlo
           ├──► NSGA-II Planner ───► SQLite (SQLModel)
           ├──► Kessler / CW / PPO ─► 3D React Three Fiber + InstancedMesh
           └──► IsolationForest + PyTorch Autoencoder ──► Recharts + PDF
```

Detailed diagrams and ML/RL model cards live in [docs/architecture.md](docs/architecture.md) and [docs/model_cards.md](docs/model_cards.md).

---

## Quick Start (Fresh Clone)

### Prerequisites
- **Node.js** 18+ (`v24.20.0` verified) & **npm**
- **Python 3.11** (`/opt/homebrew/bin/python3.11` on macOS)

### One-Command Install & Launch

```bash
# 1. Copy optional environment config (all features work offline with blank LLM_API_KEY)
cp .env.example .env

# 2. Install backend (Python 3.11 venv) & frontend dependencies
make install

# 3. Start both FastAPI (port 8000) and Vite (port 5173)
npm run dev
```

Open **http://localhost:5173** in your browser. Interactive OpenAPI docs are available at **http://localhost:8000/docs**.

---

## Testing & Linting

```bash
# Run backend pytest suite + frontend Vitest unit tests
make test

# Run Ruff (backend) + ESLint & Prettier (frontend)
make lint
```

---

## Honest Limitations & Future Work

- **Synthetic Data & Labels**: The 3,000-object debris catalog and GBDT training encounters are synthetically generated from realistic altitude shell distributions rather than live Space-Track Conjunction Data Messages (CDMs).
- **Simplified Orbital Physics**: Uses SGP4 mean-element propagation, linearized Clohessy-Wiltshire relative motion, exponential atmospheric drag, and simplified NASA breakup scaling rather than high-precision numerical force integration (Cowell / EGM2008).
- **Future Work**: Live Space-Track / CelesTrak TLE ingestion, full 6×6 covariance propagation, and multi-satellite cooperative constellation avoidance.
