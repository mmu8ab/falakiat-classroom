// 3D module scenes — realistic (NASA textures, custom shaders, real-time interactivity)
import * as THREE from 'three'

const TEX = {
  earth: 'textures/earth-blue-marble.jpg',
  topo: 'textures/earth-topology.png',
  moon: 'textures/moon.jpg',
  sky: 'textures/night-sky.png',
}

export function buildModuleScene(type) {
  const scene = new THREE.Scene()
  scene.fog = null
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 4000)

  scene.add(new THREE.AmbientLight(0x0a0e1a, 0.0))
  const key = new THREE.PointLight(0xfff4e0, 3.2, 600, 1.6)
  key.position.set(60, 40, 30)
  scene.add(key)

  addSkybox(scene)

  const builders = {
    intro: introScene, solar: solarScene, coords: coordsScene,
    time: timeScene, hilal: hilalScene, qibla: qiblaScene, prayer: prayerScene,
  }
  const state = (builders[type] || solarScene)({ scene, camera })
  camera.position.copy(state.camPos || new THREE.Vector3(0, 10, 24))
  camera.lookAt(0, 0, 0)

  return { scene, camera, update: state.update, controls: state.controls || [], readouts: state.readouts || (() => []) }
}

// ================= shared =================
export function addSkybox(scene) {
  const loader = new THREE.TextureLoader()
  const tex = loader.load(TEX.sky, () => {})
  tex.colorSpace = THREE.SRGBColorSpace
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(1500, 48, 48),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false })
  )
  sky.rotation.z = Math.PI
  scene.add(sky)
}

function glowTex(hex) {
  const c = document.createElement('canvas'); c.width = c.height = 128
  const g = c.getContext('2d')
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  const col = new THREE.Color(hex)
  grad.addColorStop(0, `rgba(${col.r*255|0},${col.g*255|0},${col.b*255|0},1)`)
  grad.addColorStop(0.35, `rgba(${col.r*255|0},${col.g*255|0},${col.b*255|0},0.35)`)
  grad.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128)
  return new THREE.CanvasTexture(c)
}

function glowSprite(hex, scale, opacity = 0.5) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(hex), transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }))
  s.scale.setScalar(scale)
  return s
}

function orbitRing(radius, color = 0x3a4f7a, opacity = 0.35, tube = 0.012) {
  return new THREE.Mesh(
    new THREE.TorusGeometry(radius, tube, 8, 160),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity, fog: false })
  )
}

// elegant subtle label (canvas sprite, Kufi)
function labelSprite(text, opts = {}) {
  const { color = 'rgba(232,236,248,0.95)', size = 760, font = 44, y = 0 } = opts
  const c = document.createElement('canvas'); c.width = size; c.height = 120
  const g = c.getContext('2d')
  g.font = `500 ${font}px 'Noto Kufi Arabic', sans-serif`
  g.textAlign = 'center'; g.textBaseline = 'middle'
  g.shadowColor = 'rgba(0,0,0,0.9)'; g.shadowBlur = 12
  g.fillStyle = color
  g.fillText(text, size / 2, 60)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false }))
  s.scale.set(size / 110, 120 / 110, 1)
  s.position.y = y
  return s
}

// ================= realistic Earth =================
function earthReal(radius = 5, opts = {}) {
  const loader = new THREE.TextureLoader()
  const grp = new THREE.Group()

  const map = loader.load(TEX.earth)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 8
  const bump = loader.load(TEX.topo)

  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 96, 96),
    new THREE.MeshStandardMaterial({ map, bumpMap: bump, bumpScale: radius * 0.02, roughness: 0.85, metalness: 0.02 })
  )
  grp.add(mesh)

  // clouds layer
  if (opts.clouds !== false) {
    const cloud = loader.load('https://unpkg.com/three-globe@2.31.0/example/img/earth-water.png', undefined, undefined, () => {})
    // fallback: no external cloud texture — skip
  }

  // atmosphere fresnel
  const atmo = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 1.035, 96, 96),
    new THREE.ShaderMaterial({
      transparent: true, blending: THREE.AdditiveBlending, side: THREE.BackSide, depthWrite: false,
      uniforms: { uColor: { value: new THREE.Color(opts.atmoColor ?? 0x4a9eff) }, uPower: { value: 3.2 }, uIntensity: { value: 0.9 } },
      vertexShader: `
        varying vec3 vN; varying vec3 vV;
        void main() {
          vN = normalize(normalMatrix * normal);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vV = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform vec3 uColor; uniform float uPower; uniform float uIntensity;
        varying vec3 vN; varying vec3 vV;
        void main() {
          float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), uPower);
          gl_FragColor = vec4(uColor, 1.0) * f * uIntensity;
        }`,
    })
  )
  grp.add(atmo)

  grp.userData.mesh = mesh
  grp.userData.atmo = atmo
  return grp
}

// ================= realistic Sun (shader) =================
function sunReal(radius = 3) {
  const grp = new THREE.Group()
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: `
      varying vec2 vUv; varying vec3 vN; varying vec3 vP;
      void main() {
        vUv = uv; vN = normalize(normalMatrix * normal);
        vP = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv; varying vec3 vN; varying vec3 vP;
      // hash & value noise
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p){
        vec2 i = floor(p), f = fract(p);
        vec2 u = f*f*(3.0-2.0*f);
        return mix(mix(hash(i), hash(i+vec2(1,0)), u.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), u.x), u.y);
      }
      float fbm(vec2 p){
        float v = 0.0, a = 0.5;
        for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
        return v;
      }
      void main() {
        vec2 uv = vUv * 14.0;
        float n = fbm(uv + vec2(uTime * 0.06, uTime * 0.03));
        n += 0.5 * fbm(uv * 2.0 - vec2(uTime * 0.08, 0.0));
        vec3 deep = vec3(0.75, 0.28, 0.02);
        vec3 mid  = vec3(1.0, 0.62, 0.08);
        vec3 hot  = vec3(1.0, 0.93, 0.72);
        vec3 col = mix(deep, mid, smoothstep(0.35, 0.75, n));
        col = mix(col, hot, smoothstep(0.72, 0.98, n));
        // limb brightening
        float rim = pow(1.0 - abs(vN.z), 2.0) * 0.35;
        col += vec3(1.0, 0.6, 0.2) * rim;
        gl_FragColor = vec4(col * 1.35, 1.0);
      }`,
  })
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 96, 96), mat)
  grp.add(mesh)
  grp.add(glowSprite(0xffa030, radius * 7, 0.55))
  grp.add(glowSprite(0xffd98a, radius * 3.2, 0.8))
  grp.userData.mat = mat
  return grp
}

// ================= CHAPTER 2: solar system (realistic) =================
function solarScene({ scene, camera }) {
  const state = { speed: 1, playing: true, showOrbits: true, showLabels: true }

  const sun = sunReal(4)
  scene.add(sun)
  const light = new THREE.PointLight(0xfff4e0, 4.5, 800, 1.4)
  scene.add(light)

  const planetDefs = [
    { name: 'عطارد Mercury', r: 8, size: 0.5, color: 0x9a9082, speed: 4.15, rough: 0.95 },
    { name: 'زہرہ Venus', r: 11.5, size: 0.95, color: 0xd9b98a, speed: 1.62, rough: 0.6 },
    { name: 'زمین Earth', r: 15.5, size: 1.0, color: 0x4a9eff, speed: 1 },
    { name: 'مریخ Mars', r: 19.5, size: 0.65, color: 0xb5654a, speed: 0.53, rough: 0.9 },
    { name: 'مشتری Jupiter', r: 26, size: 2.4, color: 0xc8a878, speed: 0.084, rough: 0.55 },
    { name: 'زحل Saturn', r: 33, size: 2.0, color: 0xd9c898, speed: 0.034, rough: 0.5, rings: true },
    { name: 'یورینس Uranus', r: 39, size: 1.4, color: 0x9fd4dc, speed: 0.012, rough: 0.45 },
    { name: 'نیپچون Neptune', r: 44, size: 1.35, color: 0x4a6cff, speed: 0.006, rough: 0.45 },
  ]
  const orbiters = [], orbitRings = [], labelSprites = []
  for (const p of planetDefs) {
    const r = orbitRing(p.r, 0x2c3d63, 0.28)
    r.rotation.x = Math.PI / 2
    scene.add(r); orbitRings.push(r)

    let mesh
    if (p.name.startsWith('زمین')) {
      mesh = earthReal(p.size)
    } else {
      mesh = new THREE.Mesh(
        new THREE.SphereGeometry(p.size, 48, 48),
        new THREE.MeshStandardMaterial({ color: p.color, roughness: p.rough, metalness: 0.05 })
      )
    }
    if (p.rings) {
      const ringGrp = new THREE.Group()
      const inner = new THREE.Mesh(
        new THREE.RingGeometry(p.size * 1.4, p.size * 2.3, 96),
        new THREE.MeshStandardMaterial({ color: 0xcdb98a, transparent: true, opacity: 0.55, side: THREE.DoubleSide, roughness: 0.8 })
      )
      inner.rotation.x = Math.PI / 2 - 0.35
      ringGrp.add(inner)
      mesh.add(ringGrp)
    }
    mesh.rotation.z = 0.41 // tilt like earth-ish
    scene.add(mesh)

    const lbl = labelSprite(p.name, { color: 'rgba(232,236,248,0.85)', size: 700, font: 40, y: p.size + 1.4 })
    mesh.add(lbl); labelSprites.push(lbl)

    orbiters.push({ mesh, ...p, a: Math.random() * Math.PI * 2 })
  }

  // earth's moon (textured)
  const earth = orbiters.find(o => o.name.startsWith('زمین'))
  const loader = new THREE.TextureLoader()
  const moonTex = loader.load(TEX.moon); moonTex.colorSpace = THREE.SRGBColorSpace
  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(0.27, 32, 32),
    new THREE.MeshStandardMaterial({ map: moonTex, roughness: 0.9 })
  )
  earth.mesh.add(moon)
  const moonOrbit = { mesh: moon, a: 0 }

  const moonOrbitRing = orbitRing(2.4, 0x3a4f7a, 0.3)
  moonOrbitRing.rotation.x = Math.PI / 2
  earth.mesh.add(moonOrbitRing)

  camera.position.set(0, 26, 62)
  camera.lookAt(0, 0, 0)

  return {
    camPos: new THREE.Vector3(0, 26, 62),
    update(dt, t) {
      const d = state.playing ? dt * state.speed : 0
      sun.userData.mat.uniforms.uTime.value = t
      for (const o of orbiters) {
        o.a += d * o.speed * 0.12
        o.mesh.position.set(Math.cos(o.a) * o.r, 0, Math.sin(o.a) * o.r)
        o.mesh.rotation.y += d * 2.2
      }
      moonOrbit.a += d * 3.2
      moonOrbit.mesh.position.set(Math.cos(moonOrbit.a) * 2.4, 0, Math.sin(moonOrbit.a) * 2.4)
    },
    controls: [
      { id: 'play', type: 'toggle', label: 'حرکت', value: true, onChange: v => state.playing = v },
      { id: 'speed', type: 'slider', label: 'رفتار', min: 0, max: 6, step: 0.1, value: 1, format: v => `${v.toFixed(1)}×`, onChange: v => state.speed = v },
      { id: 'orbits', type: 'toggle', label: 'مدارات دکھائیں', value: true, onChange: v => { state.showOrbits = v; orbitRings.forEach(r => r.visible = v); moonOrbitRing.visible = v } },
      { id: 'labels', type: 'toggle', label: 'نام لکھیں', value: true, onChange: v => { state.showLabels = v; labelSprites.forEach(l => l.visible = v) } },
    ],
    readouts: () => [],
  }
}

// ================= CHAPTER 3: coordinates (interactive globe) =================
function coordsScene({ scene, camera }) {
  const state = { lon: 67.0, lat: 24.86, zones: true, spin: true }

  const R = 6
  const loader = new THREE.TextureLoader()
  const map = loader.load(TEX.earth); map.colorSpace = THREE.SRGBColorSpace
  const bump = loader.load(TEX.topo)

  const globe = new THREE.Mesh(
    new THREE.SphereGeometry(R, 96, 96),
    new THREE.MeshStandardMaterial({ map, bumpMap: bump, bumpScale: R * 0.02, roughness: 0.85, metalness: 0.02 })
  )
  scene.add(globe)

  // graticule
  const graticule = new THREE.Group()
  for (let lat = -75; lat <= 75; lat += 15) {
    const rr = R * Math.cos(lat * Math.PI / 180) * 1.002
    const c = new THREE.Mesh(
      new THREE.TorusGeometry(rr, lat === 0 ? 0.022 : 0.012, 6, 128),
      new THREE.MeshBasicMaterial({ color: lat === 0 ? 0x4ade80 : 0x6ea8ff, transparent: true, opacity: lat === 0 ? 0.95 : 0.38, fog: false })
    )
    c.rotation.x = Math.PI / 2
    c.position.y = R * Math.sin(lat * Math.PI / 180) * 1.002
    graticule.add(c)
  }
  for (let lon = 0; lon < 180; lon += 15) {
    const c = new THREE.Mesh(
      new THREE.TorusGeometry(R * 1.002, lon === 0 ? 0.02 : 0.012, 6, 128),
      new THREE.MeshBasicMaterial({ color: lon === 0 ? 0xffd98a : 0x6ea8ff, transparent: true, opacity: lon === 0 ? 0.9 : 0.38, fog: false })
    )
    c.rotation.y = lon * Math.PI / 180
    graticule.add(c)
  }
  // axis
  const axis = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, R * 2.5), new THREE.MeshBasicMaterial({ color: 0xffd98a, fog: false }))
  graticule.add(axis)
  // tilt group
  const tiltGrp = new THREE.Group()
  tiltGrp.add(graticule)
  tiltGrp.rotation.z = -23.5 * Math.PI / 180
  scene.add(tiltGrp)

  // markers: poles + selected point
  const pin = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 16, 16),
    new THREE.MeshBasicMaterial({ color: 0xff5577, fog: false })
  )
  pin.add(glowSprite(0xff5577, 1.6, 0.6))
  graticule.add(pin)
  const pinBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.012, 0.012, 1.2),
    new THREE.MeshBasicMaterial({ color: 0xff5577, transparent: true, opacity: 0.8, fog: false })
  )
  graticule.add(pinBeam)

  // zone bands
  const zoneDefs = [
    { lat: [66.5, 90], color: 0x9fd0ff, name: 'قطبی باردہ شمالی' },
    { lat: [23.5, 66.5], color: 0x4ade80, name: 'معتدلہ شمالی' },
    { lat: [-23.5, 23.5], color: 0xffb35c, name: 'حارہ' },
    { lat: [-66.5, -23.5], color: 0x4ade80, name: 'معتدلہ جنوبی' },
    { lat: [-90, -66.5], color: 0x9fd0ff, name: 'قطبی باردہ جنوبی' },
  ]
  const zoneBands = []
  for (const z of zoneDefs) {
    const [a, b] = z.lat
    const y1 = R * Math.sin(a * Math.PI / 180), y2 = R * Math.sin(b * Math.PI / 180)
    const r1 = R * Math.cos(a * Math.PI / 180), r2 = R * Math.cos(b * Math.PI / 180)
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(Math.max(r1, 0.001) * 1.003, Math.max(r2, 0.001) * 1.003, y2 - y1, 64, 1, true),
      new THREE.MeshBasicMaterial({ color: z.color, transparent: true, opacity: 0.12, side: THREE.DoubleSide, fog: false })
    )
    band.position.y = (y1 + y2) / 2
    tiltGrp.add(band); zoneBands.push(band)
  }

  // labels
  const lblE = labelSprite('خط استوا — Equator', { color: 'rgba(74,222,128,0.95)', size: 900, font: 40, y: 0 })
  lblE.position.set(R + 2.2, 0, 0); tiltGrp.add(lblE)
  const lblN = labelSprite('قطبِ شمال', { color: 'rgba(255,217,138,0.95)', size: 600, font: 42, y: R * 1.28 })
  tiltGrp.add(lblN)

  camera.position.set(2, 7, 19)
  camera.lookAt(0, 0, 0)

  function setPoint() {
    const φ = state.lat * Math.PI / 180, λ = state.lon * Math.PI / 180
    const v = new THREE.Vector3(
      R * 1.01 * Math.cos(φ) * Math.cos(λ),
      R * 1.01 * Math.sin(φ),
      -R * 1.01 * Math.cos(φ) * Math.sin(λ)
    )
    pin.position.copy(v)
    // beam from surface to space along normal
    const n = v.clone().normalize()
    pinBeam.position.copy(v.clone().add(n.clone().multiplyScalar(0.6)))
    pinBeam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n)
    pinBeam.scale.y = 1
  }
  setPoint()

  return {
    camPos: new THREE.Vector3(2, 7, 19),
    update(dt, t) {
      if (state.spin) tiltGrp.rotation.y = t * 0.12
      else tiltGrp.rotation.y += 0
    },
    controls: [
      { id: 'lat', type: 'slider', label: 'عرضِ بلد (Latitude)', min: -90, max: 90, step: 0.5, value: 24.86, format: v => `${Math.abs(v).toFixed(1)}° ${v >= 0 ? 'شمالی' : 'جنوبی'}`, onChange: v => { state.lat = v; state.spin = false; setPoint() } },
      { id: 'lon', type: 'slider', label: 'طولِ بلد (Longitude)', min: -180, max: 180, step: 0.5, value: 67, format: v => `${Math.abs(v).toFixed(1)}° ${v >= 0 ? 'مشرقی' : 'مغربی'}`, onChange: v => { state.lon = v; state.spin = false; setPoint() } },
      { id: 'zones', type: 'toggle', label: 'پانچ مناطق دکھائیں', value: true, onChange: v => { state.zones = v; zoneBands.forEach(b => b.visible = v) } },
      { id: 'spin', type: 'toggle', label: 'گھماؤ', value: true, onChange: v => state.spin = v },
    ],
    readouts: () => [
      { id: 'pos', text: `طولِ بلد: ${Math.abs(state.lon).toFixed(1)}° ${state.lon >= 0 ? 'مشرقی' : 'مغربی'} — عرضِ بلد: ${Math.abs(state.lat).toFixed(1)}° ${state.lat >= 0 ? 'شمالی' : 'جنوبی'}` },
    ],
  }
}

// ================= CHAPTER 4: time =================
function timeScene({ scene, camera }) {
  const state = { speed: 1, playing: true }

  const sun = sunReal(3)
  sun.position.set(-26, 0, 0)
  scene.add(sun)
  const light = new THREE.PointLight(0xfff4e0, 5, 400, 1.3)
  light.position.set(-26, 0, 0)
  scene.add(light)

  const earth = earthReal(4)
  const tilt = new THREE.Group()
  tilt.add(earth)
  tilt.rotation.z = -23.5 * Math.PI / 180
  scene.add(tilt)

  const orbit = orbitRing(26, 0x2c3d63, 0.3)
  orbit.rotation.x = Math.PI / 2
  scene.add(orbit)

  const lbl = labelSprite('محوری حرکت (24 گھنٹے) = دن و رات', { color: 'rgba(110,168,255,0.9)', size: 1100, font: 40, y: 8.5 })
  scene.add(lbl)

  camera.position.set(0, 14, 30)
  camera.lookAt(0, 0, 0)
  return {
    camPos: new THREE.Vector3(0, 14, 30),
    update(dt, t) {
      const d = state.playing ? dt * state.speed : 0
      tilt.rotation.y += d * 0.9
      sun.userData.mat.uniforms.uTime.value = t
      const a = t * 0.06
      tilt.position.set(Math.cos(a) * 4, 0, Math.sin(a) * 4)
    },
    controls: [
      { id: 'play', type: 'toggle', label: 'حرکت', value: true, onChange: v => state.playing = v },
      { id: 'speed', type: 'slider', label: 'رفتار', min: 0.1, max: 5, step: 0.1, value: 1, format: v => `${v.toFixed(1)}×`, onChange: v => state.speed = v },
    ],
    readouts: () => [],
  }
}

// ================= CHAPTER 5: hilal — moon phases (interactive) =================
function hilalScene({ scene, camera }) {
  const state = { phase: 0.15, playing: true, speed: 0.06 }

  const loader = new THREE.TextureLoader()
  const moonTex = loader.load(TEX.moon); moonTex.colorSpace = THREE.SRGBColorSpace

  const R = 4.5
  const earth = earthReal(R)
  scene.add(earth)

  const sunLight = new THREE.DirectionalLight(0xfff4e0, 3.2)
  sunLight.position.set(60, 4, 0)
  scene.add(sunLight)
  const sunMarker = new THREE.Mesh(new THREE.SphereGeometry(1.4, 24, 24), new THREE.MeshBasicMaterial({ color: 0xffc760, fog: false }))
  sunMarker.position.set(60, 4, 0)
  sunMarker.add(glowSprite(0xffa030, 14, 0.7))
  scene.add(sunMarker)

  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(1.6, 48, 48),
    new THREE.MeshStandardMaterial({ map: moonTex, roughness: 0.92 })
  )
  scene.add(moon)

  const orbit = orbitRing(R * 6, 0x2c3d63, 0.3)
  orbit.rotation.x = Math.PI / 2
  scene.add(orbit)

  camera.position.set(0, 10, 18)
  camera.lookAt(0, 0, 0)

  const PHASES = [
    { at: 0.0, name: 'محاق New Moon' },
    { at: 0.25, name: 'بیعتر اول First Quarter' },
    { at: 0.5, name: 'بدر Full Moon' },
    { at: 0.75, name: 'بیعتر دوم Last Quarter' },
  ]
  function phaseName(p) {
    let best = PHASES[0], bd = 1
    for (const ph of PHASES) { const d = Math.min(Math.abs(p - ph.at), 1 - Math.abs(p - ph.at)); if (d < bd) { bd = d; best = ph } }
    if (bd < 0.06) return best.name
    if (p < 0.5) return 'ہلال Crescent (بڑھتا ہوا)'
    return 'احدب Gibbous / ہلال (گھٹتا ہوا)'
  }

  return {
    camPos: new THREE.Vector3(0, 10, 18),
    update(dt, t) {
      if (state.playing) state.phase = (state.phase + dt * state.speed) % 1
      const a = state.phase * Math.PI * 2
      moon.position.set(Math.cos(a) * R * 6, 0, Math.sin(a) * R * 6)
      earth.rotation.y += dt * 0.1
    },
    controls: [
      { id: 'phase', type: 'slider', label: 'چاند کی منزل', min: 0, max: 1, step: 0.005, value: 0.15, format: v => `${Math.round(v * 29.5)} دن`, onChange: v => { state.phase = v; state.playing = false } },
      { id: 'play', type: 'toggle', label: 'مہینہ چلائیں', value: true, onChange: v => state.playing = v },
      { id: 'speed', type: 'slider', label: 'رفتار', min: 0.01, max: 0.2, step: 0.005, value: 0.06, format: v => v.toFixed(2), onChange: v => state.speed = v },
    ],
    readouts: () => {
      const illum = Math.round((1 - Math.cos(state.phase * Math.PI * 2)) / 2 * 100)
      return [
        { id: 'phaseName', text: `منزل: ${phaseName(state.phase)} — روشن حصہ: ${illum}%` },
      ]
    },
  }
}

// ================= CHAPTER 6: qibla =================
function qiblaScene({ scene, camera }) {
  const state = { spin: true }
  const R = 6
  const loader = new THREE.TextureLoader()
  const map = loader.load(TEX.earth); map.colorSpace = THREE.SRGBColorSpace
  const globe = new THREE.Mesh(
    new THREE.SphereGeometry(R, 96, 96),
    new THREE.MeshStandardMaterial({ map, roughness: 0.85, metalness: 0.02 })
  )
  scene.add(globe)

  function ll2v(lat, lon, r = R) {
    const φ = lat * Math.PI / 180, λ = lon * Math.PI / 180
    return new THREE.Vector3(r * Math.cos(φ) * Math.cos(λ), r * Math.sin(φ), -r * Math.cos(φ) * Math.sin(λ))
  }

  const KABAH = { lat: 21.4225, lon: 39.8262 }
  const cities = [
    { name: 'کراچی', lat: 24.86, lon: 67.0, color: 0x4ade80 },
    { name: 'لاہور', lat: 31.55, lon: 74.34, color: 0x6ea8ff },
    { name: 'ڈھاکہ', lat: 23.8, lon: 90.4, color: 0xb388ff },
    { name: 'استنبول', lat: 41.0, lon: 28.98, color: 0xff9f6a },
  ]

  const kabah = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 0.55), new THREE.MeshStandardMaterial({ color: 0x14141a, emissive: 0xffd98a, emissiveIntensity: 0.4 }))
  kabah.position.copy(ll2v(KABAH.lat, KABAH.lon, R * 1.015))
  kabah.lookAt(0, 0, 0)
  kabah.add(glowSprite(0xffd98a, 2.6, 0.5))
  scene.add(kabah)
  const lblK = labelSprite('کعبہ مکہ', { color: 'rgba(255,217,138,0.95)', size: 600, font: 44, y: 1.2 })
  lblK.position.copy(ll2v(KABAH.lat, KABAH.lon, R * 1.3))
  scene.add(lblK)

  for (const c of cities) {
    const pin = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 16), new THREE.MeshBasicMaterial({ color: c.color, fog: false }))
    pin.position.copy(ll2v(c.lat, c.lon, R * 1.015))
    scene.add(pin)
    const from = ll2v(c.lat, c.lon, R * 1.008), to = ll2v(KABAH.lat, KABAH.lon, R * 1.008)
    const mid = from.clone().add(to).multiplyScalar(0.5).normalize().multiplyScalar(R * (1 + 0.16 * from.distanceTo(to) / (2 * R)))
    const curve = new THREE.QuadraticBezierCurve3(from, mid, to)
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 64, 0.03, 8, false), new THREE.MeshBasicMaterial({ color: c.color, transparent: true, opacity: 0.8, fog: false }))
    scene.add(tube)
  }

  camera.position.set(0, 9, 17)
  camera.lookAt(0, 0, 0)
  return {
    camPos: new THREE.Vector3(0, 9, 17),
    update(dt, t) {
      if (state.spin) scene.rotation.y = -0.5 + Math.sin(t * 0.08) * 0.5
    },
    controls: [
      { id: 'spin', type: 'toggle', label: 'گھماؤ', value: true, onChange: v => state.spin = v },
    ],
    readouts: () => [],
  }
}

// ================= CHAPTER 7: prayer times — sun path =================
function prayerScene({ scene, camera }) {
  const state = { t01: 0.5, playing: true, speed: 0.06 }
  const R = 10
  const ground = new THREE.Mesh(new THREE.CircleGeometry(R, 64), new THREE.MeshStandardMaterial({ color: 0x18233d, roughness: 0.95 }))
  ground.rotation.x = -Math.PI / 2
  ground.position.y = -R * 0.36
  scene.add(ground)

  const horizon = orbitRing(R, 0x6ea8ff, 0.6, 0.05)
  horizon.rotation.x = Math.PI / 2
  horizon.position.y = -R * 0.35
  scene.add(horizon)

  const path = new THREE.Mesh(
    new THREE.TorusGeometry(R, 0.018, 6, 128, Math.PI),
    new THREE.MeshBasicMaterial({ color: 0xffc760, transparent: true, opacity: 0.7, fog: false })
  )
  path.rotation.y = Math.PI / 2
  scene.add(path)

  const sun = new THREE.Mesh(new THREE.SphereGeometry(0.8, 32, 32), new THREE.MeshBasicMaterial({ color: 0xffd98a, fog: false }))
  sun.add(glowSprite(0xffa030, 8, 0.7))
  scene.add(sun)

  const obs = new THREE.Mesh(new THREE.ConeGeometry(0.4, 1.2, 16), new THREE.MeshStandardMaterial({ color: 0x4ade80 }))
  obs.position.y = -R * 0.36 + 0.6
  scene.add(obs)

  camera.position.set(-4, 7, 19)
  camera.lookAt(0, 0, 0)
  return {
    camPos: new THREE.Vector3(-4, 7, 19),
    update(dt, t) {
      if (state.playing) state.t01 = (state.t01 + dt * state.speed) % 1
      const a = state.t01 * Math.PI
      sun.position.set(Math.cos(a) * R, Math.sin(a) * R * 0.92 - R * 0.32, 0)
    },
    controls: [
      { id: 'sun', type: 'slider', label: 'سورج کا مقام', min: 0, max: 1, step: 0.005, value: 0.5, format: v => `${(v * 12).toFixed(1)} گھنٹے (طلوع تا غروب)`, onChange: v => { state.t01 = v; state.playing = false } },
      { id: 'play', type: 'toggle', label: 'دن چلائیں', value: true, onChange: v => state.playing = v },
      { id: 'speed', type: 'slider', label: 'رفتار', min: 0.01, max: 0.2, step: 0.005, value: 0.06, format: v => v.toFixed(2), onChange: v => state.speed = v },
    ],
    readouts: () => [],
  }
}

// ================= CHAPTER 1: intro — cosmic objects =================
function introScene({ scene, camera }) {
  const groups = [
    { name: 'ستارہ Star', color: 0xffd98a, kind: 'star', r: 0 },
    { name: 'سیارہ Planet', color: 0x4a9eff, kind: 'planet', r: 9 },
    { name: 'سیارچہ Planetoid', color: 0x9aa7b8, kind: 'planetoid', r: 15 },
    { name: 'چاند Moon', color: 0xdfe6ff, kind: 'moon', r: 6 },
    { name: 'شہاب ثاقب Meteor', color: 0xff8866, kind: 'meteor', r: 18 },
    { name: 'دُمدار ستارہ Comet', color: 0xb388ff, kind: 'comet', r: 22 },
    { name: 'کہکشاں Galaxy', color: 0xff9fd0, kind: 'galaxy', r: 26 },
  ]
  const orbits = []
  for (const g of groups) {
    let mesh
    if (g.kind === 'star') {
      mesh = sunReal(2)
      scene.add(mesh)
      continue
    }
    if (g.kind === 'comet') {
      mesh = new THREE.Mesh(new THREE.SphereGeometry(0.9, 24, 24), new THREE.MeshStandardMaterial({ color: g.color, emissive: g.color, emissiveIntensity: 0.5, roughness: 0.6 }))
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.4, 6, 16), new THREE.MeshBasicMaterial({ color: g.color, transparent: true, opacity: 0.25, fog: false }))
      tail.rotation.z = Math.PI / 2; tail.position.x = -4
      mesh.add(tail)
    } else if (g.kind === 'meteor') {
      mesh = new THREE.Mesh(new THREE.DodecahedronGeometry(0.7), new THREE.MeshStandardMaterial({ color: g.color, emissive: g.color, emissiveIntensity: 0.3, flatShading: true, roughness: 0.9 }))
      const trail = new THREE.Mesh(new THREE.ConeGeometry(0.2, 5, 10), new THREE.MeshBasicMaterial({ color: 0xffaa66, transparent: true, opacity: 0.3, fog: false }))
      trail.rotation.z = Math.PI / 2; trail.position.x = -3.2
      mesh.add(trail)
    } else if (g.kind === 'galaxy') {
      mesh = new THREE.Group()
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 0.08, 64), new THREE.MeshBasicMaterial({ color: g.color, transparent: true, opacity: 0.22, fog: false }))
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.7, 24, 24), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: g.color, emissiveIntensity: 1.2 }))
      mesh.add(disc, core)
      mesh.rotation.x = 0.4
    } else {
      const geo = g.kind === 'planetoid' ? new THREE.DodecahedronGeometry(0.8) : new THREE.SphereGeometry(1.0, 32, 32)
      mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: g.color, roughness: 0.55 }))
    }
    mesh.add(labelSprite(g.name, { color: 'rgba(255,217,138,0.9)', size: 700, font: 40, y: 2.2 }))
    const orbit = orbitRing(g.r, 0x24355c, 0.25)
    orbit.rotation.x = Math.PI / 2
    scene.add(orbit)
    scene.add(mesh)
    orbits.push({ mesh, r: g.r, speed: 0.3 / Math.sqrt(g.r), a: Math.random() * Math.PI * 2 })
  }
  camera.position.set(0, 18, 28)
  camera.lookAt(0, 0, 0)
  return {
    camPos: new THREE.Vector3(0, 18, 28),
    update(dt, t) {
      for (const o of orbits) {
        o.a += dt * o.speed
        o.mesh.position.set(Math.cos(o.a) * o.r, Math.sin(o.a * 2) * 0.8, Math.sin(o.a) * o.r)
        o.mesh.rotation.y += dt
      }
    },
    controls: [],
    readouts: () => [],
  }
}
