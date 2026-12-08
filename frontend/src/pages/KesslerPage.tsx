import { useEffect, useMemo, useRef, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import {
  Activity,
  AlertOctagon,
  Flame,
  GitCompare,
  Play,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { simulateCascade } from '../api/client'
import type { CascadeRequest } from '../api/types'
import { AppShell } from '../components/AppShell'
import { RecordClipButton } from '../components/RecordClipButton'
import { useOrbitalData } from '../hooks/useOrbitalPropagation'
import { useAppStore } from '../store/useAppStore'
import { AstraeusCanvas } from '../three/AstraeusCanvas'

const DEFAULT_CASCADE: CascadeRequest = {
  altitude_km: 800,
  object_mass_kg: 1200,
  initial_fragments: 1500,
  mitigation_adr: false,
  duration_minutes: 180,
}

export function KesslerPage() {
  const { catalog, buffer } = useOrbitalData()
  const setKesslerVisual = useAppStore((s) => s.setKesslerVisual)
  const kesslerPreset = useAppStore((s) => s.kesslerPreset)
  const setKesslerPreset = useAppStore((s) => s.setKesslerPreset)

  const [form, setForm] = useState<CascadeRequest>(DEFAULT_CASCADE)
  const [simSpeed, setSimSpeed] = useState<1 | 5 | 20>(5)
  const canvasPaneRef = useRef<HTMLDivElement>(null)
  const [showBeforeAfter, setShowBeforeAfter] = useState(true)
  const [nonce, setNonce] = useState(0)

  const cascadeMutation = useMutation({
    mutationFn: simulateCascade,
    onSuccess: (data) => {
      setNonce((n) => n + 1)
      setKesslerVisual({
        epicenterEci: data.epicenter_eci_km,
        fragments: data.fragments,
        triggerNonce: Date.now(),
        speed: simSpeed,
      })
    },
  })

  useEffect(() => {
    return () => setKesslerVisual(null)
  }, [setKesslerVisual])

  // Handle Copilot auto-trigger preset
  useEffect(() => {
    if (kesslerPreset) {
      const nextForm: CascadeRequest = {
        ...form,
        altitude_km: kesslerPreset.altitude_km,
        initial_fragments: kesslerPreset.initial_fragments,
      }
      setForm(nextForm)
      if (kesslerPreset.auto_trigger) {
        cascadeMutation.mutate(nextForm)
      }
      setKesslerPreset(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kesslerPreset])

  // Sync speed changes live to 3D overlay
  useEffect(() => {
    const cur = useAppStore.getState().kesslerVisual
    if (cur) {
      setKesslerVisual({ ...cur, speed: simSpeed })
    }
  }, [simSpeed, setKesslerVisual])

  const data = cascadeMutation.data

  const timelineChartData = useMemo(() => {
    if (!data) return []
    return data.timeline.map((pt, i) => ({
      t_min: `T+${pt.t_min}m`,
      active: pt.total_debris,
      unmitigated: data.baseline_timeline[i]?.total_debris ?? pt.total_debris,
      kessler: pt.kessler_index,
    }))
  }, [data])

  const handleReset = () => {
    cascadeMutation.reset()
    setKesslerVisual(null)
    setForm(DEFAULT_CASCADE)
  }

  return (
    <AppShell objects={catalog?.objects ?? []} isBackendOnline={!cascadeMutation.isError}>
      <div className="grid h-full w-full grid-cols-1 overflow-hidden bg-black lg:grid-cols-12">
        {/* Left 3D Breakup Viewport */}
        <div
          ref={canvasPaneRef}
          className="relative h-[380px] border-b border-white/10 lg:col-span-6 lg:h-full lg:border-b-0 lg:border-r"
        >
          <AstraeusCanvas mode="control" buffer={buffer} interactive />

          <div className="pointer-events-none absolute left-4 right-4 top-4 flex flex-wrap items-center justify-between gap-2">
            <div className="glass-panel pointer-events-auto flex items-center gap-2 rounded px-3.5 py-2 text-xs">
              <Flame className="h-4 w-4 text-red-400" />
              <span className="font-semibold text-ink-primary">Kessler Cascade 3D Sandbox</span>
              {data && (
                <span className="rounded-full bg-red-500/20 px-2 py-0.5 font-mono-telemetry text-[10px] text-red-300">
                  {data.altitude_km} km Shell
                </span>
              )}
            </div>

            <div className="pointer-events-auto flex flex-wrap items-center gap-2">
              <RecordClipButton targetRef={canvasPaneRef} clipName="astraeus-kessler" />
              <div className="glass-panel flex items-center gap-1 rounded p-1">
                {([1, 5, 20] as const).map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => setSimSpeed(sp)}
                    className={`rounded-sm px-2 py-1 font-mono-telemetry text-[11px] transition ${
                      simSpeed === sp
                        ? 'bg-red-500/25 text-red-200'
                        : 'text-ink-muted hover:text-ink-primary'
                    }`}
                  >
                    {sp}x
                  </button>
                ))}
              </div>
            </div>
          </div>

          {data && (
            <div className="glass-panel pointer-events-auto absolute bottom-4 left-4 right-4 grid grid-cols-3 gap-2 rounded p-3 text-center">
              <div>
                <div className="text-[10px] uppercase text-ink-muted">Peak Fragments</div>
                <div className="font-mono-telemetry text-sm font-bold text-red-300">
                  {data.peak_debris_count.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-ink-muted">Secondary Collisions</div>
                <div className="font-mono-telemetry text-sm font-bold text-amber-300">
                  {data.total_secondary_collisions}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-ink-muted">Satellites Threatened</div>
                <div className="font-mono-telemetry text-sm font-bold text-white">
                  {data.satellites_threatened}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right Controls & Analytics */}
        <div className="flex h-full flex-col gap-4 overflow-y-auto p-4 lg:col-span-6">
          {/* Parameters & Trigger */}
          <div className="glass-panel space-y-4 rounded p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h1 className="text-base font-bold text-ink-primary">
                  Kessler Syndrome Cascade Simulator
                </h1>
                <p className="text-xs text-ink-muted">
                  NASA Standard Breakup scaling with shell density secondary collision feedback
                </p>
              </div>
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1 rounded-sm border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-ink-muted hover:text-ink-primary"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="space-y-1">
                <div className="flex justify-between text-[11px] text-ink-muted">
                  <span>Breakup Altitude</span>
                  <span className="font-mono-telemetry text-white">{form.altitude_km} km</span>
                </div>
                <input
                  type="range"
                  min={400}
                  max={1500}
                  step={25}
                  value={form.altitude_km}
                  onChange={(e) => setForm({ ...form, altitude_km: Number(e.target.value) })}
                  className="w-full accent-[#e4002b]"
                />
              </label>

              <label className="space-y-1">
                <div className="flex justify-between text-[11px] text-ink-muted">
                  <span>Parent Mass</span>
                  <span className="font-mono-telemetry text-white">{form.object_mass_kg} kg</span>
                </div>
                <input
                  type="range"
                  min={100}
                  max={8000}
                  step={100}
                  value={form.object_mass_kg}
                  onChange={(e) => setForm({ ...form, object_mass_kg: Number(e.target.value) })}
                  className="w-full accent-[#e4002b]"
                />
              </label>

              <label className="space-y-1">
                <div className="flex justify-between text-[11px] text-ink-muted">
                  <span>Initial Fragments</span>
                  <span className="font-mono-telemetry text-white">{form.initial_fragments}</span>
                </div>
                <input
                  type="range"
                  min={100}
                  max={5000}
                  step={100}
                  value={form.initial_fragments}
                  onChange={(e) => setForm({ ...form, initial_fragments: Number(e.target.value) })}
                  className="w-full accent-[#e4002b]"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    const nextAdr = !form.mitigation_adr
                    const nextForm = { ...form, mitigation_adr: nextAdr }
                    setForm(nextForm)
                    if (data) cascadeMutation.mutate(nextForm)
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-sm border px-3 py-1.5 text-xs font-medium transition ${
                    form.mitigation_adr
                      ? 'neon-border-active bg-emerald-500/20 text-emerald-200'
                      : 'border-white/10 bg-white/5 text-ink-muted hover:text-ink-primary'
                  }`}
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  ADR Mitigation: {form.mitigation_adr ? 'ON' : 'OFF'}
                </button>

                <button
                  type="button"
                  onClick={() => setShowBeforeAfter(!showBeforeAfter)}
                  className={`inline-flex items-center gap-1.5 rounded-sm border px-3 py-1.5 text-xs font-medium transition ${
                    showBeforeAfter
                      ? 'border-white/25 bg-white/10 text-white'
                      : 'border-white/10 bg-white/5 text-ink-muted'
                  }`}
                >
                  <GitCompare className="h-3.5 w-3.5" />
                  Before / After
                </button>
              </div>

              <button
                type="button"
                onClick={() => cascadeMutation.mutate(form)}
                disabled={cascadeMutation.isPending}
                className="inline-flex items-center gap-2 rounded-sm bg-[#e4002b] px-5 py-2 text-xs font-bold text-white transition hover:bg-[#c40025] disabled:opacity-50"
              >
                <Play className="h-4 w-4" />
                {cascadeMutation.isPending
                  ? 'Simulating...'
                  : nonce > 0
                    ? 'Re-Trigger Breakup'
                    : 'Trigger Event'}
              </button>
            </div>
          </div>

          {!data ? (
            <div className="glass-panel flex flex-1 flex-col items-center justify-center rounded p-8 text-center">
              <AlertOctagon className="h-10 w-10 text-red-400/80" />
              <div className="mt-3 text-sm font-semibold text-ink-primary">
                Ready to Trigger Breakup Simulation
              </div>
              <p className="mt-1 max-w-sm text-xs text-ink-muted">
                Choose an altitude shell (750–850 km carries the highest catalog congestion) and
                click &ldquo;Trigger Event&rdquo; to observe shockwave expansion and secondary
                collisions.
              </p>
            </div>
          ) : (
            <>
              {/* Debris Count Over Time */}
              <div className="glass-panel rounded p-4">
                <div className="mb-2 flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-primary">
                    <Activity className="h-4 w-4 text-red-400" />
                    Debris Population Cascade Curve
                  </div>
                  <span className="font-mono-telemetry text-[10px] text-ink-muted">
                    {form.mitigation_adr ? 'Active ADR vs Unmitigated' : 'Unmitigated Growth'}
                  </span>
                </div>
                <div className="h-48 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={timelineChartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                      <XAxis dataKey="t_min" tick={{ fill: '#8b97b3', fontSize: 10 }} />
                      <YAxis tick={{ fill: '#8b97b3', fontSize: 10 }} width={46} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0b0d12',
                          border: '1px solid rgba(255,255,255,0.12)',
                          borderRadius: '8px',
                          fontSize: '11px',
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                      {showBeforeAfter && form.mitigation_adr && (
                        <Line
                          type="monotone"
                          dataKey="unmitigated"
                          name="Without ADR"
                          stroke="#e4002b"
                          strokeDasharray="4 4"
                          dot={false}
                        />
                      )}
                      <Line
                        type="monotone"
                        dataKey="active"
                        name={form.mitigation_adr ? 'With ADR Mitigation' : 'Total Fragments'}
                        stroke={form.mitigation_adr ? '#34d399' : '#fdb81e'}
                        strokeWidth={2.4}
                        dot={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Kessler Risk Index per Altitude Shell */}
              <div className="glass-panel rounded p-4">
                <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-primary">
                  Kessler Risk Index by Altitude Shell
                </div>
                <div className="h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.shell_risks}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                      <XAxis dataKey="shell_label" tick={{ fill: '#8b97b3', fontSize: 10 }} />
                      <YAxis
                        domain={[0, 100]}
                        tick={{ fill: '#8b97b3', fontSize: 10 }}
                        width={34}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0b0d12',
                          border: '1px solid rgba(255,255,255,0.12)',
                          borderRadius: '8px',
                          fontSize: '11px',
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                      {showBeforeAfter && (
                        <Bar
                          dataKey="before_index"
                          name="Before Event"
                          fill="#1c64f2"
                          radius={[3, 3, 0, 0]}
                        />
                      )}
                      <Bar
                        dataKey={form.mitigation_adr ? 'mitigated_index' : 'after_index'}
                        name={form.mitigation_adr ? 'After (ADR)' : 'After Breakup'}
                        fill={form.mitigation_adr ? '#34d399' : '#e4002b'}
                        radius={[3, 3, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Annotated Cascade Timeline */}
              <div className="glass-panel rounded p-4">
                <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-primary">
                  Cascade Event Timeline
                </div>
                <div className="space-y-2">
                  {data.annotations.map((ann, idx) => (
                    <div
                      key={idx}
                      className="flex items-center gap-3 rounded-sm border border-white/10 bg-black/60 px-3 py-2 text-xs"
                    >
                      <span className="rounded bg-red-500/20 px-2 py-0.5 font-mono-telemetry text-[10px] font-semibold text-red-200">
                        T+{ann.t_min.toFixed(0)}m
                      </span>
                      <span className="text-ink-primary">{ann.title}</span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </AppShell>
  )
}
