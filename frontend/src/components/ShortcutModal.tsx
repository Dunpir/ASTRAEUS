import { Keyboard, X } from 'lucide-react'

const SHORTCUTS = [
  { key: 'Space', desc: 'Play / Pause orbital simulation clock' },
  { key: '[ / ]', desc: 'Decrease / Increase simulation speed (1x – 10,000x)' },
  { key: '/', desc: 'Focus satellite & NORAD catalog search' },
  { key: 'C', desc: 'Toggle AI Mission Copilot drawer' },
  { key: 'G', desc: 'Focus Globe (clear object tracking & reset target)' },
  { key: '?', desc: 'Open or close this keyboard shortcut reference' },
  { key: '↑↑↓↓←→←→BA', desc: 'Unlock retro mission control terminal' },
]

export function ShortcutModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null

  return (
    <div
      role="dialog"
      aria-label="Keyboard Shortcuts"
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="glass-elevated w-full max-w-md rounded p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2 text-sm font-bold text-ink-primary">
            <Keyboard className="h-4 w-4 text-[#e4002b]" />
            Flight Deck Shortcuts
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shortcuts"
            className="rounded-sm p-1 text-ink-muted hover:text-ink-primary"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 space-y-2">
          {SHORTCUTS.map((s) => (
            <div
              key={s.key}
              className="flex items-center justify-between gap-4 rounded-sm border border-white/5 bg-black/60 px-3 py-2 text-xs"
            >
              <span className="text-ink-muted">{s.desc}</span>
              <kbd className="shrink-0 rounded border border-white/25 bg-[#0b3d91]/30 px-2 py-0.5 font-mono-telemetry text-[11px] font-semibold text-white">
                {s.key}
              </kbd>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
