import { create } from 'zustand'
import type {
  CascadeFragmentSeed,
  ConjunctionEvent,
  ConstellationResponse,
  OrbitTypeInput,
} from '../api/types'

export type SimSpeed = 1 | 10 | 100 | 1000 | 10000
export type QualityLevel = 'low' | 'medium' | 'high'
export type DistanceUnit = 'km' | 'mi'
export type TimeZoneMode = 'UTC' | 'local'
export type ThemeIntensity = 'standard' | 'high-contrast' | 'stealth'
export type ThemeMode = 'dark' | 'light'

export interface GlobeLayers {
  satellites: boolean
  debris: boolean
  orbits: boolean
  allOrbits: boolean
  groundStations: boolean
  riskShells: boolean
  dayNight: boolean
  clouds: boolean
  labels: boolean
}

export const EPOCH_START_MS = Date.parse('2026-12-15T12:00:00Z')

interface AppState {
  // Simulation clock
  simTimeMs: number
  isPlaying: boolean
  speed: SimSpeed
  direction: 1 | -1
  setSimTimeMs: (ms: number) => void
  advanceSimTime: (deltaRealSec: number) => void
  togglePlay: () => void
  setIsPlaying: (playing: boolean) => void
  setSpeed: (speed: SimSpeed) => void
  toggleDirection: () => void
  jumpToEpochNow: () => void

  // Selection & tracking
  selectedObjectId: string | null
  trackingObjectId: string | null
  trackFocusNonce: number
  searchQuery: string
  setSelectedObjectId: (id: string | null) => void
  setTrackingObjectId: (id: string | null) => void
  selectAndTrackObject: (id: string) => void
  setSearchQuery: (q: string) => void

  // UI panels & layers
  rightPanelOpen: boolean
  setRightPanelOpen: (open: boolean) => void
  copilotOpen: boolean
  setCopilotOpen: (open: boolean) => void
  layers: GlobeLayers
  toggleLayer: (key: keyof GlobeLayers) => void
  setLayer: (key: keyof GlobeLayers, value: boolean) => void
  majorDebrisOnly: boolean
  setMajorDebrisOnly: (v: boolean) => void

  // Quality & telemetry readout
  quality: QualityLevel
  setQuality: (q: QualityLevel) => void
  fps: number
  setFps: (fps: number) => void
  selectedTelemetry: {
    latDeg: number
    lonDeg: number
    altKm: number
  } | null
  setSelectedTelemetry: (t: { latDeg: number; lonDeg: number; altKm: number } | null) => void

  // Conjunction focus & 3D uncertainty ellipsoids
  focusedConjunction: ConjunctionEvent | null
  setFocusedConjunction: (ev: ConjunctionEvent | null) => void
  focusTriggerNonce: number
  triggerConjunctionFlyTo: (ev: ConjunctionEvent) => void

  // Planned orbit 3D preview
  plannedOrbitPoints: [number, number, number][] | null
  setPlannedOrbitPoints: (pts: [number, number, number][] | null) => void

  // Kessler 3D & Copilot presets
  kesslerVisual: {
    epicenterEci: [number, number, number]
    fragments: CascadeFragmentSeed[]
    triggerNonce: number
    speed: number
  } | null
  setKesslerVisual: (
    v: {
      epicenterEci: [number, number, number]
      fragments: CascadeFragmentSeed[]
      triggerNonce: number
      speed: number
    } | null
  ) => void

  kesslerPreset: {
    altitude_km: number
    initial_fragments: number
    auto_trigger: boolean
  } | null
  setKesslerPreset: (
    p: { altitude_km: number; initial_fragments: number; auto_trigger: boolean } | null
  ) => void

  plannerPreset: {
    orbit_type: OrbitTypeInput
    target_altitude_km: number
    target_inclination_deg: number
    payload_mass_kg: number
    auto_run: boolean
  } | null
  setPlannerPreset: (
    p: {
      orbit_type: OrbitTypeInput
      target_altitude_km: number
      target_inclination_deg: number
      payload_mass_kg: number
      auto_run: boolean
    } | null
  ) => void

  avoidanceArcs: {
    nominal: [number, number, number][]
    classical: [number, number, number][]
    rl: [number, number, number][]
  } | null
  setAvoidanceArcs: (
    a: {
      nominal: [number, number, number][]
      classical: [number, number, number][]
      rl: [number, number, number][]
    } | null
  ) => void

  avoidanceConjunctionId: string | null
  setAvoidanceConjunctionId: (id: string | null) => void

  // Guided 5-stop Evaluator Tour
  evaluatorTourActive: boolean
  evaluatorTourStep: number
  evaluatorTourVoice: boolean
  startEvaluatorTour: () => void
  stopEvaluatorTour: () => void
  setEvaluatorTourStep: (step: number) => void
  setEvaluatorTourVoice: (on: boolean) => void

  constellationPreview: ConstellationResponse | null
  setConstellationPreview: (c: ConstellationResponse | null) => void

  customStation: { name: string; lat: number; lon: number } | null
  setCustomStation: (s: { name: string; lat: number; lon: number } | null) => void

  focusedGroundStation: { name: string; lat: number; lon: number } | null
  stationFocusNonce: number
  focusGroundStation: (s: { name: string; lat: number; lon: number }) => void

  // User Settings
  units: DistanceUnit
  setUnits: (u: DistanceUnit) => void
  timeZone: TimeZoneMode
  setTimeZone: (tz: TimeZoneMode) => void
  themeIntensity: ThemeIntensity
  setThemeIntensity: (t: ThemeIntensity) => void
  themeMode: ThemeMode
  setThemeMode: (m: ThemeMode) => void
  reducedMotion: boolean
  setReducedMotion: (v: boolean) => void
  colorBlindPalette: boolean
  setColorBlindPalette: (v: boolean) => void
}

export const useAppStore = create<AppState>((set) => ({
  simTimeMs: EPOCH_START_MS,
  isPlaying: true,
  speed: 100,
  direction: 1,
  setSimTimeMs: (ms) => set({ simTimeMs: ms }),
  advanceSimTime: (deltaRealSec) =>
    set((s) => {
      if (!s.isPlaying) return s
      return { simTimeMs: s.simTimeMs + deltaRealSec * s.speed * s.direction * 1000 }
    }),
  togglePlay: () => set((s) => ({ isPlaying: !s.isPlaying })),
  setIsPlaying: (playing) => set({ isPlaying: playing }),
  setSpeed: (speed) => set({ speed }),
  toggleDirection: () => set((s) => ({ direction: s.direction === 1 ? -1 : 1 })),
  jumpToEpochNow: () => set({ simTimeMs: EPOCH_START_MS, direction: 1 }),

  selectedObjectId: 'SAT-25544',
  trackingObjectId: null,
  trackFocusNonce: 0,
  searchQuery: '',
  setSelectedObjectId: (id) =>
    set((s) => ({
      selectedObjectId: id,
      rightPanelOpen: id !== null ? true : s.rightPanelOpen,
      trackingObjectId: id === null ? null : s.trackingObjectId === id ? id : null,
    })),
  setTrackingObjectId: (id) =>
    set((s) => ({
      trackingObjectId: id,
      focusedConjunction: id ? null : s.focusedConjunction,
      trackFocusNonce: id ? s.trackFocusNonce + 1 : s.trackFocusNonce,
    })),
  selectAndTrackObject: (id) =>
    set((s) => ({
      selectedObjectId: id,
      trackingObjectId: id,
      rightPanelOpen: true,
      focusedConjunction: null,
      focusedGroundStation: null,
      trackFocusNonce: s.trackFocusNonce + 1,
    })),
  setSearchQuery: (q) => set({ searchQuery: q }),

  rightPanelOpen: true,
  setRightPanelOpen: (open) => set({ rightPanelOpen: open }),
  copilotOpen: false,
  setCopilotOpen: (open) => set({ copilotOpen: open }),
  layers: {
    satellites: true,
    debris: true,
    orbits: true,
    allOrbits: false,
    groundStations: true,
    riskShells: false,
    dayNight: true,
    clouds: true,
    labels: true,
  },
  toggleLayer: (key) => set((s) => ({ layers: { ...s.layers, [key]: !s.layers[key] } })),
  setLayer: (key, value) => set((s) => ({ layers: { ...s.layers, [key]: value } })),
  majorDebrisOnly: false,
  setMajorDebrisOnly: (majorDebrisOnly) => set({ majorDebrisOnly }),

  quality: 'high',
  setQuality: (quality) => set({ quality }),
  fps: 60,
  setFps: (fps) => set({ fps }),
  selectedTelemetry: null,
  setSelectedTelemetry: (t) => set({ selectedTelemetry: t }),

  focusedConjunction: null,
  setFocusedConjunction: (ev) => set({ focusedConjunction: ev }),
  focusTriggerNonce: 0,
  triggerConjunctionFlyTo: (ev) =>
    set((s) => ({
      focusedConjunction: ev,
      selectedObjectId: ev.primary_id,
      trackingObjectId: null,
      focusTriggerNonce: s.focusTriggerNonce + 1,
    })),

  plannedOrbitPoints: null,
  setPlannedOrbitPoints: (pts) => set({ plannedOrbitPoints: pts }),

  kesslerVisual: null,
  setKesslerVisual: (v) => set({ kesslerVisual: v }),

  kesslerPreset: null,
  setKesslerPreset: (p) => set({ kesslerPreset: p }),

  plannerPreset: null,
  setPlannerPreset: (p) => set({ plannerPreset: p }),

  avoidanceArcs: null,
  setAvoidanceArcs: (a) => set({ avoidanceArcs: a }),

  avoidanceConjunctionId: null,
  setAvoidanceConjunctionId: (id) => set({ avoidanceConjunctionId: id }),

  evaluatorTourActive: false,
  evaluatorTourStep: 0,
  evaluatorTourVoice: true,
  startEvaluatorTour: () => set({ evaluatorTourActive: true, evaluatorTourStep: 0 }),
  stopEvaluatorTour: () => set({ evaluatorTourActive: false }),
  setEvaluatorTourStep: (step) => set({ evaluatorTourStep: Math.max(0, Math.min(4, step)) }),
  setEvaluatorTourVoice: (on) => set({ evaluatorTourVoice: on }),

  constellationPreview: null,
  setConstellationPreview: (c) => set({ constellationPreview: c }),

  customStation: null,
  setCustomStation: (s) => set({ customStation: s }),

  focusedGroundStation: null,
  stationFocusNonce: 0,
  focusGroundStation: (station) =>
    set((s) => ({
      focusedGroundStation: station,
      customStation: station,
      trackingObjectId: null,
      focusedConjunction: null,
      layers: { ...s.layers, groundStations: true },
      stationFocusNonce: s.stationFocusNonce + 1,
    })),

  units: 'km',
  setUnits: (units) => set({ units }),
  timeZone: 'UTC',
  setTimeZone: (timeZone) => set({ timeZone }),
  themeIntensity: 'standard',
  setThemeIntensity: (themeIntensity) => set({ themeIntensity }),
  themeMode: 'dark',
  setThemeMode: (themeMode) => {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('theme-light', themeMode === 'light')
    }
    set({ themeMode })
  },
  reducedMotion: false,
  setReducedMotion: (reducedMotion) => set({ reducedMotion }),
  colorBlindPalette: false,
  setColorBlindPalette: (colorBlindPalette) => set({ colorBlindPalette }),
}))
