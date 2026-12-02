// whiteboard.js — teaching whiteboard overlay (Urdu-first)
export class Whiteboard {
  constructor(container) {
    this.container = container
    this.canvas = document.createElement('canvas')
    this.canvas.id = 'wb-canvas'
    this.canvas.style.cssText = `position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:8;`
    container.appendChild(this.canvas)
    this.ctx = this.canvas.getContext('2d')

    this.tool = null            // null = off; pen|highlighter|arrow|line|circle|rect|text|eraseAll handled via toolbar
    this.color = '#ffd166'
    this.size = 3
    this.strokes = []           // committed strokes
    this.redoStack = []
    this.drawing = null         // current stroke in progress
    this.startPt = null

    this._bind()
  }

  setActive(tool) {
    this.tool = tool
    this.canvas.style.pointerEvents = tool ? 'auto' : 'none'
    this.canvas.style.cursor = tool ? 'crosshair' : 'default'
    if (!tool) this._render()
  }

  resize() {
    const dpr = Math.min(devicePixelRatio, 2)
    const r = this.canvas.getBoundingClientRect()
    this.canvas.width = r.width * dpr
    this.canvas.height = r.height * dpr
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    this._render()
  }

  _pos(e) {
    const r = this.canvas.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }

  _bind() {
    const c = this.canvas
    c.addEventListener('pointerdown', e => {
      if (!this.tool) return
      c.setPointerCapture(e.pointerId)
      const p = this._pos(e)
      if (this.tool === 'text') { this._showTextInput(p); return }
      this.startPt = p
      if (this.tool === 'pen' || this.tool === 'highlighter') {
        this.drawing = { tool: this.tool, color: this.color, size: this.size, points: [p] }
      } else {
        this.drawing = { tool: this.tool, color: this.color, size: this.size, from: p, to: p }
      }
      this._render()
    })
    c.addEventListener('pointermove', e => {
      if (!this.drawing) return
      const p = this._pos(e)
      if (this.drawing.points) this.drawing.points.push(p)
      else this.drawing.to = p
      this._render()
    })
    c.addEventListener('pointerup', () => {
      if (!this.drawing) return
      this.strokes.push(this.drawing)
      this.redoStack = []
      this.drawing = null
      this.startPt = null
      this._render()
    })
  }

  _showTextInput(p) {
    // floating Urdu input
    document.getElementById('wb-text-input')?.remove()
    const wrap = document.createElement('div')
    wrap.id = 'wb-text-input'
    wrap.style.cssText = `position:absolute;left:${p.x - 90}px;top:${p.y - 30}px;z-index:20;`
    wrap.innerHTML = `
      <input dir="rtl" placeholder="متن لکھیں..." style="
        font-family:'Noto Nastaliq Urdu',serif; font-size:15px;
        background:rgba(12,17,34,0.95); color:#e8ecf8;
        border:1px solid rgba(110,168,255,0.5); border-radius:10px;
        padding:8px 14px; width:200px; outline:none;" />
    `
    this.container.appendChild(wrap)
    const input = wrap.querySelector('input')
    input.focus()
    const commit = () => {
      const text = input.value.trim()
      wrap.remove()
      if (text) {
        this.strokes.push({ tool: 'text', color: this.color, size: Math.max(this.size * 6, 20), at: p, text })
        this.redoStack = []
        this._render()
      }
    }
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter') commit()
      if (e.key === 'Escape') wrap.remove()
      e.stopPropagation()
    })
    input.addEventListener('blur', commit)
  }

  _render() {
    const c = this.canvas, g = this.ctx
    g.clearRect(0, 0, c.width, c.height)
    const all = [...this.strokes]
    if (this.drawing) all.push(this.drawing)
    for (const s of all) this._draw(s)
  }

  _draw(s) {
    const g = this.ctx
    g.save()
    if (s.tool === 'pen') {
      g.strokeStyle = s.color; g.lineWidth = s.size; g.lineCap = 'round'; g.lineJoin = 'round'
      g.beginPath()
      s.points.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))
      g.stroke()
    } else if (s.tool === 'highlighter') {
      g.strokeStyle = s.color; g.lineWidth = s.size * 6; g.lineCap = 'round'; g.lineJoin = 'round'
      g.globalAlpha = 0.28
      g.beginPath()
      s.points.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))
      g.stroke()
    } else if (s.tool === 'line' || s.tool === 'arrow') {
      g.strokeStyle = s.color; g.lineWidth = s.size; g.lineCap = 'round'
      g.beginPath(); g.moveTo(s.from.x, s.from.y); g.lineTo(s.to.x, s.to.y); g.stroke()
      if (s.tool === 'arrow') {
        const ang = Math.atan2(s.to.y - s.from.y, s.to.x - s.from.x)
        const hl = Math.max(10, s.size * 4)
        g.beginPath()
        g.moveTo(s.to.x, s.to.y)
        g.lineTo(s.to.x - hl * Math.cos(ang - 0.45), s.to.y - hl * Math.sin(ang - 0.45))
        g.moveTo(s.to.x, s.to.y)
        g.lineTo(s.to.x - hl * Math.cos(ang + 0.45), s.to.y - hl * Math.sin(ang + 0.45))
        g.stroke()
      }
    } else if (s.tool === 'circle') {
      g.strokeStyle = s.color; g.lineWidth = s.size
      const r = Math.hypot(s.to.x - s.from.x, s.to.y - s.from.y)
      g.beginPath(); g.arc(s.from.x, s.from.y, r, 0, Math.PI * 2); g.stroke()
    } else if (s.tool === 'rect') {
      g.strokeStyle = s.color; g.lineWidth = s.size
      g.strokeRect(s.from.x, s.from.y, s.to.x - s.from.x, s.to.y - s.from.y)
    } else if (s.tool === 'text') {
      g.fillStyle = s.color
      g.font = `${s.size}px 'Noto Nastaliq Urdu', serif`
      g.direction = 'rtl'
      g.textAlign = 'center'
      g.shadowColor = 'rgba(0,0,0,0.9)'; g.shadowBlur = 6
      g.fillText(s.text, s.at.x, s.at.y)
    }
    g.restore()
  }

  undo() { if (this.strokes.length) { this.redoStack.push(this.strokes.pop()); this._render() } }
  redo() { if (this.redoStack.length) { this.strokes.push(this.redoStack.pop()); this._render() } }
  clear() { this.strokes = []; this.redoStack = []; this._render() }
}
