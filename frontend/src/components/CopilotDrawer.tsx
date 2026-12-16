import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useMutation } from '@tanstack/react-query'
import { Bot, Mic, MicOff, Send, Volume2, VolumeX, X } from 'lucide-react'
import { queryCopilot, synthesizeNeerjaTts } from '../api/client'
import type { ConjunctionEvent, OrbitTypeInput } from '../api/types'
import { type GlobeLayers, type SimSpeed, useAppStore } from '../store/useAppStore'

interface ChatMsg {
  id: string
  role: 'user' | 'assistant'
  text: string
  actionSummary?: string
}

const SUGGESTED_PROMPTS = [
  'Show the riskiest conjunction',
  'Plan a 550 km sun-synchronous orbit for a 400 kg payload',
  'Simulate a breakup at 800 km',
  'What is the risk of the ISS this week?',
  'Check space weather storm impact',
  'Next ISS pass over Bengaluru',
  'Switch to night mode',
]

interface SpeechRecognitionInstance {
  continuous: boolean
  interimResults: boolean
  lang: string
  onresult:
    | ((ev: {
        results: ArrayLike<{ isFinal?: boolean; [idx: number]: { transcript: string } }>
      }) => void)
    | null
  onerror: (() => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
}

function speakLocalFallback(text: string) {
  if (!('speechSynthesis' in window)) return
  window.speechSynthesis.cancel()
  const utter = new SpeechSynthesisUtterance(text)
  const voices = window.speechSynthesis.getVoices()
  const preferred =
    voices.find((v) => /neerja/i.test(v.name)) ??
    voices.find((v) => v.lang.toLowerCase() === 'en-in' && /tara|lekha|veena|isha/i.test(v.name)) ??
    voices.find((v) => v.lang.toLowerCase().startsWith('en-in')) ??
    voices.find((v) => v.lang.toLowerCase().startsWith('en'))
  if (preferred) utter.voice = preferred
  utter.rate = 1.03
  window.speechSynthesis.speak(utter)
}

export function CopilotDrawer() {
  const location = useLocation()
  const navigate = useNavigate()

  const copilotOpen = useAppStore((s) => s.copilotOpen)
  const setCopilotOpen = useAppStore((s) => s.setCopilotOpen)
  const setLayer = useAppStore((s) => s.setLayer)
  const setMajorDebrisOnly = useAppStore((s) => s.setMajorDebrisOnly)
  const setSpeed = useAppStore((s) => s.setSpeed)
  const setIsPlaying = useAppStore((s) => s.setIsPlaying)
  const selectAndTrackObject = useAppStore((s) => s.selectAndTrackObject)
  const setTrackingObjectId = useAppStore((s) => s.setTrackingObjectId)
  const focusGroundStation = useAppStore((s) => s.focusGroundStation)
  const setThemeMode = useAppStore((s) => s.setThemeMode)
  const jumpToEpochNow = useAppStore((s) => s.jumpToEpochNow)
  const toggleDirection = useAppStore((s) => s.toggleDirection)
  const startEvaluatorTour = useAppStore((s) => s.startEvaluatorTour)
  const triggerConjunctionFlyTo = useAppStore((s) => s.triggerConjunctionFlyTo)
  const setAvoidanceConjunctionId = useAppStore((s) => s.setAvoidanceConjunctionId)
  const setPlannerPreset = useAppStore((s) => s.setPlannerPreset)
  const setKesslerPreset = useAppStore((s) => s.setKesslerPreset)

  const [input, setInput] = useState('')
  const [interimTranscript, setInterimTranscript] = useState('')
  const [speakReplies, setSpeakReplies] = useState(true)
  const [listening, setListening] = useState(false)
  const [speakingNow, setSpeakingNow] = useState(false)
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'ASTRAEUS Flight Assistant (Neerja Voice) online. Request conjunction screening, mission optimization, Kessler breakups, or viewport changes.',
    },
  ])

  const endRef = useRef<HTMLDivElement>(null)
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null)
  const activeAudioRef = useRef<HTMLAudioElement | null>(null)
  const activeBlobUrlRef = useRef<string | null>(null)

  const stopAllAudio = () => {
    if (activeAudioRef.current) {
      activeAudioRef.current.pause()
      activeAudioRef.current = null
    }
    if (activeBlobUrlRef.current) {
      URL.revokeObjectURL(activeBlobUrlRef.current)
      activeBlobUrlRef.current = null
    }
    if ('speechSynthesis' in window) window.speechSynthesis.cancel()
    setSpeakingNow(false)
  }

  useEffect(() => {
    return () => stopAllAudio()
  }, [])

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, copilotOpen])

  const playNeerjaVoice = async (text: string) => {
    stopAllAudio()
    setSpeakingNow(true)
    try {
      const blob = await synthesizeNeerjaTts(text)
      const url = URL.createObjectURL(blob)
      activeBlobUrlRef.current = url
      const audio = new Audio(url)
      activeAudioRef.current = audio
      audio.onended = () => {
        setSpeakingNow(false)
        if (activeBlobUrlRef.current === url) {
          URL.revokeObjectURL(url)
          activeBlobUrlRef.current = null
        }
      }
      audio.onerror = () => {
        setSpeakingNow(false)
        speakLocalFallback(text)
      }
      await audio.play()
    } catch {
      setSpeakingNow(false)
      speakLocalFallback(text)
    }
  }

  const copilotMutation = useMutation({
    mutationFn: (text: string) => queryCopilot(text, location.pathname),
    onSuccess: (res) => {
      const actionTags: string[] = []
      for (const act of res.actions) {
        if (act.type === 'set_layer' && act.params.layer) {
          setLayer(act.params.layer as keyof GlobeLayers, Boolean(act.params.value))
          if (location.pathname === '/') navigate('/control')
          actionTags.push(`Layer ${String(act.params.layer)} -> ${String(act.params.value)}`)
        } else if (act.type === 'set_debris_filter') {
          const majorOnly = Boolean(act.params.majorOnly)
          setMajorDebrisOnly(majorOnly)
          if (location.pathname === '/') navigate('/control')
          actionTags.push(majorOnly ? 'Major Debris Only' : 'All 3,000 Debris')
        } else if (act.type === 'set_speed' && act.params.speed) {
          setSpeed(act.params.speed as SimSpeed)
          actionTags.push(`Speed ${String(act.params.speed)}x`)
        } else if (act.type === 'set_playing') {
          setIsPlaying(Boolean(act.params.playing))
          actionTags.push(act.params.playing ? 'Resumed' : 'Paused')
        } else if (act.type === 'set_theme' && act.params.mode) {
          const mode = String(act.params.mode) === 'light' ? 'light' : 'dark'
          setThemeMode(mode)
          actionTags.push(`Theme ${mode}`)
        } else if (act.type === 'set_direction') {
          toggleDirection()
          actionTags.push('Reversed Time')
        } else if (act.type === 'jump_to_now') {
          jumpToEpochNow()
          actionTags.push('Reset to Epoch')
        } else if (act.type === 'stop_tracking') {
          setTrackingObjectId(null)
          actionTags.push('Focused Earth')
        } else if (act.type === 'start_tour') {
          startEvaluatorTour()
          actionTags.push('Started Evaluator Tour')
        } else if (act.type === 'focus_conjunction' && act.params.conjunction) {
          triggerConjunctionFlyTo(act.params.conjunction as ConjunctionEvent)
          if (act.route && location.pathname !== act.route) navigate(act.route)
          actionTags.push('Focused Conjunction')
        } else if (act.type === 'simulate_impact_vs_avoid') {
          if (act.params.conjunction_id) {
            setAvoidanceConjunctionId(String(act.params.conjunction_id))
          }
          if (location.pathname !== '/avoid') navigate('/avoid')
          actionTags.push('Impact vs. Avoid Sim')
        } else if (act.type === 'run_planner') {
          setPlannerPreset({
            orbit_type: (act.params.orbit_type as OrbitTypeInput) ?? 'SSO',
            target_altitude_km: Number(act.params.target_altitude_km ?? 550),
            target_inclination_deg: Number(act.params.target_inclination_deg ?? 97.6),
            payload_mass_kg: Number(act.params.payload_mass_kg ?? 400),
            auto_run: true,
          })
          if (act.route && location.pathname !== act.route) navigate(act.route)
          actionTags.push('Launched Planner Optimizer')
        } else if (act.type === 'run_kessler') {
          setKesslerPreset({
            altitude_km: Number(act.params.altitude_km ?? 800),
            initial_fragments: Number(act.params.initial_fragments ?? 1500),
            auto_trigger: true,
          })
          if (act.route && location.pathname !== act.route) navigate(act.route)
          actionTags.push('Triggered Kessler Sim')
        } else if (act.type === 'focus_object' && act.params.object_id) {
          const oid = String(act.params.object_id)
          selectAndTrackObject(oid)
          if (act.route && location.pathname !== act.route) navigate(act.route)
          actionTags.push(`Focusing & Tracking ${oid}`)
        } else if (act.type === 'focus_ground_station' && act.params.name) {
          focusGroundStation({
            name: String(act.params.name),
            lat: Number(act.params.lat ?? 0),
            lon: Number(act.params.lon ?? 0),
          })
          if (act.route && location.pathname !== act.route && location.pathname !== '/stations') {
            navigate(act.route)
          }
          actionTags.push(`Rotated to ${String(act.params.name)}`)
        } else if (act.type === 'navigate' && act.route) {
          navigate(act.route)
          actionTags.push(`Navigated to ${act.route}`)
        }
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: res.reply,
          actionSummary: actionTags.length > 0 ? actionTags.join(' • ') : undefined,
        },
      ])

      if (speakReplies) {
        void playNeerjaVoice(res.reply)
      }
    },
  })

  const sendPrompt = (text: string) => {
    const trimmed = text.trim()
    if (!trimmed) return
    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: 'user', text: trimmed }])
    setInput('')
    copilotMutation.mutate(trimmed)
  }

  const toggleVoiceInput = () => {
    if (listening) {
      recognitionRef.current?.stop()
      setListening(false)
      return
    }
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance
    }
    const SpeechRec = win.SpeechRecognition ?? win.webkitSpeechRecognition
    if (!SpeechRec) {
      setMessages((prev) => [
        ...prev,
        {
          id: `sys-${Date.now()}`,
          role: 'assistant',
          text: 'Speech Recognition is not enabled in this browser. Type your command below and Neerja will respond aloud.',
        },
      ])
      return
    }
    const rec = new SpeechRec()
    rec.continuous = false
    rec.interimResults = true
    rec.lang = 'en-IN'
    rec.onresult = (ev) => {
      const res = ev.results?.[0]
      const transcript = res?.[0]?.transcript ?? ''
      if (res?.isFinal) {
        setInterimTranscript('')
        if (transcript) sendPrompt(transcript)
      } else {
        setInterimTranscript(transcript)
      }
    }
    rec.onerror = () => {
      setInterimTranscript('')
      setListening(false)
    }
    rec.onend = () => {
      setInterimTranscript('')
      setListening(false)
    }
    recognitionRef.current = rec
    setListening(true)
    rec.start()
  }

  if (!copilotOpen) {
    return (
      <button
        type="button"
        onClick={() => setCopilotOpen(true)}
        aria-label="Open Flight Assistant"
        className="fixed bottom-5 right-5 z-40 flex items-center gap-2 rounded border border-white/25 bg-[#0b0d12] px-4 py-2.5 text-xs font-semibold text-white shadow-lg transition hover:border-[#e4002b] hover:bg-[#14171f]"
      >
        <span className="h-2 w-2 rounded-full bg-[#e4002b]" />
        <Bot className="h-4 w-4 text-white" />
        Flight Assistant
      </button>
    )
  }

  return (
    <div
      role="dialog"
      aria-label="ASTRAEUS Flight Assistant"
      className="fixed bottom-5 right-5 z-50 flex h-[510px] w-[370px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded border border-white/20 bg-[#0b0d12] shadow-2xl"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-white/15 bg-black px-4 py-3">
        <div className="flex items-center gap-2">
          <span
            className={`h-2 w-2 rounded-full ${
              speakingNow ? 'animate-pulse bg-[#e4002b]' : 'bg-[#2e8540]'
            }`}
          />
          <span className="font-mono-telemetry text-[11px] font-medium uppercase tracking-widest text-white">
            FLIGHT ASSISTANT // NEERJA
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          {speakingNow && (
            <button
              type="button"
              onClick={stopAllAudio}
              title="Stop Neerja audio"
              className="inline-flex items-center gap-1.5 rounded border border-[#e4002b] bg-[#e4002b]/20 px-2 py-1 font-mono-telemetry text-[10px] font-semibold text-white"
            >
              <span className="flex h-2.5 items-end gap-0.5">
                <span className="h-2 w-0.5 animate-pulse bg-[#e4002b]" />
                <span className="h-2.5 w-0.5 animate-pulse bg-white [animation-delay:120ms]" />
                <span className="h-1.5 w-0.5 animate-pulse bg-[#e4002b] [animation-delay:240ms]" />
              </span>
              STOP
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (speakReplies) stopAllAudio()
              setSpeakReplies(!speakReplies)
            }}
            title={speakReplies ? 'Mute Neerja voice' : 'Enable Neerja voice'}
            className={`inline-flex items-center gap-1 rounded border px-2 py-1 font-mono-telemetry text-[10px] transition ${
              speakReplies
                ? 'border-[#e4002b] bg-[#e4002b]/20 text-white'
                : 'border-white/15 text-[#9aa0a6] hover:text-white'
            }`}
          >
            {speakReplies ? <Volume2 className="h-3 w-3" /> : <VolumeX className="h-3 w-3" />}
            {speakReplies ? 'NEERJA' : 'MUTED'}
          </button>
          <button
            type="button"
            onClick={() => {
              stopAllAudio()
              setCopilotOpen(false)
            }}
            aria-label="Close Flight Assistant"
            className="rounded p-1 text-[#9aa0a6] hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 space-y-3 overflow-y-auto bg-[#0b0d12] p-3.5">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
          >
            <div
              className={`max-w-[88%] rounded border px-3 py-2 text-xs leading-relaxed ${
                m.role === 'user'
                  ? 'border-[#0b3d91] bg-[#0b3d91]/40 text-white'
                  : 'border-white/12 bg-[#14171f] text-[#e8eaed]'
              }`}
            >
              {m.text}
            </div>
            {m.actionSummary && (
              <span className="mt-1 border-l-2 border-[#e4002b] pl-2 font-mono-telemetry text-[10px] text-[#9aa0a6]">
                EXEC: {m.actionSummary}
              </span>
            )}
          </div>
        ))}
        {copilotMutation.isPending && (
          <div className="font-mono-telemetry text-[11px] text-[#9aa0a6]">
            Processing telemetry command...
          </div>
        )}
        {listening && (
          <div className="rounded border border-[#e4002b]/60 bg-[#e4002b]/10 px-2.5 py-1.5 font-mono-telemetry text-[11px] text-white">
            Listening (en-IN): {interimTranscript || 'Speak command...'}
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Suggested Prompts */}
      <div className="flex gap-1.5 overflow-x-auto border-t border-white/12 bg-black px-3 py-2">
        {SUGGESTED_PROMPTS.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => sendPrompt(p)}
            className="shrink-0 rounded border border-white/15 bg-[#14171f] px-2.5 py-1 text-[10px] text-[#d0d6e0] transition hover:border-white/40 hover:text-white"
          >
            {p}
          </button>
        ))}
      </div>

      {/* Input Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          sendPrompt(input)
        }}
        className="flex items-center gap-2 border-t border-white/15 bg-black p-2.5"
      >
        <button
          type="button"
          onClick={toggleVoiceInput}
          title={listening ? 'Stop Voice Input' : 'Voice Command (en-IN)'}
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded border transition ${
            listening
              ? 'border-[#e4002b] bg-[#e4002b] text-white'
              : 'border-white/20 bg-[#14171f] text-[#9aa0a6] hover:text-white'
          }`}
        >
          {listening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
        </button>

        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Command ASTRAEUS..."
          className="flex-1 rounded border border-white/20 bg-[#0b0d12] px-3 py-1.5 text-xs text-white placeholder:text-[#9aa0a6] focus:border-white focus:outline-none"
        />

        <button
          type="submit"
          disabled={!input.trim() || copilotMutation.isPending}
          aria-label="Send message"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-[#e4002b] text-white hover:bg-[#c40025] disabled:opacity-40"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </form>
    </div>
  )
}
