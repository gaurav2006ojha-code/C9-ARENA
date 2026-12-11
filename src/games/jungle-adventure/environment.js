// Call from create(), in place of the scene's existing distant silhouettes:
// createEnvironment(this, this.level.world). The returned handle can be destroyed early.
const THEMES = [
  { sky: 0x79cdb2, sun: 0xffe6a3, far: 0x6aab98, mid: 0x38866a, near: 0x235c49, accent: 0xf6d977 },
  { sky: 0x9acadd, sun: 0xffedc4, far: 0x9aaebd, mid: 0x718e9f, near: 0x4d7180, accent: 0xe7f4ef },
  { sky: 0x555f7b, sun: 0xe7dfb0, far: 0x53596b, mid: 0x394b55, near: 0x263e40, accent: 0xb5dc99 },
  { sky: 0xf2c98c, sun: 0xffe6a5, far: 0xd8a36f, mid: 0xb98059, near: 0x855b49, accent: 0xeed3a0 },
  { sky: 0xb3deed, sun: 0xfff8dc, far: 0xa2c8d8, mid: 0x78acbf, near: 0x51889c, accent: 0xeafaff },
  { sky: 0x745a80, sun: 0xffbc8e, far: 0x67536f, mid: 0x514256, near: 0x342f40, accent: 0xffbc74 },
]

/**
 * Add an illustrated, animated backdrop behind a JungleAdventureScene.
 * world is the zero-based index from getLevel(). The optional dimensions default
 * to that scene's 3200 x 600 world; viewportWidth defaults to the camera width.
 * Returns { destroy() }; scene shutdown also removes the animation and artwork.
 */
export function createEnvironment(scene, world = 0, options = {}) {
  if (!Number.isInteger(world) || world < 0 || world >= THEMES.length) throw new RangeError('World must be an integer from 0 to 5')
  const { width = 3200, height = 600, viewportWidth = scene.cameras.main.width } = options
  const theme = THEMES[world]
  const objects = []
  const tweens = []
  const add = object => { objects.push(object); return object }
  const layer = (factor, depth) => add(scene.add.graphics().setScrollFactor(factor, 0).setDepth(depth))
  // Each layer covers its camera-relative travel, including the final viewport.
  const span = factor => viewportWidth + Math.max(0, width - viewportWidth) * factor
  const sky = layer(0, -100)
  sky.fillStyle(theme.sky).fillRect(0, 0, viewportWidth, height)
  sky.fillStyle(theme.sun, 0.8).fillCircle(viewportWidth * 0.78, 105, world === 2 ? 38 : 48)
  sky.fillStyle(0xffffff, 0.09).fillRect(0, height * 0.45, viewportWidth, height * 0.35)

  const far = layer(0.2, -90)
  far.fillStyle(theme.far)
  for (let x = -180; x < span(0.2) + 180; x += 230) {
    const peak = 160 + ((x + 180) / 230 % 3) * 35
    far.fillTriangle(x, 490, x + 150, peak, x + 330, 490)
    if (world === 1 || world === 4) {
      far.fillStyle(theme.accent, 0.8).fillTriangle(x + 112, peak + 86, x + 150, peak, x + 192, peak + 94)
      far.fillStyle(theme.far)
    }
  }
  far.fillRect(0, 470, span(0.2), height - 470)

  const mid = layer(0.45, -80)
  mid.fillStyle(theme.mid)
  for (let x = -80; x < span(0.45) + 180; x += 170) {
    if (world === 0) {
      mid.fillRect(x + 60, 260, 25, 270).fillCircle(x + 72, 265, 66).fillCircle(x + 30, 290, 42).fillCircle(x + 112, 290, 48)
    } else if (world === 1 || world === 4) {
      mid.fillTriangle(x, 520, x + 75, 265, x + 150, 520).fillRect(x + 67, 480, 16, 50)
      if (world === 4) mid.fillStyle(theme.accent, 0.7).fillTriangle(x + 48, 355, x + 75, 265, x + 103, 355).fillStyle(theme.mid)
    } else if (world === 2) {
      mid.fillRect(x + 68, 270, 18, 260).fillTriangle(x + 76, 350, x + 25, 245, x + 73, 320).fillTriangle(x + 80, 330, x + 130, 225, x + 84, 310)
    } else if (world === 3) {
      mid.fillRect(x + 20, 350, 130, 180).fillRect(x + 38, 315, 94, 40).fillTriangle(x + 38, 315, x + 85, 270, x + 132, 315)
      mid.fillStyle(theme.accent, 0.4).fillRect(x + 69, 410, 28, 55).fillStyle(theme.mid)
    } else {
      mid.fillRect(x + 28, 330, 105, 200).fillRect(x + 12, 300, 30, 230).fillRect(x + 120, 300, 30, 230)
      mid.fillTriangle(x + 5, 300, x + 27, 245, x + 49, 300).fillTriangle(x + 113, 300, x + 135, 245, x + 157, 300)
      mid.fillStyle(theme.accent, 0.55).fillRect(x + 72, 380, 18, 32).fillStyle(theme.mid)
    }
  }
  mid.fillRect(0, 510, span(0.45), height - 510)

  const near = layer(0.7, -70)
  near.fillStyle(theme.near, 0.85)
  for (let x = -80; x < span(0.7) + 160; x += 125) {
    if (world === 3) {
      near.fillEllipse(x + 65, 535, 210, 95)
      near.fillRect(x + 65, 455, 13, 75).fillRect(x + 48, 470, 17, 12).fillRect(x + 47, 450, 10, 25)
    } else if (world === 4) {
      near.fillTriangle(x, 540, x + 55, 410, x + 110, 540).fillTriangle(x + 70, 540, x + 110, 450, x + 150, 540)
    } else if (world === 5) {
      near.fillTriangle(x, 540, x + 65, 440, x + 130, 540)
    } else {
      near.fillEllipse(x + 60, 525, 140, 90).fillEllipse(x + 10, 535, 95, 70)
    }
  }
  near.fillRect(0, 535, span(0.7), height - 535)

  // Small drifting details are independent objects so Phaser can animate them.
  for (let i = 0; i < 9; i++) {
    const particle = add(scene.add.graphics().setScrollFactor(0.15, 0).setDepth(-85))
    const x = 35 + i * (span(0.15) - 70) / 8
    const y = 90 + (i * 73 % 300)
    particle.fillStyle(theme.accent, world === 2 || world === 5 ? 0.8 : 0.6)
    if (world === 4) {
      particle.fillCircle(0, 0, 3).fillRect(-1, -6, 2, 12).fillRect(-6, -1, 12, 2)
    } else if (world === 0 || world === 2) {
      particle.fillEllipse(0, 0, 10, 5)
    } else {
      particle.fillCircle(0, 0, world === 5 ? 3 : 4)
    }
    particle.setPosition(x, y)
    tweens.push(scene.tweens.add({ targets: particle, x: x + (i % 2 ? 18 : -18), y: y + (world === 4 ? 35 : 12), alpha: 0.35, duration: 1800 + i * 170, yoyo: true, repeat: -1 }))
  }

  let destroyed = false
  const destroy = () => {
    if (destroyed) return
    destroyed = true
    scene.events.off('shutdown', destroy)
    for (const tween of tweens) tween.stop()
    for (const object of objects) object.destroy()
  }
  scene.events.once('shutdown', destroy)
  return { destroy }
}