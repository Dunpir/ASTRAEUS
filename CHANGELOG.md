# Changelog

All notable changes to **ASTRAEUS** (AstraGuard front end & platform) will be documented in this file.

## [0.9.2] - Evaluator Demo Suite, Video Capture & Agentic Groq Copilot
### Added & Improved
- **Direct Conjunction → Split-Sim Link**: Added **"Impact vs. Avoid"** button on `/conjunctions` linking directly into `/avoid` pre-loaded with the selected conjunction (`avoidanceConjunctionId`).
- **Richer Impact vs. Avoidance Split Sim**: Stretched synchronized encounter timeline to `T-120s .. TCA .. T+90s` (~14s loop), added `0.5x / 1x / 2x` speed toggle, live 3D separation vector line (`DynamicSeparationLine`), and 52 shattering shards + incandescent impact embers.
- **Built-in 3D Video Recorder**: Added `useCanvasRecorder.ts` and `RecordClipButton.tsx` across `/avoid` (side-by-side dual-canvas compositing), `/control`, and `/kessler` supporting `.mp4` (Safari/macOS) and `.webm` clip downloads.
- **5-Stop Narrated Evaluator Tour**: Added `EvaluatorTourOverlay.tsx` in the top bar guiding reviewers through `/control`, `/conjunctions`, `/avoid`, `/kessler`, and `/planner` with optional Neerja TTS narration.
- **Groq Multi-Step Agentic Actions**: Upgraded `copilot.py` and `CopilotDrawer.tsx` so Groq (`openai/gpt-oss-20b`) outputs structured JSON action sequences for compound requests alongside conversational orbital answers.

## [0.9.1] - Side-by-Side Impact vs. Avoidance Simulator & Groq Copilot
### Added & Improved
- **Side-by-Side 3D Outcome Comparison (`/avoid`)**: Added `AvoidanceSplitComparison.tsx` showing two synchronized real-time 3D scenes around the curved Earth limb — **Without ASTRAEUS** (spacecraft collides at TCA, triggers plasma shockwave, fireball, camera shake, and 38 tumbling torn shards) vs. **With ASTRAEUS** (autonomous RCS thruster burn shifts orbital track cleanly out of the debris corridor with clearance shield intact), complete with `Play` / `Pause`, `Replay`, synchronized `T-50s .. TCA .. T+50s` timeline scrubber, and `PPO RL Burn` / `Classical Δv` toggle.
- **Groq AI Copilot Integration**: Added automatic `.env` loading in `app/__init__.py` and Groq OpenAI-compatible routing (`openai/gpt-oss-20b` at `https://api.groq.com/openai/v1`) in `copilot.py` with live catalog, conjunction, and space weather context.

## [0.9.0] - Full Feature Expansion & Light/Dark Theme (Complete)
### Added & Improved
- **Settings Light & Dark Mode + About Us (`/settings`)**: Added `Dark Mode` / `Light Mode` (`.theme-light` NASA Daylight Brief palette) toggle plus the **About Us** card displaying creator **Lakshya Pundir**, phone **7340441973**, and email **lpmarshal1107@gmail.com**.
- **3D & Conjunction Demo Enhancements**: Added projected surface Ground-Track path + translucent Sensor FOV Swath Cone on selected spacecraft (`OrbitalTraffic.tsx`), **"Play TCA (T-3m)"** fly-by playback on `/conjunctions`, and unified NASA chart palettes (`#1c64f2`, `#e4002b`, `#9aa0a6`, `#fdb81e`).
- **Physics, ML & RL Upgrades**: Upgraded conjunction synthetic ground-truth generator to a numerical 2D Foster encounter-plane probability integral, added J2 nodal precession shear in Kessler breakup fragment dispersion, added interactive RL reward-weight sliders (`Fuel`, `Clearance`, `Deviation`) to `/avoid`, added optional live CelesTrak TLE sync (`POST /api/objects/sync-tle`), and wired optional `LLM_API_KEY` OpenAI-compatible completions in Copilot.
- **Voice UX & Code Splitting**: Added Neerja `"STOP"` button + animated voice equalizer + live interim speech transcript in `CopilotDrawer.tsx`, and `React.lazy` + `Suspense` route-level code splitting in `App.tsx`.

## [0.8.0] - Autonomous Polish & NASA UI Refinement (Complete)
### Added & Improved
- **Unified NASA.gov Visual Language**: Replaced legacy cyan/violet/navy tokens across all 12 pages and HUD components with pure black (`#000000`), matte charcoal (`#0b0d12`, `#14171f`), white (`#ffffff`), NASA Signal Red (`#e4002b`), NASA Deep Blue (`#0b3d91`), and local `@fontsource/public-sans` + `@fontsource/dm-mono` typography.
- **3D Visual Fidelity**: Enabled `earth_normal.jpg` topographic relief in `EarthGlobe.tsx` GLSL shader, added dedicated `HST (HUBBLE)` Space Telescope optical barrel mesh, NASA-red Nadir ground-track beam + surface footprint ring on the selected satellite, and asymmetric right-framed Earth composition on the landing hero.
- **Neerja Voice & Copilot Enhancements**: Added bounded LRU audio cache (`MAX_TTS_CACHE=48`) for `en-IN-NeerjaNeural` in `POST /api/copilot/tts`, expanded Copilot intents (space weather storm check, Bengaluru/Goldstone ISS passes, constellation, telemetry, safety reports), and seeded 2 reference missions in SQLite (`Sentinel-6A Coastal SSO`, `Artemis Relay MEO`).
- **Expanded Tests**: Added Vitest `useAppStore.test.ts` (5 total frontend tests passing) and expanded `test_phase4.py` Copilot checks (6 backend test suites passing).

## [0.7.0] - Phase 7 (Complete)
### Added
- Web Worker (`frontend/src/workers/orbitWorker.ts`) offloading coordinate buffer transformation from the main thread.
- Automatic FPS quality fallback in `AstraeusCanvas` (steps down `high -> medium -> low` if FPS drops below 32 for 4s).
- Branded `SplashScreen` with progress indicator, offline/API-disconnect banner, `ShortcutModal` (`?`), full keyboard shortcuts (`Space`, `[`, `]`, `/`, `C`, `G`, `?`), `"Mission Mode"` conjunction auto-tour, and Konami-code retro telemetry terminal.
- Frontend Vitest suite (`orbitalMath.test.ts`), Vite manual chunk splitting, complete `README.md`, and final Walkthrough artifact.

## [0.6.0] - Phase 6 (Complete)
### Added
- **Mission Safety PDF Report (`POST /api/report`, `POST /api/report/pdf`, `frontend/src/lib/pdfReport.ts`)**: Multi-page executive summary, orbit & sustainability assessment, drawn SHAP risk drivers chart, top conjunctions table, and Classical vs PPO avoidance maneuvers.
- **Saved Missions (`/missions`)**: Search, inline tag editor, side-by-side comparison (up to 3), delete, and one-click PDF export backed by SQLite.
- **Settings (`/settings`)**: Distance units (`km`/`mi`), timezone (`UTC`/`Local`), theme intensity, 3D quality (`Low`/`Medium`/`High`), reduced motion, and Okabe-Ito color-blind-safe risk palette.
- **About & Model Cards (`/about`, `/docs/architecture.md`, `/docs/model_cards.md`)**: Architecture data-flow diagram, live GBDT/PPO/Autoencoder model cards, tech stack, plain-English explainer, and honest limitations disclosure.

## [0.5.0] - Phase 5 (Complete)
### Added
- **5A. Space Weather Center (`/weather`, `GET /api/spaceweather`)**: Simulated F10.7 solar flux & Kp timelines, G4 geomagnetic storm alert banner, thermospheric drag risk multiplier, and 30-day Nominal vs Storm orbit decay curves.
- **5B. Constellation Designer (`/constellation`, `POST /api/constellation`)**: Walker Delta/Star generator, 3D colored orbital planes + glowing inter-satellite links, global coverage %, revisit/max-gap metrics, debris exposure score, and latitude coverage bar chart.
- **5C. Ground Stations & Passes (`/stations`, `POST /api/passes`)**: 10 preset global DSN/ESA/ISRO/JAXA/KSAT stations + click-anywhere-on-3D-Earth custom station placement, AOS/LOS pass schedule, and interactive SVG Polar Sky Plot.
- **5D. Telemetry Anomaly Detection (`/telemetry`, `WS /api/telemetry/stream`, `POST /api/telemetry/fault`)**: Dual IsolationForest + PyTorch Autoencoder scoring 5 spacecraft channels in real time with fault injection (`battery_sag`, `thermal_runaway`, `reaction_wheel_stiction`, `solar_array_degradation`) and root-cause diagnostics.

## [0.4.0] - Phase 4 (Complete)
### Added
- **4A. Kessler Cascade Simulator (`/kessler`, `POST /api/cascade`)**: NASA Standard Breakup scaling, expanding 3D instanced fragment shells, shockwave ring + camera shake, secondary collision feedback, Before/After shell-risk chart, and Active Debris Removal (ADR) toggle.
- **4B. Collision Avoidance Lab (`/avoid`)**: Clohessy-Wiltshire minimum-Δv classical solver (`POST /api/avoid/classical`) side-by-side with custom Gymnasium `CollisionAvoidanceEnv` + Stable-Baselines3 PPO policy (`POST /api/avoid/rl`, pre-trained `ppo_avoidance.zip`), live WebSocket PPO retraining (`/ws/rl/train` + `POST /api/rl/train`), and dual 3D maneuver trajectories.
- **4C. AI Mission Copilot**: Global floating drawer (`C` shortcut) with Web Speech API mic input & spoken replies toggle, suggested prompts, and rule-based NLP intent parser (`POST /api/copilot`) dispatching live actions across `/conjunctions`, `/planner`, `/kessler`, `/control`, and `/avoid`.

## [0.3.0] - Phase 3 (Complete)
### Added
- SQLite + SQLModel persistence (`backend/app/models/db.py`, `CRUD /api/missions`).
- NSGA-II Multi-Objective Mission Planner (`POST /api/plan`, `GET /api/launch-sites`) across 8 global launch sites, evaluating 360 candidate orbits on Collision Risk, Delta-V, Ground Coverage %, and Cost ($M).
- `/planner` workspace with interactive Pareto-front scatter plot (click any dot to preview on 3D globe), 7×8 launch-window risk heatmap calendar, SHAP risk driver breakdown, 25-year deorbit sustainability panel, split-view 3D preview, and side-by-side mission comparison (up to 3).

## [0.2.0] - Phase 2 (Complete)
### Added
- KD-tree close-approach screening engine (`GET /api/conjunctions?window=&threshold=`) with sub-step TCA interpolation.
- GBDT Conjunction Risk Classifier + Regressor (`backend/app/ml/conjunction_risk.py`, cached via `joblib`) with `ROC-AUC = 0.9694`, Precision, Recall, F1, Brier Score, and `shap.TreeExplainer` attributions (`GET /api/conjunctions/model-card`).
- Monte Carlo collision uncertainty sampler (`POST /api/montecarlo`) generating 1,000–5,000 perturbed encounters, histogram bins, and 95% confidence intervals.
- Live WebSocket alert stream (`WS /ws/alerts`) + `/conjunctions` page featuring 3D covariance uncertainty ellipsoids, Focus-on-Globe camera fly-to, live TCA countdowns, Monte Carlo distribution chart, and SHAP `"Why is this risky?"` chart.

## [0.1.0] - Phase 1 (Complete)
### Added
- Monorepo scaffold (`/frontend`, `/backend`, `/docs`, `Makefile`, `package.json`, `.env.example`).
- Pinned Python 3.11 FastAPI backend & React 18 + Vite + TypeScript + Three.js/R3F frontend.
- Bundled 156 real satellite TLE records (`ISS`, `CSS`, `HST`, `Starlink`, `GPS`, `Galileo`, `GLONASS`, `NOAA`, `GOES`, `Sentinel`, `Landsat`) + 3,000 deterministic synthetic debris objects peaking at 750–850 km and 1,400 km.
- Vectorized SGP4 propagation (`GET /api/objects`, `POST /api/propagate`) with LRU bucket cache.
- Custom GLSL 3D Earth (day/night terminator, night city lights, specular ocean, clouds, Fresnel atmosphere) + instanced 3,156+ objects at 60 fps.
- GSAP ScrollTrigger Landing Page (`/`) and Mission Control (`/control`) with layer toggles, search, UTC scrubber, speed controls (`1x`–`10000x`), and camera `Track` mode.
- Note: Automated Chrome DevTools browser verification skipped per user instruction (Chrome not installed).
