import { useEffect, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Compass, MapPin, Radio } from 'lucide-react'
import { predictPasses } from '../api/client'
import type { PassWindow } from '../api/types'
import { AppShell } from '../components/AppShell'
import { useOrbitalData } from '../hooks/useOrbitalPropagation'
import { PRESET_GROUND_STATIONS } from '../lib/orbitalMath'
import { useAppStore } from '../store/useAppStore'
import { AstraeusCanvas } from '../three/AstraeusCanvas'

const TARGET_SATS = [
  { id: 'SAT-25544', name: 'ISS (ZARYA)' },
  { id: 'SAT-48274', name: 'CSS (TIANHE)' },
  { id: 'SAT-20580', name: 'HST (HUBBLE)' },
  { id: 'SAT-40697', name: 'SENTINEL-2A' },
  { id: 'SAT-43013', name: 'NOAA 20 (JPSS-1)' },
]

export function StationsPage() {
  const { catalog, buffer } = useOrbitalData()
  const setCustomStation = useAppStore((s) => s.setCustomStation)
  const focusGroundStation = useAppStore((s) => s.focusGroundStation)

  const [satId, setSatId] = useState('SAT-25544')
  const [stationName, setStationName] = useState(PRESET_GROUND_STATIONS[0].name)
  const [lat, setLat] = useState(PRESET_GROUND_STATIONS[0].lat)
  const [lon, setLon] = useState(PRESET_GROUND_STATIONS[0].lon)
  const [minEl, setMinEl] = useState(10)
  const [selectedPass, setSelectedPass] = useState<PassWindow | null>(null)

  const passMutation = useMutation({
    mutationFn: predictPasses,
    onSuccess: (data) => {
      setSelectedPass(data.passes[0] ?? null)
    },
  })

  useEffect(() => {
    setCustomStation({ name: stationName, lat, lon })
    passMutation.mutate({
      satellite_id: satId,
      station_name: stationName,
      lat_deg: lat,
      lon_deg: lon,
      min_elevation_deg: minEl,
      hours: 24,
    })
    return () => setCustomStation(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [satId, lat, lon, minEl, stationName])

  return (
    <AppShell objects={catalog?.objects ?? []} isBackendOnline={!passMutation.isError}>
      <div className="grid h-full w-full grid-cols-1 overflow-hidden bg-black lg:grid-cols-12">
        {/* Left Interactive Click-on-Globe Station Placer */}
        <div className="relative h-[380px] border-b border-white/10 lg:col-span-6 lg:h-full lg:border-b-0 lg:border-r">
          <AstraeusCanvas
            mode="control"
            buffer={buffer}
            interactive
            onGlobeClick={(clickLat, clickLon) => {
              setStationName(`Custom (${clickLat.toFixed(1)}°, ${clickLon.toFixed(1)}°)`)
              setLat(clickLat)
              setLon(clickLon)
            }}
          />

          <div className="glass-panel pointer-events-none absolute left-4 top-4 flex items-center gap-2 rounded px-3.5 py-2 text-xs">
            <MapPin className="h-4 w-4 text-[#e4002b]" />
            <span className="text-ink-primary">
              Click anywhere on Earth to place a ground station
            </span>
          </div>
        </div>

        {/* Right Station Presets, Pass Table & Polar Sky Plot */}
        <div className="flex h-full flex-col gap-4 overflow-y-auto p-4 lg:col-span-6">
          <div className="glass-panel space-y-3 rounded p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h1 className="flex items-center gap-2 text-base font-bold text-ink-primary">
                  <Radio className="h-5 w-5 text-emerald-400" />
                  Ground Stations &amp; Pass Predictor
                </h1>
                <p className="font-mono-telemetry text-[11px] text-white">
                  Active: {stationName} ({lat.toFixed(2)}°, {lon.toFixed(2)}°)
                </p>
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={satId}
                  onChange={(e) => setSatId(e.target.value)}
                  className="rounded-sm border border-white/10 bg-black px-2.5 py-1.5 text-xs text-ink-primary"
                >
                  {TARGET_SATS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <select
                  value={minEl}
                  onChange={(e) => setMinEl(Number(e.target.value))}
                  aria-label="Minimum Elevation"
                  className="rounded-sm border border-white/10 bg-black px-2 py-1.5 font-mono-telemetry text-xs text-ink-primary"
                >
                  <option value={5}>Min 5°</option>
                  <option value={10}>Min 10°</option>
                  <option value={20}>Min 20°</option>
                </select>
              </div>
            </div>

            {/* 10 Preset Stations */}
            <div className="flex flex-wrap gap-1.5">
              {PRESET_GROUND_STATIONS.map((gs) => (
                <button
                  key={gs.id}
                  type="button"
                  onClick={() => {
                    setStationName(gs.name)
                    setLat(gs.lat)
                    setLon(gs.lon)
                    focusGroundStation(gs)
                  }}
                  className={`rounded-sm border px-2.5 py-1 text-[11px] transition ${
                    stationName === gs.name
                      ? 'neon-border-active bg-[#0b3d91]/60 text-white'
                      : 'border-white/10 bg-white/5 text-ink-muted hover:text-ink-primary'
                  }`}
                >
                  {gs.name}
                </button>
              ))}
            </div>
          </div>

          {/* Polar Sky Plot + Pass Schedule */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
            <div className="glass-panel flex flex-col items-center justify-center rounded p-4 xl:col-span-5">
              <div className="mb-2 flex items-center gap-1.5 self-start text-xs font-semibold uppercase tracking-wider text-ink-primary">
                <Compass className="h-4 w-4 text-[#e4002b]" />
                Polar Sky Plot
              </div>
              <PolarSkyPlot pass={selectedPass} />
            </div>

            <div className="glass-panel flex flex-col overflow-hidden rounded xl:col-span-7">
              <div className="border-b border-white/10 px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-ink-primary">
                24-Hour Pass Windows ({passMutation.data?.passes.length ?? 0})
              </div>
              <div className="max-h-72 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-white/10 text-[10px] uppercase text-ink-muted">
                    <tr>
                      <th className="px-3 py-2">AOS (UTC)</th>
                      <th className="px-3 py-2">LOS (UTC)</th>
                      <th className="px-3 py-2">Max El</th>
                      <th className="px-3 py-2">Dur</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 font-mono-telemetry text-[11px]">
                    {(passMutation.data?.passes ?? []).map((p) => {
                      const active = selectedPass?.aos_utc === p.aos_utc
                      return (
                        <tr
                          key={p.aos_utc}
                          onClick={() => setSelectedPass(p)}
                          className={`cursor-pointer transition ${
                            active ? 'bg-[#0b3d91]/60 text-white' : 'hover:bg-white/5'
                          }`}
                        >
                          <td className="px-3 py-2">{p.aos_utc.slice(11, 19)}</td>
                          <td className="px-3 py-2">{p.los_utc.slice(11, 19)}</td>
                          <td className="px-3 py-2 text-emerald-300">{p.max_elevation_deg}°</td>
                          <td className="px-3 py-2">{p.duration_min}m</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
                {passMutation.data && passMutation.data.passes.length === 0 && (
                  <div className="p-4 text-center text-xs text-ink-muted">
                    No passes above {minEl}° in this 24-hour window.
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  )
}

function PolarSkyPlot({ pass }: { pass: PassWindow | null }) {
  const size = 210
  const cx = size / 2
  const cy = size / 2
  const maxR = 82

  const toXY = (azDeg: number, elDeg: number) => {
    const r = ((90 - Math.max(0, Math.min(90, elDeg))) / 90) * maxR
    const rad = ((azDeg - 90) * Math.PI) / 180
    return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) }
  }

  const polyPoints = pass
    ? pass.sky_track
        .map((pt) => {
          const { x, y } = toXY(pt.azimuth_deg, pt.elevation_deg)
          return `${x.toFixed(1)},${y.toFixed(1)}`
        })
        .join(' ')
    : ''

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="overflow-visible">
      {[maxR, maxR * 0.66, maxR * 0.33].map((r, i) => (
        <circle
          key={i}
          cx={cx}
          cy={cy}
          r={r}
          fill="none"
          stroke="rgba(255,255,255,0.12)"
          strokeDasharray={i > 0 ? '3 3' : undefined}
        />
      ))}
      <line x1={cx - maxR} y1={cy} x2={cx + maxR} y2={cy} stroke="rgba(255,255,255,0.1)" />
      <line x1={cx} y1={cy - maxR} x2={cx} y2={cy + maxR} stroke="rgba(255,255,255,0.1)" />
      <text x={cx} y={cy - maxR - 6} textAnchor="middle" fill="#8b97b3" fontSize="10">
        N
      </text>
      <text x={cx + maxR + 8} y={cy + 3} textAnchor="middle" fill="#8b97b3" fontSize="10">
        E
      </text>
      <text x={cx} y={cy + maxR + 13} textAnchor="middle" fill="#8b97b3" fontSize="10">
        S
      </text>
      <text x={cx - maxR - 9} y={cy + 3} textAnchor="middle" fill="#8b97b3" fontSize="10">
        W
      </text>

      {pass && polyPoints && (
        <>
          <polyline
            points={polyPoints}
            fill="none"
            stroke="#1c64f2"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          {pass.sky_track[0] && (
            <circle
              cx={toXY(pass.sky_track[0].azimuth_deg, pass.sky_track[0].elevation_deg).x}
              cy={toXY(pass.sky_track[0].azimuth_deg, pass.sky_track[0].elevation_deg).y}
              r={4}
              fill="#34d399"
            />
          )}
          {pass.sky_track[pass.sky_track.length - 1] && (
            <circle
              cx={
                toXY(
                  pass.sky_track[pass.sky_track.length - 1].azimuth_deg,
                  pass.sky_track[pass.sky_track.length - 1].elevation_deg
                ).x
              }
              cy={
                toXY(
                  pass.sky_track[pass.sky_track.length - 1].azimuth_deg,
                  pass.sky_track[pass.sky_track.length - 1].elevation_deg
                ).y
              }
              r={4}
              fill="#f59e0b"
            />
          )}
        </>
      )}
    </svg>
  )
}
