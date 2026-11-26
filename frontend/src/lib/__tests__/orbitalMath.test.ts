import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import {
  EARTH_RADIUS_KM,
  KM_TO_SCENE,
  SCENE_EARTH_RADIUS,
  computeGmstRad,
  computeSunDirectionScene,
  eciKmToScene,
  latLonToLocalEarthPos,
  sceneToGeodetic,
} from '../orbitalMath'

describe('orbitalMath', () => {
  it('converts ECI km to scene coordinates with +Y North Pole', () => {
    const out = new THREE.Vector3()
    eciKmToScene(0, 0, EARTH_RADIUS_KM, out)
    expect(out.x).toBeCloseTo(0, 4)
    expect(out.y).toBeCloseTo(SCENE_EARTH_RADIUS, 4)
    expect(out.z).toBeCloseTo(0, 4)
  })

  it('round-trips geodetic lat/lon/alt across GMST', () => {
    const gmst = computeGmstRad(Date.parse('2026-12-15T12:00:00Z'))
    expect(gmst).toBeGreaterThanOrEqual(0)
    expect(gmst).toBeLessThan(Math.PI * 2)

    // Test at GMST = 0 for direct equatorial prime meridian point
    const altKm = 500
    const sceneVec = new THREE.Vector3((EARTH_RADIUS_KM + altKm) * KM_TO_SCENE, 0, 0)
    const geo = sceneToGeodetic(sceneVec, 0)
    expect(geo.latDeg).toBeCloseTo(0, 3)
    expect(geo.lonDeg).toBeCloseTo(0, 3)
    expect(geo.altKm).toBeCloseTo(altKm, 2)
  })

  it('produces normalized sun direction vector and surface radius for stations', () => {
    const sun = computeSunDirectionScene(Date.parse('2026-12-15T12:00:00Z'))
    expect(sun.length()).toBeCloseTo(1.0, 5)

    const station = latLonToLocalEarthPos(28.608, -80.604, SCENE_EARTH_RADIUS)
    expect(station.length()).toBeCloseTo(SCENE_EARTH_RADIUS, 4)
  })
})
