import { useMemo } from 'react'
import { Html, Line } from '@react-three/drei'
import * as THREE from 'three'
import type { ConjunctionEvent } from '../api/types'
import { KM_TO_SCENE, eciKmToScene } from '../lib/orbitalMath'

interface ConjunctionOverlayProps {
  event: ConjunctionEvent | null
}

/**
 * Compute an orientation quaternion aligning local ellipsoid axes
 * (radial = X, along-track = Y, cross-track = Z) to the object's ECI orbit frame.
 */
function buildCovarianceQuaternion(
  posScene: THREE.Vector3,
  velEci: [number, number, number]
): THREE.Quaternion {
  const radial = posScene.clone().normalize()
  const velScene = new THREE.Vector3(velEci[0], velEci[2], -velEci[1]).normalize()
  const cross = new THREE.Vector3().crossVectors(radial, velScene).normalize()
  const along = new THREE.Vector3().crossVectors(cross, radial).normalize()
  const mat = new THREE.Matrix4().makeBasis(radial, along, cross)
  return new THREE.Quaternion().setFromRotationMatrix(mat)
}

export function ConjunctionOverlay({ event }: ConjunctionOverlayProps) {
  const geometryData = useMemo(() => {
    if (!event) return null
    const p1 = eciKmToScene(
      event.primary_eci_km[0],
      event.primary_eci_km[1],
      event.primary_eci_km[2],
      new THREE.Vector3()
    )
    const p2 = eciKmToScene(
      event.secondary_eci_km[0],
      event.secondary_eci_km[1],
      event.secondary_eci_km[2],
      new THREE.Vector3()
    )
    const q1 = buildCovarianceQuaternion(p1, event.primary_vel_kms)
    const q2 = buildCovarianceQuaternion(p2, event.secondary_vel_kms)

    // Exaggerate 1-sigma covariance visually so ellipsoid overlap at km-scale is clearly inspectable from LEO orbit
    const visScale = 120 * KM_TO_SCENE
    const s1 = new THREE.Vector3(
      Math.max(0.028, event.primary_cov_radii_km[0] * visScale),
      Math.max(0.055, event.primary_cov_radii_km[1] * visScale),
      Math.max(0.035, event.primary_cov_radii_km[2] * visScale)
    )
    const s2 = new THREE.Vector3(
      Math.max(0.028, event.secondary_cov_radii_km[0] * visScale),
      Math.max(0.06, event.secondary_cov_radii_km[1] * visScale),
      Math.max(0.038, event.secondary_cov_radii_km[2] * visScale)
    )

    const midpoint = p1.clone().add(p2).multiplyScalar(0.5)
    return { p1, p2, q1, q2, s1, s2, midpoint }
  }, [event])

  if (!event || !geometryData) return null

  const { p1, p2, q1, q2, s1, s2, midpoint } = geometryData

  return (
    <group>
      {/* Primary Object Uncertainty Ellipsoid */}
      <group position={p1} quaternion={q1}>
        <mesh scale={s1}>
          <sphereGeometry args={[1, 24, 18]} />
          <meshBasicMaterial color="#22d3ee" transparent opacity={0.22} depthWrite={false} />
        </mesh>
        <mesh scale={s1}>
          <sphereGeometry args={[1, 16, 12]} />
          <meshBasicMaterial
            color="#22d3ee"
            wireframe
            transparent
            opacity={0.45}
            depthWrite={false}
          />
        </mesh>
      </group>

      {/* Secondary Object Uncertainty Ellipsoid */}
      <group position={p2} quaternion={q2}>
        <mesh scale={s2}>
          <sphereGeometry args={[1, 24, 18]} />
          <meshBasicMaterial color="#ef4444" transparent opacity={0.24} depthWrite={false} />
        </mesh>
        <mesh scale={s2}>
          <sphereGeometry args={[1, 16, 12]} />
          <meshBasicMaterial
            color="#f59e0b"
            wireframe
            transparent
            opacity={0.5}
            depthWrite={false}
          />
        </mesh>
      </group>

      {/* Encounter Separation Vector */}
      <Line
        points={[p1, p2]}
        color="#ef4444"
        lineWidth={2}
        dashed
        dashSize={0.012}
        gapSize={0.008}
      />

      {/* TCA Marker Label */}
      <group position={midpoint}>
        <Html distanceFactor={8} zIndexRange={[30, 0]} className="pointer-events-none">
          <div className="whitespace-nowrap rounded-sm border border-red-400/50 bg-black/95 px-2.5 py-1 font-mono text-[10px] text-red-200 shadow-xl">
            <div className="font-semibold text-amber-300">
              TCA MISS: {event.miss_distance_km.toFixed(2)} km
            </div>
            <div className="text-[9px] text-ink-muted">
              Pc {event.collision_probability.toExponential(2)} •{' '}
              {event.relative_velocity_kms.toFixed(1)} km/s
            </div>
          </div>
        </Html>
      </group>
    </group>
  )
}
