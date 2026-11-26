export type ObjectCategory = 'satellite' | 'debris'
export type RiskLevel = 'low' | 'moderate' | 'high' | 'critical'
export type OrbitRegime = 'LEO' | 'SSO' | 'MEO' | 'GEO' | 'HEO'

export interface CatalogObject {
  id: string
  norad_id: number
  name: string
  category: ObjectCategory
  object_type: string
  orbit_regime: OrbitRegime
  altitude_km: number
  inclination_deg: number
  eccentricity: number
  period_min: number
  velocity_kms: number
  rcs_m2: number
  risk_level: RiskLevel
  risk_score: number
  tle_line1: string
  tle_line2: string
}

export interface CatalogResponse {
  satellites_count: number
  debris_count: number
  total_count: number
  epoch_utc: string
  objects: CatalogObject[]
}

export interface PropagateRequest {
  object_ids?: string[] | null
  start_utc?: string | null
  duration_minutes?: number
  step_seconds?: number
  compact?: boolean
}

export interface StateSample {
  t_offset_s: number
  timestamp_utc: string
  eci_km: [number, number, number]
  vel_kms: [number, number, number]
  lat_deg: number
  lon_deg: number
  alt_km: number
}

export interface ObjectTrack {
  id: string
  samples: StateSample[]
}

export interface PropagateResponse {
  start_utc: string
  step_seconds: number
  duration_minutes: number
  cached: boolean
  tracks: ObjectTrack[]
}

export interface CompactPropagateTrack {
  id: string
  eci_flat: number[]
}

export interface CompactPropagateResponse {
  start_utc: string
  step_seconds: number
  duration_minutes: number
  timestamps_offset_s: number[]
  cached: boolean
  tracks: CompactPropagateTrack[]
}

export interface HealthResponse {
  status: string
  objects_loaded: number
  epoch_utc: string
}

export interface ShapFeatureContribution {
  feature: string
  label: string
  value: number
  shap_value: number
  direction: 'increases_risk' | 'reduces_risk'
}

export interface ConjunctionEvent {
  id: string
  primary_id: string
  primary_name: string
  secondary_id: string
  secondary_name: string
  tca_utc: string
  tca_hours: number
  miss_distance_km: number
  relative_velocity_kms: number
  altitude_km: number
  combined_size_m: number
  orbital_uncertainty_km: number
  solar_activity_index: number
  collision_probability: number
  ml_risk_score: number
  severity: RiskLevel
  primary_eci_km: [number, number, number]
  secondary_eci_km: [number, number, number]
  primary_vel_kms: [number, number, number]
  secondary_vel_kms: [number, number, number]
  primary_cov_radii_km: [number, number, number]
  secondary_cov_radii_km: [number, number, number]
  shap_explanation: ShapFeatureContribution[]
}

export interface ConjunctionListResponse {
  window_hours: number
  threshold_km: number
  generated_at_utc: string
  total_events: number
  events: ConjunctionEvent[]
}

export interface ConjunctionModelCard {
  model_name: string
  algorithm: string
  training_samples: number
  test_samples: number
  positive_rate: number
  roc_auc: number
  precision: number
  recall: number
  f1_score: number
  brier_score: number
  log10_pc_rmse: number
  features: { key: string; label: string }[]
}

export interface MonteCarloRequest {
  conjunction_id?: string | null
  miss_distance_km?: number
  relative_velocity_kms?: number
  combined_size_m?: number
  orbital_uncertainty_km?: number
  samples?: number
}

export interface HistogramBin {
  bin_start_km: number
  bin_end_km: number
  count: number
  density: number
}

export interface MonteCarloResponse {
  conjunction_id: string | null
  samples: number
  mean_miss_km: number
  std_miss_km: number
  p5_miss_km: number
  p50_miss_km: number
  p95_miss_km: number
  probability_mean: number
  ci_95_low: number
  ci_95_high: number
  confidence_statement: string
  histogram: HistogramBin[]
}

export type OrbitTypeInput = 'LEO' | 'SSO' | 'MEO' | 'GEO' | 'custom'

export interface LaunchSiteInfo {
  id: string
  name: string
  country: string
  lat_deg: number
  lon_deg: number
}

export interface MissionPlanRequest {
  mission_name: string
  orbit_type: OrbitTypeInput
  target_altitude_km: number
  target_inclination_deg: number
  launch_site_id: string
  payload_mass_kg: number
  cross_section_m2: number
  design_lifetime_years: number
  launch_start_date: string
  launch_end_date: string
}

export interface RiskDriverBreakdown {
  driver: string
  label: string
  contribution: number
  detail: string
}

export interface ParetoCandidate {
  id: string
  altitude_km: number
  inclination_deg: number
  raan_deg: number
  launch_window_utc: string
  risk_score: number
  delta_v_ms: number
  coverage_pct: number
  cost_million_usd: number
  orbital_lifetime_years: number
  deorbit_compliant_25yr: boolean
  deorbit_burn_ms: number
  is_recommended: boolean
  orbit_eci_points: [number, number, number][]
}

export interface LaunchHeatmapCell {
  day_label: string
  date_iso: string
  hour_utc: number
  risk_score: number
  launch_utc: string
}

export interface SustainabilityAssessment {
  post_mission_lifetime_years: number
  satisfies_25yr_guideline: boolean
  recommended_deorbit_burn_ms: number
  deorbit_propellant_kg: number
  disposal_strategy: string
}

export interface MissionPlanResponse {
  mission_name: string
  launch_site: LaunchSiteInfo
  evaluated_candidates: number
  recommended: ParetoCandidate
  pareto_front: ParetoCandidate[]
  risk_breakdown: RiskDriverBreakdown[]
  sustainability: SustainabilityAssessment
  launch_heatmap: LaunchHeatmapCell[]
}

export interface SavedMission {
  id: number
  name: string
  orbit_type: string
  altitude_km: number
  inclination_deg: number
  launch_site: string
  payload_mass_kg: number
  cross_section_m2: number
  lifetime_years: number
  launch_window_utc: string
  risk_score: number
  delta_v_ms: number
  coverage_pct: number
  cost_million_usd: number
  orbital_lifetime_years: number
  deorbit_compliant_25yr: boolean
  deorbit_burn_ms: number
  tags: string
  summary_json: string
  created_at: string
}

export type SavedMissionCreate = Omit<SavedMission, 'id' | 'created_at'>

export interface CascadeRequest {
  altitude_km: number
  object_mass_kg: number
  initial_fragments: number
  mitigation_adr: boolean
  duration_minutes?: number
}

export interface CascadeTimelineStep {
  t_min: number
  total_debris: number
  secondary_collisions: number
  satellites_threatened: number
  kessler_index: number
}

export interface ShellRiskComparison {
  shell_label: string
  before_index: number
  after_index: number
  mitigated_index: number
}

export interface CascadeAnnotation {
  t_min: number
  title: string
  severity: RiskLevel
}

export interface CascadeFragmentSeed {
  pos_eci_km: [number, number, number]
  vel_eci_kms: [number, number, number]
  generation: number
}

export interface CascadeResponse {
  altitude_km: number
  object_mass_kg: number
  initial_fragments: number
  mitigation_adr: boolean
  epicenter_eci_km: [number, number, number]
  peak_debris_count: number
  total_secondary_collisions: number
  satellites_threatened: number
  timeline: CascadeTimelineStep[]
  baseline_timeline: CascadeTimelineStep[]
  shell_risks: ShellRiskComparison[]
  annotations: CascadeAnnotation[]
  fragments: CascadeFragmentSeed[]
}

export interface AvoidanceRequest {
  conjunction_id?: string | null
  miss_distance_km?: number
  relative_velocity_kms?: number
  tca_hours?: number
  target_pc?: number
  spacecraft_mass_kg?: number
}

export interface ManeuverResult {
  solver: 'classical' | 'rl_ppo'
  burn_direction: string
  delta_v_ms: number
  burn_time_s: number
  fuel_kg: number
  initial_miss_km: number
  final_miss_km: number
  initial_pc: number
  residual_pc: number
  orbit_deviation_km: number
  nominal_arc_eci_km: [number, number, number][]
  maneuver_arc_eci_km: [number, number, number][]
  timeline_notes: string[]
}

export interface RLTrainPoint {
  step: number
  mean_reward: number
  policy_loss: number
}

export interface CopilotAction {
  type: string
  route: string | null
  params: Record<string, unknown>
}

export interface CopilotResponse {
  reply: string
  intent: string
  used_llm: boolean
  actions: CopilotAction[]
}

export interface SpaceWeatherPoint {
  day_offset: number
  timestamp_utc: string
  f107: number
  kp_index: number
  storm_active: boolean
}

export interface OrbitDecayPoint {
  day: number
  nominal_alt_km: number
  storm_alt_km: number
}

export interface SpaceWeatherResponse {
  storm_alert: boolean
  storm_summary: string
  peak_kp: number
  peak_f107: number
  risk_multiplier: number
  satellite_name: string
  timeline: SpaceWeatherPoint[]
  orbit_decay: OrbitDecayPoint[]
}

export interface ConstellationRequest {
  pattern_type: 'delta' | 'star'
  total_sats: number
  planes: number
  phasing_f: number
  altitude_km: number
  inclination_deg: number
}

export interface ConstellationSat {
  id: string
  plane_idx: number
  slot_idx: number
  eci_km: [number, number, number]
}

export interface ConstellationLink {
  from_idx: number
  to_idx: number
  link_type: 'intra_plane' | 'inter_plane'
}

export interface LatitudeCoverageBand {
  lat_label: string
  coverage_pct: number
}

export interface ConstellationResponse {
  pattern_type: string
  total_sats: number
  planes: number
  global_coverage_pct: number
  avg_revisit_min: number
  max_gap_min: number
  debris_exposure_score: number
  satellites: ConstellationSat[]
  plane_orbits: [number, number, number][][]
  isl_links: ConstellationLink[]
  coverage_by_lat: LatitudeCoverageBand[]
}

export interface PassesRequest {
  satellite_id: string
  station_name: string
  lat_deg: number
  lon_deg: number
  min_elevation_deg: number
  hours: number
}

export interface SkyPoint {
  azimuth_deg: number
  elevation_deg: number
}

export interface PassWindow {
  aos_utc: string
  los_utc: string
  max_elevation_deg: number
  duration_min: number
  sky_track: SkyPoint[]
}

export interface PassesResponse {
  satellite_id: string
  satellite_name: string
  station_name: string
  lat_deg: number
  lon_deg: number
  passes: PassWindow[]
}

export type FaultType =
  | 'none'
  | 'battery_sag'
  | 'thermal_runaway'
  | 'reaction_wheel_stiction'
  | 'solar_array_degradation'

export interface TelemetrySample {
  seq: number
  timestamp_utc: string
  battery_v: number
  temp_c: number
  attitude_err_deg: number
  solar_current_a: number
  wheel_rpm: number
  isolation_score: number
  autoencoder_mse: number
  anomaly_score: number
  is_anomaly: boolean
  active_fault: FaultType
  diagnosis: string
}

export interface ReportRequest {
  mission_id?: number | null
  mission_name?: string
  orbit_type?: string
  altitude_km?: number
  inclination_deg?: number
  launch_site?: string
  payload_mass_kg?: number
  cross_section_m2?: number
  lifetime_years?: number
}

export interface ReportPayloadResponse {
  report_id: string
  generated_at_utc: string
  mission_name: string
  orbit_type: string
  launch_site: string
  altitude_km: number
  inclination_deg: number
  payload_mass_kg: number
  lifetime_years: number
  risk_score: number
  delta_v_ms: number
  coverage_pct: number
  executive_summary: string
  shap_drivers: RiskDriverBreakdown[]
  top_conjunctions: ConjunctionEvent[]
  classical_maneuver: ManeuverResult
  rl_maneuver: ManeuverResult
  sustainability: SustainabilityAssessment
}
