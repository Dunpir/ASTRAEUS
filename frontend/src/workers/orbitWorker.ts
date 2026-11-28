// Web Worker for transforming compact ECI km tracks into Three.js Float32Array scene buffers.
export interface WorkerInput {
  requestId: number
  numObjects: number
  numSteps: number
  kmToScene: number
  // Parallel arrays aligned with catalog index
  flats: (number[] | undefined)[]
}

export interface WorkerOutput {
  requestId: number
  positions: Float32Array
}

self.onmessage = (e: MessageEvent<WorkerInput>) => {
  const { requestId, numObjects, numSteps, kmToScene, flats } = e.data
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
      positions[dst] = xKm * kmToScene
      positions[dst + 1] = zKm * kmToScene
      positions[dst + 2] = -yKm * kmToScene
    }
  }
  const out: WorkerOutput = { requestId, positions }
  ;(
    self as unknown as { postMessage: (msg: WorkerOutput, transfer: Transferable[]) => void }
  ).postMessage(out, [positions.buffer])
}
