import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { KM_TO_SCENE, eciKmToScene } from '../lib/orbitalMath'
import { useAppStore } from '../store/useAppStore'
import { createJaggedShardGeometry } from './spacecraftGeometries'

const MU_SCENE = 398600.4418 * Math.pow(KM_TO_SCENE, 3)

export function KesslerOverlay() {
  const kesslerVisual = useAppStore((s) => s.kesslerVisual)
  const { camera } = useThree()

  const meshRef = useRef<THREE.InstancedMesh>(null)
  const shockRingRef = useRef<THREE.Mesh>(null)
  const elapsedRef = useRef(0)
  const shakeRemainingRef = useRef(0)

  const dummy = useMemo(() => new THREE.Object3D(), [])
  const shardGeo = useMemo(() => createJaggedShardGeometry(), [])

  useEffect(() => {
    return () => shardGeo.dispose()
  }, [shardGeo])

  // Precompute per-fragment circular orbital plane vectors in Three.js scene space
  const fragStates = useMemo(() => {
    if (!kesslerVisual) return []
    return kesslerVisual.fragments.map((f) => {
      const pos = eciKmToScene(
        f.pos_eci_km[0],
        f.pos_eci_km[1],
        f.pos_eci_km[2],
        new THREE.Vector3()
      )
      const vel = new THREE.Vector3(
        f.vel_eci_kms[0] * KM_TO_SCENE,
        f.vel_eci_kms[2] * KM_TO_SCENE,
        -f.vel_eci_kms[1] * KM_TO_SCENE
      )
      return {
        pos,
        vel,
        gen: f.generation,
      }
    })
  }, [kesslerVisual])

  const epicenterScene = useMemo(() => {
    if (!kesslerVisual) return new THREE.Vector3()
    return eciKmToScene(
      kesslerVisual.epicenterEci[0],
      kesslerVisual.epicenterEci[1],
      kesslerVisual.epicenterEci[2],
      new THREE.Vector3()
    )
  }, [kesslerVisual])

  useEffect(() => {
    if (!kesslerVisual) return
    elapsedRef.current = 0
    shakeRemainingRef.current = 0.75

    // Reset instanced fragment colors (Gen 0 amber, Gen 1+ crimson)
    if (meshRef.current) {
      const col = new THREE.Color()
      fragStates.forEach((fs, idx) => {
        col.set(fs.gen === 0 ? '#f59e0b' : '#ef4444')
        meshRef.current!.setColorAt(idx, col)
      })
      if (meshRef.current.instanceColor) {
        meshRef.current.instanceColor.needsUpdate = true
      }
    }
  }, [kesslerVisual, fragStates])

  useFrame((_, delta) => {
    if (!kesslerVisual || fragStates.length === 0) return

    const dtSim = Math.min(delta, 0.05) * 180.0 * kesslerVisual.speed
    elapsedRef.current += dtSim

    // Subtle decaying camera shake on trigger
    if (shakeRemainingRef.current > 0) {
      shakeRemainingRef.current = Math.max(0, shakeRemainingRef.current - delta)
      const amp = 0.045 * (shakeRemainingRef.current / 0.75)
      camera.position.x += (Math.random() - 0.5) * amp
      camera.position.y += (Math.random() - 0.5) * amp
    }

    // Expanding shockwave ring
    if (shockRingRef.current) {
      const shockT = Math.min(1.0, elapsedRef.current / 600.0)
      shockRingRef.current.position.copy(epicenterScene)
      shockRingRef.current.lookAt(0, 0, 0)
      const scale = 0.05 + shockT * 1.15
      shockRingRef.current.scale.setScalar(scale)
      const mat = shockRingRef.current.material as THREE.MeshBasicMaterial
      mat.opacity = Math.max(0, 0.85 * (1.0 - shockT))
    }

    // Sub-stepped Newtonian central-gravity integration for realistic expanding orbital shell
    if (meshRef.current) {
      const subDt = dtSim / 2.0
      for (let i = 0; i < fragStates.length; i++) {
        const st = fragStates[i]
        for (let s = 0; s < 2; s++) {
          const r2 = st.pos.lengthSq()
          const r = Math.sqrt(r2)
          if (r > 1.95) {
            const acc = -MU_SCENE / (r2 * r)
            st.vel.addScaledVector(st.pos, acc * subDt)
            st.pos.addScaledVector(st.vel, subDt)
          }
        }
        dummy.position.copy(st.pos)
        dummy.rotation.set(elapsedRef.current * 0.015 + i, elapsedRef.current * 0.02 - i, i)
        dummy.scale.setScalar(st.gen === 0 ? 1.0 : 1.35)
        dummy.updateMatrix()
        meshRef.current.setMatrixAt(i, dummy.matrix)
      }
      meshRef.current.instanceMatrix.needsUpdate = true
    }
  })

  if (!kesslerVisual || fragStates.length === 0) return null

  return (
    <group>
      <mesh ref={shockRingRef}>
        <ringGeometry args={[0.08, 0.14, 48]} />
        <meshBasicMaterial
          color="#ef4444"
          transparent
          opacity={0.85}
          side={THREE.DoubleSide}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      <instancedMesh
        ref={meshRef}
        args={[shardGeo, undefined, fragStates.length]}
        frustumCulled={false}
      >
        <meshStandardMaterial metalness={0.75} roughness={0.45} flatShading toneMapped={false} />
      </instancedMesh>
    </group>
  )
}
