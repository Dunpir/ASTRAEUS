import { useEffect, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Globe2, Network, Orbit } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { designConstellation } from '../api/client'
import type { ConstellationRequest } from '../api/types'
import { AppShell } from '../components/AppShell'
import { useOrbitalData } from '../hooks/useOrbitalPropagation'
import { useAppStore } from '../store/useAppStore'
import { AstraeusCanvas } from '../three/AstraeusCanvas'

const DEFAULT_CONST: ConstellationRequest = {
  pattern_type: 'delta',
  total_sats: 24,
  planes: 4,
  phasing_f: 1,
  altitude_km: 620,
  inclination_deg: 55,
}

export function ConstellationPage() {
  const { catalog, buffer } = useOrbitalData()
  const setConstellationPreview = useAppStore((s) => s.setConstellationPreview)
  const [form, setForm] = useState<ConstellationRequest>(DEFAULT_CONST)

  const mutation = useMutation({
    mutationFn: designConstellation,
    onSuccess: (data) => setConstellationPreview(data),
  })

  useEffect(() => {
    mutation.mutate(DEFAULT_CONST)
    return () => setConstellationPreview(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const updateAndRun = (next: ConstellationRequest) => {
    setForm(next)
    mutation.mutate(next)
  }

  const data = mutation.data

  return (
    <AppShell objects={catalog?.objects ?? []} isBackendOnline={!mutation.isError}>
      <div className="grid h-full w-full grid-cols-1 overflow-hidden bg-black lg:grid-cols-12">
        {/* Left 3D Constellation Preview */}
        <div className="relative h-[380px] border-b border-white/10 lg:col-span-6 lg:h-full lg:border-b-0 lg:border-r">
          <AstraeusCanvas mode="control" buffer={buffer} interactive />

          <div className="glass-panel pointer-events-none absolute left-4 top-4 flex items-center gap-2 rounded px-3.5 py-2 text-xs">
            <Network className="h-4 w-4 text-[#e4002b]" />
            <span className="font-semibold text-ink-primary">
              Walker {form.pattern_type === 'delta' ? 'Delta' : 'Star'} ({form.total_sats}/
              {form.planes}/{form.phasing_f})
            </span>
          </div>
        </div>

        {/* Right Controls & Coverage Metrics */}
        <div className="flex h-full flex-col gap-4 overflow-y-auto p-4 lg:col-span-6">
          <div className="glass-panel space-y-4 rounded p-4">
            <div>
              <h1 className="flex items-center gap-2 text-base font-bold text-ink-primary">
                <Orbit className="h-5 w-5 text-[#1c64f2]" />
                Walker Constellation Designer
              </h1>
              <p className="text-xs text-ink-muted">
                Configure orbital planes, inter-satellite links, global coverage, and debris
                exposure
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <label className="space-y-1 text-xs">
                <span className="text-[11px] text-ink-muted">Pattern</span>
                <select
                  value={form.pattern_type}
                  onChange={(e) =>
                    updateAndRun({
                      ...form,
                      pattern_type: e.target.value as 'delta' | 'star',
                    })
                  }
                  className="w-full rounded-sm border border-white/10 bg-black px-2.5 py-1.5 text-ink-primary"
                >
                  <option value="delta">Walker Delta (360°)</option>
                  <option value="star">Walker Star (180°)</option>
                </select>
              </label>

              <SliderField
                label="Total Satellites"
                value={form.total_sats}
                min={6}
                max={72}
                step={2}
                onChange={(v) => updateAndRun({ ...form, total_sats: v })}
              />
              <SliderField
                label="Orbital Planes"
                value={form.planes}
                min={1}
                max={12}
                step={1}
                onChange={(v) => updateAndRun({ ...form, planes: v })}
              />
              <SliderField
                label="Phasing Factor F"
                value={form.phasing_f}
                min={0}
                max={Math.max(0, form.planes - 1)}
                step={1}
                onChange={(v) => updateAndRun({ ...form, phasing_f: v })}
              />
              <SliderField
                label="Altitude (km)"
                value={form.altitude_km}
                min={400}
                max={1800}
                step={20}
                onChange={(v) => updateAndRun({ ...form, altitude_km: v })}
              />
              <SliderField
                label="Inclination (°)"
                value={form.inclination_deg}
                min={15}
                max={100}
                step={1}
                onChange={(v) => updateAndRun({ ...form, inclination_deg: v })}
              />
            </div>
          </div>

          {data && (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <StatBox
                  label="Global Coverage"
                  value={`${data.global_coverage_pct}%`}
                  accent="text-emerald-300"
                />
                <StatBox
                  label="Avg Revisit"
                  value={`${data.avg_revisit_min} min`}
                  accent="text-white"
                />
                <StatBox
                  label="Max Gap"
                  value={`${data.max_gap_min} min`}
                  accent="text-amber-300"
                />
                <StatBox
                  label="Debris Exposure"
                  value={`${data.debris_exposure_score} / 100`}
                  accent="text-red-300"
                />
              </div>

              <div className="glass-panel rounded p-4">
                <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-primary">
                  <Globe2 className="h-4 w-4 text-[#e4002b]" />
                  Coverage Heatmap by Latitude Band (%)
                </div>
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.coverage_by_lat}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                      <XAxis dataKey="lat_label" tick={{ fill: '#8b97b3', fontSize: 10 }} />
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
                      <Bar
                        dataKey="coverage_pct"
                        name="Coverage %"
                        fill="#1c64f2"
                        radius={[2, 2, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </AppShell>
  )
}

function SliderField({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  onChange: (val: number) => void
}) {
  return (
    <label className="space-y-1">
      <div className="flex justify-between text-[11px] text-ink-muted">
        <span>{label}</span>
        <span className="font-mono-telemetry text-white">{value}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-[#e4002b]"
      />
    </label>
  )
}

function StatBox({ label, value, accent }: { label: string; value: string; accent: string }) {
  return (
    <div className="glass-panel rounded px-3 py-2.5">
      <div className="text-[10px] uppercase tracking-wider text-ink-muted">{label}</div>
      <div className={`mt-0.5 font-mono-telemetry text-sm font-bold ${accent}`}>{value}</div>
    </div>
  )
}
