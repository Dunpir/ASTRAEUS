"""Orbital catalog loader and in-memory Satrec/SatrecArray index."""
from __future__ import annotations

import math
from datetime import UTC, datetime
from pathlib import Path

from sgp4.api import Satrec, SatrecArray

from app.data.tle_builder import (
    EARTH_MU,
    EARTH_RADIUS_KM,
    build_real_satellite_specs,
    ensure_satellites_tle,
    generate_debris_records,
)
from app.models.schemas import CatalogObject, OrbitRegime, RiskLevel

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
TLE_PATH = DATA_DIR / "satellites.tle"
DEFAULT_EPOCH_ISO = "2026-12-15T12:00:00Z"


def classify_regime(alt_km: float, inc_deg: float, ecc: float) -> OrbitRegime:
    if ecc > 0.25:
        return "HEO"
    if alt_km >= 35000.0:
        return "GEO"
    if alt_km >= 2500.0:
        return "MEO"
    if 96.0 <= inc_deg <= 101.0 and 450.0 <= alt_km <= 1000.0:
        return "SSO"
    return "LEO"


def score_to_risk(score: float) -> RiskLevel:
    if score >= 70.0:
        return "critical"
    if score >= 48.0:
        return "high"
    if score >= 28.0:
        return "moderate"
    return "low"


class CatalogService:
    """Holds all satellites + synthetic debris and provides vectorized SGP4 SatrecArray."""

    def __init__(self) -> None:
        self.objects: list[CatalogObject] = []
        self.by_id: dict[str, CatalogObject] = {}
        self.index_by_id: dict[str, int] = {}
        self.sat_array: SatrecArray | None = None
        self.satrecs: list[Satrec] = []
        self.epoch_utc: str = DEFAULT_EPOCH_ISO

    def load(self) -> None:
        ensure_satellites_tle(TLE_PATH)
        spec_by_norad = {s["norad"]: s for s in build_real_satellite_specs()}

        raw_lines = [ln.strip() for ln in TLE_PATH.read_text(encoding="utf-8").splitlines() if ln.strip()]
        objects: list[CatalogObject] = []
        satrecs: list[Satrec] = []

        # Parse 3-line TLE entries for real satellites
        for i in range(0, len(raw_lines) - 2, 3):
            name = raw_lines[i]
            l1 = raw_lines[i + 1]
            l2 = raw_lines[i + 2]
            satrec = Satrec.twoline2rv(l1, l2)
            norad_id = int(satrec.satnum)
            spec = spec_by_norad.get(norad_id, {})

            # Mean motion (rad/min) -> semi-major axis
            n_rad_s = satrec.no_kozai / 60.0
            a_km = (EARTH_MU / (n_rad_s**2)) ** (1.0 / 3.0)
            alt_km = max(160.0, a_km - EARTH_RADIUS_KM)
            inc_deg = math.degrees(satrec.inclo)
            ecc = float(satrec.ecco)
            period_min = (2.0 * math.pi) / n_rad_s / 60.0
            vel_kms = math.sqrt(EARTH_MU / a_km)
            regime = classify_regime(alt_km, inc_deg, ecc)

            # Realistic ambient risk score based on congestion altitude
            shell_congestion = (
                math.exp(-((alt_km - 800.0) / 75.0) ** 2) * 58.0
                + math.exp(-((alt_km - 550.0) / 65.0) ** 2) * 42.0
                + math.exp(-((alt_km - 410.0) / 45.0) ** 2) * 32.0
                + math.exp(-((alt_km - 1400.0) / 70.0) ** 2) * 40.0
            )
            rcs = float(spec.get("rcs", 5.0))
            risk_score = round(min(92.0, max(4.0, shell_congestion + math.log1p(rcs) * 5.0)), 1)
            obj_id = f"SAT-{norad_id}"

            objects.append(
                CatalogObject(
                    id=obj_id,
                    norad_id=norad_id,
                    name=name,
                    category="satellite",
                    object_type=str(spec.get("type", "Satellite")),
                    orbit_regime=regime,
                    altitude_km=round(alt_km, 2),
                    inclination_deg=round(inc_deg, 2),
                    eccentricity=round(ecc, 5),
                    period_min=round(period_min, 2),
                    velocity_kms=round(vel_kms, 3),
                    rcs_m2=round(rcs, 3),
                    risk_level=score_to_risk(risk_score),
                    risk_score=risk_score,
                    tle_line1=l1,
                    tle_line2=l2,
                )
            )
            satrecs.append(satrec)

        # Generate 3,000 synthetic debris records
        debris_records = generate_debris_records(count=3000, seed=42)
        for d in debris_records:
            satrec = Satrec.twoline2rv(d["tle_line1"], d["tle_line2"])
            n_rad_s = satrec.no_kozai / 60.0
            a_km = (EARTH_MU / (n_rad_s**2)) ** (1.0 / 3.0)
            period_min = (2.0 * math.pi) / n_rad_s / 60.0
            vel_kms = math.sqrt(EARTH_MU / a_km)
            regime = classify_regime(d["alt"], d["inc"], d["ecc"])
            obj_id = f"DEB-{d['norad_id']}"

            objects.append(
                CatalogObject(
                    id=obj_id,
                    norad_id=d["norad_id"],
                    name=d["name"],
                    category="debris",
                    object_type=d["type"],
                    orbit_regime=regime,
                    altitude_km=d["alt"],
                    inclination_deg=d["inc"],
                    eccentricity=d["ecc"],
                    period_min=round(period_min, 2),
                    velocity_kms=round(vel_kms, 3),
                    rcs_m2=d["rcs"],
                    risk_level=d["risk_level"],
                    risk_score=d["risk_score"],
                    tle_line1=d["tle_line1"],
                    tle_line2=d["tle_line2"],
                )
            )
            satrecs.append(satrec)

        self.objects = objects
        self.satrecs = satrecs
        self.sat_array = SatrecArray(satrecs)
        self.by_id = {obj.id: obj for obj in objects}
        self.index_by_id = {obj.id: idx for idx, obj in enumerate(objects)}
        self.epoch_utc = datetime(2026, 12, 15, 12, 0, 0, tzinfo=UTC).strftime(
            "%Y-%m-%dT%H:%M:%SZ"
        )

    def sync_live_tles(self, max_records: int = 80) -> dict[str, object]:
        """Optionally fetch live GP TLEs from CelesTrak when online; keep bundled catalog on failure."""
        import httpx

        urls = [
            "https://celestrak.org/NORAD/elements/gp.php?GROUP=stations&FORMAT=tle",
            "https://celestrak.org/NORAD/elements/gp.php?GROUP=weather&FORMAT=tle",
        ]
        fetched_blocks: list[tuple[str, str, str]] = []
        try:
            with httpx.Client(timeout=5.0) as client:
                for u in urls:
                    resp = client.get(u)
                    if resp.status_code == 200:
                        lines = [ln.strip() for ln in resp.text.splitlines() if ln.strip()]
                        for i in range(0, len(lines) - 2, 3):
                            name, l1, l2 = lines[i], lines[i + 1], lines[i + 2]
                            if l1.startswith("1 ") and l2.startswith("2 "):
                                fetched_blocks.append((name, l1, l2))
        except Exception as exc:
            return {"synced": False, "updated_count": 0, "reason": f"Offline fallback active ({exc})"}

        if not fetched_blocks:
            return {"synced": False, "updated_count": 0, "reason": "No TLE blocks returned"}

        updated = 0
        for _name, l1, l2 in fetched_blocks[:max_records]:
            try:
                satrec = Satrec.twoline2rv(l1, l2)
                if satrec.error != 0:
                    continue
                oid = f"SAT-{int(satrec.satnum)}"
                if oid in self.index_by_id:
                    idx = self.index_by_id[oid]
                    self.satrecs[idx] = satrec
                    existing = self.objects[idx]
                    self.objects[idx] = existing.model_copy(
                        update={"tle_line1": l1, "tle_line2": l2}
                    )
                    self.by_id[oid] = self.objects[idx]
                    updated += 1
            except Exception:
                continue

        if updated > 0:
            self.sat_array = SatrecArray(self.satrecs)
        return {
            "synced": updated > 0,
            "updated_count": updated,
            "reason": f"Synced {updated} live TLE(s) from CelesTrak",
        }


catalog_service = CatalogService()
