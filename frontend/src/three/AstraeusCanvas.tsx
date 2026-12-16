import { Suspense, useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Line, OrbitControls, Stars } from '@react-three/drei'
import { Bloom, ChromaticAberration, EffectComposer, Vignette } from '@react-three/postprocessing'
import * as THREE from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import { CanvasErrorBoundary } from '../components/CanvasErrorBoundary'
import { type PropagationBuffer, sampleObjectPosition } from '../hooks/useOrbitalPropagation'
import { useAppStore } from '../store/useAppStore'
import { EarthGlobe } from './EarthGlobe'
import { OrbitalTraffic } from './OrbitalTraffic'
import { ConjunctionOverlay } from './ConjunctionOverlay'
import { KesslerOverlay } from './KesslerOverlay'
import { AvoidanceOverlay } from './AvoidanceOverlay'
import { ConstellationOverlay } from './ConstellationOverlay'
import {
  SCENE_EARTH_RADIUS,
  computeGmstRad,
  eciKmToScene,
  latLonToLocalEarthPos,
} from '../lib/orbitalMath'

interface CameraRigProps {
  mode: 'landing' | 'control'
  buffer: PropagationBuffer | null
  controlsRef: React.RefObject<OrbitControlsImpl | null>
}

function CameraRig({ mode, buffer, controlsRef }: CameraRigProps) {
  const { camera } = useThree()
  const trackingObjectId = useAppStore((s) => s.trackingObjectId)
  const trackFocusNonce = useAppStore((s) => s.trackFocusNonce)
  const focusedConjunction = useAppStore((s) => s.focusedConjunction)
  const focusTriggerNonce = useAppStore((s) => s.focusTriggerNonce)
  const focusedGroundStation = useAppStore((s) => s.focusedGroundStation)
  const stationFocusNonce = useAppStore((s) => s.stationFocusNonce)
  const flyInProgress = useRef(0)
  const prevTargetPos = useRef<THREE.Vector3 | null>(null)
  const trackFlyProgress = useRef(1)
  const trackFlyStartOffset = useRef(new THREE.Vector3())
  const trackFlyEndOffset = useRef(new THREE.Vector3())
  const trackOffsetScratch = useRef(new THREE.Vector3())
  const stationFlyProgress = useRef(1)
  const stationStartDir = useRef(new THREE.Vector3(0, 0, 1))
  const stationStartDist = useRef(6.5)
  const yAxis = useMemo(() => new THREE.Vector3(0, 1, 0), [])
  const stationLocal = useMemo(() => new THREE.Vector3(), [])
  const stationGoalDir = useMemo(() => new THREE.Vector3(), [])
  const stationSlerpQuat = useMemo(() => new THREE.Quaternion(), [])
  const stationCurDir = useMemo(() => new THREE.Vector3(), [])
  const conjFlyTarget = useRef<THREE.Vector3 | null>(null)
  const conjCamPos = useRef<THREE.Vector3 | null>(null)
  const tempPos = useRef(new THREE.Vector3())

  useEffect(() => {
    if (mode === 'landing') {
      camera.position.set(11.5, 4.2, 11.5)
      flyInProgress.current = 0
    } else {
      camera.position.set(4.3, 2.2, 4.8)
    }
  }, [mode, camera])

  useEffect(() => {
    prevTargetPos.current = null
    if (trackingObjectId) {
      conjFlyTarget.current = null
      conjCamPos.current = null
      stationFlyProgress.current = 1
      trackFlyProgress.current = 0
    } else {
      trackFlyProgress.current = 1
    }
  }, [trackingObjectId, trackFocusNonce])

  useEffect(() => {
    if (stationFocusNonce > 0 && focusedGroundStation) {
      conjFlyTarget.current = null
      conjCamPos.current = null
      stationStartDir.current.copy(camera.position).normalize()
      stationStartDist.current = Math.max(3.4, camera.position.length())
      stationFlyProgress.current = 0
    }
  }, [stationFocusNonce, focusedGroundStation, camera])

  useEffect(() => {
    if (focusTriggerNonce > 0 && focusedConjunction) {
      const p1 = eciKmToScene(
        focusedConjunction.primary_eci_km[0],
        focusedConjunction.primary_eci_km[1],
        focusedConjunction.primary_eci_km[2],
        new THREE.Vector3()
      )
      const p2 = eciKmToScene(
        focusedConjunction.secondary_eci_km[0],
        focusedConjunction.secondary_eci_km[1],
        focusedConjunction.secondary_eci_km[2],
        new THREE.Vector3()
      )
      const mid = p1.add(p2).multiplyScalar(0.5)
      const camOffset = mid
        .clone()
        .normalize()
        .multiplyScalar(0.65)
        .add(new THREE.Vector3(0.25, 0.25, 0.25))
      conjFlyTarget.current = mid
      conjCamPos.current = mid.clone().add(camOffset)
    }
  }, [focusTriggerNonce, focusedConjunction])

  useFrame((_, delta) => {
    // Cinematic fly-in on landing page (frame Earth on right side so left headline sits cleanly over black space)
    if (mode === 'landing') {
      if (flyInProgress.current < 1) {
        flyInProgress.current = Math.min(1, flyInProgress.current + delta * 0.45)
        const ease = 1 - Math.pow(1 - flyInProgress.current, 3)
        camera.position.lerpVectors(
          new THREE.Vector3(10.5, 3.8, 10.5),
          new THREE.Vector3(3.8, 1.15, 5.2),
          ease
        )
      }
      if (controlsRef.current) {
        controlsRef.current.target.set(-1.15, -0.08, 0)
      }
      camera.lookAt(-1.15, -0.08, 0)
      return
    }

    // Smooth conjunction fly-to when triggered
    if (mode === 'control' && conjFlyTarget.current && conjCamPos.current && controlsRef.current) {
      camera.position.lerp(conjCamPos.current, 0.1)
      controlsRef.current.target.lerp(conjFlyTarget.current, 0.14)
      if (camera.position.distanceTo(conjCamPos.current) < 0.04) {
        conjFlyTarget.current = null
        conjCamPos.current = null
      }
      return
    }

    // Rotate smoothly around Earth to frame the selected Ground Station dead-center
    if (
      mode === 'control' &&
      !trackingObjectId &&
      focusedGroundStation &&
      stationFlyProgress.current < 1 &&
      controlsRef.current
    ) {
      stationFlyProgress.current = Math.min(1, stationFlyProgress.current + delta * 1.45)
      const ease = 1 - Math.pow(1 - stationFlyProgress.current, 3)
      const tMs = useAppStore.getState().simTimeMs
      const gmst = computeGmstRad(tMs)
      latLonToLocalEarthPos(
        focusedGroundStation.lat,
        focusedGroundStation.lon,
        SCENE_EARTH_RADIUS,
        stationLocal
      )
      stationLocal.applyAxisAngle(yAxis, gmst)
      stationGoalDir.copy(stationLocal).normalize()

      stationSlerpQuat.setFromUnitVectors(stationStartDir.current, stationGoalDir)
      const partialQuat = new THREE.Quaternion().slerpQuaternions(
        new THREE.Quaternion(),
        stationSlerpQuat,
        ease
      )
      stationCurDir.copy(stationStartDir.current).applyQuaternion(partialQuat).normalize()
      const dist = THREE.MathUtils.lerp(stationStartDist.current, 4.35, ease)
      camera.position.copy(stationCurDir).multiplyScalar(dist)
      controlsRef.current.target.lerp(stationLocal.clone().multiplyScalar(0.35), 0.18)
      return
    }

    // Track mode: fly smoothly toward the selected entity and continuously follow its orbit
    if (mode === 'control' && trackingObjectId && buffer && controlsRef.current) {
      const idx = buffer.idToIndex.get(trackingObjectId)
      if (idx !== undefined) {
        const tMs = useAppStore.getState().simTimeMs
        sampleObjectPosition(buffer, idx, tMs, tempPos.current)
        if (!prevTargetPos.current) {
          trackFlyStartOffset.current.copy(camera.position).sub(tempPos.current)
          trackFlyEndOffset.current
            .copy(tempPos.current)
            .normalize()
            .multiplyScalar(0.58)
            .add(new THREE.Vector3(0.22, 0.16, 0.22))
          prevTargetPos.current = tempPos.current.clone()
        } else if (trackFlyProgress.current < 1) {
          trackFlyProgress.current = Math.min(1, trackFlyProgress.current + delta * 2.1)
          const ease = 1 - Math.pow(1 - trackFlyProgress.current, 3)
          trackOffsetScratch.current.lerpVectors(
            trackFlyStartOffset.current,
            trackFlyEndOffset.current,
            ease
          )
          camera.position.copy(tempPos.current).add(trackOffsetScratch.current)
          prevTargetPos.current.copy(tempPos.current)
        } else {
          const shift = tempPos.current.clone().sub(prevTargetPos.current)
          camera.position.add(shift)
          prevTargetPos.current.copy(tempPos.current)
        }
        controlsRef.current.target.lerp(tempPos.current, 0.3)
      }
    } else if (
      mode === 'control' &&
      !trackingObjectId &&
      !focusedConjunction &&
      controlsRef.current
    ) {
      controlsRef.current.target.lerp(new THREE.Vector3(0, 0, 0), 0.1)
    }
  })

  return null
}

function FpsMonitor() {
  const frames = useRef(0)
  const lastTime = useRef(performance.now())
  const lowStreak = useRef(0)
  const setFps = useAppStore((s) => s.setFps)

  useFrame(() => {
    frames.current += 1
    const now = performance.now()
    if (now - lastTime.current >= 1000) {
      const measured = Math.round((frames.current * 1000) / (now - lastTime.current))
      setFps(measured)
      frames.current = 0
      lastTime.current = now

      // Automatic quality fallback if FPS stays below 32 fps for 4 consecutive seconds
      const { quality, setQuality } = useAppStore.getState()
      if (measured > 0 && measured < 32) {
        lowStreak.current += 1
        if (lowStreak.current >= 4) {
          lowStreak.current = 0
          if (quality === 'high') setQuality('medium')
          else if (quality === 'medium') setQuality('low')
        }
      } else {
        lowStreak.current = 0
      }
    }
  })

  return null
}

interface AstraeusCanvasProps {
  mode: 'landing' | 'control'
  buffer: PropagationBuffer | null
  interactive?: boolean
  autoRotate?: boolean
  onGlobeClick?: (latDeg: number, lonDeg: number) => void
}

export function AstraeusCanvas({
  mode,
  buffer,
  interactive = true,
  autoRotate = false,
  onGlobeClick,
}: AstraeusCanvasProps) {
  const layers = useAppStore((s) => s.layers)
  const quality = useAppStore((s) => s.quality)
  const focusedConjunction = useAppStore((s) => s.focusedConjunction)
  const plannedOrbitPoints = useAppStore((s) => s.plannedOrbitPoints)
  const controlsRef = useRef<OrbitControlsImpl | null>(null)
  const caOffset = useMemo(() => new THREE.Vector2(0.00035, 0.00035), [])

  const plannedScenePts = useMemo(() => {
    if (!plannedOrbitPoints || plannedOrbitPoints.length < 2) return null
    return plannedOrbitPoints.map((pt) => eciKmToScene(pt[0], pt[1], pt[2], new THREE.Vector3()))
  }, [plannedOrbitPoints])

  return (
    <CanvasErrorBoundary>
      <Canvas
        dpr={quality === 'low' ? [1, 1] : [1, 2]}
        camera={{ fov: 42, near: 0.1, far: 180, position: [4.8, 2.2, 5.2] }}
        gl={{
          antialias: quality !== 'low',
          powerPreference: 'high-performance',
          preserveDrawingBuffer: true,
        }}
        onPointerMissed={() => {
          if (interactive && mode === 'control') {
            useAppStore.getState().setTrackingObjectId(null)
          }
        }}
      >
        <color attach="background" args={['#000000']} />
        <ambientLight intensity={0.75} />
        <directionalLight position={[10, 4, 8]} intensity={2.2} />
        <directionalLight position={[-8, -3, -6]} intensity={0.65} color="#7dd3fc" />

        <Stars
          radius={75}
          depth={45}
          count={quality === 'low' ? 1800 : 4200}
          factor={3.4}
          saturation={0.2}
          fade
          speed={0.4}
        />

        <Suspense fallback={null}>
          <EarthGlobe
            showGroundStations={mode === 'control' ? layers.groundStations : false}
            showClouds={layers.clouds}
            showDayNight={layers.dayNight}
            showLabels={mode === 'control' ? layers.labels : false}
            onGlobeClick={onGlobeClick}
          />
          <OrbitalTraffic buffer={buffer} interactive={interactive} />
          {mode === 'control' && <ConjunctionOverlay event={focusedConjunction} />}
          {mode === 'control' && <KesslerOverlay />}
          {mode === 'control' && <AvoidanceOverlay />}
          {mode === 'control' && <ConstellationOverlay />}
          {mode === 'control' && plannedScenePts && (
            <Line
              points={plannedScenePts}
              color="#34d399"
              lineWidth={2.5}
              transparent
              opacity={0.95}
            />
          )}
        </Suspense>

        <CameraRig mode={mode} buffer={buffer} controlsRef={controlsRef} />
        <FpsMonitor />

        <OrbitControls
          ref={controlsRef}
          enableDamping
          dampingFactor={0.07}
          enablePan={false}
          enableZoom={mode === 'control'}
          enableRotate={mode === 'control'}
          autoRotate={autoRotate}
          autoRotateSpeed={0.35}
          minDistance={2.45}
          maxDistance={26}
        />

        {quality !== 'low' && (
          <EffectComposer multisampling={0}>
            <Bloom mipmapBlur luminanceThreshold={0.78} intensity={0.45} radius={0.55} />
            <Vignette eskil={false} offset={0.22} darkness={0.45} />
            <ChromaticAberration offset={caOffset} radialModulation modulationOffset={0.6} />
          </EffectComposer>
        )}
      </Canvas>
    </CanvasErrorBoundary>
  )
}
