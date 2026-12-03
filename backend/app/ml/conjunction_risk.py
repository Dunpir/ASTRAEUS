"""GradientBoosting conjunction risk classifier/regressor + SHAP explainer."""
from __future__ import annotations

import math
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import shap
from sklearn.ensemble import GradientBoostingClassifier, GradientBoostingRegressor
from sklearn.metrics import brier_score_loss, f1_score, precision_score, recall_score, roc_auc_score
from sklearn.model_selection import train_test_split

MODEL_PATH = Path(__file__).resolve().parent.parent / "data" / "conjunction_model.joblib"

FEATURE_NAMES = [
    "miss_distance_km",
    "relative_velocity_kms",
    "tca_hours",
    "combined_size_m",
    "altitude_km",
    "orbital_uncertainty_km",
    "solar_activity_index",
]

FEATURE_LABELS = {
    "miss_distance_km": "Miss Distance (km)",
    "relative_velocity_kms": "Relative Velocity (km/s)",
    "tca_hours": "Time to TCA (h)",
    "combined_size_m": "Combined Object Size (m)",
    "altitude_km": "Orbital Altitude (km)",
    "orbital_uncertainty_km": "Covariance Uncertainty (km)",
    "solar_activity_index": "Solar Flux F10.7",
}


def _foster_2d_pc(
    miss_km: np.ndarray,
    rel_v: np.ndarray,
    tca_h: np.ndarray,
    size_m: np.ndarray,
    alt_km: np.ndarray,
    sigma_km: np.ndarray,
    f107: np.ndarray,
) -> np.ndarray:
    """Numerical 2D encounter-plane Foster collision probability integral over combined hard-body disk."""
    r_hb_km = np.maximum(0.005, size_m / 1000.0)
    drag_inflation = 1.0 + np.exp(-np.maximum(alt_km - 350.0, 0.0) / 180.0) * (f107 / 150.0) * 0.45
    # Anisotropic encounter plane sigmas: sigma_x (radial), sigma_y (out-of-plane)
    sig_x = np.maximum(0.08, sigma_km * drag_inflation * (1.0 + 0.015 * tca_h))
    sig_y = sig_x * 1.45

    # 16-point polar quadrature over combined keep-out / hard-body disk (operational screening scale)
    r_eff = r_hb_km * 10.0
    angles = np.linspace(0.0, 2.0 * math.pi, 8, endpoint=False)
    radii = np.array([0.35, 0.78]) * r_eff[:, None]  # (N, 2)
    pc_acc = np.zeros_like(miss_km, dtype=np.float64)
    for j in range(2):
        rj = radii[:, j]
        for th in angles:
            px = miss_km + rj * math.cos(th)
            py = rj * math.sin(th)
            expo = -0.5 * ((px / sig_x) ** 2 + (py / sig_y) ** 2)
            pdf = np.exp(np.maximum(expo, -45.0)) / (2.0 * math.pi * sig_x * sig_y)
            pc_acc += pdf
    disk_area = math.pi * (r_eff**2)
    base_pc = (pc_acc / (2.0 * len(angles))) * disk_area
    vel_factor = np.clip(rel_v / 9.5, 0.4, 1.8)
    return np.clip(base_pc * vel_factor, 1e-7, 0.35)


def generate_synthetic_training_data(n_samples: int = 5000, seed: int = 108) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Generate labeled synthetic conjunction events for model training."""
    rng = np.random.default_rng(seed)

    miss_km = np.concatenate(
        [
            rng.exponential(2.2, int(n_samples * 0.6)).clip(0.02, 25.0),
            rng.uniform(0.05, 18.0, n_samples - int(n_samples * 0.6)),
        ]
    )
    rng.shuffle(miss_km)
    rel_v = rng.normal(10.2, 3.1, n_samples).clip(0.5, 16.5)
    tca_h = rng.uniform(0.1, 72.0, n_samples)
    size_m = rng.lognormal(1.1, 0.7, n_samples).clip(0.2, 35.0)
    alt_km = rng.uniform(350.0, 1500.0, n_samples)
    sigma_km = rng.uniform(0.15, 2.8, n_samples)
    f107 = rng.uniform(75.0, 240.0, n_samples)

    X = np.column_stack([miss_km, rel_v, tca_h, size_m, alt_km, sigma_km, f107])
    pc_true = _foster_2d_pc(miss_km, rel_v, tca_h, size_m, alt_km, sigma_km, f107)
    # Add realistic measurement noise
    log_pc_noisy = np.log10(pc_true) + rng.normal(0.0, 0.25, n_samples)
    pc_noisy = np.clip(10.0**log_pc_noisy, 1e-7, 0.5)
    # Binary high-risk threshold: Pc >= 1e-4 (standard NASA/ESA red/yellow threshold)
    y_cls = (pc_noisy >= 1e-4).astype(int)
    return X, y_cls, np.log10(pc_noisy)


class ConjunctionRiskModel:
    """Trains/loads cached GradientBoosting classifier + regressor and SHAP TreeExplainer."""

    def __init__(self) -> None:
        self.clf: GradientBoostingClassifier | None = None
        self.reg: GradientBoostingRegressor | None = None
        self.explainer: shap.TreeExplainer | None = None
        self.metrics: dict[str, Any] = {}

    def load_or_train(self) -> None:
        if MODEL_PATH.exists():
            bundle = joblib.load(MODEL_PATH)
            self.clf = bundle["clf"]
            self.reg = bundle["reg"]
            self.metrics = bundle["metrics"]
            self.explainer = shap.TreeExplainer(self.clf)
            return

        X, y_cls, y_log_pc = generate_synthetic_training_data(n_samples=5000, seed=108)
        X_tr, X_te, y_tr, y_te, lpc_tr, lpc_te = train_test_split(
            X, y_cls, y_log_pc, test_size=0.2, random_state=42, stratify=y_cls
        )

        clf = GradientBoostingClassifier(
            n_estimators=140,
            max_depth=3,
            learning_rate=0.07,
            random_state=42,
        )
        clf.fit(X_tr, y_tr)

        reg = GradientBoostingRegressor(
            n_estimators=140,
            max_depth=3,
            learning_rate=0.07,
            random_state=42,
        )
        reg.fit(X_tr, lpc_tr)

        probs = clf.predict_proba(X_te)[:, 1]
        preds = (probs >= 0.5).astype(int)
        lpc_pred = reg.predict(X_te)
        rmse_log_pc = float(np.sqrt(np.mean((lpc_pred - lpc_te) ** 2)))

        metrics = {
            "model_name": "AstraGuard GBDT Conjunction Risk v1",
            "algorithm": "GradientBoostingClassifier + GradientBoostingRegressor",
            "training_samples": int(len(X_tr)),
            "test_samples": int(len(X_te)),
            "positive_rate": round(float(np.mean(y_cls)), 4),
            "roc_auc": round(float(roc_auc_score(y_te, probs)), 4),
            "precision": round(float(precision_score(y_te, preds, zero_division=0)), 4),
            "recall": round(float(recall_score(y_te, preds, zero_division=0)), 4),
            "f1_score": round(float(f1_score(y_te, preds, zero_division=0)), 4),
            "brier_score": round(float(brier_score_loss(y_te, probs)), 4),
            "log10_pc_rmse": round(rmse_log_pc, 4),
            "features": [
                {"key": k, "label": FEATURE_LABELS[k]} for k in FEATURE_NAMES
            ],
        }

        MODEL_PATH.parent.mkdir(parents=True, exist_ok=True)
        joblib.dump({"clf": clf, "reg": reg, "metrics": metrics}, MODEL_PATH, compress=3)

        self.clf = clf
        self.reg = reg
        self.metrics = metrics
        self.explainer = shap.TreeExplainer(clf)

    def predict_batch(self, X: np.ndarray) -> tuple[np.ndarray, np.ndarray, list[list[dict[str, Any]]]]:
        """Predict (risk_prob_0_to_1, collision_pc, shap_contributions_per_row)."""
        if self.clf is None or self.reg is None or self.explainer is None:
            self.load_or_train()
        assert self.clf is not None and self.reg is not None and self.explainer is not None

        high_risk_probs = self.clf.predict_proba(X)[:, 1]
        log_pcs = self.reg.predict(X)
        pcs = np.clip(10.0**log_pcs, 1e-7, 0.45)

        shap_vals = self.explainer.shap_values(X)
        # TreeExplainer for binary GBDT returns (N, F) log-odds contributions
        if isinstance(shap_vals, list):
            shap_matrix = np.asarray(shap_vals[-1])
        else:
            shap_matrix = np.asarray(shap_vals)

        explanations: list[list[dict[str, Any]]] = []
        for i in range(X.shape[0]):
            row_items = []
            for j, feat in enumerate(FEATURE_NAMES):
                val = float(X[i, j])
                sv = float(shap_matrix[i, j])
                row_items.append(
                    {
                        "feature": feat,
                        "label": FEATURE_LABELS[feat],
                        "value": round(val, 3),
                        "shap_value": round(sv, 4),
                        "direction": "increases_risk" if sv >= 0 else "reduces_risk",
                    }
                )
            row_items.sort(key=lambda d: abs(d["shap_value"]), reverse=True)
            explanations.append(row_items)

        return high_risk_probs, pcs, explanations


conjunction_risk_model = ConjunctionRiskModel()
