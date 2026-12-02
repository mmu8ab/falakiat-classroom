// tools.js — geometry toolkit + 3D annotations
import * as THREE from 'three'
import { R, ll2v, circleInPlane } from './globe.js'

const URDU_DEG = d => `${d.toFixed(1)}°`

// ================= GEOMETRY TOOLS =================
export class GeoTools {
  constructor(world) {
    this.world = world
    this.group = new THREE.Group()
    world.scene.add(this.group)
    this.labels = []      // {mesh-ish object with position} -> rendered by annotations as html
    this.active = null    // angle|distance|greatcircle|bearing|compass|null
    this.points = []      // clicked surface points
    this.temp = []
    this.onResult = null  // callback(text)
  }

  setActive(tool) {
    this.active = tool
    this.points = []
    this._clearTemp()
  }

  _clearTemp() {
    this.temp.forEach(m => this.group.remove(m))
    this.temp = []
  }

  clearAll() {
    this._clearTemp()
    this.points = []
    this.labels = []
  }

  // click point in 3D on globe surface → world-space position
  hitGlobe(ndc) {
    const ray = new THREE.Raycaster()
    ray.setFromCamera(ndc, this.world.camera)
    const hit = ray.intersectObject(this.world.earth, false)
    if (!hit.length) return null
    // convert to layer space (layers are in scene root; earth is tilted) — use world position
    const p = hit[0].point.clone()
    return this.world.scene.worldToLocal(p.clone())
  }

  click(ndc) {
    if (!this.active) return false
    const p = this.hitGlobe(ndc)
    if (!p) return false
    this.points.push(p)

    const dot = (color) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 16), new THREE.MeshBasicMaterial({ color, fog: false }))
      m.position.copy(p)
      this.temp.push(m); this.group.add(m)
      return m
    }

    if (this.active === 'angle' && this.points.length === 1) { dot(0xffd166); return true }
    if (this.active === 'angle' && this.points.length === 2) { dot(0xffd166); return true }
    if (this.active === 'angle' && this.points.length === 3) {
      dot(0xff7ea8)
      this._measureAngle(this.points[0], this.points[1], this.points[2])
      this.points = []
      return true
    }
    if ((this.active === 'distance' || this.active === 'bearing' || this.active === 'greatcircle') && this.points.length === 1) {
      dot(0x6ee7b7); return true
    }
    if (this.points.length === 2) {
      dot(0xff7ea8)
      if (this.active === 'distance') this._measureDistance(this.points[0], this.points[1])
      if (this.active === 'bearing') this._measureBearing(this.points[0], this.points[1])
      if (this.active === 'greatcircle') this._drawGreatCircle(this.points[0], this.points[1])
      this.points = []
      return true
    }
    return true
  }

  _greatCircleSegment(a, b, r, lift = 0.01, segs = 72) {
    const pts = []
    const angle = a.angleTo(b)
    for (let i = 0; i <= segs; i++) {
      const t = (i / segs) * angle
      const q = a.clone().normalize().multiplyScalar(Math.cos(t))
        .add(b.clone().normalize().multiplyScalar(Math.sin(t))).normalize()
      pts.push(q.multiplyScalar(r * (1 + lift)))
    }
    return pts
  }

  _line(pts, color, dashed = false) {
    const geo = new THREE.BufferGeometry().setFromPoints(pts)
    const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 1, fog: false })
    return new THREE.Line(geo, mat)
  }

  _addLabel(pos, text, color = '#ffd166') {
    this.labels.push({ pos: pos.clone(), text, color })
    if (this.onResult) this.onResult()
  }

  _measureAngle(A, B, C) {
    const n1 = new THREE.Vector3().crossVectors(B, A).normalize()
    const n2 = new THREE.Vector3().crossVectors(B, C).normalize()
    let ang = THREE.MathUtils.radToDeg(n1.angleTo(n2))
    // draw arcs B→A and B→C
    this.temp.push(this._line(this._greatCircleSegment(B, A, R, 0.012), 0xffd166))
    this.temp.push(this._line(this._greatCircleSegment(B, C, R, 0.012), 0xffd166))
    // small arc at vertex B on tangent plane
    const tA = A.clone().sub(B.clone().multiplyScalar(A.dot(B) / B.lengthSq())).normalize().multiplyScalar(1.4)
    const tC = C.clone().sub(B.clone().multiplyScalar(C.dot(B) / B.lengthSq())).normalize().multiplyScalar(1.4)
    const arcPts = []
    const N = 20
    for (let i = 0; i <= N; i++) {
      const q = tA.clone().lerp(tC, i / N).normalize().multiplyScalar(1.4)
      arcPts.push(B.clone().add(q))
    }
    this.temp.push(this._line(arcPts, 0xff9f6a))
    this._addLabel(B.clone().normalize().multiplyScalar(R * 1.14), `زاویہ: ${URDU_DEG(ang)}`, '#ffd166')
    if (this.onResult) this.onResult(`زاویہ (B پر): ${URDU_DEG(ang)}`)
  }

  _measureDistance(P1, P2) {
    const ang = P1.angleTo(P2) // radians on unit-ish sphere
    const rad = ang * (R / R) * 1 // angle * Earth radius
    const km = THREE.MathUtils.radToDeg(ang) * Math.PI / 180 * 6371
    this.temp.push(this._line(this._greatCircleSegment(P1, P2, R, 0.012), 0x6ee7b7))
    const mid = this._greatCircleSegment(P1, P2, R, 0.012)[Math.floor(72 / 2)]
    this._addLabel(mid, `فاصلہ: ${Math.round(km).toLocaleString('ur-PK')} کلومیٹر`, '#6ee7b7')
    if (this.onResult) this.onResult(`دائرہ عظیم فاصلہ: ${Math.round(km).toLocaleString('ur-PK')} کلومیٹر`)
  }

  _measureBearing(P1, P2) {
    // convert to lat/lon (inverse of ll2v), compute initial bearing P1→P2
    const toLL = v => {
      const r = v.length()
      const lat = THREE.MathUtils.radToDeg(Math.asin(v.y / r))
      const lon = THREE.MathUtils.radToDeg(Math.atan2(-v.z, v.x))
      return { lat, lon }
    }
    const A = toLL(P1), B = toLL(P2)
    const φ1 = A.lat * Math.PI / 180, φ2 = B.lat * Math.PI / 180
    const Δλ = (B.lon - A.lon) * Math.PI / 180
    const y = Math.sin(Δλ) * Math.cos(φ2)
    const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ)
    const brg = (THREE.MathUtils.radToDeg(Math.atan2(y, x)) + 360) % 360
    // arrow: short segment from P1 along initial bearing direction
    const east = new THREE.Vector3(0, 1, 0).cross(P1).normalize()
    const north = P1.clone().cross(east).normalize()
    const dir = north.clone().multiplyScalar(Math.cos(brg * Math.PI / 180)).add(east.clone().multiplyScalar(Math.sin(brg * Math.PI / 180))).normalize()
    const seg = [P1.clone().normalize().multiplyScalar(R * 1.01), P1.clone().normalize().multiplyScalar(R * 1.01).add(dir.multiplyScalar(2.2))]
    this.temp.push(this._line(seg, 0xff9f6a))
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.7, 12), new THREE.MeshBasicMaterial({ color: 0xff9f6a, fog: false }))
    cone.position.copy(seg[1])
    cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize())
    this.temp.push(cone)
    this._addLabel(P1.clone().normalize().multiplyScalar(R * 1.16), `سمت: ${URDU_DEG(brg)} (شمال سے)`, '#ff9f6a')
    if (this.onResult) this.onResult(`ابتدائی سمت (bearing): ${URDU_DEG(brg)} — شمال سے مشرق کی طرف`)
  }

  _drawGreatCircle(P1, P2) {
    const n = new THREE.Vector3().crossVectors(P1, P2).normalize()
    const pts = circleInPlane(n, R * 1.01, 180)
    const curve = new THREE.CatmullRomCurve3(pts, true)
    const tube = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 220, 0.035, 8, true),
      new THREE.MeshBasicMaterial({ color: 0x8f7bff, transparent: true, opacity: 0.95, fog: false })
    )
    this.temp.push(tube); this.group.add(tube)
    if (this.onResult) this.onResult('دائرہ عظیم کھینچ دیا گیا — یہ دو نقاط سے گزرنے والا سب سے بڑا دائرہ ہے')
  }
}

// ================= ANNOTATIONS (3D anchored labels) =================
export class Annotations {
  constructor(container, world, camera) {
    this.container = container
    this.world = world
    this.camera = camera
    this.el = document.createElement('div')
    this.el.id = 'annotations'
    this.el.style.cssText = `position:absolute;inset:0;pointer-events:none;z-index:9;overflow:hidden;`
    container.appendChild(this.el)
    this.items = []       // {pos:Vector3, text, dx, dy, el}
    this._load()
  }

  add(pos) {
    const el = document.createElement('div')
    el.className = 'ann-label'
    el.innerHTML = `
      <span class="ann-text" contenteditable="true" spellcheck="false">نئی نشاندہی</span>
      <button class="ann-del" title="حذف">✕</button>`
    this.el.appendChild(el)
    const item = { pos: pos.clone(), text: 'نئی نشاندہی', dx: 0, dy: 0, el }
    this.items.push(item)
    // text edit
    const txt = el.querySelector('.ann-text')
    txt.addEventListener('input', () => { item.text = txt.textContent })
    txt.addEventListener('blur', () => this._save())
    txt.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); txt.blur() } })
    // drag
    el.addEventListener('pointerdown', e => {
      if (e.target.classList.contains('ann-del') || e.target.isContentEditable) return
      const sx = e.clientX - item.dx, sy = e.clientY - item.dy
      const move = ev => { item.dx = ev.clientX - sx; item.dy = ev.clientY - sy }
      const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); this._save() }
      addEventListener('pointermove', move)
      addEventListener('pointerup', up)
    })
    el.querySelector('.ann-del').addEventListener('click', () => {
      item.el.remove()
      this.items = this.items.filter(i => i !== item)
      this._save()
    })
    el.addEventListener('pointerdown', e => e.stopPropagation())
    this._save()
    return item
  }

  update() {
    const rect = this.container.getBoundingClientRect()
    const camDir = this.camera.position.clone().normalize()
    for (const it of this.items) {
      const p = it.pos.clone()
      // hide when on far side of globe
      const facing = p.clone().normalize().dot(camDir)
      if (facing < 0.05) { it.el.style.opacity = '0'; continue }
      it.el.style.opacity = '1'
      const v = p.clone().project(this.camera)
      const x = (v.x * 0.5 + 0.5) * rect.width + it.dx
      const y = (-v.y * 0.5 + 0.5) * rect.height + it.dy
      it.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -120%)`
    }
  }

  clear() {
    this.items.forEach(i => i.el.remove())
    this.items = []
    this._save()
  }

  _save() {
    try {
      localStorage.setItem('falakiat-annotations', JSON.stringify(this.items.map(i => ({
        pos: i.pos.toArray(), text: i.text, dx: i.dx, dy: i.dy
      }))))
    } catch (e) { /* ignore */ }
  }

  _load() {
    try {
      const raw = localStorage.getItem('falakiat-annotations')
      if (!raw) return
      for (const a of JSON.parse(raw)) {
        const it = this.add(new THREE.Vector3().fromArray(a.pos))
        it.el.querySelector('.ann-text').textContent = a.text
        it.text = a.text
        it.dx = a.dx; it.dy = a.dy
      }
    } catch (e) { /* ignore */ }
  }
}
