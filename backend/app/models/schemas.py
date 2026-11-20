from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

ObjectCategory = Literal["satellite", "debris"]
RiskLevel = Literal["low", "moderate", "high", "critical"]
OrbitRegime = Literal["LEO", "SSO", "MEO", "GEO", "HEO"]


class CatalogObject(BaseModel):
    id: str
    norad_id: int
    name: str
    category: ObjectCategory
    object_type: str
    orbit_regime: OrbitRegime
    altitude_km: float
    inclination_deg: float
    eccentricity: float
    period_min: float
    velocity_kms: float
    rcs_m2: float
    risk_level: RiskLevel
    risk_score: float = Field(ge=0.0, le=100.0)
    tle_line1: str
    tle_line2: str


class CatalogResponse(BaseModel):
    satellites_count: int
    debris_count: int
    total_count: int
    epoch_utc: str
    objects: list[CatalogObject]


class PropagateRequest(BaseModel):
    object_ids: list[str] | None = None
    start_utc: str | None = None
    duration_minutes: float = Field(default=90.0, ge=1.0, le=1440.0)
    step_seconds: float = Field(default=120.0, ge=5.0, le=1800.0)
    compact: bool = False


class StateSample(BaseModel):
    t_offset_s: float
    timestamp_utc: str
    eci_km: tuple[float, float, float]
    vel_kms: tuple[float, float, float]
    lat_deg: float
    lon_deg: float
    alt_km: float


class ObjectTrack(BaseModel):
    id: str
    samples: list[StateSample]


class PropagateResponse(BaseModel):
    start_utc: str
    step_seconds: float
    duration_minutes: float
    cached: bool = False
    tracks: list[ObjectTrack]


class CompactPropagateTrack(BaseModel):
    id: str
    eci_flat: list[float]  # [x0, y0, z0, x1, y1, z1, ...] in km


class CompactPropagateResponse(BaseModel):
    start_utc: str
    step_seconds: float
    duration_minutes: float
    timestamps_offset_s: list[float]
    cached: bool = False
    tracks: list[CompactPropagateTrack]


class ShapFeatureContribution(BaseModel):
    feature: str
    label: str
    value: float
    shap_value: float
    direction: Literal["increases_risk", "reduces_risk"]


class ConjunctionEvent(BaseModel):
    id: str
    primary_id: str
    primary_name: str
    secondary_id: str
    secondary_name: str
    tca_utc: str
    tca_hours: float
    miss_distance_km: float
    relative_velocity_kms: float
    altitude_km: float
    combined_size_m: float
    orbital_uncertainty_km: float
    solar_activity_index: float
    collision_probability: float
    ml_risk_score: float
    severity: RiskLevel
    primary_eci_km: tuple[float, float, float]
    secondary_eci_km: tuple[float, float, float]
    primary_vel_kms: tuple[float, float, float]
    secondary_vel_kms: tuple[float, float, float]
    primary_cov_radii_km: tuple[float, float, float]
    secondary_cov_radii_km: tuple[float, float, float]
    shap_explanation: list[ShapFeatureContribution]


class ConjunctionListResponse(BaseModel):
    window_hours: float
    threshold_km: float
    generated_at_utc: str
    total_events: int
    events: list[ConjunctionEvent]


class MonteCarloRequest(BaseModel):
    conjunction_id: str | None = None
    miss_distance_km: float | None = Field(default=None, ge=0.0, le=100.0)
    relative_velocity_kms: float | None = Field(default=None, ge=0.1, le=20.0)
    combined_size_m: float | None = Field(default=None, ge=0.05, le=200.0)
    orbital_uncertainty_km: float | None = Field(default=None, ge=0.02, le=20.0)
    samples: int = Field(default=2000, ge=500, le=5000)


class HistogramBin(BaseModel):
    bin_start_km: float
    bin_end_km: float
    count: int
    density: float


class MonteCarloResponse(BaseModel):
    conjunction_id: str | None
    samples: int
    mean_miss_km: float
    std_miss_km: float
    p5_miss_km: float
    p50_miss_km: float
    p95_miss_km: float
    probability_mean: float
    ci_95_low: float
    ci_95_high: float
    confidence_statement: str
    histogram: list[HistogramBin]


OrbitTypeInput = Literal["LEO", "SSO", "MEO", "GEO", "custom"]


class LaunchSiteInfo(BaseModel):
    id: str
    name: str
    country: str
    lat_deg: float
    lon_deg: float


class MissionPlanRequest(BaseModel):
    mission_name: str = Field(default="AstraGuard Pathfinder", min_length=1, max_length=120)
    orbit_type: OrbitTypeInput = "SSO"
    target_altitude_km: float = Field(default=580.0, ge=250.0, le=36000.0)
    target_inclination_deg: float = Field(default=97.7, ge=0.0, le=180.0)
    launch_site_id: str = "KSC"
    payload_mass_kg: float = Field(default=420.0, ge=5.0, le=25000.0)
    cross_section_m2: float = Field(default=4.5, ge=0.05, le=200.0)
    design_lifetime_years: float = Field(default=5.0, ge=0.5, le=25.0)
    launch_start_date: str = "2026-12-16"
    launch_end_date: str = "2026-12-22"


class RiskDriverBreakdown(BaseModel):
    driver: str
    label: str
    contribution: float
    detail: str


class ParetoCandidate(BaseModel):
    id: str
    altitude_km: float
    inclination_deg: float
    raan_deg: float
    launch_window_utc: str
    risk_score: float
    delta_v_ms: float
    coverage_pct: float
    cost_million_usd: float
    orbital_lifetime_years: float
    deorbit_compliant_25yr: bool
    deorbit_burn_ms: float
    is_recommended: bool = False
    orbit_eci_points: list[tuple[float, float, float]]


class LaunchHeatmapCell(BaseModel):
    day_label: str
    date_iso: str
    hour_utc: int
    risk_score: float
    launch_utc: str


class SustainabilityAssessment(BaseModel):
    post_mission_lifetime_years: float
    satisfies_25yr_guideline: bool
    recommended_deorbit_burn_ms: float
    deorbit_propellant_kg: float
    disposal_strategy: str


class MissionPlanResponse(BaseModel):
    mission_name: str
    launch_site: LaunchSiteInfo
    evaluated_candidates: int
    recommended: ParetoCandidate
    pareto_front: list[ParetoCandidate]
    risk_breakdown: list[RiskDriverBreakdown]
    sustainability: SustainabilityAssessment
    launch_heatmap: list[LaunchHeatmapCell]


class SavedMissionCreate(BaseModel):
    name: str
    orbit_type: str
    altitude_km: float
    inclination_deg: float
    launch_site: str
    payload_mass_kg: float
    cross_section_m2: float
    lifetime_years: float
    launch_window_utc: str
    risk_score: float
    delta_v_ms: float
    coverage_pct: float
    cost_million_usd: float
    orbital_lifetime_years: float
    deorbit_compliant_25yr: bool
    deorbit_burn_ms: float
    tags: str = ""
    summary_json: str = "{}"


class SavedMissionUpdate(BaseModel):
    name: str | None = None
    tags: str | None = None


class CascadeRequest(BaseModel):
    altitude_km: float = Field(default=800.0, ge=400.0, le=1500.0)
    object_mass_kg: float = Field(default=1200.0, ge=50.0, le=10000.0)
    initial_fragments: int = Field(default=1200, ge=100, le=5000)
    mitigation_adr: bool = False
    duration_minutes: float = Field(default=180.0, ge=30.0, le=720.0)


class CascadeTimelineStep(BaseModel):
    t_min: float
    total_debris: int
    secondary_collisions: int
    satellites_threatened: int
    kessler_index: float


class ShellRiskComparison(BaseModel):
    shell_label: str
    before_index: float
    after_index: float
    mitigated_index: float


class CascadeAnnotation(BaseModel):
    t_min: float
    title: str
    severity: RiskLevel


class CascadeFragmentSeed(BaseModel):
    pos_eci_km: tuple[float, float, float]
    vel_eci_kms: tuple[float, float, float]
    generation: int


class CascadeResponse(BaseModel):
    altitude_km: float
    object_mass_kg: float
    initial_fragments: int
    mitigation_adr: bool
    epicenter_eci_km: tuple[float, float, float]
    peak_debris_count: int
    total_secondary_collisions: int
    satellites_threatened: int
    timeline: list[CascadeTimelineStep]
    baseline_timeline: list[CascadeTimelineStep]
    shell_risks: list[ShellRiskComparison]
    annotations: list[CascadeAnnotation]
    fragments: list[CascadeFragmentSeed]


class AvoidanceRequest(BaseModel):
    conjunction_id: str | None = None
    miss_distance_km: float | None = Field(default=None, ge=0.05, le=20.0)
    relative_velocity_kms: float | None = Field(default=None, ge=0.5, le=18.0)
    tca_hours: float | None = Field(default=None, ge=0.2, le=48.0)
    target_pc: float = Field(default=1e-5, ge=1e-7, le=1e-2)
    spacecraft_mass_kg: float = Field(default=450.0, ge=10.0, le=15000.0)


class ManeuverResult(BaseModel):
    solver: Literal["classical", "rl_ppo"]
    burn_direction: str
    delta_v_ms: float
    burn_time_s: float
    fuel_kg: float
    initial_miss_km: float
    final_miss_km: float
    initial_pc: float
    residual_pc: float
    orbit_deviation_km: float
    nominal_arc_eci_km: list[tuple[float, float, float]]
    maneuver_arc_eci_km: list[tuple[float, float, float]]
    timeline_notes: list[str]


class RLTrainPoint(BaseModel):
    step: int
    mean_reward: float
    policy_loss: float


class RLTrainRequest(BaseModel):
    fuel_weight: float = Field(default=1.0, ge=0.1, le=5.0)
    clearance_weight: float = Field(default=1.0, ge=0.1, le=5.0)
    deviation_weight: float = Field(default=1.0, ge=0.1, le=5.0)
    total_timesteps: int = Field(default=4096, ge=1024, le=12288)


class CopilotRequest(BaseModel):
    message: str = Field(min_length=1, max_length=600)
    current_route: str = "/"


class CopilotAction(BaseModel):
    type: str
    route: str | None = None
    params: dict = Field(default_factory=dict)


class CopilotResponse(BaseModel):
    reply: str
    intent: str
    used_llm: bool = False
    actions: list[CopilotAction] = Field(default_factory=list)


class SpaceWeatherPoint(BaseModel):
    day_offset: float
    timestamp_utc: str
    f107: float
    kp_index: float
    storm_active: bool


class OrbitDecayPoint(BaseModel):
    day: int
    nominal_alt_km: float
    storm_alt_km: float


class SpaceWeatherResponse(BaseModel):
    storm_alert: bool
    storm_summary: str
    peak_kp: float
    peak_f107: float
    risk_multiplier: float
    satellite_name: str
    timeline: list[SpaceWeatherPoint]
    orbit_decay: list[OrbitDecayPoint]


class ConstellationRequest(BaseModel):
    pattern_type: Literal["delta", "star"] = "delta"
    total_sats: int = Field(default=24, ge=4, le=96)
    planes: int = Field(default=4, ge=1, le=16)
    phasing_f: int = Field(default=1, ge=0, le=15)
    altitude_km: float = Field(default=620.0, ge=350.0, le=2200.0)
    inclination_deg: float = Field(default=55.0, ge=5.0, le=105.0)


class ConstellationSat(BaseModel):
    id: str
    plane_idx: int
    slot_idx: int
    eci_km: tuple[float, float, float]


class ConstellationLink(BaseModel):
    from_idx: int
    to_idx: int
    link_type: Literal["intra_plane", "inter_plane"]


class LatitudeCoverageBand(BaseModel):
    lat_label: str
    coverage_pct: float


class ConstellationResponse(BaseModel):
    pattern_type: str
    total_sats: int
    planes: int
    global_coverage_pct: float
    avg_revisit_min: float
    max_gap_min: float
    debris_exposure_score: float
    satellites: list[ConstellationSat]
    plane_orbits: list[list[tuple[float, float, float]]]
    isl_links: list[ConstellationLink]
    coverage_by_lat: list[LatitudeCoverageBand]


class PassesRequest(BaseModel):
    satellite_id: str = "SAT-25544"
    station_name: str = "Custom Station"
    lat_deg: float = Field(ge=-90.0, le=90.0)
    lon_deg: float = Field(ge=-180.0, le=180.0)
    min_elevation_deg: float = Field(default=10.0, ge=0.0, le=60.0)
    hours: float = Field(default=24.0, ge=2.0, le=72.0)


class SkyPoint(BaseModel):
    azimuth_deg: float
    elevation_deg: float


class PassWindow(BaseModel):
    aos_utc: str
    los_utc: str
    max_elevation_deg: float
    duration_min: float
    sky_track: list[SkyPoint]


class PassesResponse(BaseModel):
    satellite_id: str
    satellite_name: str
    station_name: str
    lat_deg: float
    lon_deg: float
    passes: list[PassWindow]


FaultType = Literal[
    "none",
    "battery_sag",
    "thermal_runaway",
    "reaction_wheel_stiction",
    "solar_array_degradation",
]


class TelemetryFaultRequest(BaseModel):
    fault_type: FaultType


class TelemetrySample(BaseModel):
    seq: int
    timestamp_utc: str
    battery_v: float
    temp_c: float
    attitude_err_deg: float
    solar_current_a: float
    wheel_rpm: float
    isolation_score: float
    autoencoder_mse: float
    anomaly_score: float
    is_anomaly: bool
    active_fault: FaultType
    diagnosis: str


class ReportRequest(BaseModel):
    mission_id: int | None = None
    mission_name: str = "AstraGuard Pathfinder"
    orbit_type: str = "SSO"
    altitude_km: float = 560.0
    inclination_deg: float = 97.6
    launch_site: str = "VSFB"
    payload_mass_kg: float = 420.0
    cross_section_m2: float = 4.5
    lifetime_years: float = 5.0


class ReportPayloadResponse(BaseModel):
    report_id: str
    generated_at_utc: str
    mission_name: str
    orbit_type: str
    launch_site: str
    altitude_km: float
    inclination_deg: float
    payload_mass_kg: float
    lifetime_years: float
    risk_score: float
    delta_v_ms: float
    coverage_pct: float
    executive_summary: str
    shap_drivers: list[RiskDriverBreakdown]
    top_conjunctions: list[ConjunctionEvent]
    classical_maneuver: ManeuverResult
    rl_maneuver: ManeuverResult
    sustainability: SustainabilityAssessment


