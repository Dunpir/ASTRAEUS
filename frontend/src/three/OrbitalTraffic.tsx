import { useEffect, useMemo, useRef } from 'react'
import { type ThreeEvent, useFrame } from '@react-three/fiber'
import { Html, Line } from '@react-three/drei'
import * as THREE from 'three'
import { type PropagationBuffer, sampleObjectPosition } from '../hooks/useOrbitalPropagation'
import {
  KM_TO_SCENE,
  SCENE_EARTH_RADIUS,
  computeGmstRad,
  sceneToGeodetic,
} from '../lib/orbitalMath'
import { useAppStore } from '../store/useAppStore'
import {
  createJaggedShardGeometry,
  createRocketBodyGeometry,
  createRubbleChunkGeometry,
  createSatelliteBusGeometry,
  createSatelliteDishGeometry,
  createSolarPanelTexture,
  createSolarWingsGeometry,
} from './spacecraftGeometries'

const FLAGSHIP_NAMES = new Set(['ISS (ZARYA)', 'CSS (TIANHE)', 'HST (HUBBLE)', 'GOES 16'])
const STATION_NAMES = new Set(['ISS (ZARYA)', 'CSS (TIANHE)'])
const TELESCOPE_NAMES = new Set(['HST (HUBBLE)'])

const RISK_HEX: Record<string, string> = {
  low: '#94a3b8',
  moderate: '#f59e0b',
  high: '#fb923c',
  critical: '#ef4444',
}

const OKABE_ITO_RISK_HEX: Record<string, string> = {
  low: '#748599',
  moderate: '#56b4e9',
  high: '#e69f00',
  critical: '#cc79a7',
}

interface OrbitalTrafficProps {
  buffer: PropagationBuffer | null
  interactive?: boolean
  onSelectPosition?: (pos: THREE.Vector3) => void
}

function deterministicHash(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123
  return x - Math.floor(x)
}

export function OrbitalTraffic({
  buffer,
  interactive = true,
  onSelectPosition,
}: OrbitalTrafficProps) {
  // Multi-part instanced satellite meshes (4 draw calls for 150+ satellites)
  const satBusRef = useRef<THREE.InstancedMesh>(null)
  const satWingsRef = useRef<THREE.InstancedMesh>(null)
  const satDishRef = useRef<THREE.InstancedMesh>(null)
  const satBeaconRef = useRef<THREE.InstancedMesh>(null)
  const satHitRef = useRef<THREE.InstancedMesh>(null)

  // 3 distinct procedural rubble archetypes for 3,000 debris objects
  const shardMeshRef = useRef<THREE.InstancedMesh>(null)
  const chunkMeshRef = useRef<THREE.InstancedMesh>(null)
  const rocketMeshRef = useRef<THREE.InstancedMesh>(null)

  const selectedRingRef = useRef<THREE.Mesh>(null)
  const selectedLabelGroupRef = useRef<THREE.Group>(null)

  const layers = useAppStore((s) => s.layers)
  const colorBlindPalette = useAppStore((s) => s.colorBlindPalette)
  const selectedObjectId = useAppStore((s) => s.selectedObjectId)
  const selectAndTrackObject = useAppStore((s) => s.selectAndTrackObject)
  const setSelectedTelemetry = useAppStore((s) => s.setSelectedTelemetry)

  const dummy = useMemo(() => new THREE.Object3D(), [])
  const tempVec = useMemo(() => new THREE.Vector3(), [])
  const nextVec = useMemo(() => new THREE.Vector3(), [])
  const radialVec = useMemo(() => new THREE.Vector3(), [])
  const velDir = useMemo(() => new THREE.Vector3(), [])
  const sideVec = useMemo(() => new THREE.Vector3(), [])
  const fwdVec = useMemo(() => new THREE.Vector3(), [])
  const rotMat = useMemo(() => new THREE.Matrix4(), [])
  const beaconDummy = useMemo(() => new THREE.Object3D(), [])
  const lastTelemetryUpdateRef = useRef(0)

  // Procedural geometries & solar texture (created once, disposed cleanly)
  const assets = useMemo(() => {
    return {
      busGeo: createSatelliteBusGeometry(),
      wingsGeo: createSolarWingsGeometry(),
      dishGeo: createSatelliteDishGeometry(),
      solarTex: createSolarPanelTexture(),
      shardGeo: createJaggedShardGeometry(),
      chunkGeo: createRubbleChunkGeometry(),
      rocketGeo: createRocketBodyGeometry(),
      hitSphereGeo: new THREE.SphereGeometry(0.052, 8, 8),
    }
  }, [])

  useEffect(() => {
    return () => {
      assets.busGeo.dispose()
      assets.wingsGeo.dispose()
      assets.dishGeo.dispose()
      assets.solarTex.dispose()
      assets.shardGeo.dispose()
      assets.chunkGeo.dispose()
      assets.rocketGeo.dispose()
      assets.hitSphereGeo.dispose()
    }
  }, [assets])

  // Split satellites (standard vs hero stations) & partition debris into 3 rubble buckets
  const partitioned = useMemo(() => {
    if (!buffer) {
      return {
        regularSatIndices: [] as number[],
        stationSatIndices: [] as number[],
        telescopeSatIndices: [] as number[],
        shardIndices: [] as number[],
        chunkIndices: [] as number[],
        rocketIndices: [] as number[],
      }
    }
    const regularSatIndices: number[] = []
    const stationSatIndices: number[] = []
    const telescopeSatIndices: number[] = []
    for (const idx of buffer.satIndices) {
      const n = buffer.objects[idx].name
      if (STATION_NAMES.has(n)) stationSatIndices.push(idx)
      else if (TELESCOPE_NAMES.has(n)) telescopeSatIndices.push(idx)
      else regularSatIndices.push(idx)
    }

    const shardIndices: number[] = []
    const chunkIndices: number[] = []
    const rocketIndices: number[] = []
    for (const idx of buffer.debrisIndices) {
      const obj = buffer.objects[idx]
      if (obj.object_type === 'Rocket Body') {
        rocketIndices.push(idx)
      } else if (obj.norad_id % 2 === 0) {
        shardIndices.push(idx)
      } else {
        chunkIndices.push(idx)
      }
    }
    return {
      regularSatIndices,
      stationSatIndices,
      telescopeSatIndices,
      shardIndices,
      chunkIndices,
      rocketIndices,
    }
  }, [buffer])

  // Precompute deterministic tumble & anisotropic scale parameters per debris archetype
  const debrisTumble = useMemo(() => {
    const buildParams = (indices: number[]) =>
      indices.map((objIdx) => {
        const h1 = deterministicHash(objIdx + 1)
        const h2 = deterministicHash(objIdx + 17)
        const h3 = deterministicHash(objIdx + 53)
        return {
          rx0: h1 * Math.PI * 2,
          ry0: h2 * Math.PI * 2,
          rz0: h3 * Math.PI * 2,
          spinX: (h1 - 0.5) * 1.4,
          spinY: (h2 - 0.5) * 1.6,
          sx: 0.75 + h1 * 0.85,
          sy: 0.7 + h2 * 0.8,
          sz: 0.75 + h3 * 0.9,
        }
      })
    return {
      shard: buildParams(partitioned.shardIndices),
      chunk: buildParams(partitioned.chunkIndices),
      rocket: buildParams(partitioned.rocketIndices),
    }
  }, [partitioned])

  // Assign wide bounding spheres so dynamic InstancedMesh raycasting covers full orbital shells
  useEffect(() => {
    const wideSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 50)
    const meshes = [
      satBusRef.current,
      satWingsRef.current,
      satDishRef.current,
      satBeaconRef.current,
      satHitRef.current,
      shardMeshRef.current,
      chunkMeshRef.current,
      rocketMeshRef.current,
    ]
    for (const m of meshes) {
      if (m) m.boundingSphere = wideSphere
    }
  }, [buffer, partitioned, layers.satellites, layers.debris])

  // Assign realistic PBR colors (Kapton gold / titanium bus + metallic/risk-tinted rubble)
  useEffect(() => {
    if (!buffer) return

    if (satBusRef.current && satBeaconRef.current) {
      const busCol = new THREE.Color()
      const beaconCol = new THREE.Color()
      partitioned.regularSatIndices.forEach((objIdx, i) => {
        const obj = buffer.objects[objIdx]
        if (obj.orbit_regime === 'GEO' || obj.orbit_regime === 'MEO') {
          busCol.set('#e5b84b') // Kapton gold foil
          beaconCol.set('#a78bfa')
        } else if (obj.object_type === 'Science' || obj.object_type === 'Weather') {
          busCol.set('#cbd5e1') // Brushed aluminum + MLI
          beaconCol.set('#34d399')
        } else {
          busCol.set('#d4b46a') // Warm gold-titanium foil
          beaconCol.set('#22d3ee')
        }
        satBusRef.current!.setColorAt(i, busCol)
        satBeaconRef.current!.setColorAt(i, beaconCol)
      })
      if (satBusRef.current.instanceColor) satBusRef.current.instanceColor.needsUpdate = true
      if (satBeaconRef.current.instanceColor) satBeaconRef.current.instanceColor.needsUpdate = true
    }

    const palette = colorBlindPalette ? OKABE_ITO_RISK_HEX : RISK_HEX
    const colorDebrisMesh = (mesh: THREE.InstancedMesh | null, indices: number[]) => {
      if (!mesh) return
      const col = new THREE.Color()
      const metalTint = new THREE.Color()
      indices.forEach((objIdx, i) => {
        const obj = buffer.objects[objIdx]
        col.set(palette[obj.risk_level] ?? '#94a3b8')
        // Blend slightly with dark metallic slag so low-risk debris reads like space metal
        if (obj.risk_level === 'low') {
          const shade = 0.75 + deterministicHash(objIdx) * 0.45
          metalTint.setRGB(shade * 0.62, shade * 0.66, shade * 0.72)
          col.copy(metalTint)
        }
        mesh.setColorAt(i, col)
      })
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }

    colorDebrisMesh(shardMeshRef.current, partitioned.shardIndices)
    colorDebrisMesh(chunkMeshRef.current, partitioned.chunkIndices)
    colorDebrisMesh(rocketMeshRef.current, partitioned.rocketIndices)
  }, [buffer, partitioned, colorBlindPalette])

  // Build selected object's orbit curve points + projected ground track along Earth's surface
  const selectedOrbitPoints = useMemo(() => {
    if (!buffer || !selectedObjectId) return null
    const objIdx = buffer.idToIndex.get(selectedObjectId)
    if (objIdx === undefined) return null
    const pts: THREE.Vector3[] = []
    const groundPts: THREE.Vector3[] = []
    const colors: THREE.Color[] = []
    const base = objIdx * buffer.numSteps * 3
    for (let t = 0; t < buffer.numSteps; t++) {
      const o = base + t * 3
      const v = new THREE.Vector3(
        buffer.positions[o],
        buffer.positions[o + 1],
        buffer.positions[o + 2]
      )
      pts.push(v)
      if (v.lengthSq() > 0.1) {
        groundPts.push(
          v
            .clone()
            .normalize()
            .multiplyScalar(SCENE_EARTH_RADIUS + 0.007)
        )
      }
      const fade = 0.25 + 0.75 * (t / Math.max(1, buffer.numSteps - 1))
      colors.push(new THREE.Color('#ffffff').lerp(new THREE.Color('#1c64f2'), 1 - fade))
    }
    return { pts, groundPts, colors }
  }, [buffer, selectedObjectId])

  // Single merged geometry for "All Satellite Orbits"
  const allOrbitsGeometry = useMemo(() => {
    if (!buffer || !layers.allOrbits) return null
    const segmentsPerSat = buffer.numSteps - 1
    const totalVertices = buffer.satIndices.length * segmentsPerSat * 2
    const arr = new Float32Array(totalVertices * 3)
    let ptr = 0
    for (const objIdx of buffer.satIndices) {
      const base = objIdx * buffer.numSteps * 3
      for (let t = 0; t < segmentsPerSat; t++) {
        const a = base + t * 3
        const b = base + (t + 1) * 3
        arr[ptr++] = buffer.positions[a]
        arr[ptr++] = buffer.positions[a + 1]
        arr[ptr++] = buffer.positions[a + 2]
        arr[ptr++] = buffer.positions[b]
        arr[ptr++] = buffer.positions[b + 1]
        arr[ptr++] = buffer.positions[b + 2]
      }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(arr, 3))
    return geo
  }, [buffer, layers.allOrbits])

  useEffect(() => {
    return () => {
      allOrbitsGeometry?.dispose()
    }
  }, [allOrbitsGeometry])

  useFrame((state, delta) => {
    if (!buffer) return
    const appState = useAppStore.getState()
    appState.advanceSimTime(Math.min(delta, 0.1))
    const tMs = useAppStore.getState().simTimeMs
    const spinTime = state.clock.elapsedTime

    // 1. Update Multi-Part Satellites (oriented along Velocity + Earth Nadir)
    if (
      appState.layers.satellites &&
      satBusRef.current &&
      satWingsRef.current &&
      satDishRef.current &&
      satBeaconRef.current
    ) {
      const selId = appState.selectedObjectId
      for (let i = 0; i < partitioned.regularSatIndices.length; i++) {
        const objIdx = partitioned.regularSatIndices[i]
        sampleObjectPosition(buffer, objIdx, tMs, tempVec)
        sampleObjectPosition(buffer, objIdx, tMs + 15000, nextVec)

        velDir.subVectors(nextVec, tempVec)
        if (velDir.lengthSq() < 1e-10) velDir.set(1, 0, 0)
        else velDir.normalize()

        // Local Y = outward radial (so -Y dish points nadir at Earth), Z = velocity, X = solar wing span
        radialVec.copy(tempVec).normalize()
        sideVec.crossVectors(radialVec, velDir).normalize()
        if (sideVec.lengthSq() < 0.01) sideVec.set(1, 0, 0)
        fwdVec.crossVectors(sideVec, radialVec).normalize()

        rotMat.makeBasis(sideVec, radialVec, fwdVec)
        dummy.quaternion.setFromRotationMatrix(rotMat)
        dummy.position.copy(tempVec)
        const isSel = buffer.objects[objIdx].id === selId
        dummy.scale.setScalar(isSel ? 1.85 : 1.0)
        dummy.updateMatrix()

        satBusRef.current.setMatrixAt(i, dummy.matrix)
        satWingsRef.current.setMatrixAt(i, dummy.matrix)
        satDishRef.current.setMatrixAt(i, dummy.matrix)
        satHitRef.current?.setMatrixAt(i, dummy.matrix)

        // Small beacon tip offset along +Z nose
        beaconDummy.position.copy(tempVec).addScaledVector(fwdVec, 0.013 * (isSel ? 1.85 : 1.0))
        beaconDummy.scale.setScalar(isSel ? 1.6 : 1.0)
        beaconDummy.updateMatrix()
        satBeaconRef.current.setMatrixAt(i, beaconDummy.matrix)
      }
      satBusRef.current.instanceMatrix.needsUpdate = true
      satWingsRef.current.instanceMatrix.needsUpdate = true
      satDishRef.current.instanceMatrix.needsUpdate = true
      satBeaconRef.current.instanceMatrix.needsUpdate = true
      if (satHitRef.current) satHitRef.current.instanceMatrix.needsUpdate = true
    }

    // 2. Update 3 Rubble Debris Archetypes with tumbling motion (and optional Major-Debris-Only filter)
    const updateRubbleMesh = (
      mesh: THREE.InstancedMesh | null,
      indices: number[],
      params: typeof debrisTumble.shard
    ) => {
      if (!mesh || !appState.layers.debris) return
      const selId = appState.selectedObjectId
      const majorOnly = appState.majorDebrisOnly
      for (let i = 0; i < indices.length; i++) {
        const objIdx = indices[i]
        const obj = buffer.objects[objIdx]
        const isSel = obj.id === selId
        const isMajor =
          obj.object_type === 'Rocket Body' ||
          obj.rcs_m2 >= 0.26 ||
          obj.risk_level === 'high' ||
          obj.risk_level === 'critical'
        if (majorOnly && !isMajor && !isSel) {
          dummy.position.set(0, 0, 0)
          dummy.scale.set(0, 0, 0)
          dummy.updateMatrix()
          mesh.setMatrixAt(i, dummy.matrix)
          continue
        }
        const p = params[i]
        sampleObjectPosition(buffer, objIdx, tMs, tempVec)
        dummy.position.copy(tempVec)
        dummy.rotation.set(p.rx0 + spinTime * p.spinX, p.ry0 + spinTime * p.spinY, p.rz0)
        const mult = isSel ? 2.6 : majorOnly ? 1.55 : 1.0
        dummy.scale.set(p.sx * mult, p.sy * mult, p.sz * mult)
        dummy.updateMatrix()
        mesh.setMatrixAt(i, dummy.matrix)
      }
      mesh.instanceMatrix.needsUpdate = true
    }

    updateRubbleMesh(shardMeshRef.current, partitioned.shardIndices, debrisTumble.shard)
    updateRubbleMesh(chunkMeshRef.current, partitioned.chunkIndices, debrisTumble.chunk)
    updateRubbleMesh(rocketMeshRef.current, partitioned.rocketIndices, debrisTumble.rocket)

    // 3. Selected ring & throttled telemetry readout
    if (appState.selectedObjectId) {
      const selIdx = buffer.idToIndex.get(appState.selectedObjectId)
      if (selIdx !== undefined) {
        sampleObjectPosition(buffer, selIdx, tMs, tempVec)
        if (selectedRingRef.current) {
          selectedRingRef.current.position.copy(tempVec)
          selectedRingRef.current.lookAt(state.camera.position)
        }
        if (selectedLabelGroupRef.current) {
          selectedLabelGroupRef.current.position.copy(tempVec)
        }
        if (onSelectPosition) {
          onSelectPosition(tempVec)
        }
        const now = performance.now()
        if (now - lastTelemetryUpdateRef.current > 200) {
          lastTelemetryUpdateRef.current = now
          const geo = sceneToGeodetic(tempVec, computeGmstRad(tMs))
          setSelectedTelemetry(geo)
        }
      }
    }
  })

  if (!buffer) return null

  const selectedObj = selectedObjectId
    ? buffer.objects[buffer.idToIndex.get(selectedObjectId) ?? -1]
    : undefined

  const flagshipSatellites = layers.labels
    ? buffer.satIndices
        .map((idx) => ({ idx, obj: buffer.objects[idx] }))
        .filter(({ obj }) => FLAGSHIP_NAMES.has(obj.name) && obj.id !== selectedObjectId)
    : []

  const makeSelectHandler = (indices: number[]) => (e: ThreeEvent<MouseEvent>) => {
    if (!interactive || e.instanceId === undefined) return
    e.stopPropagation()
    const objIdx = indices[e.instanceId]
    if (objIdx !== undefined) {
      selectAndTrackObject(buffer.objects[objIdx].id)
    }
  }

  const pointerHandlers = interactive
    ? {
        onPointerOver: () => {
          document.body.style.cursor = 'pointer'
        },
        onPointerOut: () => {
          document.body.style.cursor = 'auto'
        },
      }
    : {}

  return (
    <group>
      {/* Multi-Part Active Satellites */}
      {layers.satellites && partitioned.regularSatIndices.length > 0 && (
        <group>
          <instancedMesh
            ref={satBusRef}
            args={[assets.busGeo, undefined, partitioned.regularSatIndices.length]}
            onClick={makeSelectHandler(partitioned.regularSatIndices)}
            onDoubleClick={makeSelectHandler(partitioned.regularSatIndices)}
            {...pointerHandlers}
            frustumCulled={false}
          >
            <meshStandardMaterial metalness={0.85} roughness={0.28} />
          </instancedMesh>

          <instancedMesh
            ref={satWingsRef}
            args={[assets.wingsGeo, undefined, partitioned.regularSatIndices.length]}
            onClick={makeSelectHandler(partitioned.regularSatIndices)}
            onDoubleClick={makeSelectHandler(partitioned.regularSatIndices)}
            {...pointerHandlers}
            frustumCulled={false}
          >
            <meshStandardMaterial
              map={assets.solarTex}
              color="#7dd3fc"
              emissive="#0c4a6e"
              emissiveIntensity={0.45}
              metalness={0.68}
              roughness={0.24}
            />
          </instancedMesh>

          <instancedMesh
            ref={satDishRef}
            args={[assets.dishGeo, undefined, partitioned.regularSatIndices.length]}
            onClick={makeSelectHandler(partitioned.regularSatIndices)}
            onDoubleClick={makeSelectHandler(partitioned.regularSatIndices)}
            {...pointerHandlers}
            frustumCulled={false}
          >
            <meshStandardMaterial color="#e2e8f0" metalness={0.75} roughness={0.25} />
          </instancedMesh>

          <instancedMesh
            ref={satBeaconRef}
            args={[undefined, undefined, partitioned.regularSatIndices.length]}
            onClick={makeSelectHandler(partitioned.regularSatIndices)}
            onDoubleClick={makeSelectHandler(partitioned.regularSatIndices)}
            {...pointerHandlers}
            frustumCulled={false}
          >
            <sphereGeometry args={[0.0042, 6, 6]} />
            <meshBasicMaterial toneMapped={false} />
          </instancedMesh>

          {/* Invisible enlarged picking spheres so clicking/double-clicking moving satellites is effortless */}
          {interactive && (
            <instancedMesh
              ref={satHitRef}
              args={[assets.hitSphereGeo, undefined, partitioned.regularSatIndices.length]}
              onClick={makeSelectHandler(partitioned.regularSatIndices)}
              onDoubleClick={makeSelectHandler(partitioned.regularSatIndices)}
              {...pointerHandlers}
              frustumCulled={false}
            >
              <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
            </instancedMesh>
          )}
        </group>
      )}

      {/* Hero Space Stations (ISS & Tiangong CSS with full truss + 8 solar wings) */}
      {layers.satellites &&
        partitioned.stationSatIndices.map((objIdx) => (
          <SpaceStationNode
            key={buffer.objects[objIdx].id}
            buffer={buffer}
            objIndex={objIdx}
            solarTex={assets.solarTex}
            isSelected={buffer.objects[objIdx].id === selectedObjectId}
            onSelect={() => {
              if (interactive) selectAndTrackObject(buffer.objects[objIdx].id)
            }}
          />
        ))}

      {/* Hero Hubble Space Telescope */}
      {layers.satellites &&
        partitioned.telescopeSatIndices.map((objIdx) => (
          <HubbleNode
            key={buffer.objects[objIdx].id}
            buffer={buffer}
            objIndex={objIdx}
            solarTex={assets.solarTex}
            isSelected={buffer.objects[objIdx].id === selectedObjectId}
            onSelect={() => {
              if (interactive) selectAndTrackObject(buffer.objects[objIdx].id)
            }}
          />
        ))}

      {/* 3-Archetype Tumbling Orbital Rubble Cloud */}
      {layers.debris && (
        <group>
          {partitioned.shardIndices.length > 0 && (
            <instancedMesh
              ref={shardMeshRef}
              args={[assets.shardGeo, undefined, partitioned.shardIndices.length]}
              onClick={makeSelectHandler(partitioned.shardIndices)}
              onDoubleClick={makeSelectHandler(partitioned.shardIndices)}
              {...pointerHandlers}
              frustumCulled={false}
            >
              <meshStandardMaterial metalness={0.78} roughness={0.48} flatShading />
            </instancedMesh>
          )}

          {partitioned.chunkIndices.length > 0 && (
            <instancedMesh
              ref={chunkMeshRef}
              args={[assets.chunkGeo, undefined, partitioned.chunkIndices.length]}
              onClick={makeSelectHandler(partitioned.chunkIndices)}
              onDoubleClick={makeSelectHandler(partitioned.chunkIndices)}
              {...pointerHandlers}
              frustumCulled={false}
            >
              <meshStandardMaterial metalness={0.7} roughness={0.55} flatShading />
            </instancedMesh>
          )}

          {partitioned.rocketIndices.length > 0 && (
            <instancedMesh
              ref={rocketMeshRef}
              args={[assets.rocketGeo, undefined, partitioned.rocketIndices.length]}
              onClick={makeSelectHandler(partitioned.rocketIndices)}
              onDoubleClick={makeSelectHandler(partitioned.rocketIndices)}
              {...pointerHandlers}
              frustumCulled={false}
            >
              <meshStandardMaterial metalness={0.82} roughness={0.38} flatShading />
            </instancedMesh>
          )}
        </group>
      )}

      {/* Selected Object Orbit Trail & Projected Surface Ground Track */}
      {layers.orbits && selectedOrbitPoints && selectedOrbitPoints.pts.length >= 2 && (
        <group>
          <Line
            points={selectedOrbitPoints.pts}
            vertexColors={selectedOrbitPoints.colors}
            lineWidth={1.75}
            transparent
            opacity={0.9}
          />
          {selectedOrbitPoints.groundPts.length >= 2 && (
            <Line
              points={selectedOrbitPoints.groundPts}
              color="#e4002b"
              lineWidth={1.1}
              dashed
              dashSize={0.04}
              gapSize={0.03}
              transparent
              opacity={0.55}
            />
          )}
        </group>
      )}

      {/* All Satellite Orbits */}
      {layers.allOrbits && allOrbitsGeometry && (
        <lineSegments geometry={allOrbitsGeometry}>
          <lineBasicMaterial color="#22d3ee" transparent opacity={0.14} />
        </lineSegments>
      )}

      {/* Peak Debris Congestion Risk Shells (800 km & 1400 km) */}
      {layers.riskShells && (
        <group>
          <mesh raycast={() => null}>
            <sphereGeometry args={[SCENE_EARTH_RADIUS + 800 * KM_TO_SCENE, 40, 28]} />
            <meshBasicMaterial
              color="#ef4444"
              wireframe
              transparent
              opacity={0.12}
              depthWrite={false}
            />
          </mesh>
          <mesh raycast={() => null}>
            <sphereGeometry args={[SCENE_EARTH_RADIUS + 1400 * KM_TO_SCENE, 36, 24]} />
            <meshBasicMaterial
              color="#f59e0b"
              wireframe
              transparent
              opacity={0.09}
              depthWrite={false}
            />
          </mesh>
        </group>
      )}

      {/* Selected Object Highlight Ring, Nadir Ground-Track Beam & Label */}
      {selectedObj && (
        <>
          <mesh ref={selectedRingRef} raycast={() => null}>
            <ringGeometry args={[0.055, 0.068, 28]} />
            <meshBasicMaterial color="#e4002b" side={THREE.DoubleSide} toneMapped={false} />
          </mesh>
          <NadirGroundBeam buffer={buffer} objId={selectedObj.id} />
          {layers.labels && (
            <group ref={selectedLabelGroupRef}>
              <Html distanceFactor={10} zIndexRange={[20, 0]} className="pointer-events-none">
                <div className="flex items-center gap-1.5 whitespace-nowrap rounded border border-white/45 bg-black/90 px-2 py-0.5 font-mono text-[10px] font-medium text-white shadow-lg">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#e4002b]" />
                  {selectedObj.name}
                </div>
              </Html>
            </group>
          )}
        </>
      )}

      {/* Flagship Satellite Labels */}
      {flagshipSatellites.map(({ idx, obj }) => (
        <FlagshipLabel
          key={obj.id}
          buffer={buffer}
          objIndex={idx}
          name={obj.name}
          interactive={interactive}
          onSelect={() => selectAndTrackObject(obj.id)}
        />
      ))}
    </group>
  )
}

function SpaceStationNode({
  buffer,
  objIndex,
  solarTex,
  isSelected,
  onSelect,
}: {
  buffer: PropagationBuffer
  objIndex: number
  solarTex: THREE.CanvasTexture
  isSelected: boolean
  onSelect: () => void
}) {
  const groupRef = useRef<THREE.Group>(null)
  const tmp = useMemo(() => new THREE.Vector3(), [])
  const next = useMemo(() => new THREE.Vector3(), [])
  const radial = useMemo(() => new THREE.Vector3(), [])
  const vel = useMemo(() => new THREE.Vector3(), [])
  const side = useMemo(() => new THREE.Vector3(), [])
  const fwd = useMemo(() => new THREE.Vector3(), [])
  const mat = useMemo(() => new THREE.Matrix4(), [])

  useFrame(() => {
    if (!groupRef.current) return
    const tMs = useAppStore.getState().simTimeMs
    sampleObjectPosition(buffer, objIndex, tMs, tmp)
    sampleObjectPosition(buffer, objIndex, tMs + 15000, next)
    vel.subVectors(next, tmp)
    if (vel.lengthSq() < 1e-10) vel.set(1, 0, 0)
    else vel.normalize()
    radial.copy(tmp).normalize()
    side.crossVectors(radial, vel).normalize()
    if (side.lengthSq() < 0.01) side.set(1, 0, 0)
    fwd.crossVectors(side, radial).normalize()
    mat.makeBasis(side, radial, fwd)
    groupRef.current.position.copy(tmp)
    groupRef.current.quaternion.setFromRotationMatrix(mat)
    groupRef.current.scale.setScalar(isSelected ? 1.7 : 1.2)
  })

  return (
    <group
      ref={groupRef}
      onClick={(e) => {
        e.stopPropagation()
        onSelect()
      }}
      onDoubleClick={(e) => {
        e.stopPropagation()
        onSelect()
      }}
      onPointerOver={() => {
        document.body.style.cursor = 'pointer'
      }}
      onPointerOut={() => {
        document.body.style.cursor = 'auto'
      }}
    >
      <mesh>
        <sphereGeometry args={[0.065, 8, 8]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>
      {/* Integrated Backbone Truss */}
      <mesh>
        <boxGeometry args={[0.115, 0.004, 0.004]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.85} roughness={0.3} />
      </mesh>
      {/* Pressurized Habitation & Lab Spine */}
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.007, 0.007, 0.048, 10]} />
        <meshStandardMaterial color="#f1f5f9" metalness={0.7} roughness={0.28} />
      </mesh>
      {/* Cross Node / Docking Module */}
      <mesh position={[0, 0, 0.01]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.0055, 0.0055, 0.028, 8]} />
        <meshStandardMaterial color="#e2e8f0" metalness={0.7} roughness={0.3} />
      </mesh>
      {/* 4 Pairs of Double Solar Array Wings */}
      {[-0.048, -0.032, 0.032, 0.048].map((xOff) => (
        <group key={xOff} position={[xOff, 0, 0]}>
          <mesh position={[0, 0, 0.022]}>
            <boxGeometry args={[0.011, 0.0014, 0.036]} />
            <meshStandardMaterial
              map={solarTex}
              color="#93c5fd"
              emissive="#b45309"
              emissiveIntensity={0.22}
              metalness={0.7}
              roughness={0.22}
            />
          </mesh>
          <mesh position={[0, 0, -0.022]}>
            <boxGeometry args={[0.011, 0.0014, 0.036]} />
            <meshStandardMaterial
              map={solarTex}
              color="#93c5fd"
              emissive="#b45309"
              emissiveIntensity={0.22}
              metalness={0.7}
              roughness={0.22}
            />
          </mesh>
        </group>
      ))}
      {/* Station Status Strobe */}
      <mesh position={[0, 0.01, 0]}>
        <sphereGeometry args={[0.0045, 8, 8]} />
        <meshBasicMaterial color="#34d399" toneMapped={false} />
      </mesh>
    </group>
  )
}

function FlagshipLabel({
  buffer,
  objIndex,
  name,
  interactive,
  onSelect,
}: {
  buffer: PropagationBuffer
  objIndex: number
  name: string
  interactive: boolean
  onSelect: () => void
}) {
  const groupRef = useRef<THREE.Group>(null)
  const tmp = useMemo(() => new THREE.Vector3(), [])

  useFrame(() => {
    if (!groupRef.current) return
    const tMs = useAppStore.getState().simTimeMs
    sampleObjectPosition(buffer, objIndex, tMs, tmp)
    groupRef.current.position.copy(tmp)
  })

  return (
    <group ref={groupRef}>
      <Html
        distanceFactor={12}
        zIndexRange={[10, 0]}
        className={interactive ? 'pointer-events-auto' : 'pointer-events-none'}
      >
        <button
          type="button"
          onClick={(e) => {
            if (!interactive) return
            e.stopPropagation()
            onSelect()
          }}
          onDoubleClick={(e) => {
            if (!interactive) return
            e.stopPropagation()
            onSelect()
          }}
          className="cursor-pointer whitespace-nowrap rounded border border-white/25 bg-black/85 px-1.5 py-0.5 font-mono text-[9px] text-white transition hover:border-[#e4002b] hover:bg-[#0b3d91]"
        >
          {name}
        </button>
      </Html>
    </group>
  )
}

function HubbleNode({
  buffer,
  objIndex,
  solarTex,
  isSelected,
  onSelect,
}: {
  buffer: PropagationBuffer
  objIndex: number
  solarTex: THREE.CanvasTexture
  isSelected: boolean
  onSelect: () => void
}) {
  const groupRef = useRef<THREE.Group>(null)
  const tmp = useMemo(() => new THREE.Vector3(), [])
  const next = useMemo(() => new THREE.Vector3(), [])
  const radial = useMemo(() => new THREE.Vector3(), [])
  const vel = useMemo(() => new THREE.Vector3(), [])
  const side = useMemo(() => new THREE.Vector3(), [])
  const fwd = useMemo(() => new THREE.Vector3(), [])
  const mat = useMemo(() => new THREE.Matrix4(), [])

  useFrame(() => {
    if (!groupRef.current) return
    const tMs = useAppStore.getState().simTimeMs
    sampleObjectPosition(buffer, objIndex, tMs, tmp)
    sampleObjectPosition(buffer, objIndex, tMs + 15000, next)
    vel.subVectors(next, tmp)
    if (vel.lengthSq() < 1e-10) vel.set(1, 0, 0)
    else vel.normalize()
    radial.copy(tmp).normalize()
    side.crossVectors(radial, vel).normalize()
    if (side.lengthSq() < 0.01) side.set(1, 0, 0)
    fwd.crossVectors(side, radial).normalize()
    mat.makeBasis(side, radial, fwd)
    groupRef.current.position.copy(tmp)
    groupRef.current.quaternion.setFromRotationMatrix(mat)
    groupRef.current.scale.setScalar(isSelected ? 1.8 : 1.3)
  })

  return (
    <group
      ref={groupRef}
      onClick={(e) => {
        e.stopPropagation()
        onSelect()
      }}
      onDoubleClick={(e) => {
        e.stopPropagation()
        onSelect()
      }}
      onPointerOver={() => {
        document.body.style.cursor = 'pointer'
      }}
      onPointerOut={() => {
        document.body.style.cursor = 'auto'
      }}
    >
      <mesh>
        <sphereGeometry args={[0.055, 8, 8]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>
      {/* Main Silver Optical Telescope Barrel */}
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.0085, 0.009, 0.042, 12]} />
        <meshStandardMaterial color="#e2e8f0" metalness={0.9} roughness={0.22} />
      </mesh>
      {/* Aft Equipment Bay */}
      <mesh position={[0, 0, -0.022]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.011, 0.011, 0.014, 8]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.85} roughness={0.3} />
      </mesh>
      {/* Open Aperture Door */}
      <mesh position={[0, 0.009, 0.024]} rotation={[Math.PI / 5, 0, 0]}>
        <boxGeometry args={[0.014, 0.0015, 0.012]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.85} roughness={0.25} />
      </mesh>
      {/* Twin Solar Arrays */}
      <mesh position={[-0.032, 0, 0]}>
        <boxGeometry args={[0.044, 0.0014, 0.014]} />
        <meshStandardMaterial map={solarTex} color="#93c5fd" metalness={0.65} roughness={0.22} />
      </mesh>
      <mesh position={[0.032, 0, 0]}>
        <boxGeometry args={[0.044, 0.0014, 0.014]} />
        <meshStandardMaterial map={solarTex} color="#93c5fd" metalness={0.65} roughness={0.22} />
      </mesh>
    </group>
  )
}

function NadirGroundBeam({ buffer, objId }: { buffer: PropagationBuffer; objId: string }) {
  const beamRef = useRef<THREE.Mesh>(null)
  const coneRef = useRef<THREE.Mesh>(null)
  const footprintRef = useRef<THREE.Mesh>(null)
  const satPos = useMemo(() => new THREE.Vector3(), [])
  const surfPos = useMemo(() => new THREE.Vector3(), [])
  const midPos = useMemo(() => new THREE.Vector3(), [])
  const upVec = useMemo(() => new THREE.Vector3(0, 1, 0), [])
  const dirVec = useMemo(() => new THREE.Vector3(), [])

  useFrame(() => {
    const idx = buffer.idToIndex.get(objId)
    if (idx === undefined) return
    const tMs = useAppStore.getState().simTimeMs
    sampleObjectPosition(buffer, idx, tMs, satPos)
    const r = satPos.length()
    if (r <= SCENE_EARTH_RADIUS + 0.01) return

    dirVec.copy(satPos).normalize()
    surfPos.copy(dirVec).multiplyScalar(SCENE_EARTH_RADIUS + 0.006)
    const beamLen = r - (SCENE_EARTH_RADIUS + 0.006)
    midPos.copy(surfPos).addScaledVector(dirVec, beamLen * 0.5)
    const swathRadius = Math.min(0.42, Math.max(0.05, beamLen * 0.42))

    if (beamRef.current) {
      beamRef.current.position.copy(midPos)
      beamRef.current.quaternion.setFromUnitVectors(upVec, dirVec)
      beamRef.current.scale.set(1, beamLen, 1)
    }
    if (coneRef.current) {
      coneRef.current.position.copy(midPos)
      coneRef.current.quaternion.setFromUnitVectors(upVec, dirVec)
      coneRef.current.scale.set(swathRadius, beamLen, swathRadius)
    }
    if (footprintRef.current) {
      footprintRef.current.position.copy(surfPos)
      footprintRef.current.lookAt(satPos)
      footprintRef.current.scale.setScalar(swathRadius / 0.042)
    }
  })

  return (
    <group>
      <mesh ref={beamRef} raycast={() => null}>
        <cylinderGeometry args={[0.002, 0.002, 1, 6]} />
        <meshBasicMaterial color="#e4002b" transparent opacity={0.55} depthWrite={false} />
      </mesh>
      {/* Translucent Sensor Swath FOV Cone */}
      <mesh ref={coneRef} raycast={() => null}>
        <coneGeometry args={[1, 1, 24, 1, true]} />
        <meshBasicMaterial
          color="#1c64f2"
          transparent
          opacity={0.14}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
      <mesh ref={footprintRef} raycast={() => null}>
        <ringGeometry args={[0.036, 0.042, 32]} />
        <meshBasicMaterial
          color="#e4002b"
          side={THREE.DoubleSide}
          transparent
          opacity={0.78}
          depthWrite={false}
        />
      </mesh>
    </group>
  )
}
