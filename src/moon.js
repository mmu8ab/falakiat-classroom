// moon.js — Moon Phases Simulator (Urdu-first, scientifically accurate)
// Book terminology: درسِ فلکیات، باب دوم، ص 52–54
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import MOON from './content/moonPhases.json'

export const SYNODIC = 29.53 // قمری مہینہ (اوسط)

// sunlight directions & geometry
const SPACE = {
  // سورج کو فریم کے بائیں کنارے پر لایا گیا ہے تاکہ سورج اور اس کی شعاعیں دونوں نظر آئیں۔
  sunPos: new THREE.Vector3(-20, 0, 0),
  orbitR: 14.5,
  moonR: 1.9,
  earthR: 3.6,
  sunR: 2.6,
}
// سورج کی روشنی متوازی ہے — سمت: سورج سے آگے (+x)
const SUN_DIR = new THREE.Vector3(-1, 0, 0)

const $ = id => document.getElementById(id)

const URD = '۰۱۲۳۴۵۶۷۸۹'
const urNum = (n, d = 1) => n.toFixed(d).replace(/\d/g, x => URD[+x]).replace('.', '٫')

export function createMoonSim(container) {
  const state = {
    day: 0, playing: false, speed: 1,      // speed: lunar days per second
    mode: 'space', horizon: true, active: false,
  }

  // ---------- renderer ----------
  // موبائل (coarse pointer) پر 1.75x سے زیادہ نہیں — بیٹری/گرمائو کم،
  // ڈیسک ٹاپ پر 2x تک تیز تصویر۔
  const mainDPR = () =>
    Math.min(devicePixelRatio || 1, matchMedia('(pointer: coarse)').matches ? 1.75 : 2)

  const renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(mainDPR())
  renderer.setSize(container.clientWidth, container.clientHeight)
  renderer.outputColorSpace = THREE.SRGBColorSpace
  container.appendChild(renderer.domElement)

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
  // گھستے زاویوں پر بھی بناوٹ صاف رہے — تصویر لوڈ ہوتے ہی یہ خصوصیات لاگو ہو جاتی ہیں
  const maxAniso = renderer.capabilities.getMaxAnisotropy()
  for (const t of Object.values(tex)) t.anisotropy = maxAniso

  // =====================================================
  // SPACE VIEW (فضائی منظر)
  // =====================================================
  const spaceScene = new THREE.Scene()
  spaceScene.background = new THREE.Color(0x02040a)
  addSky(spaceScene, tex.sky)

  // لیبل ہر دوری پر ایک جیسے پڑھنے کے قابل رہیں (screen-space مستقل سائز)
  const spaceLabels = []
  const _labelPos = new THREE.Vector3()
  const spaceLabel = (text, pos, color, px) => {
    const l = makeLabel(text, pos, color, px)
    spaceLabels.push(l)
    return l
  }

  const spaceCam = new THREE.PerspectiveCamera(45, 1, 0.1, 3000)
  spaceCam.position.set(-5, 30, 46)

  const spaceControls = new OrbitControls(spaceCam, renderer.domElement)
  spaceControls.enableDamping = true
  spaceControls.dampingFactor = 0.06
  spaceControls.minDistance = 8
  spaceControls.maxDistance = 170
  spaceControls.enablePan = false

  // sunlight (parallel, from the sun)
  const sunLight = new THREE.DirectionalLight(0xfff6e8, 3.2)
  sunLight.position.copy(SPACE.sunPos)
  sunLight.target.position.set(0, 0, 0)
  spaceScene.add(sunLight, sunLight.target)
  spaceScene.add(new THREE.AmbientLight(0xffffff, 0.045)) // dark side stays dark

  // sun
  const sun = new THREE.Mesh(
    new THREE.SphereGeometry(SPACE.sunR, 48, 48),
    new THREE.MeshBasicMaterial({ color: 0xffc760 })
  )
  sun.position.copy(SPACE.sunPos)
  sun.add(glowSprite(0xffa030, 26, 0.6))
  sun.add(glowSprite(0xffe3a0, 10, 0.8))
  spaceScene.add(sun)
  // label سورج
  spaceScene.add(spaceLabel('سورج', new THREE.Vector3(SPACE.sunPos.x + 3.1, 6.8, 0), 'rgba(255,217,138,0.95)'))

  // earth
  const earth = new THREE.Mesh(
    new THREE.SphereGeometry(SPACE.earthR, 96, 96),
    new THREE.MeshStandardMaterial({ map: tex.earth, roughness: 0.8, metalness: 0.02 })
  )
  const clouds = new THREE.Mesh(
    new THREE.SphereGeometry(SPACE.earthR * 1.01, 64, 64),
    new THREE.MeshStandardMaterial({ map: tex.clouds, transparent: true, opacity: 0.25, depthWrite: false })
  )
  earth.add(clouds)
  earth.add(glowSprite(0x4a9eff, SPACE.earthR * 4, 0.10))
  spaceScene.add(earth)
  const earthLabel = spaceLabel('زمین', new THREE.Vector3(0, SPACE.earthR + 1.8, 0), 'rgba(110,168,255,0.95)')
  spaceScene.add(earthLabel)

  // moon + orbit
  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(SPACE.moonR, 64, 64),
    new THREE.MeshStandardMaterial({ map: tex.moon, roughness: 0.92, metalness: 0.0 })
  )
  spaceScene.add(moon)
  const moonLabel = spaceLabel('چاند', new THREE.Vector3(0, SPACE.moonR + 1.25, 0), 'rgba(232,236,248,0.95)')
  moon.add(moonLabel)

  // قمری بندھن (tidal locking): زمین کی طرف ہمیشہ ایک ہی رخ
  // SphereGeometry کی تصویر کا مرکز (+X) زمین کی طرف ہے، اسی لیے نشان بھی +X پر۔
  const nearSideDot = new THREE.Mesh(
    new THREE.SphereGeometry(0.13, 16, 16),
    new THREE.MeshBasicMaterial({ color: 0xffd98a })
  )
  nearSideDot.position.set(SPACE.moonR * 1.01, 0, 0)
  nearSideDot.add(glowSprite(0xffd98a, 1.8, 0.55))
  moon.add(nearSideDot)

  const orbitRing = new THREE.Mesh(
    new THREE.TorusGeometry(SPACE.orbitR, 0.03, 8, 200),
    new THREE.MeshBasicMaterial({ color: 0x34507e, transparent: true, opacity: 0.55 })
  )
  orbitRing.rotation.x = Math.PI / 2
  spaceScene.add(orbitRing)

  // sunlight arrows (متوازی شعاعیں)
  for (const z of [-9, -4.5, 0, 4.5, 9]) {
    const arrow = new THREE.Group()
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.028, 0.028, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xffd98a, transparent: true, opacity: 0.32 })
    )
    shaft.rotation.z = -Math.PI / 2
    const head = new THREE.Mesh(
      new THREE.ConeGeometry(0.2, 0.65, 10),
      new THREE.MeshBasicMaterial({ color: 0xffd98a, transparent: true, opacity: 0.45 })
    )
    head.position.x = 5.1
    head.rotation.z = -Math.PI / 2
    arrow.add(shaft, head)
    arrow.position.set(-12.2, 0, z)
    spaceScene.add(arrow)
  }
  spaceScene.add(spaceLabel('سورج کی روشنی', new THREE.Vector3(-16, -8, 0), 'rgba(255,217,138,0.7)', 30))

  // =====================================================
  // EARTH VIEW (زمین سے مشاہدہ)
  // =====================================================
  const earthScene = new THREE.Scene()
  earthScene.background = new THREE.Color(0x02040a)
  addSky(earthScene, tex.sky)

  const earthCam = new THREE.PerspectiveCamera(38, 1, 0.1, 3000)
  earthCam.position.set(0, 0, 42)
  earthCam.lookAt(0, 0, 0)

  const moonView = new THREE.Mesh(
    new THREE.SphereGeometry(3.6, 128, 128),
    new THREE.MeshStandardMaterial({ map: tex.moon, roughness: 0.92 })
  )
  earthScene.add(moonView)

  const viewLight = new THREE.DirectionalLight(0xfff6e8, 3.4)
  earthScene.add(viewLight)
  earthScene.add(new THREE.AmbientLight(0x223355, 0.05))

  // horizon + landscape silhouette
  const horizonGroup = new THREE.Group()
  const hillShape = new THREE.Shape()
  hillShape.moveTo(-90, -34)
  hillShape.lineTo(-90, -12)
  hillShape.lineTo(-70, -9)
  hillShape.lineTo(-52, -15)
  hillShape.lineTo(-34, -10.5)
  hillShape.lineTo(-16, -14.5)
  hillShape.lineTo(4, -11.5)
  hillShape.lineTo(24, -15.5)
  hillShape.lineTo(44, -10.5)
  hillShape.lineTo(64, -14.5)
  hillShape.lineTo(90, -11)
  hillShape.lineTo(90, -34)
  hillShape.closePath()
  const hill = new THREE.Mesh(
    new THREE.ShapeGeometry(hillShape),
    new THREE.MeshBasicMaterial({ color: 0x070b16 })
  )
  hill.position.z = -70
  const hillGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(260, 5),
    new THREE.MeshBasicMaterial({ color: 0x1a2c4a, transparent: true, opacity: 0.5 })
  )
  hillGlow.position.set(0, -11.2, -69.5)
  horizonGroup.add(glowSpriteLine(), hill, hillGlow)
  // افق کو نیچے رکھا گیا ہے تاکہ چاند کا پورا قرص افق/پہاڑی کے اوپر نظر آئے،
  // خاص طور پر تنگ اسکرین پر جب کارڈ کے لیے چاند نیچے کیا جاتا ہے۔
  horizonGroup.position.y = -9.5
  earthScene.add(horizonGroup)

  // =====================================================
  // EARTH-VIEW INSET — فضائی منظر کے اندر «زمین سے مشاہدہ»
  // =====================================================
  // علیحدہ چھوٹا renderer تاکہ inset کا اپنا کارڈ/گول کونا ممکن ہو۔
  // یہی tex.moon استعمال ہوتی ہے، اس لیے دونوں مناظر بالکل ایک جیسے ہیں۔
  const pipEl = $('moon-pip')
  const pipCanvas = $('moon-pip-canvas')
  const pipRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
  pipRenderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75))
  pipRenderer.setSize(1, 1, false)
  pipRenderer.outputColorSpace = THREE.SRGBColorSpace
  pipRenderer.setClearColor(0x000000, 0)
  pipCanvas.appendChild(pipRenderer.domElement)

  const pipScene = new THREE.Scene()
  const pipCam = new THREE.PerspectiveCamera(32, 1, 0.1, 400)
  pipCam.position.set(0, 0, 17.5)
  pipCam.lookAt(0, 0, 0)

  const pipMoon = new THREE.Mesh(
    new THREE.SphereGeometry(3.6, 96, 96),
    new THREE.MeshStandardMaterial({ map: tex.moon, roughness: 0.92 })
  )
  pipScene.add(pipMoon)

  // محاق کے وقت بھی قرص کا دائرہ ہلکا سا نظر آئے
  const pipRim = new THREE.Mesh(
    new THREE.RingGeometry(3.62, 3.7, 128),
    new THREE.MeshBasicMaterial({
      color: 0x8fa8d8, transparent: true, opacity: 0.18,
      side: THREE.DoubleSide, depthTest: false, depthWrite: false,
    })
  )
  pipRim.renderOrder = 5
  pipScene.add(pipRim)

  // مختصر ستاروں کی جھلک
  {
    const stars = []
    for (let i = 0; i < 140; i++) {
      const r = 55 + Math.random() * 40
      const th = Math.random() * Math.PI * 2
      const ph = Math.acos(2 * Math.random() - 1)
      stars.push(
        r * Math.sin(ph) * Math.cos(th),
        r * Math.sin(ph) * Math.sin(th),
        -Math.abs(r * Math.cos(ph)) - 12
      )
    }
    const starGeo = new THREE.BufferGeometry()
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(stars, 3))
    const starMat = new THREE.PointsMaterial({
      color: 0x9db8e8, size: 0.5, sizeAttenuation: true,
      transparent: true, opacity: 0.6, depthWrite: false,
    })
    pipScene.add(new THREE.Points(starGeo, starMat))
  }

  const pipLight = new THREE.DirectionalLight(0xfff6e8, 3.4)
  pipScene.add(pipLight)
  pipScene.add(new THREE.AmbientLight(0x223355, 0.09))

  let pipW = 0, pipH = 0
  function sizePip() {
    const w = pipCanvas.clientWidth, h = pipCanvas.clientHeight
    if (w < 2 || h < 2) return
    if (w === pipW && h === pipH) return
    pipW = w; pipH = h
    pipRenderer.setSize(w, h, false)
    pipCam.aspect = w / h
    pipCam.updateProjectionMatrix()
  }
  sizePip()
  const pipRO = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(sizePip) : null
  pipRO?.observe(pipCanvas)

  // =====================================================
  // STATE → SCENE
  // =====================================================
  const phaseAngle = () => (state.day / SYNODIC) * Math.PI * 2
  // چاند کا مدار شمالی قطب سے دیکھنے پر مخالف گھڑی (مغرب سے مشرق)
  const moonPos = () => new THREE.Vector3(
    -Math.cos(phaseAngle()) * SPACE.orbitR, 0,
    Math.sin(phaseAngle()) * SPACE.orbitR
  )

  function updateScenes() {
    const a = phaseAngle()
    const pos = moonPos()

    // ------- space view -------
    moon.position.copy(pos)
    moon.lookAt(0, 0, 0)          // tidally locked (محوری حرکت = مداری حرکت)
    // SphereGeometry کی تصویر کا مرکز (+X) زمین کی طرف ہو، نہ کہ کنارہ
    moon.rotateY(-Math.PI / 2)
    orbitRing.rotation.z = 0
    earth.rotation.y  = a * 0.08  // slow visual spin
    clouds.rotation.y = a * 0.10

    // زمین کا لیبل ہمیشہ چاند کے مخالف جانب، تاکہ قریب کے منازل میں
    // چاند/قمری بندھن کے لیبل سے نہ ٹکرائے۔
    const away = pos.clone(); away.y = 0; away.normalize()
    const earthLabelR = SPACE.earthR + 1.9
    earthLabel.position.set(-away.x * earthLabelR, 0, -away.z * earthLabelR)

    // ------- earth view -------
    // exact same geometry: view direction V (Earth→Moon), parallel sunlight direction
    const V = pos.clone().normalize()
    const Sdir = SUN_DIR
    const up = new THREE.Vector3(0, 1, 0)
    let rs = new THREE.Vector3().crossVectors(V, up)
    if (rs.lengthSq() < 1e-6) rs = new THREE.Vector3(1, 0, 0)
    rs.normalize()
    const us = new THREE.Vector3().crossVectors(rs, V).normalize()
    // earth-view camera basis: forward = -z, right = +x, up = +y
    // (شمالی کرہ کے ناظر کی طرح: بڑھتا ہوا چاند دائیں جانب روشن)
    const D = new THREE.Vector3(
      Sdir.dot(rs),
      Sdir.dot(us),
      -Sdir.dot(V)
    ).normalize()
    viewLight.position.copy(D.multiplyScalar(100))
    moonView.lookAt(earthCam.position) // same face toward observer
    moonView.rotateY(-Math.PI / 2)     // چاند کا اصل (قریب والا) رخ سامنے

    // inset وہی روشنی اور وہی رخ دکھائے جو مکمل «زمین سے مشاہدہ» میں ہے
    pipLight.position.copy(viewLight.position)
    pipMoon.lookAt(pipCam.position)
    pipMoon.rotateY(-Math.PI / 2)

    horizonGroup.visible = state.horizon

    // debugging/verification کے لیے (developer console)
    state.debug = {
      day: state.day,
      moonPos: pos.toArray().map(n => +n.toFixed(3)),
      V: V.toArray().map(n => +n.toFixed(3)),
      Sdir: Sdir.toArray().map(n => +n.toFixed(3)),
      D: D.toArray().map(n => +n.toFixed(3)),
      illum: +((1 - Math.cos(a)) / 2 * 100).toFixed(2),
      mode: state.mode,
    }

    // moonView orientation remains fixed so the lit limb matches the math
    if (state.mode === 'space') {
      spaceScene.updateMatrixWorld(true)
      updateLabelScales()
    }
  }

  // =====================================================
  // UI
  // =====================================================
  const ui = {
    slider: $('moon-slider'),
    dayOut: $('moon-day'),
    illumOut: $('moon-illum'),
    phaseUr: $('moon-phase-ur'),
    phaseEn: $('moon-phase-en'),
    playBtn: $('moon-play'),
    resetBtn: $('moon-reset'),
    speed: $('moon-speed'),
    speedOut: $('moon-speed-out'),
    markers: $('moon-markers'),
    modeBtns: document.querySelectorAll('[data-moon-mode]'),
    horizonBtn: $('moon-horizon'),
  }

  // build phase markers
  ui.markers.innerHTML = MOON.phases.map(p =>
    `<button class="phase-mark" data-day="${p.day}" data-key="${p.key}" style="right:${(p.day / SYNODIC) * 100}%">
       <span class="pm-dot"></span>
       <span class="pm-label">${p.short || p.urdu}</span>
     </button>`).join('')
  for (const m of ui.markers.querySelectorAll('.phase-mark')) {
    m.addEventListener('click', () => setDay(parseFloat(m.dataset.day), true))
  }

  function setDay(d, stop = false) {
    state.day = ((d % SYNODIC) + SYNODIC) % SYNODIC
    if (stop) { state.playing = false; syncPlayBtn() }
    updateScenes()
    renderUI()
  }

  // کتاب کی پانچ بنیادی شکلیں (محاق، ہلال، تربیع، احدب، بدر) اور
  // تربیع/احدب کی اول و ثانی subdivisions — روشن حصے کے حساب سے تعین
  function phaseFor(day) {
    const a = (day / SYNODIC) * Math.PI * 2
    const illum = (1 - Math.cos(a)) / 2 * 100
    const waxing = day < SYNODIC / 2
    const P = MOON.phases
    if (illum < 0.8) return P[0]                                  // محاق
    if (illum > 99.2) return P[4]                                 // بدر
    if (Math.abs(illum - 50) < 1.6) return waxing ? P[2] : P[6]   // تربیع اول / ثانی
    if (!waxing) return illum > 50 ? P[5] : P[7]                  // احدب ثانی / ہلال
    return illum < 50 ? P[1] : P[3]                               // ہلال / احدب اول
  }

  function renderUI() {
    const day = state.day
    const illum = (1 - Math.cos(phaseAngle())) / 2 * 100
    const ph = phaseFor(day)

    ui.slider.value = day
    ui.dayOut.textContent = `قمری دن: ${urNum(day)} / ${urNum(SYNODIC, 2)}`
    ui.illumOut.textContent = `${urNum(illum)}٪`
    ui.phaseUr.textContent = ph.urdu
    ui.phaseEn.textContent = ph.english
    pipEl.setAttribute('aria-label', `زمین سے چاند کا منظر — ${ph.urdu} (${ph.english})`)

    // ٹائم لائن کا نشان اُسی منزل کو نمایاں کرے جو اوپر/inset میں نظر آ رہی ہے
    for (const m of ui.markers.querySelectorAll('.phase-mark')) {
      m.classList.toggle('active', m.dataset.key === ph.key)
    }
  }

  function syncPlayBtn() {
    ui.playBtn.textContent = state.playing ? '⏸ روکیں' : '▶ چلائیں'
    ui.playBtn.classList.toggle('on', state.playing)
  }

  // ---------- events ----------
  ui.slider.addEventListener('input', () => setDay(parseFloat(ui.slider.value)))
  ui.playBtn.addEventListener('click', () => { state.playing = !state.playing; syncPlayBtn() })
  ui.resetBtn.addEventListener('click', () => setDay(0, true))
  ui.speed.addEventListener('input', () => {
    state.speed = parseFloat(ui.speed.value)
    ui.speedOut.textContent = `${urNum(state.speed, 1)}×`
  })
  for (const b of ui.modeBtns) {
    b.addEventListener('click', () => setMode(b.dataset.moonMode))
  }
  ui.horizonBtn.addEventListener('click', () => {
    state.horizon = !state.horizon
    ui.horizonBtn.classList.toggle('on', state.horizon)
    updateScenes()
  })
  // space orbit easing / earth view fixed
  function setMode(m) {
    state.mode = m
    for (const b of ui.modeBtns) b.classList.toggle('active', b.dataset.moonMode === m)
    spaceControls.enabled = (m === 'space')
    document.body.classList.toggle('moon-earth-mode', m === 'earth')
    if (m === 'space') { frameSpace(); sizePip() }
    updateScenes()
  }

  // ---------- resize ----------
  // تنگ اسکرین پر اوپر والا معلوماتی کارڈ منظر کے اوپری حصے کو ڈھانپتا ہے،
  // اس لیے کیمرے کا ہدف اوپر کر کے پورا مدار کارڈ کے نیچے لایا جاتا ہے۔
  const compactView = () => (innerWidth <= 1160 || innerWidth / innerHeight <= 1.5) && !document.body.classList.contains('fullscreen')

  // Sprite لیبل کا سائز کیمرے کی دوری کے مطابق بدلتا ہے تاکہ ہر زوم پر
  // متن تقریباً ایک ہی پکسل بلندی پر پڑھا جا سکے۔
  function updateLabelScales() {
    const hPx = renderer.domElement.clientHeight || container.clientHeight || 1
    const worldPerPx = 2 * Math.tan(THREE.MathUtils.degToRad(spaceCam.fov / 2)) / hPx
    for (const l of spaceLabels) {
      l.getWorldPosition(_labelPos)
      const d = _labelPos.distanceTo(spaceCam.position)
      const hWorld = l.userData.labelPx * worldPerPx * d
      l.scale.set(hWorld * l.userData.labelAspect, hWorld, 1)
    }
  }

  function frameSpace() {
    const aspect = Math.max(0.42, innerWidth / innerHeight)
    const fullscreen = document.body.classList.contains('fullscreen')
    // پورے منظر (سورج سے چاند تک) کی چوڑائی ≈ ۴۵ دنیائی اکائیاں۔
    // تنگ/عمودی اسکرین پر کیمرہ اسی حساب سے پیچھے جاتا ہے تاکہ مدار اور
    // دونوں سرے (سورج/چاند) کناروں سے نہ کٹیں۔
    const sceneFit = 21.5 / (Math.tan(THREE.MathUtils.degToRad(spaceCam.fov / 2)) * aspect)
    if (fullscreen) {
      const dist = Math.max(44, Math.min(150, sceneFit))
      spaceCam.position.set(-7, dist * 0.55, dist * 0.84)
      spaceControls.target.set(-3, -3, 0)
    } else if (compactView()) {
      // اوپر nav/inset اور نیچے timeline کے درمیان پورا منظر
      const dist = Math.max(56, Math.min(150, sceneFit))
      spaceCam.position.set(-7, dist * 0.55, dist * 0.84)
      spaceControls.target.set(-3, -3, 0)
    } else {
      spaceCam.position.set(-5, 30, 46)
      spaceControls.target.set(0, -2.5, 0)
    }
    spaceControls.update()
    spaceScene.updateMatrixWorld(true)
    updateLabelScales()
  }

  function frameEarth() {
    moonView.position.set(0, 0, 0)
    moonView.lookAt(earthCam.position)
    moonView.rotateY(-Math.PI / 2)
  }

  const resize = () => {
    const w = container.clientWidth, h = container.clientHeight
    renderer.setPixelRatio(mainDPR())
    renderer.setSize(w, h)
    spaceCam.aspect = w / h
    earthCam.aspect = w / h
    spaceCam.updateProjectionMatrix()
    earthCam.updateProjectionMatrix()
    frameSpace()
    frameEarth()
    sizePip()
  }
  // موبائل پر URL bar/rotations اور container کے بدلتے سائز — سب ایک ہی راستے سے
  let resizeRAF = 0
  const scheduleResize = () => {
    if (resizeRAF) return
    resizeRAF = requestAnimationFrame(() => { resizeRAF = 0; resize() })
  }
  addEventListener('resize', scheduleResize, { passive: true })
  addEventListener('orientationchange', () => setTimeout(resize, 120), { passive: true })
  if (window.visualViewport) visualViewport.addEventListener('resize', scheduleResize, { passive: true })
  const containerRO = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(scheduleResize) : null
  containerRO?.observe(container)

  // ---------- loop ----------
  let last = performance.now()
  function loop(now) {
    requestAnimationFrame(loop)
    const dt = Math.min((now - last) / 1000, 0.1)
    last = now
    if (!state.active) return

    if (state.playing) {
      state.day = (state.day + dt * state.speed) % SYNODIC
      updateScenes()
      renderUI()
    }

    if (state.mode === 'space') {
      spaceControls.update()
      spaceScene.updateMatrixWorld(true)
      updateLabelScales()
      renderer.render(spaceScene, spaceCam)
      if (pipEl.clientWidth > 0) pipRenderer.render(pipScene, pipCam)
    } else {
      renderer.render(earthScene, earthCam)
    }
  }
  requestAnimationFrame(loop)

  // initial
  setMode('space')
  setDay(0)
  ui.speedOut.textContent = `${urNum(state.speed, 1)}×`
  syncPlayBtn()

  return {
    setActive(v) {
      state.active = v
      if (v) { resize(); updateScenes(); renderUI() }
    },
    refit() { frameSpace(); frameEarth(); sizePip() },
    get day() { return state.day },
    getDebug: () => ({ ...state.debug, active: state.active, mode: state.mode }),
    setDay: (d, stop = true) => setDay(d, stop),
    // developer verification: inset کا منظر بغیر screenshot کے حاصل کریں
    capturePip() {
      if (pipEl.clientWidth < 2) return null
      pipRenderer.render(pipScene, pipCam)
      return pipRenderer.domElement.toDataURL('image/jpeg', 0.9)
    },
    // developer verification: قمری بندھن کا نشان زمین کی طرف ہے یا نہیں
    getTidalDebug() {
      spaceScene.updateMatrixWorld(true)
      const mp = moon.getWorldPosition(new THREE.Vector3())
      const dp = nearSideDot.getWorldPosition(new THREE.Vector3())
      const toEarth = mp.clone().negate().normalize()
      const toDot = dp.clone().sub(mp).normalize()
      return {
        moon: mp.toArray().map(n => +n.toFixed(3)),
        dot: dp.toArray().map(n => +n.toFixed(3)),
        dotFacingEarth: +toDot.dot(toEarth).toFixed(4),
        day: +state.day.toFixed(2),
      }
    },
    // developer verification: روشن/تاریک حصے کے پکسلز (صرف جانچ کے لیے)
    sampleMoon() {
      const space = state.mode === 'space'
      const scene = space ? spaceScene : earthScene
      const cam = space ? spaceCam : earthCam
      renderer.render(scene, cam)
      const gl = renderer.getContext()
      const W = renderer.domElement.width, H = renderer.domElement.height
      const body = space ? moon : moonView
      const worldR = space ? SPACE.moonR : 3.6
      const p = body.position.clone().project(cam)
      const cx = (p.x * 0.5 + 0.5) * W
      const cy = (p.y * 0.5 + 0.5) * H
      const dist = cam.position.distanceTo(body.position)
      const rPx = (worldR / dist) / Math.tan(cam.fov * Math.PI / 360) * H / 2
      const lum = (dx) => {
        const x = Math.max(0, Math.min(W - 1, Math.round(cx + dx * rPx)))
        const y = Math.max(0, Math.min(H - 1, Math.round(cy)))
        const px = new Uint8Array(4)
        gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px)
        return px[0] + px[1] + px[2]
      }
      return {
        mode: state.mode, day: +state.day.toFixed(2), radiusPx: Math.round(rPx),
        ndc: [+p.x.toFixed(2), +p.y.toFixed(2)],
        samples: [-0.9, -0.72, -0.4, 0, 0.4, 0.72, 0.9].map(k => ({ k, lum: lum(k) })),
      }
    },
    // زمین سے نظر آنے والے روشن حصے کا پکسل رقبہ (expected filament سے موازنہ)
    measureLit() {
      renderer.render(earthScene, earthCam)
      const gl = renderer.getContext()
      const W = renderer.domElement.width, H = renderer.domElement.height
      const p = moonView.position.clone().project(earthCam)
      const cx = (p.x * 0.5 + 0.5) * W, cy = (p.y * 0.5 + 0.5) * H
      const rPx = (3.6 / earthCam.position.distanceTo(moonView.position)) / Math.tan(earthCam.fov * Math.PI / 360) * H / 2
      const x0 = Math.max(0, Math.floor(cx - rPx)), y0 = Math.max(0, Math.floor(cy - rPx))
      const w = Math.min(W - x0, Math.ceil(2 * rPx)), h = Math.min(H - y0, Math.ceil(2 * rPx))
      const buf = new Uint8Array(w * h * 4)
      gl.readPixels(x0, y0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf)
      let lit = 0, disc = 0
      for (let yy = 0; yy < h; yy++) {
        for (let xx = 0; xx < w; xx++) {
          const dx = x0 + xx - cx, dy = y0 + yy - cy
          if (dx * dx + dy * dy <= rPx * rPx * 0.96) {
            disc++
            const i = (yy * w + xx) * 4
            if (buf[i] + buf[i + 1] + buf[i + 2] > 36) lit++
          }
        }
      }
      const expected = (1 - Math.cos((state.day / SYNODIC) * Math.PI * 2)) / 2 * 100
      return { day: +state.day.toFixed(2), measured: +(lit / Math.max(1, disc) * 100).toFixed(1), expected: +expected.toFixed(1) }
    },
  }
}

// ================= helpers =================
function addSky(scene, tex) {
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(1500, 48, 48),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false })
  )
  scene.add(sky)
}

function glowTex(hex) {
  const c = document.createElement('canvas'); c.width = c.height = 128
  const g = c.getContext('2d')
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  const col = new THREE.Color(hex)
  grad.addColorStop(0, `rgba(${col.r*255|0},${col.g*255|0},${col.b*255|0},1)`)
  grad.addColorStop(0.4, `rgba(${col.r*255|0},${col.g*255|0},${col.b*255|0},0.35)`)
  grad.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128)
  return new THREE.CanvasTexture(c)
}

function glowSprite(hex, scale, opacity = 0.6) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(hex), transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }))
  s.scale.setScalar(scale)
  return s
}

function glowSpriteLine() {
  const s = new THREE.Mesh(
    new THREE.PlaneGeometry(260, 2.2),
    new THREE.MeshBasicMaterial({ color: 0x1a2c4a, transparent: true, opacity: 0.6 })
  )
  s.position.set(0, -11.8, -69.6)
  return s
}

function makeLabel(text, pos, color, px = 36) {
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
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, depthTest: false }))
  const h0 = px * 0.075
  s.scale.set(h0 * c.width / H, h0, 1)
  s.position.copy(pos)
  s.renderOrder = 900
  s.userData.labelPx = px
  s.userData.labelAspect = c.width / H
  return s
}
