import { useMemo } from 'react'
import { Line } from '@react-three/drei'
import * as THREE from 'three'
import { eciKmToScene } from '../lib/orbitalMath'
import { useAppStore } from '../store/useAppStore'

export function AvoidanceOverlay() {
  const avoidanceArcs = useAppStore((s) => s.avoidanceArcs)

  const sceneArcs = useMemo(() => {
    if (!avoidanceArcs) return null
    const toVec = (arr: [number, number, number][]) =>
      arr.map((pt) => eciKmToScene(pt[0], pt[1], pt[2], new THREE.Vector3()))
    return {
      nominal: toVec(avoidanceArcs.nominal),
      classical: toVec(avoidanceArcs.classical),
      rl: toVec(avoidanceArcs.rl),
    }
  }, [avoidanceArcs])

  if (!sceneArcs) return null

  return (
    <group>
      {sceneArcs.nominal.length >= 2 && (
        <Line
          points={sceneArcs.nominal}
          color="#ef4444"
          lineWidth={1.6}
          dashed
          dashSize={0.03}
          gapSize={0.02}
        />
      )}
      {sceneArcs.classical.length >= 2 && (
        <Line points={sceneArcs.classical} color="#22d3ee" lineWidth={2.4} />
      )}
      {sceneArcs.rl.length >= 2 && <Line points={sceneArcs.rl} color="#34d399" lineWidth={2.4} />}
    </group>
  )
}
