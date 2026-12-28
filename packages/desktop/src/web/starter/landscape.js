// Reuse the sky while the water moves.
const backdrop = document.createElement('canvas')
let lastSky = ''

function paintSky(ctx, scene) {
  const w = innerWidth, h = innerHeight
  const key = [w, h, ctx.canvas.width, ctx.canvas.height, ...scene.sky, ...scene.sun].join()
  if (lastSky !== key) {
    lastSky = key
    backdrop.width = ctx.canvas.width
    backdrop.height = ctx.canvas.height
    const g = backdrop.getContext('2d')
    g.setTransform(ctx.getTransform())
    const sky = g.createLinearGradient(0, 0, 0, h * 0.59)
    scene.sky.forEach((color, i) => sky.addColorStop(i / 2, color))
    g.fillStyle = sky
    g.fillRect(0, 0, w, h)

    // Repeatable stars, even after resizing the preview.
    let seed = 19
    function random() {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647
    }
    for (let i = 0; i < 340; i++) {
      const x = w * random(), y = h * random() * 0.53
      const size = random() * 1.3
      g.fillStyle = 'rgba(255,245,255,' + (random() * 0.8 + 0.15) + ')'
      g.fillRect(x, y, size, size)
      if (i % 45 === 0) {
        g.fillRect(x - 2, y, 5, 0.8)
        g.fillRect(x, y - 2, 0.8, 5)
      }
    }

    const x = w / 2, y = h * 0.41
    const r = Math.min(h * 0.155, w * 0.205)
    const halo = g.createRadialGradient(x, y, r, x, y, r * 2.4)
    halo.addColorStop(0, '#ff855768')
    halo.addColorStop(1, '#ff57b000')
    g.fillStyle = halo
    g.fillRect(0, 0, w, h)

    const sun = g.createLinearGradient(0, y - r, 0, y + r)
    scene.sun.forEach((color, i) => sun.addColorStop(i / 2, color))
    g.fillStyle = sun
    g.save()
    g.beginPath()
    g.arc(x, y, r, 0, Math.PI * 2)
    g.clip()
    g.fillRect(x - r, y - r, 2 * r, r * 0.97)
    for (let i = 0; i < 9; i++) {
      g.fillRect(x - r, y + r * i / 9, 2 * r, r * (0.099 - i * 0.008))
    }
    g.restore()
  }
  if (backdrop.width && backdrop.height) ctx.drawImage(backdrop, 0, 0, w, h)
}

function paintWaves(ctx, scene, time) {
  const w = innerWidth, h = innerHeight
  const a = Math.min(h / 600, 1.5) * scene.amplitude
  for (let i = 0; i < scene.waves; i++) {
    const t = i / scene.waves
    const base = h * (0.52 + 0.33 * t)
    ctx.beginPath()
    for (let x = -2; x <= w + 4; x += 3) {
      const u = x / w
      const swell = Math.sin(u * 6.6 - 1.9 + t * 7 + time)
      const ripple = Math.cos(u * 12 + t * 6 - time * 1.3)
      const detail = Math.sin(u * 19 - t * 13 + time)
      const y = base + a * (swell + 0.48 * ripple + 0.16 * detail)
      ctx.lineTo(x, y)
    }
    ctx.lineTo(w + 4, h)
    ctx.lineTo(-2, h)
    ctx.closePath()
    ctx.fillStyle = 'hsl(' + (266 - 24 * t) + ' 57% ' + (24 - t * 16) + '%)'
    ctx.fill()
    const line = ctx.createLinearGradient(0, 0, w, 0)
    line.addColorStop(0, '#9063ff')
    line.addColorStop(0.48, t < 0.5 ? '#ff9bc9' : '#b38aff')
    line.addColorStop(1, '#68d2ff')
    ctx.globalAlpha = Math.max(0, 1 - t * t * 1.25)
    ctx.lineWidth = 1.2
    ctx.strokeStyle = line
    ctx.stroke()
    ctx.globalAlpha = 1
  }
}
