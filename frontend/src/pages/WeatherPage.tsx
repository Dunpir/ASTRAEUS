import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, CloudLightning, Sun, TrendingDown } from 'lucide-react'
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { fetchSpaceWeather } from '../api/client'
import { AppShell } from '../components/AppShell'
import { useOrbitalData } from '../hooks/useOrbitalPropagation'

const FEATURED_SATS = [
  { id: 'SAT-25544', label: 'ISS (ZARYA) — 418 km' },
  { id: 'SAT-48274', label: 'CSS (TIANHE) — 392 km' },
  { id: 'SAT-20580', label: 'HST (HUBBLE) — 526 km' },
  { id: 'SAT-44713', label: 'STARLINK-1007 — 548 km' },
  { id: 'SAT-43013', label: 'NOAA 20 (JPSS-1) — 824 km' },
]

export function WeatherPage() {
  const { catalog } = useOrbitalData()
  const [satId, setSatId] = useState('SAT-25544')
  const [stormMode, setStormMode] = useState(true)

  const swQuery = useQuery({
    queryKey: ['space-weather', satId, stormMode],
    queryFn: () => fetchSpaceWeather(satId, stormMode),
  })

  const data = swQuery.data

  return (
    <AppShell objects={catalog?.objects ?? []} isBackendOnline={!swQuery.isError}>
      <div className="h-full w-full space-y-4 overflow-y-auto bg-black p-5">
        {/* Storm Alert Banner */}
        {data?.storm_alert && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-red-500/60 bg-red-500/15 px-4 py-3 text-xs text-red-100 shadow-lg">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="h-5 w-5 shrink-0 text-red-400" />
              <div>
                <div className="font-bold uppercase tracking-wider text-red-200">
                  Geomagnetic Storm Alert (Kp {data.peak_kp})
                </div>
                <div className="text-red-100/90">{data.storm_summary}</div>
              </div>
            </div>
            <span className="rounded-sm border border-red-400/40 bg-red-500/25 px-2.5 py-1 font-mono-telemetry text-[11px] font-semibold">
              Risk Multiplier: {data.risk_multiplier}x
            </span>
          </div>
        )}

        {/* Controls Header */}
        <div className="glass-panel flex flex-wrap items-center justify-between gap-4 rounded p-4">
          <div>
            <h1 className="flex items-center gap-2 text-base font-bold text-ink-primary">
              <Sun className="h-5 w-5 text-amber-400" />
              Space Weather &amp; Atmospheric Drag Center
            </h1>
            <p className="text-xs text-ink-muted">
              Simulated solar flux (F10.7), Kp geomagnetic indices, and thermospheric orbit decay
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <select
              value={satId}
              onChange={(e) => setSatId(e.target.value)}
              aria-label="Target satellite for decay model"
              className="rounded-sm border border-white/10 bg-black px-3 py-1.5 text-xs text-ink-primary"
            >
              {FEATURED_SATS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setStormMode(!stormMode)}
              className={`inline-flex items-center gap-1.5 rounded-sm border px-3 py-1.5 text-xs font-semibold transition ${
                stormMode
                  ? 'border-red-400/50 bg-red-500/20 text-red-200'
                  : 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
              }`}
            >
              <CloudLightning className="h-3.5 w-3.5" />
              {stormMode ? 'G4 Storm Active' : 'Quiet Solar Baseline'}
            </button>
          </div>
        </div>

        {/* KPI Cards */}
        {data && (
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <MetricCard
              label="Peak Solar Flux F10.7"
              value={`${data.peak_f107} sfu`}
              accent="text-amber-300"
            />
            <MetricCard
              label="Peak Kp Index"
              value={data.peak_kp.toFixed(1)}
              accent={data.storm_alert ? 'text-red-300' : 'text-emerald-300'}
            />
            <MetricCard
              label="Drag Risk Multiplier"
              value={`${data.risk_multiplier}x`}
              accent="text-white"
            />
            <MetricCard
              label="30-Day Storm Decay"
              value={`${(
                data.orbit_decay[0].nominal_alt_km -
                data.orbit_decay[data.orbit_decay.length - 1].storm_alt_km
              ).toFixed(2)} km`}
              accent="text-white"
            />
          </div>
        )}

        {/* Charts Grid */}
        {data && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="glass-panel rounded p-4">
              <div className="mb-3 text-xs font-semibold uppercase tracking-wider text-ink-primary">
                7-Day Solar Flux (F10.7) &amp; Geomagnetic Kp Index
              </div>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.timeline}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                    <XAxis
                      dataKey="day_offset"
                      tickFormatter={(v) => `D+${v}`}
                      tick={{ fill: '#8b97b3', fontSize: 10 }}
                    />
                    <YAxis yAxisId="left" tick={{ fill: '#f59e0b', fontSize: 10 }} width={40} />
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      domain={[0, 9]}
                      tick={{ fill: '#ef4444', fontSize: 10 }}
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
                    <Line
                      yAxisId="left"
                      type="monotone"
                      dataKey="f107"
                      name="Solar Flux F10.7 (sfu)"
                      stroke="#f59e0b"
                      strokeWidth={2}
                      dot={false}
                    />
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="kp_index"
                      name="Kp Index"
                      stroke="#e4002b"
                      strokeWidth={2}
                      dot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="glass-panel rounded p-4">
              <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-primary">
                <TrendingDown className="h-4 w-4 text-[#e4002b]" />
                30-Day Altitude Decay: {data.satellite_name}
              </div>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.orbit_decay}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                    <XAxis
                      dataKey="day"
                      tickFormatter={(d) => `Day ${d}`}
                      tick={{ fill: '#8b97b3', fontSize: 10 }}
                    />
                    <YAxis
                      domain={['auto', 'auto']}
                      tick={{ fill: '#8b97b3', fontSize: 10 }}
                      width={52}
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
                    <Line
                      type="monotone"
                      dataKey="nominal_alt_km"
                      name="Quiet Solar (km)"
                      stroke="#1c64f2"
                      strokeWidth={2}
                      dot={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="storm_alt_km"
                      name="Storm Drag (km)"
                      stroke="#e4002b"
                      strokeWidth={2.4}
                      dot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  )
}

function MetricCard({ label, value, accent }: { label: string; value: string; accent: string }) {
  return (
    <div className="glass-panel rounded p-4">
      <div className="text-[11px] uppercase tracking-wider text-ink-muted">{label}</div>
      <div className={`mt-1 font-mono-telemetry text-xl font-bold ${accent}`}>{value}</div>
    </div>
  )
}
