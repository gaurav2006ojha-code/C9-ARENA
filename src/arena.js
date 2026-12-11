export function animateArena(canvas) {
  const context = canvas.getContext('2d')
  if (!context) return
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  let width = 0
  let height = 0
  let frame = 0
  const particles = Array.from({ length: 42 }, (_, i) => ({ x: (i * 137.5 % 100) / 100, y: (i * 73.7 % 100) / 100, size: i % 7 === 0 ? 1.5 : .7, speed: .15 + (i % 5) * .06 }))
  function resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2)
    width = canvas.clientWidth
    height = canvas.clientHeight
    canvas.width = width * ratio
    canvas.height = height * ratio
    context.setTransform(ratio, 0, 0, ratio, 0, 0)
    draw()
  }
  function draw() {
    context.clearRect(0, 0, width, height)
    particles.forEach((particle) => {
      const y = (particle.y * height - frame * particle.speed + height * 1000) % height
      context.fillStyle = 'rgba(76, 222, 243, .45)'
      context.fillRect(particle.x * width, y, particle.size, particle.size)
    })
  }
  function tick() {
    if (reducedMotion.matches) return
    frame++
    draw()
    requestAnimationFrame(tick)
  }
  window.addEventListener('resize', resize)
  reducedMotion.addEventListener('change', () => { if (!reducedMotion.matches) tick(); else draw() })
  resize()
  tick()
}