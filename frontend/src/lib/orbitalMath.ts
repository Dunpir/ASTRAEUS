import * as THREE from 'three'

export const EARTH_RADIUS_KM = 6378.137
export const SCENE_EARTH_RADIUS = 2.0
export const KM_TO_SCENE = SCENE_EARTH_RADIUS / EARTH_RADIUS_KM

export interface GroundStation {
  id: string
  name: string
  agency: string
  lat: number
  lon: number
}

export const PRESET_GROUND_STATIONS: GroundStation[] = [
  { id: 'GS-GDS', name: 'Goldstone DSN', agency: 'NASA', lat: 35.4267, lon: -116.89 },
  { id: 'GS-MAD', name: 'Madrid DSN', agency: 'NASA/INTA', lat: 40.4314, lon: -4.248 },
  { id: 'GS-CAN', name: 'Canberra DSN', agency: 'CSIRO/NASA', lat: -35.4014, lon: 148.9817 },
  { id: 'GS-SVL', name: 'Svalbard (SvalSat)', agency: 'KSAT', lat: 78.2298, lon: 15.4078 },
  { id: 'GS-KOU', name: 'Kourou', agency: 'ESA/CNES', lat: 5.236, lon: -52.768 },
  { id: 'GS-BLR', name: 'Bengaluru ISTRAC', agency: 'ISRO', lat: 13.0339, lon: 77.5131 },
  { id: 'GS-KIR', name: 'Kiruna', agency: 'ESA', lat: 67.8571, lon: 20.9643 },
  { id: 'GS-VBG', name: 'Vandenberg SFB', agency: 'USSF', lat: 34.742, lon: -120.5724 },
  { id: 'GS-USU', name: 'Usuda Deep Space', agency: 'JAXA', lat: 36.133, lon: 138.362 },
  { id: 'GS-PAR', name: 'Punta Arenas', agency: 'KSAT', lat: -52.936, lon: -70.858 },
]

/**
 * Convert ECI (km, +Z North Pole) to Three.js scene coordinates (+Y North Pole).
 */
export function eciKmToScene(
  xKm: number,
  yKm: number,
  zKm: number,
  target: THREE.Vector3
): THREE.Vector3 {
  return target.set(xKm * KM_TO_SCENE, zKm * KM_TO_SCENE, -yKm * KM_TO_SCENE)
}

/**
 * Compute Greenwich Mean Sidereal Time in radians from UTC epoch milliseconds.
 */
export function computeGmstRad(utcMs: number): number {
  const jd = utcMs / 86400000.0 + 2440587.5
  const tUt1 = (jd - 2451545.0) / 36525.0
  const gmstSec =
    67310.54841 +
    (876600.0 * 3600.0 + 8640184.812866) * tUt1 +
    0.093104 * tUt1 * tUt1 -
    6.2e-6 * tUt1 * tUt1 * tUt1
  const deg = (((gmstSec / 240.0) % 360.0) + 360.0) % 360.0
  return (deg * Math.PI) / 180.0
}

/**
 * Compute Earth's approximate Sun direction unit vector in Three.js scene coordinates.
 */
export function computeSunDirectionScene(utcMs: number, out = new THREE.Vector3()): THREE.Vector3 {
  const jd = utcMs / 86400000.0 + 2440587.5
  const n = jd - 2451545.0
  const L = ((280.46 + 0.9856474 * n) * Math.PI) / 180.0
  const g = ((357.528 + 0.9856003 * n) * Math.PI) / 180.0
  const lambda =
    L + ((1.915 * Math.PI) / 180.0) * Math.sin(g) + ((0.02 * Math.PI) / 180.0) * Math.sin(2 * g)
  const obliquity = (23.439 * Math.PI) / 180.0

  // Sun ECI unit vector (x_eci, y_eci, z_eci)
  const xEci = Math.cos(lambda)
  const yEci = Math.cos(obliquity) * Math.sin(lambda)
  const zEci = Math.sin(obliquity) * Math.sin(lambda)

  // Transform ECI -> Three.js (+Y north, -Z = +Y_eci)
  return out.set(xEci, zEci, -yEci).normalize()
}

/**
 * Convert Three.js scene coordinates back to approximate (latDeg, lonDeg, altKm).
 */
export function sceneToGeodetic(
  pos: THREE.Vector3,
  gmstRad: number
): { latDeg: number; lonDeg: number; altKm: number } {
  const xEci = pos.x / KM_TO_SCENE
  const yEci = -pos.z / KM_TO_SCENE
  const zEci = pos.y / KM_TO_SCENE

  const cosT = Math.cos(gmstRad)
  const sinT = Math.sin(gmstRad)
  const xEcef = xEci * cosT + yEci * sinT
  const yEcef = -xEci * sinT + yEci * cosT

  const rXy = Math.hypot(xEcef, yEcef)
  const rMag = Math.sqrt(xEcef * xEcef + yEcef * yEcef + zEci * zEci)

  const latDeg = (Math.atan2(zEci, Math.max(rXy, 1e-9)) * 180.0) / Math.PI
  const lonDeg = (Math.atan2(yEcef, xEcef) * 180.0) / Math.PI
  const altKm = rMag - EARTH_RADIUS_KM
  return { latDeg, lonDeg, altKm }
}

/**
 * Convert ECEF lat/lon to local Earth-mesh coordinates (before Earth Y-rotation).
 */
export function latLonToLocalEarthPos(
  latDeg: number,
  lonDeg: number,
  radius: number,
  out = new THREE.Vector3()
): THREE.Vector3 {
  const phi = ((90 - latDeg) * Math.PI) / 180
  const theta = ((lonDeg + 180) * Math.PI) / 180
  const x = -radius * Math.sin(phi) * Math.cos(theta)
  const z = radius * Math.sin(phi) * Math.sin(theta)
  const y = radius * Math.cos(phi)
  return out.set(x, y, z)
}
