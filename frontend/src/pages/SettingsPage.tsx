import {
  Eye,
  Gauge,
  Globe,
  Mail,
  Moon,
  Palette,
  Phone,
  Settings2,
  Sliders,
  Sun,
  UserCheck,
} from 'lucide-react'
import { AppShell } from '../components/AppShell'
import { useOrbitalData } from '../hooks/useOrbitalPropagation'
import {
  type DistanceUnit,
  type QualityLevel,
  type ThemeIntensity,
  type ThemeMode,
  type TimeZoneMode,
  useAppStore,
} from '../store/useAppStore'

export function SettingsPage() {
  const { catalog } = useOrbitalData()
  const units = useAppStore((s) => s.units)
  const setUnits = useAppStore((s) => s.setUnits)
  const timeZone = useAppStore((s) => s.timeZone)
  const setTimeZone = useAppStore((s) => s.setTimeZone)
  const themeMode = useAppStore((s) => s.themeMode)
  const setThemeMode = useAppStore((s) => s.setThemeMode)
  const themeIntensity = useAppStore((s) => s.themeIntensity)
  const setThemeIntensity = useAppStore((s) => s.setThemeIntensity)
  const quality = useAppStore((s) => s.quality)
  const setQuality = useAppStore((s) => s.setQuality)
  const reducedMotion = useAppStore((s) => s.reducedMotion)
  const setReducedMotion = useAppStore((s) => s.setReducedMotion)
  const colorBlindPalette = useAppStore((s) => s.colorBlindPalette)
  const setColorBlindPalette = useAppStore((s) => s.setColorBlindPalette)

  return (
    <AppShell objects={catalog?.objects ?? []} isBackendOnline>
      <div className="h-full w-full space-y-4 overflow-y-auto bg-black p-5">
        <div className="glass-panel rounded p-4">
          <h1 className="flex items-center gap-2 text-base font-bold text-white">
            <Settings2 className="h-5 w-5 text-[#e4002b]" />
            Mission Control Settings
          </h1>
          <p className="text-xs text-[#9aa0a6]">
            Configure theme mode, display units, time format, 3D rendering quality, and
            accessibility
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <SettingCard
            icon={
              themeMode === 'dark' ? (
                <Moon className="h-4 w-4 text-[#e4002b]" />
              ) : (
                <Sun className="h-4 w-4 text-[#fdb81e]" />
              )
            }
            title="Light & Dark Theme Mode"
            description="Switch between NASA Obsidian Dark Mode and Daylight Brief Light Mode."
          >
            <div className="flex gap-2">
              {(['dark', 'light'] as ThemeMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setThemeMode(mode)}
                  className={`flex flex-1 items-center justify-center gap-2 rounded-sm border py-2 text-xs font-semibold capitalize transition ${
                    themeMode === mode
                      ? 'border-[#e4002b] bg-[#e4002b] text-white'
                      : 'border-white/15 bg-black text-[#9aa0a6] hover:text-white'
                  }`}
                >
                  {mode === 'dark' ? (
                    <Moon className="h-3.5 w-3.5" />
                  ) : (
                    <Sun className="h-3.5 w-3.5" />
                  )}
                  {mode === 'dark' ? 'Dark Mode' : 'Light Mode'}
                </button>
              ))}
            </div>
          </SettingCard>

          <SettingCard
            icon={<Globe className="h-4 w-4 text-[#1c64f2]" />}
            title="Distance & Velocity Units"
            description="Applies to orbital altitudes, miss distances, and PDF Mission Safety Reports."
          >
            <div className="flex gap-2">
              {(['km', 'mi'] as DistanceUnit[]).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => setUnits(u)}
                  className={`flex-1 rounded-sm border py-2 font-mono-telemetry text-xs font-semibold uppercase ${
                    units === u
                      ? 'border-[#0b3d91] bg-[#0b3d91] text-white'
                      : 'border-white/15 bg-black text-[#9aa0a6]'
                  }`}
                >
                  {u === 'km' ? 'Metric (km / km/s)' : 'Imperial (mi)'}
                </button>
              ))}
            </div>
          </SettingCard>

          <SettingCard
            icon={<Sliders className="h-4 w-4 text-[#1c64f2]" />}
            title="Telemetry Time Zone"
            description="Controls the simulation clock format in the top mission control bar."
          >
            <div className="flex gap-2">
              {(['UTC', 'local'] as TimeZoneMode[]).map((tz) => (
                <button
                  key={tz}
                  type="button"
                  onClick={() => setTimeZone(tz)}
                  className={`flex-1 rounded-sm border py-2 font-mono-telemetry text-xs font-semibold uppercase ${
                    timeZone === tz
                      ? 'border-[#0b3d91] bg-[#0b3d91] text-white'
                      : 'border-white/15 bg-black text-[#9aa0a6]'
                  }`}
                >
                  {tz === 'UTC' ? 'UTC (Zulu)' : 'Local System Time'}
                </button>
              ))}
            </div>
          </SettingCard>

          <SettingCard
            icon={<Gauge className="h-4 w-4 text-[#2e8540]" />}
            title="3D Viewport Quality Level"
            description="Adjusts WebGL pixel ratio, starfield density, and postprocessing Bloom/Vignette."
          >
            <div className="flex gap-2">
              {(['low', 'medium', 'high'] as QualityLevel[]).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setQuality(q)}
                  className={`flex-1 rounded-sm border py-2 text-xs font-semibold capitalize ${
                    quality === q
                      ? 'border-[#0b3d91] bg-[#0b3d91] text-white'
                      : 'border-white/15 bg-black text-[#9aa0a6]'
                  }`}
                >
                  {q}
                </button>
              ))}
            </div>
          </SettingCard>

          <SettingCard
            icon={<Palette className="h-4 w-4 text-[#fdb81e]" />}
            title="Contrast Intensity"
            description="Select panel contrast and brightness level for darkened or bright environments."
          >
            <div className="flex gap-2">
              {(['standard', 'high-contrast', 'stealth'] as ThemeIntensity[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setThemeIntensity(t)}
                  className={`flex-1 rounded-sm border py-2 text-xs font-semibold capitalize ${
                    themeIntensity === t
                      ? 'border-[#e4002b] bg-[#e4002b] text-white'
                      : 'border-white/15 bg-black text-[#9aa0a6]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </SettingCard>

          <SettingCard
            icon={<Eye className="h-4 w-4 text-[#1c64f2]" />}
            title="Accessibility & Risk Palette"
            description="Switch debris and conjunction markers to an Okabe-Ito color-blind-safe palette and reduce UI motion."
          >
            <div className="space-y-2">
              <ToggleRow
                label="Color-Blind-Safe Risk Palette (Blue / Orange / Magenta)"
                checked={colorBlindPalette}
                onToggle={() => setColorBlindPalette(!colorBlindPalette)}
              />
              <ToggleRow
                label="Reduce UI Motion & Page Slide Transitions"
                checked={reducedMotion}
                onToggle={() => setReducedMotion(!reducedMotion)}
              />
            </div>
          </SettingCard>
        </div>

        {/* About Us Card inside Settings Tab */}
        <div className="glass-elevated rounded p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/15 pb-3">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <UserCheck className="h-4 w-4 text-[#e4002b]" />
              About Us — ASTRAEUS / AstraGuard Team
            </div>
            <span className="rounded-sm bg-[#0b3d91] px-2.5 py-0.5 font-mono-telemetry text-[10px] font-semibold uppercase text-white">
              AstraGuard Mission Systems
            </span>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-sm border border-white/15 bg-black p-3.5">
              <div className="font-mono-telemetry text-[10px] uppercase tracking-wider text-[#9aa0a6]">
                Author &amp; Lead Developer
              </div>
              <div className="mt-1 text-sm font-bold text-white">Lakshya Pundir</div>
            </div>

            <div className="rounded-sm border border-white/15 bg-black p-3.5">
              <div className="font-mono-telemetry text-[10px] uppercase tracking-wider text-[#9aa0a6]">
                Team Member
              </div>
              <div className="mt-1 text-sm font-bold text-white">Sarthak Agarwal</div>
            </div>

            <a
              href="tel:7340441973"
              className="flex items-center gap-3 rounded-sm border border-white/15 bg-black p-3.5 transition hover:border-[#e4002b]"
            >
              <Phone className="h-4 w-4 shrink-0 text-[#e4002b]" />
              <div>
                <div className="font-mono-telemetry text-[10px] uppercase tracking-wider text-[#9aa0a6]">
                  Phone
                </div>
                <div className="mt-0.5 font-mono-telemetry text-sm font-semibold text-white">
                  7340441973
                </div>
              </div>
            </a>

            <a
              href="mailto:lpmarshal1107@gmail.com"
              className="flex items-center gap-3 rounded-sm border border-white/15 bg-black p-3.5 transition hover:border-[#0b3d91]"
            >
              <Mail className="h-4 w-4 shrink-0 text-[#1c64f2]" />
              <div className="min-w-0">
                <div className="font-mono-telemetry text-[10px] uppercase tracking-wider text-[#9aa0a6]">
                  Email
                </div>
                <div className="mt-0.5 truncate font-mono-telemetry text-xs font-semibold text-white">
                  lpmarshal1107@gmail.com
                </div>
              </div>
            </a>
          </div>

          <p className="mt-3 text-xs leading-relaxed text-[#9aa0a6]">
            ASTRAEUS is built for{' '}
            <strong className="text-white">
              AstraGuard: AI-Powered Space Mission Planning &amp; Safety System
            </strong>{' '}
            — combining real-time SGP4 propagation, ML conjunction forecasting, NSGA-II orbit
            optimization, Kessler cascade simulation, and PPO reinforcement learning collision
            avoidance.
          </p>
        </div>
      </div>
    </AppShell>
  )
}

function SettingCard({
  icon,
  title,
  description,
  children,
}: {
  icon: React.ReactNode
  title: string
  description: string
  children: React.ReactNode
}) {
  return (
    <div className="glass-panel space-y-3 rounded p-4">
      <div>
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          {icon}
          {title}
        </div>
        <p className="mt-0.5 text-xs text-[#9aa0a6]">{description}</p>
      </div>
      {children}
    </div>
  )
}

function ToggleRow({
  label,
  checked,
  onToggle,
}: {
  label: string
  checked: boolean
  onToggle: () => void
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className="flex w-full items-center justify-between rounded-sm border border-white/15 bg-black px-3 py-2 text-left text-xs text-white"
    >
      <span>{label}</span>
      <span
        className={`h-4 w-7 rounded-sm p-0.5 transition ${
          checked ? 'bg-[#e4002b]' : 'bg-white/15'
        }`}
      >
        <span
          className={`block h-3 w-3 rounded-sm bg-white transition-transform ${
            checked ? 'translate-x-3' : 'translate-x-0 opacity-60'
          }`}
        />
      </span>
    </button>
  )
}
