import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import * as THREE from 'three'
import { fetchCatalog, propagateCompact } from '../api/client'
import type { CatalogObject } from '../api/types'
import { KM_TO_SCENE } from '../lib/orbitalMath'
import { EPOCH_START_MS, useAppStore } from '../store/useAppStore'

export interface PropagationBuffer {
  windowStartMs: number
  stepSeconds: number
  numSteps: number
  idToIndex: Map<string, number>
  positions: Float32Array
  objects: CatalogObject[]
  satIndices: number[]
  debrisIndices: number[]
}

function roundToWindowStart(utcMs: number): number {
  const halfWindowMs = 30 * 60 * 1000
  const bucketMs = 30 * 60 * 1000
  return Math.floor((utcMs - halfWindowMs * 0.25) / bucketMs) * bucketMs
}

function buildPositionsSync(
  numObjects: number,
  numSteps: number,
  flats: (number[] | undefined)[]
): Float32Array {
  const positions = new Float32Array(numObjects * numSteps * 3)
  for (let i = 0; i < numObjects; i++) {
    const flat = flats[i]
    if (!flat) continue
    const baseOffset = i * numSteps * 3
    for (let t = 0; t < numSteps; t++) {
      const src = t * 3
      const dst = baseOffset + t * 3
      const xKm = flat[src] ?? 0
      const yKm = flat[src + 1] ?? 0
      const zKm = flat[src + 2] ?? 0
      positions[dst] = xKm * KM_TO_SCENE
      positions[dst + 1] = zKm * KM_TO_SCENE
      positions[dst + 2] = -yKm * KM_TO_SCENE
    }
  }
  return positions
}

export function useOrbitalData() {
  const simTimeMs = useAppStore((s) => s.simTimeMs)
  const timeBucket = Math.floor(simTimeMs / (30 * 60 * 1000))
  const windowStartMs = useMemo(() => {
    const bucketCenterMs = timeBucket * 30 * 60 * 1000
    const diff = Math.abs(bucketCenterMs - EPOCH_START_MS)
    if (diff < 35 * 60 * 1000) {
      return EPOCH_START_MS - 15 * 60 * 1000
    }
    return roundToWindowStart(bucketCenterMs)
  }, [timeBucket])

  const catalogQuery = useQuery({
    queryKey: ['catalog'],
    queryFn: () => fetchCatalog(),
    staleTime: Infinity,
  })

  const windowStartIso = useMemo(
    () => new Date(windowStartMs).toISOString().replace('.000Z', 'Z'),
    [windowStartMs]
  )

  const propQuery = useQuery({
    queryKey: ['propagate-compact', windowStartIso],
    queryFn: () =>
      propagateCompact({
        start_utc: windowStartIso,
        duration_minutes: 90,
        step_seconds: 120,
        compact: true,
      }),
    enabled: Boolean(catalogQuery.data),
    staleTime: 10 * 60 * 1000,
    placeholderData: (prev) => prev,
  })

  const [buffer, setBuffer] = useState<PropagationBuffer | null>(null)
  const workerRef = useRef<Worker | null>(null)
  const reqIdRef = useRef(0)

  useEffect(() => {
    if (typeof Worker !== 'undefined') {
      const w = new Worker(new URL('../workers/orbitWorker.ts', import.meta.url), {
        type: 'module',
      })
      workerRef.current = w
      return () => {
        w.terminate()
        workerRef.current = null
      }
    }
    return undefined
  }, [])

  useEffect(() => {
    if (!catalogQuery.data || !propQuery.data) return
    const objects = catalogQuery.data.objects
    const tracks = propQuery.data.tracks
    const numSteps = propQuery.data.timestamps_offset_s.length
    const numObjects = objects.length

    const idToIndex = new Map<string, number>()
    const satIndices: number[] = []
    const debrisIndices: number[] = []
    objects.forEach((obj, i) => {
      idToIndex.set(obj.id, i)
      if (obj.category === 'satellite') satIndices.push(i)
      else debrisIndices.push(i)
    })

    const trackMap = new Map(tracks.map((t) => [t.id, t.eci_flat]))
    const flats = objects.map((o) => trackMap.get(o.id))
    const startMs = Date.parse(propQuery.data.start_utc)
    const stepSeconds = propQuery.data.step_seconds

    const commit = (positions: Float32Array) => {
      setBuffer({
        windowStartMs: startMs,
        stepSeconds,
        numSteps,
        idToIndex,
        positions,
        objects,
        satIndices,
        debrisIndices,
      })
    }

    if (workerRef.current) {
      const id = ++reqIdRef.current
      const worker = workerRef.current
      worker.onmessage = (ev: MessageEvent<{ requestId: number; positions: Float32Array }>) => {
        if (ev.data.requestId === reqIdRef.current) {
          commit(ev.data.positions)
        }
      }
      worker.postMessage({
        requestId: id,
        numObjects,
        numSteps,
        kmToScene: KM_TO_SCENE,
        flats,
      })
    } else {
      commit(buildPositionsSync(numObjects, numSteps, flats))
    }
  }, [catalogQuery.data, propQuery.data])

  return {
    catalog: catalogQuery.data,
    buffer,
    isLoading: catalogQuery.isLoading || (!buffer && propQuery.isLoading),
    isError: catalogQuery.isError || propQuery.isError,
    error: catalogQuery.error ?? propQuery.error,
    refetch: () => {
      catalogQuery.refetch()
      propQuery.refetch()
    },
  }
}

export function sampleObjectPosition(
  buffer: PropagationBuffer,
  objIndex: number,
  simTimeMs: number,
  out: THREE.Vector3
): THREE.Vector3 {
  const relSec = (simTimeMs - buffer.windowStartMs) / 1000
  const maxIdx = buffer.numSteps - 1
  const exactStep = Math.max(0, Math.min(maxIdx, relSec / buffer.stepSeconds))
  const i0 = Math.floor(exactStep)
  const i1 = Math.min(maxIdx, i0 + 1)
  const alpha = exactStep - i0

  const base = objIndex * buffer.numSteps * 3
  const o0 = base + i0 * 3
  const o1 = base + i1 * 3

  const p = buffer.positions
  out.set(
    p[o0] + (p[o1] - p[o0]) * alpha,
    p[o0 + 1] + (p[o1 + 1] - p[o0 + 1]) * alpha,
    p[o0 + 2] + (p[o1 + 2] - p[o0 + 2]) * alpha
  )
  return out
}
