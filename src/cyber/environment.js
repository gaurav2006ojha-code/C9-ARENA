// Screen-space backdrop. Camera is the world-space viewport origin; time is seconds.
const themes = {
  village: { sky: ['#80cde0', '#f7dea3'], far: '#a5bba0', hill: '#6f9e78', ground: '#789e67', roof: '#bd6b56', wall: '#f4d5a4', ink: '#594d50', light: '#ffe9a7' },
  haunted: { sky: ['#222342', '#81728c'], far: '#5e6076', hill: '#414c5b', ground: '#49564f', roof: '#55445e', wall: '#8a8081', ink: '#302c40', light: '#e8d879' },
  forest: { sky: ['#559c96', '#c4d7a1'], far: '#75a69a', hill: '#427c69', ground: '#537b53', roof: '#507e5d', wall: '#80634c', ink: '#304d40', light: '#e2f09b' },
  kingdom: { sky: ['#3b294f', '#dc886e'], far: '#8e6176', hill: '#633f58', ground: '#6a4b50', roof: '#513349', wall: '#ad817b', ink: '#392638', light: '#ffcb75' },
}

export function getEnvironmentTheme(level = 1) {
  const n = Number.isFinite(level) ? Math.max(1, Math.floor(level)) : 1
  return n <= 5 ? 'village' : n <= 10 ? 'haunted' : n <= 15 ? 'forest' : 'kingdom'
}

const wrap = (n, size) => ((n % size) + size) % size

function polygon(ctx, points, color) {
  ctx.beginPath()
  ctx.moveTo(points[0][0], points[0][1])
  for (const [x, y] of points.slice(1)) ctx.lineTo(x, y)
  ctx.closePath()
  ctx.fillStyle = color
  ctx.fill()
}

function circle(ctx, x, y, radius, color) {
  ctx.beginPath()
  ctx.arc(x, y, radius, 0, Math.PI * 2)
  ctx.fillStyle = color
  ctx.fill()
}

function hills(ctx, width, height, camera, color, factor, base, peak) {
  const spacing = 180
  const shift = wrap(camera.x * factor, spacing)
  ctx.beginPath()
  ctx.moveTo(-spacing, height)
  for (let x = -spacing * 2; x <= width + spacing; x += spacing) {
    ctx.lineTo(x - shift, height * base)
    ctx.quadraticCurveTo(x + spacing / 2 - shift, height * peak, x + spacing - shift, height * base)
  }
  ctx.lineTo(width + spacing, height)
  ctx.closePath()
  ctx.fillStyle = color
  ctx.fill()
}

function house(ctx, x, y, theme, haunted, index) {
  const w = 64 + (index % 2) * 16
  const h = 47 + (index % 3) * 7
  ctx.fillStyle = theme.wall
  ctx.fillRect(x - w / 2, y - h, w, h)
  polygon(ctx, [[x - w / 2 - 7, y - h], [x, y - h - (haunted ? 42 : 29)], [x + w / 2 + 7, y - h]], theme.roof)
  ctx.fillStyle = theme.ink
  ctx.fillRect(x - 7, y - 22, 14, 22)
  ctx.fillRect(x - w / 2 + 9, y - h + 13, 13, 13)
  ctx.fillRect(x + w / 2 - 22, y - h + 13, 13, 13)
  ctx.fillStyle = theme.light
  ctx.fillRect(x - w / 2 + 11, y - h + 15, 9, 9)
  if (!haunted || index % 2 === 0) ctx.fillRect(x + w / 2 - 20, y - h + 15, 9, 9)
}

function tree(ctx, x, y, theme, index, time, haunted = false) {
  const sway = Math.sin(time * 1.2 + index) * 3
  ctx.fillStyle = theme.ink
  ctx.fillRect(x - 6, y - 55, 12, 55)
  if (haunted) {
    polygon(ctx, [[x - 3, y - 37], [x - 28, y - 58], [x - 23, y - 62], [x + 2, y - 49], [x + 24, y - 72], [x + 19, y - 52], [x + 5, y - 35]], theme.ink)
  } else {
    circle(ctx, x + sway, y - 63, 24, theme.roof)
    circle(ctx, x - 18 + sway, y - 52, 18, theme.hill)
    circle(ctx, x + 18 + sway, y - 52, 18, theme.hill)
    circle(ctx, x - 5 + sway, y - 70, 13, theme.far)
  }
}

function castle(ctx, x, y, theme, index) {
  const h = 76 + (index % 2) * 22
  ctx.fillStyle = theme.wall
  ctx.fillRect(x - 30, y - h, 60, h)
  polygon(ctx, [[x - 36, y - h], [x, y - h - 40], [x + 36, y - h]], theme.roof)
  polygon(ctx, [[x - 32, y - h - 7], [x - 43, y - h - 32], [x - 22, y - h - 17]], theme.ink)
  polygon(ctx, [[x + 32, y - h - 7], [x + 43, y - h - 32], [x + 22, y - h - 17]], theme.ink)
  ctx.fillStyle = theme.ink
  ctx.fillRect(x - 10, y - 27, 20, 27)
  ctx.fillStyle = theme.light
  ctx.fillRect(x - 4, y - h + 18, 8, 14)
}

/**
 * Draw behind the world-space entity pass on an untransformed canvas context.
 * width/height are viewport pixels, camera is its world-space top-left, and
 * time is seconds. Level defaults to 1; levels above 20 retain the last theme.
 */
export function drawEnvironment(ctx, { width, height, level = 1, camera = { x: 0, y: 0 }, time = 0 } = {}) {
  if (!(width > 0) || !(height > 0)) return
  const name = getEnvironmentTheme(level)
  const theme = themes[name]
  const cam = { x: Number.isFinite(camera?.x) ? camera.x : 0, y: Number.isFinite(camera?.y) ? camera.y : 0 }
  time = Number.isFinite(time) ? time : 0
  ctx.save()
  const sky = ctx.createLinearGradient(0, 0, 0, height)
  sky.addColorStop(0, theme.sky[0])
  sky.addColorStop(1, theme.sky[1])
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, width, height)

  const celestialX = width * .78 - cam.x * .015
  circle(ctx, celestialX, height * .18, Math.min(width, height) * .065, name === 'haunted' ? '#e5e2bd' : theme.light)
  for (let i = 0; i < 5; i++) {
    const x = wrap(i * 211 - cam.x * .035 + time * 5, width + 140) - 70
    const y = height * (.13 + (i % 3) * .07)
    ctx.globalAlpha = name === 'haunted' ? .12 : .3
    circle(ctx, x, y, 19, '#fff4df')
    circle(ctx, x + 20, y + 3, 14, '#fff4df')
  }
  ctx.globalAlpha = 1
  hills(ctx, width, height, cam, theme.far, .08, .55, .28)
  hills(ctx, width, height, cam, theme.hill, .18, .72, .43)

  const spacing = name === 'forest' ? 100 : 180
  const shift = wrap(cam.x * .35, spacing)
  const first = Math.floor(cam.x * .35 / spacing)
  for (let i = -1; i <= Math.ceil(width / spacing) + 1; i++) {
    const x = i * spacing - shift + spacing / 2
    const index = first + i
    const y = height * .68
    if (name === 'forest') tree(ctx, x, y, theme, index, time)
    else if (name === 'kingdom') castle(ctx, x, y, theme, index)
    else if (wrap(index, 3) === 1) tree(ctx, x, y, theme, index, time, name === 'haunted')
    else house(ctx, x, y, theme, name === 'haunted', Math.abs(index))
  }
  ctx.fillStyle = theme.ground
  ctx.fillRect(0, height * .68, width, height * .32)

  // Small world-anchored marks keep the arena floor readable beneath actors.
  const grid = 85
  const startX = Math.floor(cam.x / grid) * grid
  const startY = Math.floor((cam.y + height * .68) / grid) * grid
  ctx.globalAlpha = .32
  for (let x = startX; x < cam.x + width; x += grid) {
    for (let y = startY; y < cam.y + height; y += grid) {
      const sx = x - cam.x + 20
      const sy = y - cam.y + 20
      if (sy < height * .69 || sy > height) continue
      ctx.fillStyle = theme.ink
      ctx.fillRect(sx, sy, 9, 2)
      ctx.fillRect(sx + 4, sy - 3, 2, 5)
    }
  }
  ctx.globalAlpha = .65
  for (let i = 0; i < 12; i++) {
    const x = wrap(i * 137 - cam.x * .22 + time * (name === 'haunted' ? 9 : 3), width)
    const y = height * (.25 + (i % 7) * .065) + Math.sin(time * 2 + i) * 5
    circle(ctx, x, y, name === 'kingdom' ? 2.5 : 1.8, theme.light)
  }
  ctx.restore()
}