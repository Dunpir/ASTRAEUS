import { useQuery } from '@tanstack/react-query'
import { AlertCircle, BookOpen, Brain, Cpu, Layers, ShieldCheck } from 'lucide-react'
import { fetchConjunctionModelCard } from '../api/client'
import { AppShell } from '../components/AppShell'
import { useOrbitalData } from '../hooks/useOrbitalPropagation'

const TECH_STACK = [
  'React 18 + TypeScript (Strict)',
  'Three.js + React Three Fiber + Postprocessing',
  'Tailwind CSS + Framer Motion + GSAP',
  'Zustand + TanStack Query + Recharts',
  'Python 3.11 + FastAPI + Uvicorn',
  'SGP4 Vectorized SatrecArray + SciPy cKDTree',
  'Scikit-Learn GBDT + SHAP TreeExplainer',
  'Gymnasium + Stable-Baselines3 (PPO) + PyTorch',
  'SQLite via SQLModel + ReportLab / jsPDF',
]

export function AboutPage() {
  const { catalog } = useOrbitalData()
  const cardQuery = useQuery({
    queryKey: ['conjunction-model-card'],
    queryFn: fetchConjunctionModelCard,
    staleTime: Infinity,
  })

  return (
    <AppShell objects={catalog?.objects ?? []} isBackendOnline>
      <div className="h-full w-full space-y-5 overflow-y-auto bg-black p-5">
        <div className="glass-panel rounded p-5">
          <div className="font-mono-telemetry text-[11px] font-semibold tracking-widest text-[#e4002b]">
            SYSTEM ARCHITECTURE &amp; MODEL CARDS
          </div>
          <h1 className="mt-1 text-xl font-bold text-ink-primary">
            About ASTRAEUS (AstraGuard Platform)
          </h1>
          <p className="mt-2 max-w-3xl text-xs leading-relaxed text-ink-muted">
            ASTRAEUS is the mission-control web interface and scientific computing backend for{' '}
            <strong className="text-ink-primary">
              AstraGuard: AI-Powered Space Mission Planning &amp; Safety System
            </strong>
            . Everything runs 100% locally and offline with bundled TLEs, pre-trained ML/RL models,
            and deterministic physics engines.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-3 font-mono-telemetry text-[11px] text-ink-muted">
            <span>
              <strong className="text-white">Lead Creator:</strong> Lakshya Pundir
            </span>
            <span className="text-white/25">|</span>
            <span>
              <strong className="text-white">Team Member:</strong> Sarthak Agarwal
            </span>
          </div>
        </div>

        {/* How It Works for Non-Experts */}
        <div className="glass-panel rounded p-5">
          <h2 className="flex items-center gap-2 text-sm font-bold text-ink-primary">
            <BookOpen className="h-4 w-4 text-[#e4002b]" />
            How Astraeus Works (Plain-English Overview)
          </h2>
          <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-4">
            <StepCard
              step="1. Track"
              body="Reads orbital recipes (TLEs) for 156 real satellites and 3,000 simulated debris fragments, predicting exact 3D positions every second."
            />
            <StepCard
              step="2. Screen"
              body="Uses fast 3D spatial indexing (KD-Tree) to spot objects passing within 10 km, then asks an AI model + Monte Carlo simulations how likely a crash is."
            />
            <StepCard
              step="3. Plan & Avoid"
              body="Tests hundreds of launch orbits via NSGA-II to find safe, fuel-efficient trajectories—and trains an RL pilot to dodge debris autonomously."
            />
            <StepCard
              step="4. Stress-Test"
              body="Simulates solar storms, chain-reaction Kessler breakups, ground station visibility passes, and live spacecraft telemetry faults."
            />
          </div>
        </div>

        {/* Architecture Flow Diagram */}
        <div className="glass-panel rounded p-5">
          <h2 className="flex items-center gap-2 text-sm font-bold text-ink-primary">
            <Layers className="h-4 w-4 text-[#1c64f2]" />
            End-to-End Data Flow
          </h2>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-center font-mono-telemetry text-[11px]">
            {[
              'Bundled TLEs + 3,000 Debris',
              '→',
              'SGP4 SatrecArray',
              '→',
              'KD-Tree + GBDT + SHAP',
              '→',
              'NSGA-II / PPO / Kessler',
              '→',
              'FastAPI + WebSockets',
              '→',
              'R3F 3D Globe + Recharts + PDF',
            ].map((tok, i) =>
              tok === '→' ? (
                <span key={i} className="text-[#e4002b]">
                  →
                </span>
              ) : (
                <span
                  key={i}
                  className="rounded-sm border border-white/15 bg-[#0b0d12] px-3 py-2 text-ink-primary"
                >
                  {tok}
                </span>
              )
            )}
          </div>
        </div>

        {/* ML & RL Model Cards */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="glass-panel space-y-2.5 rounded p-4">
            <div className="flex items-center gap-2 text-xs font-bold text-white">
              <Brain className="h-4 w-4" />
              Conjunction Risk GBDT + SHAP
            </div>
            <p className="text-xs text-ink-muted">
              <strong>Purpose:</strong> Predict collision probability &amp; rank close approaches
              with per-feature SHAP explanations.
            </p>
            <p className="text-xs text-ink-muted">
              <strong>Inputs:</strong> Miss distance, relative velocity, TCA, combined RCS size,
              altitude, covariance sigma, F10.7 solar flux.
            </p>
            {cardQuery.data && (
              <div className="grid grid-cols-3 gap-2 pt-1 font-mono-telemetry text-[11px]">
                <div className="rounded bg-black/70 p-2">
                  <div className="text-[9px] text-ink-muted">ROC-AUC</div>
                  <div className="font-bold text-emerald-300">{cardQuery.data.roc_auc}</div>
                </div>
                <div className="rounded bg-black/70 p-2">
                  <div className="text-[9px] text-ink-muted">Precision</div>
                  <div className="font-bold text-white">{cardQuery.data.precision}</div>
                </div>
                <div className="rounded bg-black/70 p-2">
                  <div className="text-[9px] text-ink-muted">Recall</div>
                  <div className="font-bold text-white">{cardQuery.data.recall}</div>
                </div>
              </div>
            )}
          </div>

          <div className="glass-panel space-y-2.5 rounded p-4">
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-300">
              <Cpu className="h-4 w-4" />
              PPO Collision Avoidance Agent
            </div>
            <p className="text-xs text-ink-muted">
              <strong>Purpose:</strong> Closed-loop 3-axis LVLH thrust policy minimizing collision
              risk, propellant, and nominal orbit drift.
            </p>
            <p className="text-xs text-ink-muted">
              <strong>Environment:</strong> Custom Gymnasium <code>CollisionAvoidanceEnv</code>{' '}
              (7-dim observation, 3-dim continuous thrust) trained with SB3 PPO on CPU.
            </p>
          </div>

          <div className="glass-panel space-y-2.5 rounded p-4">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
              <ShieldCheck className="h-4 w-4" />
              Telemetry Anomaly Ensemble
            </div>
            <p className="text-xs text-ink-muted">
              <strong>Purpose:</strong> Flag spacecraft EPS, thermal, solar, and ADCS wheel faults
              over live WebSocket telemetry.
            </p>
            <p className="text-xs text-ink-muted">
              <strong>Models:</strong> Scikit-Learn <code>IsolationForest</code> combined with a
              PyTorch 5→3→5 reconstruction autoencoder.
            </p>
          </div>
        </div>

        {/* Tech Stack & Honest Limitations */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="glass-panel rounded p-4">
            <h2 className="text-xs font-bold uppercase tracking-wider text-ink-primary">
              Verified Tech Stack
            </h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {TECH_STACK.map((t) => (
                <span
                  key={t}
                  className="rounded-sm border border-white/10 bg-black/70 px-2.5 py-1 font-mono-telemetry text-[11px] text-white"
                >
                  {t}
                </span>
              ))}
            </div>
          </div>

          <div className="glass-panel rounded border-amber-400/30 p-4">
            <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
              <AlertCircle className="h-4 w-4" />
              Honest Scope &amp; Limitations
            </h2>
            <ul className="mt-2.5 space-y-1.5 text-xs text-ink-muted">
              <li>
                • <strong>Synthetic Debris &amp; Labels:</strong> The 3,000 debris population and
                conjunction training dataset are synthetically generated from realistic altitude
                shell distributions rather than live Space-Track CDMs.
              </li>
              <li>
                • <strong>Simplified Physics:</strong> Uses SGP4 mean-element propagation,
                linearized Clohessy-Wiltshire encounter dynamics, exponential atmospheric drag, and
                simplified NASA breakup scaling rather than full high-precision Cowell numerical
                integration.
              </li>
              <li>
                • <strong>Offline Copilot:</strong> Uses a deterministic rule-based NLP intent
                parser by default (upgradable via optional <code>LLM_API_KEY</code>).
              </li>
            </ul>
          </div>
        </div>
      </div>
    </AppShell>
  )
}

function StepCard({ step, body }: { step: string; body: string }) {
  return (
    <div className="rounded border border-white/10 bg-black/70 p-3.5">
      <div className="font-mono-telemetry text-xs font-bold text-white">{step}</div>
      <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">{body}</p>
    </div>
  )
}
