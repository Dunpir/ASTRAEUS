import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { AlertCircle, RefreshCw, Satellite } from 'lucide-react'
import { syncLiveTles } from '../api/client'
import { AppShell } from '../components/AppShell'
import { LayerDock } from '../components/LayerDock'
import { ObjectInspectorPanel } from '../components/ObjectInspectorPanel'
import { RecordClipButton } from '../components/RecordClipButton'
import { TimeControlBar } from '../components/TimeControlBar'
import { useOrbitalData } from '../hooks/useOrbitalPropagation'
import { useAppStore } from '../store/useAppStore'
import { AstraeusCanvas } from '../three/AstraeusCanvas'

export function ControlPage() {
  const queryClient = useQueryClient()
  const [searchParams] = useSearchParams()
  const { catalog, buffer, isLoading, isError, error, refetch } = useOrbitalData()
  const setLayer = useAppStore((s) => s.setLayer)
  const setSpeed = useAppStore((s) => s.setSpeed)
  const setSearchQuery = useAppStore((s) => s.setSearchQuery)
  const [tleStatus, setTleStatus] = useState<string | null>(null)
  const viewportRef = useRef<HTMLDivElement>(null)

  const syncMutation = useMutation({
    mutationFn: syncLiveTles,
    onSuccess: (res) => {
      setTleStatus(res.reason)
      if (res.synced) {
        queryClient.invalidateQueries({ queryKey: ['catalog'] })
        queryClient.invalidateQueries({ queryKey: ['propagate-compact'] })
        queryClient.invalidateQueries({ queryKey: ['conjunctions'] })
      }
      setTimeout(() => setTleStatus(null), 4000)
    },
  })

  useEffect(() => {
    if (searchParams.get('shells') === '1') {
      setLayer('riskShells', true)
      setLayer('debris', true)
      setSpeed(1000)
    }
    const q = searchParams.get('q')
    if (q) {
      setSearchQuery(q)
    }
  }, [searchParams, setLayer, setSpeed, setSearchQuery])

  return (
    <AppShell objects={catalog?.objects ?? []} isBackendOnline={!isError}>
      <div ref={viewportRef} className="relative h-full w-full overflow-hidden bg-black">
        {/* Full-bleed 3D Globe */}
        <AstraeusCanvas mode="control" buffer={buffer} interactive />

        {/* Loading Overlay while initial catalog & SGP4 batch propagate */}
        {isLoading && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/70 backdrop-blur-sm">
            <div className="glass-elevated flex w-80 flex-col items-center rounded p-6 text-center">
              <Satellite className="h-8 w-8 animate-pulse text-[#e4002b]" />
              <div className="mt-3 text-sm font-semibold text-white">
                Initializing SGP4 Propagator
              </div>
              <div className="mt-1 font-mono-telemetry text-[11px] text-[#9aa0a6]">
                Propagating 3,156 satellites &amp; debris...
              </div>
              <div className="mt-4 h-1 w-full overflow-hidden bg-white/15">
                <div className="h-full w-2/3 animate-pulse bg-[#e4002b]" />
              </div>
            </div>
          </div>
        )}

        {/* Friendly Error State */}
        {isError && (
          <div className="absolute left-1/2 top-6 z-30 -translate-x-1/2">
            <div className="glass-elevated flex items-center gap-3 rounded border-[#e4002b] px-4 py-3 text-xs">
              <AlertCircle className="h-4 w-4 shrink-0 text-[#e4002b]" />
              <span className="text-white">
                Backend propagation error: {error instanceof Error ? error.message : 'Disconnected'}
              </span>
              <button
                type="button"
                onClick={refetch}
                className="inline-flex items-center gap-1 rounded-sm bg-[#e4002b] px-2.5 py-1 font-semibold text-white hover:bg-[#c40025]"
              >
                <RefreshCw className="h-3 w-3" />
                Retry
              </button>
            </div>
          </div>
        )}

        {/* HUD Overlay Grid */}
        <div className="pointer-events-none absolute inset-0 z-10 flex justify-between gap-4 p-4">
          {/* Left HUD Column */}
          <div className="flex flex-col justify-between gap-4">
            <div className="flex flex-col items-start gap-2">
              <div className="glass-panel pointer-events-auto inline-flex items-center gap-3 rounded px-3.5 py-2 text-xs">
                <span className="flex items-center gap-1.5 font-mono-telemetry text-white">
                  <span className="h-2 w-2 rounded-full bg-[#1c64f2]" />
                  {catalog?.satellites_count ?? 0} SAT
                </span>
                <span className="text-white/20">|</span>
                <span className="flex items-center gap-1.5 font-mono-telemetry text-[#fdb81e]">
                  <span className="h-2 w-2 rounded-full bg-[#fdb81e]" />
                  {catalog?.debris_count ?? 0} DEB
                </span>
                <span className="text-white/20">|</span>
                <button
                  type="button"
                  onClick={() => syncMutation.mutate()}
                  disabled={syncMutation.isPending}
                  title="Optionally fetch live GP TLEs from CelesTrak when online"
                  className="inline-flex items-center gap-1 rounded-sm border border-white/20 bg-black px-2 py-0.5 font-mono-telemetry text-[10px] font-semibold text-white hover:border-[#e4002b] disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-2.5 w-2.5 ${syncMutation.isPending ? 'animate-spin' : ''}`}
                  />
                  Sync TLE
                </button>
                <span className="text-white/20">|</span>
                <RecordClipButton targetRef={viewportRef} clipName="astraeus-orbit" />
              </div>
              {tleStatus && (
                <div className="glass-panel pointer-events-auto rounded px-3 py-1.5 font-mono-telemetry text-[10px] text-white">
                  {tleStatus}
                </div>
              )}
            </div>

            <LayerDock />
          </div>

          {/* Center Bottom Time Controls */}
          <div className="flex flex-1 flex-col items-center justify-end pb-1">
            <TimeControlBar />
          </div>

          {/* Right Collapsible Inspector */}
          <ObjectInspectorPanel objects={catalog?.objects ?? []} />
        </div>
      </div>
    </AppShell>
  )
}
