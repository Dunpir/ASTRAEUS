import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  Activity,
  BookmarkCheck,
  Bot,
  ChevronRight,
  Cpu,
  Flame,
  Globe2,
  Home,
  Info,
  Keyboard,
  PanelRightClose,
  PanelRightOpen,
  Radio,
  Rocket,
  Search,
  Settings2,
  ShieldAlert,
  Sparkles,
  Sun,
  Video,
  Waves,
  WifiOff,
  X,
} from 'lucide-react'
import type { CatalogObject } from '../api/types'
import { type SimSpeed, useAppStore } from '../store/useAppStore'
import { CopilotDrawer } from './CopilotDrawer'
import { EvaluatorTourOverlay } from './EvaluatorTourOverlay'
import { NasaInsignia } from './NasaInsignia'
import { RetroTerminalEasterEgg } from './RetroTerminalEasterEgg'
import { ShortcutModal } from './ShortcutModal'

interface AppShellProps {
  objects?: CatalogObject[]
  isBackendOnline?: boolean
  children: React.ReactNode
}

const SPEED_LADDER: SimSpeed[] = [1, 10, 100, 1000, 10000]
const KONAMI_SEQ = [
  'ArrowUp',
  'ArrowUp',
  'ArrowDown',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'ArrowLeft',
  'ArrowRight',
  'b',
  'a',
]

export function AppShell({ objects = [], isBackendOnline = true, children }: AppShellProps) {
  const location = useLocation()
  const navigate = useNavigate()
  const simTimeMs = useAppStore((s) => s.simTimeMs)
  const speed = useAppStore((s) => s.speed)
  const direction = useAppStore((s) => s.direction)
  const fps = useAppStore((s) => s.fps)
  const rightPanelOpen = useAppStore((s) => s.rightPanelOpen)
  const setRightPanelOpen = useAppStore((s) => s.setRightPanelOpen)
  const searchQuery = useAppStore((s) => s.searchQuery)
  const setSearchQuery = useAppStore((s) => s.setSearchQuery)
  const setSelectedObjectId = useAppStore((s) => s.setSelectedObjectId)
  const setTrackingObjectId = useAppStore((s) => s.setTrackingObjectId)
  const selectAndTrackObject = useAppStore((s) => s.selectAndTrackObject)

  const copilotOpen = useAppStore((s) => s.copilotOpen)
  const setCopilotOpen = useAppStore((s) => s.setCopilotOpen)
  const timeZone = useAppStore((s) => s.timeZone)
  const themeIntensity = useAppStore((s) => s.themeIntensity)
  const evaluatorTourActive = useAppStore((s) => s.evaluatorTourActive)
  const evaluatorTourStep = useAppStore((s) => s.evaluatorTourStep)
  const startEvaluatorTour = useAppStore((s) => s.startEvaluatorTour)
  const stopEvaluatorTour = useAppStore((s) => s.stopEvaluatorTour)

  const [searchFocused, setSearchFocused] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [retroOpen, setRetroOpen] = useState(false)
  const [browserOffline, setBrowserOffline] = useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  )
  const searchInputRef = useRef<HTMLInputElement>(null)
  const konamiIdxRef = useRef(0)

  useEffect(() => {
    const onOnline = () => setBrowserOffline(false)
    const onOffline = () => setBrowserOffline(true)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [])

  // Keyboard shortcuts: /, Space, [, ], C, G, ?, and Konami code
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Konami tracker
      const expected = KONAMI_SEQ[konamiIdxRef.current]
      if (e.key.toLowerCase() === expected.toLowerCase()) {
        konamiIdxRef.current += 1
        if (konamiIdxRef.current === KONAMI_SEQ.length) {
          konamiIdxRef.current = 0
          setRetroOpen((prev) => !prev)
        }
      } else {
        konamiIdxRef.current = 0
      }

      const target = e.target as HTMLElement | null
      const inInput =
        target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable
      if (e.key === '/' && !inInput) {
        e.preventDefault()
        searchInputRef.current?.focus()
      } else if (e.key === ' ' && !inInput) {
        e.preventDefault()
        useAppStore.getState().togglePlay()
      } else if (e.key === '[' && !inInput) {
        const cur = useAppStore.getState().speed
        const pos = SPEED_LADDER.indexOf(cur)
        if (pos > 0) useAppStore.getState().setSpeed(SPEED_LADDER[pos - 1])
      } else if (e.key === ']' && !inInput) {
        const cur = useAppStore.getState().speed
        const pos = SPEED_LADDER.indexOf(cur)
        if (pos >= 0 && pos < SPEED_LADDER.length - 1) {
          useAppStore.getState().setSpeed(SPEED_LADDER[pos + 1])
        }
      } else if ((e.key === 'c' || e.key === 'C') && !inInput) {
        e.preventDefault()
        useAppStore.getState().setCopilotOpen(!useAppStore.getState().copilotOpen)
      } else if ((e.key === 'g' || e.key === 'G') && !inInput) {
        useAppStore.getState().setTrackingObjectId(null)
        useAppStore.getState().setFocusedConjunction(null)
        if (location.pathname !== '/control') navigate('/control')
      } else if (e.key === '?' && !inInput) {
        e.preventDefault()
        setShortcutsOpen((prev) => !prev)
      } else if (e.key === 'Escape') {
        setSearchFocused(false)
        setShortcutsOpen(false)
        setRetroOpen(false)
        searchInputRef.current?.blur()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [location.pathname, navigate])

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return []
    return objects
      .filter(
        (o) =>
          o.name.toLowerCase().includes(q) ||
          String(o.norad_id).includes(q) ||
          o.id.toLowerCase().includes(q)
      )
      .slice(0, 8)
  }, [objects, searchQuery])

  const utcFormatted =
    timeZone === 'local'
      ? new Date(simTimeMs).toLocaleString(undefined, { hour12: false })
      : new Date(simTimeMs).toISOString().replace('T', ' ').slice(0, 19) + ' UTC'

  const navItems = [
    { to: '/', label: 'Mission Overview', icon: Home },
    { to: '/control', label: '3D Mission Control', icon: Globe2 },
    { to: '/conjunctions', label: 'Conjunction Risk & ML', icon: ShieldAlert },
    { to: '/planner', label: 'Mission Planner', icon: Rocket },
    { to: '/kessler', label: 'Kessler Cascade Sim', icon: Flame },
    { to: '/avoid', label: 'RL Avoidance Lab', icon: Cpu },
    { to: '/weather', label: 'Space Weather', icon: Sun },
    { to: '/constellation', label: 'Constellation Designer', icon: Waves },
    { to: '/stations', label: 'Ground Passes', icon: Radio },
    { to: '/telemetry', label: 'Telemetry Anomalies', icon: Activity },
    { to: '/missions', label: 'Saved Missions & PDF', icon: BookmarkCheck },
    { to: '/settings', label: 'Settings', icon: Settings2 },
    { to: '/about', label: 'About & Model Cards', icon: Info },
  ]

  return (
    <div
      className={`relative flex h-screen w-screen overflow-hidden bg-black text-white ${
        themeIntensity === 'high-contrast'
          ? 'contrast-110'
          : themeIntensity === 'stealth'
            ? 'brightness-90'
            : ''
      }`}
    >
      {/* Persistent Left Icon Rail */}
      <aside
        aria-label="Primary Navigation"
        className="z-30 flex w-16 shrink-0 flex-col items-center justify-between border-r border-white/15 bg-black py-3.5"
      >
        <div className="flex flex-col items-center gap-3">
          <Link
            to="/"
            title="ASTRAEUS Home"
            className="flex h-10 w-10 items-center justify-center rounded transition hover:opacity-90"
          >
            <NasaInsignia size={34} />
          </Link>

          <nav className="mt-1 flex flex-col gap-1">
            {navItems.map((item) => {
              const active = location.pathname === item.to
              const Icon = item.icon
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  title={item.label}
                  aria-label={item.label}
                  className={`group relative flex h-10 w-11 items-center justify-center rounded transition ${
                    active
                      ? 'border-l-2 border-[#e4002b] bg-[#14171f] text-white'
                      : 'text-[#9aa0a6] hover:bg-[#0b0d12] hover:text-white'
                  }`}
                >
                  <Icon className="h-[18px] w-[18px]" />
                  <span className="pointer-events-none absolute left-14 z-50 hidden whitespace-nowrap rounded border border-white/20 bg-black px-2.5 py-1 text-xs font-semibold text-white shadow-xl group-hover:block">
                    {item.label}
                  </span>
                </Link>
              )
            })}
          </nav>
        </div>

        <div className="flex flex-col items-center gap-1.5 text-[10px]">
          <div
            title={isBackendOnline ? 'SGP4 API Connected' : 'API Offline'}
            className="flex flex-col items-center gap-1"
          >
            <span
              className={`h-2 w-2 rounded-full ${
                isBackendOnline ? 'bg-[#2e8540]' : 'bg-[#e4002b]'
              }`}
            />
            <span className="font-mono-telemetry text-[9px] text-[#9aa0a6]">{fps} FPS</span>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="relative flex flex-1 flex-col overflow-hidden">
        {/* Top Command Bar */}
        <header className="z-20 flex h-14 shrink-0 items-center justify-between gap-4 border-b border-white/15 bg-black px-4">
          <div className="flex items-center gap-3">
            <span className="text-sm font-bold tracking-[0.22em] text-white">ASTRAEUS</span>
            <span className="hidden rounded-sm border border-white/20 bg-[#0b3d91] px-2 py-0.5 font-mono-telemetry text-[10px] font-semibold tracking-wider text-white sm:inline-flex">
              ASTRAGUARD
            </span>
          </div>

          {/* Search Box */}
          <div className="relative w-full max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9aa0a6]" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search satellite or NORAD ID (/)..."
              aria-label="Search orbital catalog"
              className="w-full rounded-sm border border-white/25 bg-[#0b0d12] py-1.5 pl-9 pr-8 text-xs text-white placeholder:text-[#9aa0a6] focus:border-white focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9aa0a6] hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}

            {searchFocused && searchResults.length > 0 && (
              <div className="glass-elevated absolute left-0 right-0 top-10 z-50 max-h-72 overflow-y-auto rounded p-1.5">
                {searchResults.map((obj) => (
                  <button
                    key={obj.id}
                    type="button"
                    onMouseDown={() => {
                      selectAndTrackObject(obj.id)
                      setSearchQuery('')
                      setSearchFocused(false)
                    }}
                    className="flex w-full items-center justify-between rounded px-3 py-2 text-left text-xs transition hover:bg-white/10"
                  >
                    <div>
                      <div className="font-semibold text-white">{obj.name}</div>
                      <div className="font-mono-telemetry text-[10px] text-[#9aa0a6]">
                        NORAD #{obj.norad_id} • {obj.orbit_regime} • {obj.altitude_km} km
                      </div>
                    </div>
                    <ChevronRight className="h-3.5 w-3.5 text-[#e4002b]" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Right UTC Clock + Controls */}
          <div className="flex items-center gap-2.5">
            <div className="hidden items-center gap-2 rounded-sm border border-white/15 bg-[#0b0d12] px-3 py-1.5 md:flex">
              <span className="h-1.5 w-1.5 rounded-full bg-[#e4002b]" />
              <span className="font-mono-telemetry text-xs text-white">{utcFormatted}</span>
              <span className="rounded-sm bg-[#14171f] px-1.5 py-0.5 font-mono-telemetry text-[10px] font-semibold text-[#d0d6e0]">
                {direction < 0 ? '-' : ''}
                {speed}x
              </span>
            </div>

            <button
              type="button"
              onClick={() => setRightPanelOpen(!rightPanelOpen)}
              title={rightPanelOpen ? 'Collapse Inspector Panel' : 'Open Inspector Panel'}
              aria-label="Toggle Inspector Panel"
              className="flex h-8 items-center gap-1.5 rounded-sm border border-white/20 bg-[#0b0d12] px-2.5 text-xs font-semibold text-white transition hover:border-white/45"
            >
              {rightPanelOpen ? (
                <PanelRightClose className="h-3.5 w-3.5" />
              ) : (
                <PanelRightOpen className="h-3.5 w-3.5" />
              )}
              <span className="hidden lg:inline">Inspector</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (evaluatorTourActive) {
                  stopEvaluatorTour()
                } else {
                  startEvaluatorTour()
                }
              }}
              title="Guided 5-Stop Evaluator Tour with Neerja Narration"
              className={`hidden items-center gap-1.5 rounded-sm border px-2.5 py-1.5 text-xs font-semibold transition xl:inline-flex ${
                evaluatorTourActive
                  ? 'border-[#e4002b] bg-[#e4002b] text-white'
                  : 'border-white/20 bg-[#0b0d12] text-white hover:border-white/45'
              }`}
            >
              <Video className="h-3.5 w-3.5" />
              {evaluatorTourActive ? `Tour ${evaluatorTourStep + 1}/5` : 'Evaluator Tour'}
            </button>

            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              title="Keyboard Shortcuts (?)"
              aria-label="Open Keyboard Shortcuts"
              className="hidden h-8 w-8 items-center justify-center rounded-sm border border-white/20 bg-[#0b0d12] text-[#9aa0a6] hover:text-white md:inline-flex"
            >
              <Keyboard className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setCopilotOpen(!copilotOpen)}
              title="Toggle AI Flight Assistant — Neerja Voice (C)"
              className={`inline-flex items-center gap-1.5 rounded-sm border px-2.5 py-1.5 text-xs font-semibold transition ${
                copilotOpen
                  ? 'border-[#e4002b] bg-[#e4002b] text-white'
                  : 'border-white/20 bg-[#0b0d12] text-white hover:border-[#e4002b]'
              }`}
            >
              <Bot className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">Neerja AI</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSelectedObjectId('SAT-25544')
                setTrackingObjectId('SAT-25544')
              }}
              title="Focus International Space Station"
              className="hidden items-center gap-1.5 rounded-sm bg-[#0b3d91] px-3 py-1.5 text-xs font-bold text-white transition hover:bg-[#105bd8] sm:inline-flex"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Focus ISS
            </button>
          </div>
        </header>

        {/* Offline / Disconnected Banner */}
        {(browserOffline || !isBackendOnline) && (
          <div className="z-30 flex items-center justify-center gap-2 border-b border-red-500/40 bg-red-500/15 px-4 py-1.5 text-xs text-red-200">
            <WifiOff className="h-3.5 w-3.5" />
            <span>
              {browserOffline
                ? 'Browser offline — cached telemetry only.'
                : 'Backend API unreachable — retrying automatically...'}
            </span>
          </div>
        )}

        {/* Main Viewport Content */}
        <main className="relative flex-1 overflow-hidden">{children}</main>
        <EvaluatorTourOverlay />
        <CopilotDrawer />
        <ShortcutModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
        <RetroTerminalEasterEgg
          open={retroOpen}
          onClose={() => setRetroOpen(false)}
          objects={objects}
        />
      </div>
    </div>
  )
}
