// main.js — Falakiat Laboratory (Urdu-first)
import * as THREE from 'three'
import { createWorld, LAYERS, R } from './globe.js'
import { Whiteboard } from './whiteboard.js'
import { GeoTools, Annotations } from './tools.js'
import { CHAPTERS } from './content.js'
import { createMoonSim } from './moon.js'
import MOON from './content/moonPhases.json'
import sphericalContent from './content/spherical.json'
import equatorialContent from './content/equatorial.json'

const CONTENT = { spherical: sphericalContent, equatorial: equatorialContent }
const $ = id => document.getElementById(id)
const URD = '۰۱۲۳۴۵۶۷۸۹'
const urNum = (n, d = 1) => n.toFixed(d).replace(/\d/g, x => URD[+x]).replace('.', '٫')

const app = {
  world: null, layers: new Map(),           // id -> {def, built:{group,hitMeshes}, visible, opacityTarget}
  mode: 'spherical', tab: 'globe', moon: null, selected: null, hover: null,
  tool: null, geo: null, wb: null, ann: null,
  clock: new THREE.Clock(), tween: null,
  raycaster: new THREE.Raycaster(), pointer: new THREE.Vector2(-9, -9),
}

// ============ boot ============
async function boot() {
  await document.fonts.ready
  const world = createWorld($('viewer'))
  app.world = world

  app.wb = new Whiteboard($('viewer'))
  app.geo = new GeoTools(world)
  app.geo.onResult = showResult
  app.ann = new Annotations($('viewer'), world, world.camera)

  buildSidebar('spherical')
  bindUI()

  // براہِ راست لنک (مثلاً eclipse.html سے واپسی) پر اسی ٹیب کو کھولیں
  const initialTab = location.hash.replace('#', '')
  if (initialTab === 'moon') setTab('moon')

  addEventListener('resize', onResize)
  document.addEventListener('visibilitychange', () => { if (!document.hidden) app.clock.getDelta() })

  // default: equator on
  toggleLayer('equator', true)
  animate()
  setTimeout(() => $('loader').classList.add('hide'), 700)

  // developer debugging (کنسول سے جانچ کے لیے)
  window.__falakiat = app
}

// ============ layers ============
function buildLayer(id) {
  if (app.layers.has(id)) return app.layers.get(id)
  const def = LAYERS.find(l => l.id === id)
  if (!def) return null
  const built = def.build()
  built.group.traverse(o => {
    if (o.material) {
      o.userData.baseOpacity = o.material.opacity ?? 1
      o.material.transparent = true
    }
  })
  built.group.visible = false
  app.world.layerRoot.add(built.group)
  const entry = { def, built, visible: false, fade: 0 }
  app.layers.set(id, entry)
  return entry
}

function toggleLayer(id, force) {
  const e = buildLayer(id)
  if (!e) return
  e.visible = force !== undefined ? force : !e.visible
  e.built.group.visible = true
  updateSidebarState()
}

function updateSidebarState() {
  for (const [id, e] of app.layers) {
    const btn = document.querySelector(`[data-layer="${id}"]`)
    if (btn) btn.classList.toggle('on', e.visible)
  }
}

// ============ sidebar ============
function buildSidebar(mode) {
  const list = $('layer-list')
  list.innerHTML = ''
  const defs = LAYERS.filter(l => l.mode === mode)
  const colors = { equator: '#4ade80', latitude: '#5eb0ff', longitude: '#8f7bff', poles: '#ff7ea8', axis: '#ffd98a', meridian: '#40e0d0', greenwich: '#ffd166', horizon: '#ff9f6a', celesSphere: '#7db4ff', celesEquator: '#7db4ff', declination: '#c4a6ff', ra: '#c4a6ff', hourAngle: '#ff7eb6', celesPoles: '#ff7ea8', celesMeridian: '#40e0d0', vernal: '#ffb35c' }
  for (const d of defs) {
    const item = document.createElement('button')
    item.className = 'layer-item'
    item.dataset.layer = d.id
    item.innerHTML = `<span class="sw"><span></span></span><span class="li-name">${d.name}</span>`
    item.addEventListener('click', () => toggleLayer(d.id))
    list.appendChild(item)
  }
  updateSidebarState()
}

// ============ modes ============
function setMode(mode) {
  app.mode = mode
  document.querySelectorAll('.mode-btn').forEach(b => b.classList.toggle('active', b.dataset.mode === mode))
  // turn off other mode's layers
  for (const [id, e] of app.layers) {
    if (e.def.mode !== mode) { e.visible = false }
  }
  buildSidebar(mode)
  // auto-show first layer of the mode
  const first = LAYERS.find(l => l.mode === mode)
  if (first) toggleLayer(first.id, true)
  $('mode-label').textContent = CONTENT[mode].modeTitle
  closeInfo()
}

// ============ hover & click ============
function pickLayer() {
  const hits = app.raycaster.intersectObjects([...app.layers.values()].filter(e => e.visible && e.fade > 0.05).flatMap(e => e.built.hitMeshes.map(h => h.mesh)), false)
  if (!hits.length) return null
  for (const e of app.layers.values()) {
    if (!e.visible) continue
    for (const h of e.built.hitMeshes) {
      if (h.mesh === hits[0].object) return { entry: e, name: h.name, mesh: h.mesh }
    }
  }
  return null
}

function onPointerMove(e) {
  if (app.tool) return
  const rect = app.world.renderer.domElement.getBoundingClientRect()
  app.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
  app.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
  app.pointerPos = { x: e.clientX, y: e.clientY }
}

function onCanvasClick(e) {
  if (app.tool) return
  const ndc = app.pointer.clone()
  const hit = pickLayer()
  if (hit) selectLayer(hit.entry, hit)
  else deselect()
}

// ============ selection / info panel ============
function selectLayer(entry, hit) {
  app.selected = entry
  // camera tween
  const cam = entry.def.cam
  cameraTween(new THREE.Vector3(...cam.pos), new THREE.Vector3(...cam.target))
  // dim others
  for (const [id, e] of app.layers) {
    e.dimmed = e !== entry && e.visible
  }
  entry.dimmed = false
  openInfo(entry.def.id)
}

function deselect() {
  app.selected = null
  for (const [, e] of app.layers) e.dimmed = false
  closeInfo()
}

function openInfo(topicId) {
  const topic = CONTENT[app.mode].topics[topicId]
  if (!topic) return
  $('info-title').textContent = topic.title
  $('info-overview').textContent = topic.overview
  $('info-notes').innerHTML = topic.notes.map(n => `<li>${n}</li>`).join('')
  $('info-related').innerHTML = topic.related.map(r => {
    const d = LAYERS.find(l => l.id === r)
    if (!d) return ''
    return `<button class="rel-chip" data-rel="${r}">${d.name}</button>`
  }).join('')
  $('info-next').textContent = topic.next ? `اگلا موضوع: ${LAYERS.find(l => l.id === topic.next)?.name ?? ''}` : ''
  $('info-next').onclick = () => {
    if (!topic.next) return
    const e = buildLayer(topic.next)
    if (e) toggleLayer(topic.next, true)
    const entry = app.layers.get(topic.next)
    if (entry) selectLayer(entry)
  }
  for (const btn of document.querySelectorAll('.rel-chip')) {
    btn.addEventListener('click', () => {
      const id = btn.dataset.rel
      const e = buildLayer(id)
      if (e) toggleLayer(id, true)
      const entry = app.layers.get(id)
      if (entry) selectLayer(entry)
    })
  }
  $('info-panel').classList.add('open')
}

function closeInfo() {
  $('info-panel').classList.remove('open')
}

function showResult(text) {
  const el = $('geo-result')
  if (!text) { el.classList.remove('show'); return }
  el.textContent = text
  el.classList.add('show')
  clearTimeout(showResult._t)
  showResult._t = setTimeout(() => el.classList.remove('show'), 5000)
}

// ============ camera tween ============
function cameraTween(targetPos, targetLook) {
  const fromPos = app.world.camera.position.clone()
  const fromLook = app.world.controls.target.clone()
  const t0 = performance.now(), dur = 1100
  app.tween = () => {
    const k = Math.min((performance.now() - t0) / dur, 1)
    const e = 1 - Math.pow(1 - k, 3)
    app.world.camera.position.lerpVectors(fromPos, targetPos, e)
    app.world.controls.target.lerpVectors(fromLook, targetLook, e)
    if (k >= 1) app.tween = null
  }
}

const PRESETS = {
  default: { pos: [0, 6, 34], target: [0, 0, 0] },
  north: { pos: [0, 30, 0.01], target: [0, 0, 0] },
  south: { pos: [0, -30, 0.01], target: [0, 0, 0] },
  equator: { pos: [30, 0, 6], target: [0, 0, 0] },
  meridian: { pos: [8, 6, 28], target: [0, 0, 0] },
  celestial: { pos: [0, 10, 46], target: [0, 0, 0] },
}

// ============ tools binding ============
function setTool(tool) {
  app.tool = tool
  document.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('active', b.dataset.tool === tool))
  if (['pen', 'highlighter', 'arrow', 'line', 'circle', 'rect', 'text'].includes(tool)) {
    app.wb.setActive(tool)
    app.geo.setActive(null)
    app.world.controls.autoRotate = false
  } else if (['angle', 'distance', 'greatcircle', 'bearing'].includes(tool)) {
    app.wb.setActive(null)
    app.geo.setActive(tool)
  } else if (tool === 'label') {
    app.wb.setActive(null)
    app.geo.setActive(null)
  } else {
    app.wb.setActive(null)
    app.geo.setActive(null)
  }
  // wb style popover
  $('wb-style').classList.toggle('show', ['pen', 'highlighter', 'arrow', 'line', 'circle', 'rect', 'text'].includes(tool))
}

// ============ tabs ============
function setTab(tab) {
  if (tab === app.tab) return
  app.tab = tab
  const isMoon = tab === 'moon'
  document.body.classList.toggle('moon-tab', isMoon)
  document.querySelectorAll('.nav-tab').forEach(b => b.classList.toggle('active', b.dataset.tab === tab))
  if (location.hash !== '#' + tab) history.replaceState(null, '', '#' + tab)

  if (isMoon) {
    setTool(null)
    if (!app.moon) app.moon = createMoonSim($('moon-canvas'))
    // container ab visible hai — init ke baad size/state sync
    app.moon.setActive(true)
    window.__moon = app.moon
  } else {
    app.moon?.setActive(false)
    requestAnimationFrame(() => app.world.resize())
  }
}

// ============ UI ============
function bindUI() {
  document.querySelectorAll('.nav-tab[data-tab]').forEach(b => b.addEventListener('click', () => setTab(b.dataset.tab)))
  document.querySelectorAll('.mode-btn[data-mode]').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)))

  // presets dropdown
  $('preset-btn').addEventListener('click', () => $('preset-menu').classList.toggle('open'))
  document.querySelectorAll('[data-preset]').forEach(b => b.addEventListener('click', () => {
    const p = PRESETS[b.dataset.preset]
    cameraTween(new THREE.Vector3(...p.pos), new THREE.Vector3(...p.target))
    $('preset-menu').classList.remove('open')
  }))
  document.addEventListener('click', e => {
    if (!e.target.closest('#preset-btn') && !e.target.closest('#preset-menu')) $('preset-menu')?.classList.remove('open')
  })

  // toolbar tools
  document.querySelectorAll('[data-tool]').forEach(b => b.addEventListener('click', () => {
    const t = b.dataset.tool
    setTool(app.tool === t ? null : t)
  }))
  $('wb-undo').addEventListener('click', () => app.wb.undo())
  $('wb-redo').addEventListener('click', () => app.wb.redo())
  $('wb-clear').addEventListener('click', () => { app.wb.clear(); app.geo.clearAll(); showResult('سب صاف کر دیا گیا') })
  for (const c of document.querySelectorAll('[data-color]')) {
    c.style.background = c.dataset.color
    c.addEventListener('click', () => {
      app.wb.color = c.dataset.color
      document.querySelectorAll('[data-color]').forEach(x => x.classList.toggle('sel', x === c))
    })
  }
  $('wb-size').addEventListener('input', e => { app.wb.size = parseFloat(e.target.value) })

  // spin toggle
  $('spin-btn').addEventListener('click', () => {
    app.world.state.spin = !app.world.state.spin
    $('spin-btn').classList.toggle('active', app.world.state.spin)
  })

  // fullscreen
  $('fs-btn').addEventListener('click', () => {
    document.body.classList.toggle('fullscreen')
    app.moon?.refit()
  })
  $('fs-exit').addEventListener('click', () => {
    document.body.classList.remove('fullscreen')
    app.moon?.refit()
  })

  // book drawer
  $('book-btn').addEventListener('click', () => { initBook(); $('book-drawer').classList.add('open') })
  $('book-close').addEventListener('click', () => $('book-drawer').classList.remove('open'))

  // moon terminology modal
  $('moon-terms-btn').addEventListener('click', openMoonTerms)
  $('moon-terms-close').addEventListener('click', () => $('moon-terms-modal').classList.remove('open'))
  $('moon-terms-modal').addEventListener('click', e => {
    if (e.target.id === 'moon-terms-modal') e.target.classList.remove('open')
  })
  $('moon-open-book').addEventListener('click', () => {
    $('moon-terms-modal').classList.remove('open')
    bookChapter = 1
    bookPage = 51
    initBook()
    renderBook()
    $('book-drawer').classList.add('open')
  })

  // canvas pointer
  const dom = app.world.renderer.domElement
  dom.addEventListener('pointermove', onPointerMove)
  dom.addEventListener('click', onCanvasClick)

  // label tool: next click on globe adds annotation (handled in animate loop via flag)
  let labelArmed = false
  $('tool-label').addEventListener('click', () => { labelArmed = app.tool === 'label' })
  dom.addEventListener('click', e => {
    if (app.tool !== 'label') return
    const rect = dom.getBoundingClientRect()
    const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1)
    const ray = new THREE.Raycaster()
    ray.setFromCamera(ndc, app.world.camera)
    const hit = ray.intersectObject(app.world.earth, false)
    if (hit.length) {
      app.ann.add(hit[0].point.clone())
      showResult('نشاندہی شامل ہو گئی — متن لکھیں اور ڈریگ کریں')
    }
  }, true)

  // info close
  $('info-close').addEventListener('click', closeInfo)

  // tooltip element cache
  app.tooltipEl = $('tooltip3d')
}

function onResize() {
  app.world.resize()
  app.wb.resize()
}

// ============ book drawer ============
let bookChapter = 0, bookPage = 22
const URDU_NUM = n => String(n).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d])

function initBook() {
  const chaps = $('book-chapters')
  if (chaps.dataset.ready) return
  chaps.dataset.ready = '1'
  chaps.innerHTML = CHAPTERS.map((c, i) => `<button data-c="${i}">${c.num} — ${c.title}</button>`).join('')
  for (const b of chaps.querySelectorAll('button')) {
    b.addEventListener('click', () => {
      bookChapter = +b.dataset.c
      bookPage = CHAPTERS[bookChapter].pages[0]
      renderBook()
    })
  }
  renderBook()
}

function renderBook() {
  const ch = CHAPTERS[bookChapter]
  document.querySelectorAll('#book-chapters button').forEach((b, i) => b.classList.toggle('active', i === bookChapter))
  const [p0, p1] = ch.pages
  $('book-body').innerHTML = `
    <img src="./pages/page_${String(bookPage).padStart(3, '0')}.jpg" alt="صفحہ ${bookPage}" />
    <div class="book-nav">
      <button id="bk-prev" ${bookPage <= p0 ? 'disabled' : ''}>پچھلا</button>
      <span>صفحہ ${URDU_NUM(bookPage)} / ${URDU_NUM(p1)}</span>
      <button id="bk-next" ${bookPage >= p1 ? 'disabled' : ''}>اگلا</button>
    </div>`
  $('book-body').scrollTop = 0
  const prev = $('bk-prev'), next = $('bk-next')
  if (prev) prev.onclick = () => { bookPage--; renderBook() }
  if (next) next.onclick = () => { bookPage++; renderBook() }
}

// ============ moon terminology ============
function openMoonTerms() {
  const tb = $('moon-terms-body')
  if (!tb.dataset.ready) {
    tb.dataset.ready = '1'
    tb.innerHTML = MOON.terminology.map(t =>
      `<tr><td class="en">${t.english}</td><td class="ur">${t.urdu}</td><td class="ref">${t.ref}</td><td>${t.note}</td></tr>`
    ).join('')
    $('moon-phases-body').innerHTML = MOON.phases.map(p =>
      `<tr><td>${urNum(p.day, 1)}</td><td class="ur">${p.urdu}</td><td class="en">${p.english}</td><td>${p.trend}</td></tr>`
    ).join('')
  }
  $('moon-terms-modal').classList.add('open')
}

// ============ loop ============
const tooltip = { el: null }

function animate() {
  requestAnimationFrame(animate)
  if (document.hidden) return
  const dt = app.clock.getDelta(), t = app.clock.elapsedTime

  // چاند والا ٹیب فعال ہو تو گلوب رینڈر روک دیں (بجلی/کارکردگی)
  if (app.tab === 'moon') return

  if (app.tween) app.tween()
  app.world.update(dt)
  app.world.controls.update()

  // layer fade animation
  for (const [id, e] of app.layers) {
    const target = e.visible ? (e.dimmed ? 0.12 : 1) : 0
    e.fade += (target - e.fade) * Math.min(dt * 8, 1)
    if (e.fade < 0.01 && !e.visible) { e.built.group.visible = false; continue }
    e.built.group.visible = true
    const selected = app.selected === e
    e.built.group.traverse(o => {
      if (o.material && o.userData.baseOpacity !== undefined) {
        let k = e.fade * o.userData.baseOpacity
        if (selected && o.material.opacity !== undefined && o.userData.isHit !== true) k = Math.min(k * 1.15, 1)
        o.material.opacity = k
      }
    })
  }

  // hover
  if (!app.tool) {
    app.raycaster.setFromCamera(app.pointer, app.world.camera)
    const hit = pickLayer()
    if (hit) {
      tooltip.el = tooltip.el || $('tooltip3d')
      tooltip.el.style.opacity = 1
      tooltip.el.style.left = `${app.pointerPos.x}px`
      tooltip.el.style.top = `${app.pointerPos.y}px`
      tooltip.el.textContent = hit.name
      document.body.style.cursor = 'pointer'
    } else {
      if (tooltip.el) tooltip.el.style.opacity = 0
      document.body.style.cursor = 'default'
    }
  }

  // geometry tool clicks handled via click events; draw temp labels
  app.ann.update()

  app.world.renderer.render(app.world.scene, app.world.camera)
}

boot()
