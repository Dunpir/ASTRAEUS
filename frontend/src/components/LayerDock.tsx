import { useState } from 'react'
import { ChevronDown, ChevronUp, Layers, Radio } from 'lucide-react'
import { PRESET_GROUND_STATIONS } from '../lib/orbitalMath'
import { type GlobeLayers, useAppStore } from '../store/useAppStore'

const LAYER_ITEMS: { key: keyof GlobeLayers; label: string; dotColor: string }[] = [
  { key: 'satellites', label: 'Active Satellites', dotColor: 'bg-[#1c64f2]' },
  { key: 'debris', label: 'Debris Cloud (3,000)', dotColor: 'bg-[#fdb81e]' },
  { key: 'orbits', label: 'Selected Orbit Trail', dotColor: 'bg-white' },
  { key: 'allOrbits', label: 'All Satellite Orbits', dotColor: 'bg-[#9aa0a6]' },
  { key: 'groundStations', label: 'Ground Stations', dotColor: 'bg-[#2e8540]' },
  { key: 'riskShells', label: 'Congestion Risk Shells', dotColor: 'bg-[#e4002b]' },
  { key: 'dayNight', label: 'Sun Terminator & Lights', dotColor: 'bg-[#38bdf8]' },
  { key: 'clouds', label: 'Cloud Layer', dotColor: 'bg-slate-200' },
  { key: 'labels', label: 'Object Labels', dotColor: 'bg-white' },
]

export function LayerDock() {
  const [open, setOpen] = useState(true)
  const layers = useAppStore((s) => s.layers)
  const toggleLayer = useAppStore((s) => s.toggleLayer)
  const majorDebrisOnly = useAppStore((s) => s.majorDebrisOnly)
  const setMajorDebrisOnly = useAppStore((s) => s.setMajorDebrisOnly)
  const focusedGroundStation = useAppStore((s) => s.focusedGroundStation)
  const focusGroundStation = useAppStore((s) => s.focusGroundStation)

  return (
    <div className="glass-panel pointer-events-auto w-60 rounded p-3">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex w-full items-center justify-between font-mono-telemetry text-[11px] font-medium uppercase tracking-widest text-white"
      >
        <span className="flex items-center gap-2">
          <Layers className="h-3.5 w-3.5 text-[#e4002b]" />
          Scene Layers
        </span>
        {open ? (
          <ChevronDown className="h-4 w-4 text-[#9aa0a6]" />
        ) : (
          <ChevronUp className="h-4 w-4 text-[#9aa0a6]" />
        )}
      </button>

      {open && (
        <div className="mt-2.5 flex flex-col gap-1">
          {LAYER_ITEMS.map((item) => {
            const active = layers[item.key]
            return (
              <div key={item.key} className="flex flex-col">
                <button
                  type="button"
                  onClick={() => toggleLayer(item.key)}
                  className={`flex items-center justify-between rounded-sm px-2 py-1.5 text-left text-xs transition ${
                    active
                      ? 'bg-white/10 text-white'
                      : 'text-[#9aa0a6] hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <span
                      className={`h-2 w-2 rounded-full ${item.dotColor} ${
                        active ? 'opacity-100' : 'opacity-25'
                      }`}
                    />
                    {item.key === 'debris' && majorDebrisOnly ? 'Major Debris Only' : item.label}
                  </span>
                  <span
                    className={`h-3.5 w-6 rounded-sm p-0.5 transition ${
                      active ? 'bg-[#e4002b]' : 'bg-white/15'
                    }`}
                  >
                    <span
                      className={`block h-2.5 w-2.5 rounded-sm bg-white transition-transform ${
                        active ? 'translate-x-2.5' : 'translate-x-0 opacity-60'
                      }`}
                    />
                  </span>
                </button>
                {item.key === 'debris' && active && (
                  <button
                    type="button"
                    onClick={() => setMajorDebrisOnly(!majorDebrisOnly)}
                    className={`mt-1 ml-3 flex items-center justify-between rounded-sm border px-2 py-1 text-[10px] font-semibold transition ${
                      majorDebrisOnly
                        ? 'border-[#fdb81e]/60 bg-[#fdb81e]/15 text-[#fdb81e]'
                        : 'border-white/10 bg-black/50 text-[#9aa0a6] hover:text-white'
                    }`}
                  >
                    <span>Filter: Major / Big Debris Only</span>
                    <span>{majorDebrisOnly ? 'ON' : 'OFF'}</span>
                  </button>
                )}
              </div>
            )
          })}

          <div className="mt-1.5 border-t border-white/10 pt-2">
            <label className="space-y-1">
              <span className="flex items-center gap-1.5 font-mono-telemetry text-[10px] uppercase tracking-wider text-[#9aa0a6]">
                <Radio className="h-3 w-3 text-[#2e8540]" />
                Fly to Ground Station
              </span>
              <select
                value={focusedGroundStation?.name ?? ''}
                onChange={(e) => {
                  const gs = PRESET_GROUND_STATIONS.find((g) => g.name === e.target.value)
                  if (gs) focusGroundStation(gs)
                }}
                aria-label="Select Ground Station to rotate camera"
                className="w-full rounded-sm border border-white/15 bg-black px-2 py-1.5 text-[11px] text-white"
              >
                <option value="">Select station...</option>
                {PRESET_GROUND_STATIONS.map((gs) => (
                  <option key={gs.id} value={gs.name}>
                    {gs.name} ({gs.agency})
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      )}
    </div>
  )
}
