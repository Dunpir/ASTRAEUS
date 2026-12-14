import { useEffect, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Activity, AlertTriangle, CheckCircle2, Cpu, Radio, Zap } from 'lucide-react'
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { fetchTelemetrySnapshot, injectTelemetryFault } from '../api/client'
import type { FaultType, TelemetrySample } from '../api/types'
import { AppShell } from '../components/AppShell'
import { useOrbitalData } from '../hooks/useOrbitalPropagation'

const FAULT_BUTTONS: { type: FaultType; label: string }[] = [
  { type: 'battery_sag', label: 'Inject Battery Sag' },
  { type: 'thermal_runaway', label: 'Inject Thermal Runaway' },
  { type: 'reaction_wheel_stiction', label: 'Inject Wheel Stiction' },
  { type: 'solar_array_degradation', label: 'Inject Solar Drop' },
  { type: 'none', label: 'Clear Fault' },
]

export function TelemetryPage() {
  const { catalog } = useOrbitalData()
  const [samples, setSamples] = useState<TelemetrySample[]>([])
  const [wsLive, setWsLive] = useState(false)

  const faultMutation = useMutation({
    mutationFn: injectTelemetryFault,
  })

  useEffect(() => {
    fetchTelemetrySnapshot()
      .then((init) => setSamples(init))
      .catch(() => {})

    const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    const wsBase = import.meta.env.VITE_WS_BASE_URL || `${wsProto}//${window.location.host}`
    const socket = new WebSocket(`${wsBase}/api/telemetry/stream`)

    socket.onopen = () => setWsLive(true)
    socket.onclose = () => setWsLive(false)
    socket.onerror = () => setWsLive(false)
    socket.onmessage = (ev) => {
      try {
        const s = JSON.parse(ev.data) as TelemetrySample
        setSamples((prev) => [...prev.slice(-39), s])
      } catch {
        // ignore
      }
    }

    return () => socket.close()
  }, [])

  const latest = samples[samples.length - 1] ?? null

  return (
    <AppShell objects={catalog?.objects ?? []} isBackendOnline>
      <div className="h-full w-full space-y-4 overflow-y-auto bg-black p-5">
        {/* Header & Fault Injection */}
        <div className="glass-panel flex flex-wrap items-center justify-between gap-4 rounded p-4">
          <div>
            <h1 className="flex items-center gap-2 text-base font-bold text-ink-primary">
              <Cpu className="h-5 w-5 text-[#e4002b]" />
              Live Telemetry &amp; Anomaly Detection
            </h1>
            <p className="text-xs text-ink-muted">
              Dual IsolationForest + PyTorch Autoencoder scoring 5 spacecraft bus channels in real
              time
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono-telemetry text-[10px] ${
                wsLive ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'
              }`}
            >
              <Radio className="h-3 w-3" />
              {wsLive ? 'WS STREAM LIVE' : 'RECONNECTING'}
            </span>
            {FAULT_BUTTONS.map((fb) => {
              const active = latest?.active_fault === fb.type && fb.type !== 'none'
              return (
                <button
                  key={fb.type}
                  type="button"
                  onClick={() => faultMutation.mutate(fb.type)}
                  className={`rounded-sm border px-2.5 py-1.5 text-xs font-medium transition ${
                    fb.type === 'none'
                      ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                      : active
                        ? 'border-red-400/70 bg-red-500/30 text-red-100'
                        : 'border-white/10 bg-white/5 text-ink-primary hover:border-amber-400/40'
                  }`}
                >
                  {fb.label}
                </button>
              )
            })}
          </div>
        </div>

        {/* Anomaly Diagnostic Banner */}
        {latest && (
          <div
            className={`flex flex-wrap items-center justify-between gap-3 rounded border px-4 py-3 text-xs ${
              latest.is_anomaly
                ? 'border-red-500/60 bg-red-500/15 text-red-100'
                : 'border-emerald-400/30 bg-emerald-500/10 text-emerald-100'
            }`}
          >
            <div className="flex items-center gap-2.5">
              {latest.is_anomaly ? (
                <AlertTriangle className="h-5 w-5 text-red-400" />
              ) : (
                <CheckCircle2 className="h-5 w-5 text-emerald-400" />
              )}
              <div>
                <div className="font-semibold">
                  {latest.is_anomaly ? 'ANOMALY DETECTED — LIKELY CAUSE:' : 'ALL CHANNELS NOMINAL'}
                </div>
                <div className="opacity-90">{latest.diagnosis}</div>
              </div>
            </div>

            <div className="flex items-center gap-4 font-mono-telemetry text-[11px]">
              <span>ISO: {latest.isolation_score.toFixed(1)}</span>
              <span>AE MSE: {latest.autoencoder_mse.toFixed(3)}</span>
              <span className="rounded-sm bg-black/70 px-2.5 py-1 font-bold">
                Score: {latest.anomaly_score.toFixed(1)} / 100
              </span>
            </div>
          </div>
        )}

        {/* Live Telemetry Channel KPIs */}
        {latest && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <ChanTile label="Battery Bus" value={`${latest.battery_v.toFixed(2)} V`} />
            <ChanTile label="Bus Temp" value={`${latest.temp_c.toFixed(1)} °C`} />
            <ChanTile label="Attitude Error" value={`${latest.attitude_err_deg.toFixed(3)}°`} />
            <ChanTile label="Solar Array" value={`${latest.solar_current_a.toFixed(2)} A`} />
            <ChanTile label="Reaction Wheel" value={`${latest.wheel_rpm.toFixed(0)} RPM`} />
          </div>
        )}

        {/* Real-time Multi-Channel Charts */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="glass-panel rounded p-4">
            <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-primary">
              <Zap className="h-4 w-4 text-red-400" />
              Combined ML + Autoencoder Anomaly Score (Threshold 55)
            </div>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={samples}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                  <XAxis dataKey="seq" tick={{ fill: '#8b97b3', fontSize: 10 }} />
                  <YAxis domain={[0, 100]} tick={{ fill: '#8b97b3', fontSize: 10 }} width={34} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0b0d12',
                      border: '1px solid rgba(255,255,255,0.12)',
                      borderRadius: '8px',
                      fontSize: '11px',
                    }}
                  />
                  <ReferenceLine y={55} stroke="#ef4444" strokeDasharray="4 4" />
                  <Line
                    type="monotone"
                    dataKey="anomaly_score"
                    name="Anomaly Score"
                    stroke="#ef4444"
                    strokeWidth={2.2}
                    dot={false}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="glass-panel rounded p-4">
            <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-primary">
              <Activity className="h-4 w-4 text-[#e4002b]" />
              EPS Voltage (V), Temp (°C) &amp; Solar Current (A)
            </div>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={samples}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                  <XAxis dataKey="seq" tick={{ fill: '#8b97b3', fontSize: 10 }} />
                  <YAxis tick={{ fill: '#8b97b3', fontSize: 10 }} width={36} />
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
                    dataKey="battery_v"
                    name="Battery (V)"
                    stroke="#1c64f2"
                    strokeWidth={2}
                    dot={false}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="temp_c"
                    name="Temp (°C)"
                    stroke="#fdb81e"
                    strokeWidth={2}
                    dot={false}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="solar_current_a"
                    name="Solar (A)"
                    stroke="#34d399"
                    strokeWidth={2}
                    dot={false}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  )
}

function ChanTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="glass-panel rounded px-3.5 py-2.5">
      <div className="text-[10px] uppercase tracking-wider text-ink-muted">{label}</div>
      <div className="mt-0.5 font-mono-telemetry text-sm font-bold text-white">{value}</div>
    </div>
  )
}
