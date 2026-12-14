import { useEffect, useMemo } from 'react'
import { Line } from '@react-three/drei'
import * as THREE from 'three'
import { eciKmToScene } from '../lib/orbitalMath'
import { useAppStore } from '../store/useAppStore'
import { createSatelliteBusGeometry, createSolarWingsGeometry } from './spacecraftGeometries'

const PLANE_COLORS = [
  '#22d3ee',
  '#8b5cf6',
  '#34d399',
  '#f59e0b',
  '#ec4899',
  '#38bdf8',
  '#a78bfa',
  '#fb7185',
]

export function ConstellationOverlay() {
  const constellation = useAppStore((s) => s.constellationPreview)

  const satParts = useMemo(
    () => ({
      bus: createSatelliteBusGeometry(),
      wings: createSolarWingsGeometry(),
    }),
    []
  )

  useEffect(() => {
    return () => {
      satParts.bus.dispose()
      satParts.wings.dispose()
    }
  }, [satParts])

  const sceneData = useMemo(() => {
    if (!constellation) return null
    const satVecs = constellation.satellites.map((s) =>
      eciKmToScene(s.eci_km[0], s.eci_km[1], s.eci_km[2], new THREE.Vector3())
    )
    const orbits = constellation.plane_orbits.map((ring) =>
      ring.map((pt) => eciKmToScene(pt[0], pt[1], pt[2], new THREE.Vector3()))
    )

    // Build merged LineSegments geometry for glowing inter-satellite links
    const linkArr = new Float32Array(constellation.isl_links.length * 6)
    let ptr = 0
    for (const lk of constellation.isl_links) {
      const a = satVecs[lk.from_idx]
      const b = satVecs[lk.to_idx]
      if (!a || !b) continue
      linkArr[ptr++] = a.x
      linkArr[ptr++] = a.y
      linkArr[ptr++] = a.z
      linkArr[ptr++] = b.x
      linkArr[ptr++] = b.y
      linkArr[ptr++] = b.z
    }
    const islGeo = new THREE.BufferGeometry()
    islGeo.setAttribute('position', new THREE.BufferAttribute(linkArr, 3))

    return { satVecs, orbits, islGeo }
  }, [constellation])

  useEffect(() => {
    return () => {
      sceneData?.islGeo.dispose()
    }
  }, [sceneData])

  if (!constellation || !sceneData) return null

  return (
    <group>
      {/* Colored Orbital Planes */}
      {sceneData.orbits.map((pts, idx) => (
        <Line
          key={`plane-${idx}`}
          points={pts}
          color={PLANE_COLORS[idx % PLANE_COLORS.length]}
          lineWidth={1.6}
          transparent
          opacity={0.75}
        />
      ))}

      {/* Inter-Satellite Links */}
      <lineSegments geometry={sceneData.islGeo}>
        <lineBasicMaterial color="#22d3ee" transparent opacity={0.42} />
      </lineSegments>

      {/* Constellation Spacecraft Nodes */}
      {constellation.satellites.map((sat, idx) => (
        <group key={sat.id} position={sceneData.satVecs[idx]} scale={1.5}>
          <mesh geometry={satParts.bus}>
            <meshStandardMaterial
              color={PLANE_COLORS[sat.plane_idx % PLANE_COLORS.length]}
              metalness={0.8}
              roughness={0.28}
            />
          </mesh>
          <mesh geometry={satParts.wings}>
            <meshStandardMaterial
              color="#38bdf8"
              emissive="#0c4a6e"
              emissiveIntensity={0.4}
              metalness={0.65}
              roughness={0.25}
            />
          </mesh>
        </group>
      ))}
    </group>
  )
}
