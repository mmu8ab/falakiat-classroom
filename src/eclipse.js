// eclipse.js — سورج گرہن اور چاند گرہن (Urdu-first teaching diagram)
// کتاب: «درسِ فلکیات» — چاند گرہن، ص ۵۷؛ منازلِ قمر، ص ۵۰–۵۴
//
// خاکہ: زمین مرکز میں، سورج بائیں طرف۔ مستویِ دائرۃ البروج = xz مستوی۔
// چاند کا مدار اسی مستوی سے ۵٫۱۴۵° جھکا ہوا ہے؛ عقدین وہ نقطے ہیں جہاں
// مدار مستوی کو کاٹتا ہے۔ سورج کی روشنی متوازی ہے (سمت +x)، اسی لیے
// سائے بھی +x کے متوازی ہیں۔
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import MOON from './content/moonPhases.json'

const DEG = Math.PI / 180
const SYNODIC = 29.53
const ECLIPSE_YEAR = 346.62
const FULL_DAY = SYNODIC / 2
const TILT = 5.145 * DEG

// خاکے کے پیمانے (حقیقی فاصلے/سائز نہیں — جھکاؤ اور عقدین حقیقی ہیں)
const ORBIT_R = 34
const EARTH_R = 2.6
const MOON_R = 1.05
const SUN_R = 3.2
const SUN_POS = new THREE.Vector3(-46, 0, 0)
const SHADOW_R = 0.2
const EARTH_SHADOW_R0 = EARTH_R * 0.55
const EARTH_SHADOW_R1 = EARTH_R * 0.35
const EARTH_SHADOW_LEN = ORBIT_R * 1.2
const MOON_BEAM_LEN = ORBIT_R * 1.45

// حقیقی گرہن کی حدیں (سورج/چاند کے زاویوں کے حساب سے)
const SOLAR_NODE_LIMIT = 17 // سورج عقدہ سے ≈ ۱۷° کے اندر
const LUNAR_NODE_LIMIT = 11 // ≈ ۱۱° کے اندر
const SOLAR_LAT_LIMIT = 1.5 // چاند کا عرض ≈ ۱٫۵°
const LUNAR_LAT_LIMIT = 1.0 // ≈ ۱°
const SOLAR_ELONG = 1.6 // محاق کے قریب (ڈگری)
const LUNAR_ELONG = 2.0 // بدر کے قریب (ڈگری)

const DAY_SPEED = 4 // قمری دن فی سیکنڈ (تیز رفتار خاکہ)
const URD = '۰۱۲۳۴۵۶۷۸۹'
const urNum = (n, d = 1) => n.toFixed(d).replace(/\d/g, x => URD[+x]).replace('.', '٫')
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const $ = id => document.getElementById(id)

// ================= helpers =================
function angDist(a, b) {
  let d = Math.abs(a - b) % 360
  if (d > 180) d = 360 - d
  return d
}

// عقدہ کی سمت: δ = سورج کی سمت سے زاویہ (0° = سورج عین عقدہ پر)
function nodeDir(delta, out = new THREE.Vector3()) {
  return out.set(-Math.cos(delta), 0, Math.sin(delta))
}

// مدار پر نقطہ — φ عقدہ سے زاویہ، i جھکاؤ
function orbitPoint(delta, phi, inc, out = new THREE.Vector3()) {
  const n = nodeDir(delta)
  const w = new THREE.Vector3(Math.sin(delta), 0, Math.cos(delta))
  const c = Math.cos(phi), s = Math.sin(phi)
  const ci = Math.cos(inc), si = Math.sin(inc)
  out.set(
    ORBIT_R * (c * n.x + s * ci * w.x),
    ORBIT_R * (s * si),
    ORBIT_R * (c * n.z + s * ci * w.z)
  )
  return out
}

// دن اور δ سے چاند کا مداری زاویہ φ۔ ہم چاہتے ہیں کہ چاند کا
// دائرۃ البروجی طول بلد λ = π − 2π·day/T ہو (محاق میں سورج کی طرف)۔
function moonPhi(day, delta, inc) {
  const lambda = Math.PI - 2 * Math.PI * (day / SYNODIC)
  const A = lambda + delta
  const ci = Math.cos(inc)
  const cosA = Math.cos(A), sinA = Math.sin(A)
  const r = 1 / Math.sqrt(cosA * cosA + (sinA * sinA) / (ci * ci))
  const u = r * cosA     // = -cos φ
  const v = r * sinA     // =  cos i · sin φ
  return Math.atan2(v / ci, -u)
}

function phaseFor(day) {
  const a = (day / SYNODIC) * Math.PI * 2
  const illum = ((1 - Math.cos(a)) / 2) * 100
  const waxing = day < SYNODIC / 2
  const P = MOON.phases
  if (illum < 0.8) return P[0]
  if (illum > 99.2) return P[4]
  if (Math.abs(illum - 50) < 1.6) return waxing ? P[2] : P[6]
  if (!waxing) return illum > 50 ? P[5] : P[7]
  return illum < 50 ? P[1] : P[3]
}

function addSky(scene, tex) {
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(1500, 48, 48),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false })
  )
  scene.add(sky)
}

function glowTex(hex) {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  const col = new THREE.Color(hex)
  grad.addColorStop(0, `rgba(${col.r * 255 | 0},${col.g * 255 | 0},${col.b * 255 | 0},1)`)
  grad.addColorStop(0.4, `rgba(${col.r * 255 | 0},${col.g * 255 | 0},${col.b * 255 | 0},0.35)`)
  grad.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, 128, 128)
  return new THREE.CanvasTexture(c)
}

function glowSprite(hex, scale, opacity = 0.6) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex(hex), transparent: true, opacity, depthWrite: false,
    blending: THREE.AdditiveBlending,
  }))
  s.scale.setScalar(scale)
  return s
}

function makeLabel(text, pos, color, px = 34) {
  const FONT = 56
  const H = 140
  const probe = document.createElement('canvas').getContext('2d')
  probe.font = `500 ${FONT}px 'Noto Nastaliq Urdu', serif`
  const textW = Math.ceil(probe.measureText(text).width)
  const c = document.createElement('canvas')
  c.width = Math.max(96, textW + 44)
  c.height = H
  const g = c.getContext('2d')
  g.font = `500 ${FONT}px 'Noto Nastaliq Urdu', serif`
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.shadowColor = 'rgba(0,0,0,0.95)'
  g.shadowBlur = 14
  g.fillStyle = color
  g.fillText(text, c.width / 2, H / 2)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.minFilter = THREE.LinearFilter
  const s = new THREE.Sprite(new THREE.SpriteMaterial({
    map: t, transparent: true, depthWrite: false, depthTest: false,
  }))
  const h0 = px * 0.075
  s.scale.set(h0 * c.width / H, h0, 1)
  s.position.copy(pos)
  s.renderOrder = 900
  s.userData.labelPx = px
  s.userData.labelAspect = c.width / H
  return s
}

// ================= main =================
export async function createEclipseSim(container) {
  const state = {
    day: 0,
    season: 90,      // عام مہینہ: سورج عقدہ سے ۹۰° دور
    tilt: true,
    playing: false,
  }

  const ui = {
    day: $('ecl-day'),
    dayOut: $('ecl-day-out'),
    dayOut2: $('ecl-day-out2'),
    season: $('ecl-season'),
    seasonDeg: $('ecl-season-deg'),
    latOut: $('ecl-lat-out'),
    nodeOut: $('ecl-node-out'),
    seasonOut: $('ecl-season-out'),
    status: $('ecl-status'),
    verdict: $('ecl-verdict'),
    reason: $('ecl-reason'),
    phase: $('ecl-phase'),
    play: $('ecl-play'),
    tilt: $('ecl-tilt'),
    tiltOut: $('ecl-tilt-out'),
    help: $('ecl-help'),
    helpModal: $('ecl-help-modal'),
    helpClose: $('ecl-help-close'),
    panel: $('ecl-panel'),
    top: $('ecl-top'),
  }

  // ---------- renderer / scene ----------
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.setClearColor(0x02040a, 1)
  container.appendChild(renderer.domElement)

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x02040a)

  const cam = new THREE.PerspectiveCamera(46, 1, 0.1, 4000)
  const controls = new OrbitControls(cam, renderer.domElement)
  controls.enableDamping = true
  controls.dampingFactor = 0.07
  controls.enablePan = false
  controls.minDistance = 44
  controls.maxDistance = 360
  controls.minPolarAngle = 0.08
  controls.maxPolarAngle = Math.PI - 0.08
  controls.rotateSpeed = 0.7
  controls.zoomSpeed = 0.8

  // ---------- textures ----------
  const loader = new THREE.TextureLoader()
  const tex = {
    earth: loader.load('textures/earth-blue-marble.jpg'),
    moon: loader.load('textures/moon.jpg?v=2'),
    sky: loader.load('textures/night-sky.png'),
    clouds: loader.load('textures/clouds.png'),
  }
  tex.earth.colorSpace = THREE.SRGBColorSpace
  tex.moon.colorSpace = THREE.SRGBColorSpace
  tex.sky.colorSpace = THREE.SRGBColorSpace
  tex.clouds.colorSpace = THREE.SRGBColorSpace
  const maxAniso = renderer.capabilities.getMaxAnisotropy()
  for (const t of Object.values(tex)) t.anisotropy = maxAniso

  addSky(scene, tex.sky)

  // ---------- lights ----------
  const sunLight = new THREE.DirectionalLight(0xfff6e8, 2.7)
  sunLight.position.copy(SUN_POS)
  sunLight.target.position.set(0, 0, 0)
  scene.add(sunLight, sunLight.target)
  scene.add(new THREE.AmbientLight(0x2a3a66, 0.5))

  // ---------- sun ----------
  const sun = new THREE.Mesh(
    new THREE.SphereGeometry(SUN_R, 48, 48),
    new THREE.MeshBasicMaterial({ color: 0xffc760 })
  )
  sun.position.copy(SUN_POS)
  sun.add(glowSprite(0xffa030, 24, 0.5))
  sun.add(glowSprite(0xffe3a0, 9, 0.8))
  scene.add(sun)

  // ---------- ecliptic plane ----------
  const planeGroup = new THREE.Group()
  const planeDisk = new THREE.Mesh(
    new THREE.CircleGeometry(ORBIT_R * 1.28, 96),
    new THREE.MeshBasicMaterial({
      color: 0x2a4a7a, transparent: true, opacity: 0.035,
      side: THREE.DoubleSide, depthWrite: false,
    })
  )
  planeDisk.rotation.x = -Math.PI / 2
  planeDisk.position.y = -0.06
  planeGroup.add(planeDisk)

  for (const r of [ORBIT_R * 0.42, ORBIT_R * 0.72, ORBIT_R]) {
    const pts = []
    for (let i = 0; i <= 96; i++) {
      const a = (i / 96) * Math.PI * 2
      pts.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r))
    }
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({
        color: 0x2f5488, transparent: true,
        opacity: r === ORBIT_R ? 0.22 : 0.12,
      })
    )
    planeGroup.add(line)
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2
    const r0 = ORBIT_R * 1.0, r1 = ORBIT_R * 1.18
    const pts = [
      new THREE.Vector3(Math.cos(a) * r0, 0, Math.sin(a) * r0),
      new THREE.Vector3(Math.cos(a) * r1, 0, Math.sin(a) * r1),
    ]
    planeGroup.add(new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({ color: 0x2f5488, transparent: true, opacity: 0.18 })
    ))
  }
  scene.add(planeGroup)

  // ---------- orbit line ----------
  const SEG = 240
  const orbitGeo = new THREE.BufferGeometry()
  const orbitPos = new Float32Array((SEG + 1) * 3)
  const orbitCol = new Float32Array((SEG + 1) * 3)
  orbitGeo.setAttribute('position', new THREE.BufferAttribute(orbitPos, 3))
  orbitGeo.setAttribute('color', new THREE.BufferAttribute(orbitCol, 3))
  orbitGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), ORBIT_R * 1.25)
  const orbitLine = new THREE.Line(orbitGeo, new THREE.LineBasicMaterial({
    vertexColors: true, transparent: true, opacity: 0.95,
  }))
  scene.add(orbitLine)

  // مدار کا مستوی پر سایہ (projection)
  const projGeo = new THREE.BufferGeometry()
  const projPos = new Float32Array((SEG + 1) * 3)
  projGeo.setAttribute('position', new THREE.BufferAttribute(projPos, 3))
  projGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), ORBIT_R * 1.1)
  const projLine = new THREE.Line(projGeo, new THREE.LineDashedMaterial({
    color: 0x4a6a9a, dashSize: 0.55, gapSize: 0.4,
    transparent: true, opacity: 0.28,
  }))
  scene.add(projLine)

  // ---------- node line ----------
  const nodeGeo = new THREE.BufferGeometry()
  nodeGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3))
  const nodeLine = new THREE.Line(nodeGeo, new THREE.LineDashedMaterial({
    color: 0xffd98a, dashSize: 0.95, gapSize: 0.6,
    transparent: true, opacity: 0.7,
  }))
  scene.add(nodeLine)

  const nodeAsc = new THREE.Group()
  const ascDot = new THREE.Mesh(
    new THREE.SphereGeometry(0.18, 16, 16),
    new THREE.MeshBasicMaterial({ color: 0xffd98a })
  )
  ascDot.add(glowSprite(0xffd98a, 1.7, 0.5))
  nodeAsc.add(ascDot)
  scene.add(nodeAsc)

  const nodeDesc = new THREE.Group()
  const descDot = new THREE.Mesh(
    new THREE.SphereGeometry(0.18, 16, 16),
    new THREE.MeshBasicMaterial({ color: 0x6ea8ff })
  )
  descDot.add(glowSprite(0x6ea8ff, 1.7, 0.5))
  nodeDesc.add(descDot)
  scene.add(nodeDesc)

  // ---------- earth ----------
  const earth = new THREE.Mesh(
    new THREE.SphereGeometry(EARTH_R, 72, 72),
    new THREE.MeshStandardMaterial({
      map: tex.earth, roughness: 0.82, metalness: 0.02,
      emissive: 0x0a1a33, emissiveIntensity: 0.75,
    })
  )
  const clouds = new THREE.Mesh(
    new THREE.SphereGeometry(EARTH_R * 1.012, 48, 48),
    new THREE.MeshStandardMaterial({
      map: tex.clouds, transparent: true, opacity: 0.25, depthWrite: false,
    })
  )
  earth.add(clouds)
  earth.add(glowSprite(0x4a9eff, EARTH_R * 3.8, 0.12))
  scene.add(earth)

  // ---------- moon ----------
  const moonMat = new THREE.MeshStandardMaterial({
    map: tex.moon, roughness: 0.95, metalness: 0.0,
  })
  const moon = new THREE.Mesh(new THREE.SphereGeometry(MOON_R, 56, 56), moonMat)
  moon.add(glowSprite(0xbfd4ff, MOON_R * 3.4, 0.12))
  scene.add(moon)

  const moonEclipseGlow = glowSprite(0xff5a2a, MOON_R * 7, 0)
  moon.add(moonEclipseGlow)

  // ---------- earth shadow (زمین کا سایہ) ----------
  const earthShadowMat = new THREE.MeshBasicMaterial({
    color: 0x2a2438, transparent: true, opacity: 0.28,
    side: THREE.DoubleSide, depthWrite: false,
  })
  const earthShadow = new THREE.Mesh(
    new THREE.CylinderGeometry(EARTH_SHADOW_R1, EARTH_SHADOW_R0, EARTH_SHADOW_LEN, 32, 1, true),
    earthShadowMat
  )
  earthShadow.rotation.z = -Math.PI / 2
  earthShadow.position.set(EARTH_R * 0.9 + EARTH_SHADOW_LEN / 2, 0, 0)
  scene.add(earthShadow)

  const earthShadowAxisGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(EARTH_R, 0, 0),
    new THREE.Vector3(EARTH_R + EARTH_SHADOW_LEN, 0, 0),
  ])
  const earthShadowAxis = new THREE.Line(earthShadowAxisGeo, new THREE.LineDashedMaterial({
    color: 0xff9a6b, dashSize: 0.7, gapSize: 0.5,
    transparent: true, opacity: 0.25,
  }))
  earthShadowAxis.computeLineDistances()
  scene.add(earthShadowAxis)

  // ---------- moon shadow (چاند کا سایہ) ----------
  const moonShadowMat = new THREE.MeshBasicMaterial({
    color: 0x16243e, transparent: true, opacity: 0.45,
    side: THREE.DoubleSide, depthWrite: false,
  })
  const moonShadow = new THREE.Group()
  moonShadow.rotation.z = -Math.PI / 2
  const moonShadowCone = new THREE.Mesh(
    new THREE.CylinderGeometry(SHADOW_R * 0.55, SHADOW_R, MOON_BEAM_LEN, 20, 1, true),
    moonShadowMat
  )
  moonShadowCone.position.y = MOON_BEAM_LEN / 2
  moonShadow.add(moonShadowCone)
  scene.add(moonShadow)

  const moonShadowAxisGeo = new THREE.BufferGeometry()
  moonShadowAxisGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3))
  const moonShadowAxis = new THREE.Line(moonShadowAxisGeo, new THREE.LineBasicMaterial({
    color: 0x8fb6ff, transparent: true, opacity: 0.24,
  }))
  scene.add(moonShadowAxis)

  // ---------- shadow spot on Earth ----------
  const spotGroup = new THREE.Group()
  const spotDisk = new THREE.Mesh(
    new THREE.CircleGeometry(1, 32),
    new THREE.MeshBasicMaterial({
      color: 0x000000, transparent: true, opacity: 0.72,
      side: THREE.DoubleSide, depthWrite: false,
    })
  )
  spotDisk.position.z = 0.02
  const spotRing = new THREE.Mesh(
    new THREE.RingGeometry(1.02, 1.22, 32),
    new THREE.MeshBasicMaterial({
      color: 0xffd98a, transparent: true, opacity: 0.55,
      side: THREE.DoubleSide, depthWrite: false,
    })
  )
  spotRing.position.z = 0.03
  spotGroup.add(spotDisk, spotRing)
  spotGroup.visible = false
  scene.add(spotGroup)

  // سورج گرہن کا ہالہ — زمین کے گرد سنہری چمک (ہر زاویے سے نظر آتی ہے)
  const solarGlow = glowSprite(0xffd98a, EARTH_R * 3.8, 0)
  earth.add(solarGlow)

  // ---------- moon's height above the ecliptic ----------
  const dropGeo = new THREE.BufferGeometry()
  dropGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3))
  const dropLine = new THREE.Line(dropGeo, new THREE.LineDashedMaterial({
    color: 0x6ea8ff, dashSize: 0.35, gapSize: 0.3,
    transparent: true, opacity: 0.45,
  }))
  scene.add(dropLine)

  const dropDot = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 12, 12),
    new THREE.MeshBasicMaterial({ color: 0x6ea8ff, transparent: true, opacity: 0.85 })
  )
  scene.add(dropDot)

  // ---------- labels ----------
  await Promise.race([
    document.fonts.ready,
    new Promise(resolve => setTimeout(resolve, 900)),
  ])

  const labels = []
  const auxLabels = []
  const mainLabel = (text, pos, color, px) => {
    const l = makeLabel(text, pos, color, px)
    labels.push(l); scene.add(l); return l
  }
  const auxLabel = (text, pos, color, px) => {
    const l = makeLabel(text, pos, color, px)
    labels.push(l); auxLabels.push(l); scene.add(l); return l
  }

  const sunLabel = mainLabel('سورج', new THREE.Vector3(SUN_POS.x, SUN_R + 2.2, 0), 'rgba(255,217,138,0.95)', 34)
  const earthLabel = mainLabel('زمین', new THREE.Vector3(0, EARTH_R + 1.7, 0), 'rgba(110,168,255,0.95)', 34)
  const moonLabel = mainLabel('چاند', new THREE.Vector3(0, 0, 0), 'rgba(232,236,248,0.95)', 34)

  const orbitLabel = auxLabel('مدارِ قمر', new THREE.Vector3(0, 0, 0), 'rgba(255,217,138,0.8)', 28)
  const earthShadowLabel = auxLabel('زمین کا سایہ', new THREE.Vector3(ORBIT_R * 0.55, -2.6, 0), 'rgba(255,154,107,0.75)', 25)
  const moonShadowLabel = auxLabel('چاند کا سایہ', new THREE.Vector3(0, 0, 0), 'rgba(110,168,255,0.8)', 25)

  const ascLabel = auxLabel('عقدۂ صعودی', new THREE.Vector3(0, 0, 0), 'rgba(255,217,138,0.9)', 25)
  const descLabel = auxLabel('عقدۂ نزولی', new THREE.Vector3(0, 0, 0), 'rgba(110,168,255,0.9)', 25)
  ascLabel.visible = descLabel.visible = true

  // ---------- camera framing ----------
  const _labelPos = new THREE.Vector3()
  const _proj = new THREE.Vector3()
  const defaultDir = new THREE.Vector3(0.12, 0.56, 0.82).normalize()
  const sceneCenter = new THREE.Vector3(-4.5, 0, 0)
  const FRAME_MIN_DIST = 72
  let framedOnce = false

  const _fitPoints = []
  function buildFitPoints(delta, inc) {
    _fitPoints.length = 0
    const push = (x, y, z) => _fitPoints.push(new THREE.Vector3(x, y, z))
    const pushSphere = (cx, cy, cz, r) => {
      push(cx + r, cy, cz); push(cx - r, cy, cz)
      push(cx, cy + r, cz); push(cx, cy - r, cz)
      push(cx, cy, cz + r); push(cx, cy, cz - r)
    }
    pushSphere(SUN_POS.x, 0, 0, SUN_R + 0.4)
    pushSphere(0, 0, 0, EARTH_R + 0.4)
    // لیبل (سپرائٹ) بھی دستیاب حصے میں رہیں
    push(SUN_POS.x, SUN_R + 4.6, 0)
    push(0, EARTH_R + 4.2, 0)
    for (let i = 0; i < 32; i++) {
      const phi = (i / 32) * Math.PI * 2
      const q = orbitPoint(delta, phi, inc)
      push(q.x, q.y, q.z)
    }
    const high = orbitPoint(delta, Math.PI / 2, inc)
    push(high.x, high.y + 3.6, high.z)
    const n = nodeDir(delta)
    push(n.x * ORBIT_R * 1.14, -4.2, n.z * ORBIT_R * 1.14)
    push(-n.x * ORBIT_R * 1.14, -4.2, -n.z * ORBIT_R * 1.14)
    push(ORBIT_R * 0.55, -4.2, 0)
  }

  function frameScene() {
    const w = container.clientWidth || innerWidth
    const h = container.clientHeight || innerHeight
    const aspect = Math.max(0.5, w / Math.max(1, h))

    // نیچے کے پینل اور اوپر کی پٹی کے درمیان خالی حصہ
    const topBottom = ui.top.getBoundingClientRect().bottom
    const panelTop = ui.panel.getBoundingClientRect().top
    const freeTop = Math.min(h * 0.5, Math.max(8, topBottom) + 6)
    const freeBottom = Math.max(freeTop + 80, Math.min(h, panelTop) - 10)
    const freeLeft = 10
    const freeRight = w - 10
    const availW = Math.max(60, freeRight - freeLeft)
    const availH = Math.max(60, freeBottom - freeTop)
    const freeCx = (freeLeft + freeRight) / 2
    const freeCy = (freeTop + freeBottom) / 2

    const delta = state.season * DEG
    const inc = state.tilt ? TILT : 0
    buildFitPoints(delta, inc)

    const vFov = cam.fov * DEG
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect)
    const fitR = 46
    let dist = Math.max(fitR / Math.sin(vFov / 2), fitR / Math.sin(hFov / 2)) * 1.02

    const dir = framedOnce
      ? cam.position.clone().sub(controls.target)
      : defaultDir.clone()
    if (!Number.isFinite(dir.x) || dir.lengthSq() < 0.01) dir.copy(defaultDir)
    dir.normalize()

    const target = sceneCenter.clone()
    const place = (d) => {
      cam.position.copy(target).addScaledVector(dir, d)
      controls.target.copy(target)
      cam.lookAt(target)
      cam.updateMatrixWorld(true)
    }

    const measure = () => {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
      for (const p of _fitPoints) {
        _proj.copy(p).project(cam)
        const x = (_proj.x * 0.5 + 0.5) * w
        const y = (-_proj.y * 0.5 + 0.5) * h
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
      return { minX, minY, maxX, maxY }
    }

    cam.aspect = aspect
    cam.updateProjectionMatrix()
    place(dist)
    let b = measure()

    // اگر منظر دستیاب حصے سے بڑا ہے تو دوری بڑھائیں، چھوٹا ہے تو قریب لائیں
    for (let i = 0; i < 3; i++) {
      const s = Math.max((b.maxX - b.minX) / availW, (b.maxY - b.minY) / availH)
      const next = clamp(dist * (s / 0.94), Math.max(FRAME_MIN_DIST, controls.minDistance), controls.maxDistance)
      if (Math.abs(next - dist) < 0.5) break
      dist = next
      place(dist)
      b = measure()
    }

    // منظر کو دستیاب حصے کے وسط میں لائیں
    const dx = (b.minX + b.maxX) / 2 - freeCx
    const dy = (b.minY + b.maxY) / 2 - freeCy
    const worldPerPx = (2 * Math.tan(vFov / 2) * dist) / h
    const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0)
    const up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1)
    target.addScaledVector(right, dx * worldPerPx)
    target.addScaledVector(up, -dy * worldPerPx)
    place(dist)

    controls.update()
    framedOnce = true
  }

  function updateLabelScales() {
    const hPx = renderer.domElement.clientHeight || innerHeight || 1
    const worldPerPx = (2 * Math.tan(cam.fov * DEG / 2)) / hPx
    for (const l of labels) {
      l.getWorldPosition(_labelPos)
      const d = _labelPos.distanceTo(cam.position)
      const hWorld = l.userData.labelPx * worldPerPx * d
      l.scale.set(hWorld * l.userData.labelAspect, hWorld, 1)
    }
  }

  function updateLabelVisibility() {
    const showAux = innerWidth >= 620
    for (const l of auxLabels) l.visible = showAux
    if (!showAux) return
    const elong = state._info ? state._info.elong : 0
    moonShadowLabel.visible = elong < 62
    earthShadowLabel.visible = elong > 120
  }

  // ---------- UI state ----------
  function computeInfo() {
    const delta = state.season * DEG
    const inc = state.tilt ? TILT : 0
    const phi = moonPhi(state.day, delta, inc)
    const p = orbitPoint(delta, phi, inc)
    const beta = Math.asin(clamp(p.y / ORBIT_R, -1, 1)) / DEG
    const len = p.length() || 1
    const elong = Math.acos(clamp(-p.x / len, -1, 1)) / DEG
    const seasonDist = Math.min(angDist(state.season, 0), angDist(state.season, 180))
    const nearNew = elong <= SOLAR_ELONG
    const nearFull = 180 - elong <= LUNAR_ELONG
    const solarSeason = !state.tilt || seasonDist <= SOLAR_NODE_LIMIT
    const lunarSeason = !state.tilt || seasonDist <= LUNAR_NODE_LIMIT
    const inSeason = solarSeason || lunarSeason
    const solarEclipse = solarSeason && nearNew && Math.abs(beta) <= SOLAR_LAT_LIMIT
    const lunarEclipse = lunarSeason && nearFull && Math.abs(beta) <= LUNAR_LAT_LIMIT
    return {
      delta, inc, phi, p, beta, elong, seasonDist, inSeason,
      nearNew, nearFull, solarEclipse, lunarEclipse,
    }
  }

  // ---------- scene update ----------
  function updateScene() {
    const info = computeInfo()
    const { delta, inc, p, beta } = info
    state._info = info

    // moon position + tidal locking
    moon.position.copy(p)
    moon.lookAt(0, 0, 0)
    moon.rotateY(-Math.PI / 2)

    // orbit line: gold above the ecliptic, blue below
    const GOLD = new THREE.Color(0xffd98a)
    const BLUE = new THREE.Color(0x6ea8ff)
    const WHITE = new THREE.Color(0xdce6ff)
    for (let i = 0; i <= SEG; i++) {
      const phi = (i / SEG) * Math.PI * 2
      const q = orbitPoint(delta, phi, inc)
      const k = i * 3
      orbitPos[k] = q.x; orbitPos[k + 1] = q.y; orbitPos[k + 2] = q.z
      projPos[k] = q.x; projPos[k + 1] = 0; projPos[k + 2] = q.z
      const c = q.y > 0.03 ? GOLD : q.y < -0.03 ? BLUE : WHITE
      orbitCol[k] = c.r; orbitCol[k + 1] = c.g; orbitCol[k + 2] = c.b
    }
    orbitGeo.attributes.position.needsUpdate = true
    orbitGeo.attributes.color.needsUpdate = true
    projGeo.attributes.position.needsUpdate = true
    projLine.computeLineDistances()

    // node line + markers
    const n = nodeDir(delta)
    const na = nodeGeo.attributes.position.array
    const nodeExtent = ORBIT_R * 1.1
    na[0] = -n.x * nodeExtent; na[1] = 0; na[2] = -n.z * nodeExtent
    na[3] = n.x * nodeExtent; na[4] = 0; na[5] = n.z * nodeExtent
    nodeGeo.attributes.position.needsUpdate = true
    nodeLine.computeLineDistances()
    nodeAsc.position.copy(n).multiplyScalar(ORBIT_R)
    nodeDesc.position.copy(n).multiplyScalar(-ORBIT_R)
    ascLabel.position.copy(n).multiplyScalar(ORBIT_R * 1.14).add(new THREE.Vector3(0, -1.2, 0))
    descLabel.position.copy(n).multiplyScalar(-ORBIT_R * 1.14).add(new THREE.Vector3(0, -1.2, 0))

    // labels
    sunLabel.position.set(SUN_POS.x, SUN_R + 2.2, 0)
    earthLabel.position.set(0, EARTH_R + 1.7, 0)
    moonLabel.position.copy(p).add(new THREE.Vector3(0, MOON_R + 0.85, 0))
    const high = orbitPoint(delta, Math.PI / 2, inc)
    orbitLabel.position.copy(high).add(new THREE.Vector3(0, 1.35, 0))

    // moon's shadow (parallel rays along +x)
    moonShadow.position.copy(p)
    const msa = moonShadowAxisGeo.attributes.position.array
    msa[0] = p.x; msa[1] = p.y; msa[2] = p.z
    msa[3] = p.x + MOON_BEAM_LEN; msa[4] = p.y; msa[5] = p.z
    moonShadowAxisGeo.attributes.position.needsUpdate = true
    moonShadowLabel.position.set(
      p.x + MOON_BEAM_LEN * 0.42,
      p.y + 1.25,
      p.z
    )

    // moon's height above the ecliptic
    const da = dropGeo.attributes.position.array
    da[0] = p.x; da[1] = p.y; da[2] = p.z
    da[3] = p.x; da[4] = 0; da[5] = p.z
    dropGeo.attributes.position.needsUpdate = true
    dropLine.computeLineDistances()
    dropDot.position.set(p.x, 0.06, p.z)

    // shadow spot on Earth (parallel beam enters the sphere on the Moon-facing side)
    if (info.solarEclipse) {
      const rho2 = p.y * p.y + p.z * p.z
      const xNear = -Math.sqrt(Math.max(0, EARTH_R * EARTH_R - rho2))
      const hit = new THREE.Vector3(xNear, p.y, p.z)
      const normal = hit.clone().normalize()
      if (!Number.isFinite(normal.x)) normal.set(-1, 0, 0)
      spotGroup.position.copy(hit).addScaledVector(normal, 0.03)
      spotGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal)
      const s = clamp(0.35 + (EARTH_R - Math.sqrt(rho2)) * 0.12, 0.3, 0.72)
      spotGroup.scale.setScalar(s)
      spotGroup.visible = true
    } else {
      spotGroup.visible = false
    }

    // eclipse colours
    moonMat.color.setHex(info.lunarEclipse ? 0xc06040 : 0xffffff)
    moonMat.emissive.setHex(info.lunarEclipse ? 0x4a1206 : 0x000000)
    moonEclipseGlow.material.opacity = info.lunarEclipse ? 0.75 : 0
    moonShadowMat.color.setHex(info.solarEclipse ? 0xb08a3a : 0x16243e)
    moonShadowMat.opacity = info.solarEclipse ? 0.55 : 0.4
    earthShadowMat.color.setHex(info.lunarEclipse ? 0x6a2416 : 0x2a2438)
    earthShadowMat.opacity = info.lunarEclipse ? 0.32 : 0.14
    solarGlow.material.opacity = info.solarEclipse ? 0.55 : 0
    // چاند کا سایہ صرف اُس وقت دکھائیں جب چاند سورج اور زمین کے درمیان ہو
    const beamVisible = info.elong < 62
    moonShadow.visible = beamVisible
    moonShadowAxis.visible = beamVisible
    // زمین کا سایہ صرف بدر کے قریب معنی رکھتا ہے
    const earthShadowVisible = info.elong > 120
    earthShadow.visible = earthShadowVisible
    earthShadowAxis.visible = earthShadowVisible

    updateLabelVisibility()
    updateLabelScales()
  }

  // ---------- UI render ----------
  function statusFor(info) {
    const { beta, nearNew, nearFull, inSeason, solarEclipse, lunarEclipse } = info
    const absB = Math.abs(beta)

    if (!state.tilt) {
      if (nearNew) {
        return {
          cls: 'solar',
          verdict: 'سورج گرہن — ہر ماہ!',
          reason: 'جھکاؤ صفر: ہر محاق سیدھ میں آتا ہے، اس لیے ہر ماہ گرہن ہوتا۔',
        }
      }
      if (nearFull) {
        return {
          cls: 'lunar',
          verdict: 'چاند گرہن — ہر ماہ!',
          reason: 'جھکاؤ صفر: ہر بدر سیدھ میں آتا ہے، اس لیے ہر ماہ گرہن ہوتا۔',
        }
      }
      return {
        cls: 'near',
        verdict: 'جھکاؤ صفر — ہر ماہ گرہن',
        reason: 'اگر مدار جھکا نہ ہو تو ہر محاق اور بدر سیدھ میں آ جاتا ہے۔',
      }
    }

    if (solarEclipse) {
      const total = absB <= 0.55
      return {
        cls: 'solar',
        verdict: total ? 'مکمل سورج گرہن' : 'جزوی سورج گرہن',
        reason: total
          ? 'چاند سورج کے سامنے ہے اور اس کا سایہ زمین پر پڑ رہا ہے۔'
          : 'چاند کا سایہ زمین کے کنارے پر پڑ رہا ہے؛ سورج کا کچھ حصہ ڈھکا ہے۔',
      }
    }
    if (lunarEclipse) {
      const total = absB <= 0.45
      return {
        cls: 'lunar',
        verdict: total ? 'مکمل چاند گرہن' : 'جزوی چاند گرہن',
        reason: total
          ? 'چاند زمین کے سائے میں ہے، اس لیے اس کی روشنی مدھم ہو جاتی ہے۔'
          : 'چاند زمین کے سائے کے کنارے سے گزر رہا ہے۔',
      }
    }
    if (inSeason) {
      return {
        cls: 'near',
        verdict: 'گرہن کا موسم',
        reason: 'سورج عقدہ کے قریب ہے — اگلے محاق یا بدر پر گرہن ممکن ہے۔',
      }
    }
    return {
      cls: 'none',
      verdict: 'عام مہینہ',
      reason: 'چاند مدار کے جھکاؤ کی وجہ سے سائے سے بچ رہا ہے۔',
    }
  }

  function renderUI() {
    const info = state._info || computeInfo()
    const { beta, seasonDist, inSeason } = info
    const phase = phaseFor(state.day)
    const absB = Math.abs(beta)

    ui.day.value = state.day
    ui.season.value = state.season
    ui.dayOut.textContent = `${urNum(state.day)} / ${urNum(SYNODIC, 2)}`
    ui.dayOut2.textContent = `${urNum(state.day)} / ${urNum(SYNODIC, 2)}`
    ui.seasonDeg.textContent = `${urNum(state.season, 0)}°`
    ui.latOut.textContent = absB < 0.05
      ? '۰٫۰°'
      : `${beta > 0 ? 'شمال' : 'جنوب'} ${urNum(absB, 1)}°`
    ui.nodeOut.textContent = `${urNum(seasonDist, 0)}°`
    ui.seasonOut.textContent = !state.tilt ? 'ہر ماہ' : inSeason ? 'گرہن' : 'عام'
    ui.phase.textContent = phase.short || phase.urdu

    const st = statusFor(info)
    ui.verdict.textContent = st.verdict
    ui.reason.textContent = st.reason
    ui.status.classList.remove('v-none', 'v-solar', 'v-lunar', 'v-near')
    ui.status.classList.add('v-' + st.cls)
  }

  function syncPlay() {
    ui.play.classList.toggle('on', state.playing)
    ui.play.textContent = state.playing ? '⏸ روکیں' : '▶ چلائیں'
  }

  function clearChips() {
    document.querySelectorAll('.ecl-chip').forEach(c => c.classList.remove('active'))
  }

  function setDay(day, stop = false) {
    state.day = ((day % SYNODIC) + SYNODIC) % SYNODIC
    if (stop) { state.playing = false; syncPlay() }
    updateScene()
    renderUI()
  }

  function setSeason(season, stop = false) {
    state.season = ((season % 360) + 360) % 360
    if (stop) { state.playing = false; syncPlay() }
    updateScene()
    renderUI()
  }

  function setTilt(on) {
    state.tilt = !!on
    state.playing = false
    syncPlay()
    ui.tilt.checked = state.tilt
    ui.tiltOut.textContent = state.tilt ? '۵٫۱°' : '۰°'
    clearChips()
    updateScene()
    renderUI()
  }

  function applyScenario(name) {
    const scenarios = {
      solar: { day: 0, season: 0 },
      lunar: { day: FULL_DAY, season: 0 },
      partial: { day: 0, season: 12 },
      none: { day: 0, season: 90 },
    }
    const s = scenarios[name]
    if (!s) return
    state.playing = false
    state.day = s.day
    state.season = s.season
    clearChips()
    const btn = document.querySelector(`.ecl-chip[data-scenario="${name}"]`)
    btn?.classList.add('active')
    syncPlay()
    updateScene()
    renderUI()
  }

  // ---------- events ----------
  ui.day.addEventListener('input', () => {
    clearChips()
    setDay(parseFloat(ui.day.value), true)
  })
  ui.season.addEventListener('input', () => {
    clearChips()
    setSeason(parseFloat(ui.season.value), true)
  })
  ui.play.addEventListener('click', () => {
    state.playing = !state.playing
    if (state.playing) clearChips()
    syncPlay()
  })
  ui.tilt.addEventListener('change', () => setTilt(ui.tilt.checked))
  document.querySelectorAll('.ecl-chip').forEach(btn => {
    btn.addEventListener('click', () => applyScenario(btn.dataset.scenario))
  })

  const openHelp = () => ui.helpModal.classList.add('open')
  const closeHelp = () => ui.helpModal.classList.remove('open')
  ui.help.addEventListener('click', openHelp)
  ui.helpClose.addEventListener('click', closeHelp)
  ui.helpModal.addEventListener('click', e => {
    if (e.target === ui.helpModal) closeHelp()
  })
  addEventListener('keydown', e => {
    if (e.key === 'Escape') closeHelp()
  })

  // ---------- resize ----------
  function resize() {
    const w = container.clientWidth || innerWidth
    const h = container.clientHeight || innerHeight
    const dpr = Math.min(devicePixelRatio || 1, matchMedia('(pointer: coarse)').matches ? 1.75 : 2)
    renderer.setPixelRatio(dpr)
    renderer.setSize(w, h)
    cam.aspect = Math.max(0.5, w / Math.max(1, h))
    cam.updateProjectionMatrix()
    frameScene()
    updateLabelVisibility()
    updateLabelScales()
  }

  let resizeRAF = 0
  const scheduleResize = () => {
    if (resizeRAF) return
    resizeRAF = requestAnimationFrame(() => { resizeRAF = 0; resize() })
  }
  addEventListener('resize', scheduleResize, { passive: true })
  addEventListener('orientationchange', () => setTimeout(resize, 120), { passive: true })
  if (window.visualViewport) visualViewport.addEventListener('resize', scheduleResize, { passive: true })
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(scheduleResize) : null
  ro?.observe(container)
  ro?.observe(ui.panel)

  // ---------- loop ----------
  function tick(dt) {
    if (!state.playing) return
    const prevDay = state.day
    const days = dt * DAY_SPEED
    let nextDay = state.day + days
    let wrapped = false
    if (nextDay >= SYNODIC) {
      nextDay -= SYNODIC
      wrapped = true
    }
    state.season = (state.season + days * (360 / ECLIPSE_YEAR)) % 360
    state.day = nextDay

    // گرہن کے موسم میں محاق/بدر پر خود رک جائیں تاکہ منظر دکھائی دے
    const info = computeInfo()
    const inSeason = info.inSeason
    if (wrapped && inSeason) {
      state.day = 0
      state.playing = false
      syncPlay()
    } else if (!wrapped && prevDay < FULL_DAY && nextDay >= FULL_DAY && inSeason) {
      state.day = FULL_DAY
      state.playing = false
      syncPlay()
    }
    updateScene()
    renderUI()
  }

  let last = performance.now()
  function loop(now) {
    requestAnimationFrame(loop)
    const dt = Math.min((now - last) / 1000, 0.05)
    last = now
    if (document.hidden) return

    tick(dt)

    controls.update()
    renderer.render(scene, cam)
  }

  // ---------- initial ----------
  syncPlay()
  resize()
  updateScene()
  renderUI()

  // براہِ راست منظرنامے کا ربط (تدریس/شیئرنگ کے لیے)
  const params = new URLSearchParams(location.search)
  const scenario = params.get('scenario')
  if (['solar', 'lunar', 'partial', 'none'].includes(scenario)) applyScenario(scenario)
  if (params.get('tilt') === '0') setTilt(false)

  requestAnimationFrame(loop)

  return {
    setDay,
    setSeason,
    setTilt,
    applyScenario,
    tick,
    get state() { return state },
    get info() { return state._info },
    scene,
    cam,
    renderer,
  }
}

// ---------- boot ----------
const host = document.getElementById('ecl-canvas')
if (host) {
  createEclipseSim(host)
    .then(sim => { window.__eclipse = sim })
    .catch(err => console.error('eclipse init failed', err))
}
