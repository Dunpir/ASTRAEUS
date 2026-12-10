import { useEffect, useMemo, useRef, useState } from 'react'
import { OrbitControls, Stars, Line } from '@react-three/drei'
import { Canvas, useFrame } from '@react-three/fiber'
import { AlertTriangle, Pause, Play, RotateCcw, ShieldCheck } from 'lucide-react'
import * as THREE from 'three'
import type { ConjunctionEvent, ManeuverResult } from '../api/types'
import { RecordClipButton } from '../components/RecordClipButton'
import {
  createJaggedShardGeometry,
  createRubbleChunkGeometry,
  createSolarPanelTexture,
} from './spacecraftGeometries'

interface SplitProps {
  event: ConjunctionEvent | null
  maneuver: ManeuverResult | null
  strategyLabel: string
}

interface ShardMotion {
  dir: THREE.Vector3
  speed: number
  rotAxis: THREE.Vector3
  rotSpeed: number
  scale: number
}

const SHARD_COUNT = 52
const EMBER_COUNT = 28

/**
 * Shared dynamic 3D separation line connecting spacecraft and incoming debris without reallocating.
 */
function DynamicSeparationLine({
  p1Ref,
  p2Ref,
  color,
  visible = true,
}: {
  p1Ref: React.MutableRefObject<THREE.Vector3>
  p2Ref: React.MutableRefObject<THREE.Vector3>
  color: string
  visible?: boolean
}) {
  const lineGeo = useMemo(() => {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3))
    return geo
  }, [])
  const lineMat = useMemo(
    () => new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.78 }),
    [color]
  )
  const lineObj = useMemo(() => new THREE.Line(lineGeo, lineMat), [lineGeo, lineMat])

  useEffect(() => {
    return () => {
      lineGeo.dispose()
      lineMat.dispose()
    }
  }, [lineGeo, lineMat])

  useFrame(() => {
    lineObj.visible = visible
    if (!visible) return
    const pos = lineGeo.attributes.position as THREE.BufferAttribute
    pos.setXYZ(0, p1Ref.current.x, p1Ref.current.y, p1Ref.current.z)
    pos.setXYZ(1, p2Ref.current.x, p2Ref.current.y, p2Ref.current.z)
    pos.needsUpdate = true
  })

  return <primitive object={lineObj} />
}

/**
 * Reusable detailed miniature spacecraft (MLI gold bus + blue solar arrays + high-gain antenna).
 */
function DetailedSpacecraft({
  solarTex,
  thrusterActive = false,
  visible = true,
}: {
  solarTex: THREE.CanvasTexture
  thrusterActive?: boolean
  visible?: boolean
}) {
  const plumeRef = useRef<THREE.Mesh>(null)

  useFrame(({ clock }) => {
    if (plumeRef.current && thrusterActive) {
      const pulse = 0.85 + Math.sin(clock.elapsedTime * 32) * 0.25
      plumeRef.current.scale.set(pulse, 0.9 + pulse * 0.25, pulse)
    }
  })

  if (!visible) return null

  return (
    <group>
      <mesh>
        <boxGeometry args={[0.32, 0.26, 0.36]} />
        <meshStandardMaterial color="#e0a93b" metalness={0.85} roughness={0.28} />
      </mesh>
      <mesh position={[0, 0, 0.22]}>
        <cylinderGeometry args={[0.11, 0.13, 0.1, 12]} />
        <meshStandardMaterial color="#cfd8e3" metalness={0.8} roughness={0.32} />
      </mesh>
      <mesh position={[0, 0.2, 0]} rotation={[0.2, 0, 0]}>
        <coneGeometry args={[0.14, 0.08, 16, 1, true]} />
        <meshStandardMaterial
          color="#e8eef7"
          metalness={0.7}
          roughness={0.35}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh position={[-0.68, 0, 0]}>
        <boxGeometry args={[0.92, 0.025, 0.34]} />
        <meshStandardMaterial map={solarTex} color="#9fc4ff" metalness={0.45} roughness={0.35} />
      </mesh>
      <mesh position={[0.68, 0, 0]}>
        <boxGeometry args={[0.92, 0.025, 0.34]} />
        <meshStandardMaterial map={solarTex} color="#9fc4ff" metalness={0.45} roughness={0.35} />
      </mesh>
      {thrusterActive && (
        <mesh ref={plumeRef} position={[0, -0.28, -0.14]} rotation={[Math.PI, 0, 0]}>
          <coneGeometry args={[0.11, 0.52, 14]} />
          <meshBasicMaterial color="#38bdf8" transparent opacity={0.88} />
        </mesh>
      )}
    </group>
  )
}

function EncounterBackdrop() {
  return (
    <>
      <ambientLight intensity={0.55} />
      <directionalLight position={[6, 8, 5]} intensity={1.7} color="#fff7ed" />
      <pointLight position={[-5, 2, -4]} intensity={0.6} color="#1c64f2" />
      <Stars radius={45} depth={30} count={900} factor={2} saturation={0.1} fade />
      <mesh position={[0, -18.2, 0]}>
        <sphereGeometry args={[16.2, 48, 32]} />
        <meshStandardMaterial
          color="#0a2548"
          emissive="#071a38"
          emissiveIntensity={0.45}
          roughness={0.75}
          metalness={0.15}
        />
      </mesh>
      <mesh position={[0, -18.2, 0]}>
        <sphereGeometry args={[16.38, 48, 32]} />
        <meshBasicMaterial color="#1c64f2" transparent opacity={0.14} side={THREE.BackSide} />
      </mesh>
    </>
  )
}

function WithoutAstraeusScene({ tRef }: { tRef: React.MutableRefObject<number> }) {
  const satGroupRef = useRef<THREE.Group>(null)
  const debrisRef = useRef<THREE.Mesh>(null)
  const flashRef = useRef<THREE.Mesh>(null)
  const ringRef = useRef<THREE.Mesh>(null)
  const shardsRef = useRef<THREE.InstancedMesh>(null)
  const embersRef = useRef<THREE.InstancedMesh>(null)
  const satPosRef = useRef(new THREE.Vector3(-4.5, 0, 0))
  const debPosRef = useRef(new THREE.Vector3(1.6, 0, 4.6))
  const [destroyed, setDestroyed] = useState(false)
  const lastDestroyedRef = useRef(false)

  const solarTex = useMemo(() => createSolarPanelTexture(), [])
  const rubbleGeo = useMemo(() => createRubbleChunkGeometry(), [])
  const shardGeo = useMemo(() => createJaggedShardGeometry(), [])
  const emberGeo = useMemo(() => new THREE.SphereGeometry(0.032, 6, 6), [])

  const shardMotions = useMemo<ShardMotion[]>(() => {
    const items: ShardMotion[] = []
    for (let i = 0; i < SHARD_COUNT; i++) {
      const a = (i * 2.39996) % (Math.PI * 2)
      const elev = Math.sin(i * 1.73) * 0.85
      const dir = new THREE.Vector3(Math.cos(a), elev, Math.sin(a)).normalize()
      items.push({
        dir,
        speed: 1.5 + ((i * 37) % 23) * 0.24,
        rotAxis: new THREE.Vector3(Math.sin(i), Math.cos(i * 1.3), Math.sin(i * 0.7)).normalize(),
        rotSpeed: 3.5 + (i % 7) * 1.3,
        scale: 3.2 + (i % 5) * 1.4,
      })
    }
    return items
  }, [])

  const dummy = useMemo(() => new THREE.Object3D(), [])

  useEffect(() => {
    return () => {
      solarTex.dispose()
      rubbleGeo.dispose()
      shardGeo.dispose()
      emberGeo.dispose()
    }
  }, [solarTex, rubbleGeo, shardGeo, emberGeo])

  useFrame(({ camera }) => {
    const t = tRef.current // [-1, 1], impact at t >= 0
    const hit = t >= 0
    if (hit !== lastDestroyedRef.current) {
      lastDestroyedRef.current = hit
      setDestroyed(hit)
    }

    satPosRef.current.set(t * 4.8, Math.sin(t * 0.4) * 0.08, 0)
    if (satGroupRef.current) {
      satGroupRef.current.position.copy(satPosRef.current)
      satGroupRef.current.rotation.set(0, 0.25, 0)
    }

    debPosRef.current.set(-t * 1.75, Math.sin(t * 0.8) * 0.12, -t * 4.9)
    if (debrisRef.current) {
      debrisRef.current.position.copy(debPosRef.current)
      debrisRef.current.rotation.x += 0.05
      debrisRef.current.rotation.y += 0.04
    }

    const post = Math.max(0, t)
    if (flashRef.current) {
      flashRef.current.visible = hit && post < 0.38
      const s = 0.25 + post * 5.8
      flashRef.current.scale.setScalar(s)
      const mat = flashRef.current.material as THREE.MeshBasicMaterial
      mat.opacity = Math.max(0, 0.94 - post * 2.7)
    }
    if (ringRef.current) {
      ringRef.current.visible = hit && post < 0.85
      const s = 0.35 + post * 7.6
      ringRef.current.scale.setScalar(s)
      const mat = ringRef.current.material as THREE.MeshBasicMaterial
      mat.opacity = Math.max(0, 0.88 - post * 1.15)
    }
    if (shardsRef.current) {
      shardsRef.current.visible = hit
      if (hit) {
        for (let i = 0; i < SHARD_COUNT; i++) {
          const m = shardMotions[i]
          dummy.position.set(
            post * 1.45 + m.dir.x * post * m.speed,
            m.dir.y * post * m.speed * 0.9,
            m.dir.z * post * m.speed
          )
          dummy.rotation.set(
            m.rotAxis.x * post * m.rotSpeed,
            m.rotAxis.y * post * m.rotSpeed,
            m.rotAxis.z * post * m.rotSpeed
          )
          dummy.scale.setScalar(m.scale)
          dummy.updateMatrix()
          shardsRef.current.setMatrixAt(i, dummy.matrix)
        }
        shardsRef.current.instanceMatrix.needsUpdate = true
      }
    }
    if (embersRef.current) {
      embersRef.current.visible = hit && post < 0.72
      if (hit && post < 0.72) {
        for (let i = 0; i < EMBER_COUNT; i++) {
          const m = shardMotions[(i * 2) % SHARD_COUNT]
          const fadeScale = Math.max(0.15, (0.72 - post) * 2.2)
          dummy.position.set(
            post * 0.9 + m.dir.x * post * (m.speed * 1.45),
            m.dir.y * post * (m.speed * 1.45),
            m.dir.z * post * (m.speed * 1.45)
          )
          dummy.rotation.set(0, 0, 0)
          dummy.scale.setScalar(fadeScale)
          dummy.updateMatrix()
          embersRef.current.setMatrixAt(i, dummy.matrix)
        }
        embersRef.current.instanceMatrix.needsUpdate = true
      }
    }

    if (hit && post < 0.16) {
      const mag = (0.16 - post) * 0.45
      camera.position.x = 3.2 + Math.sin(post * 190) * mag
      camera.position.y = 2.0 + Math.cos(post * 230) * mag
    } else {
      camera.position.lerp(new THREE.Vector3(3.2, 2.0, 4.4), 0.12)
    }
  })

  return (
    <>
      <EncounterBackdrop />
      <Line
        points={[
          [-4.8, 0, 0],
          [0, 0, 0],
          [4.8, 0, 0],
        ]}
        color="#e4002b"
        lineWidth={1.6}
        dashed
        dashSize={0.22}
        gapSize={0.14}
      />
      <Line
        points={[
          [1.75, 0, 4.9],
          [0, 0, 0],
          [-1.75, 0, -4.9],
        ]}
        color="#fdb81e"
        lineWidth={1.5}
        dashed
        dashSize={0.2}
        gapSize={0.14}
      />

      <DynamicSeparationLine
        p1Ref={satPosRef}
        p2Ref={debPosRef}
        color="#ff6b81"
        visible={!destroyed}
      />

      <group ref={satGroupRef}>
        <DetailedSpacecraft solarTex={solarTex} visible={!destroyed} />
      </group>

      <mesh ref={debrisRef} geometry={rubbleGeo} scale={[16, 16, 16]}>
        <meshStandardMaterial
          color="#cbd5e1"
          emissive="#e4002b"
          emissiveIntensity={0.75}
          metalness={0.85}
          roughness={0.3}
        />
      </mesh>

      <mesh ref={flashRef} visible={false}>
        <sphereGeometry args={[0.6, 20, 20]} />
        <meshBasicMaterial color="#fdb81e" transparent opacity={0.9} />
      </mesh>
      <mesh ref={ringRef} visible={false} rotation={[Math.PI / 2.4, 0.2, 0]}>
        <torusGeometry args={[0.55, 0.045, 12, 40]} />
        <meshBasicMaterial color="#e4002b" transparent opacity={0.85} />
      </mesh>

      <instancedMesh ref={shardsRef} args={[shardGeo, undefined, SHARD_COUNT]} visible={false}>
        <meshStandardMaterial
          color="#f97316"
          emissive="#e4002b"
          emissiveIntensity={0.85}
          metalness={0.75}
          roughness={0.35}
        />
      </instancedMesh>

      <instancedMesh ref={embersRef} args={[emberGeo, undefined, EMBER_COUNT]} visible={false}>
        <meshBasicMaterial color="#fde047" transparent opacity={0.9} />
      </instancedMesh>

      <OrbitControls enablePan={false} enableZoom={false} />
    </>
  )
}

function WithAstraeusScene({ tRef }: { tRef: React.MutableRefObject<number> }) {
  const satGroupRef = useRef<THREE.Group>(null)
  const debrisRef = useRef<THREE.Mesh>(null)
  const shieldRef = useRef<THREE.Mesh>(null)
  const satPosRef = useRef(new THREE.Vector3(-4.8, 0, 0))
  const debPosRef = useRef(new THREE.Vector3(1.75, 0, 4.9))
  const [thrusterOn, setThrusterOn] = useState(false)
  const lastThrusterRef = useRef(false)

  const solarTex = useMemo(() => createSolarPanelTexture(), [])
  const rubbleGeo = useMemo(() => createRubbleChunkGeometry(), [])

  const safePathPoints = useMemo<[number, number, number][]>(() => {
    const pts: [number, number, number][] = []
    for (let i = 0; i <= 40; i++) {
      const t = -1 + (i / 40) * 2
      const u = Math.max(0, Math.min(1, (t + 0.72) / 0.78))
      const smooth = u * u * (3 - 2 * u)
      pts.push([t * 4.8, smooth * 1.15, -smooth * 0.62])
    }
    return pts
  }, [])

  useEffect(() => {
    return () => {
      solarTex.dispose()
      rubbleGeo.dispose()
    }
  }, [solarTex, rubbleGeo])

  useFrame(() => {
    const t = tRef.current
    const burning = t >= -0.72 && t <= -0.18
    if (burning !== lastThrusterRef.current) {
      lastThrusterRef.current = burning
      setThrusterOn(burning)
    }

    const u = Math.max(0, Math.min(1, (t + 0.72) / 0.78))
    const smooth = u * u * (3 - 2 * u)
    satPosRef.current.set(t * 4.8, smooth * 1.15, -smooth * 0.62)
    if (satGroupRef.current) {
      satGroupRef.current.position.copy(satPosRef.current)
      satGroupRef.current.rotation.set(burning ? 0.14 : 0, 0.25, burning ? 0.18 : 0)
    }

    debPosRef.current.set(-t * 1.75, Math.sin(t * 0.8) * 0.12, -t * 4.9)
    if (debrisRef.current) {
      debrisRef.current.position.copy(debPosRef.current)
      debrisRef.current.rotation.x += 0.05
      debrisRef.current.rotation.y += 0.04
    }

    if (shieldRef.current) {
      const nearTca = Math.abs(t) < 0.28
      shieldRef.current.visible = nearTca
      if (nearTca) {
        const mat = shieldRef.current.material as THREE.MeshBasicMaterial
        mat.opacity = 0.24 * (1 - Math.abs(t) / 0.28)
      }
    }
  })

  return (
    <>
      <EncounterBackdrop />

      <Line
        points={[
          [-4.8, 0, 0],
          [0, 0, 0],
          [4.8, 0, 0],
        ]}
        color="#64748b"
        lineWidth={1.1}
        dashed
        dashSize={0.22}
        gapSize={0.14}
      />
      <Line points={safePathPoints} color="#34d399" lineWidth={2.2} />
      <Line
        points={[
          [1.75, 0, 4.9],
          [0, 0, 0],
          [-1.75, 0, -4.9],
        ]}
        color="#fdb81e"
        lineWidth={1.5}
        dashed
        dashSize={0.2}
        gapSize={0.14}
      />

      <DynamicSeparationLine p1Ref={satPosRef} p2Ref={debPosRef} color="#34d399" />

      <group ref={satGroupRef}>
        <DetailedSpacecraft solarTex={solarTex} thrusterActive={thrusterOn} visible />
        <mesh ref={shieldRef} visible={false}>
          <sphereGeometry args={[0.82, 24, 24]} />
          <meshBasicMaterial color="#34d399" transparent opacity={0.18} wireframe />
        </mesh>
      </group>

      <mesh ref={debrisRef} geometry={rubbleGeo} scale={[16, 16, 16]}>
        <meshStandardMaterial
          color="#cbd5e1"
          emissive="#fdb81e"
          emissiveIntensity={0.55}
          metalness={0.85}
          roughness={0.3}
        />
      </mesh>

      <OrbitControls enablePan={false} enableZoom={false} />
    </>
  )
}

export function AvoidanceSplitComparison({ event, maneuver, strategyLabel }: SplitProps) {
  const tRef = useRef(-0.98)
  const splitContainerRef = useRef<HTMLDivElement>(null)
  const [playing, setPlaying] = useState(true)
  const [speedMult, setSpeedMult] = useState<0.5 | 1 | 2>(1)
  const [progress, setProgress] = useState(-0.98)

  useEffect(() => {
    tRef.current = -0.98
    setProgress(-0.98)
    setPlaying(true)
  }, [event?.id])

  useEffect(() => {
    if (!playing) return
    let rafId = 0
    let last = performance.now()
    let lastUiSync = last
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      // Slower ~14s cinematic cycle at 1x speed so approach, burn, impact, and drift read clearly
      let next = tRef.current + dt * 0.14 * speedMult
      if (next > 1.0) {
        next = -1.0
      }
      tRef.current = next
      if (now - lastUiSync >= 50) {
        lastUiSync = now
        setProgress(next)
      }
      rafId = requestAnimationFrame(tick)
    }
    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [playing, speedMult])

  const handleScrub = (val: number) => {
    tRef.current = val
    setProgress(val)
  }

  // Span T-120s .. TCA 0s .. T+90s
  const secondsFromTca = progress < 0 ? Math.round(progress * 120) : Math.round(progress * 90)
  const timeTag =
    secondsFromTca < 0
      ? `T${secondsFromTca}s`
      : secondsFromTca === 0
        ? 'TCA 0s'
        : `T+${secondsFromTca}s`
  const impacted = progress >= 0
  const burning = progress >= -0.72 && progress <= -0.18

  const satName = event?.primary_name ?? 'ACTIVE PAYLOAD'
  const debrisName = event?.secondary_name ?? 'DEBRIS FRAGMENT'
  const safeMissKm = maneuver ? maneuver.final_miss_km.toFixed(2) : '6.40'
  const deltaV = maneuver ? maneuver.delta_v_ms.toFixed(2) : '1.42'
  const fuelKg = maneuver ? maneuver.fuel_kg.toFixed(2) : '0.29'

  return (
    <div className="flex h-full min-h-0 flex-col bg-black">
      {/* Dual Split 3D Viewport Grid */}
      <div
        ref={splitContainerRef}
        className="grid min-h-0 flex-1 auto-rows-fr grid-cols-1 gap-px bg-white/15 md:grid-cols-2"
      >
        {/* LEFT: WITHOUT ASTRAEUS */}
        <div className="relative h-full min-h-[260px] w-full overflow-hidden bg-[#04060b]">
          <div className="absolute inset-0">
            <Canvas
              camera={{ position: [3.2, 2.0, 4.4], fov: 42 }}
              dpr={[1, 1.5]}
              gl={{ antialias: true, preserveDrawingBuffer: true }}
            >
              <WithoutAstraeusScene tRef={tRef} />
            </Canvas>
          </div>

          <div className="pointer-events-none absolute left-3 right-3 top-3 flex items-start justify-between gap-2">
            <div className="rounded-sm border border-[#e4002b]/60 bg-black/85 px-2.5 py-1.5 backdrop-blur">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-white">
                <AlertTriangle className="h-3.5 w-3.5 text-[#e4002b]" />
                Without ASTRAEUS
              </div>
              <div className="text-[10px] text-[#9aa0a6]">No avoidance burn · Nominal track</div>
            </div>

            <span
              className={`rounded-sm px-2 py-1 font-mono-telemetry text-[10px] font-bold uppercase ${
                impacted
                  ? 'animate-pulse bg-[#e4002b] text-white'
                  : 'border border-amber-400/50 bg-black/80 text-amber-300'
              }`}
            >
              {impacted ? 'DESTROYED AT TCA' : 'COLLISION COURSE'}
            </span>
          </div>

          <div className="pointer-events-none absolute bottom-3 left-3 right-3 rounded-sm border border-white/15 bg-black/85 px-3 py-2 font-mono-telemetry text-[10px] backdrop-blur">
            <div className="flex items-center justify-between text-[#9aa0a6]">
              <span>ASSET: {satName}</span>
              <span className="text-amber-300">THREAT: {debrisName}</span>
            </div>
            <div className="mt-1 flex items-center justify-between">
              <span className={impacted ? 'font-bold text-[#ff6b81]' : 'text-amber-200'}>
                {impacted
                  ? 'MISS: 0.00 km (DIRECT HIT)'
                  : `SEPARATION: ${(Math.abs(progress) * 14.2).toFixed(2)} km`}
              </span>
              <span className="text-[#9aa0a6]">
                {impacted ? '+320 DEBRIS SHARDS SPAWNED' : 'Pc > 1.0e-3'}
              </span>
            </div>
          </div>
        </div>

        {/* RIGHT: WITH ASTRAEUS */}
        <div className="relative h-full min-h-[260px] w-full overflow-hidden bg-[#04060b]">
          <div className="absolute inset-0">
            <Canvas
              camera={{ position: [3.2, 2.0, 4.4], fov: 42 }}
              dpr={[1, 1.5]}
              gl={{ antialias: true, preserveDrawingBuffer: true }}
            >
              <WithAstraeusScene tRef={tRef} />
            </Canvas>
          </div>

          <div className="pointer-events-none absolute left-3 right-3 top-3 flex items-start justify-between gap-2">
            <div className="rounded-sm border border-emerald-400/55 bg-black/85 px-2.5 py-1.5 backdrop-blur">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-white">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                With ASTRAEUS ({strategyLabel})
              </div>
              <div className="text-[10px] text-[#9aa0a6]">
                Autonomous Δv = {deltaV} m/s · Fuel {fuelKg} kg
              </div>
            </div>

            <span
              className={`rounded-sm px-2 py-1 font-mono-telemetry text-[10px] font-bold uppercase ${
                burning
                  ? 'bg-[#0b3d91] text-cyan-200'
                  : impacted
                    ? 'bg-emerald-500 text-black'
                    : 'border border-emerald-400/40 bg-black/80 text-emerald-300'
              }`}
            >
              {burning ? 'THRUSTER BURN' : impacted ? 'CLEARED · INTACT' : 'ARMED'}
            </span>
          </div>

          <div className="pointer-events-none absolute bottom-3 left-3 right-3 rounded-sm border border-white/15 bg-black/85 px-3 py-2 font-mono-telemetry text-[10px] backdrop-blur">
            <div className="flex items-center justify-between text-[#9aa0a6]">
              <span>ASSET: {satName}</span>
              <span className="text-emerald-300">SAFE MISS: +{safeMissKm} km</span>
            </div>
            <div className="mt-1 flex items-center justify-between">
              <span className="text-emerald-300">
                {burning
                  ? 'EXECUTING MANEUVER BURN'
                  : impacted
                    ? 'CONJUNCTION AVOIDED · 100% INTACT'
                    : 'PRE-BURN STANDBY'}
              </span>
              <span className="text-[#9aa0a6]">
                RESIDUAL Pc: {maneuver ? maneuver.residual_pc.toExponential(1) : '3.2e-6'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Synchronized Timeline Scrubber, Speed Toggle & Video Capture */}
      <div className="flex flex-wrap items-center gap-2.5 border-t border-white/15 bg-[#0b0d12] px-3 py-2.5 text-xs">
        <button
          type="button"
          onClick={() => setPlaying((p) => !p)}
          className="inline-flex items-center gap-1.5 rounded-sm bg-[#e4002b] px-2.5 py-1.5 font-semibold text-white hover:bg-[#c40025]"
        >
          {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          {playing ? 'Pause' : 'Play'}
        </button>

        <button
          type="button"
          onClick={() => {
            handleScrub(-0.98)
            setPlaying(true)
          }}
          className="inline-flex items-center gap-1 rounded-sm border border-white/20 bg-black px-2 py-1.5 font-semibold text-white hover:border-white/45"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Replay
        </button>

        <div className="flex items-center rounded-sm border border-white/15 bg-black p-0.5">
          {([0.5, 1, 2] as const).map((sp) => (
            <button
              key={sp}
              type="button"
              onClick={() => setSpeedMult(sp)}
              className={`rounded-sm px-1.5 py-0.5 font-mono-telemetry text-[10px] font-semibold ${
                speedMult === sp ? 'bg-[#0b3d91] text-white' : 'text-[#9aa0a6] hover:text-white'
              }`}
            >
              {sp}x
            </button>
          ))}
        </div>

        <div className="flex min-w-[140px] flex-1 items-center gap-2">
          <span className="font-mono-telemetry text-[11px] font-bold text-[#fdb81e]">
            {timeTag}
          </span>
          <input
            type="range"
            min={-1}
            max={1}
            step={0.005}
            value={progress}
            onChange={(e) => {
              setPlaying(false)
              handleScrub(Number(e.target.value))
            }}
            aria-label="Synchronized collision vs avoidance timeline"
            className="w-full accent-[#e4002b]"
          />
        </div>

        <RecordClipButton targetRef={splitContainerRef} clipName="astraeus-impact-vs-avoid" />
      </div>
    </div>
  )
}
