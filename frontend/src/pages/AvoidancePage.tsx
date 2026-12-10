import { useEffect, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Brain, Columns2, Cpu, Flame, Gauge, Globe, Play, RefreshCw, Shield } from 'lucide-react'
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  fetchConjunctions,
  solveAvoidanceClassical,
  solveAvoidanceRL,
  trainRLAgent,
} from '../api/client'
import type { ManeuverResult, RLTrainPoint } from '../api/types'
import { AppShell } from '../components/AppShell'
import { useOrbitalData } from '../hooks/useOrbitalPropagation'
import { useAppStore } from '../store/useAppStore'
import { AstraeusCanvas } from '../three/AstraeusCanvas'
import { AvoidanceSplitComparison } from '../three/AvoidanceSplitComparison'

export function AvoidancePage() {
  const { catalog, buffer } = useOrbitalData()
  const setAvoidanceArcs = useAppStore((s) => s.setAvoidanceArcs)
  const avoidanceConjunctionId = useAppStore((s) => s.avoidanceConjunctionId)
  const setAvoidanceConjunctionId = useAppStore((s) => s.setAvoidanceConjunctionId)

  const conjQuery = useQuery({
    queryKey: ['conjunctions', 12, 10],
    queryFn: () => fetchConjunctions(12, 10),
  })

  const [selectedEventId, setSelectedEventId] = useState<string>('')
  const [massKg, setMassKg] = useState(450)
  const [targetPc, setTargetPc] = useState(1e-5)
  const [fuelWeight, setFuelWeight] = useState(1.0)
  const [clearanceWeight, setClearanceWeight] = useState(1.0)
  const [deviationWeight, setDeviationWeight] = useState(1.0)
  const [classical, setClassical] = useState<ManeuverResult | null>(null)
  const [rlResult, setRlResult] = useState<ManeuverResult | null>(null)
  const [trainCurve, setTrainCurve] = useState<RLTrainPoint[]>([])
  const [isTraining, setIsTraining] = useState(false)
  const [viewMode, setViewMode] = useState<'split' | 'globe'>('split')
  const [splitStrategy, setSplitStrategy] = useState<'rl' | 'classical'>('rl')

  const events = conjQuery.data?.events ?? []
  const activeEvent = events.find((e) => e.id === selectedEventId) ?? events[0] ?? null

  useEffect(() => {
    if (avoidanceConjunctionId && events.length > 0) {
      setSelectedEventId(avoidanceConjunctionId)
      setViewMode('split')
      setAvoidanceConjunctionId(null)
    } else if (activeEvent && !selectedEventId) {
      setSelectedEventId(activeEvent.id)
    }
  }, [
    activeEvent,
    selectedEventId,
    avoidanceConjunctionId,
    events.length,
    setAvoidanceConjunctionId,
  ])

  const solveMutation = useMutation({
    mutationFn: async (conjId: string | undefined) => {
      const req = {
        conjunction_id: conjId ?? null,
        spacecraft_mass_kg: massKg,
        target_pc: targetPc,
      }
      const [cRes, rRes] = await Promise.all([solveAvoidanceClassical(req), solveAvoidanceRL(req)])
      return { cRes, rRes }
    },
    onSuccess: ({ cRes, rRes }) => {
      setClassical(cRes)
      setRlResult(rRes)
      setAvoidanceArcs({
        nominal: cRes.nominal_arc_eci_km,
        classical: cRes.maneuver_arc_eci_km,
        rl: rRes.maneuver_arc_eci_km,
      })
    },
  })

  useEffect(() => {
    if (activeEvent) {
      solveMutation.mutate(activeEvent.id)
    }
    return () => setAvoidanceArcs(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeEvent?.id])

  const handleRetrain = () => {
    setIsTraining(true)
    setTrainCurve([])
    const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    const wsBase = import.meta.env.VITE_WS_BASE_URL || `${wsProto}//${window.location.host}`
    const socket = new WebSocket(
      `${wsBase}/ws/rl/train?fuel_weight=${fuelWeight}&clearance_weight=${clearanceWeight}&deviation_weight=${deviationWeight}`
    )

    socket.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data)
        if (msg.type === 'progress') {
          setTrainCurve((prev) => [
            ...prev,
            { step: msg.step, mean_reward: msg.mean_reward, policy_loss: msg.policy_loss },
          ])
        } else if (msg.type === 'complete') {
          setIsTraining(false)
          socket.close()
          if (activeEvent) solveMutation.mutate(activeEvent.id)
        }
      } catch {
        // ignore
      }
    }

    socket.onerror = async () => {
      try {
        const pts = await trainRLAgent({
          fuel_weight: fuelWeight,
          clearance_weight: clearanceWeight,
          deviation_weight: deviationWeight,
        })
        setTrainCurve(pts)
        if (activeEvent) solveMutation.mutate(activeEvent.id)
      } finally {
        setIsTraining(false)
      }
    }
  }

  return (
    <AppShell objects={catalog?.objects ?? []} isBackendOnline={!conjQuery.isError}>
      <div className="grid h-full w-full grid-cols-1 overflow-hidden bg-black lg:grid-cols-12">
        {/* Left 3D Trajectory / Side-by-Side Outcome Comparison */}
        <div className="relative flex h-[430px] flex-col border-b border-white/10 lg:col-span-6 lg:h-full lg:border-b-0 lg:border-r">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/15 bg-[#0b0d12] px-3 py-2 text-xs">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setViewMode('split')}
                className={`inline-flex items-center gap-1.5 rounded-sm px-2.5 py-1 text-[11px] font-semibold transition ${
                  viewMode === 'split'
                    ? 'bg-[#e4002b] text-white'
                    : 'border border-white/15 bg-black text-[#9aa0a6] hover:text-white'
                }`}
              >
                <Columns2 className="h-3.5 w-3.5" />
                Impact vs. Avoided Sim
              </button>
              <button
                type="button"
                onClick={() => setViewMode('globe')}
                className={`inline-flex items-center gap-1.5 rounded-sm px-2.5 py-1 text-[11px] font-semibold transition ${
                  viewMode === 'globe'
                    ? 'bg-[#0b3d91] text-white'
                    : 'border border-white/15 bg-black text-[#9aa0a6] hover:text-white'
                }`}
              >
                <Globe className="h-3.5 w-3.5" />
                Global 3D Orbit
              </button>
            </div>

            {viewMode === 'split' ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setSplitStrategy('rl')}
                  className={`rounded-sm px-2 py-1 text-[10px] font-semibold ${
                    splitStrategy === 'rl'
                      ? 'bg-emerald-500/25 text-emerald-300'
                      : 'text-[#9aa0a6] hover:text-white'
                  }`}
                >
                  PPO RL Burn
                </button>
                <button
                  type="button"
                  onClick={() => setSplitStrategy('classical')}
                  className={`rounded-sm px-2 py-1 text-[10px] font-semibold ${
                    splitStrategy === 'classical'
                      ? 'bg-[#1c64f2]/30 text-white'
                      : 'text-[#9aa0a6] hover:text-white'
                  }`}
                >
                  Classical Δv
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2.5 text-[10px]">
                <span className="flex items-center gap-1 text-red-300">
                  <span className="h-2 w-2 rounded-full bg-red-400" /> Nominal
                </span>
                <span className="flex items-center gap-1 text-white">
                  <span className="h-2 w-2 rounded-full bg-cyan-400" /> Classical
                </span>
                <span className="flex items-center gap-1 text-emerald-300">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" /> PPO RL
                </span>
              </div>
            )}
          </div>

          <div className="relative min-h-0 flex-1">
            {viewMode === 'split' ? (
              <AvoidanceSplitComparison
                event={activeEvent}
                maneuver={splitStrategy === 'rl' ? rlResult : classical}
                strategyLabel={splitStrategy === 'rl' ? 'PPO RL' : 'Classical'}
              />
            ) : (
              <>
                <AstraeusCanvas mode="control" buffer={buffer} interactive />
                <div className="pointer-events-none absolute left-4 top-4">
                  <div className="glass-panel pointer-events-auto flex items-center gap-2 rounded px-3.5 py-2 text-xs">
                    <Cpu className="h-4 w-4 text-emerald-400" />
                    <span className="font-semibold text-ink-primary">Global Avoidance Arcs</span>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Right Controls & Side-by-Side Comparison */}
        <div className="flex h-full flex-col gap-4 overflow-y-auto p-4 lg:col-span-6">
          <div className="glass-panel space-y-3 rounded p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h1 className="text-base font-bold text-ink-primary">
                  Collision Avoidance Lab (Classical vs PPO RL)
                </h1>
                <p className="text-xs text-ink-muted">
                  Compare analytical minimum-Δv burns against a Gymnasium PPO Reinforcement Learning
                  policy
                </p>
              </div>
              <button
                type="button"
                onClick={handleRetrain}
                disabled={isTraining}
                className="inline-flex items-center gap-1.5 rounded-sm bg-[#0b3d91] px-3 py-1.5 text-xs font-bold text-white transition hover:bg-[#105bd8] disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isTraining ? 'animate-spin' : ''}`} />
                {isTraining ? 'Training PPO...' : 'Retrain PPO Agent'}
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="space-y-1 sm:col-span-1">
                <span className="text-[11px] text-ink-muted">Conjunction Event</span>
                <select
                  value={activeEvent?.id ?? ''}
                  onChange={(e) => setSelectedEventId(e.target.value)}
                  className="w-full rounded-sm border border-white/10 bg-black px-2.5 py-1.5 text-xs text-ink-primary"
                >
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.primary_name} × {ev.secondary_name} ({ev.miss_distance_km.toFixed(2)} km)
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] text-ink-muted">Spacecraft Mass (kg)</span>
                <input
                  type="number"
                  min={20}
                  max={10000}
                  value={massKg}
                  onChange={(e) => setMassKg(Number(e.target.value))}
                  className="w-full rounded-sm border border-white/10 bg-black px-2.5 py-1.5 font-mono-telemetry text-xs text-ink-primary"
                />
              </label>

              <div className="flex items-end gap-2">
                <label className="flex-1 space-y-1">
                  <span className="text-[11px] text-ink-muted">Target Pc</span>
                  <select
                    value={targetPc}
                    onChange={(e) => setTargetPc(Number(e.target.value))}
                    className="w-full rounded-sm border border-white/10 bg-black px-2 py-1.5 font-mono-telemetry text-xs text-ink-primary"
                  >
                    <option value={1e-4}>1.0e-4</option>
                    <option value={1e-5}>1.0e-5</option>
                    <option value={1e-6}>1.0e-6</option>
                  </select>
                </label>
                <button
                  type="button"
                  onClick={() => solveMutation.mutate(activeEvent?.id)}
                  disabled={solveMutation.isPending}
                  className="inline-flex h-8 items-center gap-1 rounded-sm bg-[#e4002b] px-3 text-xs font-bold text-white hover:bg-[#c40025]"
                >
                  <Play className="h-3.5 w-3.5" />
                  Solve
                </button>
              </div>
            </div>

            {/* Interactive RL Reward Weight Tuning */}
            <div className="grid grid-cols-1 gap-3 border-t border-white/10 pt-3 sm:grid-cols-3">
              <label className="space-y-1">
                <div className="flex justify-between text-[11px] text-[#9aa0a6]">
                  <span>Fuel Weight</span>
                  <span className="font-mono-telemetry text-white">{fuelWeight.toFixed(1)}x</span>
                </div>
                <input
                  type="range"
                  min={0.2}
                  max={3.0}
                  step={0.2}
                  value={fuelWeight}
                  onChange={(e) => setFuelWeight(Number(e.target.value))}
                  className="w-full accent-[#e4002b]"
                />
              </label>
              <label className="space-y-1">
                <div className="flex justify-between text-[11px] text-[#9aa0a6]">
                  <span>Clearance Weight</span>
                  <span className="font-mono-telemetry text-white">
                    {clearanceWeight.toFixed(1)}x
                  </span>
                </div>
                <input
                  type="range"
                  min={0.2}
                  max={3.0}
                  step={0.2}
                  value={clearanceWeight}
                  onChange={(e) => setClearanceWeight(Number(e.target.value))}
                  className="w-full accent-[#e4002b]"
                />
              </label>
              <label className="space-y-1">
                <div className="flex justify-between text-[11px] text-[#9aa0a6]">
                  <span>Orbit Deviation Weight</span>
                  <span className="font-mono-telemetry text-white">
                    {deviationWeight.toFixed(1)}x
                  </span>
                </div>
                <input
                  type="range"
                  min={0.2}
                  max={3.0}
                  step={0.2}
                  value={deviationWeight}
                  onChange={(e) => setDeviationWeight(Number(e.target.value))}
                  className="w-full accent-[#e4002b]"
                />
              </label>
            </div>
          </div>

          {/* Side-by-Side Solver Cards */}
          {classical && rlResult && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <SolverCard
                title="Classical Physics Solver"
                subtitle="Minimum-Δv Clohessy-Wiltshire"
                accent="border-white/25"
                icon={<Gauge className="h-4 w-4 text-[#e4002b]" />}
                res={classical}
              />
              <SolverCard
                title="PPO Reinforcement Learning"
                subtitle="Gymnasium Closed-Loop Policy"
                accent="border-emerald-400/40"
                icon={<Brain className="h-4 w-4 text-emerald-400" />}
                res={rlResult}
              />
            </div>
          )}

          {/* Live RL Retraining Reward Curve */}
          {trainCurve.length > 0 && (
            <div className="glass-panel rounded p-4">
              <div className="mb-2 flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-white">
                  <Flame className="h-4 w-4 text-[#1c64f2]" />
                  Live PPO Training Reward Curve
                </div>
                <span className="font-mono-telemetry text-[10px] text-emerald-300">
                  {isTraining ? 'Streaming over WebSocket...' : 'Checkpoint Updated'}
                </span>
              </div>
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={trainCurve}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                    <XAxis dataKey="step" tick={{ fill: '#8b97b3', fontSize: 10 }} />
                    <YAxis tick={{ fill: '#8b97b3', fontSize: 10 }} width={42} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0b0d12',
                        border: '1px solid rgba(255,255,255,0.12)',
                        borderRadius: '8px',
                        fontSize: '11px',
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="mean_reward"
                      name="Mean Episode Reward"
                      stroke="#34d399"
                      strokeWidth={2.4}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Side-by-Side Comparison Summary Table */}
          {classical && rlResult && (
            <div className="glass-panel overflow-hidden rounded">
              <div className="flex items-center gap-2 border-b border-white/10 px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-ink-primary">
                <Shield className="h-4 w-4 text-[#e4002b]" />
                Maneuver Comparison Matrix
              </div>
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/10 text-[10px] uppercase text-ink-muted">
                  <tr>
                    <th className="px-4 py-2">Metric</th>
                    <th className="px-4 py-2 text-white">Classical</th>
                    <th className="px-4 py-2 text-emerald-300">PPO RL</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 font-mono-telemetry text-[11px]">
                  <tr>
                    <td className="px-4 py-2 font-sans text-ink-muted">Delta-V Required</td>
                    <td className="px-4 py-2">{classical.delta_v_ms.toFixed(3)} m/s</td>
                    <td className="px-4 py-2">{rlResult.delta_v_ms.toFixed(3)} m/s</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2 font-sans text-ink-muted">Propellant Used</td>
                    <td className="px-4 py-2">{classical.fuel_kg.toFixed(3)} kg</td>
                    <td className="px-4 py-2">{rlResult.fuel_kg.toFixed(3)} kg</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2 font-sans text-ink-muted">Final Miss Distance</td>
                    <td className="px-4 py-2">{classical.final_miss_km.toFixed(2)} km</td>
                    <td className="px-4 py-2">{rlResult.final_miss_km.toFixed(2)} km</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2 font-sans text-ink-muted">Residual Pc</td>
                    <td className="px-4 py-2">{classical.residual_pc.toExponential(2)}</td>
                    <td className="px-4 py-2">{rlResult.residual_pc.toExponential(2)}</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2 font-sans text-ink-muted">Orbit Deviation</td>
                    <td className="px-4 py-2">{classical.orbit_deviation_km.toFixed(2)} km</td>
                    <td className="px-4 py-2">{rlResult.orbit_deviation_km.toFixed(2)} km</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  )
}

function SolverCard({
  title,
  subtitle,
  accent,
  icon,
  res,
}: {
  title: string
  subtitle: string
  accent: string
  icon: React.ReactNode
  res: ManeuverResult
}) {
  return (
    <div className={`glass-elevated rounded border p-4 ${accent}`}>
      <div className="flex items-center gap-2 text-xs font-bold text-ink-primary">
        {icon}
        {title}
      </div>
      <div className="text-[11px] text-ink-muted">{subtitle}</div>

      <div className="mt-3 rounded-sm border border-white/10 bg-black/60 px-2.5 py-1.5 font-mono-telemetry text-[11px] text-white">
        {res.burn_direction}
      </div>

      <div className="mt-2.5 grid grid-cols-2 gap-2 font-mono-telemetry text-xs">
        <div className="rounded-sm bg-black/50 px-2.5 py-1.5">
          <div className="font-sans text-[10px] text-ink-muted">Delta-V</div>
          {res.delta_v_ms.toFixed(3)} m/s
        </div>
        <div className="rounded-sm bg-black/50 px-2.5 py-1.5">
          <div className="font-sans text-[10px] text-ink-muted">Burn Time</div>
          {res.burn_time_s.toFixed(1)} s
        </div>
      </div>

      <ul className="mt-3 space-y-1.5 text-[11px] text-ink-muted">
        {res.timeline_notes.map((note, idx) => (
          <li key={idx} className="flex items-start gap-1.5">
            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-400" />
            <span>{note}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
