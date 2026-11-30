import { useEffect, useState } from 'react'
import { NasaInsignia } from './NasaInsignia'

interface SplashScreenProps {
  ready: boolean
}

export function SplashScreen({ ready }: SplashScreenProps) {
  const [progress, setProgress] = useState(18)
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    if (ready) {
      setProgress(100)
      const t = setTimeout(() => setDismissed(true), 320)
      return () => clearTimeout(t)
    }
    const timer = setInterval(() => {
      setProgress((p) => (p < 88 ? p + 9 : p))
    }, 180)
    return () => clearInterval(timer)
  }, [ready])

  if (dismissed) return null

  return (
    <div
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-black transition-opacity duration-300 ${
        ready ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
    >
      <NasaInsignia size={64} />
      <div className="mt-5 text-lg font-bold tracking-[0.32em] text-white">ASTRAEUS</div>
      <div className="mt-1 font-mono-telemetry text-[11px] uppercase tracking-[0.16em] text-[#9aa0a6]">
        INITIALIZING ASTRAGUARD FLIGHT DECK
      </div>

      <div className="mt-6 h-1 w-64 overflow-hidden bg-white/15">
        <div
          className="h-full bg-[#e4002b] transition-all duration-200"
          style={{ width: `${progress}%` }}
        />
      </div>
      <div className="mt-2 font-mono-telemetry text-[10px] text-[#9aa0a6]">{progress}%</div>
    </div>
  )
}
