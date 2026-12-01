import { Pause, Play, Rewind, RotateCcw } from 'lucide-react'
import { EPOCH_START_MS, type SimSpeed, useAppStore } from '../store/useAppStore'

const SPEEDS: SimSpeed[] = [1, 10, 100, 1000, 10000]
const SCRUB_SPAN_MIN = 45

export function TimeControlBar() {
  const simTimeMs = useAppStore((s) => s.simTimeMs)
  const isPlaying = useAppStore((s) => s.isPlaying)
  const speed = useAppStore((s) => s.speed)
  const direction = useAppStore((s) => s.direction)
  const togglePlay = useAppStore((s) => s.togglePlay)
  const setSpeed = useAppStore((s) => s.setSpeed)
  const toggleDirection = useAppStore((s) => s.toggleDirection)
  const jumpToEpochNow = useAppStore((s) => s.jumpToEpochNow)
  const setSimTimeMs = useAppStore((s) => s.setSimTimeMs)

  const offsetMin = (simTimeMs - EPOCH_START_MS) / 60000
  const clampedOffset = Math.max(-SCRUB_SPAN_MIN, Math.min(SCRUB_SPAN_MIN, offsetMin))

  return (
    <div className="glass-panel pointer-events-auto flex flex-col gap-2 rounded px-4 py-2.5 sm:flex-row sm:items-center sm:gap-4">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={toggleDirection}
          title={direction < 0 ? 'Reverse Time Active' : 'Switch to Reverse Time'}
          aria-label="Toggle reverse time"
          className={`flex h-8 w-8 items-center justify-center rounded-sm border text-xs transition ${
            direction < 0
              ? 'border-[#e4002b] bg-[#e4002b]/20 text-white'
              : 'border-white/20 bg-black text-[#9aa0a6] hover:text-white'
          }`}
        >
          <Rewind className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={togglePlay}
          title={isPlaying ? 'Pause Simulation (Space)' : 'Play Simulation (Space)'}
          aria-label={isPlaying ? 'Pause simulation' : 'Play simulation'}
          className="flex h-8 w-8 items-center justify-center rounded-sm bg-[#e4002b] text-white transition hover:bg-[#c40025]"
        >
          {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
        </button>

        <button
          type="button"
          onClick={jumpToEpochNow}
          title="Jump to Epoch Now"
          className="ml-1 flex h-8 items-center gap-1 rounded-sm border border-white/20 bg-black px-2.5 text-[11px] font-semibold text-white transition hover:border-white"
        >
          <RotateCcw className="h-3 w-3" />
          Now
        </button>
      </div>

      <div className="flex items-center gap-1 rounded-sm border border-white/15 bg-black p-0.5">
        {SPEEDS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setSpeed(s)}
            className={`rounded-sm px-2 py-1 font-mono-telemetry text-[11px] font-medium transition ${
              speed === s ? 'bg-[#0b3d91] text-white' : 'text-[#9aa0a6] hover:text-white'
            }`}
          >
            {s}x
          </button>
        ))}
      </div>

      <div className="flex min-w-[180px] flex-1 items-center gap-2.5">
        <span className="font-mono-telemetry text-[10px] text-[#9aa0a6]">-45m</span>
        <input
          type="range"
          min={-SCRUB_SPAN_MIN}
          max={SCRUB_SPAN_MIN}
          step={0.5}
          value={clampedOffset}
          onChange={(e) => setSimTimeMs(EPOCH_START_MS + Number(e.target.value) * 60000)}
          aria-label="UTC Timeline Scrubber"
          className="h-1 flex-1 cursor-pointer appearance-none bg-white/20 accent-[#e4002b]"
        />
        <span className="font-mono-telemetry text-[10px] text-[#9aa0a6]">+45m</span>
        <span className="hidden w-16 text-right font-mono-telemetry text-[11px] text-white lg:inline">
          {offsetMin >= 0 ? '+' : ''}
          {offsetMin.toFixed(1)}m
        </span>
      </div>
    </div>
  )
}
