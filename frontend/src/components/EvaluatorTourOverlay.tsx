import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Pause, Play, Volume2, VolumeX, X } from 'lucide-react'
import { fetchConjunctions, synthesizeNeerjaTts } from '../api/client'
import { useAppStore } from '../store/useAppStore'

interface TourStop {
  route: string
  title: string
  summary: string
  narration: string
}

const TOUR_STOPS: TourStop[] = [
  {
    route: '/control',
    title: 'Global Orbital Traffic & Ground Track',
    summary: 'Live SGP4 propagation of 156 satellites & 3,000 debris fragments with nadir beam.',
    narration:
      'Stop 1 of 5. ASTRAEUS tracks over 3,150 satellites and orbital debris fragments in real time using SGP4 propagation, displaying nadir beams, ground tracks, and sensor footprints.',
  },
  {
    route: '/conjunctions',
    title: 'ML Conjunction Screening & SHAP',
    summary:
      '2D Foster collision probability, Monte Carlo confidence intervals, and explainable risk.',
    narration:
      'Stop 2 of 5. Close approaches are ranked by a Gradient Boosted classifier trained on two-dimensional Foster collision integrals, with Monte Carlo confidence bounds and SHAP feature explanations.',
  },
  {
    route: '/avoid',
    title: 'Without vs. With ASTRAEUS Split Sim',
    summary: 'Side-by-side 3D comparison: unmitigated destruction vs. PPO RL thruster avoidance.',
    narration:
      'Stop 3 of 5. Our side-by-side 3D comparison contrasts an unmitigated orbital strike destroying the spacecraft on the left against a PPO reinforcement learning burn clearing the debris corridor on the right.',
  },
  {
    route: '/kessler',
    title: 'Kessler Cascade Simulator',
    summary: 'NASA breakup velocity spread, J2 precession shear, and Active Debris Removal.',
    narration:
      'Stop 4 of 5. The Kessler Simulator propagates fragmentation cascades with J2 orbital shear dispersion and demonstrates how Active Debris Removal flattens the secondary collision curve.',
  },
  {
    route: '/planner',
    title: 'Pareto Orbit Optimizer & PDF Report',
    summary: 'NSGA-II multi-objective launch window selection and 25-year deorbit compliance.',
    narration:
      'Stop 5 of 5. Finally, the Multi-Objective Mission Planner optimizes collision risk, fuel cost, and 25-year sustainability compliance, exporting a complete Mission Safety PDF report.',
  },
]

export function EvaluatorTourOverlay() {
  const location = useLocation()
  const navigate = useNavigate()
  const active = useAppStore((s) => s.evaluatorTourActive)
  const step = useAppStore((s) => s.evaluatorTourStep)
  const voice = useAppStore((s) => s.evaluatorTourVoice)
  const setStep = useAppStore((s) => s.setEvaluatorTourStep)
  const setVoice = useAppStore((s) => s.setEvaluatorTourVoice)
  const stopTour = useAppStore((s) => s.stopEvaluatorTour)

  const [autoAdvance, setAutoAdvance] = useState(true)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const blobUrlRef = useRef<string | null>(null)

  const stopSpeech = () => {
    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current = null
    }
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current)
      blobUrlRef.current = null
    }
    if ('speechSynthesis' in window) window.speechSynthesis.cancel()
  }

  useEffect(() => {
    if (!active) {
      stopSpeech()
      return
    }
    const stop = TOUR_STOPS[step]
    if (!stop) return

    if (location.pathname !== stop.route) {
      navigate(stop.route)
    }

    // Apply stop-specific scene actions cleanly
    const st = useAppStore.getState()
    if (step === 0) {
      st.setSelectedObjectId('SAT-25544')
      st.setTrackingObjectId('SAT-25544')
      st.setSpeed(100)
      st.setIsPlaying(true)
    } else if (step === 1) {
      fetchConjunctions(12, 10)
        .then((res) => {
          if (res.events[0] && useAppStore.getState().evaluatorTourActive) {
            useAppStore.getState().triggerConjunctionFlyTo(res.events[0])
          }
        })
        .catch(() => {})
    } else if (step === 3) {
      st.setKesslerPreset({ altitude_km: 780, initial_fragments: 1400, auto_trigger: true })
    } else if (step === 4) {
      st.setPlannerPreset({
        orbit_type: 'SSO',
        target_altitude_km: 560,
        target_inclination_deg: 97.6,
        payload_mass_kg: 420,
        auto_run: true,
      })
    }

    let cancelled = false
    stopSpeech()
    if (voice) {
      synthesizeNeerjaTts(stop.narration)
        .then((blob) => {
          if (cancelled || !useAppStore.getState().evaluatorTourActive) return
          const url = URL.createObjectURL(blob)
          blobUrlRef.current = url
          const audio = new Audio(url)
          audioRef.current = audio
          void audio.play().catch(() => {})
        })
        .catch(() => {
          if (cancelled || !('speechSynthesis' in window)) return
          const utter = new SpeechSynthesisUtterance(stop.narration)
          utter.rate = 1.04
          window.speechSynthesis.speak(utter)
        })
    }

    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, step, voice])

  useEffect(() => {
    if (!active || !autoAdvance) return undefined
    const timer = setTimeout(() => {
      if (step < TOUR_STOPS.length - 1) {
        setStep(step + 1)
      } else {
        stopTour()
      }
    }, 15000)
    return () => clearTimeout(timer)
  }, [active, autoAdvance, step, setStep, stopTour])

  useEffect(() => stopSpeech, [])

  if (!active) return null
  const current = TOUR_STOPS[step] ?? TOUR_STOPS[0]

  return (
    <div className="pointer-events-auto fixed bottom-4 left-1/2 z-50 w-[min(92vw,720px)] -translate-x-1/2 rounded border border-[#e4002b]/65 bg-black/95 px-4 py-3 shadow-2xl backdrop-blur">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="rounded-sm bg-[#e4002b] px-2 py-0.5 font-mono-telemetry text-[10px] font-bold uppercase text-white">
            Evaluator Tour · {step + 1}/{TOUR_STOPS.length}
          </span>
          <span className="text-xs font-bold text-white">{current.title}</span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setVoice(!voice)}
            title={voice ? 'Mute Neerja Narration' : 'Unmute Neerja Narration'}
            className="rounded-sm border border-white/20 bg-[#0b0d12] p-1.5 text-white hover:border-white/45"
          >
            {voice ? (
              <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <VolumeX className="h-3.5 w-3.5 text-[#9aa0a6]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setAutoAdvance((v) => !v)}
            title={autoAdvance ? 'Pause Auto-Advance' : 'Resume Auto-Advance'}
            className="inline-flex items-center gap-1 rounded-sm border border-white/20 bg-[#0b0d12] px-2 py-1 text-[10px] font-semibold text-white hover:border-white/45"
          >
            {autoAdvance ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
            {autoAdvance ? 'Auto' : 'Manual'}
          </button>

          <button
            type="button"
            disabled={step === 0}
            onClick={() => setStep(step - 1)}
            aria-label="Previous tour stop"
            className="rounded-sm border border-white/20 bg-[#0b0d12] p-1 text-white disabled:opacity-35"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => (step < TOUR_STOPS.length - 1 ? setStep(step + 1) : stopTour())}
            aria-label="Next tour stop"
            className="inline-flex items-center gap-0.5 rounded-sm bg-[#0b3d91] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#105bd8]"
          >
            {step < TOUR_STOPS.length - 1 ? 'Next' : 'Finish'}
            <ChevronRight className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => {
              stopSpeech()
              stopTour()
            }}
            aria-label="Close Evaluator Tour"
            className="rounded-sm p-1 text-[#9aa0a6] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <p className="mt-1.5 text-[11px] text-[#9aa0a6]">{current.summary}</p>
    </div>
  )
}
