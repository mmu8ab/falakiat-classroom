// globe.js — realistic Earth + interactive layer system
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'

export const R = 10
export const R_CEL = 17
export const OBSERVER = { lat: 24.86, lon: 67.0 } // کراچی (default ناظر)

export function ll2v(lat, lon, r = R) {
  const φ = lat * Math.PI / 180, λ = lon * Math.PI / 180
  return new THREE.Vector3(
    r * Math.cos(φ) * Math.cos(λ),
    r * Math.sin(φ),
    -r * Math.cos(φ) * Math.sin(λ)
  )
}

// circle in plane with normal n, radius rr, around origin
export function circleInPlane(n, rr, segs = 128) {
  const nrm = n.clone().normalize()
  const helper = Math.abs(nrm.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)
  const u = new THREE.Vector3().crossVectors(nrm, helper).normalize()
  const v = new THREE.Vector3().crossVectors(nrm, u).normalize()
  const pts = []
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2
    pts.push(u.clone().multiplyScalar(Math.cos(a) * rr).add(v.clone().multiplyScalar(Math.sin(a) * rr)))
  }
  return pts
}

export function tubeFromPoints(pts, color, opacity, radius = 0.045) {
  const curve = new THREE.CatmullRomCurve3(pts, true)
  return new THREE.Mesh(
    new THREE.TubeGeometry(curve, 256, radius, 8, true),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity, fog: false })
  )
}

function arcOnSphere(a, b, r, lift = 0.008, segs = 64) {
  const pts = []
  const angle = a.angleTo(b)
  for (let i = 0; i <= segs; i++) {
    const t = (i / segs) * angle
    const q = a.clone().normalize().multiplyScalar(Math.cos(t)).add(
      b.clone().normalize().multiplyScalar(Math.sin(t))
    )
    if (t === 0) q.copy(a).normalize()
    else if (t === angle) q.copy(b).normalize()
    pts.push(q.normalize().multiplyScalar(r * (1 + lift)))
  }
  return pts
}

function lineFromPoints(pts, color, opacity) {
  return new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(pts),
    new THREE.LineBasicMaterial({ color, transparent: true, opacity, fog: false })
  )
}

// glow sprite + label sprite
function glowTex(hex) {
  const c = document.createElement('canvas'); c.width = c.height = 128
  const g = c.getContext('2d')
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  const col = new THREE.Color(hex)
  grad.addColorStop(0, `rgba(${col.r*255|0},${col.g*255|0},${col.b*255|0},1)`)
  grad.addColorStop(0.35, `rgba(${col.r*255|0},${col.g*255|0},${col.b*255|0},0.4)`)
  grad.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128)
  return new THREE.CanvasTexture(c)
}

function marker(pos, color, size = 0.22, glowScale = 1.4) {
  const g = new THREE.Group()
  g.add(new THREE.Mesh(new THREE.SphereGeometry(size, 20, 20), new THREE.MeshBasicMaterial({ color, fog: false })))
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(color), transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending }))
  s.scale.setScalar(glowScale)
  g.add(s)
  g.position.copy(pos)
  return g
}

function label3d(text, opts = {}) {
  const { color = 'rgba(240,244,255,0.95)', size = 800, font = 54, y = 0 } = opts
  const c = document.createElement('canvas'); c.width = size; c.height = 130
  const g = c.getContext('2d')
  g.font = `500 ${font}px 'Noto Nastaliq Urdu', serif`
  g.textAlign = 'center'; g.textBaseline = 'middle'
  g.shadowColor = 'rgba(0,0,0,0.95)'; g.shadowBlur = 14
  g.fillStyle = color
  g.fillText(text, size / 2, 65)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false }))
  s.scale.set(size / 90, 130 / 90, 1)
  s.position.y = y
  return s
}

const C = {
  equator: 0x4ade80, lat: 0x5eb0ff, lon: 0x8f7bff, axis: 0xffd98a,
  poles: 0xff7ea8, meridian: 0x40e0d0, greenwich: 0xffd166,
  horizon: 0xff9f6a, zenith: 0xffb4d9, cel: 0x7db4ff, ecliptic: 0xffb35c,
  star: 0xfff2a8, ra: 0xc4a6ff, hour: 0x6ee7b7,
}

// ================= LAYER DEFINITIONS =================
// each: { id, name (Urdu), mode, cam: {pos, target}, build() -> {group, hitMeshes:[{mesh,name}] } }
export const LAYERS = [
  {
    id: 'equator', name: 'خط استوا', mode: 'spherical',
    cam: { pos: [0, 4, 30], target: [0, 0, 0] },
    build() {
      const grp = new THREE.Group()
      const ring = tubeFromPoints(circleInPlane(new THREE.Vector3(0, 1, 0), R * 1.005), C.equator, 0.95, 0.06)
      ring.userData.name = 'خط استوا'
      grp.add(ring)
      const lbl = label3d('خط استوا', { color: 'rgba(74,222,128,0.95)', size: 620, y: 0.9 })
      lbl.position.set(R + 2.5, 0.2, 0)
      grp.add(lbl)
      return { group: grp, hitMeshes: [{ mesh: ring, name: 'خط استوا (Equator)' }] }
    },
  },
  {
    id: 'latitude', name: 'خطوطِ عرض', mode: 'spherical',
    cam: { pos: [10, 16, 26], target: [0, 0, 0] },
    build() {
      const grp = new THREE.Group(), hits = []
      for (const lat of [30, 60, -30, -60, 23.5, -23.5]) {
        const rlat = R * Math.cos(lat * Math.PI / 180) * 1.004
        const y = R * Math.sin(lat * Math.PI / 180) * 1.004
        const ring = tubeFromPoints(circleInPlane(new THREE.Vector3(0, 1, 0), rlat), C.lat, 0.5, 0.03)
        const grp2 = new THREE.Group(); grp2.add(ring); grp2.position.y = y
        ring.userData.name = lat === 23.5 ? 'خط سرطان' : lat === -23.5 ? 'خط جدی' : `خط عرض ${Math.abs(lat)}° ${lat > 0 ? 'شمالی' : 'جنوبی'}`
        grp.add(grp2)
        hits.push({ mesh: ring, name: ring.userData.name })
      }
      const lbl = label3d('خطوطِ عرضِ بلد', { color: 'rgba(94,176,255,0.95)', size: 700, y: 0.8 })
      lbl.position.set(0, R * Math.sin(30 * Math.PI / 180), -R * Math.cos(30 * Math.PI / 180) - 2.2)
      grp.add(lbl)
      return { group: grp, hitMeshes: hits }
    },
  },
  {
    id: 'longitude', name: 'خطوطِ طول', mode: 'spherical',
    cam: { pos: [0, 12, 28], target: [0, 0, 0] },
    build() {
      const grp = new THREE.Group(), hits = []
      for (let lon = 0; lon < 180; lon += 22.5) {
        const v = ll2v(0, lon, 1)
        const ring = tubeFromPoints(circleInPlane(new THREE.Vector3(0, 1, 0).cross(v).normalize(), R * 1.004), C.lon, 0.45, 0.028)
        ring.userData.name = `خط طول ${Math.abs(lon)}° ${lon === 0 ? '' : lon < 90 ? 'مشرقی' : ''}`
        grp.add(ring)
        hits.push({ mesh: ring, name: 'خطوطِ طولِ بلد (Longitude)' })
      }
      const lbl = label3d('خطوطِ طولِ بلد', { color: 'rgba(143,123,255,0.95)', size: 700, y: 0.8 })
      lbl.position.set(-R - 2.2, R * 0.4, 0)
      grp.add(lbl)
      return { group: grp, hitMeshes: hits }
    },
  },
  {
    id: 'poles', name: 'قطبین', mode: 'spherical',
    cam: { pos: [0, 26, 10], target: [0, 0, 0] },
    build() {
      const grp = new THREE.Group(), hits = []
      const n = marker(ll2v(90, 0, R * 1.05), C.poles, 0.28, 2)
      const s = marker(ll2v(-90, 0, R * 1.05), C.poles, 0.28, 2)
      n.userData.name = 'قطبِ شمالی (North Pole)'
      s.userData.name = 'قطبِ جنوبی (South Pole)'
      const lblN = label3d('قطبِ شمالی', { color: 'rgba(255,126,168,0.95)', size: 620, y: 1.6 })
      const lblS = label3d('قطبِ جنوبی', { color: 'rgba(255,126,168,0.95)', size: 620, y: -1.6 })
      lblN.position.set(0, R * 1.05, 0); lblS.position.set(0, -R * 1.05, 0)
      grp.add(n, s, lblN, lblS)
      hits.push({ mesh: n.children[0], name: 'قطبِ شمالی' }, { mesh: s.children[0], name: 'قطبِ جنوبی' })
      return { group: grp, hitMeshes: hits }
    },
  },
  {
    id: 'axis', name: 'محورِ زمین', mode: 'spherical',
    cam: { pos: [14, 14, 24], target: [0, 0, 0] },
    build() {
      const grp = new THREE.Group()
      const axis = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.05, R * 2.7, 12),
        new THREE.MeshBasicMaterial({ color: C.axis, transparent: true, opacity: 0.9, fog: false })
      )
      axis.userData.name = 'محورِ زمین (23.5° جھکاؤ)'
      const tilt = new THREE.Group()
      tilt.add(axis)
      tilt.rotation.z = -23.5 * Math.PI / 180
      grp.add(tilt)
      const lbl = label3d('محورِ زمین', { color: 'rgba(255,217,138,0.95)', size: 640, y: 1.2 })
      lbl.position.set(0, R * 1.42, 0)
      tilt.add(lbl)
      return { group: grp, hitMeshes: [{ mesh: axis, name: 'محورِ زمین (Axis)' }] }
    },
  },
  {
    id: 'meridian', name: 'نصف النہار', mode: 'spherical',
    cam: { pos: [8, 6, 28], target: [0, 0, 0] },
    build() {
      const grp = new THREE.Group()
      const v = ll2v(0, OBSERVER.lon, 1)
      const nrm = new THREE.Vector3(0, 1, 0).cross(v).normalize()
      const ring = tubeFromPoints(circleInPlane(nrm, R * 1.006), C.meridian, 0.95, 0.055)
      ring.userData.name = 'نصف النہارِ کراچی'
      grp.add(ring)
      const lbl = label3d('نصف النہار', { color: 'rgba(64,224,208,0.95)', size: 640, y: 0.9 })
      lbl.position.copy(ll2v(35, OBSERVER.lon, R * 1.18))
      grp.add(lbl)
      return { group: grp, hitMeshes: [{ mesh: ring, name: 'نصف النہار (Meridian)' }] }
    },
  },
  {
    id: 'greenwich', name: 'گرین وچ', mode: 'spherical',
    cam: { pos: [22, 8, 12], target: [0, 0, 0] },
    build() {
      const grp = new THREE.Group()
      const v = ll2v(0, 0, 1)
      const nrm = new THREE.Vector3(0, 1, 0).cross(v).normalize()
      const ring = tubeFromPoints(circleInPlane(nrm, R * 1.006), C.greenwich, 0.95, 0.055)
      ring.userData.name = 'خطِ بنیادی گرین وچ (0°)'
      grp.add(ring)
      const lbl = label3d('گرین وچ 0°', { color: 'rgba(255,209,102,0.95)', size: 640, y: 0.9 })
      lbl.position.copy(ll2v(38, 0, R * 1.18))
      grp.add(lbl)
      return { group: grp, hitMeshes: [{ mesh: ring, name: 'گرین وچ (Prime Meridian)' }] }
    },
  },
  {
    id: 'horizon', name: 'افق و سمت الرأس', mode: 'spherical',
    cam: { pos: [0, 18, 26], target: [0, 0, 0] },
    build() {
      const grp = new THREE.Group(), hits = []
      const z = ll2v(OBSERVER.lat, OBSERVER.lon, 1)
      const hRing = tubeFromPoints(circleInPlane(z, R * 1.004), C.horizon, 0.9, 0.05)
      hRing.userData.name = 'افقِ حقیقی'
      grp.add(hRing)
      const zen = marker(z.clone().multiplyScalar(R * 1.08), C.zenith, 0.26, 2)
      const nadir = marker(z.clone().multiplyScalar(-R * 1.08), C.zenith, 0.26, 2)
      zen.userData.name = 'سمت الرأس (Zenith)'
      nadir.userData.name = 'تحت القدم (Nadir)'
      const lblZ = label3d('سمت الرأس', { color: 'rgba(255,180,217,0.95)', size: 600, y: 1.4 })
      const lblH = label3d('افق', { color: 'rgba(255,159,106,0.95)', size: 600, y: 0.9 })
      lblZ.position.copy(z.clone().multiplyScalar(R * 1.08))
      lblH.position.copy(z.clone().cross(new THREE.Vector3(0, 1, 0)).normalize().multiplyScalar(R * 1.12))
      grp.add(zen, nadir, lblZ, lblH)
      hits.push({ mesh: hRing, name: 'افق (Horizon)' }, { mesh: zen.children[0], name: 'سمت الرأس (Zenith)' }, { mesh: nadir.children[0], name: 'تحت القدم (Nadir)' })
      return { group: grp, hitMeshes: hits }
    },
  },
  // ============ استوائی نظام ============
  {
    id: 'celesSphere', name: 'فلکی کرہ', mode: 'equatorial',
    cam: { pos: [0, 8, 42], target: [0, 0, 0] },
    build() {
      const grp = new THREE.Group()
      const sphere = new THREE.Mesh(
        new THREE.SphereGeometry(R_CEL, 64, 64),
        new THREE.MeshBasicMaterial({ color: 0x3a4f7a, transparent: true, opacity: 0.08, side: THREE.BackSide, fog: false, depthWrite: false })
      )
      sphere.userData.name = 'فلکی کرہ (Celestial Sphere)'
      grp.add(sphere)
      const lbl = label3d('فلکی کرہ', { color: 'rgba(125,180,255,0.9)', size: 640, y: 1 })
      lbl.position.set(0, R_CEL * 0.72, R_CEL * 0.72)
      grp.add(lbl)
      return { group: grp, hitMeshes: [{ mesh: sphere, name: 'فلکی کرہ (Celestial Sphere)' }] }
    },
  },
  {
    id: 'celesEquator', name: 'فلکی خط استوا', mode: 'equatorial',
    cam: { pos: [0, 6, 40], target: [0, 0, 0] },
    build() {
      const grp = new THREE.Group()
      const ring = tubeFromPoints(circleInPlane(new THREE.Vector3(0, 1, 0), R_CEL * 1.002), C.cel, 0.85, 0.06)
      ring.userData.name = 'دائرہ معدل النہار (Celestial Equator)'
      grp.add(ring)
      const lbl = label3d('فلکی خط استوا', { color: 'rgba(125,180,255,0.95)', size: 680, y: 0.9 })
      lbl.position.set(R_CEL + 2.6, 0.3, 0)
      grp.add(lbl)
      return { group: grp, hitMeshes: [{ mesh: ring, name: 'دائرہ معدل النہار (Celestial Equator)' }] }
    },
  },
  {
    id: 'declination', name: 'میل', mode: 'equatorial',
    cam: { pos: [16, 6, 34], target: [0, 0, 0] },
    build() {
      const grp = new THREE.Group(), hits = []
      const STAR = { lat: -16.7, lon: 101.3 } // شعرا الیمان (Sirius) — δ, RA
      const starPos = ll2v(STAR.lat, STAR.lon, R_CEL)
      const star = marker(starPos, C.star, 0.3, 2.4)
      star.userData.name = 'نمونہ ستارہ (شعرا الیمان)'
      const arc = lineFromPoints(arcOnSphere(ll2v(STAR.lat, STAR.lon, 1).setY(0).normalize(), ll2v(STAR.lat, STAR.lon, 1).normalize(), R_CEL, 0.005), C.ra, 0.95)
      arc.userData.name = 'میل (Declination) −16.7°'
      const lbl = label3d('میل −16.7°', { color: 'rgba(196,166,255,0.95)', size: 640, y: 1.1 })
      lbl.position.copy(starPos.clone().normalize().multiplyScalar(R_CEL * 1.1))
      grp.add(star, arc, lbl)
      hits.push({ mesh: star.children[0], name: 'میل (Declination)' })
      return { group: grp, hitMeshes: hits }
    },
  },
  {
    id: 'ra', name: 'مطلع مستقیم', mode: 'equatorial',
    cam: { pos: [10, 12, 38], target: [0, 0, 0] },
    build() {
      const grp = new THREE.Group(), hits = []
      const vernalPos = ll2v(0, 0, R_CEL * 1.01)
      const vp = marker(vernalPos, C.ra, 0.26, 2)
      vp.userData.name = 'مطلع مستقیم (First Point of Aries)'
      // RA arc from vernal point eastward to sample star λ=101.3°
      const segs = 40, pts = []
      for (let i = 0; i <= segs; i++) {
        pts.push(ll2v(0, (i / segs) * 101.3, R_CEL * 1.012))
      }
      const arc = lineFromPoints(pts, C.ra, 0.95)
      arc.userData.name = 'مطلع استوائی (Right Ascension)'
      const lbl = label3d('مطلع مستقیم → مطلع استوائی', { color: 'rgba(196,166,255,0.95)', size: 900, y: 1 })
      lbl.position.copy(ll2v(0, 50, R_CEL * 1.16))
      grp.add(vp, arc, lbl)
      hits.push({ mesh: vp.children[0], name: 'مطلع مستقیم (First Point of Aries)' })
      return { group: grp, hitMeshes: hits }
    },
  },
  {
    id: 'hourAngle', name: 'ساعتِ زاویہ', mode: 'equatorial',
    cam: { pos: [0, 10, 38], target: [0, 0, 0] },
    build() {
      const grp = new THREE.Group(), hits = []
      // observer's celestial meridian (λ = lon of observer) and star hour circle (λ = 101.3)
      const mk = (lon, color, opacity) => {
        const v = ll2v(0, lon, 1)
        const nrm = new THREE.Vector3(0, 1, 0).cross(v).normalize()
        return tubeFromPoints(circleInPlane(nrm, R_CEL * 1.004), color, opacity, 0.045)
      }
      const obsRing = mk(OBSERVER.lon, C.hour, 0.9)
      obsRing.userData.name = 'نصف النہارِ فلکی (ناظر)'
      const starRing = mk(101.3, C.star, 0.75)
      starRing.userData.name = 'ساعتِ دائرہ (ستارے کا)'
      // hour angle arc on celestial equator between them (measured westward from meridian to star)
      const pts = []
      const span = 360 - 101.3 + OBSERVER.lon // westward from observer meridian to star hour circle
      const N = 50
      for (let i = 0; i <= N; i++) pts.push(ll2v(0, OBSERVER.lon + (i / N) * span, R_CEL * 1.008))
      const ha = lineFromPoints(pts, 0xff7eb6, 0.95)
      ha.userData.name = 'ساعتِ زاویہ (Hour Angle)'
      const lbl = label3d('ساعتِ زاویہ', { color: 'rgba(255,126,182,0.95)', size: 640, y: 0.9 })
      lbl.position.copy(ll2v(0, OBSERVER.lon + span / 2, R_CEL * 1.15))
      grp.add(obsRing, starRing, ha, lbl)
      hits.push({ mesh: obsRing, name: 'ساعتِ زاویہ (Hour Angle)' })
      return { group: grp, hitMeshes: hits }
    },
  },
  {
    id: 'celesPoles', name: 'فلکی قطبین', mode: 'equatorial',
    cam: { pos: [0, 24, 26], target: [0, 0, 0] },
    build() {
      const grp = new THREE.Group(), hits = []
      const n = marker(new THREE.Vector3(0, R_CEL * 1.06, 0), C.poles, 0.3, 2.2)
      const s = marker(new THREE.Vector3(0, -R_CEL * 1.06, 0), C.poles, 0.3, 2.2)
      n.userData.name = 'فلکی قطبِ شمالی'
      s.userData.name = 'فلکی قطبِ جنوبی'
      const lblN = label3d('فلکی قطبِ شمالی', { color: 'rgba(255,126,168,0.95)', size: 660, y: 1.5 })
      const lblS = label3d('فلکی قطبِ جنوبی', { color: 'rgba(255,126,168,0.95)', size: 660, y: -1.5 })
      lblN.position.set(0, R_CEL * 1.06, 0); lblS.position.set(0, -R_CEL * 1.06, 0)
      grp.add(n, s, lblN, lblS)
      hits.push({ mesh: n.children[0], name: 'فلکی قطبِ شمالی (NCP)' }, { mesh: s.children[0], name: 'فلکی قطبِ جنوبی (SCP)' })
      return { group: grp, hitMeshes: hits }
    },
  },
  {
    id: 'celesMeridian', name: 'دائرہ نصف النہار فلکی', mode: 'equatorial',
    cam: { pos: [6, 8, 40], target: [0, 0, 0] },
    build() {
      const grp = new THREE.Group()
      const v = ll2v(0, OBSERVER.lon, 1)
      const nrm = new THREE.Vector3(0, 1, 0).cross(v).normalize()
      const ring = tubeFromPoints(circleInPlane(nrm, R_CEL * 1.005), C.meridian, 0.9, 0.05)
      ring.userData.name = 'دائرہ نصف النہار فلکی'
      const lbl = label3d('نصف النہار فلکی', { color: 'rgba(64,224,208,0.95)', size: 660, y: 1 })
      lbl.position.copy(ll2v(30, OBSERVER.lon, R_CEL * 1.12))
      grp.add(ring, lbl)
      return { group: grp, hitMeshes: [{ mesh: ring, name: 'دائرہ نصف النہار فلکی (Celestial Meridian)' }] }
    },
  },
  {
    id: 'vernal', name: 'اعتدال و دائرۃ البروج', mode: 'equatorial',
    cam: { pos: [-14, 10, 36], target: [0, 0, 0] },
    build() {
      const grp = new THREE.Group(), hits = []
      // ecliptic: circle tilted 23.44° relative to celestial equator; param via rotation
      const pts = []
      for (let i = 0; i <= 128; i++) {
        const λ = (i / 128) * Math.PI * 2
        pts.push(new THREE.Vector3(
          Math.cos(λ) * R_CEL * 1.008,
          Math.sin(λ) * Math.sin(23.44 * Math.PI / 180) * R_CEL * 1.008,
          -Math.sin(λ) * Math.cos(23.44 * Math.PI / 180) * R_CEL * 1.008
        ))
      }
      const ecl = lineFromPoints(pts, C.ecliptic, 0.85)
      ecl.userData.name = 'دائرۃ البروج (Ecliptic)'
      grp.add(ecl)
      const points = [
        { λ: 0, name: 'اعتدال ربیعی / مطلع مستقیم (21 مارچ)' },
        { λ: 180, name: 'اعتدال خریفی (23 ستمبر)' },
        { λ: 90, name: 'انقلابِ صیفی (21 جون)' },
        { λ: 270, name: 'انقلابِ شتوی (22 دسمبر)' },
      ]
      for (const p of points) {
        const m = marker(ll2v(p.λ * Math.sin(23.44 * Math.PI / 180) * 0, 0, 1).set(0, 0, 0), 0xffffff, 0.001, 0.001) // placeholder removed
        const mk = marker(new THREE.Vector3(
          Math.cos(p.λ * Math.PI / 180) * R_CEL * 1.012,
          Math.sin(p.λ * Math.PI / 180) * Math.sin(23.44 * Math.PI / 180) * R_CEL * 1.012,
          -Math.sin(p.λ * Math.PI / 180) * Math.cos(23.44 * Math.PI / 180) * R_CEL * 1.012
        ), C.ecliptic, 0.24, 1.8)
        mk.userData.name = p.name
        grp.add(mk)
        hits.push({ mesh: mk.children[0], name: p.name })
      }
      const lbl = label3d('دائرۃ البروج', { color: 'rgba(255,179,92,0.95)', size: 680, y: 1 })
      lbl.position.copy(new THREE.Vector3(0, Math.sin(113.44 * Math.PI / 180) * R_CEL, -Math.cos(113.44 * Math.PI / 180) * R_CEL).multiplyScalar(1.08))
      grp.add(lbl)
      return { group: grp, hitMeshes: hits }
    },
  },
]

// ================= WORLD =================
export function createWorld(container) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  renderer.setSize(container.clientWidth, container.clientHeight)
  renderer.outputColorSpace = THREE.SRGBColorSpace
  container.appendChild(renderer.domElement)

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x05070f)

  const camera = new THREE.PerspectiveCamera(45, container.clientWidth / container.clientHeight, 0.1, 5000)
  camera.position.set(0, 6, 34)

  const controls = new OrbitControls(camera, renderer.domElement)
  controls.enableDamping = true
  controls.dampingFactor = 0.05
  controls.rotateSpeed = 0.55
  controls.minDistance = 14
  controls.maxDistance = 120
  controls.enablePan = false
  controls.autoRotate = false

  // lights
  scene.add(new THREE.AmbientLight(0xffffff, 0.28))
  const sunLight = new THREE.DirectionalLight(0xfff4e0, 2.6)
  sunLight.position.set(-40, 14, 26)
  scene.add(sunLight)
  const rim = new THREE.DirectionalLight(0x3a5bff, 0.5)
  rim.position.set(40, -10, -30)
  scene.add(rim)

  // skybox
  const sky = new THREE.TextureLoader().load('textures/night-sky.png')
  sky.colorSpace = THREE.SRGBColorSpace
  const skybox = new THREE.Mesh(
    new THREE.SphereGeometry(2000, 48, 48),
    new THREE.MeshBasicMaterial({ map: sky, side: THREE.BackSide, fog: false })
  )
  scene.add(skybox)

  // ---- realistic earth ----
  const loader = new THREE.TextureLoader()
  const map = loader.load('textures/earth-blue-marble.jpg'); map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 8
  const bump = loader.load('textures/earth-topology.png')
  const clouds = loader.load('textures/clouds.png'); clouds.colorSpace = THREE.SRGBColorSpace

  const earthGroup = new THREE.Group()
  const earth = new THREE.Mesh(
    new THREE.SphereGeometry(R, 128, 128),
    new THREE.MeshStandardMaterial({ map, bumpMap: bump, bumpScale: R * 0.012, roughness: 0.78, metalness: 0.05 })
  )
  earthGroup.add(earth)

  const cloudMesh = new THREE.Mesh(
    new THREE.SphereGeometry(R * 1.012, 96, 96),
    new THREE.MeshStandardMaterial({ map: clouds, transparent: true, opacity: 0.32, depthWrite: false, roughness: 1 })
  )
  earthGroup.add(cloudMesh)

  // atmosphere
  const atmo = new THREE.Mesh(
    new THREE.SphereGeometry(R * 1.045, 96, 96),
    new THREE.ShaderMaterial({
      transparent: true, blending: THREE.AdditiveBlending, side: THREE.BackSide, depthWrite: false,
      uniforms: { uColor: { value: new THREE.Color(0x4a9eff) }, uPower: { value: 3.4 }, uIntensity: { value: 1.1 } },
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
  earthGroup.add(atmo)

  // tilt
  const tiltGroup = new THREE.Group()
  tiltGroup.add(earthGroup)
  tiltGroup.rotation.z = -23.5 * Math.PI / 180
  scene.add(tiltGroup)

  // layers root
  const layerRoot = new THREE.Group()
  scene.add(layerRoot)

  const state = { spin: true, spinSpeed: 0.05 }

  return {
    renderer, scene, camera, controls, earth, cloudMesh, atmo, tiltGroup, layerRoot, state,
    resize() {
      camera.aspect = container.clientWidth / container.clientHeight
      camera.updateProjectionMatrix()
      renderer.setSize(container.clientWidth, container.clientHeight)
    },
    update(dt) {
      if (state.spin) tiltGroup.rotation.y += dt * state.spinSpeed
      cloudMesh.rotation.y += dt * state.spinSpeed * 0.18
    },
  }
}
