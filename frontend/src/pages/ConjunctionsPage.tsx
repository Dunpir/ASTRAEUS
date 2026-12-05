import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Brain,
  Columns2,
  Crosshair,
  Dice5,
  Play,
  Radio,
  ShieldAlert,
} from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { fetchConjunctionModelCard, fetchConjunctions, runMonteCarlo } from '../api/client'
import type { ConjunctionEvent } from '../api/types'
import { AppShell } from '../components/AppShell'
import { useOrbitalData } from '../hooks/useOrbitalPropagation'
import { EPOCH_START_MS, useAppStore } from '../store/useAppStore'
import { AstraeusCanvas } from '../three/AstraeusCanvas'

const SEVERITY_STYLES: Record<string, string> = {
  critical: 'border-red-500/50 bg-red-500/20 text-red-200',
  high: 'border-orange-400/50 bg-orange-500/20 text-orange-200',
  moderate: 'border-amber-400/50 bg-amber-500/15 text-amber-200',
  low: 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200',
}

function formatCountdown(tcaIso: string, nowMs: number): string {
  const diffSec = Math.max(0, Math.round((Date.parse(tcaIso) - nowMs) / 1000))
  const h = Math.floor(diffSec / 3600)
  const m = Math.floor((diffSec % 3600) / 60)
  const s = diffSec % 60
  return `T-${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`
}

export function ConjunctionsPage() {
  const navigate = useNavigate()
  const { catalog, buffer } = useOrbitalData()
  const focusedConjunction = useAppStore((s) => s.focusedConjunction)
  const setFocusedConjunction = useAppStore((s) => s.setFocusedConjunction)
  const triggerConjunctionFlyTo = useAppStore((s) => s.triggerConjunctionFlyTo)
  const setAvoidanceConjunctionId = useAppStore((s) => s.setAvoidanceConjunctionId)
  const setSimTimeMs = useAppStore((s) => s.setSimTimeMs)
  const setSpeed = useAppStore((s) => s.setSpeed)
  const setIsPlaying = useAppStore((s) => s.setIsPlaying)

  const [windowHours, setWindowHours] = useState(12)
  const [thresholdKm, setThresholdKm] = useState(10)
  const [mcSamples, setMcSamples] = useState(2000)
  const [wsEvents, setWsEvents] = useState<ConjunctionEvent[] | null>(null)
  const [wsConnected, setWsConnected] = useState(false)
  const [highlightedId, setHighlightedId] = useState<string | null>(null)
  const [showModelCard, setShowModelCard] = useState(false)
  const [countdownNowMs, setCountdownNowMs] = useState(EPOCH_START_MS)

  // Real-time ticking TCA countdown relative to simulated epoch
  useEffect(() => {
    const startWall = Date.now()
    const timer = setInterval(() => {
      setCountdownNowMs(EPOCH_START_MS + (Date.now() - startWall))
    }, 1000)
    return () => clearInterval(timer)
  }, [])

  // REST fallback + parameter-driven conjunction query
  const conjQuery = useQuery({
    queryKey: ['conjunctions', windowHours, thresholdKm],
    queryFn: () => fetchConjunctions(windowHours, thresholdKm),
  })

  const modelCardQuery = useQuery({
    queryKey: ['conjunction-model-card'],
    queryFn: fetchConjunctionModelCard,
    staleTime: Infinity,
  })

  // Live WebSocket /ws/alerts stream
  useEffect(() => {
    const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    const wsBase = import.meta.env.VITE_WS_BASE_URL || `${wsProto}//${window.location.host}`
    const url = `${wsBase}/ws/alerts?window=${windowHours}&threshold=${thresholdKm}`
    let closed = false
    const socket = new WebSocket(url)

    socket.onopen = () => {
      if (!closed) setWsConnected(true)
    }
    socket.onmessage = (ev) => {
      if (closed) return
      try {
        const msg = JSON.parse(ev.data)
        if (msg.type === 'snapshot' && Array.isArray(msg.events)) {
          setWsEvents(msg.events)
        } else if (msg.type === 'pulse' && msg.highlighted_event_id) {
          setHighlightedId(msg.highlighted_event_id)
        }
      } catch {
        // Ignore malformed frame
      }
    }
    socket.onclose = () => {
      if (!closed) setWsConnected(false)
    }
    socket.onerror = () => {
      if (!closed) setWsConnected(false)
    }
    return () => {
      closed = true
      socket.close()
    }
  }, [windowHours, thresholdKm])

  const events = useMemo(() => {
    const list = wsEvents ?? conjQuery.data?.events ?? []
    return list
  }, [wsEvents, conjQuery.data])

  const activeEvent = useMemo(() => {
    if (focusedConjunction && events.some((e) => e.id === focusedConjunction.id)) {
      return focusedConjunction
    }
    return events[0] ?? null
  }, [focusedConjunction, events])

  useEffect(() => {
    if (activeEvent && focusedConjunction?.id !== activeEvent.id) {
      setFocusedConjunction(activeEvent)
    }
  }, [activeEvent, focusedConjunction, setFocusedConjunction])

  const mcMutation = useMutation({
    mutationFn: runMonteCarlo,
  })

  useEffect(() => {
    if (activeEvent) {
      mcMutation.mutate({ conjunction_id: activeEvent.id, samples: mcSamples })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeEvent?.id, mcSamples])

  const shapChartData = useMemo(() => {
    if (!activeEvent) return []
    return activeEvent.shap_explanation.map((item) => ({
      name: item.label,
      shap: item.shap_value,
      value: item.value,
      direction: item.direction,
    }))
  }, [activeEvent])

  const histChartData = useMemo(() => {
    if (!mcMutation.data) return []
    return mcMutation.data.histogram.map((b) => ({
      range: `${b.bin_start_km.toFixed(1)}`,
      count: b.count,
    }))
  }, [mcMutation.data])

  return (
    <AppShell objects={catalog?.objects ?? []} isBackendOnline={!conjQuery.isError}>
      <div className="grid h-full w-full grid-cols-1 overflow-hidden bg-black lg:grid-cols-12">
        {/* Left 3D Conjunction & Ellipsoid Viewport */}
        <div className="relative h-[380px] border-b border-white/10 lg:col-span-6 lg:h-full lg:border-b-0 lg:border-r">
          <AstraeusCanvas mode="control" buffer={buffer} interactive />

          {/* Floating Viewport Controls */}
          <div className="pointer-events-none absolute left-4 right-4 top-4 flex flex-wrap items-center justify-between gap-2">
            <div className="glass-panel pointer-events-auto flex items-center gap-2 rounded px-3 py-2 text-xs">
              <ShieldAlert className="h-4 w-4 text-red-400" />
              <span className="font-semibold text-ink-primary">3D Covariance Ellipsoids</span>
              <span
                className={`ml-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono-telemetry text-[10px] ${
                  wsConnected
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-amber-500/20 text-amber-300'
                }`}
              >
                <Radio className="h-3 w-3" />
                {wsConnected ? 'WS LIVE' : 'HTTP POLL'}
              </span>
            </div>

            {activeEvent && (
              <div className="pointer-events-auto flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const tcaMs = Date.parse(activeEvent.tca_utc)
                    if (!Number.isNaN(tcaMs)) {
                      setSimTimeMs(tcaMs - 180_000)
                      setSpeed(10)
                      setIsPlaying(true)
                    }
                    triggerConjunctionFlyTo(activeEvent)
                  }}
                  className="inline-flex items-center gap-1.5 rounded-sm bg-[#0b3d91] px-3 py-2 text-xs font-bold text-white transition hover:bg-[#105bd8]"
                >
                  <Play className="h-3.5 w-3.5" />
                  Play TCA (T-3m)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAvoidanceConjunctionId(activeEvent.id)
                    navigate('/avoid')
                  }}
                  title="Simulate Without vs. With ASTRAEUS 3D comparison for this event"
                  className="inline-flex items-center gap-1.5 rounded-sm border border-emerald-400/50 bg-emerald-500/20 px-3 py-2 text-xs font-bold text-emerald-200 transition hover:bg-emerald-500/30"
                >
                  <Columns2 className="h-3.5 w-3.5" />
                  Impact vs. Avoid
                </button>
                <button
                  type="button"
                  onClick={() => triggerConjunctionFlyTo(activeEvent)}
                  className="inline-flex items-center gap-1.5 rounded-sm bg-[#e4002b] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-[#c40025]"
                >
                  <Crosshair className="h-3.5 w-3.5" />
                  Focus on Globe
                </button>
              </div>
            )}
          </div>

          {/* Active Conjunction Telemetry HUD at bottom of 3D pane */}
          {activeEvent && (
            <div className="glass-panel pointer-events-auto absolute bottom-4 left-4 right-4 flex flex-wrap items-center justify-between gap-3 rounded px-4 py-3 text-xs">
              <div>
                <div className="font-semibold text-ink-primary">
                  {activeEvent.primary_name} <span className="text-red-400">×</span>{' '}
                  {activeEvent.secondary_name}
                </div>
                <div className="mt-0.5 font-mono-telemetry text-[11px] text-ink-muted">
                  Miss {activeEvent.miss_distance_km.toFixed(3)} km • Rel-V{' '}
                  {activeEvent.relative_velocity_kms.toFixed(2)} km/s • Alt{' '}
                  {activeEvent.altitude_km.toFixed(1)} km
                </div>
              </div>
              <div className="text-right">
                <div className="font-mono-telemetry text-sm font-bold text-red-300">
                  Pc = {activeEvent.collision_probability.toExponential(2)}
                </div>
                <div className="font-mono-telemetry text-[10px] text-white">
                  {formatCountdown(activeEvent.tca_utc, countdownNowMs)}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right Analytics & Live Alert Feed */}
        <div className="flex h-full flex-col gap-4 overflow-y-auto p-4 lg:col-span-6">
          {/* Header & Screening Filters */}
          <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded p-4">
            <div>
              <h1 className="text-base font-bold text-ink-primary">
                Conjunction Screening &amp; Risk ML
              </h1>
              <p className="text-xs text-ink-muted">
                KD-Tree SGP4 close-approach screening, Monte Carlo CI &amp; SHAP attributions
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1.5 text-xs text-ink-muted">
                Window
                <select
                  value={windowHours}
                  onChange={(e) => {
                    setWsEvents(null)
                    setWindowHours(Number(e.target.value))
                  }}
                  className="rounded-sm border border-white/10 bg-black px-2 py-1 font-mono-telemetry text-xs text-ink-primary"
                >
                  <option value={6}>6h</option>
                  <option value={12}>12h</option>
                  <option value={24}>24h</option>
                </select>
              </label>
              <label className="flex items-center gap-1.5 text-xs text-ink-muted">
                Threshold
                <select
                  value={thresholdKm}
                  onChange={(e) => {
                    setWsEvents(null)
                    setThresholdKm(Number(e.target.value))
                  }}
                  className="rounded-sm border border-white/10 bg-black px-2 py-1 font-mono-telemetry text-xs text-ink-primary"
                >
                  <option value={5}>5 km</option>
                  <option value={10}>10 km</option>
                  <option value={25}>25 km</option>
                </select>
              </label>
              <button
                type="button"
                onClick={() => setShowModelCard(!showModelCard)}
                className="inline-flex items-center gap-1.5 rounded-sm border border-white/25 bg-white/10 px-2.5 py-1 text-xs font-medium text-white hover:bg-[#0b3d91]"
              >
                <Brain className="h-3.5 w-3.5" />
                Model Card
              </button>
            </div>
          </div>

          {/* Model Card Metrics */}
          {showModelCard && modelCardQuery.data && (
            <div className="glass-elevated rounded border-white/20 p-4">
              <div className="flex items-center justify-between">
                <div className="text-xs font-semibold text-white">
                  {modelCardQuery.data.model_name}
                </div>
                <span className="font-mono-telemetry text-[10px] text-ink-muted">
                  {modelCardQuery.data.training_samples.toLocaleString()} train /{' '}
                  {modelCardQuery.data.test_samples.toLocaleString()} test
                </span>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
                <KpiTile label="ROC-AUC" value={modelCardQuery.data.roc_auc.toFixed(3)} />
                <KpiTile label="Precision" value={modelCardQuery.data.precision.toFixed(3)} />
                <KpiTile label="Recall" value={modelCardQuery.data.recall.toFixed(3)} />
                <KpiTile label="F1 Score" value={modelCardQuery.data.f1_score.toFixed(3)} />
                <KpiTile label="Brier" value={modelCardQuery.data.brier_score.toFixed(4)} />
              </div>
            </div>
          )}

          {/* Live Alert Feed */}
          <div className="glass-panel rounded p-4">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-primary">
                <Activity className="h-4 w-4 text-[#e4002b]" />
                Live Conjunction Alert Feed ({events.length})
              </div>
              {conjQuery.isFetching && (
                <span className="font-mono-telemetry text-[10px] text-white">Screening...</span>
              )}
            </div>

            {events.length === 0 ? (
              <div className="rounded-sm border border-white/10 bg-black/50 p-4 text-center text-xs text-ink-muted">
                No close approaches under {thresholdKm} km in the {windowHours}h window. Try
                widening threshold or window.
              </div>
            ) : (
              <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                {events.map((ev) => {
                  const isSelected = activeEvent?.id === ev.id
                  const isPulse = highlightedId === ev.id
                  return (
                    <div
                      key={ev.id}
                      onClick={() => triggerConjunctionFlyTo(ev)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') triggerConjunctionFlyTo(ev)
                      }}
                      className={`flex cursor-pointer flex-wrap items-center justify-between gap-2 rounded border p-3 transition ${
                        isSelected
                          ? 'neon-border-active bg-white/10'
                          : isPulse
                            ? 'border-amber-400/40 bg-amber-500/10'
                            : 'border-white/10 bg-black/60 hover:border-white/25'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded-full border px-2 py-0.5 font-mono-telemetry text-[9px] font-semibold uppercase ${
                              SEVERITY_STYLES[ev.severity] ?? SEVERITY_STYLES.low
                            }`}
                          >
                            {ev.severity}
                          </span>
                          <span className="truncate text-xs font-semibold text-ink-primary">
                            {ev.primary_name} × {ev.secondary_name}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-3 font-mono-telemetry text-[10px] text-ink-muted">
                          <span>Miss: {ev.miss_distance_km.toFixed(2)} km</span>
                          <span>Pc: {ev.collision_probability.toExponential(2)}</span>
                          <span className="text-white">
                            {formatCountdown(ev.tca_utc, countdownNowMs)}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          triggerConjunctionFlyTo(ev)
                        }}
                        className="inline-flex items-center gap-1 rounded-sm border border-white/25 bg-white/10 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#0b3d91]"
                      >
                        <Crosshair className="h-3 w-3" />
                        Focus
                      </button>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {/* Monte Carlo Uncertainty & Histogram */}
          <div className="glass-panel rounded p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-primary">
                <Dice5 className="h-4 w-4 text-[#1c64f2]" />
                Monte Carlo Collision Distribution
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={mcSamples}
                  onChange={(e) => setMcSamples(Number(e.target.value))}
                  aria-label="Monte Carlo sample count"
                  className="rounded-sm border border-white/10 bg-black px-2 py-1 font-mono-telemetry text-[11px] text-ink-primary"
                >
                  <option value={1000}>1,000 samples</option>
                  <option value={2000}>2,000 samples</option>
                  <option value={5000}>5,000 samples</option>
                </select>
                {activeEvent && (
                  <button
                    type="button"
                    onClick={() =>
                      mcMutation.mutate({ conjunction_id: activeEvent.id, samples: mcSamples })
                    }
                    className="rounded-sm border border-white/25 bg-[#0b3d91]/60 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#1c64f2]"
                  >
                    Resample
                  </button>
                )}
              </div>
            </div>

            {mcMutation.data ? (
              <div className="space-y-3">
                <div className="rounded-sm border border-white/20 bg-[#0b3d91]/30 px-3 py-2 font-mono-telemetry text-xs text-white">
                  {mcMutation.data.confidence_statement}
                </div>

                <div className="grid grid-cols-4 gap-2">
                  <KpiTile label="P5 Miss" value={`${mcMutation.data.p5_miss_km.toFixed(2)} km`} />
                  <KpiTile
                    label="Median P50"
                    value={`${mcMutation.data.p50_miss_km.toFixed(2)} km`}
                  />
                  <KpiTile
                    label="P95 Miss"
                    value={`${mcMutation.data.p95_miss_km.toFixed(2)} km`}
                  />
                  <KpiTile
                    label="Mean Miss"
                    value={`${mcMutation.data.mean_miss_km.toFixed(2)} km`}
                  />
                </div>

                <div className="h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={histChartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                      <XAxis
                        dataKey="range"
                        tick={{ fill: '#8b97b3', fontSize: 10 }}
                        label={{
                          value: 'Perturbed Miss Distance (km)',
                          position: 'insideBottom',
                          offset: -2,
                          fill: '#8b97b3',
                          fontSize: 10,
                        }}
                      />
                      <YAxis tick={{ fill: '#8b97b3', fontSize: 10 }} width={36} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0b0d12',
                          border: '1px solid rgba(255,255,255,0.12)',
                          borderRadius: '8px',
                          fontSize: '11px',
                        }}
                      />
                      <Bar dataKey="count" fill="#1c64f2" radius={[2, 2, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            ) : (
              <div className="py-6 text-center text-xs text-ink-muted">
                Running Monte Carlo state perturbation sampling...
              </div>
            )}
          </div>

          {/* SHAP Feature Attribution ("Why is this risky?") */}
          <div className="glass-panel rounded p-4">
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-primary">
                <BarChart3 className="h-4 w-4 text-amber-400" />
                SHAP Explainability — Why is this risky?
              </div>
              <span className="flex items-center gap-2 text-[10px] text-ink-muted">
                <AlertTriangle className="h-3 w-3 text-red-400" /> +Log-Odds Risk
              </span>
            </div>

            {shapChartData.length > 0 ? (
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={shapChartData} layout="vertical" margin={{ left: 20, right: 16 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                    <XAxis type="number" tick={{ fill: '#8b97b3', fontSize: 10 }} />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={145}
                      tick={{ fill: '#e6edf7', fontSize: 10 }}
                    />
                    <ReferenceLine x={0} stroke="rgba(255,255,255,0.25)" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0b0d12',
                        border: '1px solid rgba(255,255,255,0.12)',
                        borderRadius: '8px',
                        fontSize: '11px',
                      }}
                    />
                    <Bar dataKey="shap" radius={[0, 2, 2, 0]}>
                      {shapChartData.map((entry, idx) => (
                        <Cell key={`shap-${idx}`} fill={entry.shap >= 0 ? '#e4002b' : '#1c64f2'} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="py-6 text-center text-xs text-ink-muted">
                Select a conjunction event to inspect SHAP feature contributions.
              </div>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  )
}

function KpiTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-sm border border-white/10 bg-black/70 px-2.5 py-2">
      <div className="text-[10px] uppercase tracking-wider text-ink-muted">{label}</div>
      <div className="mt-0.5 font-mono-telemetry text-xs font-semibold text-ink-primary">
        {value}
      </div>
    </div>
  )
}
