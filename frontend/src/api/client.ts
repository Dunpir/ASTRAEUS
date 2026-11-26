import type {
  AvoidanceRequest,
  CascadeRequest,
  CascadeResponse,
  CatalogResponse,
  CompactPropagateResponse,
  ConjunctionListResponse,
  ConjunctionModelCard,
  ConstellationRequest,
  ConstellationResponse,
  CopilotResponse,
  FaultType,
  HealthResponse,
  LaunchSiteInfo,
  ManeuverResult,
  MissionPlanRequest,
  MissionPlanResponse,
  MonteCarloRequest,
  MonteCarloResponse,
  PassesRequest,
  PassesResponse,
  PropagateRequest,
  PropagateResponse,
  ReportPayloadResponse,
  ReportRequest,
  RLTrainPoint,
  SavedMission,
  SavedMissionCreate,
  SpaceWeatherResponse,
  TelemetrySample,
} from './types'

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? ''

async function requestJson<T>(path: string, init?: RequestInit, retries = 2): Promise<T> {
  let lastError: Error | null = null
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(`${API_BASE}${path}`, {
        headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
        ...init,
      })
      if (!res.ok) {
        const detail = await res.text()
        throw new Error(`HTTP ${res.status}: ${detail || res.statusText}`)
      }
      return (await res.json()) as T
    } catch (err) {
      lastError = err instanceof Error ? err : new Error('Unknown network error')
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 350 * (attempt + 1)))
      }
    }
  }
  throw lastError ?? new Error('Request failed')
}

export function fetchHealth(): Promise<HealthResponse> {
  return requestJson<HealthResponse>('/health')
}

export function fetchCatalog(params?: {
  category?: 'satellite' | 'debris'
  search?: string
  limit?: number
}): Promise<CatalogResponse> {
  const qs = new URLSearchParams()
  if (params?.category) qs.set('category', params.category)
  if (params?.search) qs.set('search', params.search)
  if (params?.limit) qs.set('limit', String(params.limit))
  const suffix = qs.toString() ? `?${qs.toString()}` : ''
  return requestJson<CatalogResponse>(`/api/objects${suffix}`)
}

export function propagateCompact(req: PropagateRequest): Promise<CompactPropagateResponse> {
  return requestJson<CompactPropagateResponse>('/api/propagate', {
    method: 'POST',
    body: JSON.stringify({ ...req, compact: true }),
  })
}

export function propagateFull(req: PropagateRequest): Promise<PropagateResponse> {
  return requestJson<PropagateResponse>('/api/propagate', {
    method: 'POST',
    body: JSON.stringify({ ...req, compact: false }),
  })
}

export function fetchConjunctions(
  windowHours = 12,
  thresholdKm = 10
): Promise<ConjunctionListResponse> {
  return requestJson<ConjunctionListResponse>(
    `/api/conjunctions?window=${encodeURIComponent(windowHours)}&threshold=${encodeURIComponent(thresholdKm)}`
  )
}

export function fetchConjunctionModelCard(): Promise<ConjunctionModelCard> {
  return requestJson<ConjunctionModelCard>('/api/conjunctions/model-card')
}

export function runMonteCarlo(req: MonteCarloRequest): Promise<MonteCarloResponse> {
  return requestJson<MonteCarloResponse>('/api/montecarlo', {
    method: 'POST',
    body: JSON.stringify(req),
  })
}

export function fetchLaunchSites(): Promise<LaunchSiteInfo[]> {
  return requestJson<LaunchSiteInfo[]>('/api/launch-sites')
}

export function optimizeMissionPlan(req: MissionPlanRequest): Promise<MissionPlanResponse> {
  return requestJson<MissionPlanResponse>('/api/plan', {
    method: 'POST',
    body: JSON.stringify(req),
  })
}

export function fetchSavedMissions(search?: string): Promise<SavedMission[]> {
  const qs = search ? `?search=${encodeURIComponent(search)}` : ''
  return requestJson<SavedMission[]>(`/api/missions${qs}`)
}

export function createSavedMission(payload: SavedMissionCreate): Promise<SavedMission> {
  return requestJson<SavedMission>('/api/missions', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function deleteSavedMission(id: number): Promise<{ deleted: boolean }> {
  return requestJson<{ deleted: boolean }>(`/api/missions/${id}`, {
    method: 'DELETE',
  })
}

export function simulateCascade(req: CascadeRequest): Promise<CascadeResponse> {
  return requestJson<CascadeResponse>('/api/cascade', {
    method: 'POST',
    body: JSON.stringify(req),
  })
}

export function solveAvoidanceClassical(req: AvoidanceRequest): Promise<ManeuverResult> {
  return requestJson<ManeuverResult>('/api/avoid/classical', {
    method: 'POST',
    body: JSON.stringify(req),
  })
}

export function solveAvoidanceRL(req: AvoidanceRequest): Promise<ManeuverResult> {
  return requestJson<ManeuverResult>('/api/avoid/rl', {
    method: 'POST',
    body: JSON.stringify(req),
  })
}

export function trainRLAgent(weights?: {
  fuel_weight?: number
  clearance_weight?: number
  deviation_weight?: number
}): Promise<RLTrainPoint[]> {
  return requestJson<RLTrainPoint[]>('/api/rl/train', {
    method: 'POST',
    body: JSON.stringify(weights ?? {}),
  })
}

export function syncLiveTles(): Promise<{
  synced: boolean
  updated_count: number
  reason: string
}> {
  return requestJson<{ synced: boolean; updated_count: number; reason: string }>(
    '/api/objects/sync-tle',
    { method: 'POST' }
  )
}

export function queryCopilot(message: string, currentRoute: string): Promise<CopilotResponse> {
  return requestJson<CopilotResponse>('/api/copilot', {
    method: 'POST',
    body: JSON.stringify({ message, current_route: currentRoute }),
  })
}

export async function synthesizeNeerjaTts(text: string): Promise<Blob> {
  const res = await fetch(`${API_BASE}/api/copilot/tts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  })
  if (!res.ok) {
    throw new Error(`TTS unavailable (${res.status})`)
  }
  return res.blob()
}

export function fetchSpaceWeather(
  satelliteId = 'SAT-25544',
  stormMode = true
): Promise<SpaceWeatherResponse> {
  return requestJson<SpaceWeatherResponse>(
    `/api/spaceweather?satellite_id=${encodeURIComponent(satelliteId)}&storm_mode=${stormMode}`
  )
}

export function designConstellation(req: ConstellationRequest): Promise<ConstellationResponse> {
  return requestJson<ConstellationResponse>('/api/constellation', {
    method: 'POST',
    body: JSON.stringify(req),
  })
}

export function predictPasses(req: PassesRequest): Promise<PassesResponse> {
  return requestJson<PassesResponse>('/api/passes', {
    method: 'POST',
    body: JSON.stringify(req),
  })
}

export function injectTelemetryFault(faultType: FaultType): Promise<{ active_fault: FaultType }> {
  return requestJson<{ active_fault: FaultType }>('/api/telemetry/fault', {
    method: 'POST',
    body: JSON.stringify({ fault_type: faultType }),
  })
}

export function fetchTelemetrySnapshot(): Promise<TelemetrySample[]> {
  return requestJson<TelemetrySample[]>('/api/telemetry/snapshot')
}

export function generateReportPayload(req: ReportRequest): Promise<ReportPayloadResponse> {
  return requestJson<ReportPayloadResponse>('/api/report', {
    method: 'POST',
    body: JSON.stringify(req),
  })
}

export function updateSavedMission(
  id: number,
  payload: { name?: string; tags?: string }
): Promise<SavedMission> {
  return requestJson<SavedMission>(`/api/missions/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}
