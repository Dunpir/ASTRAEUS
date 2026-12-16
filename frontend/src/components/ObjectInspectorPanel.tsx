import { useMemo, useState } from 'react'
import { Crosshair, Eye, Orbit, Radio, ShieldAlert, X } from 'lucide-react'
import type { CatalogObject } from '../api/types'
import { useAppStore } from '../store/useAppStore'

const RISK_BADGE: Record<string, string> = {
  low: 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300',
  moderate: 'border-amber-400/40 bg-amber-500/15 text-amber-300',
  high: 'border-orange-400/40 bg-orange-500/15 text-orange-300',
  critical: 'border-red-400/40 bg-red-500/15 text-red-300',
}

interface ObjectInspectorPanelProps {
  objects: CatalogObject[]
}

export function ObjectInspectorPanel({ objects }: ObjectInspectorPanelProps) {
  const rightPanelOpen = useAppStore((s) => s.rightPanelOpen)
  const setRightPanelOpen = useAppStore((s) => s.setRightPanelOpen)
  const selectedObjectId = useAppStore((s) => s.selectedObjectId)
  const trackingObjectId = useAppStore((s) => s.trackingObjectId)
  const setTrackingObjectId = useAppStore((s) => s.setTrackingObjectId)
  const selectAndTrackObject = useAppStore((s) => s.selectAndTrackObject)
  const selectedTelemetry = useAppStore((s) => s.selectedTelemetry)
  const units = useAppStore((s) => s.units)
  const distFactor = units === 'mi' ? 0.621371 : 1

  const [tab, setTab] = useState<'flagship' | 'satellites' | 'debris'>('flagship')
  const [showTle, setShowTle] = useState(false)

  const selectedObj = useMemo(
    () => objects.find((o) => o.id === selectedObjectId) ?? null,
    [objects, selectedObjectId]
  )

  const listObjects = useMemo(() => {
    if (tab === 'flagship') {
      const priority = [
        'ISS (ZARYA)',
        'CSS (TIANHE)',
        'HST (HUBBLE)',
        'NOAA 20',
        'TERRA',
        'GOES 16',
      ]
      return objects
        .filter(
          (o) =>
            o.category === 'satellite' && priority.some((p) => o.name.toUpperCase().includes(p))
        )
        .slice(0, 20)
    }
    if (tab === 'satellites') {
      return objects.filter((o) => o.category === 'satellite').slice(0, 60)
    }
    return objects
      .filter((o) => o.category === 'debris')
      .sort((a, b) => b.risk_score - a.risk_score)
      .slice(0, 60)
  }, [objects, tab])

  if (!rightPanelOpen) return null

  const isTracking = selectedObj && trackingObjectId === selectedObj.id

  return (
    <aside className="glass-panel pointer-events-auto flex h-full w-80 shrink-0 flex-col overflow-hidden rounded xl:w-96">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-primary">
          <Radio className="h-4 w-4 text-[#e4002b]" />
          Object Inspector
        </div>
        <button
          type="button"
          onClick={() => setRightPanelOpen(false)}
          aria-label="Close Inspector"
          className="rounded-sm p-1 text-ink-muted hover:bg-white/5 hover:text-ink-primary"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Selected Object Card */}
      <div className="border-b border-white/10 p-4">
        {selectedObj ? (
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-sm font-semibold text-ink-primary">{selectedObj.name}</div>
                <div className="mt-0.5 font-mono-telemetry text-[11px] text-ink-muted">
                  NORAD #{selectedObj.norad_id} • {selectedObj.object_type} •{' '}
                  {selectedObj.orbit_regime}
                </div>
              </div>
              <span
                className={`rounded-full border px-2 py-0.5 font-mono-telemetry text-[10px] font-semibold uppercase ${
                  RISK_BADGE[selectedObj.risk_level] ?? RISK_BADGE.low
                }`}
              >
                {selectedObj.risk_level}
              </span>
            </div>

            {/* Risk Score Bar */}
            <div>
              <div className="mb-1 flex items-center justify-between text-[11px]">
                <span className="flex items-center gap-1 text-ink-muted">
                  <ShieldAlert className="h-3.5 w-3.5 text-amber-400" />
                  Shell Congestion Risk
                </span>
                <span className="font-mono-telemetry font-semibold text-ink-primary">
                  {selectedObj.risk_score.toFixed(1)} / 100
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-amber-400 to-red-500 transition-all"
                  style={{ width: `${Math.min(100, selectedObj.risk_score)}%` }}
                />
              </div>
            </div>

            {/* Telemetry Readouts */}
            <div className="grid grid-cols-2 gap-2">
              <MetricBox
                label="Altitude"
                value={`${((selectedTelemetry?.altKm ?? selectedObj.altitude_km) * distFactor).toFixed(1)} ${units}`}
              />
              <MetricBox
                label="Velocity"
                value={`${(selectedObj.velocity_kms * distFactor).toFixed(2)} ${units}/s`}
              />
              <MetricBox label="Inclination" value={`${selectedObj.inclination_deg.toFixed(2)}°`} />
              <MetricBox label="Period" value={`${selectedObj.period_min.toFixed(1)} min`} />
              <MetricBox
                label="Latitude"
                value={
                  selectedTelemetry ? `${selectedTelemetry.latDeg.toFixed(2)}°` : 'Propagating...'
                }
              />
              <MetricBox
                label="Longitude"
                value={
                  selectedTelemetry ? `${selectedTelemetry.lonDeg.toFixed(2)}°` : 'Propagating...'
                }
              />
            </div>

            {/* Actions */}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setTrackingObjectId(isTracking ? null : selectedObj.id)}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-sm border py-2 text-xs font-semibold transition ${
                  isTracking
                    ? 'border-[#e4002b] bg-[#e4002b] text-white'
                    : 'border-white/20 bg-black text-white hover:border-white'
                }`}
              >
                <Crosshair className="h-3.5 w-3.5" />
                {isTracking ? 'Tracking Active' : 'Track Object'}
              </button>
              <button
                type="button"
                onClick={() => setShowTle(!showTle)}
                className="flex items-center gap-1 rounded-sm border border-white/20 bg-black px-3 py-2 text-xs text-[#9aa0a6] hover:text-white"
              >
                <Orbit className="h-3.5 w-3.5" />
                TLE
              </button>
            </div>

            {showTle && (
              <pre className="overflow-x-auto rounded-sm border border-white/10 bg-black/85 p-2 font-mono-telemetry text-[9px] leading-relaxed text-white/90">
                {selectedObj.tle_line1}
                {'\n'}
                {selectedObj.tle_line2}
              </pre>
            )}
          </div>
        ) : (
          <div className="py-4 text-center text-xs text-ink-muted">
            Click any satellite or debris point on the globe to inspect live orbital parameters.
          </div>
        )}
      </div>

      {/* Catalog Quick Browser */}
      <div className="flex flex-1 flex-col overflow-hidden">
        <div className="flex gap-1 border-b border-white/10 px-3 py-2">
          {(
            [
              ['flagship', 'Flagship'],
              ['satellites', 'Satellites'],
              ['debris', 'High-Risk Debris'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`flex-1 rounded-sm py-1.5 text-[11px] font-semibold transition ${
                tab === key
                  ? 'bg-[#0b3d91] text-white'
                  : 'text-[#9aa0a6] hover:bg-white/5 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex-1 space-y-1 overflow-y-auto p-2">
          {listObjects.map((obj) => {
            const selected = obj.id === selectedObjectId
            return (
              <button
                key={obj.id}
                type="button"
                onClick={() => selectAndTrackObject(obj.id)}
                className={`flex w-full items-center justify-between rounded-sm border px-2.5 py-2 text-left transition ${
                  selected
                    ? 'neon-border-active bg-white/10'
                    : 'border-transparent hover:border-white/10 hover:bg-white/[0.04]'
                }`}
              >
                <div className="min-w-0 pr-2">
                  <div className="truncate text-xs font-medium text-ink-primary">{obj.name}</div>
                  <div className="font-mono-telemetry text-[10px] text-ink-muted">
                    #{obj.norad_id} • {obj.altitude_km.toFixed(0)} km •{' '}
                    {obj.inclination_deg.toFixed(1)}°
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      obj.risk_level === 'critical'
                        ? 'bg-red-500'
                        : obj.risk_level === 'high'
                          ? 'bg-orange-400'
                          : obj.risk_level === 'moderate'
                            ? 'bg-amber-400'
                            : 'bg-emerald-400'
                    }`}
                  />
                  <Eye className="h-3.5 w-3.5 text-ink-muted" />
                </div>
              </button>
            )
          })}
        </div>
      </div>
    </aside>
  )
}

function MetricBox({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-sm border border-white/[0.07] bg-black/60 px-2.5 py-1.5">
      <div className="text-[10px] uppercase tracking-wider text-ink-muted">{label}</div>
      <div className="mt-0.5 font-mono-telemetry text-xs font-medium text-ink-primary">{value}</div>
    </div>
  )
}
