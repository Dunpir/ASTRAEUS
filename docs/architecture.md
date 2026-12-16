# ASTRAEUS System Architecture

```mermaid
flowchart LR
    TLE["Bundled 156 TLEs + 3,000 Debris"] --> SGP4["Vectorized SGP4 SatrecArray"]
    SGP4 --> API["FastAPI REST + WebSockets"]
    SGP4 --> KD["cKDTree Conjunction Screener"]
    KD --> ML["GBDT Risk + SHAP Explainer"]
    KD --> MC["Monte Carlo Sampler (1k-5k)"]
    Catalog["Catalog Shell Density"] --> NSGA["NSGA-II Mission Planner"]
    KD --> AVOID["Classical CW & SB3 PPO RL Agent"]
    API --> SQLite["SQLModel / SQLite"]
    API --> R3F["React 18 + Three.js / R3F 60fps Globe"]
    API --> Charts["Recharts + Polar Sky + jsPDF Reports"]
```
