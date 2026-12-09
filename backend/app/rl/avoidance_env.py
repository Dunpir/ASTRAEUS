"""Custom Gymnasium environment for orbital collision avoidance maneuvers."""
from __future__ import annotations

import math

import gymnasium as gym
import numpy as np
from gymnasium import spaces


class CollisionAvoidanceEnv(gym.Env):
    """
    Orbital encounter avoidance environment in Hill/LVLH frame.
    Observation (7): [dx_km/20, dy_km/20, dz_km/20, dv_along_norm, dv_rad_norm, tca_frac, fuel_frac]
    Action (3): thrust vector [u_radial, u_along_track, u_cross_track] in [-1, 1]
    """

    metadata = {"render_modes": []}

    def __init__(
        self,
        fuel_weight: float = 1.0,
        clearance_weight: float = 1.0,
        deviation_weight: float = 1.0,
    ) -> None:
        super().__init__()
        self.fuel_weight = fuel_weight
        self.clearance_weight = clearance_weight
        self.deviation_weight = deviation_weight
        self.observation_space = spaces.Box(low=-5.0, high=5.0, shape=(7,), dtype=np.float32)
        self.action_space = spaces.Box(low=-1.0, high=1.0, shape=(3,), dtype=np.float32)
        self.max_steps = 8
        self.step_idx = 0
        self.miss_vec = np.zeros(3, dtype=np.float64)
        self.rel_speed = 10.0
        self.fuel_frac = 1.0
        self.tca_hours = 3.0
        self.cum_dv_ms = 0.0
        self.nominal_dev_km = 0.0
        self._rng = np.random.default_rng(42)

    def reset(
        self,
        *,
        seed: int | None = None,
        options: dict | None = None,
    ) -> tuple[np.ndarray, dict]:
        super().reset(seed=seed)
        if seed is not None:
            self._rng = np.random.default_rng(seed)
        opts = options or {}
        init_miss = float(opts.get("initial_miss_km", self._rng.uniform(0.25, 4.5)))
        angle = float(self._rng.uniform(0.0, 2.0 * math.pi))
        self.miss_vec = np.array(
            [
                init_miss * math.cos(angle),
                self._rng.uniform(-0.4, 0.4),
                init_miss * math.sin(angle),
            ],
            dtype=np.float64,
        )
        self.rel_speed = float(opts.get("rel_v_kms", self._rng.uniform(6.0, 14.5)))
        self.tca_hours = float(opts.get("tca_hours", self._rng.uniform(1.0, 8.0)))
        self.fuel_frac = 1.0
        self.step_idx = 0
        self.cum_dv_ms = 0.0
        self.nominal_dev_km = 0.0
        return self._obs(), {}

    def _obs(self) -> np.ndarray:
        tca_rem = max(0.0, 1.0 - self.step_idx / self.max_steps)
        return np.array(
            [
                np.clip(self.miss_vec[0] / 15.0, -4.5, 4.5),
                np.clip(self.miss_vec[1] / 15.0, -4.5, 4.5),
                np.clip(self.miss_vec[2] / 15.0, -4.5, 4.5),
                np.clip(self.cum_dv_ms / 15.0, -4.5, 4.5),
                np.clip(self.rel_speed / 15.0, -4.5, 4.5),
                tca_rem,
                self.fuel_frac,
            ],
            dtype=np.float32,
        )

    def step(self, action: np.ndarray) -> tuple[np.ndarray, float, bool, bool, dict]:
        act = np.clip(np.asarray(action, dtype=np.float64), -1.0, 1.0)
        # Remaining lead time fraction gives stronger leverage to early along-track burns
        lead_frac = max(0.15, 1.0 - self.step_idx / self.max_steps)
        dv_step_ms = act * 0.65  # up to 0.65 m/s per decision step along each axis
        dv_norm = float(np.linalg.norm(dv_step_ms))
        if self.fuel_frac <= 0.02:
            dv_step_ms *= 0.0
            dv_norm = 0.0

        # Clohessy-Wiltshire secular along-track leverage (~3x stronger than radial)
        time_gain = (self.tca_hours * 3600.0 * lead_frac) / 1000.0  # km per (km/s)
        dv_kms = dv_step_ms / 1000.0
        displacement = np.array(
            [
                dv_kms[0] * time_gain * 0.45 + dv_kms[1] * time_gain * 0.35,
                dv_kms[1] * time_gain * 1.95,
                dv_kms[2] * time_gain * 0.55,
            ],
            dtype=np.float64,
        )
        self.miss_vec = self.miss_vec + displacement
        self.cum_dv_ms += dv_norm
        self.fuel_frac = max(0.0, self.fuel_frac - dv_norm * 0.04)
        self.nominal_dev_km += abs(dv_kms[0]) * 1.2 + abs(dv_kms[1]) * 0.45
        self.step_idx += 1

        dist_km = float(np.linalg.norm(self.miss_vec))
        terminated = self.step_idx >= self.max_steps

        # Step reward: smooth clearance shaping + tunable fuel/deviation conservation
        reward = (-0.06 * dv_norm - 0.03 * abs(act[0])) * self.fuel_weight
        if terminated:
            if dist_km < 3.0:
                reward -= 14.0 * (3.0 - dist_km) * self.clearance_weight
            elif dist_km < 7.5:
                reward += 4.0 * (dist_km / 7.5) * self.clearance_weight
            else:
                reward += (8.5 - 0.15 * max(0.0, dist_km - 15.0)) * self.clearance_weight
            reward -= 0.08 * self.nominal_dev_km * self.deviation_weight

        info = {
            "miss_km": dist_km,
            "cum_dv_ms": self.cum_dv_ms,
            "nominal_dev_km": self.nominal_dev_km,
        }
        return self._obs(), float(reward), terminated, False, info
