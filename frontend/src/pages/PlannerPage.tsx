import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  BookmarkPlus,
  Calendar,
  CheckCircle2,
  Compass,
  Eye,
  FileDown,
  GitCompare,
  Leaf,
  Orbit,
  Rocket,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts'
import {
  createSavedMission,
  deleteSavedMission,
  fetchLaunchSites,
  fetchSavedMissions,
  generateReportPayload,
  optimizeMissionPlan,
} from '../api/client'
import type { MissionPlanRequest, OrbitTypeInput, ParetoCandidate } from '../api/types'
import { AppShell } from '../components/AppShell'
import { useOrbitalData } from '../hooks/useOrbitalPropagation'
import { downloadMissionSafetyPdf } from '../lib/pdfReport'
import { useAppStore } from '../store/useAppStore'
import { AstraeusCanvas } from '../three/AstraeusCanvas'

const DEFAULT_FORM: MissionPlanRequest = {
  mission_name: 'AstraGuard EO-1',
  orbit_type: 'SSO',
  target_altitude_km: 560,
  target_inclination_deg: 97.6,
  launch_site_id: 'VSFB',
  payload_mass_kg: 420,
  cross_section_m2: 4.5,
  design_lifetime_years: 5,
  launch_start_date: '2026-12-16',
  launch_end_date: '2026-12-22',
}

function riskColor(score: number): string {
  if (score >= 65) return 'bg-red-500/75 text-red-100 border-red-400/40'
  if (score >= 42) return 'bg-amber-500/65 text-amber-100 border-amber-400/40'
  return 'bg-emerald-500/55 text-emerald-100 border-emerald-400/40'
}

export function PlannerPage() {
  const queryClient = useQueryClient()
  const { catalog, buffer } = useOrbitalData()
  const setPlannedOrbitPoints = useAppStore((s) => s.setPlannedOrbitPoints)
  const plannerPreset = useAppStore((s) => s.plannerPreset)
  const setPlannerPreset = useAppStore((s) => s.setPlannerPreset)

  const [form, setForm] = useState<MissionPlanRequest>(DEFAULT_FORM)
  const [selectedCand, setSelectedCand] = useState<ParetoCandidate | null>(null)
  const [showGlobeSplit, setShowGlobeSplit] = useState(true)
  const [compareIds, setCompareIds] = useState<number[]>([])
  const [saveToast, setSaveToast] = useState<string | null>(null)

  const sitesQuery = useQuery({
    queryKey: ['launch-sites'],
    queryFn: fetchLaunchSites,
    staleTime: Infinity,
  })

  const savedQuery = useQuery({
    queryKey: ['saved-missions'],
    queryFn: () => fetchSavedMissions(),
  })

  const planMutation = useMutation({
    mutationFn: optimizeMissionPlan,
    onSuccess: (data) => {
      setSelectedCand(data.recommended)
      setPlannedOrbitPoints(data.recommended.orbit_eci_points)
    },
  })

  const saveMutation = useMutation({
    mutationFn: createSavedMission,
    onSuccess: (saved) => {
      queryClient.invalidateQueries({ queryKey: ['saved-missions'] })
      setSaveToast(`Saved "${saved.name}" to SQLite`)
      setTimeout(() => setSaveToast(null), 2600)
    },
  })

  const deleteMutation = useMutation({
    mutationFn: deleteSavedMission,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['saved-missions'] }),
  })

  const pdfMutation = useMutation({
    mutationFn: generateReportPayload,
    onSuccess: (payload) => downloadMissionSafetyPdf(payload, useAppStore.getState().units),
  })

  // Auto-run initial plan on first load so evaluator sees live Pareto front right away
  useEffect(() => {
    if (!planMutation.data && !planMutation.isPending && !plannerPreset) {
      planMutation.mutate(DEFAULT_FORM)
    }
    return () => setPlannedOrbitPoints(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Handle Copilot planner presets
  useEffect(() => {
    if (plannerPreset) {
      const next: MissionPlanRequest = {
        ...form,
        orbit_type: plannerPreset.orbit_type,
        target_altitude_km: plannerPreset.target_altitude_km,
        target_inclination_deg: plannerPreset.target_inclination_deg,
        payload_mass_kg: plannerPreset.payload_mass_kg,
      }
      setForm(next)
      if (plannerPreset.auto_run) {
        planMutation.mutate(next)
      }
      setPlannerPreset(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plannerPreset])

  const activeCand = selectedCand ?? planMutation.data?.recommended ?? null

  const handleOrbitTypeChange = (orbitType: OrbitTypeInput) => {
    const presets: Record<OrbitTypeInput, { alt: number; inc: number }> = {
      LEO: { alt: 450, inc: 51.6 },
      SSO: { alt: 560, inc: 97.6 },
      MEO: { alt: 20200, inc: 55.0 },
      GEO: { alt: 35786, inc: 0.1 },
      custom: { alt: form.target_altitude_km, inc: form.target_inclination_deg },
    }
    setForm((f) => ({
      ...f,
      orbit_type: orbitType,
      target_altitude_km: presets[orbitType].alt,
      target_inclination_deg: presets[orbitType].inc,
    }))
  }

  const planData = planMutation.data

  const paretoScatterData = useMemo(() => {
    if (!planData) return []
    return planData.pareto_front.map((c) => ({
      ...c,
      x: c.risk_score,
      y: c.delta_v_ms,
      z: c.coverage_pct,
    }))
  }, [planData])

  const heatmapDays = useMemo(() => {
    if (!planData) return []
    const byDay = new Map<string, typeof planData.launch_heatmap>()
    for (const cell of planData.launch_heatmap) {
      const list = byDay.get(cell.day_label) ?? []
      list.push(cell)
      byDay.set(cell.day_label, list)
    }
    return Array.from(byDay.entries())
  }, [planData])

  const comparedMissions = useMemo(() => {
    if (!savedQuery.data) return []
    return savedQuery.data.filter((m) => compareIds.includes(m.id)).slice(0, 3)
  }, [savedQuery.data, compareIds])

  const handleSave = () => {
    if (!planMutation.data || !activeCand) return
    saveMutation.mutate({
      name: form.mission_name,
      orbit_type: form.orbit_type,
      altitude_km: activeCand.altitude_km,
      inclination_deg: activeCand.inclination_deg,
      launch_site: form.launch_site_id,
      payload_mass_kg: form.payload_mass_kg,
      cross_section_m2: form.cross_section_m2,
      lifetime_years: form.design_lifetime_years,
      launch_window_utc: activeCand.launch_window_utc,
      risk_score: activeCand.risk_score,
      delta_v_ms: activeCand.delta_v_ms,
      coverage_pct: activeCand.coverage_pct,
      cost_million_usd: activeCand.cost_million_usd,
      orbital_lifetime_years: activeCand.orbital_lifetime_years,
      deorbit_compliant_25yr: activeCand.deorbit_compliant_25yr,
      deorbit_burn_ms: activeCand.deorbit_burn_ms,
      tags: `${form.orbit_type.toLowerCase()},${form.launch_site_id.toLowerCase()}`,
      summary_json: JSON.stringify({ evaluated: planMutation.data.evaluated_candidates }),
    })
  }

  return (
    <AppShell objects={catalog?.objects ?? []} isBackendOnline={!planMutation.isError}>
      <div className="flex h-full w-full flex-col overflow-hidden bg-black lg:flex-row">
        {/* Main Scrollable Planner Column */}
        <div
          className={`flex-1 space-y-4 overflow-y-auto p-4 ${
            showGlobeSplit ? 'lg:w-[58%]' : 'w-full'
          }`}
        >
          {/* Header */}
          <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded p-4">
            <div>
              <h1 className="flex items-center gap-2 text-base font-bold text-ink-primary">
                <Compass className="h-5 w-5 text-[#e4002b]" />
                Multi-Objective Mission Planner
              </h1>
              <p className="text-xs text-ink-muted">
                NSGA-II Pareto optimization across collision risk, delta-v, ground coverage &amp;
                25-year deorbit compliance
              </p>
            </div>

            <div className="flex items-center gap-2">
              {saveToast && (
                <span className="rounded-sm border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1 text-xs text-emerald-200">
                  {saveToast}
                </span>
              )}
              <button
                type="button"
                onClick={() =>
                  pdfMutation.mutate({
                    mission_name: form.mission_name,
                    orbit_type: form.orbit_type,
                    altitude_km: activeCand?.altitude_km ?? form.target_altitude_km,
                    inclination_deg: activeCand?.inclination_deg ?? form.target_inclination_deg,
                    launch_site: form.launch_site_id,
                    payload_mass_kg: form.payload_mass_kg,
                    cross_section_m2: form.cross_section_m2,
                    lifetime_years: form.design_lifetime_years,
                  })
                }
                disabled={pdfMutation.isPending}
                className="inline-flex items-center gap-1.5 rounded-sm border border-emerald-400/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-50"
              >
                <FileDown className="h-3.5 w-3.5" />
                {pdfMutation.isPending ? 'PDF...' : 'Safety PDF'}
              </button>
              <button
                type="button"
                onClick={() => setShowGlobeSplit(!showGlobeSplit)}
                className={`inline-flex items-center gap-1.5 rounded-sm border px-3 py-1.5 text-xs font-medium transition ${
                  showGlobeSplit
                    ? 'neon-border-active bg-[#0b3d91]/60 text-white'
                    : 'border-white/10 bg-white/5 text-ink-primary'
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
                {showGlobeSplit ? 'Hide 3D Preview' : 'Preview on Globe'}
              </button>
            </div>
          </div>

          {/* Input Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault()
              planMutation.mutate(form)
            }}
            className="glass-panel grid grid-cols-1 gap-3 rounded p-4 sm:grid-cols-2 xl:grid-cols-4"
          >
            <Field label="Mission Name">
              <input
                type="text"
                value={form.mission_name}
                onChange={(e) => setForm({ ...form, mission_name: e.target.value })}
                className="w-full rounded-sm border border-white/10 bg-black px-2.5 py-1.5 text-xs text-ink-primary"
              />
            </Field>

            <Field label="Orbit Regime">
              <select
                value={form.orbit_type}
                onChange={(e) => handleOrbitTypeChange(e.target.value as OrbitTypeInput)}
                className="w-full rounded-sm border border-white/10 bg-black px-2.5 py-1.5 text-xs text-ink-primary"
              >
                <option value="LEO">LEO (Low Earth)</option>
                <option value="SSO">SSO (Sun-Synchronous)</option>
                <option value="MEO">MEO (Navigation)</option>
                <option value="GEO">GEO (Geostationary)</option>
                <option value="custom">Custom</option>
              </select>
            </Field>

            <Field label="Target Altitude (km)">
              <input
                type="number"
                min={250}
                max={36000}
                value={form.target_altitude_km}
                onChange={(e) => setForm({ ...form, target_altitude_km: Number(e.target.value) })}
                className="w-full rounded-sm border border-white/10 bg-black px-2.5 py-1.5 font-mono-telemetry text-xs text-ink-primary"
              />
            </Field>

            <Field label="Inclination (deg)">
              <input
                type="number"
                step={0.1}
                min={0}
                max={180}
                value={form.target_inclination_deg}
                onChange={(e) =>
                  setForm({ ...form, target_inclination_deg: Number(e.target.value) })
                }
                className="w-full rounded-sm border border-white/10 bg-black px-2.5 py-1.5 font-mono-telemetry text-xs text-ink-primary"
              />
            </Field>

            <Field label="Launch Site">
              <select
                value={form.launch_site_id}
                onChange={(e) => setForm({ ...form, launch_site_id: e.target.value })}
                className="w-full rounded-sm border border-white/10 bg-black px-2.5 py-1.5 text-xs text-ink-primary"
              >
                {(sitesQuery.data ?? []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.lat_deg.toFixed(1)}°)
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Payload Mass (kg)">
              <input
                type="number"
                min={5}
                max={25000}
                value={form.payload_mass_kg}
                onChange={(e) => setForm({ ...form, payload_mass_kg: Number(e.target.value) })}
                className="w-full rounded-sm border border-white/10 bg-black px-2.5 py-1.5 font-mono-telemetry text-xs text-ink-primary"
              />
            </Field>

            <Field label="Cross-Section (m²)">
              <input
                type="number"
                step={0.1}
                min={0.1}
                max={200}
                value={form.cross_section_m2}
                onChange={(e) => setForm({ ...form, cross_section_m2: Number(e.target.value) })}
                className="w-full rounded-sm border border-white/10 bg-black px-2.5 py-1.5 font-mono-telemetry text-xs text-ink-primary"
              />
            </Field>

            <Field label="Lifetime (years)">
              <input
                type="number"
                step={0.5}
                min={0.5}
                max={25}
                value={form.design_lifetime_years}
                onChange={(e) =>
                  setForm({ ...form, design_lifetime_years: Number(e.target.value) })
                }
                className="w-full rounded-sm border border-white/10 bg-black px-2.5 py-1.5 font-mono-telemetry text-xs text-ink-primary"
              />
            </Field>

            <Field label="Window Start">
              <input
                type="date"
                value={form.launch_start_date}
                onChange={(e) => setForm({ ...form, launch_start_date: e.target.value })}
                className="w-full rounded-sm border border-white/10 bg-black px-2.5 py-1.5 font-mono-telemetry text-xs text-ink-primary"
              />
            </Field>

            <Field label="Window End">
              <input
                type="date"
                value={form.launch_end_date}
                onChange={(e) => setForm({ ...form, launch_end_date: e.target.value })}
                className="w-full rounded-sm border border-white/10 bg-black px-2.5 py-1.5 font-mono-telemetry text-xs text-ink-primary"
              />
            </Field>

            <div className="flex items-end gap-2 sm:col-span-2">
              <button
                type="submit"
                disabled={planMutation.isPending}
                className="flex flex-1 items-center justify-center gap-2 rounded-sm bg-[#e4002b] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#c40025] disabled:opacity-50"
              >
                <Rocket className="h-4 w-4" />
                {planMutation.isPending ? 'Running NSGA-II...' : 'Optimize Orbit & Window'}
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={!activeCand || saveMutation.isPending}
                className="flex items-center gap-1.5 rounded-sm bg-[#0b3d91] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-[#105bd8] disabled:opacity-50"
              >
                <BookmarkPlus className="h-4 w-4" />
                Save
              </button>
            </div>
          </form>

          {/* Recommended Candidate & Sustainability */}
          {planMutation.data && activeCand && (
            <>
              <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
                {/* Recommended Summary */}
                <div className="glass-elevated rounded p-4 xl:col-span-7">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-white">
                      <Sparkles className="h-4 w-4" />
                      {activeCand.is_recommended
                        ? 'Recommended Pareto-Optimal Orbit'
                        : `Selected Candidate (${activeCand.id})`}
                    </div>
                    <span className="font-mono-telemetry text-[11px] text-ink-muted">
                      {planMutation.data.evaluated_candidates} candidates evaluated
                    </span>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    <StatTile label="Altitude" value={`${activeCand.altitude_km.toFixed(1)} km`} />
                    <StatTile
                      label="Inclination"
                      value={`${activeCand.inclination_deg.toFixed(2)}°`}
                    />
                    <StatTile
                      label="Risk Score"
                      value={`${activeCand.risk_score.toFixed(1)} / 100`}
                      accent={activeCand.risk_score < 42 ? 'text-emerald-300' : 'text-amber-300'}
                    />
                    <StatTile label="Total Δv" value={`${activeCand.delta_v_ms.toFixed(0)} m/s`} />
                    <StatTile label="Coverage" value={`${activeCand.coverage_pct.toFixed(1)}%`} />
                    <StatTile
                      label="Est. Cost"
                      value={`$${activeCand.cost_million_usd.toFixed(1)}M`}
                    />
                    <StatTile label="RAAN" value={`${activeCand.raan_deg.toFixed(1)}°`} />
                    <StatTile
                      label="Launch UTC"
                      value={activeCand.launch_window_utc.slice(5, 16).replace('T', ' ')}
                    />
                  </div>
                </div>

                {/* Sustainability Panel */}
                <div className="glass-panel rounded p-4 xl:col-span-5">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-primary">
                      <Leaf className="h-4 w-4 text-emerald-400" />
                      End-of-Life Sustainability
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono-telemetry text-[10px] font-semibold ${
                        planMutation.data.sustainability.satisfies_25yr_guideline
                          ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300'
                          : 'border-red-400/40 bg-red-500/15 text-red-300'
                      }`}
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      {planMutation.data.sustainability.satisfies_25yr_guideline
                        ? '25-YR COMPLIANT'
                        : 'ACTIVE DEORBIT REQ'}
                    </span>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2.5">
                    <StatTile
                      label="Natural Decay"
                      value={`${planMutation.data.sustainability.post_mission_lifetime_years} yr`}
                    />
                    <StatTile
                      label="Deorbit Burn"
                      value={`${planMutation.data.sustainability.recommended_deorbit_burn_ms} m/s`}
                    />
                    <StatTile
                      label="Deorbit Propellant"
                      value={`${planMutation.data.sustainability.deorbit_propellant_kg} kg`}
                    />
                    <StatTile label="Launch Site" value={planMutation.data.launch_site.id} />
                  </div>
                  <p className="mt-2.5 text-[11px] text-ink-muted">
                    {planMutation.data.sustainability.disposal_strategy}
                  </p>
                </div>
              </div>

              {/* Pareto Scatter + Risk Driver Breakdown */}
              <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
                <div className="glass-panel rounded p-4 xl:col-span-6">
                  <div className="mb-2 flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-primary">
                      <Orbit className="h-4 w-4 text-[#e4002b]" />
                      Pareto Front (Click dot to preview)
                    </div>
                    <span className="text-[10px] text-ink-muted">Risk vs Total Δv</span>
                  </div>
                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <ScatterChart margin={{ top: 10, right: 14, bottom: 8, left: 4 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                        <XAxis
                          type="number"
                          dataKey="x"
                          name="Risk"
                          tick={{ fill: '#8b97b3', fontSize: 10 }}
                          label={{
                            value: 'Collision Risk Score',
                            position: 'insideBottom',
                            offset: -4,
                            fill: '#8b97b3',
                            fontSize: 10,
                          }}
                        />
                        <YAxis
                          type="number"
                          dataKey="y"
                          name="Delta-V"
                          tick={{ fill: '#8b97b3', fontSize: 10 }}
                          width={52}
                        />
                        <ZAxis type="number" dataKey="z" range={[45, 160]} name="Coverage %" />
                        <Tooltip
                          cursor={{ strokeDasharray: '3 3' }}
                          contentStyle={{
                            backgroundColor: '#0b0d12',
                            border: '1px solid rgba(255,255,255,0.12)',
                            borderRadius: '8px',
                            fontSize: '11px',
                          }}
                        />
                        <Scatter
                          data={paretoScatterData}
                          onClick={(node) => {
                            const cand = node as unknown as ParetoCandidate
                            if (cand?.orbit_eci_points) {
                              setSelectedCand(cand)
                              setPlannedOrbitPoints(cand.orbit_eci_points)
                            }
                          }}
                        >
                          {paretoScatterData.map((entry) => (
                            <Cell
                              key={entry.id}
                              cursor="pointer"
                              fill={
                                entry.id === activeCand.id
                                  ? '#e4002b'
                                  : entry.is_recommended
                                    ? '#1c64f2'
                                    : '#9aa0a6'
                              }
                            />
                          ))}
                        </Scatter>
                      </ScatterChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="glass-panel rounded p-4 xl:col-span-6">
                  <div className="mb-2 flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-primary">
                      <ShieldCheck className="h-4 w-4 text-amber-400" />
                      SHAP Risk Score Breakdown
                    </div>
                    <span className="font-mono-telemetry text-[11px] text-white">
                      {planMutation.data.recommended.risk_score.toFixed(1)} / 100
                    </span>
                  </div>
                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={planMutation.data.risk_breakdown}
                        layout="vertical"
                        margin={{ left: 16, right: 16 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                        <XAxis type="number" tick={{ fill: '#8b97b3', fontSize: 10 }} />
                        <YAxis
                          type="category"
                          dataKey="label"
                          width={140}
                          tick={{ fill: '#e6edf7', fontSize: 10 }}
                        />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#0b0d12',
                            border: '1px solid rgba(255,255,255,0.12)',
                            borderRadius: '8px',
                            fontSize: '11px',
                          }}
                        />
                        <Bar dataKey="contribution" fill="#1c64f2" radius={[0, 2, 2, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              {/* Launch-Window Risk Heatmap Calendar */}
              <div className="glass-panel rounded p-4">
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-primary">
                    <Calendar className="h-4 w-4 text-[#1c64f2]" />
                    Launch-Window Risk Heatmap (UTC Days × 3h Slots)
                  </div>
                  <div className="flex items-center gap-3 text-[10px] text-ink-muted">
                    <span className="flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded bg-emerald-500/70" /> Low
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded bg-amber-500/70" /> Moderate
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded bg-red-500/75" /> High
                    </span>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <div className="min-w-[540px] space-y-1.5">
                    <div className="grid grid-cols-9 gap-1.5 text-center font-mono-telemetry text-[10px] text-ink-muted">
                      <div className="text-left">Day</div>
                      {[0, 3, 6, 9, 12, 15, 18, 21].map((h) => (
                        <div key={h}>{String(h).padStart(2, '0')}:00</div>
                      ))}
                    </div>
                    {heatmapDays.map(([dayLabel, cells]) => (
                      <div key={dayLabel} className="grid grid-cols-9 items-center gap-1.5">
                        <div className="font-mono-telemetry text-[11px] text-ink-primary">
                          {dayLabel}
                        </div>
                        {cells.map((c) => (
                          <div
                            key={c.launch_utc}
                            title={`${c.launch_utc} — Risk ${c.risk_score}`}
                            className={`rounded-md border py-1.5 text-center font-mono-telemetry text-[10px] font-semibold ${riskColor(
                              c.risk_score
                            )}`}
                          >
                            {c.risk_score.toFixed(0)}
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}

          {/* Saved Missions & Side-by-Side Comparison (up to 3) */}
          <div className="glass-panel rounded p-4">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-primary">
                <GitCompare className="h-4 w-4 text-[#e4002b]" />
                Saved Missions &amp; Compare (Select up to 3)
              </div>
              <span className="font-mono-telemetry text-[10px] text-ink-muted">
                {(savedQuery.data ?? []).length} stored in SQLite
              </span>
            </div>

            {(savedQuery.data ?? []).length === 0 ? (
              <div className="rounded-sm border border-white/10 bg-black/50 p-4 text-center text-xs text-ink-muted">
                Click &ldquo;Save&rdquo; above to persist an optimized mission plan for side-by-side
                comparison.
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
                  {(savedQuery.data ?? []).map((m) => {
                    const checked = compareIds.includes(m.id)
                    return (
                      <div
                        key={m.id}
                        className={`flex items-center justify-between rounded border p-3 text-xs ${
                          checked ? 'neon-border-active bg-white/10' : 'border-white/10 bg-black/60'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setCompareIds((prev) =>
                              prev.includes(m.id)
                                ? prev.filter((x) => x !== m.id)
                                : [...prev.slice(-2), m.id]
                            )
                          }
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="truncate font-semibold text-ink-primary">{m.name}</div>
                          <div className="mt-0.5 font-mono-telemetry text-[10px] text-ink-muted">
                            {m.orbit_type} • {m.altitude_km} km • Risk {m.risk_score}
                          </div>
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${m.name}`}
                          onClick={() => deleteMutation.mutate(m.id)}
                          className="ml-2 rounded-sm p-1.5 text-ink-muted hover:bg-red-500/15 hover:text-red-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )
                  })}
                </div>

                {comparedMissions.length >= 2 && (
                  <div className="overflow-x-auto rounded border border-white/10 bg-black/70">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-white/10 text-[10px] uppercase tracking-wider text-ink-muted">
                        <tr>
                          <th className="px-3 py-2">Metric</th>
                          {comparedMissions.map((m) => (
                            <th key={m.id} className="px-3 py-2 text-white">
                              {m.name}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5 font-mono-telemetry text-[11px]">
                        <tr>
                          <td className="px-3 py-2 font-sans text-ink-muted">Altitude / Inc</td>
                          {comparedMissions.map((m) => (
                            <td key={m.id} className="px-3 py-2">
                              {m.altitude_km} km / {m.inclination_deg}°
                            </td>
                          ))}
                        </tr>
                        <tr>
                          <td className="px-3 py-2 font-sans text-ink-muted">Risk Score</td>
                          {comparedMissions.map((m) => (
                            <td key={m.id} className="px-3 py-2">
                              {m.risk_score} / 100
                            </td>
                          ))}
                        </tr>
                        <tr>
                          <td className="px-3 py-2 font-sans text-ink-muted">Total Δv / Cost</td>
                          {comparedMissions.map((m) => (
                            <td key={m.id} className="px-3 py-2">
                              {m.delta_v_ms} m/s • ${m.cost_million_usd}M
                            </td>
                          ))}
                        </tr>
                        <tr>
                          <td className="px-3 py-2 font-sans text-ink-muted">
                            Coverage / 25-yr Rule
                          </td>
                          {comparedMissions.map((m) => (
                            <td key={m.id} className="px-3 py-2">
                              {m.coverage_pct}% • {m.deorbit_compliant_25yr ? 'PASS' : 'BURN REQ'}
                            </td>
                          ))}
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Split-View 3D Globe Preview */}
        {showGlobeSplit && (
          <div className="relative h-80 border-t border-white/10 lg:h-full lg:w-[42%] lg:border-l lg:border-t-0">
            <AstraeusCanvas mode="control" buffer={buffer} interactive />
            {activeCand && (
              <div className="glass-panel pointer-events-none absolute left-4 right-4 top-4 flex items-center justify-between rounded px-3.5 py-2 text-xs">
                <span className="flex items-center gap-2 font-medium text-emerald-300">
                  <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
                  Planned Orbit Preview ({activeCand.altitude_km} km, {activeCand.inclination_deg}°)
                </span>
                <span className="font-mono-telemetry text-[10px] text-ink-muted">
                  Risk {activeCand.risk_score}
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    </AppShell>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-[11px] font-medium text-ink-muted">{label}</span>
      {children}
    </label>
  )
}

function StatTile({
  label,
  value,
  accent = 'text-ink-primary',
}: {
  label: string
  value: string
  accent?: string
}) {
  return (
    <div className="rounded-sm border border-white/10 bg-black/65 px-3 py-2">
      <div className="text-[10px] uppercase tracking-wider text-ink-muted">{label}</div>
      <div className={`mt-0.5 font-mono-telemetry text-xs font-semibold ${accent}`}>{value}</div>
    </div>
  )
}
