// Solar Drift — a small canvas experiment
const canvas = document.querySelector('canvas')
const ctx = canvas.getContext('2d')

const scene = {
  amplitude: 36,
  speed: 28,
  waves: 48,
  sun: ['#fff3ad', '#ff8978', '#f054ad'],
  sky: ['#0e0d28', '#482481', '#f48698'],
}

let time = 0
let lastFrame = 0
let playing = !matchMedia(
  '(prefers-reduced-motion: reduce)'
).matches

function draw() {
  if (!canvas.width || !canvas.height) return
  paintSky(ctx, scene)
  paintWaves(ctx, scene, time)
}

function animate(now) {
  if (!playing) return

  const elapsed = Math.min(now - lastFrame, 50)
  time += elapsed * scene.speed / 46000
  lastFrame = now
  draw()
  requestAnimationFrame(animate)
}

// Connect the scene controls
for (const key of ['amplitude', 'speed']) {
  const input = document.getElementById(key)
  input.value = scene[key]
  input.oninput = () => {
    scene[key] = Number(input.value)
    draw()
  }
}

const pause = document.querySelector('#pause')
function updateButton() {
  pause.title = playing ? 'Pause motion' : 'Play motion'
  pause.setAttribute('aria-label', pause.title)
  pause.querySelector('path').setAttribute('d', playing
    ? 'M6 5h4v14H6zm8 0h4v14h-4z'
    : 'M6 4v16l14-8z')
}
pause.onclick = () => {
  playing = !playing
  updateButton()
  if (playing) requestAnimationFrame(animate)
}

function resize() {
  if (!innerWidth || !innerHeight) return
  const scale = Math.min(devicePixelRatio || 1, 2)
  canvas.width = innerWidth * scale
  canvas.height = innerHeight * scale
  ctx.scale(scale, scale)
  draw()
}
window.addEventListener('resize', resize)
requestAnimationFrame(resize)
updateButton()
if (playing) requestAnimationFrame(animate)

console.log('Solar Drift initialized')
console.info(scene.waves + ' wave layers rendered')
