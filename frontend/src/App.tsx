import { Suspense, lazy, useEffect, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AnimatePresence, MotionConfig, motion } from 'framer-motion'
import { SplashScreen } from './components/SplashScreen'
import { useAppStore } from './store/useAppStore'

const LandingPage = lazy(() =>
  import('./pages/LandingPage').then((m) => ({ default: m.LandingPage }))
)
const ControlPage = lazy(() =>
  import('./pages/ControlPage').then((m) => ({ default: m.ControlPage }))
)
const ConjunctionsPage = lazy(() =>
  import('./pages/ConjunctionsPage').then((m) => ({ default: m.ConjunctionsPage }))
)
const PlannerPage = lazy(() =>
  import('./pages/PlannerPage').then((m) => ({ default: m.PlannerPage }))
)
const KesslerPage = lazy(() =>
  import('./pages/KesslerPage').then((m) => ({ default: m.KesslerPage }))
)
const AvoidancePage = lazy(() =>
  import('./pages/AvoidancePage').then((m) => ({ default: m.AvoidancePage }))
)
const WeatherPage = lazy(() =>
  import('./pages/WeatherPage').then((m) => ({ default: m.WeatherPage }))
)
const ConstellationPage = lazy(() =>
  import('./pages/ConstellationPage').then((m) => ({ default: m.ConstellationPage }))
)
const StationsPage = lazy(() =>
  import('./pages/StationsPage').then((m) => ({ default: m.StationsPage }))
)
const TelemetryPage = lazy(() =>
  import('./pages/TelemetryPage').then((m) => ({ default: m.TelemetryPage }))
)
const MissionsPage = lazy(() =>
  import('./pages/MissionsPage').then((m) => ({ default: m.MissionsPage }))
)
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
)
const AboutPage = lazy(() => import('./pages/AboutPage').then((m) => ({ default: m.AboutPage })))

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 2,
    },
  },
})

function RouteFallback() {
  return (
    <div className="flex h-screen w-screen items-center justify-center bg-black font-mono-telemetry text-xs uppercase tracking-widest text-[#9aa0a6]">
      Loading Module...
    </div>
  )
}

function AnimatedRoutes() {
  const location = useLocation()
  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={location.pathname}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -6 }}
        transition={{ duration: 0.25, ease: 'easeOut' }}
        className="h-full w-full"
      >
        <Suspense fallback={<RouteFallback />}>
          <Routes location={location}>
            <Route path="/" element={<LandingPage />} />
            <Route path="/control" element={<ControlPage />} />
            <Route path="/conjunctions" element={<ConjunctionsPage />} />
            <Route path="/planner" element={<PlannerPage />} />
            <Route path="/kessler" element={<KesslerPage />} />
            <Route path="/avoid" element={<AvoidancePage />} />
            <Route path="/weather" element={<WeatherPage />} />
            <Route path="/constellation" element={<ConstellationPage />} />
            <Route path="/stations" element={<StationsPage />} />
            <Route path="/telemetry" element={<TelemetryPage />} />
            <Route path="/missions" element={<MissionsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </motion.div>
    </AnimatePresence>
  )
}

export function App() {
  const reducedMotion = useAppStore((s) => s.reducedMotion)
  const [splashReady, setSplashReady] = useState(false)

  useEffect(() => {
    const t = setTimeout(() => setSplashReady(true), 600)
    return () => clearTimeout(t)
  }, [])

  return (
    <QueryClientProvider client={queryClient}>
      <MotionConfig reducedMotion={reducedMotion ? 'always' : 'user'}>
        <SplashScreen ready={splashReady} />
        <BrowserRouter>
          <AnimatedRoutes />
        </BrowserRouter>
      </MotionConfig>
    </QueryClientProvider>
  )
}

export default App
