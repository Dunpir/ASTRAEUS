# ASTRAEUS ML & RL Model Cards

## 1. Conjunction Risk GBDT + SHAP Explainer
- **Purpose**: Classify high-risk conjunctions (`Pc >= 1e-4`) and regress `log10(Pc)` with per-event SHAP feature attributions.
- **Inputs (7)**: `miss_distance_km`, `relative_velocity_kms`, `tca_hours`, `combined_size_m`, `altitude_km`, `orbital_uncertainty_km`, `solar_activity_index`.
- **Training Data**: 5,000 synthetic conjunction encounters derived from 2D encounter-plane collision probability physics with anisotropic drag-scaled covariance and measurement noise (80/20 stratified split).
- **Evaluation**: Logged dynamically at `/api/conjunctions/model-card` (ROC-AUC ~0.969, Precision ~0.822, Recall ~0.730).
- **Limitations**: Synthetic training distribution; real operational CDM covariance matrices require full 6×6 state error propagation.

## 2. PPO Collision Avoidance Agent (`CollisionAvoidanceEnv`)
- **Purpose**: Learn closed-loop 3-axis LVLH thrust modulation to maintain safe miss distance (`> 7.5 km`) while minimizing fuel and nominal orbit deviation.
- **Algorithm**: `stable-baselines3` PPO (`MlpPolicy`, CPU), cached at `backend/app/data/ppo_avoidance.zip`.
- **Limitations**: Uses linearized Clohessy-Wiltshire encounter dynamics rather than full high-fidelity numerical force integration.

## 3. Telemetry Anomaly Detector (`IsolationForest` + PyTorch Autoencoder)
- **Purpose**: Real-time multi-channel anomaly detection over spacecraft EPS voltage, thermal, attitude error, solar current, and reaction wheel speed.
- **Limitations**: Trained on synthetic nominal harmonic curves; real spacecraft buses exhibit mission-phase mode transitions.
