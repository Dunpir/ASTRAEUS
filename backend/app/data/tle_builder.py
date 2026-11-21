"""Generates and validates realistic TLE records for satellites and synthetic orbital debris."""
from __future__ import annotations

import math
from pathlib import Path

import numpy as np

EARTH_MU = 398600.4418  # km^3 / s^2
EARTH_RADIUS_KM = 6378.137
DEFAULT_EPOCH_YEAR = 26
DEFAULT_EPOCH_DAY = 349.50000000  # 2026-12-15T12:00:00Z


def tle_checksum(line: str) -> str:
    """Compute standard SGP4 mod-10 checksum over columns 1..68."""
    total = 0
    for ch in line[:68]:
        if ch.isdigit():
            total += int(ch)
        elif ch == "-":
            total += 1
    return str(total % 10)


def format_tle(
    norad_id: int,
    intl_desig: str,
    epoch_year: int,
    epoch_day: float,
    inc_deg: float,
    raan_deg: float,
    ecc: float,
    argp_deg: float,
    mean_anom_deg: float,
    alt_km: float,
    bstar: float = 0.00012,
    rev_num: int = 12450,
) -> tuple[str, str]:
    """Build valid 69-char TLE line 1 and line 2 with exact SGP4 checksums."""
    a_km = EARTH_RADIUS_KM + max(alt_km, 180.0)
    n_rad_s = math.sqrt(EARTH_MU / (a_km**3))
    mean_motion_rev_day = n_rad_s * 86400.0 / (2.0 * math.pi)

    # Format BSTAR in TLE scientific shorthand: e.g. 00012-3
    if abs(bstar) < 1e-12:
        bstar_str = " 00000-0"
    else:
        exp = int(math.floor(math.log10(abs(bstar)))) + 1
        mant = abs(bstar) / (10**exp)
        mant_int = min(99999, max(10000, int(round(mant * 100000))))
        sign = "-" if bstar < 0 else " "
        exp_sign = "-" if exp < 0 else "+"
        bstar_str = f"{sign}{mant_int:05d}{exp_sign}{abs(exp):1d}"

    nid_str = f"{norad_id:05d}"
    desig = f"{intl_desig:<8s}"[:8]
    l1_body = (
        f"1 {nid_str}U {desig} {epoch_year:02d}{epoch_day:012.8f} "
        f" .00001850  00000-0 {bstar_str} 0  999"
    )
    l1_body = l1_body[:68].ljust(68)
    line1 = l1_body + tle_checksum(l1_body)

    ecc_int = min(9999999, max(0, int(round(ecc * 1e7))))
    l2_body = (
        f"2 {nid_str} {inc_deg % 180.0:8.4f} {raan_deg % 360.0:8.4f} "
        f"{ecc_int:07d} {argp_deg % 360.0:8.4f} {mean_anom_deg % 360.0:8.4f} "
        f"{mean_motion_rev_day:11.8f}{rev_num % 100000:5d}"
    )
    l2_body = l2_body[:68].ljust(68)
    line2 = l2_body + tle_checksum(l2_body)
    return line1, line2


def build_real_satellite_specs() -> list[dict]:
    """Return ~156 realistic named satellites across LEO, SSO, MEO, and GEO."""
    specs: list[dict] = [
        # Crewed Stations & Flagship Science
        {"norad": 25544, "name": "ISS (ZARYA)", "type": "Station", "alt": 418.0, "inc": 51.64, "ecc": 0.0005, "raan": 45.0, "ma": 120.0, "rcs": 402.0},
        {"norad": 48274, "name": "CSS (TIANHE)", "type": "Station", "alt": 392.0, "inc": 41.47, "ecc": 0.0006, "raan": 112.0, "ma": 210.0, "rcs": 180.0},
        {"norad": 20580, "name": "HST (HUBBLE)", "type": "Science", "alt": 526.0, "inc": 28.47, "ecc": 0.0003, "raan": 190.0, "ma": 35.0, "rcs": 45.0},
        {"norad": 25994, "name": "TERRA", "type": "Science", "alt": 705.0, "inc": 98.20, "ecc": 0.0001, "raan": 62.0, "ma": 80.0, "rcs": 12.0},
        {"norad": 27424, "name": "AQUA", "type": "Science", "alt": 705.0, "inc": 98.21, "ecc": 0.0002, "raan": 98.0, "ma": 150.0, "rcs": 11.5},
        {"norad": 28376, "name": "AURA", "type": "Science", "alt": 706.0, "inc": 98.21, "ecc": 0.0002, "raan": 100.0, "ma": 175.0, "rcs": 10.8},
        {"norad": 36508, "name": "CRYOSAT-2", "type": "Science", "alt": 725.0, "inc": 92.02, "ecc": 0.0012, "raan": 220.0, "ma": 40.0, "rcs": 4.2},
        {"norad": 41240, "name": "JASON-3", "type": "Science", "alt": 1336.0, "inc": 66.04, "ecc": 0.0008, "raan": 155.0, "ma": 290.0, "rcs": 5.1},
        {"norad": 43613, "name": "ICESAT-2", "type": "Science", "alt": 496.0, "inc": 92.00, "ecc": 0.0002, "raan": 305.0, "ma": 14.0, "rcs": 6.0},
        {"norad": 40376, "name": "SMAP", "type": "Science", "alt": 685.0, "inc": 98.12, "ecc": 0.0002, "raan": 18.0, "ma": 240.0, "rcs": 8.4},
        {"norad": 43476, "name": "GRACE-FO 1", "type": "Science", "alt": 490.0, "inc": 89.00, "ecc": 0.0015, "raan": 140.0, "ma": 55.0, "rcs": 3.1},
        {"norad": 43477, "name": "GRACE-FO 2", "type": "Science", "alt": 490.0, "inc": 89.00, "ecc": 0.0015, "raan": 140.0, "ma": 57.0, "rcs": 3.1},
        {"norad": 54754, "name": "SWOT", "type": "Science", "alt": 891.0, "inc": 77.60, "ecc": 0.0002, "raan": 270.0, "ma": 115.0, "rcs": 9.2},
        {"norad": 28485, "name": "SWIFT", "type": "Science", "alt": 555.0, "inc": 20.56, "ecc": 0.0011, "raan": 85.0, "ma": 310.0, "rcs": 4.9},
        {"norad": 33053, "name": "FERMI", "type": "Science", "alt": 530.0, "inc": 25.58, "ecc": 0.0012, "raan": 245.0, "ma": 195.0, "rcs": 7.5},
        # Weather & Earth Observation
        {"norad": 25338, "name": "NOAA 15", "type": "Weather", "alt": 807.0, "inc": 98.58, "ecc": 0.0010, "raan": 15.0, "ma": 20.0, "rcs": 6.4},
        {"norad": 28654, "name": "NOAA 18", "type": "Weather", "alt": 854.0, "inc": 98.85, "ecc": 0.0014, "raan": 78.0, "ma": 145.0, "rcs": 6.4},
        {"norad": 33591, "name": "NOAA 19", "type": "Weather", "alt": 850.0, "inc": 99.04, "ecc": 0.0013, "raan": 145.0, "ma": 265.0, "rcs": 6.4},
        {"norad": 43013, "name": "NOAA 20 (JPSS-1)", "type": "Weather", "alt": 824.0, "inc": 98.74, "ecc": 0.0002, "raan": 212.0, "ma": 60.0, "rcs": 9.1},
        {"norad": 54234, "name": "NOAA 21 (JPSS-2)", "type": "Weather", "alt": 824.0, "inc": 98.74, "ecc": 0.0002, "raan": 212.0, "ma": 240.0, "rcs": 9.1},
        {"norad": 37849, "name": "SUOMI NPP", "type": "Weather", "alt": 824.0, "inc": 98.75, "ecc": 0.0002, "raan": 212.0, "ma": 150.0, "rcs": 8.8},
        {"norad": 38771, "name": "METOP-B", "type": "Weather", "alt": 817.0, "inc": 98.70, "ecc": 0.0002, "raan": 330.0, "ma": 45.0, "rcs": 10.2},
        {"norad": 43689, "name": "METOP-C", "type": "Weather", "alt": 817.0, "inc": 98.70, "ecc": 0.0002, "raan": 330.0, "ma": 225.0, "rcs": 10.2},
        {"norad": 40697, "name": "SENTINEL-2A", "type": "Earth Obs", "alt": 786.0, "inc": 98.57, "ecc": 0.0001, "raan": 52.0, "ma": 10.0, "rcs": 7.0},
        {"norad": 42063, "name": "SENTINEL-2B", "type": "Earth Obs", "alt": 786.0, "inc": 98.57, "ecc": 0.0001, "raan": 52.0, "ma": 190.0, "rcs": 7.0},
        {"norad": 41335, "name": "SENTINEL-3A", "type": "Earth Obs", "alt": 814.0, "inc": 98.65, "ecc": 0.0001, "raan": 88.0, "ma": 95.0, "rcs": 6.8},
        {"norad": 43437, "name": "SENTINEL-3B", "type": "Earth Obs", "alt": 814.0, "inc": 98.65, "ecc": 0.0001, "raan": 88.0, "ma": 275.0, "rcs": 6.8},
        {"norad": 42969, "name": "SENTINEL-5P", "type": "Earth Obs", "alt": 824.0, "inc": 98.74, "ecc": 0.0002, "raan": 212.0, "ma": 112.0, "rcs": 6.2},
        {"norad": 39084, "name": "LANDSAT 8", "type": "Earth Obs", "alt": 705.0, "inc": 98.22, "ecc": 0.0001, "raan": 175.0, "ma": 30.0, "rcs": 8.0},
        {"norad": 49260, "name": "LANDSAT 9", "type": "Earth Obs", "alt": 705.0, "inc": 98.22, "ecc": 0.0001, "raan": 175.0, "ma": 210.0, "rcs": 8.0},
        {"norad": 41865, "name": "GOES 16", "type": "Weather", "alt": 35786.0, "inc": 0.05, "ecc": 0.0002, "raan": 90.0, "ma": 195.0, "rcs": 18.0},
        {"norad": 51850, "name": "GOES 18", "type": "Weather", "alt": 35786.0, "inc": 0.04, "ecc": 0.0002, "raan": 90.0, "ma": 135.0, "rcs": 18.0},
        {"norad": 41836, "name": "HIMAWARI-9", "type": "Weather", "alt": 35786.0, "inc": 0.03, "ecc": 0.0002, "raan": 45.0, "ma": 95.0, "rcs": 16.5},
        {"norad": 40732, "name": "METEOSAT-11", "type": "Weather", "alt": 35786.0, "inc": 0.40, "ecc": 0.0003, "raan": 15.0, "ma": 345.0, "rcs": 15.0},
        {"norad": 32382, "name": "RADARSAT-2", "type": "Earth Obs", "alt": 798.0, "inc": 98.58, "ecc": 0.0002, "raan": 255.0, "ma": 70.0, "rcs": 7.4},
        {"norad": 39766, "name": "ALOS-2", "type": "Earth Obs", "alt": 628.0, "inc": 97.92, "ecc": 0.0002, "raan": 290.0, "ma": 180.0, "rcs": 8.1},
    ]

    # 60 Starlink satellites across 6 planes (53.05 deg, 550 km) + 12 polar (97.6 deg, 570 km)
    for idx in range(60):
        plane = idx // 10
        slot = idx % 10
        specs.append(
            {
                "norad": 44713 + idx,
                "name": f"STARLINK-{1007 + idx}",
                "type": "Communications",
                "alt": 548.0 + (idx % 3) * 2.5,
                "inc": 53.05,
                "ecc": 0.00015,
                "raan": (plane * 60.0) % 360.0,
                "ma": (slot * 36.0 + plane * 12.0) % 360.0,
                "rcs": 2.4,
            }
        )
    for idx in range(12):
        plane = idx // 4
        slot = idx % 4
        specs.append(
            {
                "norad": 48900 + idx,
                "name": f"STARLINK-{3001 + idx} (POLAR)",
                "type": "Communications",
                "alt": 570.0,
                "inc": 97.60,
                "ecc": 0.00018,
                "raan": (plane * 120.0 + 15.0) % 360.0,
                "ma": (slot * 90.0 + plane * 25.0) % 360.0,
                "rcs": 2.4,
            }
        )

    # 24 GPS satellites (6 planes x 4 satellites, 20,200 km, 55 deg)
    for idx in range(24):
        plane = idx // 4
        slot = idx % 4
        specs.append(
            {
                "norad": 32711 + idx * 17,
                "name": f"GPS BIIF-{idx + 1}" if idx < 12 else f"GPS III SV{idx - 11:02d}",
                "type": "Navigation",
                "alt": 20180.0 + (idx % 4) * 15.0,
                "inc": 55.0 + (idx % 3) * 0.4,
                "ecc": 0.0035,
                "raan": plane * 60.0,
                "ma": (slot * 90.0 + plane * 30.0) % 360.0,
                "rcs": 4.8,
            }
        )

    # 12 Galileo satellites (3 planes x 4, 23,222 km, 56 deg)
    for idx in range(12):
        plane = idx // 4
        slot = idx % 4
        specs.append(
            {
                "norad": 40128 + idx * 23,
                "name": f"GALILEO-{idx + 1}",
                "type": "Navigation",
                "alt": 23222.0,
                "inc": 56.0,
                "ecc": 0.0003,
                "raan": plane * 120.0 + 35.0,
                "ma": (slot * 90.0 + plane * 20.0) % 360.0,
                "rcs": 3.5,
            }
        )

    # 12 GLONASS satellites (3 planes x 4, 19,100 km, 64.8 deg)
    for idx in range(12):
        plane = idx // 4
        slot = idx % 4
        specs.append(
            {
                "norad": 36111 + idx * 19,
                "name": f"GLONASS-{730 + idx}",
                "type": "Navigation",
                "alt": 19130.0,
                "inc": 64.8,
                "ecc": 0.0011,
                "raan": plane * 120.0 + 70.0,
                "ma": (slot * 90.0 + plane * 40.0) % 360.0,
                "rcs": 3.8,
            }
        )

    return specs


def ensure_satellites_tle(tle_path: Path) -> Path:
    """Create bundled satellites.tle if missing and return its path."""
    if tle_path.exists() and tle_path.stat().st_size > 1000:
        return tle_path

    tle_path.parent.mkdir(parents=True, exist_ok=True)
    specs = build_real_satellite_specs()
    lines: list[str] = []
    for i, s in enumerate(specs):
        l1, l2 = format_tle(
            norad_id=s["norad"],
            intl_desig=f"{20 + (i % 6):02d}{1 + i:03d}A",
            epoch_year=DEFAULT_EPOCH_YEAR,
            epoch_day=DEFAULT_EPOCH_DAY,
            inc_deg=s["inc"],
            raan_deg=s["raan"],
            ecc=s["ecc"],
            argp_deg=(i * 37.0) % 360.0,
            mean_anom_deg=s["ma"],
            alt_km=s["alt"],
            bstar=0.00012 if s["alt"] < 1200 else 0.0,
        )
        lines.append(s["name"])
        lines.append(l1)
        lines.append(l2)

    tle_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return tle_path


def generate_debris_records(count: int = 3000, seed: int = 42) -> list[dict]:
    """Generate deterministic synthetic orbital debris peaking around 750-850 km and 1400 km."""
    rng = np.random.default_rng(seed)
    records: list[dict] = []

    # Altitude mixture:
    # 45% in 750-850 km (Fengyun-1C / Iridium-Cosmos band)
    # 25% in 1350-1450 km band
    # 20% in 450-700 km LEO shell
    # 10% in 900-1250 km mid-LEO
    n1 = int(count * 0.45)
    n2 = int(count * 0.25)
    n3 = int(count * 0.20)
    n4 = count - (n1 + n2 + n3)

    altitudes = np.concatenate(
        [
            rng.normal(800.0, 42.0, n1).clip(680.0, 920.0),
            rng.normal(1400.0, 38.0, n2).clip(1280.0, 1520.0),
            rng.uniform(430.0, 700.0, n3),
            rng.uniform(900.0, 1250.0, n4),
        ]
    )
    rng.shuffle(altitudes)

    inc_choices = np.array([98.6, 82.5, 74.0, 65.0, 53.0, 86.4, 99.0])
    inc_probs = np.array([0.34, 0.18, 0.16, 0.12, 0.10, 0.05, 0.05])
    incs = rng.choice(inc_choices, size=count, p=inc_probs) + rng.normal(0.0, 1.4, count)
    incs = np.clip(incs, 15.0, 108.0)

    raans = rng.uniform(0.0, 360.0, count)
    argps = rng.uniform(0.0, 360.0, count)
    mas = rng.uniform(0.0, 360.0, count)
    eccs = np.clip(rng.exponential(0.006, count), 0.0001, 0.045)
    rcs_vals = np.clip(rng.lognormal(-2.8, 0.9, count), 0.01, 4.5)

    for idx in range(count):
        norad_id = 80001 + idx
        alt = float(altitudes[idx])
        inc = float(incs[idx])
        ecc = float(eccs[idx])
        l1, l2 = format_tle(
            norad_id=norad_id,
            intl_desig=f"{99 + (idx % 24):02d}{(idx % 999) + 1:03d}B",
            epoch_year=DEFAULT_EPOCH_YEAR,
            epoch_day=DEFAULT_EPOCH_DAY,
            inc_deg=inc,
            raan_deg=float(raans[idx]),
            ecc=ecc,
            argp_deg=float(argps[idx]),
            mean_anom_deg=float(mas[idx]),
            alt_km=alt,
            bstar=0.00028 if alt < 950 else 0.00008,
        )
        # Intrinsic risk proxy driven by congestion shell (750-850 & 1400) + RCS
        shell_density = (
            math.exp(-((alt - 800.0) / 70.0) ** 2) * 0.65
            + math.exp(-((alt - 1400.0) / 60.0) ** 2) * 0.45
            + math.exp(-((alt - 550.0) / 60.0) ** 2) * 0.30
        )
        raw_score = min(98.0, max(5.0, shell_density * 72.0 + float(rcs_vals[idx]) * 8.0))
        if raw_score >= 70.0:
            risk_level = "critical"
        elif raw_score >= 48.0:
            risk_level = "high"
        elif raw_score >= 28.0:
            risk_level = "moderate"
        else:
            risk_level = "low"

        obj_type = "Rocket Body" if rcs_vals[idx] > 1.8 else "Debris Fragment"
        records.append(
            {
                "norad_id": norad_id,
                "name": f"DEB-FRAG-{norad_id}" if obj_type == "Debris Fragment" else f"SL-16 R/B-{norad_id}",
                "type": obj_type,
                "alt": round(alt, 2),
                "inc": round(inc, 3),
                "ecc": round(ecc, 5),
                "rcs": round(float(rcs_vals[idx]), 4),
                "risk_score": round(raw_score, 1),
                "risk_level": risk_level,
                "tle_line1": l1,
                "tle_line2": l2,
            }
        )
    return records
