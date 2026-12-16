import { useMemo, useRef } from 'react'
import { type ThreeEvent, useFrame } from '@react-three/fiber'
import { Html, useTexture } from '@react-three/drei'
import * as THREE from 'three'
import {
  PRESET_GROUND_STATIONS,
  SCENE_EARTH_RADIUS,
  computeGmstRad,
  computeSunDirectionScene,
  latLonToLocalEarthPos,
} from '../lib/orbitalMath'
import { useAppStore } from '../store/useAppStore'

const earthVertexShader = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    vUv = uv;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`

const earthFragmentShader = /* glsl */ `
  uniform sampler2D uDayTex;
  uniform sampler2D uLightsTex;
  uniform sampler2D uSpecTex;
  uniform sampler2D uNormTex;
  uniform vec3 uSunDir;
  uniform float uDayNight;

  varying vec2 vUv;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  vec3 perturbNormal(vec3 surfPos, vec3 surfNorm, vec3 mapN) {
    vec3 q0 = dFdx(surfPos);
    vec3 q1 = dFdy(surfPos);
    vec2 st0 = dFdx(vUv);
    vec2 st1 = dFdy(vUv);
    vec3 N = normalize(surfNorm);
    vec3 q1perp = cross(q1, N);
    vec3 q0perp = cross(N, q0);
    vec3 T = q1perp * st0.x + q0perp * st1.x;
    vec3 B = q1perp * st0.y + q0perp * st1.y;
    float det = max(dot(T, T), dot(B, B));
    float scale = (det == 0.0) ? 0.0 : inversesqrt(det);
    return normalize(N + (T * mapN.x + B * mapN.y) * scale * 0.45);
  }

  void main() {
    vec3 baseN = normalize(vWorldNormal);
    vec3 mapN = texture2D(uNormTex, vUv).xyz * 2.0 - 1.0;
    vec3 N = perturbNormal(vWorldPos, baseN, mapN);
    vec3 L = normalize(uSunDir);
    vec3 V = normalize(cameraPosition - vWorldPos);

    vec3 dayColor = texture2D(uDayTex, vUv).rgb;
    vec3 nightLights = texture2D(uLightsTex, vUv).rgb;
    float oceanMask = texture2D(uSpecTex, vUv).r;

    float ndl = dot(N, L);
    float macroNdl = dot(baseN, L);
    float dayFactor = mix(1.0, smoothstep(-0.18, 0.24, macroNdl), uDayNight);

    // Subtle twilight scattering along terminator
    float twilight = exp(-pow(macroNdl * 5.0, 2.0)) * 0.20 * uDayNight;
    vec3 twilightTint = vec3(0.10, 0.42, 0.85) * twilight;

    // Specular ocean reflection
    vec3 H = normalize(L + V);
    float spec = pow(max(dot(N, H), 0.0), 44.0) * oceanMask * dayFactor * 0.44;

    // Night hemisphere base ambient + warm city lights
    vec3 darkBase = dayColor * vec3(0.05, 0.07, 0.12);
    float nightMask = 1.0 - smoothstep(-0.22, 0.14, macroNdl);
    vec3 lightsGlow = nightLights * vec3(1.25, 0.96, 0.62) * nightMask * 1.45 * uDayNight;

    // Subtle atmospheric Fresnel limb
    float fresnel = pow(1.0 - max(dot(baseN, V), 0.0), 3.6);
    vec3 rimColor = vec3(0.18, 0.55, 0.95) * fresnel * (0.28 + 0.35 * dayFactor);

    vec3 litDay = dayColor * (0.18 + 0.98 * max(ndl, 0.0) * uDayNight + 0.85 * (1.0 - uDayNight));
    vec3 color = mix(darkBase, litDay, dayFactor) + lightsGlow + twilightTint + vec3(spec) + rimColor;

    gl_FragColor = vec4(color, 1.0);
  }
`

const atmosphereVertexShader = /* glsl */ `
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`

const atmosphereFragmentShader = /* glsl */ `
  uniform vec3 uSunDir;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float rim = pow(clamp(0.68 - dot(-N, V), 0.0, 1.0), 3.2);
    float sunBias = 0.45 + 0.55 * smoothstep(-0.4, 0.6, dot(N, normalize(uSunDir)));
    vec3 glow = vec3(0.13, 0.83, 0.95) * rim * sunBias * 0.85;
    gl_FragColor = vec4(glow, rim * 0.7);
  }
`

interface EarthGlobeProps {
  showGroundStations: boolean
  showClouds: boolean
  showDayNight: boolean
  showLabels: boolean
  onGlobeClick?: (latDeg: number, lonDeg: number) => void
}

export function EarthGlobe({
  showGroundStations,
  showClouds,
  showLabels,
  onGlobeClick,
}: EarthGlobeProps) {
  const earthGroupRef = useRef<THREE.Group>(null)
  const cloudsRef = useRef<THREE.Mesh>(null)
  const customStation = useAppStore((s) => s.customStation)
  const focusGroundStation = useAppStore((s) => s.focusGroundStation)
  const sunVec = useMemo(() => new THREE.Vector3(1, 0.2, 0.5).normalize(), [])

  const [dayTex, lightsTex, specTex, normTex, cloudsTex] = useTexture([
    '/textures/earth_day.jpg',
    '/textures/earth_lights.png',
    '/textures/earth_specular.jpg',
    '/textures/earth_normal.jpg',
    '/textures/earth_clouds.png',
  ])

  useMemo(() => {
    dayTex.colorSpace = THREE.SRGBColorSpace
    lightsTex.colorSpace = THREE.SRGBColorSpace
    cloudsTex.colorSpace = THREE.SRGBColorSpace
  }, [dayTex, lightsTex, cloudsTex])

  const earthUniforms = useMemo(
    () => ({
      uDayTex: { value: dayTex },
      uLightsTex: { value: lightsTex },
      uSpecTex: { value: specTex },
      uNormTex: { value: normTex },
      uSunDir: { value: sunVec },
      uDayNight: { value: 1.0 },
    }),
    [dayTex, lightsTex, specTex, normTex, sunVec]
  )

  const atmoUniforms = useMemo(
    () => ({
      uSunDir: { value: sunVec },
    }),
    [sunVec]
  )

  const stationPositions = useMemo(
    () =>
      PRESET_GROUND_STATIONS.map((gs) => ({
        ...gs,
        pos: latLonToLocalEarthPos(gs.lat, gs.lon, SCENE_EARTH_RADIUS + 0.008),
      })),
    []
  )

  const customStationPos = useMemo(() => {
    if (!customStation) return null
    return latLonToLocalEarthPos(customStation.lat, customStation.lon, SCENE_EARTH_RADIUS + 0.012)
  }, [customStation])

  const handleEarthPointerClick = (e: ThreeEvent<MouseEvent>) => {
    if (!onGlobeClick || !earthGroupRef.current) return
    e.stopPropagation()
    const localPt = earthGroupRef.current.worldToLocal(e.point.clone())
    const r = localPt.length()
    if (r < 0.1) return
    const latDeg = (Math.asin(THREE.MathUtils.clamp(localPt.y / r, -1, 1)) * 180) / Math.PI
    // Inverse of latLonToLocalEarthPos: x = -r sin(phi) cos(theta), z = r sin(phi) sin(theta)
    const theta = Math.atan2(localPt.z, -localPt.x)
    let lonDeg = (theta * 180) / Math.PI - 180
    while (lonDeg < -180) lonDeg += 360
    while (lonDeg > 180) lonDeg -= 360
    onGlobeClick(Number(latDeg.toFixed(3)), Number(lonDeg.toFixed(3)))
  }

  useFrame((_, delta) => {
    const { simTimeMs, layers } = useAppStore.getState()
    const gmst = computeGmstRad(simTimeMs)
    computeSunDirectionScene(simTimeMs, sunVec)

    earthUniforms.uSunDir.value.copy(sunVec)
    earthUniforms.uDayNight.value = layers.dayNight ? 1.0 : 0.0
    atmoUniforms.uSunDir.value.copy(sunVec)

    if (earthGroupRef.current) {
      earthGroupRef.current.rotation.y = gmst
    }
    if (cloudsRef.current) {
      cloudsRef.current.rotation.y += delta * 0.008
    }
  })

  return (
    <group>
      {/* Rotating Earth + Ground Stations */}
      <group ref={earthGroupRef}>
        <mesh receiveShadow onClick={handleEarthPointerClick}>
          <sphereGeometry args={[SCENE_EARTH_RADIUS, 72, 72]} />
          <shaderMaterial
            uniforms={earthUniforms}
            vertexShader={earthVertexShader}
            fragmentShader={earthFragmentShader}
          />
        </mesh>

        {showClouds && (
          <mesh ref={cloudsRef}>
            <sphereGeometry args={[SCENE_EARTH_RADIUS + 0.022, 64, 64]} />
            <meshStandardMaterial
              map={cloudsTex}
              transparent
              opacity={0.32}
              depthWrite={false}
              roughness={0.9}
            />
          </mesh>
        )}

        {showGroundStations &&
          stationPositions.map((gs) => (
            <group
              key={gs.id}
              position={gs.pos}
              onClick={(e) => {
                e.stopPropagation()
                focusGroundStation(gs)
              }}
              onDoubleClick={(e) => {
                e.stopPropagation()
                focusGroundStation(gs)
              }}
              onPointerOver={() => {
                document.body.style.cursor = 'pointer'
              }}
              onPointerOut={() => {
                document.body.style.cursor = 'auto'
              }}
            >
              {/* Invisible enlarged picking sphere so clicking any ground station is effortless */}
              <mesh>
                <sphereGeometry args={[0.045, 8, 8]} />
                <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
              </mesh>
              <mesh>
                <sphereGeometry args={[0.016, 10, 10]} />
                <meshBasicMaterial color="#34d399" />
              </mesh>
              <mesh rotation={[Math.PI / 2, 0, 0]}>
                <ringGeometry args={[0.022, 0.032, 16]} />
                <meshBasicMaterial
                  color="#34d399"
                  transparent
                  opacity={0.65}
                  side={THREE.DoubleSide}
                />
              </mesh>
              {showLabels && (
                <Html distanceFactor={11} zIndexRange={[10, 0]} className="pointer-events-auto">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      focusGroundStation(gs)
                    }}
                    className="cursor-pointer whitespace-nowrap rounded border border-emerald-400/35 bg-black/85 px-1.5 py-0.5 font-mono text-[9px] text-emerald-300 shadow transition hover:border-[#e4002b] hover:text-white"
                  >
                    {gs.name}
                  </button>
                </Html>
              )}
            </group>
          ))}

        {customStation && customStationPos && (
          <group position={customStationPos}>
            <mesh>
              <sphereGeometry args={[0.025, 12, 12]} />
              <meshBasicMaterial color="#22d3ee" toneMapped={false} />
            </mesh>
            <mesh rotation={[Math.PI / 2, 0, 0]}>
              <ringGeometry args={[0.036, 0.052, 24]} />
              <meshBasicMaterial
                color="#22d3ee"
                transparent
                opacity={0.85}
                side={THREE.DoubleSide}
              />
            </mesh>
            <Html distanceFactor={10} zIndexRange={[25, 0]} className="pointer-events-none">
              <div className="whitespace-nowrap rounded border border-white/45 bg-black/95 px-2 py-0.5 font-mono text-[10px] font-semibold text-white shadow-lg">
                {customStation.name}
              </div>
            </Html>
          </group>
        )}
      </group>

      {/* Atmospheric Fresnel Halo */}
      <mesh>
        <sphereGeometry args={[SCENE_EARTH_RADIUS + 0.11, 64, 64]} />
        <shaderMaterial
          uniforms={atmoUniforms}
          vertexShader={atmosphereVertexShader}
          fragmentShader={atmosphereFragmentShader}
          side={THREE.BackSide}
          transparent
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>
    </group>
  )
}
