import * as THREE from 'three'

/**
 * Create a procedural photovoltaic solar-cell grid texture in memory (zero network fetch).
 */
export function createSolarPanelTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 64
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.fillStyle = '#0c2348'
    ctx.fillRect(0, 0, 128, 64)

    // Silicon wafer cells
    ctx.fillStyle = '#143d7a'
    for (let x = 2; x < 126; x += 16) {
      for (let y = 2; y < 62; y += 16) {
        ctx.fillRect(x, y, 13, 13)
      }
    }

    // Silver micro-busbars
    ctx.strokeStyle = 'rgba(148, 197, 255, 0.35)'
    ctx.lineWidth = 1
    for (let x = 0; x <= 128; x += 16) {
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.lineTo(x, 64)
      ctx.stroke()
    }
    for (let y = 0; y <= 64; y += 16) {
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(128, y)
      ctx.stroke()
    }
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  return tex
}

/**
 * Create a jagged, torn metal hull plate geometry for debris fragments.
 */
export function createJaggedShardGeometry(): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(0.022, 0.0045, 0.016, 3, 1, 2)
  const pos = geo.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const z = pos.getZ(i)
    const hash = Math.sin(i * 12.9898 + x * 78.233 + z * 37.719) * 43758.5453
    const frac = hash - Math.floor(hash)
    // Shear & warp vertices so the plate looks bent and torn
    pos.setXYZ(
      i,
      x * (0.75 + frac * 0.65) + y * 0.6,
      y + (frac - 0.5) * 0.004,
      z * (0.7 + ((frac * 3.1) % 1) * 0.65)
    )
  }
  geo.computeVertexNormals()
  return geo
}

/**
 * Create an irregular, faceted metallic rubble chunk geometry.
 */
export function createRubbleChunkGeometry(): THREE.BufferGeometry {
  const geo = new THREE.DodecahedronGeometry(0.012, 0)
  const pos = geo.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const z = pos.getZ(i)
    // Quantized coordinate hash so shared vertices displace identically (no mesh tears)
    const qx = Math.round(x * 1000)
    const qy = Math.round(y * 1000)
    const qz = Math.round(z * 1000)
    const h = Math.sin(qx * 19.1 + qy * 73.7 + qz * 41.3) * 19341.23
    const f = 0.62 + (h - Math.floor(h)) * 0.78
    pos.setXYZ(i, x * f * 1.25, y * f * 0.85, z * f * 1.1)
  }
  geo.computeVertexNormals()
  return geo
}

/**
 * Create a spent rocket stage / cylindrical hull debris geometry.
 */
export function createRocketBodyGeometry(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.007, 0.0085, 0.026, 8, 2)
  const pos = geo.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const z = pos.getZ(i)
    if (y > 0.008) {
      // Slightly crimped/dented upper rim
      pos.setXYZ(i, x * 0.9, y, z * 1.08)
    }
  }
  geo.computeVertexNormals()
  return geo
}

/**
 * Merge a simple array of non-indexed BufferGeometries sharing position+normal+uv.
 */
function mergeSimpleGeometries(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIndexed = parts.map((g) => (g.index ? g.toNonIndexed() : g))
  let totalVerts = 0
  for (const g of nonIndexed) {
    totalVerts += g.attributes.position.count
  }
  const positions = new Float32Array(totalVerts * 3)
  const normals = new Float32Array(totalVerts * 3)
  const uvs = new Float32Array(totalVerts * 2)

  let vOffset = 0
  for (const g of nonIndexed) {
    const posAttr = g.attributes.position
    const normAttr = g.attributes.normal
    const uvAttr = g.attributes.uv
    positions.set(posAttr.array as Float32Array, vOffset * 3)
    if (normAttr) {
      normals.set(normAttr.array as Float32Array, vOffset * 3)
    }
    if (uvAttr) {
      uvs.set(uvAttr.array as Float32Array, vOffset * 2)
    }
    vOffset += posAttr.count
  }

  const merged = new THREE.BufferGeometry()
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  return merged
}

/**
 * Satellite Bus: hexagonal main chassis + nadir sensor housing + aft thruster bell.
 */
export function createSatelliteBusGeometry(): THREE.BufferGeometry {
  const chassis = new THREE.CylinderGeometry(0.011, 0.011, 0.022, 6)
  chassis.rotateX(Math.PI / 2)

  const thruster = new THREE.ConeGeometry(0.0055, 0.009, 8)
  thruster.rotateX(-Math.PI / 2)
  thruster.translate(0, 0, -0.015)

  const collar = new THREE.BoxGeometry(0.056, 0.0025, 0.0025)
  const merged = mergeSimpleGeometries([chassis, thruster, collar])
  chassis.dispose()
  thruster.dispose()
  collar.dispose()
  return merged
}

/**
 * Twin Solar Array Wings extending along +/- X axis.
 */
export function createSolarWingsGeometry(): THREE.BufferGeometry {
  const leftWing = new THREE.BoxGeometry(0.038, 0.0014, 0.015)
  leftWing.translate(-0.032, 0, 0)

  const rightWing = new THREE.BoxGeometry(0.038, 0.0014, 0.015)
  rightWing.translate(0.032, 0, 0)

  const merged = mergeSimpleGeometries([leftWing, rightWing])
  leftWing.dispose()
  rightWing.dispose()
  return merged
}

/**
 * Parabolic high-gain dish antenna + boom pointing nadir (-Y in satellite local frame).
 */
export function createSatelliteDishGeometry(): THREE.BufferGeometry {
  const dish = new THREE.ConeGeometry(0.008, 0.004, 12, 1, true)
  dish.translate(0, -0.014, 0.003)

  const mast = new THREE.CylinderGeometry(0.0012, 0.0012, 0.008, 6)
  mast.translate(0, -0.011, 0.003)

  const merged = mergeSimpleGeometries([dish, mast])
  dish.dispose()
  mast.dispose()
  return merged
}
