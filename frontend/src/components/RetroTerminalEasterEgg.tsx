import { Terminal, X } from 'lucide-react'
import type { CatalogObject } from '../api/types'
import { useAppStore } from '../store/useAppStore'

export function RetroTerminalEasterEgg({
  open,
  onClose,
  objects,
}: {
  open: boolean
  onClose: () => void
  objects: CatalogObject[]
}) {
  const simTimeMs = useAppStore((s) => s.simTimeMs)
  const fps = useAppStore((s) => s.fps)

  if (!open) return null

  const iss = objects.find((o) => o.name.includes('ISS'))
  const utc = new Date(simTimeMs).toISOString()

  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/85 p-6 font-mono text-emerald-400">
      <div className="w-full max-w-2xl rounded-xl border-2 border-emerald-500/60 bg-[#020b04] p-6 shadow-[0_0_40px_rgba(16,185,129,0.25)]">
        <div className="flex items-center justify-between border-b border-emerald-500/30 pb-3">
          <div className="flex items-center gap-2 text-sm font-bold tracking-widest">
            <Terminal className="h-4 w-4" />
            ASTRAEUS-1974 // RETRO TELEMETRY CONSOLE
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 rounded border border-emerald-500/40 px-2 py-1 text-xs hover:bg-emerald-500/20"
          >
            <X className="h-3.5 w-3.5" />
            EXIT
          </button>
        </div>

        <pre className="mt-4 overflow-x-auto text-xs leading-relaxed text-emerald-300">
          {`SYSTEM:     ASTRAGUARD-MAINFRAME-01 (OFFLINE SGP4 KERNEL)
EPOCH UTC:  ${utc}
FRAME RATE: ${fps} HZ
CATALOG:    ${objects.length} TRACKED BODIES (${objects.filter((o) => o.category === 'satellite').length} PAYLOADS / ${objects.filter((o) => o.category === 'debris').length} DEBRIS)
PRIMARY:    ${iss ? `${iss.name} [ALT ${iss.altitude_km} KM | INC ${iss.inclination_deg} DEG | VEL ${iss.velocity_kms} KM/S]` : 'LINKING...'}
STATUS:     ALL TELEMETRY SUBSYSTEMS NOMINAL // KONAMI OVERRIDE ACTIVE`}
        </pre>
      </div>
    </div>
  )
}
