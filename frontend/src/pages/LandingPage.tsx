import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { ArrowRight, ChevronDown, Search } from 'lucide-react'
import { NasaInsignia } from '../components/NasaInsignia'
import { useOrbitalData } from '../hooks/useOrbitalPropagation'
import { AstraeusCanvas } from '../three/AstraeusCanvas'

gsap.registerPlugin(ScrollTrigger)

const STATS = [
  {
    target: 3000,
    suffix: '+',
    label: 'Simulated Debris Fragments',
    sub: 'Peak bands at 750–850 & 1,400 km',
  },
  {
    target: 156,
    suffix: '',
    label: 'Active Catalog Satellites',
    sub: 'ISS, Starlink, GPS, Weather & EO',
  },
  {
    target: 7.8,
    decimals: 1,
    suffix: ' km/s',
    label: 'Mean LEO Velocity',
    sub: 'Hypervelocity orbital regime',
  },
  { target: 25, suffix: ' yr', label: 'Deorbit Guideline', sub: 'IADC end-of-life compliance' },
]

const CHAPTERS = [
  {
    step: '01 / CONGESTION CRISIS',
    title: 'Low Earth Orbit Traffic Density',
    body: 'Over 150 operational spacecraft share crowded altitude shells at 550 km, 800 km, and 1,400 km with thousands of hypervelocity fragments. Real-time SGP4 propagation tracks every shell continuously.',
    metrics: [
      'KD-Tree spatial screening',
      'Vectorized SGP4 propagation',
      'Multi-shell density telemetry',
    ],
  },
  {
    step: '02 / CONJUNCTION PREDICTION',
    title: 'Explainable Risk & Monte Carlo Uncertainty',
    body: 'Gradient Boosted risk models paired with SHAP feature attributions explain why each close approach is hazardous—combining miss distance, relative speed, covariance uncertainty, and solar drag.',
    metrics: [
      '3D covariance ellipsoids',
      '5,000-sample Monte Carlo CI',
      'Live WebSocket alert stream',
    ],
  },
  {
    step: '03 / MISSION OPTIMIZATION',
    title: 'Multi-Objective Orbit & Launch Planning',
    body: 'NSGA-II Pareto optimization evaluates hundreds of altitude, inclination, and launch-window combinations to balance collision exposure, delta-v budget, ground coverage, and 25-year deorbit rules.',
    metrics: [
      'Interactive Pareto front',
      'Launch-window risk calendar',
      'End-of-life deorbit delta-v',
    ],
  },
  {
    step: '04 / AUTONOMOUS AVOIDANCE',
    title: 'Classical Physics & PPO Reinforcement Learning',
    body: 'Compare classical minimum-delta-v Clohessy-Wiltshire burns side-by-side against a Proximal Policy Optimization (PPO) agent trained in Gymnasium to clear keep-out spheres while preserving nominal orbits.',
    metrics: [
      'Radial / along-track burns',
      'Gymnasium orbital environment',
      'Fuel vs miss-distance trade-off',
    ],
  },
  {
    step: '05 / KESSLER CASCADE',
    title: 'Breakup Scaling & Mitigation Analysis',
    body: 'Trigger an orbital fragmentation event using NASA Standard Breakup scaling, track secondary collision generations across altitude shells, and measure Active Debris Removal suppression.',
    metrics: [
      'Expanding 3D debris shells',
      'Secondary collision detection',
      'ADR mitigation comparison',
    ],
  },
]

export function LandingPage() {
  const navigate = useNavigate()
  const { buffer, catalog } = useOrbitalData()
  const rootRef = useRef<HTMLDivElement>(null)
  const [navSearch, setNavSearch] = useState('')

  useEffect(() => {
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (prefersReduced || !rootRef.current) return

    const ctx = gsap.context(() => {
      gsap.from('.hero-stagger', {
        y: 20,
        opacity: 0,
        duration: 0.7,
        stagger: 0.1,
        ease: 'power3.out',
      })

      gsap.utils.toArray<HTMLElement>('.gsap-chapter').forEach((el) => {
        gsap.from(el, {
          y: 28,
          opacity: 0,
          duration: 0.65,
          ease: 'power2.out',
          scrollTrigger: {
            trigger: el,
            start: 'top 84%',
            once: true,
          },
        })
      })

      gsap.utils.toArray<HTMLElement>('.stat-counter').forEach((el) => {
        const target = Number(el.dataset.target ?? '0')
        const decimals = Number(el.dataset.decimals ?? '0')
        const suffix = el.dataset.suffix ?? ''
        const obj = { val: 0 }
        gsap.to(obj, {
          val: target,
          duration: 1.25,
          ease: 'power2.out',
          scrollTrigger: {
            trigger: el,
            start: 'top 88%',
            once: true,
          },
          onUpdate: () => {
            el.textContent =
              (decimals > 0 ? obj.val.toFixed(decimals) : Math.round(obj.val).toLocaleString()) +
              suffix
          },
        })
      })
    }, rootRef)

    return () => ctx.revert()
  }, [])

  return (
    <div ref={rootRef} className="relative min-h-screen bg-black text-white">
      {/* Fixed 3D Earth Background */}
      <div className="fixed inset-0 z-0">
        <AstraeusCanvas mode="landing" buffer={buffer} interactive={false} autoRotate />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/85 via-black/45 to-black/25" />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black via-transparent to-black/60" />
      </div>

      {/* NASA.gov-Style Sticky Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-white/15 bg-black">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-6">
          {/* Left: Explore + Search */}
          <div className="flex items-center gap-4">
            <Link
              to="/control"
              className="inline-flex items-center gap-1.5 text-sm font-bold text-white hover:text-white/80"
            >
              Explore
              <ChevronDown className="h-3.5 w-3.5" />
            </Link>

            <form
              onSubmit={(e) => {
                e.preventDefault()
                navigate(
                  navSearch.trim()
                    ? `/control?q=${encodeURIComponent(navSearch.trim())}`
                    : '/control'
                )
              }}
              className="relative hidden sm:block"
            >
              <input
                type="text"
                value={navSearch}
                onChange={(e) => setNavSearch(e.target.value)}
                placeholder="Search"
                aria-label="Search satellites"
                className="h-8 w-44 rounded-sm border border-white/25 bg-black px-3 pr-8 text-xs text-white placeholder:text-[#9aa0a6] focus:border-white focus:outline-none md:w-56"
              />
              <Search className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9aa0a6]" />
            </form>
          </div>

          {/* Center: NASA-Style Insignia + ASTRAEUS Wordmark */}
          <Link to="/" className="flex items-center gap-2.5">
            <NasaInsignia size={36} />
            <span className="text-base font-bold tracking-[0.2em] text-white">ASTRAEUS</span>
          </Link>

          {/* Right: Links + LIVE Badge */}
          <nav className="flex items-center gap-5 text-xs font-semibold text-white">
            <Link to="/conjunctions" className="hidden hover:underline md:inline">
              Conjunctions
            </Link>
            <Link to="/planner" className="hidden hover:underline md:inline">
              Planner
            </Link>
            <Link to="/about" className="hidden hover:underline lg:inline">
              Model Cards
            </Link>
            <Link to="/control" className="inline-flex items-center gap-2 hover:underline">
              <span>ASTRAEUS+</span>
              <span className="rounded-sm border border-[#e4002b] bg-[#e4002b]/15 px-1.5 py-0.5 font-mono-telemetry text-[10px] font-bold tracking-wider text-white">
                LIVE
              </span>
            </Link>
          </nav>
        </div>
      </header>

      {/* Hero Section (NASA.gov Editorial Composition) */}
      <section className="relative z-10 mx-auto flex min-h-[calc(100vh-4rem)] max-w-7xl flex-col justify-between px-6 pb-10 pt-16 sm:pt-24">
        <div className="max-w-2xl">
          <h1 className="hero-stagger text-5xl font-bold leading-[1.03] tracking-tight text-white sm:text-6xl lg:text-7xl">
            Plan Safer Missions.
            <br />
            Predict Every Risk.
          </h1>

          <p className="hero-stagger mt-6 max-w-xl text-base leading-relaxed text-[#e1e4ea] sm:text-[17px]">
            ASTRAEUS powers AstraGuard with real-time SGP4 tracking across{' '}
            {(catalog?.total_count ?? 3156).toLocaleString()} orbital objects, explainable
            conjunction risk scoring, Pareto mission planning, and PPO reinforcement learning
            avoidance—completely offline.
          </p>

          <div className="hero-stagger mt-8 flex flex-wrap items-center gap-5">
            <Link
              to="/control"
              className="inline-flex items-center gap-2 rounded-[4px] bg-[#e4002b] px-6 py-3 text-sm font-bold text-white transition hover:bg-[#c40025]"
            >
              Launch Mission Control
            </Link>

            <Link
              to="/kessler"
              className="group inline-flex items-center gap-2.5 text-sm font-bold text-white hover:underline"
            >
              <span>Watch the Kessler Simulation</span>
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#e4002b] text-white transition group-hover:translate-x-0.5">
                <ArrowRight className="h-3 w-3" />
              </span>
            </Link>
          </div>
        </div>

        {/* Signature NASA Bottom 3-Column Hairline Grid */}
        <div className="hero-stagger mt-16 grid grid-cols-1 gap-6 pt-6 sm:grid-cols-3">
          <Link
            to="/conjunctions"
            className="group border-t border-white/25 pt-4 transition hover:border-white"
          >
            <div className="font-mono-telemetry text-[10px] font-medium uppercase tracking-[0.16em] text-[#9aa0a6]">
              ASTRAEUS SAFETY
            </div>
            <div className="mt-1.5 flex items-center gap-2 text-base font-bold text-white">
              <span>Conjunction Risk &amp; ML</span>
              <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#e4002b] text-white transition group-hover:translate-x-0.5">
                <ArrowRight className="h-2.5 w-2.5" />
              </span>
            </div>
          </Link>

          <Link
            to="/planner"
            className="group border-t border-white/25 pt-4 transition hover:border-white"
          >
            <div className="font-mono-telemetry text-[10px] font-medium uppercase tracking-[0.16em] text-[#9aa0a6]">
              MISSION DESIGN
            </div>
            <div className="mt-1.5 flex items-center gap-2 text-base font-bold text-white">
              <span>Multi-Objective Optimizer</span>
              <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#e4002b] text-white transition group-hover:translate-x-0.5">
                <ArrowRight className="h-2.5 w-2.5" />
              </span>
            </div>
          </Link>

          <Link
            to="/avoid"
            className="group border-t border-white/25 pt-4 transition hover:border-white"
          >
            <div className="font-mono-telemetry text-[10px] font-medium uppercase tracking-[0.16em] text-[#9aa0a6]">
              IMPACT VS. AVOIDANCE SIM
            </div>
            <div className="mt-1.5 flex items-center gap-2 text-base font-bold text-white">
              <span>PPO Avoidance Lab</span>
              <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#e4002b] text-white transition group-hover:translate-x-0.5">
                <ArrowRight className="h-2.5 w-2.5" />
              </span>
            </div>
          </Link>
        </div>
      </section>

      {/* Scroll-Driven Section 1: Orbital Telemetry Counters */}
      <section className="relative z-10 border-t border-white/15 bg-[#0b0d12]/95 py-20">
        <div className="mx-auto max-w-7xl px-6">
          <div className="mb-10 flex flex-col justify-between gap-4 border-b border-white/15 pb-6 md:flex-row md:items-end">
            <div>
              <div className="font-mono-telemetry text-[11px] font-medium uppercase tracking-[0.16em] text-[#9aa0a6]">
                ORBITAL ENVIRONMENT TELEMETRY
              </div>
              <h2 className="mt-2 text-3xl font-bold tracking-tight text-white sm:text-4xl">
                The Crowded Frontier Above Earth
              </h2>
            </div>
            <p className="max-w-md text-sm text-[#9aa0a6]">
              SGP4 propagation across bundled active spacecraft and realistic 750–850 km and 1,400
              km debris shells executes locally with zero external API keys.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {STATS.map((s) => (
              <div key={s.label} className="border border-white/15 bg-black p-6">
                <div
                  className="stat-counter font-mono-telemetry text-3xl font-bold text-white sm:text-4xl"
                  data-target={s.target}
                  data-decimals={s.decimals ?? 0}
                  data-suffix={s.suffix}
                >
                  {s.decimals ? s.target.toFixed(s.decimals) : s.target.toLocaleString()}
                  {s.suffix}
                </div>
                <div className="mt-3 text-sm font-bold text-white">{s.label}</div>
                <div className="mt-1 text-xs text-[#9aa0a6]">{s.sub}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Scroll-Driven Chapters 2..5 */}
      <section className="relative z-10 bg-black py-16">
        <div className="mx-auto max-w-7xl space-y-6 px-6">
          {CHAPTERS.map((ch) => (
            <div
              key={ch.step}
              className="gsap-chapter grid grid-cols-1 items-center gap-8 border border-white/15 bg-[#0b0d12] p-8 lg:grid-cols-12"
            >
              <div className="lg:col-span-7">
                <div className="font-mono-telemetry text-[11px] font-medium uppercase tracking-[0.16em] text-[#e4002b]">
                  {ch.step}
                </div>
                <h3 className="mt-3 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  {ch.title}
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-[#d0d6e0] sm:text-base">
                  {ch.body}
                </p>
              </div>
              <div className="grid grid-cols-1 gap-2.5 lg:col-span-5">
                {ch.metrics.map((m) => (
                  <div
                    key={m}
                    className="flex items-center gap-3 border border-white/12 bg-black px-4 py-3 text-xs font-semibold text-white"
                  >
                    <span className="h-2 w-2 bg-[#e4002b]" />
                    {m}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Final Call to Action */}
      <section className="relative z-10 border-t border-white/15 bg-[#0b0d12] py-20">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 px-6 md:flex-row md:items-center">
          <div>
            <div className="font-mono-telemetry text-[11px] uppercase tracking-[0.16em] text-[#9aa0a6]">
              FLIGHT OPERATIONS READY
            </div>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-white sm:text-4xl">
              Enter ASTRAEUS Mission Control
            </h2>
            <p className="mt-2 max-w-xl text-sm text-[#9aa0a6]">
              Inspect 3,156+ orbiting objects at 60 fps, screen conjunctions with SHAP &amp; Monte
              Carlo uncertainty, and export mission safety reports.
            </p>
          </div>
          <Link
            to="/control"
            className="inline-flex items-center gap-2 rounded-[4px] bg-[#e4002b] px-7 py-3.5 text-sm font-bold text-white transition hover:bg-[#c40025]"
          >
            Launch Mission Control
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>
    </div>
  )
}
